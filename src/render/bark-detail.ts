import { RELIEF, reliefMap } from './relief';
import { Float32BufferAttribute, type BufferGeometry, type MeshStandardMaterial } from 'three';
import { CLOSE_DETAIL } from './ground-detail';

/**
 * Bark seen close (the graphics pass of 6 November 2026; Olov: "träd ... kan vi göra snyggare", and Unravel's trees
 * as the measure). The stems by the ledges, which he climbs past at arm's length, were strips of flat colour. A
 * shape's corners say whether they are bark, and which way it runs (`BARK_UP` on a stem, `BARK_ALONG` on a bough
 * lying along the path); this draws on them, from where on the tree a point is:
 * - a spruce's thin scaly bark: small plates with darker edges between them;
 * - longer darker cracks running with the wood;
 * - here and there grey-green crust lichen.
 * It fades where it would be finer than a few pixels, so that nothing shimmers.
 */
export const BARK_UP = 1;
export const BARK_ALONG = 2;
/**
 * Not bark but the mountain's granite (Olov: "stenar ... kan vi göra snyggare"): its grain of dark and pale
 * crystals, darker streaks where rain runs down its sides, and yellow-green map lichen and pale crust lichen in
 * rings on it, laid on from all three sides so that no face is stretched.
 */
export const STONE = 3;
/**
 * A sawn board that moves (the planks he pushes and pulls): its grain is laid on from its own shape, not from
 * where it is, so that it goes with it. Fine lines along it, the arcs of the growth rings, now and then a knot.
 */
export const PLANK = 4;
/** Sawn timber standing on end. */
export const POST = 5;

/** Marks a shape's corners as bark that runs one way: up a stem or along a bough. */
export function barky(shape: BufferGeometry, run: number): BufferGeometry {
  shape.setAttribute('barky', new Float32BufferAttribute(new Float32Array(shape.getAttribute('position').count).fill(run), 1));
  return shape;
}

/** What is not bark: every shape merged with bark must say so, for merged shapes must have the same attributes. */
export function notBark(shape: BufferGeometry): BufferGeometry {
  return shape.hasAttribute('barky') ? shape : barky(shape, 0);
}

const patched = new WeakSet<MeshStandardMaterial>();

