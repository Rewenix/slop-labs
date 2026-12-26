import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Object3D } from '../vendor/three.module.min.js';
import { poseCarried, poseStored } from '../js/acorns.js';
import { Squirrel } from '../js/squirrel.js';
import { Run } from '../js/game.js';
import { makeForest } from '../js/forests.js';
import { gripSurface, nearestArc, branchFrame } from '../js/wood.js';
import { Brush } from '../js/brush.js';
import { createLandmark } from '../js/landmarks.js';

const w = makeForest(0);
const model = new Squirrel(null, null, true);
const dt = 1 / 60;
function setup() {
  model.reset();
  const run = new Run(w, true);
  let t = 0;
  const frame = (n = 1) => {
    for (let i = 0; i < n; i++) {
      model.update(run, gripSurface(run.p, true), t, dt);
      t += dt;
    }
  };
  return { run, p: run.p, frame };
}
const span = () => model.legs[0].palm.distanceTo(model.legs[2].palm);
const plant = () => model.legs.map((l) => l.palm.clone());
const up = () => new Vector3(0, 1, 0).applyQuaternion(model.object.quaternion);
function soundPose() {
  for (const mat of model.object.material.uniforms.bones.value) {
    assert.ok(mat.elements.every(Number.isFinite));
    // The eye on one side is mirrored. During a blink the corneas
    // compress almost flat, while limb and tail frames remain rigid.
    assert.ok(Math.abs(mat.determinant()) > 0.00035, 'degenerate skinning frame');
  }
  for (const mat of [...model.spine, ...model.tail, ...model.legs.flatMap((l) => l.bones)])
    assert.ok(Math.abs(mat.determinant() - 1) < 1e-5);
  assert.ok(model.hip.distanceTo(model.head) > 0.34);
  assert.ok(model.head.distanceTo(model.mouth) < 0.36);
  for (let i = 1; i < model.brush.length; i++) {
    const length = model.brush[i].distanceTo(model.brush[i - 1]);
    assert.ok(length > 0.082 && length < 0.1, 'tail stretched or folded into itself');
  }
}

test('the same skeleton drives both detail levels, including the guard coat', () => {
  const high = new Squirrel(null, null, false);
  const sizes = [];
  for (const s of [model, high]) {
    const hide = s.object,
      fur = hide.children[0];
    const { bones } = hide.material.uniforms;
    assert.equal(bones, fur.material.uniforms.bones);
    assert.ok(bones.value.length <= 56, 'exceeds the portable vertex uniform budget');
    const { position, normal, joint } = hide.geometry.attributes;
    assert.equal(position, fur.geometry.attributes.position);
    assert.ok(position.data.array.every(Number.isFinite));
    for (let i = 0; i < position.count; i++) {
      const web = joint.getW(i) > 5.5;
      const ids = [joint.getX(i), joint.getY(i)];
      if (web) ids.push(joint.getZ(i), position.getX(i), position.getY(i), position.getZ(i));
      else assert.ok(joint.getZ(i) >= 0 && joint.getZ(i) <= 1);
      assert.ok(ids.every((id) => Number.isInteger(id) && id >= 0 && id < bones.value.length));
      if (!web) assert.ok(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) > 0.001);
    }
    sizes.push((hide.geometry.index.count + fur.geometry.index.count) / 3);
  }
  assert.ok(sizes[0] * 2 < sizes[1]);
  assert.ok(sizes[1] < 65000);
});

test('the four paws stay planted at every angle around a bough during free look', () => {
  const { run, p, frame } = setup();
  const along = nearestArc(w.opening, p);
  for (const orbit of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    assert.ok(run.move.bark.grip(w.opening, along, orbit, 'mount', 1));
    model.reset();
    p.impact = 0;
    frame();
    const before = plant();
    for (const point of before) {
      const f = branchFrame(w.opening, nearestArc(w.opening, point));
      const d = f.center.distanceTo(point) - f.radius;
      assert.ok(d > 0.005 && d < 0.058, 'paw lost bark contact');
    }
    run.move.look(1.47, -0.54);
    frame(24);
    soundPose();
    assert.ok(up().dot(p.frame.normal) > 0.999);
    for (const [i, point] of plant().entries()) assert.ok(before[i].distanceTo(point) < 0.001);
  }
});

test('standing still allows an orbit without reversing the body or moving gameplay', () => {
  const { run, p, frame } = setup();
  frame();
  const rot = model.object.quaternion.clone();
  const pos = model.object.position.clone();
  run.move.look(Math.PI, 0.13);
  const original = { ...p };
  frame(50);
  soundPose();
  assert.ok(rot.angleTo(model.object.quaternion) < 0.001);
  assert.ok(pos.distanceTo(model.object.position) < 0.001);
  assert.deepEqual(p, original);
  model.reset();
  assert.ok(!model.object.visible);
});

