import { Bone, Group, Material, Mesh, Quaternion, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CLIMB_SPEED, JUMP_SPEED, RUN_SPEED, WALK_SPEED } from '../../src/sim/constants';
import type { PlayerState } from '../../src/sim/types';
import { Sim } from '../../src/sim/sim';
import { TEXTURE_LIMIT } from '../../src/render/gpu-memory';
import { ankleOf, rolled } from '../../src/render/gait';
import { createPlayerMotion, createPlayerStandIn, playerPose, STAND_IN_LEGS, strideAt } from '../../src/render/player-motion';
import { createModelRig, STANDING, type Pose } from '../../src/render/rig';

const player = (more: Partial<PlayerState> = {}): PlayerState => ({ x: 0, y: 0, vx: 0, vy: 0, facing: 1, grounded: true,
  groundY: 0, standY: 0, atEdge: false, bubble: 0, mode: 'free', t: 0, verb: null, hook: null, word: null, ...more });
const target = (state: PlayerState, phase = 0, pace = 0, landing = 0) => playerPose(state, phase, pace, landing, { ...STANDING });

describe('the player’s shared motion', () => {
  it('does not accumulate a rope-pulling pose through repeated reading or Pause frames', () => {
    const motion = createPlayerMotion(), state = player();
    const base = { ...motion.update(state, 0, 1 / 60, null) };
    let pulling: Pose | undefined;
    for (let frame = 0; frame < 600; frame++) {
      const posed = motion.update(state, 0, 0, null);
      expect(posed).toEqual(base);
      // Halfway into taking the weight, the view adds the pull to this held base.
      posed.lean += (-.24 - posed.lean) * .5;
      posed.kneeL += (.25 - posed.kneeL) * .5;
      posed.kneeR += (.25 - posed.kneeR) * .5;
      if (pulling) expect(posed).toEqual(pulling);
      pulling = { ...posed };
    }
  });

  it('keeps caller gestures out of scripted entry, paused holds and the return to walking', () => {
    for (const calm of [false, true]) {
      const motion = createPlayerMotion(), untouched = createPlayerMotion(), state = player();
      const scenePose = { ...STANDING, lean: .3, armL: 1.1, kneeL: .4 };
      let output: Pose | undefined;
      for (let frame = 0; frame < 240; frame++) {
        const scripted = frame >= 40 && frame < 160 ? scenePose : null;
        const dt = frame >= 90 && frame < 120 ? 0 : 1 / 60;
        const x = frame > 180 ? (frame - 180) / 20 : 0;
        const posed = motion.update(state, x, dt, scripted, 0, calm);
        expect(posed).toEqual(untouched.update(state, x, dt, scripted, 0, calm));
        if (output) expect(posed).toBe(output);
        output = posed;
        posed.lean += .3; posed.armR = 2.4; posed.kneeL += .4;
      }
    }
  });

  it('blinks with the cast without exceeding the asset texture limit or moving his cheeks', () => {
    const body = createPlayerStandIn(), head = body.group.getObjectByName('player-head') as Mesh;
    const open = head.geometry.getAttribute('position'), closed = head.geometry.morphAttributes.position![0]!;
    expect(open.count).toBeLessThanOrEqual(TEXTURE_LIMIT);
    expect(closed.count).toBe(open.count);
    let moved = 0;
    for (let i = 0; i < open.count; ++i) {
      if (open.getY(i) === closed.getY(i)) continue;
      expect(open.getX(i)).toBeGreaterThan(.12);
      expect(Math.abs(open.getZ(i))).toBeLessThan(.14);
      moved++;
    }
    expect(moved).toBeGreaterThan(0);
    body.face(0, 0, .8);
    expect(head.morphTargetInfluences![0]).toBe(.8);
    body.dispose();
  });

  it('keeps the stand-in mouth target at its visible lips through growth and head turns', () => {
    const body = createPlayerStandIn(), lips = body.group.getObjectByName('player-mouth')!;
    body.group.position.set(7, 3, -2); body.group.rotation.y = -.35;
    for (const size of [1, 8 / 3]) for (const nod of [-.25, 0, .3]) {
      body.group.scale.setScalar(size);
      body.pose({ ...STANDING, nod, turn: .4, lean: .1 });
      expect(body.mouth(new Vector3()).distanceTo(lips.getWorldPosition(new Vector3()))).toBeLessThan(1e-8);
    }
    body.dispose();
  });

  it('releases every owned stand-in resource once when the model takes its place', () => {
    const elof = createPlayerStandIn(), geometries = new Set<Mesh['geometry']>(), materials = new Set<Material>();
    elof.group.traverse(object => {
      if (!(object instanceof Mesh)) return;
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    });
    const dispose = [...geometries, ...materials].map(resource => vi.spyOn(resource, 'dispose'));
    elof.dispose();
    elof.dispose();
    expect(geometries.size).toBeGreaterThan(10);
    expect(materials.size).toBe(6);
    for (const owned of dispose) expect(owned).toHaveBeenCalledTimes(1);
  });

  it('uses actual distance, freezes while paused, and never runs against a wall or on a ride', () => {
    const motion = createPlayerMotion(), state = player({ vx: RUN_SPEED });
    for (let i = 0; i < 90; i++) motion.update(state, 0, 1 / 60, null);
    expect(motion.update(state, 0, 1 / 60, null).legL).toBe(0);
    let reach = 0;
    for (let i = 1; i <= 30; i++) reach = Math.max(reach, Math.abs(motion.update(state, i * RUN_SPEED / 60, 1 / 60, null).legL));
    const running = { ...motion.update(state, RUN_SPEED * 31 / 60, 1 / 60, null) };
    expect(reach).toBeGreaterThan(0.3);
    expect(running.elbowR).toBeGreaterThan(0.6);
    for (let i = 0; i < 30; i++) expect(motion.update(state, RUN_SPEED * 31 / 60, 0, null)).toEqual(running);
    for (const mode of ['slide', 'ledge', 'swing', 'ride', 'down', 'bubble'] as const) {
      const special = player({ mode, grounded: false });
      expect(target(special, 0, 0)).toEqual(target(special, 9, 1));
    }
  });

  it('puts the foot down ahead on a knee that gives, folds the foot that swings through, and reaches further in a run', () => {
    // The left heel comes down at the start of the stride: that leg ahead, its knee nearly straight, the other behind.
    const walk = target(player(), 0, WALK_SPEED / 3), run = target(player(), 0, RUN_SPEED);
    expect(walk.legL).toBeGreaterThan(0.2);
    expect(ankleOf(walk, 0, STAND_IN_LEGS).ahead).toBeGreaterThan(0.08); expect(ankleOf(walk, 1, STAND_IN_LEGS).ahead).toBeLessThan(-0.03);
    expect(walk.kneeL).toBeLessThan(0.45);
    // A moment on, the weight on it, its knee has given.
    expect(target(player(), 0.5, WALK_SPEED / 3).kneeL).toBeGreaterThan(0.15);
    // Swinging through, the knee folds, about as far as a walking child's: further in a run, its heel kicked up behind.
    const fold = (speed: number) => Math.max(...Array.from({ length: 40 }, (_, i) => target(player(), i * Math.PI / 20, speed).kneeL));
    expect(fold(WALK_SPEED / 3)).toBeGreaterThan(walk.kneeL + 0.5); expect(fold(WALK_SPEED / 3)).toBeLessThan(1.6);
    expect(fold(RUN_SPEED)).toBeGreaterThan(fold(WALK_SPEED / 3) + 0.3);
    // Half a stride on it is the right heel's turn, the same way round.
    const opposite = target(player(), Math.PI, RUN_SPEED);
    expect(opposite.legR).toBeCloseTo(run.legL, 1); expect(opposite.kneeR).toBeCloseTo(run.kneeL, 1);
    // A run reaches further, and drives the bent arms: each arm goes with the other side's leg.
    const most = (speed: number) => Math.max(...Array.from({ length: 40 }, (_, i) => ankleOf(target(player(), i * Math.PI / 20, speed), 0, STAND_IN_LEGS).ahead));
    expect(most(RUN_SPEED)).toBeGreaterThan(most(WALK_SPEED / 3) + 0.03);
    expect(run.armL).toBeLessThan(0); expect(run.armR).toBeGreaterThan(0);
    expect(run.elbowL).toBeGreaterThan(walk.elbowL + 0.5);
  });

  it('leans a little into a walk and more into a run, his head up, and keeps leaning the way he goes when he jumps on the run', () => {
    // Olov, 14 November 2026: "Elof lutar så mycket bakåt när han springer", and then: "Han ska inte luta onaturligt bakåt
    // eller framåt". His foot comes down near under him now, so the trunk needs no twenty degrees to stand over it: a few
    // degrees walking, ten or so at a run, fifteen in a sprint, the head held up to look ahead.
    const body = createPlayerStandIn(), at = (name: string) => body.group.getObjectByName(name)!.getWorldPosition(new Vector3());
    for (let i = 0; i < 16; i++) {
      const phase = i * Math.PI / 8;
      const walk = target(player(), phase, WALK_SPEED / 3), jog = target(player(), phase, RUN_SPEED / 3), sprint = target(player(), phase, RUN_SPEED);
      expect(walk.lean).toBeGreaterThan(0.03); expect(walk.lean).toBeLessThan(0.1);
      expect(jog.lean).toBeGreaterThan(walk.lean + 0.05); expect(jog.lean).toBeLessThan(0.22);
      expect(sprint.lean).toBeGreaterThan(jog.lean + 0.04); expect(sprint.lean).toBeLessThan(0.3);
      expect(sprint.lean + sprint.nod).toBeGreaterThan(0.1);
      expect(sprint.lean + sprint.nod).toBeLessThan(0.25);
      body.pose(sprint); body.group.updateWorldMatrix(true, true);
      const head = at('player-head'), hips = at('player-hip-left').add(at('player-hip-right')).multiplyScalar(0.5);
      expect(Math.atan2(head.x - hips.x, head.y - hips.y)).toBeGreaterThan(0.18);
    }
    for (const vy of [JUMP_SPEED * 0.6, 0, -JUMP_SPEED * 0.6]) {
      const air = (carry: number) => playerPose(player({ grounded: false, vy }), 0, 0, 0, { ...STANDING }, undefined, { t: 1, pushed: true, carry });
      expect(air(1).lean).toBeGreaterThan(air(0).lean + 0.1);
    }
  });

  it('paces the stride by how fast he goes for his size, so the planted foot holds still', () => {
    for (const speed of [WALK_SPEED / 3, RUN_SPEED / 3, WALK_SPEED]) {
      // Over a step's ground the stride goes half a turn round, and the foot on the ground goes back under him as far
      // as he goes on: where it stands flat (its ankle's place, less what its roll from heel to toe moves it).
      const { step } = strideAt(speed), at = { x: 0, y: 0 };
      const flat = (phase: number) => {
        const foot = ankleOf(target(player(), phase, speed), 0, STAND_IN_LEGS);
        return foot.ahead - rolled(0, foot.pitch, STAND_IN_LEGS, at).x;
      };
      // Through the middle of the left foot's time on the ground (it comes down at the stride's start).
      for (let turn = 0.2; turn < 0.6; turn += 0.05) {
        const on = 0.02, along = on / Math.PI * step;
        expect((flat(turn * Math.PI + on) - flat(turn * Math.PI)) / -along).toBeCloseTo(1, 1);
      }
    }
    // His steps are longer as he goes faster, and a walk's cadence is a small boy's at either size: one and a half to
    // four steps a second.
    expect(strideAt(RUN_SPEED).step).toBeGreaterThan(strideAt(WALK_SPEED).step + 0.2);
    for (const speed of [WALK_SPEED / 3, WALK_SPEED]) {
      const steps = speed / strideAt(speed).step;
      expect(steps).toBeGreaterThan(1.5); expect(steps).toBeLessThan(4);
    }
  });

  it('leans into a start, stops on bent knees without rocking far back, then settles without marching in place', () => {
    const motion = createPlayerMotion(), state = player();
    let x = 0, startingLean = 0, cruisingLean = 0;
    motion.update(state, x, 1 / 60, null);
    for (let frame = 1; frame <= 90; frame++) {
      x += RUN_SPEED * Math.min(1, frame / 18) / 60;
      const p = motion.update(state, x, 1 / 60, null);
      if (frame <= 24) startingLean = Math.max(startingLean, p.lean);
      if (frame > 60) cruisingLean = Math.max(cruisingLean, p.lean);
    }
    // Into the start he leans as far as he does at speed and a little more, but never bent far over.
    expect(startingLean).toBeGreaterThan(0.15); expect(startingLean).toBeLessThan(0.36);
    expect(cruisingLean).toBeGreaterThan(0.2); expect(cruisingLean).toBeLessThan(0.3);
    let stoppingLean = Infinity, planted = 0;
    for (let frame = 1; frame <= 15; frame++) {
      x += RUN_SPEED * Math.max(0, 1 - frame / 9) / 60;
      const p = motion.update(state, x, 1 / 60, null);
      stoppingLean = Math.min(stoppingLean, p.lean);
      if (frame >= 9) planted = Math.max(planted, Math.min(p.kneeL, p.kneeR));
      expect(p.seat).toBeNull();
    }
    // Braking hard from a sprint the trunk comes up, and back only a little (it rocked back ten degrees at every stop).
    expect(stoppingLean).toBeLessThan(0.15); expect(stoppingLean).toBeGreaterThan(-0.12); expect(planted).toBeGreaterThan(0.07);
    for (let frame = 0; frame < 54; frame++) motion.update(state, x, 1 / 60, null);
    const settled = motion.update(state, x, 1 / 60, null);
    expect(Math.abs(settled.legL)).toBeLessThan(0.01); expect(settled.kneeR).toBeLessThan(0.01); expect(settled.bounce).toBe(0);
    expect(Math.abs(settled.lean)).toBeLessThan(0.03);
  });

  it('plants for a reversal and directs the weight shift into the new facing, with quieter reduced motion', () => {
    const reverse = (facing: 1 | -1, calm: boolean) => {
      const motion = createPlayerMotion(), state = player();
      let x = 0;
      motion.update(state, x, 1 / 60, null, 0, calm);
      for (let frame = 0; frame < 45; frame++) {
        x += RUN_SPEED / 60;
        motion.update(state, x, 1 / 60, null, 0, calm);
      }
      state.facing = facing;
      for (let frame = 1; frame <= 9; frame++) {
        x += RUN_SPEED * (1 - frame / 9) / 60;
        motion.update(state, x, 1 / 60, null, 0, calm);
      }
      return { ...motion.update(state, x, 0, null, 0, calm) };
    };
    const stopping = reverse(1, false), turning = reverse(-1, false), calm = reverse(-1, true);
    expect(turning.lean).toBeGreaterThan(stopping.lean + 0.15);
    expect(turning.nod).toBeLessThan(stopping.nod);
    expect(turning.lean).toBeGreaterThan(calm.lean + 0.04);
    expect(calm.kneeL).toBeCloseTo(turning.kneeL, 8); expect(calm.kneeR).toBeCloseTo(turning.kneeR, 8);
  });

  it('takes off with the leg already leading instead of choosing the same knee for every jump', () => {
    const jump = (frames: number) => {
      const motion = createPlayerMotion(), state = player();
      let x = 0;
      motion.update(state, x, 1 / 60, null);
      for (let frame = 0; frame < frames; frame++) {
        x += RUN_SPEED / 60;
        motion.update(state, x, 1 / 60, null);
      }
      const before = { ...motion.update(state, x, 0, null) };
      state.grounded = false; state.vy = JUMP_SPEED;
      for (let frame = 0; frame < 12; frame++) {
        x += RUN_SPEED / 60;
        motion.update(state, x, 1 / 60, null);
      }
      const rising = { ...motion.update(state, x, 0, null) };
      expect(Math.sign(rising.legL - rising.legR)).toBe(Math.sign(before.legL - before.legR));
      expect(Math.sign(rising.kneeL - rising.kneeR)).toBe(Math.sign(before.legL - before.legR));
      expect(motion.update(state, x, 0, null)).toEqual(rising);
      return rising;
    };
    // A step later it is the other leg that leads.
    const steps = RUN_SPEED / strideAt(RUN_SPEED).step, later = Math.round(60 / steps);
    expect(Math.sign(jump(24).legL - jump(24).legR)).toBe(-Math.sign(jump(24 + later).legL - jump(24 + later).legR));
  });

  it('steps out of carried modes without adding a false landing impact, and without a snap', () => {
    for (const mode of ['climb', 'slide', 'ledge', 'ride', 'bubble', 'down'] as const) {
      const motion = createPlayerMotion(), state = player({ mode, grounded: false, t: 1 });
      for (let frame = 0; frame < 45; frame++) motion.update(state, 0, 1 / 60, null);
      const before = { ...motion.update(state, 0, 0, null) };
      // The knees go on as they were (still), and straighten from there: they never bend further, as a landing would.
      let last = before, fastest = 0;
      for (let frame = 0; frame < 40; frame++) {
        const now = { ...motion.update(player(), 0, 1 / 60, null) };
        expect(now.kneeL).toBeLessThanOrEqual(last.kneeL + 1e-9); expect(now.kneeR).toBeLessThanOrEqual(last.kneeR + 1e-9);
        fastest = Math.max(fastest, Math.abs(now.kneeL - last.kneeL) * 60, Math.abs(now.kneeR - last.kneeR) * 60);
        if (frame === 0) { expect(now.kneeL).toBeCloseTo(before.kneeL, 6); expect(now.kneeR).toBeCloseTo(before.kneeR, 6); }
        last = now;
      }
      expect(last.kneeL).toBeLessThan(0.02); expect(last.kneeR).toBeLessThan(0.02);
      // A critically damped return: at most w/e of the way a second, never all at once.
      expect(fastest).toBeLessThan(Math.max(before.kneeL, before.kneeR) * 26 / Math.E + 1e-6);
    }
  });

  it('reads the rise and fall of an actual assisted jump, then absorbs its landing', () => {
    const sim = new Sim({ id: 'assisted-motion', spawn: { x: 0, y: .01 }, goalX: 100,
      ground: [{ x: -6, y: 0 }, { x: 12, y: 0 }], candy: [],
      jumps: [{ at: { x: 2, y: 0 }, dir: 1, land: { x: 4.5, y: 0 } }] }, { easyJumps: true });
    const motion = createPlayerMotion(), samples: { state: PlayerState; pose: Pose; vy: number }[] = [];
    let previous = sim.curr.y;
    for (let frame = 0; frame < 150; frame++) {
      for (let step = 0; step < 2; step++) sim.step({ x: frame < 70 ? 1 : 0, y: 0, hop: false, hopHeld: false, act: false });
      const pose = { ...motion.update(sim.curr, sim.curr.x, 1 / 60, null) };
      samples.push({ state: { ...sim.curr }, pose, vy: (sim.curr.y - previous) * 60 });
      previous = sim.curr.y;
      expect(motion.update(sim.curr, sim.curr.x, 0, null)).toEqual(pose);
    }
    const rising = samples.filter(s => s.state.mode === 'fly' && s.vy > 3);
    const falling = samples.filter(s => s.state.mode === 'fly' && s.vy < -3);
    expect(rising.length).toBeGreaterThan(4); expect(falling.length).toBeGreaterThan(4);
    expect([...rising, ...falling].every(s => s.state.vy === 0)).toBe(true);
    const fold = (p: Pose) => Math.max(p.kneeL, p.kneeR);
    expect(Math.max(...rising.map(s => fold(s.pose)))).toBeGreaterThan(Math.min(...falling.map(s => fold(s.pose))) + .25);
    const landed = samples.findIndex((s, i) => i > 0 && s.state.grounded && samples[i - 1]!.state.mode === 'fly');
    expect(landed).toBeGreaterThan(0);
    expect(Math.max(...samples.slice(landed, landed + 5).map(s => Math.min(s.pose.kneeL, s.pose.kneeR))))
      .toBeGreaterThan(Math.min(samples[landed - 1]!.pose.kneeL, samples[landed - 1]!.pose.kneeR) + .15);
  });

  it('keeps both arms raised through fast real swings at slower frame rates', () => {
    for (const fps of [20, 30, 60]) {
      const sim = new Sim({ id: 'swing-motion', spawn: { x: -.2, y: .01 }, goalX: 100,
        ground: [{ x: -8, y: 0 }, { x: 0, y: 0 }, { x: 0, y: -6 }, { x: 5, y: -6 }, { x: 5, y: 0 }, { x: 14, y: 0 }], candy: [],
        hooks: [{ x: 2.3, y: 3.5, length: 3 }] });
      const input = { x: 0, y: 0, hop: false, hopHeld: false, act: false };
      for (let step = 0; step < 24; step++) sim.step(input);
      sim.step({ ...input, act: true });
      const motion = createPlayerMotion(); let fastest = 0;
      for (let frame = 0; frame < fps * 8; frame++) {
        for (let step = 0; step < 120 / fps; step++) sim.step({ ...input, x: sim.curr.vx < -.05 ? -1 : 1 });
        fastest = Math.max(fastest, Math.abs(sim.curr.vx));
        const pose = motion.update(sim.curr, sim.curr.x, 1 / fps, null);
        if (frame > fps) { expect(pose.armL).toBeCloseTo(2.9, 5); expect(pose.armR).toBeCloseTo(2.9, 5); }
      }
      expect(fastest).toBeGreaterThan(8.5);
      const restored = motion.update(player({ vx: RUN_SPEED }), 90, 1 / fps, null);
      expect(restored.legL).toBe(0); expect(restored.armL).toBeLessThan(.03);
    }
  });

  it('climbs hand over hand from vertical travel, and holds its grip when stopped or paused', () => {
    const motion = createPlayerMotion(), state = player({ mode: 'climb', grounded: false, vy: CLIMB_SPEED });
    for (let frame = 0; frame < 90; frame++) motion.update(state, 0, 1 / 60, null);
    const blocked = { ...motion.update(state, 0, 1 / 60, null) };
    expect(blocked.armL).toBeCloseTo(blocked.armR, 6);
    let separation = 0;
    for (let frame = 0; frame < 45; frame++) {
      state.y += CLIMB_SPEED / 60;
      const p = motion.update(state, 0, 1 / 60, null);
      separation = Math.max(separation, Math.abs(p.armL - p.armR));
    }
    expect(separation).toBeGreaterThan(0.4);
    const climbing = { ...motion.update(state, 0, 0, null) };
    for (let frame = 0; frame < 30; frame++) expect(motion.update(state, 0, 0, null)).toEqual(climbing);
    for (let frame = 0; frame < 90; frame++) motion.update(state, 0, 1 / 60, null);
    const holding = { ...motion.update(state, 0, 1 / 60, null) };
    for (let frame = 0; frame < 90; frame++) motion.update(state, 0, 1 / 60, null);
    const still = motion.update(state, 0, 1 / 60, null);
    expect(still.armL).toBeCloseTo(holding.armL, 6); expect(still.kneeR).toBeCloseTo(holding.kneeR, 6);
  });

  it('pulls over a ledge in stages, braces for a slide, and looks down at a protected edge', () => {
    const hanging = target(player({ mode: 'ledge', grounded: false, t: 0 }));
    const pulling = target(player({ mode: 'ledge', grounded: false, t: 0.5 }));
    const standing = target(player({ mode: 'ledge', grounded: false, t: 1 }));
    expect(hanging.armL).toBeGreaterThan(2.5);
    expect(pulling.armL).toBeLessThan(hanging.armL); expect(pulling.kneeL).toBeGreaterThan(hanging.kneeL);
    expect(pulling.lean).toBeGreaterThan(0.2);
    expect(standing.armL).toBe(0); expect(standing.kneeL).toBe(0); expect(standing.lean).toBe(0);
    const slide = target(player({ mode: 'slide', grounded: false }));
    expect(slide.lean).toBeLessThan(0); expect(slide.nod).toBeGreaterThan(0);
    const edge = target(player({ atEdge: true }));
    expect(edge.nod).toBeGreaterThan(0.2); expect(edge.spread).toBeGreaterThan(0.1);
    expect(edge).toEqual(target(player({ atEdge: true }), 5, 1));
  });

  it('absorbs a harder fall more deeply than a small step down without lifting the planted sole', () => {
    const land = (speed: number) => {
      const motion = createPlayerMotion(), state = player({ grounded: false, vy: -speed });
      for (let frame = 0; frame < 30; frame++) motion.update(state, 0, 1 / 60, null);
      const before = motion.update(state, 0, 1 / 60, null).kneeL;
      let bend = 0;
      for (let frame = 0; frame < 20; frame++) {
        const p = motion.update(player(), 0, 1 / 60, null);
        bend = Math.max(bend, p.kneeL);
        expect(p.bounce).toBe(0); expect(p.seat).toBeNull();
      }
      return { bend, compression: bend - before };
    };
    const hard = land(JUMP_SPEED), soft = land(JUMP_SPEED * 0.15);
    expect(hard.bend).toBeGreaterThan(soft.bend + 0.1);
    expect(hard.compression).toBeGreaterThan(soft.compression + 0.25);
  });

  it('breathes quietly while idle, freezes when paused, and settles still with reduced motion', () => {
    const motion = createPlayerMotion(), state = player();
    for (let frame = 0; frame < 90; frame++) motion.update(state, 0, 1 / 60, null);
    const first = { ...motion.update(state, 0, 1 / 60, null) };
    for (let frame = 0; frame < 90; frame++) motion.update(state, 0, 1 / 60, null);
    const later = { ...motion.update(state, 0, 1 / 60, null) };
    expect(Math.abs(later.nod - first.nod)).toBeGreaterThan(0.015);
    expect(later.legL).toBe(0); expect(later.bounce).toBe(0);
    expect(motion.update(state, 0, 0, null)).toEqual(later);
    for (let frame = 0; frame < 90; frame++) motion.update(state, 0, 1 / 60, null, 0, true);
    const calm = { ...motion.update(state, 0, 1 / 60, null, 0, true) };
    for (let frame = 0; frame < 90; frame++) motion.update(state, 0, 1 / 60, null, 0, true);
    const still = motion.update(state, 0, 1 / 60, null, 0, true);
    expect(still.nod).toBeCloseTo(calm.nod, 8); expect(still.turn).toBeCloseTo(calm.turn, 8);
  });

  it('keeps gait phase with distance at different frame rates and resets after a teleport', () => {
    // The ground he covers paces his stride, not the frames: over the same ground he takes as many steps at any rate (the
    // legs cross once a step), whatever the frames between.
    const steps = [30, 60, 120, 240].map((fps) => {
      const motion = createPlayerMotion(), state = player({ vx: RUN_SPEED });
      motion.update(state, 0, 1 / fps, null);
      let crossings = 0, ahead = 0;
      for (let frame = 1; frame <= fps * 4; frame++) {
        const pose = motion.update(state, frame * RUN_SPEED / fps, 1 / fps, null), now = Math.sign(pose.legL - pose.legR);
        if (now !== 0 && now !== ahead) { if (ahead !== 0) crossings++; ahead = now; }
      }
      return crossings;
    });
    expect(steps[1]!).toBeGreaterThan(12);
    for (const count of steps) expect(Math.abs(count - steps[1]!)).toBeLessThanOrEqual(1);
    const motion = createPlayerMotion(), state = player({ vx: RUN_SPEED });
    motion.update(state, 0, 1 / 60, null);
    for (let i = 1; i < 30; i++) motion.update(state, i * RUN_SPEED / 60, 1 / 60, null);
    const teleported = motion.update(state, 90, 1 / 60, null);
    expect(teleported.legL).toBe(0); expect(teleported.kneeR).toBe(0);
    for (let i = 0; i < 30; i++) motion.update(state, 90, 1 / 60, null);
    expect(motion.update(state, 90, 1 / 60, null).legR).toBe(0);
  });

  it('distinguishes the rise, descent and soft landing, and gives scripted acting full priority', () => {
    // Tucked at the top of the arc, opening to reach for the ground as he falls.
    const top = target(player({ grounded: false, vy: 0 }));
    const down = target(player({ grounded: false, vy: -JUMP_SPEED }));
    expect(top.kneeL).toBeGreaterThan(down.kneeL + 0.6);
    expect(top.legL).toBeGreaterThan(down.legL + 0.5);
    const motion = createPlayerMotion(), falling = player({ grounded: false, vy: -JUMP_SPEED });
    for (let i = 0; i < 30; i++) motion.update(falling, 0, 1 / 60, null);
    const before = { ...motion.update(falling, 0, 1 / 60, null) };
    let bent = 0;
    for (let i = 0; i < 8; i++) bent = Math.max(bent, motion.update(player(), 0, 1 / 60, null).kneeL);
    expect(bent).toBeGreaterThan(before.kneeL + 0.2);
    const scripted = { ...STANDING, armR: 2.2, kneeL: 1.1, seat: 1.5, bounce: 0.2 };
    // A scene's pose takes over from whatever he was doing within a third of a second, not in one frame; then it is
    // held exactly, whatever he was doing.
    const first = { ...motion.update(player({ vx: RUN_SPEED }), 2, 1 / 60, scripted, 1) };
    expect(first.armR).toBeGreaterThan(0); expect(first.armR).toBeLessThan(1);
    for (let i = 0; i < 20; i++) motion.update(player({ vx: RUN_SPEED }), 2, 1 / 60, scripted, 1);
    expect(motion.update(player({ vx: RUN_SPEED }), 2, 1 / 60, scripted, 1)).toEqual(scripted);
    expect(motion.update(player(), 2, 0, null)).toEqual(scripted);
    for (let i = 0; i < 90; i++) motion.update(player(), 2, 1 / 60, null);
    const standing = motion.update(player(), 2, 1 / 60, null);
    expect(standing.armR).toBeCloseTo(STANDING.armR, 5); expect(standing.kneeL).toBeLessThan(1e-5);
    expect(standing.seat).toBeNull();
  });
});

