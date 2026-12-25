import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, PerspectiveCamera } from '../vendor/three.module.min.js';
import { createPaws } from '../js/paws.js';
import { gripSurface } from '../js/wood.js';
import { trunkAt } from '../js/forests.js';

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
  const hands = ['Left', 'Right'].map((side) => view.gripRoot.getObjectByName(side + ' bark grip'));
  return { ...view, step, left, right, wings, hands };
}

const tree = { x: 3, y: 0, z: -5, r: 0.94, h: 24, leanX: 0.5, leanZ: 0.35, bendX: 0, bendZ: 0 };
const limb = (r) => ({
  points: [
    { x: 0, y: 0, z: 0, r },
    { x: 0, y: 0, z: -26, r },
  ],
});
function gripState(mode, owner, along = 12, angle = 0, direction = 1) {
  const grip = gripSurface({
    mode,
    tree: owner,
    branch: owner,
    h: along,
    along,
    theta: angle,
    orbit: angle,
    direction,
  });
  return { mode, grip };
}

function anchor(hand) {
  // The wrist is a world transform. Its child finger bones must also be
  // invariant while the shoulder follows a moving squirrel.
  return [hand.matrix, ...hand.material.uniforms.bones.value.slice(1)].flatMap((m) => m.elements);
}

test('looking around leaves both planted grips fixed to the wood, including upside down', (t) => {
  const { step, hands, gripRoot, scene } = setup(t);
  const camera = new PerspectiveCamera(75, 16 / 9, 0.028, 275);
  for (const state of [gripState('climb', tree), gripState('cling', limb(0.21), 12, Math.PI)]) {
    step(state);
    const planted = hands.map(anchor);
    for (let i = 0; i < 60; i++) {
      camera.rotation.set(Math.sin(i * 0.14) * 1.47, i * 0.12, i * 0.08);
      camera.position.copy(state.grip.point).addScaledVector(state.grip.normal, 0.38 + 0.01 * Math.sin(i));
      camera.updateMatrixWorld();
      step({ ...state, camera, pitch: camera.rotation.x, turn: 1 });
      assert.ok(gripRoot.visible);
      assert.ok(scene.children.every((m) => !m.visible));
      assert.ok(hands.every((h) => h.visible && h.userData.planted));
      assert.deepEqual(hands.map(anchor), planted);
    }
  }
});

test('each keratin tip bites the surface, even on a twig or near a branch end', (t) => {
  const { step, hands } = setup(t);
  const p = new Vector3();
  for (const state of [
    gripState('climb', tree, 6, 0.45),
    gripState('cling', limb(0.42), 25.87),
    gripState('cling', limb(0.16), 8, Math.PI / 2, -1),
    gripState('cling', limb(0.088), 4, Math.PI),
    gripState('cling', limb(0.037), 0.13, -1.7, -1),
  ]) {
    step(state);
    for (const hand of hands) {
      const { position, joints } = hand.geometry.attributes;
      const bones = hand.material.uniforms.bones.value;
      const depths = Array(4).fill(Infinity);
      for (let i = 0; i < position.count; i++) {
        if (joints.getW(i) !== 2) continue;
        const bone = joints.getY(i);
        p.fromBufferAttribute(position, i).applyMatrix4(bones[bone]).applyMatrix4(hand.matrix);
        let distance;
        if (state.mode === 'climb') {
          const tr = trunkAt(tree, p.y);
          distance = Math.hypot(p.x - tr.x, p.z - tr.z) - tr.r;
        } else {
          distance = Math.hypot(p.x, p.y) - state.grip.radius;
          assert.ok(p.z <= 0 && p.z >= -26);
        }
        const finger = (bone - 4) / 3;
        depths[finger] = Math.min(depths[finger], distance);
      }
      assert.ok(
        depths.every((d) => d < -0.001 && d > -0.012),
        'claw depths ' + depths.join(', ')
      );
    }
  }
});

test('climbing and circling alternate reaches with one planted paw at all times', (t) => {
  const { step, hands } = setup(t, true);
  for (const [mode, owner, speed, orbit, dt] of [
    ['climb', tree, 6.65, 0, 1 / 60],
    ['climb', tree, -7.75, 1, 1 / 30],
    ['cling', limb(0.23), 4.85, 3.48, 1 / 60],
    ['cling', limb(0.12), 0, -3.48, 1 / 30],
  ]) {
    const moves = [0, 0],
      previous = [null, null];
    let last;
    for (let i = 0; i <= Math.round(1 / dt); i++) {
      last = gripState(mode, owner, 12 + speed * dt * i, orbit * dt * i);
      step({ ...last, speed: Math.abs(speed), dt });
      assert.ok(hands.some((h) => h.userData.planted));
      for (const [index, hand] of hands.entries()) {
        assert.ok(anchor(hand).every(Number.isFinite));
        if (hand.userData.planted) {
          if (previous[index]) assert.deepEqual(anchor(hand), previous[index]);
          previous[index] = anchor(hand);
        } else {
          moves[index]++;
          previous[index] = null;
        }
      }
    }
    assert.ok(moves.every((x) => x >= 2));
    step(last, 30);
    assert.ok(hands.every((h) => h.userData.planted));
  }
});

test('one paw holds the tree during caching, then both return to bark and release cleanly', (t) => {
  const { step, left, right, hands, gripRoot } = setup(t);
  const state = gripState('climb', tree);
  step(state);
  const grip = anchor(hands[0]);
  step({ ...state, dig: 0.5, stashPose: { x: 0.08, lift: 1, push: 0.24 } });
  assert.deepEqual(anchor(hands[0]), grip);
  assert.deepEqual(
    [left, right, ...hands].map((m) => m.visible),
    [false, true, true, false]
  );
  step(state);
  assert.deepEqual(
    [left, right, ...hands].map((m) => m.visible),
    [false, false, true, true]
  );
  step({ mode: 'ground', time: 0 });
  assert.equal(gripRoot.visible, false);
  assert.ok(left.visible && right.visible);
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
    const { scene, gripRoot, step } = setup(t, lowDetail);
    const validated = new Set();
    const meshes = [...scene.children];
    gripRoot.traverse((m) => {
      if (m.isMesh) meshes.push(m);
    });
    for (const mesh of meshes) {
      const g = mesh.geometry;
      if (validated.has(g)) continue;
      validated.add(g);
      for (const attr of Object.values(g.attributes)) {
        assert.equal(attr.count, g.attributes.position.count);
        assert.ok(attr.array.every(Number.isFinite));
      }
      assert.ok(g.index.array.every((i) => i < g.attributes.position.count));
    }
    for (const mode of ['ground', 'branch', 'air', 'climb', 'cling', 'glide']) {
      step({ mode, speed: 7, vy: 3, grip: gripState(mode, mode === 'climb' ? tree : limb(0.25)).grip }, 45);
      const visible = scene.children.filter((m) => m.visible);
      gripRoot.traverseVisible((m) => {
        if (m.isMesh) visible.push(m);
      });
      const tris = visible.reduce(
        (n, m) => n + Math.min(m.geometry.index.count, m.geometry.drawRange.count) / 3,
        0
      );
      assert.ok(visible.length <= 5);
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
