import { Group, Matrix4, type InstancedMesh, type Object3D, type Texture } from 'three';
import type { ChapterData, PlaceId } from '../../sim/types';
import { scenery } from '../backdrop';
import { createLife, type Life, type LifeAsk, type Quiet } from '../life';
import { footShade, fronts, street, villageLife } from '../village';
import { drainFrame } from './drain';
import { bog } from './bog';
import { built } from './built';
import { effects } from './effects';
import { fell } from './fell';
import { foreground, type Growth } from './foreground';
import { stretch } from './forest';
import { setWind, type Blow } from '../wind';
import { bakeForestShadows } from '../forest-shadows';
import { forestLandmarks } from '../forest-kit';
import { fitOutdoorLandmarks, outdoorModels, updateOutdoorModels } from '../outdoor-models';
import { bank, type Ground } from './ground';
import { edgesOf, type Edges } from './natural';
import { rockLife } from './rocky';
import { heightAt, landscape, makeKit, type PlaceLook } from './kit';
import { houseDoor } from './house-door';
import { hedge, hedgeGround } from './hedge';
import { hedgeGate } from './hedge-gate';
import { lawn } from './lawn';
import { spang } from './spang';
import { backdrop, stars } from './sky';

/**
 * How a place looks (plan §5.3, §5.4): its light, its haze, its grade, and the layers that are built around
 * the play plane. A chapter names its place, and the view dresses the chapter's ground in it.
 *
 * Everything here is made in code, so it costs no download: the far plates and the foreground are drawn on
 * small canvases, which makes them soft the way an out-of-focus layer is. Plates rendered in Blender and
 * scanned materials replace the drawn ones place by place (plan §5.6).
 */
export type { PlaceLook };

// The warm key gives each hour its colour; the cooler camera-side fill keeps faces and candy legible.
// Leave the grade close to neutral so that light, green ground bounce and the LUT do not yellow the scene three times.
/** Granskogen at noon: deep green and mossy gold, shafts of light, cool shade. */
const FOREST: PlaceLook = {
  id: 'forest',
  grade: { tint: [1.02, 1.0, 0.99], exposure: 1.06, contrast: 1.018, saturation: .98, vignette: 0.26, grain: 0.018 },
  haze: { colour: '#87acac', near: 3, far: 48 },
  sky: { top: '#25494b', middle: '#d3e5c4', bottom: '#436952', glow: '#fff8d2' },
  hemisphere: { sky: '#badbe6', ground: '#556153', intensity: 1.37 },
  sun: { colour: '#ffe0a2', intensity: 4.12, from: [-7, 5, -4] },
  fill: { colour: '#c4e4ff', intensity: 1.05 },
  // A forest brook is humic: dark tea-brown, mirroring the forest (the reference brief, 6 November 2026).
  water: { colour: '#2c2618', opacity: 0.86 },
  tussock: '#9aa246',
};

/** Gården at ten in the morning: dew, bright greens, the first yellow leaves, and the red house in the sun. */
const GARDEN: PlaceLook = {
  id: 'garden',
  grade: { tint: [1.02, 1.0, 0.99], exposure: 1.04, contrast: 1.027, saturation: .98, vignette: 0.24, grain: 0.016 },
  haze: { colour: '#cfe2ea', near: 6, far: 80 },
  sky: { top: '#6fa9d8', middle: '#d9ecf4', bottom: '#b4d28e', glow: '#fff4c8' },
  hemisphere: { sky: '#dcecff', ground: '#7b8969', intensity: 1.35 },
  sun: { colour: '#ffe4b2', intensity: 3.74, from: [-7, 4.5, -3.5] },
  fill: { colour: '#dce9ff', intensity: 1.15 },
  water: { colour: '#4f9fc4', opacity: 0.78 },
  tussock: '#a9c05a',
};

/** Myren in the late afternoon: a low gold sun over rust-red moss, dark pools, and silver mist. */
const BOG: PlaceLook = {
  id: 'bog',
  grade: { tint: [1.03, 1.0, 0.97], exposure: 1.04, contrast: 1.027, saturation: .98, vignette: 0.26, grain: 0.018 },
  haze: { colour: '#dccfb4', near: 5, far: 70 },
  sky: { top: '#93a9be', middle: '#f1dfb6', bottom: '#bfa878', glow: '#fff1c4' },
  hemisphere: { sky: '#e1e5e7', ground: '#7d7156', intensity: 1.3 },
  sun: { colour: '#ffcb81', intensity: 3.88, from: [-8, 3.2, -4] },
  fill: { colour: '#dce5f6', intensity: 1.1 },
  water: { colour: '#34423f', opacity: 0.9 },
  tussock: '#a3ae8c',
};