describe('the rounded public player', () => {
  it('closes both hands onto a swing grip and restores the authored arms on release', () => {
    const body = createPlayerStandIn(), p = target(player({ mode: 'swing', grounded: false }));
    body.group.position.set(4, 2, -.1); body.group.rotation.set(0, -.35, .9, 'ZYX'); body.group.scale.setScalar(2);
    body.pose(p);
    const before = ['left', 'right'].map(side => body.group.getObjectByName(`player-shoulder-${side}`)!.quaternion.clone());
    const a = body.hand(0, new Vector3()), b = body.hand(1, new Vector3()), centre = a.clone().add(b).multiplyScalar(.5);
    const up = new Vector3(-Math.sin(.9), Math.cos(.9), 0);
    centre.addScaledVector(up, -.16);
    body.reach(0, centre); expect(body.hand(0, a).distanceTo(centre)).toBeLessThan(1e-6);
    centre.addScaledVector(up, -.12);
    body.reach(1, centre); expect(body.hand(1, b).distanceTo(centre)).toBeLessThan(1e-6);
    body.pose(p);
    for (const [i, side] of ['left', 'right'].entries()) {
      expect(body.group.getObjectByName(`player-shoulder-${side}`)!.quaternion.angleTo(before[i]!)).toBeLessThan(1e-7);
    }
  });

  it('keeps every boot corner above the floor through the gait, jump and landing, with one sole planted', () => {
    const body = createPlayerStandIn();
    body.group.position.set(7, 4, -2); body.group.rotation.y = 0.7; body.group.scale.set(2, 3, 2);
    const point = new Vector3();
    const poses = Array.from({ length: 40 }, (_, frame) => target(player(), frame * Math.PI / 20, 1));
    poses.push(target(player(), 0, 0, 1), target(player({ atEdge: true })), target(player({ grounded: false, vy: JUMP_SPEED })), target(player({ grounded: false, vy: -JUMP_SPEED })));
    for (const p of poses) {
      body.pose(p); body.group.updateWorldMatrix(true, true);
      if (p.legR < 0) {
        const nearLeg = body.group.getObjectByName('player-hip-right')!, nearArm = body.group.getObjectByName('player-shoulder-right')!;
        expect(nearLeg.position.z).toBeGreaterThan(0); expect(nearArm.position.z).toBeGreaterThan(0);
        expect(nearLeg.rotation.z * nearArm.rotation.z).toBeLessThan(0);
      }
      let lowest = Infinity;
      for (const side of ['left', 'right']) {
        const foot = body.group.getObjectByName(`player-boot-${side}`) as Mesh;
        const vertices = foot.geometry.getAttribute('position');
        for (let i = 0; i < vertices.count; i++) {
          point.fromBufferAttribute(vertices, i); foot.localToWorld(point); body.group.worldToLocal(point);
          lowest = Math.min(lowest, point.y);
        }
      }
      expect(lowest).toBeCloseTo(0, 6);
    }
  });

  it('uses the requested ankle angles while preserving the stand-in boot dimensions and floor contact', () => {
    const body = createPlayerStandIn();
    for (const [left, right] of [[0, 0], [.45, -.2], [-.35, .6]]) {
      body.pose({ ...STANDING, footL: left!, footR: right! }); body.group.updateMatrixWorld(true);
      let low = Infinity;
      for (const [side, requested] of [['left', left!], ['right', right!]] as const) {
        const boot = body.group.getObjectByName(`player-boot-${side}`) as Mesh;
        const heel = boot.localToWorld(new Vector3(-.1, -.045, 0)), toe = boot.localToWorld(new Vector3(.1, -.045, 0));
        expect(Math.atan2(toe.y - heel.y, toe.x - heel.x)).toBeCloseTo(requested, 6);
        boot.geometry.computeBoundingBox();
        expect(boot.geometry.boundingBox!.getSize(new Vector3()).toArray()).toEqual([
          expect.closeTo(.2, 6), expect.closeTo(.09, 6), expect.closeTo(.13, 6),
        ]);
        const vertices = boot.geometry.getAttribute('position');
        for (let i = 0; i < vertices.count; i++) low = Math.min(low, boot.localToWorld(new Vector3().fromBufferAttribute(vertices, i)).y);
      }
      expect(low).toBeCloseTo(0, 6);
    }
  });

  it('places an explicit seat and bounce at the requested hip height, and bends knees opposite elbows', () => {
    const body = createPlayerStandIn();
    body.pose({ ...STANDING, seat: 1.5, bounce: 0.2 }); body.group.updateWorldMatrix(true, true);
    const hip = body.group.getObjectByName('player-hip-left')!;
    expect(hip.getWorldPosition(new Vector3()).y).toBeCloseTo(1.7 / 5.2, 6);
    body.pose({ ...STANDING, elbowL: 0.8, kneeL: 0.8 }); body.group.updateWorldMatrix(true, true);
    const elbow = body.group.getObjectByName('player-elbow-left')!;
    const knee = body.group.getObjectByName('player-knee-left')!;
    const hand = elbow.localToWorld(new Vector3(0, -0.145, 0));
    const ankle = knee.localToWorld(new Vector3(0, -0.21, 0));
    expect(hand.x).toBeGreaterThan(elbow.getWorldPosition(new Vector3()).x + 0.08);
    expect(ankle.x).toBeLessThan(knee.getWorldPosition(new Vector3()).x - 0.1);
  });
});

