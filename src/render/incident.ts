import { Vector2, type Material, type Object3D } from 'three';
import type { ChapterData } from '../sim/types';
import { DAPPLE_CLOCK } from './ground-detail';
import { SUNBREAKS } from './sunbreaks';
import { reliefMap } from './relief';
import { heightAt } from './dressing/kit';

/** Pigment on the figures needs to read through heavy backlight and a storm.
 * Classify once in warm-up, including replacement rigs and the carved ghost. */
export function performer(node: Object3D): boolean {
  for (let p: Object3D | null = node; p; p = p.parent) {
    if (p.userData.familyRole || p.name === 'elof' || p.name === 'chase-ghost' || p.name === 'player-figure') return true;
  }
  return false;
}

/** Window bars and crown shadows cover neighbouring props, too. Project onto
 * the actual world surface after skinning and wind. Never anchor them to the screen. */
export function incidentLight(chapter?: ChapterData) {
  const outdoors = chapter?.place === 'garden' || chapter?.place === 'forest';
  const forest = chapter?.place === 'forest';
  const room = chapter?.place === 'home' && chapter.house && !chapter.storm && !chapter.night;
  const windows = room ? chapter.house!.windows.map(x => new Vector2(x, heightAt(chapter, x) + 6)) : [];
  const canopy = outdoors && !chapter?.storm;
  const enabled = { value: 1 };
  const shared = {
    incidentLevel: enabled,
    ...(canopy ? { incidentField: { value: reliefMap() }, incidentTime: DAPPLE_CLOCK } : {}),
    ...(windows.length ? { incidentWindows: { value: windows } } : {}),
  };
  return {
    key: canopy ? (forest ? 'spruce' : 'birch') : 'light-' + windows.length,
    enabled,
    apply(shader: Parameters<Material['onBeforeCompile']>[0], actor: boolean) {
      Object.assign(shader.uniforms, shared, { incidentActor: { value: actor ? 1 : 0 } });
      shader.fragmentShader = /* glsl */ `
        uniform float incidentActor, incidentLevel;
        ${canopy ? 'uniform sampler2D incidentField; uniform float incidentTime;' + SUNBREAKS : ''}
        ${windows.length ? 'uniform vec2 incidentWindows[' + windows.length + '];' : ''}
      ` + shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
        {
          vec3 ws = cameraPosition - vViewPosition * mat3(viewMatrix);
          vec3 pigment = clamp(diffuseColor.rgb, 0.0, 1.0);
          float daylight = saturate(placeRimStrength * 3.125);
          ${canopy ? /* glsl */ `
          if (incidentLevel > 0.0) {
            vec2 cut = ws.xz - ws.y * placeRimSun.xz / max(placeRimSun.y, 0.15);
            vec2 drift = vec2(sin(incidentTime * .39), cos(incidentTime * .28));
            float cloud = texture2D(incidentField, cut * .046 + .003 * drift).r;
            vec4 fleck = texture2D(incidentField, cut * .165 - .011 * drift);
            float gap = smoothstep(.405, .65, .61 * cloud + .31 * fleck.r + .08 * fleck.g);
            float clear = smoothstep(.46, .74, .66 * cloud + .34 * fleck.r);
            float canopyAmount = daylight * (1.0 - .78 * incidentActor) * ${forest ? '1.0' : '.80'};
            vec3 projectedLight = mix(vec3(.48, .67, .82), vec3(1.34, 1.19, .99), gap);
            outgoingLight *= mix(vec3(1.0), projectedLight, canopyAmount);
            outgoingLight += pigment * placeRimColour * canopyAmount * clear * (.14 + .48 * placeRimFacing);
            if (incidentLevel > 1.5) {
              float spot = sunbreak(incidentField, ws, incidentTime) * daylight;
              float wrap = smoothstep(-.54, .72, dot(normal, placeRimDirection));
              outgoingLight += (pigment + .065 * sqrt(pigment)) * vec3(1., .719, .378)
                * spot * (.08 + .88 * wrap) * (1. - .67 * incidentActor);
            }
          }
          ` : ''}
          ${windows.length ? /* glsl */ `
          float back = max(ws.z + 8.88, 0.0);
          vec2 wall = ws.xy + back * vec2(-.49, .63);
          float pane = 0.0;
          for (int i = 0; i < ${windows.length}; i++) {
            vec2 border = abs(wall - incidentWindows[i]);
            float soft = .08 + back * .026;
            float glass = 1.0 - smoothstep(2.48 - soft, 2.48 + soft, max(border.x, border.y));
            pane = max(pane, glass * (.23 + .77 * smoothstep(.04, .13 + soft, min(border.x, border.y))));
          }
          float room = daylight * (1.0 - .68 * incidentActor) * smoothstep(.18, 2.0, back)
            * (1.0 - smoothstep(${((chapter?.outdoors ?? 80) - 2).toFixed(2)}, ${(chapter?.outdoors ?? 80).toFixed(2)}, ws.x));
          outgoingLight *= mix(vec3(1.0), mix(vec3(.66, .72, .87), vec3(1.51, 1.33, 1.03), pane), room);
          ` : ''}
          if (incidentActor > 0.5) {
            // Soft bounce from camera left and a narrow sheen on the sunward edge.
            float wrap = saturate(.52 + dot(normal, vec3(-.34, .24, .38)));
            vec3 bounce = mix(vec3(.055, .087, .14), vec3(.205, .168, .133), daylight);
            outgoingLight += pigment * wrap * bounce;
            // Separate the warm key from the cool sky reflected along the
            // opposite cheek. Retain the pigment of the carved face and hair.
            float skyward = saturate(dot(normal, vec3(.79, .46, .06)));
            float sheen = placeRimEdge * placeRimEdge;
            vec3 edge = placeRimColour * (.14 + .72 * daylight) * placeRimFacing;
            edge += vec3(.105, .174, .242) * skyward * (1.0 - placeRimFacing);
            outgoingLight += sqrt(pigment) * sheen * edge;
          }
        }
        #include <opaque_fragment>`);
    },
  };
}
