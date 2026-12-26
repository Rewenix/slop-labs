import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Quaternion, Vector3 } from '../vendor/three.module.min.js';
import { makeForest } from '../js/forests.js';
import { Run } from '../js/game.js';
import { createLandmark } from '../js/landmarks.js';
import { Squirrel } from '../js/squirrel.js';
import { ChaseCamera } from '../js/chase.js';

const model = new Squirrel(null, null, true);
const forest = makeForest(0);
const range = (values) => Math.max(...values) - Math.min(...values);

// Keep the real controls, acceleration, joints and chase camera. A known
// stretch of ground lets us measure movement relative to a planted paw.
function track(speed, hz = 60, grade = 0, reduced = false) {
  const world = {
    ...forest,
    trees: [],
    rocks: [],
    landmarks: [],
    nuts: [],
    height: (x, z) => 5 - grade * z,
  };
  const run = new Run(world, true);
  const { p } = run;
  const rig = new ChaseCamera(world, run.move.bark.wood);
  const camera = new PerspectiveCamera(65, 16 / 9, 0.028, 275);
  const normal = new Vector3(0, 1, grade).normalize();
  const walk = { forward: Math.min(1, speed / 7.45), sprint: speed > 7.45 };
  Object.assign(p, {
    x: 0,
    y: 5,
    z: 0,
    smoothY: 5.52,
    ground: 5,
    mode: 'ground',
    support: null,
    speed,
    vz: -speed,
  });
  model.reset();
  function frame(input = walk) {
    for (let i = 0; i < 120 / hz; i++)
      run.update(1 / 120, i && input.pressed ? { ...input, pressed: false } : input);
    const focus = model.update(run, null, run.time, 1 / hz, reduced);
    rig.update(camera, p, focus, null, 1 / hz, reduced);
    return model.legs.map(({ palm }) => (palm.y - world.height(palm.x, palm.z)) * normal.y);
  }
  return { run, p, frame, camera };
}

test('a walk, a bound and a sprint have the same rhythm at 30, 60 and 120 Hz', () => {
  for (const [speed, slow, fast] of [
    [1.82, 1.9, 2.4],
    [7.45, 3, 3.4],
    [9.8, 3.5, 3.9],
  ]) {
    for (const hz of [30, 60, 120]) {
      const { frame, camera, p } = track(speed, hz);
      const contacts = [],
        head = [],
        length = [];
      let down = false,
        eye;
      for (let i = 0; i < hz * 2; i++) {
        const heights = frame();
        const landed = heights.map((h) => h < 0.0321);
        if (speed < 2) assert.ok(landed.some(Boolean), 'walking should always have a support');
        if (landed[0] && !down && i) contacts.push(i / hz);
        down = landed[0];
        head.push(model.head.y);
        length.push(model.head.distanceTo(model.hip));
        if (i > hz / 3) {
          eye ??= camera.position.clone().sub(p);
          assert.ok(camera.position.clone().sub(p).distanceTo(eye) < 0.0001, 'stride reached the lens');
        }
      }
      const cadence = (contacts.length - 1) / (contacts.at(-1) - contacts[0]);
      assert.ok(cadence > slow && cadence < fast, `${cadence} strides per second at ${speed} m/s, ${hz} Hz`);
      assert.ok(range(head) < 0.045, 'head bouncing');
      assert.ok(range(length) < 0.065, 'spine snapping in and out');
      assert.equal(p.speed, speed);
    }
  }
});

test('each paw takes weight without slipping uphill or downhill, including in a sprint', () => {
  for (const grade of [-0.45, 0, 0.45]) {
    const { frame } = track(9.8, 120, grade);
    const held = [0, 0, 0, 0],
      last = [];
    for (let i = 0; i < 180; i++) {
      const heights = frame();
      for (const [j, h] of heights.entries()) {
        const { palm } = model.legs[j];
        assert.ok(h > 0.027, 'pad buried below the surface');
        if (Math.abs(h - 0.032) > 1e-6) last[j] = null;
        else if (!last[j]) last[j] = palm.clone();
        else {
          assert.ok(last[j].distanceTo(palm) < 0.001, 'planted paw slid');
          held[j]++;
        }
      }
    }
    assert.ok(
      held.every((n) => n > 12),
      'one leg never carried weight'
    );
  }
});