test('all four paws follow the sloping stones on both sides of Maple Run bridge', () => {
  const world = makeForest(2);
  const bridge = world.landmarks.find((l) => l.kind === 'bridge');
  const landmark = createLandmark('bridge');
  bridge.colliders = landmark.colliders;
  const run = new Run(world, true);
  const { p } = run;
  const top = (x) => bridge.y + 1.139 - 1.11 * Math.max(0, (Math.abs(x - bridge.x) - 1.51) / 3.49) ** 1.17;
  try {
    for (const sign of [-1, 1]) {
      for (const heading of [-1, 1]) {
        const x = bridge.x + sign * 3.1,
          y = top(x);
        Object.assign(p, {
          mode: 'ground',
          support: true,
          x,
          y,
          z: bridge.z,
          yaw: (heading * Math.PI) / 2,
          ground: world.height(x, bridge.z),
          smoothY: y + 0.52,
        });
        model.reset();
        model.update(run, null, 1, dt);
        soundPose();
        for (const palm of plant()) {
          const gap = palm.y - top(palm.x);
          assert.ok(gap >= 0.012 && gap < 0.05, 'feet must land on the paving, even near a slab seam');
        }
      }
    }
  } finally {
    landmark.dispose();
  }
});

test('the body keeps its length when meeting a trunk near ground level', () => {
  const { p, run, frame } = setup();
  const tree = w.opening.tree;
  const theta = 0.1,
    h = 0.075;
  const pos = run.move.bark.trunkPose(tree, h, theta);
  Object.assign(p, pos, {
    h,
    theta,
    tree,
    mode: 'climb',
    support: null,
    ground: w.height(pos.x, pos.z),
    yaw: Math.PI + theta,
    pitch: 0.23,
  });
  frame(10);
  soundPose();
  assert.ok(model.hip.distanceTo(model.head) > 0.56);
  for (const palm of plant()) assert.ok(palm.y >= w.height(palm.x, palm.z));
});

test('looking out for a jump raises the chest from the trunk without slipping a paw', () => {
  const { p, run, frame } = setup();
  const tree = w.caches[0].tree,
    h = 5.15,
    theta = Math.PI;
  const here = run.move.bark.trunkPose(tree, h, theta);
  Object.assign(p, here, {
    h,
    theta,
    tree,
    mode: 'climb',
    support: null,
    ground: w.height(here.x, here.z),
    yaw: 0,
    pitch: -0.15,
  });
  frame(10);
  const before = plant(),
    start = model.head.clone();
  for (let i = 1; i <= 120; i++) {
    p.yaw = theta * Math.min(i / 75, 1);
    frame();
    for (const [j, point] of plant().entries()) assert.ok(point.distanceTo(before[j]) < 0.001);
  }
  soundPose();
  const normal = gripSurface(p, true).normal;
  const facing = new Vector3(0, 0, -1)
    .transformDirection(model.cranium)
    .applyQuaternion(model.object.quaternion);
  assert.ok(model.head.clone().sub(start).dot(normal) > 0.1);
  assert.ok(facing.dot(normal) > 0.79);
});

test('the nearer forepaw tucks each acorn into its final seat without moving the other holds', () => {
  const shell = new Object3D(),
    seat = new Object3D();
  for (const side of [-1, 1]) {
    const { p, run, frame } = setup();
    const cache = w.caches[0],
      tree = cache.tree,
      theta = cache.a + side * 0.45,
      h = cache.h - 1;
    const pos = run.move.bark.trunkPose(tree, h, theta);
    Object.assign(p, pos, {
      h,
      theta,
      tree,
      mode: 'climb',
      support: null,
      ground: w.height(pos.x, pos.z),
      yaw: Math.PI + theta - side * 0.74,
      pitch: 0,
    });
    run.pouch.push(...w.nuts.slice(0, 3));
    run.cache = cache;
    frame(10);
    const planted = plant(),
      start = model.head.clone();
    assert.ok(poseCarried(shell, run, model, 0));
    assert.ok(shell.position.distanceTo(model.mouth) < 1e-6);
    const prev = [null, null, null];
    for (let i = 1; i < 60; i++) {
      run.dig = i / 60;
      frame();
      assert.equal(model.placing.side, side);
      if (i === 28) {
        assert.ok(model.head.distanceTo(cache) < start.distanceTo(cache) - 0.07);
        assert.ok(poseCarried(shell, run, model, 0));
        assert.ok(shell.position.distanceTo(model.placing.palm) < 0.065);
      }
      for (const [k, limb] of model.legs.entries())
        if (limb !== model.placing)
          assert.ok(limb.palm.distanceTo(planted[k]) < 0.002, 'a supporting paw slid');
      for (let j = 0; j < run.stashCount; j++) {
        if (!poseCarried(shell, run, model, j)) continue;
        if (prev[j]) assert.ok(shell.position.distanceTo(prev[j]) < 0.12, 'acorn popped across the gap');
        prev[j] = shell.position.clone();
        if (i === 59) {
          poseStored(seat, cache, j);
          assert.ok(seat.position.distanceTo(shell.position) < 1e-6);
          assert.ok(seat.quaternion.angleTo(shell.quaternion) < 1e-6);
          assert.ok(seat.scale.distanceTo(shell.scale) < 1e-6);
        }
      }
      assert.equal(cache.count, 0);
    }
    assert.ok(prev.every(Boolean));
    run.store();
    assert.equal(cache.count, 3);
    assert.equal(run.carried, 0);
  }
});