/** Berget in the golden hour: grey granite and white lichen under a pink-orange sky, haze in the valley. */
const MOUNTAIN: PlaceLook = {
  id: 'mountain',
  grade: { tint: [1.04, 0.99, 0.98], exposure: 1.04, contrast: 1.04, saturation: 1.05, vignette: 0.26, grain: 0.018 },
  haze: { colour: '#e9b9a0', near: 9, far: 95 },
  sky: { top: '#6a78ae', middle: '#f7b78c', bottom: '#c98c74', glow: '#ffe2b4' },
  // A top face sees the zenith, not the horizon: the sky's light is cool, and only the sun is warm.
  hemisphere: { sky: '#c9d2f4', ground: '#8a6f78', intensity: 1.5 },
  sun: { colour: '#ffb984', intensity: 3.84, from: [-8, 2.6, -3] },
  fill: { colour: '#d8e0ff', intensity: 1.2 },
  water: { colour: '#4f7f9c', opacity: 0.8 },
  tussock: '#b9b08a',
};

/** The final, at the blue hour: the same summit, in blue, with the first stars. Night falls on it later. */
const DUSK: PlaceLook = {
  id: 'dusk',
  grade: { tint: [0.97, 0.99, 1.06], exposure: 1.02, contrast: 1.035, saturation: 1.0, vignette: 0.3, grain: 0.02 },
  haze: { colour: '#38446e', near: 6, far: 85 },
  sky: { top: '#16224c', middle: '#3c4c80', bottom: '#5c5a84', glow: '#9a86a8' },
  hemisphere: { sky: '#93a6e0', ground: '#3c3c54', intensity: 1.1 },
  sun: { colour: '#b8c0ff', intensity: 1.5, from: [-7, 5, -4] },
  fill: { colour: '#c2ceff', intensity: 0.85 },
  water: { colour: '#2c3c64', opacity: 0.85 },
  tussock: '#6a6f80',
};

/** At home: the kitchen on a Saturday morning, and the veranda in the evening. Warm, and built of boards. */
const HOME: PlaceLook = {
  id: 'home',
  grade: { tint: [1.025, 1.0, 0.98], exposure: 1.04, contrast: 1.035, saturation: 1.02, vignette: 0.26, grain: 0.016 },
  haze: { colour: '#e8d8b8', near: 8, far: 90 },
  sky: { top: '#d9c8a6', middle: '#f0e2c4', bottom: '#b79f78', glow: '#fff4d2' },
  hemisphere: { sky: '#fff0d8', ground: '#8a7250', intensity: 1.3 },
  sun: { colour: '#ffe0aa', intensity: 3.0, from: [-7, 5, -3] },
  fill: { colour: '#d7eaff', intensity: 1.28 },
  water: { colour: '#4f9fc4', opacity: 0.78 },
  tussock: '#b9a07e',
};

/** Byn on a Saturday morning in October: a clear cool sky, a low sun along the street, warm shop windows. */
const VILLAGE: PlaceLook = {
  id: 'village',
  grade: { tint: [1.02, 1.0, 0.99], exposure: 1.04, contrast: 1.04, saturation: 1.03, vignette: 0.26, grain: 0.018 },
  haze: { colour: '#d8dde6', near: 8, far: 95 },
  sky: { top: '#7fa6d6', middle: '#dfe8f2', bottom: '#b8b4ac', glow: '#fff0cc' },
  hemisphere: { sky: '#e6eefc', ground: '#6e6a66', intensity: 1.25 },
  sun: { colour: '#ffdfab', intensity: 3.85, from: [-8, 3.4, -4] },
  fill: { colour: '#dce8ff', intensity: 1.1 },
  water: { colour: '#4a5a6a', opacity: 0.85 },
  tussock: '#9a9a96',
};

export const PLACES: Record<PlaceId, PlaceLook> = { forest: FOREST, garden: GARDEN, bog: BOG, mountain: MOUNTAIN, dusk: DUSK, home: HOME, village: VILLAGE };

/** What the view adds to its scene for a place, and moves each frame. */
export interface Dressing {
  group: Group;
  background: Texture;
  /** What lives far off in the scenery, where the place has any: it waits for its picture (life.ts). */
  wild: Life | null;
  /**
   * `wind`: the gust that blows now, if one does, and whether everything is to stand still (reduced motion).
   * `quiet`: what the far scenery's life needs to know of him and of the lens; without it, it does not move.
   */
  update(cameraX: number, groundY: number, clock: number, night?: number, wind?: { gust: Blow | null; still: boolean }, quiet?: Quiet, elof?: { x: number; y: number }): void;
  /**
   * A place whose houses are put together from a kit modelled in Blender (the village) takes the kit here
   * once it has arrived. False where the kit has nothing the chapter asks for: its stand-ins stay.
   */
  install?(model: Object3D): boolean;
}

