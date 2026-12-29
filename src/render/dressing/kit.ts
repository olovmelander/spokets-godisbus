import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, LatheGeometry,
  MeshStandardMaterial, Object3D, RepeatWrapping, SRGBColorSpace, SphereGeometry, Vector2, type InstancedMesh, type Material,
} from 'three';
import { BARK_UP, STONE, barkDetail, barky } from '../bark-detail';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ChapterData, Landmark, LandmarkThing, PlaceId, SurfaceKind } from '../../sim/types';
import type { FarId } from '../backdrop';
import type { Grade } from '../grade';
import type { Ground } from './ground';
import { mossy, tufted } from '../lift/flora/light';
import { sway } from '../wind';

// What every part of the dressing uses: the type of a place's look, the small tools, the moss's colours, and
// the shapes and materials that the stretches of every place are built from.

export interface PlaceLook {
  id: PlaceId;
  grade: Grade;
  /** The haze: its colour, and where it begins and ends, counted from the play plane away from the camera. */
  haze: { colour: string; near: number; far: number };
  /** The backdrop, from the top of the picture to the bottom, and the glow where the sun stands. */
  sky: { top: string; middle: string; bottom: string; glow: string };
  hemisphere: { sky: string; ground: string; intensity: number };
  /** The sun: low, warm and from behind, so that everything on the play plane gets a bright rim. */
  sun: { colour: string; intensity: number; from: readonly [number, number, number] };
  /** A faint cool light from the camera's side: it lifts the faces that the sun leaves in shade. */
  fill: { colour: string; intensity: number };
  /** Its water, and the soft tussocks that float in it. */
  /**
   * `face` brightens the water's cut face, what he sees of it from the side and from under it in the glitter
   * bubble: its kind's colours are for daylight, and at night they were black (the light pass of 6 November 2026).
   */
  water: { colour: string; opacity: number; face?: number };
  tussock: string;
  /** Another ground than the place's own, where its own is wrong for the chapter. */
  ground?: Ground;
  /** Another place's far pictures, where this one's are wrong for the chapter. */
  far?: FarId;
  /** No sun painted in the sky: the storm hides it, or the chapter has a moon of its own. */
  noSun?: boolean;
  /** Only the far pictures beyond this depth: nearer ones would lie over the place's buildings. */
  farBeyond?: number;
}

// --- small tools ----------------------------------------------------------------------------------------

/** A fixed sequence of numbers from 0 to 1: the same scatter in every session and every screenshot. */
export function sequence(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Smooth noise from 0 to 1. */
export function noise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** The ground's height at x, read from the chapter's outline. */
export function heightAt(chapter: ChapterData, x: number): number {
  const line = chapter.ground;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    if (a.x !== b.x && x >= a.x && x <= b.x) return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
  }
  return x < line[0]!.x ? line[0]!.y : line[line.length - 1]!.y;
}

/** Whether a landmark is a thing on the floor, with a model of its own, and not a part of the kit of a place. */
export const isThing = (look: Landmark['look']): look is LandmarkThing => !['cone', 'log', 'anthill', 'stone'].includes(look);

/** The land under the things he stands on. Their models keep the collision outline's raised tops. */
export function landscape(chapter: ChapterData): ChapterData {
  if (!chapter.landmarks?.length) return chapter;
  const ground = chapter.ground.map((point, i, line) => {
    const mark = chapter.landmarks!.find(({ from, to }) => point.x >= from && point.x <= to);
    // Steps start from a floor: its edge stays where it is, and they go down from under it.
    if (mark?.look === 'stairs' && point.x === mark.from && line[i - 1]?.x !== point.x) return point;
    return mark ? { x: point.x, y: Math.min(point.y, mark.base) } : point;
  }).filter((point, i, line) => i === 0 || point.x !== line[i - 1]!.x || point.y !== line[i - 1]!.y);
  // A thing that stands on the floor has no deck under it: what it is walked on as is its own lid.
  // What is marked as its top goes, and the ground beside it runs on under it.
  const things = chapter.landmarks.filter(({ look }) => isThing(look) || look === 'stone');
  let before: NonNullable<ChapterData['surfaces']>[number] | undefined;
  const surfaces = chapter.surfaces?.slice().sort((a, b) => a.from - b.from).flatMap((s) => {
    if (!things.some(({ from, to }) => s.from >= from && s.to <= to)) return [before = s];
    return before?.to === s.from ? [before = { ...s, kind: before.kind }] : [];
  });
  // Idempotent: the dressing and a later restock can both ask for the land. The simulation is untouched.
  return { ...chapter, ground, landmarks: [], ...(surfaces ? { surfaces } : {}) };
}

