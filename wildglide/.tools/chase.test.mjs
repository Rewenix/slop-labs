import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from '../vendor/three.module.min.js';
import { ChaseCamera } from '../js/chase.js';
import { forests, makeForest, trunkAt } from '../js/forests.js';
import { Run } from '../js/game.js';
import { Controls, orbitDirection } from '../js/input.js';
import { Squirrel } from '../js/squirrel.js';
import { gripSurface, woodIndex } from '../js/wood.js';

const v = () => new Vector3();
const { abs, sin, cos, PI } = Math;
const up = (camera) => v().set(0, 1, 0).applyQuaternion(camera.quaternion);
const lens = (aspect) => new PerspectiveCamera(73, aspect, 0.028, 275);

function setup(world, hz = 60, aspect = 16 / 9, reduced = false, prepare) {
  const run = new Run(world, true);
  prepare?.(run);
  const { p } = run,
    wood = run.move.bark.wood;
  const rig = new ChaseCamera(world, wood),
    camera = lens(aspect);
  const actor = new Squirrel(null, null, true);
  const dt = 1 / hz;
  let time = 0;
  function render() {
    const grip = gripSurface(p, true);
    const focus = actor.update(run, grip, time, dt, reduced);
    const before = focus.clone();
    const pose = [p.x, p.y, p.z, p.yaw, p.pitch, p.roll, p.mode];
    const previous = camera.quaternion.clone();
    rig.update(camera, p, focus, grip, dt, reduced);
    assert.deepEqual([p.x, p.y, p.z, p.yaw, p.pitch, p.roll, p.mode], pose);
    assert.ok(before.equals(focus));
    assert.ok(abs(camera.quaternion.lengthSq() - 1) < 1e-8);
    assert.ok(camera.fov >= 54 && camera.fov < 65);
    const eye = camera.position;
    assert.ok(eye.distanceTo(focus) > 2, 'lost the tail in a close camera');
    assert.ok(eye.y > Math.max(world.height(eye.x, eye.z), world.map.water) + 0.09);
    assert.ok(!wood.contact(eye, { low: 0, high: 0, radius: 0.075 }), 'lens crossed a limb');
    for (const tree of world.trees) {
      if (abs(eye.x - tree.x) > 5 || abs(eye.z - tree.z) > 5 || eye.y > tree.y + tree.h) continue;
      const trunk = trunkAt(tree, eye.y - tree.y);
      assert.ok(
        Math.hypot(eye.x - trunk.x, eye.z - trunk.z) > trunk.r * 1.04 + 0.067,
        'lens crossed a trunk'
      );
    }
    for (const point of [actor.head, actor.hip, ...actor.legs.map((l) => l.palm)]) {
      const n = point.clone().project(camera);
      assert.ok(abs(n.x) < 0.88 && abs(n.y) < 0.91 && abs(n.z) < 1, 'avatar left the frame in ' + p.mode);
    }
    if (time) assert.ok(previous.angleTo(camera.quaternion) < dt * 14, 'abrupt rotation in ' + p.mode);
    time += dt;
  }
  function frame(input = {}) {
    const count = Math.ceil(100 * dt);
    run.update(dt / count, input);
    const held = { ...input, pressed: false, grip: false, hide: false };
    for (let i = 1; i < count; i++) run.update(dt / count, held);
    render();
  }
  function hold(seconds, input) {
    for (let i = 0; i < Math.round(seconds * hz); i++) frame(input);
  }
  render();
  return { run, p, rig, camera, actor, frame, hold };
}

for (const map of forests) {
  test(map.name + ' frames the opening run, glide, catch and stash', () => {
    const world = makeForest(map.id);
    const { run, p, camera, actor, frame, hold } = setup(
      world,
      map.id === 1 ? 30 : 60,
      [16 / 9, 844 / 390, 4 / 3][map.id],
      map.id === 2
    );
    // The trunk is less than a metre behind the avatar. Keep the nose
    // and hips separated on screen, with the path to the acorns visible.
    const head = actor.head.clone().project(camera),
      hip = actor.hip.clone().project(camera);
    assert.ok(hip.x - head.x > 0.11);
    const tree = world.opening.tree;
    for (const segment of actor.brush) {
      const tail = actor.toWorld(segment.clone());
      const point = tail.clone().project(camera);
      assert.ok(abs(point.x) < 0.88 && abs(point.y) < 0.86);
      for (let j = 0; j <= 16; j++) {
        const sample = v().lerpVectors(tail, camera.position, j / 16);
        const bark = trunkAt(tree, sample.y - tree.y);
        assert.ok(
          Math.hypot(sample.x - bark.x, sample.z - bark.z) > bark.r * 1.04 + 0.115,
          'starting trunk hid the brush'
        );
      }
    }
    for (const n of world.nuts.slice(0, 2)) {
      const point = v().copy(n.fruit).project(camera);
      assert.ok(abs(point.x) < 0.92 && abs(point.y) < 0.86);
    }
    for (let i = 0; i < 60 && run.carried < 2; i++) frame({ forward: 1 });
    assert.equal(run.carried, 2);
    let flight = 0;
    for (let i = 0; i < 150 && !p.tree; i++) {
      frame({ forward: 1, jump: true, pressed: i === 0 });
      if (p.mode === 'glide') flight++;
    }
    assert.ok(flight > 7);
    assert.equal(p.tree, world.caches[0].tree);
    frame({ hide: true });
    hold(0.9);
    assert.equal(run.stored, 2);
    const tip = actor.toWorld(actor.brush.at(-1).clone()).project(camera);
    assert.ok(tip.y > -0.95 && tip.y < -0.3, 'hanging brush clipped by frame');
  });
}

