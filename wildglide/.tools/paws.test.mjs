import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../vendor/three.module.min.js';
import { createPaws } from '../js/paws.js';

function setup(t, lowDetail = false) {
  const view = createPaws({ lowDetail });
  t.after(view.dispose);
  const object = (name) => view.scene.getObjectByName(name);
  const left = object('Left forepaw'),
    right = object('Right forepaw');
  const wings = [object('Left patagium'), object('Right patagium')];
  let time = 0;
  function step(options, count = 1) {
    for (let i = 0; i < count; i++) {
      view.update({
        mode: 'branch',
        speed: 0,
        vy: 0,
        aspect: 16 / 9,
        dt: 1 / 60,
        time: (time += 1 / 60),
        pitch: 0,
        turn: 0,
        strafe: 0,
        impact: 0,
        reach: 0,
        dig: 0,
        reducedMotion: false,
        light: 0.82,
        ...options,
      });
    }
  }
  function wrist(hand) {
    const origin = new Vector3().setFromMatrixPosition(hand.material.uniforms.bones.value[0]);
    origin.x *= hand.scale.x;
    return origin.project(view.camera);
  }
  return { ...view, step, left, right, wings, wrist };
}

test('forepaws alternate while climbing, track the trunk, and withdraw on an outward look', (t) => {
  const { left, right, step, wrist } = setup(t);
  const climb = { mode: 'climb', speed: 6.65, vy: 6.65, barkRadius: 0.8 };
  function stroke(reducedMotion) {
    step({ ...climb, reducedMotion }, 30);
    let hi = -1,
      lo = 1;
    for (let i = 0; i < 60; i++) {
      step({ ...climb, reducedMotion });
      const delta = wrist(right).y - wrist(left).y;
      hi = Math.max(hi, delta);
      lo = Math.min(lo, delta);
    }
    return [lo, hi];
  }
  const [lo, hi] = stroke(false);
  assert.ok(lo < -0.25 && hi > 0.25);
  const [loQuiet, hiQuiet] = stroke(true);
  assert.ok(hiQuiet - loQuiet < (hi - lo) * 0.5);
  for (const sign of [-1, 1]) {
    step({ ...climb, barkAngle: 1.38 * sign }, 20);
    const hand = sign > 0 ? left : right;
    assert.ok(hand.visible);
    assert.ok(sign * wrist(hand).x > 0.4 && sign * wrist(hand).x < 0.95);
    step({ ...climb, barkAngle: Math.PI * sign }, 20);
    assert.equal(left.visible || right.visible, false);
  }
});

test('both gliding wings unfold and fold, including on a run restart', (t) => {
  const { step, wings } = setup(t);
  step({ mode: 'ground' });
  assert.ok(wings.every((w) => !w.visible));
  step({ mode: 'glide', speed: 14, vy: -3.5 }, 30);
  assert.ok(wings.every((w) => w.visible && w.material.uniforms.spread.value > 0.95));
  step({ mode: 'air' }, 30);
  assert.ok(wings.every((w) => !w.visible));
  step({ mode: 'glide', speed: 13 }, 30);
  step({ mode: 'branch', time: 0 });
  assert.ok(wings.every((w) => !w.visible));
});

test('all generated buffers are valid and both detail levels stay in budget', (t) => {
  for (const lowDetail of [false, true]) {
    const { scene, step } = setup(t, lowDetail);
    const validated = new Set();
    for (const mesh of scene.children) {
      const g = mesh.geometry;
      if (validated.has(g)) continue;
      validated.add(g);
      for (const attr of Object.values(g.attributes)) {
        assert.equal(attr.count, g.attributes.position.count);
        assert.ok(attr.array.every(Number.isFinite));
      }
      assert.ok(g.index.array.every((i) => i < g.attributes.position.count));
    }
    for (const mode of ['ground', 'branch', 'air', 'climb', 'glide']) {
      step({ mode, speed: 7, vy: 3 }, 45);
      const visible = scene.children.filter((m) => m.visible);
      const tris = visible.reduce(
        (n, m) => n + Math.min(m.geometry.index.count, m.geometry.drawRange.count) / 3,
        0
      );
      assert.ok(visible.length <= 4);
      assert.ok(tris > 0 && tris <= (lowDetail ? 22000 : 45000));
    }
  }
});

test('banked glides leave the center clear from 4:3 to 22:9', (t) => {
  const { step, left, right, camera } = setup(t);
  const start = new Vector3(),
    end = new Vector3();
  for (const aspect of [4 / 3, 16 / 9, 22 / 9]) {
    for (const turn of [-1, 1]) {
      step({ mode: 'glide', speed: 17, vy: -8, pitch: -1.38, turn, strafe: turn, aspect }, 50);
      for (const hand of [left, right]) {
        const { position, joints, strand } = hand.geometry.attributes;
        const bones = hand.material.uniforms.bones.value;
        for (let i = 0; i < position.count; i++) {
          if (strand.getW(i) !== 0) continue;
          start.fromBufferAttribute(position, i);
          end.copy(start).applyMatrix4(bones[joints.getY(i)]);
          start.applyMatrix4(bones[joints.getX(i)]).lerp(end, joints.getZ(i)).project(camera);
          if (start.y < -1) continue;
          assert.ok(start.y < -0.04);
          assert.ok(start.x > 0.1 || start.y < -0.8);
        }
      }
    }
  }
});