/**
 * What grows and lies on the ground stands where the ground is drawn: each blade, cushion and stone as far along the
 * path as the ground under it, where a grown wall's line has moved it away from the plane he moves in (./natural.ts).
 */
function standWith(root: Object3D, edges: Edges): void {
  if (!edges.banks.length) return;
  const matrix = new Matrix4();
  root.traverse((object) => {
    const many = object as InstancedMesh;
    if (!many.isInstancedMesh) return;
    let moved = false;
    for (let i = 0; i < many.count; i++) {
      many.getMatrixAt(i, matrix);
      const dx = edges.shiftOn(matrix.elements[12]!, matrix.elements[14]!);
      if (dx === 0) continue;
      matrix.elements[12]! += dx;
      many.setMatrixAt(i, matrix);
      moved = true;
    }
    if (!moved) return;
    many.instanceMatrix.needsUpdate = true;
    many.computeBoundingSphere();
  });
}

/** How long a stretch of scatter is: each is drawn only while it is in the picture. */
const STRETCH = 18;

/** Everything that stands and lies on the moss, in stretches along the chapter. */
function scatter(chapter: ChapterData, from: number, to: number, place: PlaceId, own: Ground): Group {
  const group = new Group();
  // Indoors nothing grows. Out of doors at home it is the garden's lawn, below the deck: nothing grows on boards.
  if (place === 'home' && chapter.outdoors === undefined) return group;
  const build = { forest: stretch, garden: lawn, bog, mountain: fell, dusk: fell, village: street, home: lawn }[place];
  // At home the lawn begins a little past the boards, and no birch stands in the view from the deck.
  const start = place === 'home' ? Math.max(chapter.outdoors!, ...(chapter.surfaces ?? []).map((s) => s.to)) + 4 : from - 12;
  for (let a = start; a < to + 12; a += STRETCH) {
    const seed = Math.round(a * 7 + 97);
    // A forest behind the house: where a chapter that is not a forest marks moss, it grows as a forest does.
    if (place !== 'forest' && chapter.surfaces?.some((s) => s.kind === 'moss' && s.from < a + STRETCH && s.to > a)) group.add(stretch(chapter, a, a + STRETCH, seed));
    if (place === 'bog') group.add(bog(chapter, a, a + STRETCH, seed, own));
    else group.add(place === 'home' ? lawn(chapter, a, a + STRETCH, seed, false) : build(chapter, a, a + STRETCH, seed));
  }
  return group;
}

// --- the whole dressing --------------------------------------------------------------------------------------

/** What each place's own ground is, and what grows out of focus in front of it. */
const OWN: Record<PlaceId, { ground: Ground; growth: Growth | null }> = {
  forest: { ground: 'moss', growth: 'dark' },
  garden: { ground: 'lawn', growth: 'bright' },
  bog: { ground: 'sphagnum', growth: 'straw' },
  mountain: { ground: 'granite', growth: 'fell' },
  dusk: { ground: 'granite', growth: 'night' },
  home: { ground: 'wood', growth: null },
  village: { ground: 'asphalt', growth: 'kerb' },
};
export const groundOf = (place: PlaceId): Ground => OWN[place].ground;