export function barkDetail(material: MeshStandardMaterial): void {
  if (patched.has(material)) return;
  patched.add(material);
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}:bark-detail-v9`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    // Drawn on Mid and High only, as the ground's detail is (./ground-detail.ts).
    shader.uniforms.closeDetail = CLOSE_DETAIL;
    shader.uniforms.reliefTile = { value: reliefMap() };
    shader.vertexShader = 'attribute float barky;\nvarying float vBarky;\nvarying vec3 vBarkAt;\nvarying vec3 vBarkOwn;\n' + shader.vertexShader.replace('#include <project_vertex>', /* glsl */ `
      vBarky = barky;
      vBarkOwn = transformed;
      vec4 barkWorld = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        barkWorld = instanceMatrix * barkWorld;
      #endif
      vBarkAt = (modelMatrix * barkWorld).xyz;
      #include <project_vertex>`);
    shader.fragmentShader = RELIEF + /* glsl */ `uniform float closeDetail;
      varying float vBarky;
      varying vec3 vBarkAt;
      varying vec3 vBarkOwn;
      float barkHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float barkNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(barkHash(i), barkHash(i + vec2(1.0, 0.0)), u.x), mix(barkHash(i + vec2(0.0, 1.0)), barkHash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      ` + shader.fragmentShader.replace('#include <normal_fragment_maps>', /* glsl */ `
      #include <normal_fragment_maps>
      if (closeDetail < 0.5) {
      } else if (vBarky > 3.5) {
        // Along the board, and across it on whichever face is seen.
        vec2 grainAt = vBarky > 4.5 ? vec2(vBarkOwn.y, vBarkOwn.x + vBarkOwn.z)
          : vec2(vBarkOwn.x, vBarkOwn.y + vBarkOwn.z);
        float grainPixel = length(fwidth(grainAt));
        float grainNear = 1.0 - smoothstep(0.006, 0.025, grainPixel);
        float grainMid = 1.0 - smoothstep(0.02, 0.08, grainPixel);
        vec3 board = diffuseColor.rgb;
        float lines = barkNoise(vec2(grainAt.x * 0.9, grainAt.y * 46.0));
        board *= 1.0 + (lines - 0.5) * 0.3 * grainNear;
        float rings = sin((grainAt.y + 0.18 * barkNoise(vec2(grainAt.x * 0.6, 3.0))) * 70.0);
        board *= 1.0 - 0.1 * smoothstep(0.6, 1.0, rings) * grainMid;
        board *= 0.92 + 0.16 * barkNoise(grainAt * vec2(0.5, 3.0) + 8.0);
        vec2 knotCell = vec2(floor(grainAt.x / 2.2), 0.0);
        vec2 knot = (grainAt - vec2((knotCell.x + 0.3 + 0.4 * barkHash(knotCell)) * 2.2, 0.35 * (barkHash(knotCell + 3.0) - 0.5))) * vec2(0.6, 1.0);
        float knotted = step(0.45, barkHash(knotCell + 7.0)) * (1.0 - smoothstep(0.03, 0.06, length(knot))) * grainMid;
        board *= 1.0 - 0.5 * knotted;
        vec4 cut = texture2D(reliefTile, grainAt * vec2(.076, .54));
        float check = 1. - smoothstep(.015, .18, cut.b + .21 * (lines - .5));
        board *= 1. + (.32 * (cut.r - .5) + .42 * (cut.a - .5) - .37 * check) * grainMid;
        normal = reliefNormal(normal, -vViewPosition, (.012 * cut.b + .007 * lines - .01 * check) * grainMid);
        diffuseColor.rgb = board;
      } else if (vBarky > 2.5) {
        vec3 stoneUp = normalize(normal * mat3(viewMatrix));
        vec3 side = pow(abs(stoneUp), vec3(4.0));
        side /= side.x + side.y + side.z;
        vec3 p = vBarkAt;
        float stonePixel = length(fwidth(p));
        float stoneNear = 1.0 - smoothstep(0.015, 0.05, stonePixel);
        float stoneMid = 1.0 - smoothstep(0.05, 0.16, stonePixel);
        #define STONE_TRI(f, k) (barkNoise(p.yz * (k) + f) * side.x + barkNoise(p.xz * (k) + f) * side.y + barkNoise(p.xy * (k) + f) * side.z)
        vec3 stone = diffuseColor.rgb;
        // Where moss grows on it (its corners are green), the moss stays moss.
        float stoneBare = 1.0 - smoothstep(0.004, 0.03, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
        // Mottled at a hand's breadth, and the grain of the granite: dark and pale crystals.
        stone *= 0.86 + 0.28 * STONE_TRI(2.0, 1.6);
        float grain = STONE_TRI(9.0, 38.0);
        stone *= 1.0 + (smoothstep(0.62, 0.8, grain) * 0.19 - (1.0 - smoothstep(0.2, 0.36, grain)) * 0.22) * stoneNear;
        // Where rain runs down the sides: darker streaks, long and narrow.
        float streak = barkNoise(vec2((p.x + p.z) * 7.0, p.y * 0.7)) * (1.0 - side.y);
        stone *= 1.0 - 0.22 * smoothstep(0.55, 0.85, streak) * stoneMid;
        // Lichen: map lichen in yellow-green islands, crust lichen in pale rings, more on the tops.
        float map = smoothstep(0.7, 0.78, STONE_TRI(31.0, 2.6)) * stoneMid * (0.5 + 0.5 * side.y);
        stone = mix(stone, vec3(0.5, 0.55, 0.16) * (0.8 + 0.4 * STONE_TRI(5.0, 24.0)), 0.6 * map);
        float crust = STONE_TRI(47.0, 5.5) * 0.75 + STONE_TRI(13.0, 21.0) * 0.25;
        float ring = smoothstep(0.66, 0.7, crust) * (1.0 - smoothstep(0.72, 0.76, crust)) * stoneNear;
        stone = mix(stone, vec3(0.72, 0.73, 0.68) * dot(stone, vec3(0.33)) * 2.4, 0.22 * ring + 0.18 * smoothstep(0.7, 0.8, crust) * stoneMid);
        // Slabs break into layers along the bedding plane. Project obliquely to
        // carry the seams (and the pale quartz at their lips) around corners.
        vec2 face = vec2(p.x - .48 * p.z, p.y + .22 * p.x + .43 * p.z);
        vec4 fold = texture2D(reliefTile, face * vec2(.091, .173));
        vec2 bed = face * vec2(.039, .135) + vec2(.01, .042) * (fold.r - .5);
        vec4 sheet = texture2D(reliefTile, bed);
        vec4 flint = texture2D(reliefTile, face * .265 + .076 * sheet.r);
        float split = 1. - smoothstep(.015, .18, sheet.b + .21 * (flint.g - .5));
        float vein = (1. - smoothstep(.04, .125, abs(sheet.b - .27))) * smoothstep(.45, .68, fold.r);
        float weather = smoothstep(.21, .77, sheet.r * .6 + fold.r * .4);
        stone *= mix(vec3(.71, .76, .9), vec3(1.37, 1.12, .98), weather);
        stone *= 1.0 + (.34 * (sheet.a - .5) + .43 * (flint.g - .5) - .56 * split) * stoneMid;
        stone += sqrt(stone) * vec3(.16,.15,.13) * vein * stoneMid;
        float strata = .044 * sheet.b + .053 * sheet.r + .013 * flint.g - .021 * split;
        normal = reliefNormal(normal, -vViewPosition, strata * stoneBare * stoneMid);
        roughnessFactor = mix(roughnessFactor, .84 - .2 * vein + .11 * flint.g, stoneBare);
        // The moss on it is a carpet of shoot tips with the dark between them, as the cushions' is
        // (./lift/flora/light.ts): a tip in each little cell, where the stone's face cuts through it.
        vec3 mossQ = p * 34.0;
        vec3 mossCell = floor(mossQ);
        vec3 mossOff = vec3(barkHash(mossCell.xy + mossCell.z * 7.31), barkHash(mossCell.yz + 3.1), barkHash(mossCell.zx + 5.7)) - 0.5;
        float mossTip = 1.0 - smoothstep(0.1, 0.4, length(fract(mossQ) - 0.5 - mossOff * 0.3));
        float mossNear = 1.0 - smoothstep(0.5, 1.2, stonePixel * 34.0);
        vec3 moss = diffuseColor.rgb * (0.8 + 0.25 * STONE_TRI(23.0, 7.0)) * mix(0.82, 0.62 + 0.62 * mossTip, mossNear);
        diffuseColor.rgb = mix(moss, stone, stoneBare);
      } else if (vBarky > 0.5) {
        // Round the tree and along it: up a stem, or along a bough that lies along the path.
        vec2 bark = vBarky < 1.5 ? vec2(vBarkAt.x + vBarkAt.z, vBarkAt.y) : vec2(vBarkAt.y + vBarkAt.z, vBarkAt.x);
        float barkPixel = length(fwidth(bark));
        float barkNear = 1.0 - smoothstep(0.012, 0.04, barkPixel);
        float barkMid = 1.0 - smoothstep(0.03, 0.1, barkPixel);
        // The scales: small plates of uneven size, each its own tone, with dark edges between them. Each row
        // is shifted by its own amount and the plates lean with the wood's wander, so no grid shows.
        vec2 scaleAt = vec2(bark.x * 15.0 + 0.35 * barkNoise(bark * vec2(4.0, 1.5)), bark.y * 6.5);
        scaleAt.x += barkHash(vec2(floor(scaleAt.y), 3.7)) * 7.0;
        vec2 inScale = fract(scaleAt) - 0.5;
        float scaleTone = barkHash(floor(scaleAt));
        float scaleSize = 0.36 + 0.12 * barkHash(floor(scaleAt) + 5.3);
        float scaleEdge = smoothstep(scaleSize, 0.5, length(inScale * vec2(1.0, 0.8)));
        vec3 barkColour = diffuseColor.rgb * (0.86 + 0.28 * scaleTone);
        barkColour *= 1.0 - 0.26 * scaleEdge * barkNear;
        // Long cracks with the wood, and the light and dark of the bark at a larger size.
        float crack = 1.0 - smoothstep(0.0, 0.05, abs(barkNoise(vec2(bark.x * 9.0, bark.y * 0.8)) - 0.5));
        barkColour *= 1.0 - 0.4 * crack * barkMid;
        barkColour *= 0.88 + 0.24 * barkNoise(bark * vec2(3.0, 0.9) + 4.0);
        // Crust lichen, grey-green, in small speckled patches.
        float lichenAt = barkNoise(bark * vec2(9.0, 5.0) + 17.0) * 0.7 + barkNoise(bark * 31.0) * 0.3;
        float lichen = smoothstep(0.7, 0.8, lichenAt) * barkNear;
        barkColour = mix(barkColour, vec3(0.36, 0.42, 0.28) * (0.75 + 0.5 * barkNoise(bark * 60.0)), 0.4 * lichen);
        vec2 grainUV = bark * vec2(0.34, 0.115);
        vec4 grain = texture2D(reliefTile, grainUV);
        vec4 chip = texture2D(reliefTile, grainUV * 2.45 + 0.12 * grain.r);
        float fissure = 1.0 - smoothstep(0.01, 0.20, grain.b + (chip.g - 0.5) * 0.36);
        float flakes = smoothstep(0.04, 0.42, chip.b) * chip.a;
        float crust = smoothstep(0.58, 0.76, 0.55 * chip.r + 0.45 * grain.r + 0.42 * (chip.g - 0.5));
        barkColour *= 0.9 + 0.52 * grain.a + 0.45 * flakes - 0.58 * fissure;
        diffuseColor.rgb = mix(barkColour, vec3(0.24, 0.33, 0.19) * (0.4 + chip.g), 0.6 * crust);
        normal = reliefNormal(normal, -vViewPosition, 0.044 * grain.b + 0.024 * flakes - 0.022 * fissure);
        roughnessFactor = 0.72 + 0.22 * chip.g;
      }`);
  };
  material.needsUpdate = true;
}