/** Whether things can grow at x: fairly level ground, not the bottom of a pit, and not under water. */
export function grows(chapter: ChapterData, x: number): boolean {
  if (surfaceAt(chapter, x) !== undefined) return false;
  const here = heightAt(chapter, x);
  if ((chapter.water ?? []).some((w) => x >= w.from - 0.5 && x <= w.to + 0.5 && here < w.y)) return false;
  if (Math.abs(heightAt(chapter, x + 0.4) - here) > 0.3 || Math.abs(heightAt(chapter, x - 0.4) - here) > 0.3) return false;
  return here > Math.min(heightAt(chapter, x - 3.5), heightAt(chapter, x + 3.5)) - 2.5;
}

/** What the ground is made of at x, where the chapter says it is something else than the place's own. */
export function surfaceAt(chapter: ChapterData, x: number): SurfaceKind | undefined {
  return chapter.surfaces?.find((s) => x >= s.from && x <= s.to)?.kind;
}

/**
 * A picture drawn in code, as a texture. Drawn small, it is soft when it fills a large card. One that tiles
 * lies on ground and bark, which are seen almost edge on: it is read along the slant, so that it stays sharp
 * into the distance (the graphics card gives as much of the 8 as it has).
 */
export function drawn(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void, tiled = false): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  if (tiled) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.anisotropy = 8;
  }
  return texture;
}

/** The moss, in three greens and a gold, as numbers from 0 to 1. */
export const MOSS = [new Color('#203f29'), new Color('#446630'), new Color('#79913b'), new Color('#b4ab58')];

export function mossAt(x: number, z: number, out: Color): Color {
  const n = noise(x * 0.42 + 3, z * 0.6 + 11) * 0.65 + noise(x * 1.9, z * 2.3) * 0.35;
  const at = Math.min(2.999, Math.max(0, n * 3.4 - 0.2));
  const i = Math.floor(at);
  return out.copy(MOSS[i]!).lerp(MOSS[i + 1]!, at - i);
}

// --- L2 and L3: what grows and lies there --------------------------------------------------------------------

/** One blade of grass, standing at the origin and bending a little forward: 1 high. */
function blade(): BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const half = 0.5 * (1 - t) ** 1.4;
    position.push(-half, t, t * t * 0.28, half, t, t * t * 0.28);
    if (i < steps) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Bark for the trunks: dark, with lighter ridges running up it. Multiplied with each trunk's own colour. */
function bark(): CanvasTexture {
  const next = sequence(31);
  return drawn(128, 256, (c) => {
    c.fillStyle = '#9a8f84';
    c.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 260; i++) {
      const x = next() * 128;
      const y = next() * 256 - 256;
      // Dark furrows, and fewer pale plates of bark between them.
      const v = next() < 0.62 ? 30 + next() * 60 : 190 + next() * 65;
      c.strokeStyle = `rgba(${v},${v * 0.92},${v * 0.82},${0.35 + next() * 0.45})`;
      c.lineWidth = 1 + next() * 4;
      const bend = [(next() - 0.5) * 8, (next() - 0.5) * 8, (next() - 0.5) * 6, 60 + next() * 40];
      // Drawn again a tile higher, so that the bark joins itself where it repeats.
      for (const lift of [0, 256]) {
        c.beginPath();
        c.moveTo(x, y + lift);
        c.bezierCurveTo(x + bend[0]!, y + lift + 22, x + bend[1]!, y + lift + 44, x + bend[2]!, y + lift + bend[3]!);
        c.stroke();
      }
    }
  }, true);
}

