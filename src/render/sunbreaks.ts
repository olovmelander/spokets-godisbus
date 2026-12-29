import { Matrix3, Vector3, Vector4, type PerspectiveCamera } from 'three';
import type { PlaceId } from '../sim/types';
import type { Tier } from './quality';

/**
 * Sun through gaps between the high branches. The wood, the path and the
 * suspended pollen all sample this field in world space. A change in the
 * spacing of the gaps bends their edges together as the wind moves them.
 */
export const SUNBREAKS = /* glsl */ `
  float sunbreak(sampler2D field, vec3 p, float t) {
    vec2 plane = p.xz + p.y * vec2(.62, .32);
    float lane = plane.x + plane.y * .128;
    float shift = .065 * sin(.51 * t + lane * .71);
    float n = textureLod(field, vec2(lane * .031, .45 + .009 * sin(t * .22)), 2.0).r;
    float across = fract((lane + (n - .5) * 2.6 + shift) / 9.35) - .5;
    float core = exp(-128. * across * across);
    float edge = exp(-300. * (across + .161) * (across + .161));
    float broad = exp(-19. * across * across);
    vec2 uv = vec2(lane * .47 + shift * .16, .64 + .017 * plane.y - .012 * cos(.37 * t));
    float twigs = textureLod(field, uv, 1.65).r;
    float leaf = smoothstep(.29, .72, twigs);
    return (.65 * core + .26 * broad + .36 * edge) * (.18 + .98 * leaf);
  }
`;

/** A pair of lit layers at different distances gives parallax in a tracking shot.
 * The camera matrix matters for the angled story shots and the trip over the water. */
export function createAirLayers() {
  const basis = new Matrix3(), eye = new Vector3(), amount = new Vector4();
  return {
    basis, eye, amount,
    set(camera: PerspectiveCamera, place: PlaceId, tier: Tier, time: number, daylight: number, storm: boolean) {
      const rich = tier === 'high' || tier === 'ultra';
      const sun = place === 'forest' ? 1 : place === 'garden' ? .54 : 0;
      const mist = place === 'bog' ? .29 : place === 'forest' ? .155 : place === 'garden' ? .072
        : place === 'mountain' || place === 'dusk' ? .12 : 0;
      amount.set(rich && !storm ? sun * daylight : 0, rich ? mist : 0, time, tier === 'ultra' ? 1 : 0);
      if (!rich || !mist) return;
      eye.setFromMatrixPosition(camera.matrixWorld);
      const slope = Math.tan(camera.fov * Math.PI / 360) / camera.zoom;
      basis.setFromMatrix4(camera.matrixWorld);
      const m = basis.elements;
      for (let i = 0; i < 3; i++) {
        m[i]! *= slope * camera.aspect;
        m[3 + i]! *= slope;
        m[6 + i]! *= -1;
      }
    },
  };
}

export const AIR_LAYERS = /* glsl */ `
  uniform sampler2D tAirNoise;
  uniform mat3 layerBasis;
  uniform vec3 layerEye;
  uniform vec4 layerAmount;
  ${SUNBREAKS}
  float curtains(vec3 dir, float distanceToSurface, float layer, float ground, float time) {
    float depth = (layerEye.z + layer) / max(.3, -dir.z);
    vec3 at = layerEye + dir * depth;
    float beam = sunbreak(tAirNoise, at, time);
    float clear = smoothstep(-1.9, .85, distanceToSurface - depth);
    float tall = smoothstep(-1.5, 6.0, at.y - ground);
    return beam * clear * (.24 + .76 * tall);
  }
  vec3 suspendedLight(vec3 image, vec2 uv, float dist, float ground, float shafts, vec3 fog) {
    if (layerAmount.y == 0.) return image;
    vec3 dir = layerBasis * vec3(uv * 2. - 1., 1.);
    float t = layerAmount.z;
    // A slowly drifting bank of mist. Its height follows the terrain under
    // the camera. The ground and any near silhouettes occlude it.
    float depth = (layerEye.z + 6.) / max(.3, -dir.z);
    vec3 at = layerEye + dir * depth;
    vec2 wind = vec2(.121, .016) * t;
    vec2 p = (at.xy - vec2(0., ground) - wind) * vec2(.06, .23);
    float cloud = textureLod(tAirNoise, p, 1.).r;
    float tuft = textureLod(tAirNoise, p * 1.77 + vec2(.005 * t, 0.), 1.).r;
    float height = at.y - ground - .45 + (cloud - .5) * 1.9;
    float foggy = smoothstep(.21, .71, cloud * .63 + tuft * .37) * exp(-.72 * height * height);
    float band = smoothstep(.4, 7.5, dist - layerEye.z);
    image = mix(image, fog * 1.14, layerAmount.y * foggy * band);
    if (layerAmount.x > 0.) {
      float light = curtains(dir, dist, 1.55, ground, t);
      if (layerAmount.w > .5) light += .57 * curtains(dir, dist, 5.85, ground, t);
      // Use the existing shaft mask as an indication of how open the sky is.
      vec3 scatter = vec3(1., .782, .458) * light * (.235 + .26 * shafts);
      image += scatter * layerAmount.x;
    }
    return image;
  }
`;
