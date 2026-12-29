import { Color, Mesh, PerspectiveCamera, ShaderLib, Vector3, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { PLANK, POST } from '../../src/render/bark-detail';
import { createSky } from '../../src/render/dressing/sky';
import { PLACES } from '../../src/render/dressing';
import { chaseTurn, MODEL_TURN } from '../../src/render/ghost-model';
import { swayingBough } from '../../src/render/ledges';
import { wildflower } from '../../src/render/lift/flora/wildflowers';
import { mammaSteps } from '../../src/render/myren-helper';
import { createAirLayers } from '../../src/render/sunbreaks';

describe('light suspended between the trees', () => {
  it('aligns the layers with the actual camera, including a zoomed, turned portrait shot', () => {
    const camera = new PerspectiveCamera(35, .58, .2, 200);
    camera.position.set(33, 6, 12);
    camera.zoom = 1.7;
    camera.lookAt(31, .75, .4);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    const layers = createAirLayers();
    layers.set(camera, 'forest', 'ultra', 3, 1, false);
    expect(layers.eye.equals(camera.position)).toBe(true);
    for (const [x, y] of [[.85, .91], [0, 0], [-.65, .21]] as const) {
      const expected = new Vector3(x, y, .5).unproject(camera).sub(camera.position).normalize();
      const direction = new Vector3(x, y, 1).applyMatrix3(layers.basis).normalize();
      expect(direction.distanceTo(expected)).toBeLessThan(1e-10);
    }
  });

  it('removes direct sunlight at night and in storms, and resets both layers after a tier change', () => {
    const camera = new PerspectiveCamera(), layers = createAirLayers();
    layers.set(camera, 'forest', 'ultra', 1, .6, false);
    expect(layers.amount.toArray()).toEqual([.6,.155,1,1]);
    layers.set(camera, 'forest', 'high', 2, 1, true);
    expect(layers.amount.toArray()).toEqual([0,.155,2,0]);
    layers.set(camera, 'garden', 'ultra', 2, 0, false);
    expect(layers.amount.x).toBe(0);
    for (const tier of ['mid', 'low', 'phone'] as const) {
      layers.set(camera, 'bog', tier, 3, 1, false);
      expect(layers.amount.toArray()).toEqual([0,0,3,0]);
    }
    layers.set(camera, 'home', 'ultra', 4, 1, false);
    expect(layers.amount.y).toBe(0);
  });

  it('keeps the aspect correction live and the solar disc off the storm sky', () => {
    for (const noSun of [true, false]) {
      const sky = createSky(null, new Color(), { ...PLACES.bog, noSun });
      const shader = { ...ShaderLib.basic, uniforms: {} } as WebGLProgramParametersWithUniforms;
      sky.material.onBeforeCompile(shader, null as unknown as WebGLRenderer);
      sky.clouds!(1.74, true);
      const shape = shader.uniforms.skyShape!.value;
      expect(shape.w).toBe(1.74);
      expect(shape.z > 0).toBe(!noSun);
      sky.clouds!(.7, false);
      expect(shape.w).toBe(0);
      sky.material.dispose();
      sky.geometry.dispose();
    }
  });
});

describe('detail in the play plane', () => {
  it('presents the painted face to the camera in both directions for both rigs', () => {
    const axis = new Vector3(0, 1, 0);
    for (const right of [false, true]) for (const look of [-.12, .12]) {
      const yaw = chaseTurn(right, look);
      const front = new Vector3(1, 0, 0).applyAxisAngle(axis, yaw);
      const packed = new Vector3(0, 0, 1).applyAxisAngle(axis, MODEL_TURN + yaw);
      expect(front.distanceTo(packed)).toBeLessThan(1e-10);
      expect(front.z).toBeGreaterThan(.38);
      expect(front.x > 0).toBe(right);
    }
  });

  it('keeps sprays and moss behind the walk plane and preserves the landing height', () => {
    for (const width of [1.4, 2.2, 2.5, 5]) {
      const { bough, stem } = swayingBough(width);
      bough.computeBoundingBox();
      expect(bough.boundingBox!.max.z).toBeLessThan(0);
      expect(Math.abs(bough.boundingBox!.max.y)).toBeLessThan(.025);
      expect(bough.getAttribute('barky').count).toBe(bough.getAttribute('position').count);
      // Only the very centre of the original wooden cylinder can crest the
      // landing line. Every needle, lichen strand and moss tip is underneath.
      const p = bough.getAttribute('position'), kind = bough.getAttribute('barky');
      let high = -Infinity;
      for (let i = 0; i < p.count; i++) if (kind.getX(i) === 0) high = Math.max(high, p.getY(i));
      expect(high).toBeLessThan(0);
      bough.dispose(); stem.dispose();
    }
  });

  it('gives the bog steps horizontal boards, upright posts and one mesh behind the path', () => {
    const group = mammaSteps();
    expect(group.children).toHaveLength(1);
    const mesh = group.children[0] as Mesh;
    const geometry = mesh.geometry;
    const runs = new Set(geometry.getAttribute('barky').array);
    expect(runs).toEqual(new Set([0, POST, PLANK]));
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.max.y).toBeCloseTo(2.35);
    expect(geometry.boundingBox!.max.z).toBeLessThan(-.5);
    geometry.dispose();
    if (!Array.isArray(mesh.material)) mesh.material.dispose();
  });

  it.each(['juniper', 'starflower', 'rush'] as const)('builds a repeatable, finite %s with its root below the surface', kind => {
    const a = wildflower(kind), b = wildflower(kind);
    a.computeBoundingBox();
    expect(a.boundingBox!.min.y).toBeLessThan(0);
    expect(a.boundingBox!.max.y).toBeGreaterThan(.2);
    for (const attribute of ['position', 'color', 'normal']) {
      const values = a.getAttribute(attribute).array;
      expect(values.every(Number.isFinite)).toBe(true);
      expect(values).toEqual(b.getAttribute(attribute).array);
    }
    a.dispose(); b.dispose();
  });
});