test('looking around the starting trunk can reach either shoulder and settle without oscillation', () => {
  const { run, camera, hold } = setup(makeForest(0));
  for (const turn of [-1.12, 2.24]) {
    run.move.look(turn, 0);
    hold(1.35);
    const view = camera.getWorldDirection(v());
    assert.ok(view.x * Math.sign(turn) > 0.65);
  }
  run.move.look(-1.12, 1.6);
  hold(1.45);
  const q = camera.quaternion.clone();
  hold(0.4);
  assert.ok(q.angleTo(camera.quaternion) < 0.015);
});

test('the rig follows both flanks, hangs upside down and smoothly rights itself at launch', () => {
  const w = makeForest(0);
  for (const side of [-1, 1]) {
    const { p, frame, hold, camera } = setup(w, side === 1 ? 60 : 30, 16 / 9, side < 0);
    frame({ grip: true });
    hold(0.22);
    for (const target of [PI / 2, PI]) {
      for (let i = 0; i < 70 && p.orbit * side < target - 0.14; i++) frame({ right: side });
      hold(0.43);
      assert.equal(p.mode, 'cling');
      assert.ok(up(camera).dot(p.frame.normal) > 0.63);
      if (target === PI / 2) assert.ok(abs(up(camera).y) < 0.28);
    }
    assert.ok(up(camera).y < -0.63);
    assert.ok(camera.position.y < p.y - 0.4);
    frame({ jump: true, pressed: true });
    hold(0.9, { jump: true });
    assert.equal(p.mode, 'glide');
    assert.ok(up(camera).y > 0.7);
  }
});

test('a trunk-to-underside transfer keeps the roll continuous through the fork', () => {
  const world = makeForest(0),
    b = world.opening;
  const { run, p, frame, hold, camera } = setup(world, 60, 16 / 9, false, ({ p, move }) => {
    const tree = b.tree,
      h = b.h - 1.54,
      theta = 0.12;
    const pos = move.bark.trunkPose(tree, h, theta);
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
  });
  run.start = true;
  hold(0.25);
  assert.equal(run.limb?.limb, b);
  frame({ hide: true });
  assert.ok(p.mount?.cling);
  hold(1.45);
  assert.equal(p.mode, 'cling');
  assert.equal(p.branch, b);
  assert.ok(up(camera).y < -0.55);
  hold(1.15, { forward: 1 });
  assert.equal(run.carried, 2);
});

test('looking out from a trunk keeps the next landing in view over either shoulder', () => {
  const world = makeForest(0),
    tree = world.caches[0].tree;
  const run = new Run(world, true),
    { p } = run;
  const theta = PI,
    h = 5.15,
    here = run.move.bark.trunkPose(tree, h, theta);
  Object.assign(p, here, {
    mode: 'climb',
    tree,
    h,
    theta,
    pitch: -0.155,
    support: null,
    treeTime: 1,
    smoothY: here.y + 0.52,
  });
  const actor = new Squirrel(null, null, true),
    rig = new ChaseCamera(world, run.move.bark.wood);
  const tangent = v().set(cos(theta), 0, sin(theta));
  for (const aspect of [16 / 9, 4 / 3, 844 / 390]) {
    const camera = lens(aspect);
    for (const side of [-1, 1]) {
      rig.reset();
      actor.reset();
      for (let i = 0; i < 136; i++) {
        p.yaw = side * PI * Math.min(i / 90, 1);
        const grip = gripSurface(p, true);
        const focus = actor.update(run, grip, i / 60, 1 / 60);
        rig.update(camera, p, focus, grip, 1 / 60);
        if (abs(rig.arm.z) > 0.12) {
          const right = focus.clone().addScaledVector(tangent, 0.01 * orbitDirection(p, rig.arm));
          assert.ok(
            right.project(camera).x > focus.clone().project(camera).x,
            'right would move left on screen'
          );
        }
      }
      const target = actor.focus
        .clone()
        .add(v().set(0, -1.5, 15))
        .project(camera);
      assert.ok(
        abs(target.x) < 0.85 && abs(target.y) < 0.91 && abs(target.z) < 1,
        'landing tree out of frame'
      );
      assert.ok(abs(actor.focus.clone().project(camera).x) < 0.82, 'squirrel cut off');
    }
  }
});