/** The shapes and materials of the forest floor, made once and shared by every stretch. */
/** Three staggered rings of cupped florets. Keep the centre dense, let sunlight through the tips. */
function dandelion() {
  const pos: number[] = [], rgb: number[] = [], indices: number[] = [];
  for (let ring = 0; ring < 3; ring++) {
    const count = 30 - ring * 7;
    for (let k = 0; k < count; k++) {
      const a = k * Math.PI * 2 / count + .37 * ring, index = pos.length / 3;
      const c = Math.cos(a), s = Math.sin(a);
      const reach = 1 - .293 * ring + .078 * Math.sin(k * 14.3);
      const up = .36 + .24 * ring + .11 * Math.sin(2.4 * k);
      const point = (r: number, y: number, w: number, green: number) => {
        pos.push(c * r - w * s, y, s * r + w * c);
        rgb.push(.98, green, .018 + green * green * .078);
      };
      point(.05, -.17, 0, .21);
      point(reach * .69, up * .4, -.116, .49);
      point(reach * .69, up * .4, .116, .41);
      point(reach, up, -.079, .85);
      point(reach, up + .065, .079, .69);
      indices.push(index,index+1,index+2, index+1,index+3,index+2, index+2,index+3,index+4);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new Float32BufferAttribute(rgb, 3));
  geo.setIndex(indices); geo.computeVertexNormals();
  return geo;
}

function kit() {
  const profile = [[0, -0.5], [0.13, -0.42], [0.19, -0.2], [0.2, 0.05], [0.15, 0.3], [0.07, 0.46], [0, 0.5]];
  return {
    dandelion: dandelion(),
    ball: new SphereGeometry(1, 8, 6),
    // For what is a few pixels across, a leaf or a berry: under half the ball's corners.
    bead: new SphereGeometry(1, 6, 4),
    blade: blade(),
    cone: new LatheGeometry(profile.map(([r, y]) => new Vector2(r!, y!)), 9),
    needle: new BoxGeometry(1, 0.012, 0.014),
    // Scaly bark seen close, running up the trunk (../bark-detail.ts).
    trunk: barky(trunk(), BARK_UP),
    snag: snag(),
    // Granite seen close (../bark-detail.ts), with the moss on its top left as moss.
    boulder: barky(boulder(), STONE),
    moss: new MeshStandardMaterial({ roughness: 1 }),
    // The sun stands behind the grass and shines through: a little light of its own stands in for that.
    grass: new MeshStandardMaterial({ roughness: 0.7, side: DoubleSide, emissive: '#5d7a1e', emissiveIntensity: 0.55 }),
    leaf: new MeshStandardMaterial({ color: '#2f5a26', roughness: 0.35 }),
    berry: new MeshStandardMaterial({ color: '#c4202a', roughness: 0.25 }),
    coneWood: new MeshStandardMaterial({ color: '#7a4f2c', roughness: 0.85, flatShading: true }),
    needleWood: new MeshStandardMaterial({ color: '#8a5a2e', roughness: 1 }),
    bark: new MeshStandardMaterial({ map: bark(), vertexColors: true, roughness: 0.95 }),
    stone: new MeshStandardMaterial({ roughness: 0.95, vertexColors: true }),
    // The garden's.
    stalk: new CylinderGeometry(0.02, 0.028, 1, 6).translate(0, 0.5, 0),
    lawn: new MeshStandardMaterial({ roughness: 0.65, side: DoubleSide, emissive: '#4f8a1c', emissiveIntensity: 0.5 }),
    dew: new MeshStandardMaterial({ color: '#e9f6ff', roughness: 0.05, emissive: '#bfe4ff', emissiveIntensity: 0.35, transparent: true, opacity: 0.8 }),
    stem: new MeshStandardMaterial({ color: '#7fae45', roughness: 0.7 }),
    petal: new MeshStandardMaterial({ side: DoubleSide, vertexColors: true, roughness: .69, emissive: '#ffac22', emissiveIntensity: .14 }),
    clover: new MeshStandardMaterial({ color: '#3f8a34', roughness: 0.5 }),
    birchLeaf: new MeshStandardMaterial({ color: '#e6c53a', roughness: 0.6 }),
    birch: new MeshStandardMaterial({ map: birchBark(), roughness: 0.8 }),
    // The bog's and the mountain's. The mountain's stones, its cobbles and its cushions of reindeer lichen are
    // modelled in Blender (../mountain-kit.ts): these three are their stand-ins, plain and of few corners.
    bare: barky(boulder(false, 10, 7, '#a4a8b2'), STONE),
    cobble: tinted(new SphereGeometry(1, 8, 6).scale(1, 0.6, 0.78), '#d8d6cf'),
    lav: tinted(new SphereGeometry(0.5, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1), '#f4f3e4'),
    straw: new MeshStandardMaterial({ roughness: 0.75, side: DoubleSide, emissive: '#8a7430', emissiveIntensity: 0.45 }),
    redLeaf: new MeshStandardMaterial({ color: '#c4472c', roughness: 0.55, emissive: '#70200c', emissiveIntensity: 0.3 }),
    orangeLeaf: new MeshStandardMaterial({ color: '#dd8a2c', roughness: 0.6, emissive: '#7a3c08', emissiveIntensity: 0.25 }),
    deadwood: new MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    // Reindeer lichen is the brightest thing on the mountain's ground: its colours are on its corners, and a
    // little light of its own keeps it white where the low sun does not reach.
    lichen: new MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: '#8a8f84', emissiveIntensity: 0.25 }),
    crowLeaf: new MeshStandardMaterial({ color: '#2f4c2c', roughness: 0.5 }),
    blackBerry: new MeshStandardMaterial({ color: '#1e1e2a', roughness: 0.25 }),
  };
}
export let KIT: ReturnType<typeof kit>;