test('a partial deposit keeps the next nut in the mouth and can still be cancelled', () => {
  const { p, run, frame } = setup();
  const cache = w.caches[0],
    tree = cache.tree,
    theta = cache.a,
    h = cache.h - 0.65;
  const pos = run.move.bark.trunkPose(tree, h, theta);
  Object.assign(p, pos, {
    h,
    theta,
    tree,
    mode: 'climb',
    support: null,
    ground: w.height(pos.x, pos.z),
    yaw: Math.PI + theta,
    pitch: 0,
  });
  cache.count = 2;
  run.cache = cache;
  run.pouch.push(...w.nuts.slice(0, 3));
  assert.equal(run.stashCount, 1);
  const shell = new Object3D(),
    slot = new Object3D();
  run.dig = 0.99;
  frame(2);
  poseStored(slot, cache, 2);
  assert.ok(poseCarried(shell, run, model, 0));
  assert.ok(slot.position.distanceTo(shell.position) < 1e-6);
  assert.ok(poseCarried(shell, run, model, 1));
  assert.ok(model.mouth.distanceTo(shell.position) < 1e-6);
  run.dig = 0;
  frame();
  assert.equal(model.placing, null);
  assert.ok(poseCarried(shell, run, model, 0));
  assert.ok(model.mouth.distanceTo(shell.position) < 1e-6);
  assert.equal(cache.count, 2);
  assert.equal(run.carried, 3);
});

test('the patagium opens progressively, banks into the turn and folds after flight', () => {
  const { p, frame } = setup();
  frame();
  const atRest = span();
  Object.assign(p, { mode: 'air', y: 35, vy: 1, vz: -11.5, speed: 11.5, support: null });
  frame(12);
  const leap = span();
  assert.ok(leap > atRest + 0.1 && leap < 0.94);
  Object.assign(p, { mode: 'glide', vy: -3.2, glide: 1, bank: -0.185 });
  frame(3);
  const opening = span();
  assert.ok(opening > leap + 0.2 && opening < 1.6);
  frame(42);
  soundPose();
  assert.ok(span() > 1.75 && model.spread > 0.99);
  assert.ok(model.legs[0].palm.y > model.legs[2].palm.y + 0.38);
  assert.ok(model.brush.at(-1).z > 1.3);
  Object.assign(p, { mode: 'air', glide: 0, bank: 0 });
  frame(20);
  assert.ok(model.spread < 0.01 && span() < 0.94);
  model.reset();
  Object.assign(p, { mode: 'glide', glide: 1 });
  frame();
  assert.equal(model.spread, 1, 'switching to third person mid-glide should show an open membrane');
});

test('leaf contact follows the squirrel and the posed forearms, independent of the camera', () => {
  const { p, frame } = setup();
  const brush = new Brush();
  frame();
  brush.update(model.head, dt, p, model.hip);
  brush.clearPaws(model.object);
  assert.ok(brush.body.equals(model.hip));
  assert.ok(brush.eye.equals(model.head));
  assert.ok(brush.palms[0].equals(model.legs[0].palm));
  assert.ok(brush.elbows[1].equals(model.legs[2].elbow));
  model.reset();
  brush.clearPaws(model.object);
  assert.ok(brush.palms[0].distanceTo(model.focus) > 50);
});

test('all four feet transfer and the brush follows a continuous turn onto a perch', () => {
  for (const cling of [true, false]) {
    const { run, p, frame } = setup();
    const b = w.opening,
      tree = b.tree;
    const h = b.h - 1.54,
      theta = 0.12;
    const pos = run.move.bark.trunkPose(tree, h, theta);
    Object.assign(p, pos, {
      h,
      theta,
      tree,
      mode: 'climb',
      support: null,
      yaw: theta,
      pitch: 0.16,
      smoothY: pos.y + 0.52,
      treeTime: 1,
    });
    run.start = true;
    let last, tail;
    for (let i = 0; i < 130; i++) {
      run.update(dt / 2, i === 28 ? (cling ? { hide: true } : { grip: true }) : {});
      run.update(dt / 2, {});
      frame();
      if (i === 28) assert.equal(p.mount.cling, cling);
      if (p.mount) {
        assert.ok(
          !run.move.bark.wood.contact(model.focus, { low: 0, high: 0, radius: 0.1 }),
          'body cut through the fork'
        );
        for (const leg of model.legs) {
          assert.ok(leg.root.distanceTo(leg.wrist) < 0.51, 'a paw held on beyond its reach');
        }
      }
      const end = model.toWorld(model.brush.at(-1).clone());
      if (last) {
        assert.ok(last.angleTo(model.object.quaternion) < 0.2, 'the torso snapped between support frames');
        assert.ok(end.distanceTo(tail) < 0.4, 'the tail tip jumped while changing support');
      }
      last = model.object.quaternion.clone();
      tail = end;
      soundPose();
    }
    assert.equal(p.mode, cling ? 'cling' : 'branch');
    assert.equal(p.support, b);
  }
});
