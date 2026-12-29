import { Color, CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Object3D, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { barkDetail, barky, PLANK, POST } from './bark-detail';
import { kneeling } from './acting';
import { STANDING, type Legs, type Pose } from './rig';

/** Mamma takes the same log as Elof, then the low steps behind the boardwalk edge. */
export function mammaPathY(x: number): number {
  return Math.max(0, Math.min(2.35, (x - 97.2) * .47));
}

export function mammaPathZ(x: number): number {
  if (x < 85.7) return -.4 + .4 * Math.max(0, (x - 85.2) / .5);
  if (x <= 94.3) return 0;
  return -1.35 * Math.min(1, (x - 94.3) / 2.9);
}

export function mammaSteps(): Group {
  const group = new Group();
  group.name = 'mamma-boardwalk-steps';
  const timber = new MeshStandardMaterial({ vertexColors: true, roughness: .94 });
  barkDetail(timber);
  const parts: BufferGeometry[] = [];
  function beam(shape: BufferGeometry, grain: number, colour: string) {
    const points = shape.getAttribute('position');
    const ink = new Color(colour), tint = new Float32BufferAttribute(new Float32Array(points.count * 3), 3);
    for (let k = 0; k < points.count; k++) {
      // Damp toes by the peat, sun-bleached tops and dark undersides.
      const light = grain === POST ? .55 + .45 * Math.min(1, points.getY(k) * 1.6)
        : .93 + .25 * shape.getAttribute('normal').getY(k);
      tint.setXYZ(k, ink.r * light, ink.g * light, ink.b * light);
    }
    parts.push(barky(shape.setAttribute('color', tint), grain));
  }
  for (let i = 0; i < 7; i++) {
    const height = (i + 1) * (2.35 / 7), x = 97.55 + i * .72;
    for (const [k, tone] of ['#ad926c', '#9c866d', '#a88b62'].entries()) {
      beam(new RoundedBoxGeometry(.75,.14,.495,1,.021).translate(x,height - .07,-.85 - k * .5), PLANK, tone);
    }
    for (const z of [-1.85, -.85]) {
      beam(new RoundedBoxGeometry(.14,height - .14,.14,1,.014).translate(x,(height - .14) / 2,z), POST, '#937351');
    }
    // A crosspiece right underneath the treads and two dark coach bolts.
    beam(new RoundedBoxGeometry(.17,.094,1.42,1,.014).translate(x,height - .187,-1.35), PLANK, '#735844');
    for (const dx of [-.26, .26]) {
      beam(new CylinderGeometry(.024,.031,.018,8).toNonIndexed().rotateX(Math.PI / 2)
        .translate(x + dx, height - .074, -.604), 0, '#4e3e32');
    }
  }
  group.add(new Mesh(mergeGeometries(parts), timber));
  for (const part of parts) part.dispose();
  return group;
}

/** The long plait continues the model's own plait at its tip, so there is only one braid. */
export function braidTip(model: Object3D): Object3D | undefined {
  // The shoulder braid's lower section is skinned to the chest in the approved model.
  const head = model.getObjectByName('spine_02') ?? model.getObjectByName('Head') ?? model.getObjectByName('head');
  if (!head) return;
  model.updateWorldMatrix(true, true);
  const tip = new Object3D();
  tip.name = 'mamma-braid-tip';
  // The approved model's plait ends at this point in its exported, metre-sized coordinates, inside the last tuft of the plait.
  tip.position.copy(model.localToWorld(new Vector3(-.066, .692, .111)));
  head.attach(tip);
  return tip;
}

/** She holds the near end, then eases it down during the last part of laying the log. */
export function pineTilt(y: number): number {
  const t = Math.max(0, Math.min(1, ((y + 1.5) / 1.1 - .7) / .3));
  const near = .45 - .65 * t * t * (3 - 2 * t);
  return Math.asin(Math.max(-.6, Math.min(.6, (y + .2 - near) / 4.2)));
}

/** A measured low kneel brings her palms onto the trunk without stretching her arms. */
export function mammaLogPose(pose: Pose, legs: Legs, weight: number): void {
  const low = kneeling({ ...STANDING }, legs, 'mamma'); low.lean = 1.6;
  for (const key of ['lean', 'legL', 'legR', 'kneeL', 'kneeR', 'footL', 'footR', 'splayL', 'splayR', 'sway', 'hipRoll'] as const) {
    pose[key] += (low[key] - pose[key]) * weight;
  }
}
