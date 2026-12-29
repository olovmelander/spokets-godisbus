import { Vector4, type MeshBasicMaterial } from 'three';
import { DAPPLE_CLOCK } from '../ground-detail';
import { reliefMap } from '../relief';
import type { PlaceLook } from './kit';

type Sun = { x: number; y: number; wide: number };

/** A thin deck of moving cloud on the existing sky triangle. The painted
 * horizon, the match with the shaft mask and the silhouettes in front stay
 * intact. Dark storm skies never pick up the daylight disc. */
export function cloudLight(material: MeshBasicMaterial, look: PlaceLook, sun?: Sun) {
  const mountain = look.id === 'mountain', evening = look.id === 'dusk';
  const dim = evening || !!look.noSun;
  const shape = new Vector4(sun?.x ?? .27, 1 - (sun?.y ?? .315), sun ? sun.wide / 2 : 0, 0);
  const old = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '-clouds-' + look.id + (dim ? '-dim' : '');
  material.onBeforeCompile = (shader, renderer) => {
    old.call(material, shader, renderer);
    Object.assign(shader.uniforms, { skyShape: { value: shape }, skyNoise: { value: reliefMap() }, skyTime: DAPPLE_CLOCK });
    shader.vertexShader = 'varying vec2 skyCoord;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      skyCoord = uv;`);
    shader.fragmentShader = /* glsl */ `
      varying vec2 skyCoord;
      uniform vec4 skyShape;
      uniform sampler2D skyNoise;
      uniform float skyTime;
      float vapour(vec2 p) {
        float head = textureLod(skyNoise, p, 0.).r;
        vec2 curl = textureLod(skyNoise, .55 * p + .27, 0.).rg - .5;
        p += .24 * curl;
        vec2 slant = mat2(.79, .61, -.61, .79) * p;
        return .43 * head + .32 * textureLod(skyNoise, slant * 2.3, .5).r
          + .18 * textureLod(skyNoise, p * 5.14, 1.).r
          + .07 * textureLod(skyNoise, slant * 10.1, 1.65).r;
      }
    ` + shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
      #include <map_fragment>
      if (skyShape.w > 0.) {
        vec2 towards = (skyShape.xy - skyCoord) * vec2(skyShape.w, 1.);
        float d = length(towards);
        float high = smoothstep(.40, .80, skyCoord.y);
        vec2 flow = vec2(skyCoord.x * skyShape.w, skyCoord.y);
        flow = flow * vec2(.62, 1.48) + vec2(-.0038 * skyTime, .87);
        float vap = vapour(flow);
        float bank = smoothstep(.415, .68, vap) * high;
        vec3 base = diffuseColor.rgb;
        vec3 shade = base * ${dim ? 'vec3(.46, .52, .68)' : mountain ? 'vec3(.51, .49, .72)' : 'vec3(.62, .71, .86)'};
        vec3 scatter = ${dim ? 'vec3(.14, .16, .26)' : mountain ? 'vec3(1., .50, .235)' : 'vec3(1., .89, .73)'};
        float edge = smoothstep(.39, .55, vap) * (1. - smoothstep(.55, .66, vap));
        float nearSun = exp(-2.6 * d);
        vec3 body = mix(shade, scatter * diffuse, edge * (.32 + .44 * nearSun));
        diffuseColor.rgb = mix(base, body, bank * .81);
        if (skyShape.z > 0.) {
          // A narrow inner corona, and warm forward scattering through thinner cloud.
          float veil = 1. - .86 * bank;
          float core = 1. - smoothstep(.56, 1.16, d / skyShape.z);
          diffuseColor.rgb += diffuse * vec3(1., .72, .395) * veil *
            (1.98 * core + .84 * exp(-20. * d) + .42 * exp(-4.3 * d) + .24 * high * edge * nearSun);
        }
      }`);
  };
  return (aspect: number, enabled: boolean) => { shape.w = enabled ? aspect : 0; };
}