describe('the player’s existing named-bone adapter', () => {
  it('uses the shared local-X-forward contract, preserves rest rotations, and grounds feet under a transformed parent', () => {
    const model = new Group();
    const limbs: { upper: Bone; lower: Bone; end: Bone }[] = [];
    for (const [side, x] of [['l', 0.08], ['r', -0.08]] as const) {
      for (const leg of [true, false]) {
        const upper = new Bone(), lower = new Bone(), end = new Bone();
        upper.name = `${leg ? 'thigh' : 'upperarm'}_${side}`;
        lower.name = `${leg ? 'calf' : 'lowerarm'}_${side}`;
        end.name = `${leg ? 'foot' : 'hand'}_${side}`;
        upper.position.set(x, leg ? 0.4 : 0.65, 0);
        // As Blender exports them: half a turn round z, so local +Y runs down the limb and local +Z still faces
        // the body's front. A positive turn round local X then brings the limb forward.
        upper.rotation.z = Math.PI;
        lower.position.y = leg ? 0.19 : 0.145; end.position.y = leg ? 0.21 : 0.145;
        lower.add(end); upper.add(lower); model.add(upper); limbs.push({ upper, lower, end });
      }
    }
    model.rotation.y = Math.PI / 2; // The public player's enclosing group faces +X.
    const rig = createModelRig(model, 1), parent = new Group(); parent.add(rig.group);
    parent.position.set(5, 3, -2); parent.rotation.y = 0.8; parent.scale.setScalar(2.4);
    rig.pose({ ...STANDING, armL: 0, armR: 0, elbowL: 0, elbowR: 0 }); parent.updateWorldMatrix(true, true);
    const hand = model.getObjectByName('hand_l')!;
    const before = rig.group.worldToLocal(hand.getWorldPosition(new Vector3()));
    rig.pose({ ...STANDING, armL: 0.7, elbowL: 0.4, legL: 0.6, kneeL: 0.8 }); parent.updateWorldMatrix(true, true);
    const reaching = rig.group.worldToLocal(hand.getWorldPosition(new Vector3()));
    expect(reaching.x).toBeGreaterThan(before.x + 0.15);
    // The thigh brings its knee forward, and the knee bends the foot back behind it, in the model's own space.
    const inModel = (name: string) => model.worldToLocal(model.getObjectByName(name)!.getWorldPosition(new Vector3()));
    expect(inModel('calf_l').z).toBeGreaterThan(inModel('thigh_l').z + 0.1);
    expect(inModel('foot_l').z).toBeLessThan(inModel('calf_l').z - 0.03);
    expect(inModel('lowerarm_l').z).toBeGreaterThan(inModel('upperarm_l').z + 0.05);
    const feet = ['foot_l', 'foot_r'].map((name) => rig.group.worldToLocal(model.getObjectByName(name)!.getWorldPosition(new Vector3())).y);
    expect(Math.min(...feet)).toBeCloseTo(0, 6);
    const posed = limbs[0]!.upper.quaternion.clone();
    rig.pose({ ...STANDING, armL: 0.7, elbowL: 0.4, legL: 0.6, kneeL: 0.8 });
    expect(limbs[0]!.upper.quaternion.angleTo(posed)).toBeLessThan(1e-7);
    rig.pose({ ...STANDING, armL: 0, armR: 0, elbowL: 0, elbowR: 0 });
    const rest = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI);
    for (const limb of limbs) expect(limb.upper.quaternion.angleTo(rest)).toBeLessThan(1e-7);
  });
});