test('a run over Maple Run bridge follows the paving and keeps the camera steady during pickups', () => {
  const world = makeForest(2);
  const bridge = world.landmarks.find((l) => l.kind === 'bridge');
  const asset = createLandmark('bridge');
  bridge.colliders = asset.colliders;
  try {
    const run = new Run(world, true);
    const { p } = run;
    const x = bridge.x + 6.6,
      z = bridge.z,
      y = world.height(x, z);
    Object.assign(p, {
      x,
      y,
      z,
      ground: y,
      smoothY: y + 0.52,
      yaw: -Math.PI / 2,
      mode: 'ground',
      support: null,
      tree: null,
      vx: -7.45,
      speed: 7.45,
    });
    model.reset();
    const focus = [];
    for (let i = 0; i < 105; i++) {
      for (let j = 0; j < 2; j++) run.update(1 / 120, { forward: 1 });
      model.update(run, null, run.time, 1 / 60);
      assert.equal(p.mode, 'ground');
      const d = Math.abs(p.x - bridge.x);
      if (d >= 4.96) continue;
      const deck = bridge.y + 1.139 - 1.11 * Math.max(0, (d - 1.51) / 3.49) ** 1.17;
      assert.ok(Math.abs(model.object.position.y - deck) < 0.006, 'body stepped between slabs');
      if (d < 0.89) focus.push(model.focus.y);
    }
    assert.equal(run.carried, 3);
    assert.ok(focus.length > 10 && range(focus) < 0.008, 'acorn pickup jolted the camera');
  } finally {
    asset.dispose();
  }
});

test('the paws clear the Pine Lake dock steps while the body rises and settles smoothly', () => {
  const world = makeForest(1);
  const dock = world.landmarks.find((l) => l.kind === 'dock');
  const asset = createLandmark('dock');
  dock.colliders = asset.colliders;
  try {
    for (const direction of [1, -1]) {
      for (const [speed, hz] of [
        [1.82, 120],
        [7.45, 60],
        [9.8, 60],
      ]) {
        const run = new Run(world, true);
        const { p } = run;
        const up = direction > 0;
        const x = dock.x,
          z = dock.z + (up ? -3.3 : 1.55);
        const ground = world.height(x, z);
        const y = up ? ground : dock.y + 0.34;
        Object.assign(p, {
          x,
          y,
          z,
          ground,
          smoothY: y + 0.52,
          mode: 'ground',
          yaw: up ? Math.PI : 0,
          support: up ? null : true,
          tree: null,
          speed,
          vz: direction * speed,
        });
        const input = { forward: Math.min(1, speed / 7.45), sprint: speed > 7.45 };
        model.reset();
        let last,
          deck = false;
        for (let i = 0; i < (5.4 * hz) / speed; i++) {
          for (let sub = 0; sub < 120 / hz; sub++) run.update(1 / 120, input);
          const focus = model.update(run, null, run.time, 1 / hz);
          if (last !== undefined)
            assert.ok(Math.abs(last - focus.y) < (speed < 2 ? 0.04 : 0.115), 'camera jumped at the riser');
          last = focus.y;
          for (const { palm } of model.legs) {
            const d = palm.z - dock.z;
            if (d < -1.384) continue;
            const top = dock.y + (d < -1 ? 0.171 : 0.34);
            assert.ok(palm.y > top + 0.012, 'paw passed through a plank');
            if (d > -0.9 && palm.y < top + 0.045) deck = true;
          }
        }
        assert.ok(deck && (up ? p.z > dock.z : p.z < dock.z - 1.6));
      }
    }
  } finally {
    asset.dispose();
  }
});

test('a slow turn pivots around planted paws without rolling the fur over', () => {
  const { frame } = track(1.82);
  const bones = model.legs.flatMap((l) => l.bones);
  const last = [],
    contact = [];
  let samples = 0;
  for (let i = 0; i < 150; i++) {
    const heights = frame({ forward: 1.82 / 7.45, turn: 0.5 });
    for (const [j, bone] of bones.entries()) {
      const q = new Quaternion().setFromRotationMatrix(bone);
      if (last[j]) assert.ok(q.angleTo(last[j]) < 0.65, 'leg flipped near vertical');
      last[j] = q;
    }
    for (const [j, h] of heights.entries()) {
      const paw = model.legs[j].palm;
      if (Math.abs(h - 0.032) > 1e-6) contact[j] = null;
      else if (!contact[j]) contact[j] = paw.clone();
      else {
        assert.ok(paw.distanceTo(contact[j]) < 0.014, 'foot skating through the turn');
        samples++;
      }
    }
  }
  assert.ok(samples > 180);
});

