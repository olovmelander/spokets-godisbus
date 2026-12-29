import { BoxGeometry, BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, Float32BufferAttribute, LatheGeometry, type MeshStandardMaterial, SphereGeometry, Vector2 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Paint in the space of the turning toy or the moving sleeve. Fade the
 * shortest period before it can sparkle during a camera move. Both finishes
 * are only used on the public figures. The authored cast has its own maps. */
export function finish(material: MeshStandardMaterial, kind: 'limewood' | 'cotton') {
  material.customProgramCacheKey = () => 'painted-' + kind;
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 paintAt;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      paintAt = position;`);
    const pattern = kind === 'limewood' ? /* glsl */ `
      float fibre = (paintAt.z + .39 * paintAt.x) * 157. + .65 * sin(13. * paintAt.y + 10. * paintAt.x);
      float vein = pow(.5 + .5 * sin(fibre + 1.4 * cos(fibre * .32)), 3.);
      float close = 1. - smoothstep(.83, 2.92, fwidth(fibre));
      diffuseColor.rgb *= 1. + vec3(.08,.14,.206) * (.31 - vein) * close;
    ` : /* glsl */ `
      float count = 18. * atan(paintAt.z, paintAt.x);
      float close = 1. - smoothstep(1.3, 3.1, fwidth(count));
      float blue = smoothstep(.05, .26, diffuseColor.b - diffuseColor.r);
      float pinstripe = smoothstep(.26, .95, cos(count));
      diffuseColor.rgb *= 1. + vec3(.44,.28,.18) * blue * close * (pinstripe - .25);
    `;
    shader.fragmentShader = 'varying vec3 paintAt;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + pattern);
  };
}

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
    for (let k = 0; k < 3; k++) {
      const spot = new SphereGeometry(.0042, 5, 3);
      face.push([at(spot, .19, -.029 + .011 * (k % 2), .63 + .082 * k), '#aa623c']);
    }
    eyes.push([at(bead(.013,.032,.024),.186,.017,.57), '#264766'],
      [at(bead(.009,.024,.017),.195,.017,.55), '#192536'],
      [at(bead(.005,.008,.007),.204,.027,.52), '#fff9df']);
  }
  // Tuck the smile inside the cheeks as the speaking mouth opens.
  const smile: Part[] = [];
  for (let i = -3; i <= 3; i++) {
    const y = -.07 + .009 * (i / 3) ** 2, z = i * .013;
    const x = Math.sqrt(.19 ** 2 - y * y - z * z);
    smile.push([new SphereGeometry(1, 5, 3).scale(.005,.006,.012).translate(x,y,z), '#873f31']);
  }
  const head = painted(...face, ...smile, ...eyes);
  // Only the two pupils and their catchlights fold into the blink. Keep the brows still.
  const closed = head.getAttribute('position').clone();
  const end = closed.count;
  let start = end;
  for (const [part] of eyes) start -= part.getAttribute('position').count;
  for (let i = start; i < end; i++) closed.setY(i, .017 + (closed.getY(i) - .017) * .1);
  const talking = head.getAttribute('position').clone();
  const lipCount = smile.reduce((n, [part]) => n + part.getAttribute('position').count, 0);
  for (let i = start - lipCount; i < start; i++) talking.setX(i, talking.getX(i) - .035);
  head.morphAttributes.position = [closed, talking];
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
  const trim: Part[] = [];
  for (const sign of [-1,1]) {
    const pocket = (shape: BufferGeometry, h: number) => shape.translate(.149,h,0).rotateY(.51 * sign);
    trim.push([pocket(rounded(.017,.077,.089,.008), .03), '#80abd6'],
      [pocket(rounded(.025,.023,.094,.009),.063), '#afcdea']);
  }
  for (let i = 0; i < 3; i++) trim.push([bead(.011,.013,.013).translate(.154,.071-.061*i,0), '#fdf6e3']);
  return painted(...trim, [new CapsuleGeometry(.15,.16,6,16), shirt],
    [rounded(.303,.047,.293,.023).translate(0,-.093,0), rib],
    [bead(.164,.052,.171).translate(0,.134,0), '#cf4934'],
    [bead(.17,.048,.161).translate(.01,.16,0), '#ea6743'],
    [rounded(.071,.17,.029,.012).rotateZ(.21).translate(.085,.07,.131), '#c54431'],
    [rounded(.032,.16,.03,.012).rotateZ(.17).translate(.02,.076,.152), '#975736'],
    [rounded(.032,.16,.03,.012).rotateZ(.17).translate(.02,.076,-.152), '#975736']);
}
export function playerPack() {
  return painted([rounded(.146,.259,.243,.047), '#696038'],
    [rounded(.159,.113,.253,.034).translate(-.005,.077,0), '#998243'],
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
    [rounded(.02,.012,.124,.006).translate(.031,.035,0), '#e0a970'],
    [rounded(.015,.012,.099,.006).translate(.059,.034,0), '#e5c082']);
}

/** Turned wooden toy. Vary the profile around the axis to scallop the bottom edge. */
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

/** Painted high tops with a solid sole, all on the same transform as the
 * striped sock so that the toe rolls on the ground during the idle tap. */
export function ghostShoe() {
  const cream = '#fff5d8', leather = '#c1392a';
  const parts: Part[] = [
    [rounded(.266,.03,.164,.014).translate(.003,-.035,0), cream],
    [rounded(.249,.086,.159,.036).translate(-.002,.007,0), leather],
    [rounded(.149,.079,.153,.032).translate(-.047,.042,0), '#ad2a21'],
    [rounded(.09,.071,.156,.033).translate(.085,.005,0), cream],
  ];
  for (const sign of [-1, 1]) parts.push([bead(.024,.024,.004).translate(-.069,.029,.078 * sign), cream]);
  for (let k = 0; k < 3; k++) parts.push([bead(.009,.009,.055).translate(.042 - .019 * k,.045 + .011 * k,0), cream]);
  for (const [k, tint] of ['#4883b9','#68a063','#eec155','#cc5039','#ec863a'].entries()) {
    parts.push([new CylinderGeometry(.057,.057,.018,12).translate(-.054,.078 + .016 * k,0), tint]);
  }
  return painted(...parts);
}

/** The permanent carved pocket and the two fists are part of the toy.
 * The stolen paper bag remains a separate prop that can be handed back. */
export function carvedPocket() {
  const parts: Part[] = [
    [rounded(.129,.262,.245,.031), '#e0b477'],
    [rounded(.137,.056,.256,.013).translate(.003,.108,0), '#bb844b'],
    [rounded(.143,.036,.262,.01).translate(.002,.124,0), '#edc58e'],
    [bead(.009,.039,.039).translate(.067,0,0), '#c92d25'],
  ];
  for (let j = 0; j < 8; j++) {
    const a = Math.PI * j / 4;
    parts.push([bead(.008,.015,.015).translate(.066,.065 * Math.cos(a),.068 * Math.sin(a)),
      ['#42743a','#ee7639','#377947','#c43631'][j % 4]!]);
  }
  for (const side of [-1, 1]) {
    const fold = new CapsuleGeometry(.056,.123,3,9).rotateZ(-1.25).translate(.123,0,0).rotateY(.31 * side);
    parts.push([fold.translate(-.222,-.003,.205 * side), '#e4c28e'],
      [bead(.068,.063,.056).translate(.003,.035,.15 * side), '#f2d5a5'],
      [bead(.032,.036,.028).translate(.04,.073,.131 * side), '#f7dfb4']);
  }
  return painted(...parts);
}

/** Bright seams and the folded cuff of the denim, turned with the shin. */
export function playerJeans() {
  return painted([rounded(.132,.176,.13,.049), '#3e5b7c'],
    [rounded(.14,.045,.139,.019).translate(0,-.063,0), '#6989a6'],
    [rounded(.139,.012,.14,.006).translate(0,-.046,0), '#90adc6']);
}