/** Builds a place's layers around a chapter's ground. `asked` is what is asked of the far scenery's life (life.ts). */
export function dress(chapter: ChapterData, look: PlaceLook, asked: LifeAsk = {}): Dressing {
  const group = new Group();
  const from = chapter.ground[0]!.x;
  const to = chapter.ground[chapter.ground.length - 1]!.x;
  // A chapter at home that goes out of doors (the prologue's deck): past the house the garden's sky and far
  // scenery, and its lawn below the deck. What is built, the floors and the deck, says so with its surfaces.
  const out = look.id === 'home' && chapter.outdoors !== undefined;
  const own = out ? 'lawn' : look.ground ?? OWN[look.id].ground;
  const landChapter = hedgeGround(landscape(chapter));
  makeKit();
  // What stands on the ground comes first: the bee is told where the dandelions are.
  const standing = scatter(landChapter, from, to, look.id, own);
  // The lines its grown walls take through the depth (./natural.ts), from the land as the scatter has it: with the hedge.
  // What grows and lies on the ground goes with them.
  const edges = edgesOf(landChapter, own);
  standWith(standing, edges);
  const bushes = hedge(chapter);
  if (bushes) standing.add(bushes);
  // Gården's hedge has an arch into the forest: what is seen through it, and the path trodden into it (./hedge-gate.ts).
  const gate = hedgeGate(chapter, landChapter.ground, standing);
  if (gate) standing.add(gate);
  const outdoor = outdoorModels(chapter);
  standing.add(outdoor);
  const landmarks = forestLandmarks(chapter);
  fitOutdoorLandmarks(chapter, landmarks);
  // The bush owns the green foliage. Beneath it the bank is ordinary lawn, continuous with either side;
  // keep the hedge markers on the scatter copy so grass does not grow through the walkable clipped lip.
  const groundChapter = bushes ? { ...landChapter, surfaces: landChapter.surfaces?.filter(surface => surface.kind !== 'hedge') } : landChapter;
  const ground = bank(groundChapter, own, look.id === 'village' ? footShade(chapter) ?? undefined : undefined, edges);
  if (look.id === 'forest') bakeForestShadows(ground, standing, look.sun.from);
  const air = effects(landChapter, from, to, look.id, standing);
  const front = foreground(landChapter, from, to, OWN[look.id].growth, standing);
  // Over the bog, what is marked wood is a walk of planks on a ridge of its own peat.
  const walk = look.id === 'bog' ? spang(landChapter) : null;
  // In the village's road, a drain's grate lies in its cast frame.
  const grate = look.id === 'village' ? drainFrame(landChapter) : null;
  // Lichen, loose stones and sedge on wet rock (./rocky.ts).
  const rocks = rockLife(landChapter, from, to);
  // The far scenery hangs in layers that pass at their own speeds, and stays at the height of his eyes
  // however high he climbs: backdrop.ts.
  // What the far pictures count their sinking from: the land around the chapter's start.
  const land = heightAt(chapter, from) - (chapter.outlook ?? 0);
  const far = scenery(out ? 'garden' : look.far ?? look.id, land, from, to, look.farBeyond);
  // The house now has a roof and a veranda in the yard. The old nearest shrub card belongs
  // beyond those buildings, where it cannot paint a green strip across their windows.
  const gardenLeaves = chapter.id === 'garden' ? far.group.getObjectByName('far-garden-32') : undefined;
  const life = look.id === 'village' ? villageLife(chapter) : null;
  // The village has its houses and its yard behind the street.
  const houses = look.id === 'village' ? fronts(chapter, from, to) : null;
  if (life) group.add(life.group);
  // At home, the way out of doors is a glazed veranda and a door, and the house is a house from outside.
  const door = out ? houseDoor(chapter, heightAt(chapter, chapter.outdoors! - 1)) : null;
  if (door) group.add(door.group);
  const sky = look.id === 'dusk' ? stars() : null;
  if (sky) group.add(sky);
  // A moose in the mist, cranes, smoke from a far chimney: among the far pictures, and only there.
  // Bredbyn's smoke is anchored to the actual baked buildings' chimney caps.
  const wild = createLife(chapter, look.far ? 'forest' : look.id, land, houses?.group.getObjectByName('bredbyn-smoke'), asked);
  if (wild) group.add(wild.mesh);
  group.add(
    far.group,
    ground,
    standing,
    landmarks,
    built(chapter, look.id === 'home'),
    houses?.group ?? new Group(),
    air.group,
    front.group,
    walk ?? new Group(),
    grate ?? new Group(),
    rocks ?? new Group(),
  );
  return {
    group,
    background: backdrop(out ? GARDEN : look),
    wild,
    ...(houses ? { install: houses.install } : {}),
    update(cameraX, groundY, clock, night = 0, wind, quiet, elof) {
      const still = wind?.still ?? false;
      // The small animals by the way know where he is (../ambient-animals.ts).
      updateOutdoorModels(outdoor, clock, still, elof);
      door?.update(cameraX);
      // The wind first: what sways, what leans in front and what flies all go by it. Breaths of wind pass
      // through every place but the mountain, where the wind is the gusts'.
      setWind(clock, still, look.id !== 'mountain' && look.id !== 'dusk', wind?.gust ?? null);
      air.update(cameraX, groundY, clock, still);
      front.update(still);
      far.update(cameraX, groundY, clock, night);
      if (gardenLeaves) gardenLeaves.position.z = -54;
      if (quiet) wild?.update(cameraX, groundY, clock, night, quiet);
      life?.update(clock, elof);
      if (sky) sky.material.uniforms.time!.value = still ? 0 : clock;
    },
  };
}
