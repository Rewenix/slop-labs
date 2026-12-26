import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DirectionalLight,
  Frustum,
  Group,
  Matrix4,
  MeshBasicMaterial,
  PerspectiveCamera,
} from '../vendor/three.module.min.js';
import { Batch, V } from '../js/mesh.js';
import { Brush, bindShoots, flexible, moveShoot } from '../js/brush.js';
import { canopyRanges, detailedCanopy, makeShoot, shootProjection } from '../js/canopy.js';
import { woodlandMaterials } from '../js/materials.js';

// Real branch endpoints come from the physics world as plain coordinates.
const shoot = () => ({
  from: { x: 1, y: 2, z: 3 },
  tip: V(1, 2, 4),
  width: V(0.47, 0, 0),
  hue: [0.8, 1, 0.6],
});

test('a camera turn in a dense crown keeps every visible shoot, even above the old instance caps', () => {
  for (const low of [true, false]) {
    const scene = new Group(),
      mat = new MeshBasicMaterial();
    const camera = new PerspectiveCamera(72, 1.8, 0.03, 80);
    const frustum = new Frustum();
    const sources = [];
    for (const [z, n] of [
      [-5, 240],
      [5, 192],
    ]) {
      for (let i = 0; i < n; i++) {
        const x = (i % 16) * 0.1 - 0.8;
        const y = Math.floor(i / 16) * 0.07 - 0.5;
        sources.push({ ...shoot(), from: { x, y, z }, tip: V(x, y + 1, z) });
      }
    }
    const tick = detailedCanopy(
      scene,
      [{ tree: { kind: 0, x: 0, z: 0 }, sources, sprays: [] }],
      { details: mat, twigs: mat },
      low,
      frustum
    );
    const leaves = scene.getObjectByName('Near leaves');
    const twigs = scene.getObjectByName('Near twigs');
    for (const [yaw, z, n] of [
      [0, -5, 240],
      [Math.PI, 5, 192],
      [0, -5, 240],
    ]) {
      camera.rotation.y = yaw;
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(
        new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      );
      tick(camera.position);
      assert.equal(leaves.count, n);
      assert.equal(twigs.count, n);
      assert.equal(leaves.instanceMatrix.updateRanges[0].count, 16 * n);
      const m = new Matrix4();
      for (let i = 0; i < n; i++) {
        leaves.getMatrixAt(i, m);
        assert.equal(m.elements[14], z);
      }
    }
  }
});

test('near and middle distance leaves share one pose and never leave a gap between scans', () => {
  for (const low of [true, false]) {
    const scene = new Group(),
      mat = new MeshBasicMaterial();
    const q = { ...shoot(), tip: V(1, 2, 6), width: V(1.5, 0, 0) };
    const tick = detailedCanopy(
      scene,
      [{ tree: { kind: 0, x: 1, z: 3 }, sources: [q], sprays: [] }],
      { details: mat, twigs: mat },
      low
    );
    const near = scene.getObjectByName('Near leaves');
    const outer = scene.getObjectByName('Canopy leaves');
    const { x: start, y: end, w: fold } = canopyRanges(low);
    assert.ok(start >= (low ? 10 : 14) && end - start >= 8);
    const distances = [
      end + 1.6,
      end + 0.55,
      end - 0.01,
      start,
      fold + 0.01,
      fold - 0.01,
      7.5,
      6.65,
      5,
      4.6,
      4,
      3,
    ];
    const expected = new Matrix4().makeScale(3, 3, 3).setPosition(1, 2, 3);
    for (const d of [...distances, ...distances.toReversed()]) {
      tick(V(1 + d, 2, 4.5));
      assert.equal(near.count + outer.count, d >= end ? 0 : 1);
      if (d >= end) continue;
      const mesh = d < fold ? near : outer;
      assert.equal(mesh.count, 1);
      const actual = new Matrix4();
      mesh.getMatrixAt(0, actual);
      assert.deepEqual(actual.elements, expected.elements);
      assert.deepEqual(Array.from(mesh.instanceColor.array.slice(0, 3)), q.hue.map(Math.fround));
    }
  }
});