/** Makes the kit anew, for the chapter that is being dressed: only this module can set what it exports. */
export function makeKit(): void {
  KIT = kit();
  barkDetail(KIT.stone);
  barkDetail(KIT.bark);
  // What grows moves in the wind (../wind.ts): a blade's top by a share of its length, a dandelion's stalk
  // and the head on it by the same few hundredths of an EL, and the lichen only while a gust blows.
  for (const blades of [KIT.grass, KIT.lawn, KIT.straw]) sway(blades, 0.07);
  sway(KIT.stem, 0, 0.045);
  sway(KIT.petal, 0, 0, 0.045);
  sway(KIT.lichen, 0, 0, 0.02, 0, 0);
  // Moss is soft: its edges catch the light like velvet (../lift/flora/light.ts).
  mossy(KIT.moss);
}

const soft = new WeakMap<Material, Material>();
/**
 * The forest kit's cushions in a moss of their own, a deep carpet of shoots seen from close by (`tufted`): the kit's
 * material is the stones' and the cones' too.
 */
export function softMoss(material: MeshStandardMaterial): Material {
  let moss = soft.get(material);
  if (!moss) soft.set(material, (moss = tufted(material.clone())));
  return moss;
}

/** How many blades `tallGrass` puts in at most, for the clumps it is asked for. */
export const TALL_BLADES = 9;

/**
 * Tall grass at the edges and in the back rows (docs/visual-upgrade.md): clumps of blades taller than he is, where
 * the ground ends at a wall or a pool, and here and there far behind the path. They go at the end of a stretch's
 * mesh of blades (which has room for `clumps` × TALL_BLADES more), so that a tier can show fewer of them: its
 * `userData.tall` says from where and how many (../lift/flora.ts). They sway, and bend from him, as all grass does.
 */
