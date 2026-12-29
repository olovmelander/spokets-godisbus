import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';
import { sequence } from '../../dressing/kit';

/**
 * Small plants seen in profile against the light. The cross-section of a blade
 * folds in two. Its midrib, tip and shaded foot keep different pigments even
 * after the sun has set. Wind is applied to the assembled plant by understory.
 */
export type Wildflower = 'rush' | 'starflower' | 'juniper';
export function wildflower(name: Wildflower): BufferGeometry {
  const pos: number[] = [], rgb: number[] = [], indices: number[] = [];
  const random = sequence(117);
  const c = new Color();
  function blade(start: Vector3, yaw: number, reach: number, rise: number, bend: number, width: number,
    ink: string, steps = 3, stem = false, tip = 1.33) {
    const dx = Math.cos(yaw), dz = Math.sin(yaw), twist = (random() - .5) * 1.25;
    c.set(ink);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const along = reach * t * (.66 + .34 * t);
      const w = width * (stem ? 1 - .5 * t : .02 + Math.sin(Math.PI * t));
      const shade = .41 + (tip - .41) * t;
      const offset = pos.length / 3;
      for (const side of [-1, 0, 1]) {
        const y = start.y + rise * t + bend * t * (1 - t);
        pos.push(start.x + dx * along - side * dz * w,
          y + w * (side ? side * twist * t : .42), start.z + dz * along + side * dx * w);
        const brightness = shade * (side ? .91 : 1.1);
        rgb.push(c.r * brightness, c.g * brightness, c.b * brightness);
      }
      if (k) for (let i = offset; i < offset + 2; i++) indices.push(i - 3, i, i - 2, i, i + 1, i - 2);
    }
    return new Vector3(start.x + dx * reach, start.y + rise, start.z + dz * reach);
  }
  const base = new Vector3(0, -.12, 0);
  if (name === 'rush') {
    // Tall seed heads carried on a curve, with the fine awns catching the sky.
    for (let i = 0; i < 10; i++) {
      const a = i * 2.4;
      blade(base, a, .17 + random() * .28, .23 + random() * .32, .62, .022, '#94a45a', 4);
    }
    for (let i = 0; i < 3; i++) {
      const a = i * 2.4 + .05, length = .57 + .27 * random();
      const ear = blade(base, a, .23, length, .22, .012, '#b1a367', 4, true);
      const tip = blade(ear, a, .11, .26, .12, .009, '#cfba80', 3, true);
      for (let k = 0; k < 12; k++) {
        const t = k / 12;
        const foot = ear.clone().lerp(tip, t);
        foot.y += .10 * t * (1 - t);
        blade(foot, k * 2.4, .046 - t * .026, .085, .06, .012, '#d7c693', 2, false, 1.68);
      }
    }
  } else if (name === 'starflower') {
    // The woodland starflower has a whorl of pointed leaves and seven pale petals.
    const tip = blade(base, .5, .15, .95, .15, .020, '#668448', 5, true);
    for (let i = 0; i < 8; i++) {
      const at = base.clone().lerp(tip, .41 + .11 * random());
      blade(at, .19 + i * 2.4, .33 + random() * .14, .02 + random() * .18, .42, .103, '#668c41', 4);
    }
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * 2 * i / 7;
      blade(tip, a, .158, .058 - .10 * Math.sin(a), -.039, .057, '#f3f5e9', 4);
      blade(tip, a, .04, .055, .025, .017, '#e1d698', 2);
    }
  } else {
    // Short, wind-pruned sprays rooted in the ledges of the ridge.
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4;
      const root = base.clone();
      const stem = blade(root, a, .36 + random() * .37, .44 + random() * .58, 0, .032, '#635642', 3, true);
      for (let k = 1; k < 13; k++) {
        const t = k / 13, p = root.clone().lerp(stem, t);
        for (const side of [-1, 1]) {
          blade(p, a + side * (1.34 + random() * .44), .28 - t * .19, .16 + random() * .09,
            .06, .053 - .022 * t, k % 3 ? '#4c694e' : '#73926b', 2);
        }
      }
    }
  }
  const result = new BufferGeometry();
  result.setIndex(indices);
  result.setAttribute('position', new Float32BufferAttribute(pos, 3));
  result.setAttribute('color', new Float32BufferAttribute(rgb, 3));
  result.computeVertexNormals();
  return result;
}
