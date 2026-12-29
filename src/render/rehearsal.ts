import { BoxGeometry, BufferGeometry, CapsuleGeometry, Color, Float32BufferAttribute, LatheGeometry, SphereGeometry, Vector2 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Small painted details share the limb's transform, material and draw. */
type Part = [BufferGeometry, string];
function painted(...parts: Part[]) {
  const tint = new Color();
  // Preserve shared vertices wherever possible. The blink morph texture allocates one
  // texel per vertex, and the non-indexed head would exceed the 2048-pixel asset limit.
  const indexed = parts.every(([piece]) => piece.index !== null);
  return mergeGeometries(parts.map(([piece, colour]) => {
    const shape = !indexed && piece.index ? piece.toNonIndexed() : piece;
    const count = shape.getAttribute('position').count;
    const rgb = new Float32BufferAttribute(new Float32Array(count * 3), 3);
    tint.set(colour);
    for (let i = 0; i < count; ++i) rgb.setXYZ(i, tint.r, tint.g, tint.b);
    return shape.setAttribute('color', rgb);
  }));
}

const bead = (w: number, h: number, d: number) => new SphereGeometry(1, 10, 7).scale(w, h, d);
export const rounded = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 1, r);

const skin = '#fed3aa', rosy = '#ec957a', flax = '#efc369', light = '#ffe091', shirt = '#91bde6', rib = '#476f9d';
export const tinted = (shape: BufferGeometry, colour = shirt) => painted([shape, colour]);
export function playerHead() {
  const face: Part[] = [[new SphereGeometry(.19, 26, 18), skin], [bead(.032,.025,.023).translate(.183,-.021,0), '#f6b08a']];
  const eyes: Part[] = [];
  for (const sign of [-1, 1]) {
    const at = (p: BufferGeometry, r: number, y: number, a: number) => p.translate(r,y,0).rotateY(-a * sign);
    face.push([at(bead(.027,.039,.028),.183,-.023,1.52), '#f3aa89'],
      [at(bead(.007,.023,.032),.183,-.036,.76), rosy],
      [at(bead(.006,.007,.026),.18,.063,.59), '#98552e']);
    eyes.push([at(bead(.014,.028,.021),.186,.017,.57), '#33252b'],
      [at(bead(.005,.007,.006),.199,.027,.54), '#fff9df']);
  }
  const head = painted(...face, ...eyes);
  // Only the two pupils and their catchlights fold into the blink. Keep the brows still.
  const closed = head.getAttribute('position').clone();
  const end = closed.count;
  let start = end;
  for (const [part] of eyes) start -= part.getAttribute('position').count;
  for (let i = start; i < end; i++) closed.setY(i, .017 + (closed.getY(i) - .017) * .1);
  head.morphAttributes.position = [closed];
  return head;
}
export function playerHair() {
  const locks: Part[] = [[new SphereGeometry(.204, 24, 12, 0, Math.PI * 2, 0, Math.PI * .46), flax],
    [bead(.109,.13,.177).translate(-.092,.014,0), '#d69a4a']];
  for (let i = 0; i < 13; i++) {
    const a = i * 2 * Math.PI / 13, back = (1 - Math.cos(a)) * .5;
    locks.push([bead(.045, .066 + back * .05, .068).rotateX(-.39).translate(.15,.089 - .093 * back + .008 * Math.cos(i * 3),0)
      .rotateY(a), ['#f3c05b', light, flax][i % 3]!]);
  }
  return painted(...locks);
}
export function playerTrunk() {
  return painted([new CapsuleGeometry(.15,.16,6,16), shirt],
    [rounded(.303,.047,.293,.023).translate(0,-.093,0), rib],
    [bead(.164,.052,.171).translate(0,.134,0), '#cf4934'],
    [bead(.17,.048,.161).translate(.01,.16,0), '#ea6743'],
    [rounded(.071,.17,.029,.012).rotateZ(.21).translate(.085,.07,.131), '#c54431'],
    [rounded(.032,.16,.03,.012).rotateZ(.17).translate(.02,.076,.152), '#975736'],
    [rounded(.032,.16,.03,.012).rotateZ(.17).translate(.02,.076,-.152), '#975736']);
}
export function playerPack() {
  return painted([rounded(.146,.259,.243,.047), '#86512f'],
    [rounded(.159,.113,.253,.034).translate(-.005,.077,0), '#b56b38'],
    [rounded(.095,.116,.14,.026).translate(-.027,-.048,.074), '#b67940'],
    [rounded(.024,.158,.047,.01).translate(-.082,.04,0), '#623b2e'],
    [rounded(.023,.04,.055,.008).translate(-.098,.004,0), '#ffcc67'],
    [bead(.018,.014,.006).translate(-.033,.001,.145), '#ffd885']);
}
export function playerHand() {
  return painted([new CapsuleGeometry(.05,.042,3,10).translate(0,.028,0), shirt],
    [rounded(.099,.037,.099,.018).translate(0,-.018,0), rib],
    [bead(.044,.053,.041).translate(0,-.069,0), skin],
    [bead(.021,.028,.025).translate(.034,-.061,0), skin]);
}
export function playerBoot() {
  // Retain the exact load-bearing corners used by the stride and foot solver.
  return painted([new BoxGeometry(.2,.017,.126).translate(0,-.0365,0), '#392731'],
    [rounded(.199,.069,.13,.031).translate(0,.003,0), '#9e502d'],
    [rounded(.126,.05,.13,.021).translate(-.031,.02,0), '#773f32'],
    [rounded(.02,.012,.124,.006).translate(.031,.035,0), '#e0a970']);
}

/** Turned birch toy. Vary the profile around the axis to scallop the bottom edge. */
export function ghostShape() {
  const profile = [[0,.143],[.28,.143],[.315,.17],[.319,.219],[.275,.35],[.25,.561],[.269,.784],
    [.26,.892],[.225,.967],[.165,1.028],[.087,1.066],[0,1.08]];
  const shape = new LatheGeometry(profile.map(([r,y]) => new Vector2(r,y)), 40);
  const position = shape.getAttribute('position'), colours = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const hem = Math.max(0, 1 - (y - .14) * 3);
    const wave = Math.sin(Math.atan2(x,z) * 8) * hem;
    position.setXYZ(i, x * (1 + .067 * wave) - .048 * hem, y + .026 * wave, z * (1 + .067 * wave));
    const grain = .96 + .034 * Math.sin(z * 87 + 2.4 * x + Math.sin(y * 8)) - .19 * hem;
    colours.push(grain, grain, grain);
  }
  shape.setAttribute('color', new Float32BufferAttribute(colours, 3));
  shape.computeVertexNormals();
  return shape;
}

export function ghostEye(sign: number) {
  return painted([bead(.03,.055,.042), '#261e21'], [bead(.008,.013,.012).translate(.027,.017,.008 * sign), '#fff8dd']);
}