export function tallGrass(
  mesh: InstancedMesh, chapter: ChapterData, from: number, to: number, seed: number, top: (x: number, z: number) => number,
  clumps: number, high: readonly [number, number], thin: number, inks: readonly string[], stands: (x: number, z: number) => boolean = () => true,
): void {
  const next = sequence(seed * 41 + 13);
  const place = new Object3D();
  const tint = new Color();
  const base = mesh.count;
  const room = mesh.instanceMatrix.count;
  for (let i = 0; i < clumps; i++) {
    const x = from + next() * (to - from);
    const edge = !grows(chapter, x - 1.4) || !grows(chapter, x + 1.4);
    const z = edge ? -0.8 - next() * 2.4 : -2.4 - next() * 5;
    const tall = high[0] + next() * (high[1] - high[0]);
    const ink = inks[Math.floor(next() * inks.length)]!;
    const keep = edge || next() < 0.5;
    if (!keep || !grows(chapter, x) || !stands(x, z)) continue;
    for (let k = 0; k < TALL_BLADES && mesh.count < room; k++) {
      const bx = x + (next() - 0.5) * 0.45;
      const bz = z + (next() - 0.5) * 0.35;
      place.position.set(bx, top(bx, bz), bz);
      place.rotation.set((next() - 0.5) * 0.45, next() * 6.28, (next() - 0.5) * 0.45);
      place.scale.set(thin * (0.7 + next() * 0.6), tall * (0.6 + next() * 0.45), 1);
      place.updateMatrix();
      mesh.setMatrixAt(mesh.count, place.matrix);
      mesh.setColorAt(mesh.count++, tint.set(ink).multiplyScalar(0.72 + next() * 0.4));
    }
  }
  mesh.userData.tall = [base, mesh.count - base];
}

/**
 * A spruce's trunk, turned: wide roots at its foot, then a pillar. It is mossy at the foot and bark above,
 * painted on its vertices, and the bark's drawing is multiplied with that.
 */
function trunk(): BufferGeometry {
  const profile: [number, number][] = [[1.9, 0], [1.55, 0.35], [1.25, 0.9], [1.08, 1.8], [1.01, 3.2], [1, 8], [0.98, 20], [0.95, 60]];
  const geometry = new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 22);
  const at = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const colour: number[] = [];
  const moss = new Color('#4d6b26');
  const wood = new Color('#7d6753');
  const c = new Color();
  for (let i = 0; i < at.count; i++) {
    const y = at.getY(i);
    // Buttress roots split into ribs, then taper into the trunk. Keep the seam
    // continuous and the outer radius inside the existing tree gap allowance.
    const a = Math.atan2(at.getZ(i), at.getX(i));
    const rib = Math.sin(7 * a + .46 * y) + .61 * Math.sin(4 * a - .32 * y);
    const wave = 1 + (.027 + .145 * Math.exp(-1.1 * y)) * rib;
    at.setXYZ(i, at.getX(i) * wave + .09 * Math.sin(y * .58), y, at.getZ(i) * wave);
    // The moss climbs the roots, higher on one side.
    const green = Math.max(0, 1 - y / (1.3 + 0.9 * Math.sin(Math.atan2(at.getZ(i), at.getX(i)))));
    c.copy(wood).lerp(moss, Math.min(1, green * 1.3));
    colour.push(c.r, c.g, c.b);
    // The bark runs up the trunk at one size, not stretched by the lathe's own rows.
    uv.setXY(i, uv.getX(i) * 3, y / 6);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colour, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A dead pine of the bog (visual audit, myren row 8), about 9 tall: its bark gone, silver-grey with dark checks
 * along the twist of its grain, a flared foot green with lichen, the stubs of its old branches, and its top
 * broken off in splinters. Its colours are on its corners.
 */
function snag(): BufferGeometry {
  const profile: [number, number][] = [[0.95, 0], [0.6, 0.3], [0.47, 0.9], [0.42, 2.5], [0.33, 5.5], [0.25, 8.2], [0.2, 8.6], [0, 8.1]];
  const trunk = new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 12);
  const at = trunk.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    // The top is broken, not sawn: splinters stand up from its rim.
    const a = Math.atan2(at.getZ(i), at.getX(i));
    if (at.getY(i) > 8.5) at.setY(i, at.getY(i) + Math.max(0, Math.sin(a * 3) + 0.4 * Math.sin(a * 7)) * 0.7);
  }
  const silver = new Color('#b4b0a6');
  const check = new Color('#5c5953');
  const lichen = new Color('#7f8a5e');
  const c = new Color();
  const parts = [trunk, ...[[3.1, 0.4, 0.9], [3.9, 2.6, 0.5], [4.8, 4.4, 1.1], [5.6, 1.4, 0.4], [6.4, 3.4, 0.7], [7.3, 5.6, 0.45]].map(([y, a, long]) =>
    new CylinderGeometry(0.05, 0.1, long!, 5).translate(0, long! / 2, 0).rotateZ(-1.15).rotateY(-a!).translate(Math.cos(a!) * 0.3, y!, Math.sin(a!) * 0.3))];
  for (const part of parts) {
    const p = part.getAttribute('position');
    const colour: number[] = [];
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const a = Math.atan2(p.getZ(i), p.getX(i));
      // Dark checks run up the grain as it twists; the foot is green on one side.
      const grain = Math.max(0, Math.sin(a * 6 + y * 0.8) - 0.75) * 4;
      c.copy(silver).lerp(check, Math.min(0.85, grain)).lerp(lichen, Math.max(0, Math.min(1, 1.3 - y / (0.8 + 0.5 * Math.sin(a)))));
      colour.push(c.r, c.g, c.b);
    }
    part.setAttribute('color', new Float32BufferAttribute(colour, 3));
  }
  return mergeGeometries(parts.map((part) => part.toNonIndexed()));
}