test('all four leaf templates fit their distant projections and keep their knots as the folds flatten', () => {
  for (const low of [true, false])
    for (let kind = 0; kind < 4; kind++) {
      const { leaves, outer } = makeShoot(kind, low);
      const { position, petiole, knot, weight, color, curl } = leaves.attributes;
      for (const key of ['position', 'petiole', 'knot', 'normal', 'uv', 'weight', 'color']) {
        assert.equal(leaves.attributes[key], outer.attributes[key]);
      }
      const stride = low ? 4 : 6;
      assert.equal(outer.index.count, (position.count / stride) * 6);
      for (let i = 0; i < position.count; i++) {
        const base = V()
          .fromBufferAttribute(knot, i)
          .lerp(V().fromBufferAttribute(petiole, i), petiole.getW(i));
        const projected = base.lerp(V().fromBufferAttribute(position, i), shootProjection.spread(low));
        assert.ok(Math.abs(projected.x) < shootProjection.width(kind) / 2);
        assert.ok(projected.z >= 0 && projected.z < shootProjection.height);
        if (!low && (i % stride === 2 || i % stride === 3)) {
          const middle = V().fromBufferAttribute(position, i);
          middle.y -= curl.getX(i);
          const flat = V()
            .fromBufferAttribute(position, i - 2)
            .lerp(V().fromBufferAttribute(position, i + 2), 0.5);
          assert.ok(middle.distanceTo(flat) < 1e-6);
          for (const a of [weight, color]) {
            assert.ok(Math.abs(a.getX(i) - 0.5 * (a.getX(i - 2) + a.getX(i + 2))) < 1e-6);
          }
        }
      }
    }
});

test('a close shoot stays joined to the branch as the camera crosses its spine', () => {
  for (const low of [true, false]) {
    const scene = new Group(),
      mat = new MeshBasicMaterial(),
      matrix = new Matrix4();
    const q = shoot();
    const tick = detailedCanopy(
      scene,
      [{ tree: { kind: 0, x: 1, z: 3 }, sources: [q], sprays: [] }],
      { details: mat, twigs: mat },
      low
    );
    const stems = scene.getObjectByName('Near twigs'),
      leaves = scene.getObjectByName('Near leaves');
    assert.equal(stems.instanceMatrix, leaves.instanceMatrix);
    assert.equal(stems.geometry.attributes.curve, leaves.geometry.attributes.curve);
    const update = (x, dt) => {
      tick(V(x, 2.26, 3.5), dt, { mode: 'climb' });
      assert.equal(stems.count, 1);
      assert.equal(leaves.count, 1);
      leaves.getMatrixAt(0, matrix);
      assert.ok(matrix.elements.every(Number.isFinite));
      assert.equal(V().setFromMatrixPosition(matrix).distanceTo(q.from), 0);
      const tip = V(0, 0, 1).applyMatrix4(matrix);
      assert.ok(Math.abs(tip.distanceTo(q.from) - 1) < 1e-6);
      return tip;
    };
    assert.equal(update(3, 0.016).distanceTo(q.tip), 0);
    for (let i = 8; i >= -5; i--) {
      const bent = update(1 + i / 10, 1 / 30);
      if (Math.abs(i) < 3) assert.ok(bent.x < 0.6);
    }
    // The branch does not snap back in one frame as we clear it.
    assert.ok(update(-1, 0.016).distanceTo(q.tip) > 0.1);
    for (let i = 0; i < 60; i++) update(-1, 1 / 60);
    assert.equal(update(-1, 0.016).distanceTo(q.tip), 0);
  }
});

test('a trunk shoot touching the hips bends even with the eye above it and looking away', () => {
  const brush = new Brush(),
    q = shoot();
  const eye = V(1.29, 3.06, 3.5);
  const theta = Math.PI / 2;
  for (let i = 0; i < 30; i++) {
    brush.update(eye, 1 / 60, { mode: 'climb', theta, yaw: i * 0.27 });
    brush.bend(q);
    assert.ok(brush.body.distanceTo(V(1.08, 2.09, 3.5)) < 1e-6);
  }
  assert.ok(q.bend.angle > 0.55);
  assert.ok(eye.distanceTo(q.tip) > 1);
});