test('orbiting past a trunk keeps an active stride and remaps the next key or touch', () => {
  const player = { mode: 'climb', tree: {}, theta: PI, yaw: PI };
  const arm = v().set(0, 0, 1);
  const input = Object.assign(Object.create(Controls.prototype), {
    actions: { player: () => player, cameraArm: () => arm },
    keys: new Set(['KeyD']),
    touchX: 0,
    touchY: 0,
  });
  assert.equal(orbitDirection(player), 1);
  assert.equal(input.consume().right, -1);
  arm.z = -1;
  assert.equal(input.consume().right, -1);
  input.keys.clear();
  assert.equal(input.consume().right, 0);
  input.touchX = 0.65;
  assert.equal(input.consume().right, 0.65);
  arm.z = 1;
  assert.equal(input.consume().right, 0.65);
  input.touchX = -0.65;
  assert.equal(input.consume().right, 0.65);
});

test('walking past a trunk on the Oak Hollow trail does not shake the chase camera', () => {
  const world = makeForest(0);
  const x = 23.1,
    z = -7.8,
    y = world.height(x, z);
  for (const hz of [30, 60]) {
    const { frame, rig, p } = setup(world, hz, 16 / 9, false, ({ p }) => {
      Object.assign(p, {
        mode: 'ground',
        support: null,
        x,
        y,
        z,
        ground: y,
        smoothY: y + 0.52,
        yaw: -2.93,
        pitch: 0.13,
      });
    });
    const start = rig.arm.clone();
    let up = rig.arm.y,
      previous = 0,
      variation = 0;
    for (let i = 0; i < hz * 0.85; i++) {
      frame({ right: 0.237, forward: 0.061 });
      const velocity = (rig.arm.y - up) * hz;
      if (i > hz * 0.2) variation += Math.abs(velocity - previous);
      previous = velocity;
      up = rig.arm.y;
    }
    assert.equal(p.mode, 'ground');
    assert.ok(start.angleTo(rig.arm) > 0.18, 'did not actually skirt the tree');
    assert.ok(variation < 3, 'alternating high and low corrections at ' + hz + ' Hz');
  }
});

test('rotated solid walls, rocks and banks leave a clear line of sight to the animal', () => {
  const angle = 0.49,
    c = cos(angle),
    s = sin(angle);
  const box = { x: 0, z: 1.55, bottom: -2, top: 2.6, w: 1.75, d: 0.29 };
  const site = { x: 0, y: 0, z: 0, angle, colliders: [box] };
  const rock = { x: -0.98, y: -0.09, z: 1.67, r: 1.08, k: 0.76 };
  const world = {
    trees: [],
    landmarks: [site],
    rocks: [rock],
    map: { water: -0.3 },
    height: (x, z) => Math.max(0, 0.7 * z - 0.42),
  };
  const camera = lens(16 / 9),
    rig = new ChaseCamera(world, woodIndex(world));
  const p = { mode: 'ground', yaw: -angle, pitch: 0.68, roll: 0, glide: 0, bank: 0, speed: 0 };
  const focus = v().set(0, 0.32, 0);
  for (let i = 0; i < 150; i++) {
    p.yaw += 0.037;
    rig.update(camera, p, focus, null, 1 / 60);
    assert.ok(camera.position.distanceTo(focus) > 2);
    for (let j = 1; j <= 32; j++) {
      const { x, y, z } = v().lerpVectors(focus, camera.position, j / 32);
      assert.ok(abs(x * c - z * s) > box.w / 2 || abs(x * s + z * c - box.z) > box.d / 2 || y > box.top);
      assert.ok(y > world.height(x, z));
      assert.ok((x - rock.x) ** 2 + (z - rock.z) ** 2 + ((y - rock.y) / rock.k) ** 2 > rock.r ** 2);
    }
  }
  // Toggling back after a teleport discards every previous spring.
  rig.reset();
  const next = focus.clone().set(21, 8, 2);
  Object.assign(p, { mode: 'glide', glide: 1, vy: -3.2, bank: 0.2, speed: 14, pitch: -0.2 });
  rig.update(camera, p, next, null, 0, true);
  const fresh = lens(16 / 9);
  new ChaseCamera(world, woodIndex(world)).update(fresh, p, next, null, 0, true);
  assert.ok(camera.position.distanceTo(fresh.position) < 1e-8);
  assert.ok(camera.quaternion.angleTo(fresh.quaternion) < 1e-6);
  assert.equal(camera.fov, fresh.fov);
});