test('braking and reversing mid-stride release the paws before they can drag', () => {
  for (const speed of [1.82, 7.45, 9.8]) {
    for (const start of [57, 60, 62, 73]) {
      for (const reverse of [false, true]) {
        const { frame, p } = track(speed);
        for (let i = 0; i < start; i++) frame();
        const input = reverse ? { forward: -Math.min(1, speed / 7.45), sprint: speed > 7.45 } : {};
        const pads = model.legs.map((l) => l.palm.clone());
        const landed = new Set();
        for (let i = 0; i < 42; i++) {
          const heights = frame(input);
          for (const [j, h] of heights.entries()) {
            const paw = model.legs[j].palm;
            if (h < 0.0321) {
              if (pads[j].y - p.y < 0.0321)
                assert.ok(pads[j].distanceTo(paw) < 0.065, 'planted paw dragged through a change of pace');
              if (i > 19) landed.add(j);
            }
            pads[j].copy(paw);
          }
        }
        assert.equal(landed.size, 4, 'feet never settled after changing direction');
        if (reverse) assert.ok(model.head.z > model.hip.z && p.vz > 0);
        else assert.ok(p.speed < 0.001);
      }
    }
  }
});

test('stopping, a paused redraw and a camera cut leave no stale step or foothold', () => {
  const { frame, run, p } = track(7.45);
  for (let i = 0; i < 90; i++) frame();
  for (let i = 0; i < 60; i++) frame({});
  const planted = model.legs.map((l) => l.palm.clone());
  for (let i = 0; i < 10; i++) model.update(run, null, run.time, 0);
  for (let i = 0; i < 30; i++) frame({});
  for (const [i, l] of model.legs.entries()) assert.ok(l.palm.distanceTo(planted[i]) < 0.0001);
  model.reset();
  p.x += 8;
  model.update(run, null, run.time, 0);
  for (const { palm, side } of model.legs) {
    assert.ok(Math.abs(palm.y - p.y - 0.032) < 0.001);
    assert.ok((palm.x - p.x) * side > 0.14);
  }
});

test('a running jump unfolds from any part of the bound and catches on the front paws', () => {
  for (const hz of [30, 60]) {
    for (const start of [4, 7, 10, 14, 18, 23]) {
      const { frame, p } = track(7.45, hz);
      for (let i = 0; i < start; i++) frame();
      const bones = model.legs.flatMap((l) => l.bones);
      const last = bones.map((b) => new Quaternion().setFromRotationMatrix(b));
      for (let i = 0; i < hz; i++) {
        const heights = frame({ forward: 1, pressed: i === 0 });
        if (!i) assert.equal(p.mode, 'air');
        for (const [j, bone] of bones.entries()) {
          const q = new Quaternion().setFromRotationMatrix(bone);
          assert.ok(last[j].angleTo(q) < 1.65, 'leg spun at takeoff or landing');
          last[j] = q;
        }
        if (p.mode === 'ground') {
          assert.ok(Math.min(heights[0], heights[2]) < 0.05, 'no forepaw reached the ground');
          break;
        }
      }
      assert.equal(p.mode, 'ground');
    }
  }
});

test('reduced motion softens the bound without moving the paw contacts', () => {
  const sample = (reduced) => {
    const { frame } = track(7.45, 60, 0, reduced);
    const hips = [],
      contacts = [];
    for (let i = 0; i < 90; i++) {
      contacts.push(frame().map((h) => h < 0.0321));
      hips.push(model.hip.y);
    }
    return { travel: range(hips), contacts };
  };
  const regular = sample(false),
    reduced = sample(true);
  assert.ok(reduced.travel > 0 && reduced.travel < regular.travel * 0.55);
  assert.deepEqual(reduced.contacts, regular.contacts);
});