test('contact follows the shoulders around a branch and is independent of head turns and frame rate', () => {
  const frame = { normal: V(0, -1, 0), forward: V(1, 0, 0) };
  const step = (rate) => {
    const brush = new Brush(),
      q = shoot();
    const eye = V(2, 1.85, 3.5);
    for (let i = 0; i < rate / 10; i++) {
      brush.update(eye, 1 / rate, { mode: 'cling', frame, yaw: i });
      brush.bend(q);
    }
    assert.ok(brush.body.distanceTo(V(1.44, 2, 3.5)) < 1e-6);
    return q.bend.angle;
  };
  assert.ok(step(30) > 0.25);
  assert.ok(Math.abs(step(30) - step(120)) < 1e-6);
});

test('twig and leaf shaders receive the current arm pose including the first frame of a grip', () => {
  const scene = new Group(),
    grip = new Group();
  const arm = { palm: V(1, 2, 3), elbow: V(0.83, 2.1, 3.15), visible: true };
  grip.userData.forearms = [arm];
  const mats = woodlandMaterials(
    { id: 0, fog: 0xe5e8e9, fogDensity: 0.03 },
    {},
    new DirectionalLight(),
    true
  );
  const update = detailedCanopy(scene, [], mats, true);
  const camera = V(1, 2.3, 3);
  const brush = update(camera, 1 / 60);
  brush.clearPaws(grip);
  for (const { uniforms } of [mats.twigs, mats.details]) {
    assert.deepEqual(uniforms.brushEye.value, camera);
    assert.deepEqual(uniforms.brushPalms.value[0], arm.palm);
    assert.deepEqual(uniforms.brushElbows.value[0], arm.elbow);
  }
  grip.visible = false;
  brush.clearPaws(grip);
  assert.ok(mats.twigs.uniforms.brushPalms.value[0].distanceTo(camera) > 1);
});

test('batched twigs, leaves and fruit move together without moving solid wood or accumulating drift', () => {
  const q = { ...shoot(), travel: 0.14 },
    brush = new Brush();
  const parts = [new Batch(), new Batch()].map((batch) => {
    for (const pt of [V(8, 3, 2), q.from, q.tip]) batch.vertex(pt, V(1, 0, 0), 0, 0, [1, 1, 1]);
    flexible(batch, 1, q);
    const mesh = batch.mesh(new Group(), new MeshBasicMaterial());
    bindShoots(batch, mesh);
    return mesh.geometry.attributes;
  });
  const step = (eye) => {
    brush.update(eye, 1 / 60, { mode: 'climb' });
    moveShoot(q, brush);
  };
  for (let i = 0; i < 14; i++) step(V(1.1, 2.26, 3.8));
  assert.ok(q.bend.shift.length() > 0.1 && q.bend.shift.length() <= 0.14);
  for (const { position, normal } of parts) {
    assert.deepEqual(Array.from(position.array.slice(0, 6)), [8, 3, 2, 1, 2, 3]);
    assert.ok(V().fromBufferAttribute(position, 2).distanceTo(q.tip.clone().add(q.bend.shift)) < 1e-6);
    assert.ok(
      V()
        .fromBufferAttribute(normal, 2)
        .distanceTo(V(1, 0, 0)) > 0.08
    );
    assert.equal(position.updateRanges.length, 1);
  }
  for (let i = 0; i < 80; i++) step(V(4, 2, 3.5));
  assert.equal(q.bend, null);
  for (const { position, normal } of parts) {
    assert.deepEqual(Array.from(position.array), [8, 3, 2, 1, 2, 3, 1, 2, 4]);
    assert.deepEqual(Array.from(normal.array), [1, 0, 0, 1, 0, 0, 1, 0, 0]);
  }
});