/** A shape with one colour on all its corners, for a material that reads its colours there. */
function tinted(geometry: BufferGeometry, colour: string): BufferGeometry {
  const c = new Color(colour);
  const count = geometry.getAttribute('position').count;
  geometry.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => [c.r, c.g, c.b]).flat(), 3));
  return geometry;
}

/** A stone: a round thing pushed out of shape, grey below and mossy on top. */
function boulder(mossy = true, across = 22, down = 16, stone = '#8f918d'): BufferGeometry {
  // A sphere's points are shared between its faces, so the stone is smooth when it is pushed out of shape.
  const geometry = new SphereGeometry(1, across, down);
  const at = geometry.getAttribute('position');
  const colour: number[] = [];
  const grey = new Color(stone);
  const c = new Color();
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i);
    const y = at.getY(i);
    const z = at.getZ(i);
    const swell = 0.82 + 0.3 * noise(x * 1.4 + 5, y * 1.4 + z * 1.1) + 0.1 * noise(x * 4, z * 4 + y * 3);
    at.setXYZ(i, x * swell, y * swell, z * swell);
    mossAt(x * 3, z * 3, c);
    const green = mossy ? Math.min(1, Math.max(0, (y - 0.05) * 2.2 + (noise(x * 3, z * 3) - 0.5))) : 0;
    c.lerpColors(grey, c, green).multiplyScalar(0.75 + 0.25 * noise(x * 6, y * 6 + z * 5));
    colour.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colour, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A birch's bark: white, with dark dashes across it. */
function birchBark(): CanvasTexture {
  const next = sequence(37);
  return drawn(128, 256, (c) => {
    c.fillStyle = '#efe9dc';
    c.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 70; i++) {
      const y = next() * 256;
      const x = next() * 128;
      const wide = 6 + next() * 30;
      c.fillStyle = `rgba(${40 + next() * 40},${36 + next() * 30},${30 + next() * 30},${0.4 + next() * 0.5})`;
      c.fillRect(x, y, wide, 1 + next() * 3);
      c.fillRect(x - 128, y, wide, 1 + next() * 3);
    }
  }, true);
}
