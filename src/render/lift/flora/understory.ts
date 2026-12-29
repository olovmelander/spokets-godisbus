import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh,
  MeshStandardMaterial, Object3D, type Group,
} from 'three';
import type { ChapterData } from '../../../sim/types';
import { bankLip, floorDrop, forwardAt } from '../../dressing/ground';
import { heightAt, landscape, sequence, surfaceAt } from '../../dressing/kit';
import type { Tier } from '../../quality';
import { sway } from '../../wind';
import { wildflower, type Wildflower } from './wildflowers';
import { PLANT } from './light';

type Species = 'grass' | 'sorrel' | 'bracken';
type PlantKind = Species | Wildflower;
type Point = [number, number, number];
type Plant = { x: number; y: number; z: number; size: number; width: number; yaw: number; tint: Color };

/** A shoot is a folded ribbon with a lighter midrib. Twist the cross section towards
 * the tip so that a grazing light can pick out just one half of a leaf. */
function sprig(kind: Species) {
  const pos: number[] = [], rgb: number[] = [], indices: number[] = [];
  const random = sequence(kind === 'grass' ? 39 : kind === 'sorrel' ? 55 : 91);
  function ribbon(start: Point, angle: number, reach: number, rise: number, bend: number, width: number,
    tone: number, leaf: boolean, segments: number) {
    const dx = Math.cos(angle), dz = Math.sin(angle), twist = random() - .5;
    const at = (t: number): Point => [
      start[0] + dx * reach * t * (.45 + .55 * t),
      start[1] + t * (rise + bend * (1 - t)),
      start[2] + dz * reach * t * (.45 + .55 * t),
    ];
    for (let k = 0; k <= segments; k++) {
      const t = k / segments, [x, y, z] = at(t);
      const w = width * (leaf ? .035 + Math.sin(Math.PI * t) : (1 - .98 * t * t));
      const light = tone * (leaf ? .56 + .5 * t : .12 + .96 * t);
      const offset = pos.length / 3;
      for (const side of [-1, 0, 1]) {
        pos.push(x - side * dz * w, y + w * (side === 0 ? .3 : side * twist * t), z + side * dx * w);
        const value = light * (side === 0 ? 1.16 : .89);
        rgb.push(value * (.68 + .36 * t), value, value * (1.14 - .22 * t));
      }
      if (k) for (let i = offset; i < offset + 2; i++) indices.push(i - 3, i, i - 2, i, i + 1, i - 2);
    }
    return at;
  }

  for (let i = 0; i < (kind === 'grass' ? 10 : kind === 'sorrel' ? 4 : 3); i++) {
    const a = i * 2.4 + random(), side = .09 + random() * .28;
    const root: Point = [side * Math.cos(a), -.1, side * Math.sin(a)];
    const shade = .64 + .5 * random();
    if (kind === 'grass') {
      ribbon(root, a, .15 + random() * .65, .34 + random() * .72, .4 + random() * .6, .025 + random() * .025, shade, false, 3);
    } else if (kind === 'sorrel') {
      const stem = ribbon(root, a, .16 + random() * .24, .45 + random() * .46, .22, .024, shade, false, 3);
      for (let l = 0; l < 3; l++) for (const s of [-1, 1]) {
        ribbon(stem(1), a + l * 2.094 + s * .36, .34, .06, .23, .144, shade, true, 4);
      }
    } else {
      const stem = ribbon(root, a, 1.05, .52 + random() * .42, 1.25, .026, shade, false, 6);
      for (let k = 2; k <= 9; k++) for (const s of [-1, 1]) {
        const length = (.42 - k * .032) * (.8 + random() * .35);
        ribbon(stem(.098 * k), a + s * (1.4 - .06 * k), length, .08, .18, length * .2, shade * (.65 + k * .05), true, 3);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new Float32BufferAttribute(rgb, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const DENSITY = { low: 0, phone: .22, mid: .4, high: .72, ultra: 1 };

/** Ground cover in short, frustum-culled stretches. Instances are placed in random order so
 * reducing the density preserves every part of the route. No colliders or depth-only cards. */
export function understory(source: ChapterData, parent: Group) {
  const chapter = landscape(source);
  const own = chapter.place;
  if (!own || own === 'village' || own === 'home') return;
  const rock = own === 'mountain' || own === 'dusk';
  const bog = own === 'bog';
  const grassland = own === 'garden';
  const young = new Color(grassland ? '#91ac5b' : bog ? '#a48b56' : rock ? '#a9996b' : '#80a65e');
  const deep = new Color(grassland ? '#386227' : bog ? '#6d5929' : rock ? '#435540' : '#245139');
  const material = new MeshStandardMaterial({ roughness: .67, side: DoubleSide, vertexColors: true });
  sway(material, .055);
  const before = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'understory-v1';
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, { leafLight: PLANT.leafLight, leafSun: PLANT.leafSun });
    shader.fragmentShader = 'uniform vec3 leafLight, leafSun;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
      float translucent = max(0.0, -dot(normal, mat3(viewMatrix) * leafSun));
      outgoingLight += diffuseColor.rgb * leafLight * (0.12 + 0.7 * translucent);
      #include <opaque_fragment>`);
  };
  const shapes = new Map<PlantKind, BufferGeometry>();
  const shape = (kind: PlantKind) => {
    if (!shapes.has(kind)) shapes.set(kind, kind === 'grass' || kind === 'sorrel' || kind === 'bracken'
      ? sprig(kind) : wildflower(kind));
    return shapes.get(kind)!;
  };
  const dummy = new Object3D(), batches: InstancedMesh[] = [];
  const end = chapter.ground[chapter.ground.length - 1]!.x;
  const span = 12;
  for (let start = chapter.ground[0]!.x; start < end; start += span) {
    const random = sequence(1321 + Math.round(start * 71));
    const plants: Record<PlantKind, Plant[]> = { grass: [], sorrel: [], bracken: [], starflower: [], rush: [], juniper: [] };
    const rate = rock ? 4 : bog ? 13 : grassland ? 27 : 21;
    for (let i = 0; i < rate * span; i++) {
      const x = start + span * random();
      const surface = surfaceAt(chapter, x);
      if (x > end || (surface && surface !== 'moss' && surface !== 'earth')) continue;
      const front = random() < .61;
      let z = front ? 1.1 + 3.1 * random() : -.92 - 2.93 * random();
      let drop = floorDrop(chapter, x, z);
      const level = heightAt(chapter, x);
      if (front && rock) {
        // The rock has a vertical face and then a small shelf. The grass on
        // that shelf must follow the actual cut, never the lawn's slope.
        if (forwardAt(chapter, x) < .999) continue;
        z = 1.27 + .42 * random();
        drop = .98 + (z - 1.22) * (.36 / .53);
      } else if (front && bog) {
        const rim = bankLip(chapter, x, 1.29 + random() * .57);
        if (rim.z < 1.1) continue;
        z = rim.z;
        drop = level - rim.y;
      }
      if (drop === null) continue;
      const y = level - drop;
      if ((chapter.water ?? []).some(w => x >= w.from - .22 && x <= w.to + .22 && y < w.y + .05)) continue;
      if (Math.abs(heightAt(chapter, x + .24) - heightAt(chapter, x - .24)) > .32) continue;
      // Leave both the path and its near lip clear. Taller fronds stand behind him.
      const lush = .5 + .27 * Math.sin(2.4 * x + z * 2) + .21 * Math.sin(5.1 * x - z * 3);
      const species = !rock && !bog && !grassland && !front && random() < .075 ? 'bracken'
        : !rock && !bog && random() < .22 ? 'sorrel' : 'grass';
      const h = (species === 'bracken' ? .64 + random() * .55 : (.14 + lush * .34) * (.5 + random()))
        * (front ? Math.min(1.05, z * .39) : 1) * (rock ? .56 : 1);
      const size = front ? Math.min(h, .22 + .27 * drop, (z - .46) / 2.13) : h;
      const tint = deep.clone().lerp(young, .13 + random() * .56 + .21 * lush);
      if (random() < (bog ? .23 : .045)) tint.set('#a48555');
      plants[species].push({ x, y, z, size, width: size * (1 + random() * .63), yaw: random() * 6.28, tint });
    }
    // Distinct small colonies. Use independent random numbers so ornaments
    // never move the original ferns or the path's border when a species changes.
    const patch = sequence(641 + Math.round(start * 73));
    const groups = rock ? 16 : bog ? 12 : 9;
    for (let i = 0; i < groups; i++) {
      const centre = start + patch() * span;
      const kind = rock ? (patch() < .61 ? 'juniper' : 'rush')
        : bog || patch() < (grassland ? .41 : .21) ? 'rush' : 'starflower';
      const front = !rock && !bog && patch() < .29;
      const depth = front ? 1.7 + 1.55 * patch() : -1.32 - patch() * 2.63;
      const high = kind === 'rush' ? (rock ? .65 : 1.65) : kind === 'starflower' ? .61 : .67;
      const count = 2 + Math.floor(patch() * 4);
      for (let j = 0; j < count; j++) {
        const x = centre + (patch() - .5) * 1.18, z = depth + .4 * (patch() - .5);
        if (x > end || x < chapter.ground[0]!.x) continue;
        const surface = surfaceAt(chapter, x);
        if (surface && surface !== 'moss' && surface !== 'earth') continue;
        if (Math.abs(heightAt(chapter, x + .24) - heightAt(chapter, x - .24)) > .28) continue;
        const drop = floorDrop(chapter, x, z);
        if (drop === null) continue;
        const y = heightAt(chapter, x) - drop;
        if ((chapter.water ?? []).some(w => x >= w.from - .22 && x <= w.to + .22 && y < w.y + .05)) continue;
        const height = high * (.56 + .61 * patch());
        const size = front ? Math.min(height, .11 + .62 * drop) : height;
        const width = Math.min(size * (.79 + patch() * .52), front ? (z - .46) / 1.32 : -z - .42);
        const tint = new Color().setScalar(.65 + .44 * patch());
        plants[kind].push({ x, y: y - .025, z, size, width, yaw: patch() * Math.PI * 2, tint });
      }
    }
    for (const kind of Object.keys(plants) as PlantKind[]) {
      const spots = plants[kind];
      if (!spots.length) continue;
      const mesh = new InstancedMesh(shape(kind), material, spots.length);
      mesh.name = 'understory-' + kind;
      mesh.userData.rich = true;
      spots.forEach(({ x, y, z, size, width, yaw, tint }, i) => {
        dummy.position.set(x, y, z);
        dummy.scale.set(width, size, width);
        dummy.rotation.y = yaw;
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, tint);
      });
      // A low-density first frame must not shrink the bounds for a later upgrade.
      mesh.computeBoundingSphere();
      batches.push(mesh);
      parent.add(mesh);
    }
  }
  return (tier: Tier) => {
    for (const batch of batches) batch.count = Math.ceil(batch.instanceMatrix.count * DENSITY[tier]);
  };
}
