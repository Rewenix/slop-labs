import test from 'node:test';
import assert from 'node:assert/strict';
import { makeForest, trunkAt, forests } from '../js/forests.js';
import { Movement, gripping } from '../js/motion.js';
import { Run } from '../js/game.js';
import { flat, wrap } from '../js/math.js';

const dt = 1 / 120;
function walkFor(m, frames, input = {}) {
  for (let i = 0; i < frames; i++) m.step(dt, input);
}
function catchTrunk(map) {
  const m = new Movement(makeForest(map)),
    p = m.p;
  walkFor(m, 75, { forward: 1 });
  for (let i = 0; i < 240 && p.mode !== 'climb'; i++) {
    m.step(dt, { jump: true, pressed: i === 0, forward: 1 });
  }
  assert.equal(p.tree, m.w.trees[1]);
  assert.equal(m.catches, 1);
  return m;
}

for (const map of forests) {
  test(map.name + ' offers a forgiving grip and time to press Hide after landing', () => {
    const w = makeForest(map.id);
    for (const seconds of [0.44, 0.61, 0.8, 0.97]) {
      const g = new Run(w);
      const launch = Math.round(seconds / dt);
      for (let i = 0; i < 400 && g.p.mode !== 'climb'; i++) {
        g.update(dt, { forward: 1, jump: i >= launch, pressed: i === launch });
      }
      assert.equal(g.carried, 2);
      assert.equal(g.p.tree, w.trees[1]);
      for (let i = 0; i < 42; i++) g.update(dt, { forward: 1, jump: true });
      assert.equal(g.cache, w.caches[0]);
      for (let i = 0; i < 90; i++) g.update(dt, { forward: 1, hide: i === 0 });
      assert.equal(g.stored, 2);
      assert.equal(g.carried, 0);
    }
  });
  test(map.name + ' supports a full spiral up a tapered trunk and controlled descent', () => {
    const m = catchTrunk(map.id),
      p = m.p;
    walkFor(m, 80);
    const t = p.tree;
    const start = p.theta;
    for (let i = 0; i < 520; i++) {
      const yaw = p.yaw;
      m.step(dt, { forward: 1, right: 1 });
      const center = trunkAt(t, p.h);
      assert.ok(Math.abs(flat(p, center) - center.r - 0.46) < 1e-6);
      assert.ok(Math.abs(wrap(yaw - p.yaw)) < 0.035);
      assert.ok(p.h <= t.maxH);
    }
    assert.ok(p.theta - start > 2 * Math.PI);
    assert.equal(p.h, t.maxH);
    walkFor(m, 140, { forward: -1, right: -1 });
    assert.ok(p.h < t.maxH - 6 && p.h > 0);
    for (let i = 0; i < 330 && p.tree; i++) m.step(dt, { forward: -1 });
    assert.equal(p.tree, null);
    assert.equal(p.ignore, t);
    walkFor(m, 48);
    assert.equal(p.mode, 'ground');
  });
  test(map.name + ' lets a player step onto a fork and collect its acorns without jumping', () => {
    const world = makeForest(map.id);
    const g = new Run(world),
      p = g.p;
    const tick = (input) => g.update(dt, input);
    for (let i = 0; i < 320 && !p.tree; i++) tick({ forward: 1, pressed: i === 75, jump: i >= 75 });
    for (let i = 0; i < 90; i++) tick({ hide: i === 0 });
    assert.equal(g.stored, 2);
    const branch = p.tree.branches[0],
      h = branch.h + 0.7;
    for (let i = 0; i < 420 && g.limb?.limb !== branch; i++) {
      const angle = wrap(branch.a - p.theta);
      tick({
        forward: Math.abs(h - p.h) < 0.4 ? 0 : Math.sign(h - p.h),
        right: Math.abs(angle) > 0.21 ? Math.sign(angle) : 0,
      });
    }
    assert.equal(g.limb?.limb, branch);
    for (let i = 0; i < 115; i++) {
      const prev = { x: p.x, z: p.z };
      tick({ grip: i === 0 });
      assert.ok(flat(prev, p) < 0.15);
    }
    assert.equal(p.mode, 'branch');
    assert.equal(p.support, branch);
    for (let i = 0; i < 90 && g.carried < 2; i++) tick({ forward: 1 });
    assert.equal(g.carried, 2);
    assert.equal(p.mode, 'branch');
    assert.equal(g.jumps, 1);
  });
}

test('a late stick release leaves the offered branch within reach', () => {
  const g = new Run(makeForest(0)),
    { p } = g;
  // Simulate the largest frame interval allowed by main.js.
  function frame(input = {}) {
    for (let i = 0; i < 9; i++) g.update(0.01, i === 0 ? input : { ...input, pressed: false, hide: false });
  }
  for (let i = 0; i < 12 && g.carried < 2; i++) frame({ forward: 1 });
  for (let i = 0; i < 32 && !p.tree; i++) frame({ forward: 1, pressed: !i, jump: true });
  frame({ forward: 1 });
  frame({ forward: 1 });
  frame();
  frame({ hide: true });
  for (let i = 0; i < 15; i++) frame();
  assert.equal(g.stored, 2);
  for (let i = 0; i < 20 && !g.limb; i++) frame({ forward: 1 });
  assert.ok(g.limb);
  const { limb } = g.limb;
  for (let i = 0; i < 5; i++) frame({ forward: 1 });
  for (let i = 0; i < 7; i++) frame();
  assert.equal(g.limb?.limb, limb);
  frame({ hide: true });
  for (let i = 0; i < 11; i++) frame();
  assert.equal(p.mode, 'cling');
  assert.equal(p.branch, limb);
  assert.equal(p.support, limb);
});

test('coyote time rescues a missed jump, but cannot provide a second leap', () => {
  const m = new Movement(makeForest(0));
  walkFor(m, 120, { forward: 1 });
  assert.equal(m.p.mode, 'air');
  assert.ok(m.p.coyote > 0);
  m.step(dt, { pressed: true });
  assert.ok(m.p.vy > 6);
  walkFor(m, 17);
  const speed = m.p.vy;
  m.step(dt, { pressed: true });
  assert.ok(m.p.vy < speed);
});

test('diving trades altitude for speed, and flaring uses up speed', () => {
  function fly(forward) {
    const m = new Movement(makeForest(0));
    walkFor(m, 70, { forward: 1 });
    m.look(0, -m.p.pitch);
    m.step(dt, { forward: 1, pressed: true, jump: true });
    walkFor(m, 64, { forward: 1, jump: true });
    walkFor(m, 71, { forward, jump: true });
    assert.equal(m.p.mode, 'glide');
    assert.ok(m.p.vy < 0);
    return m.p;
  }
  const dive = fly(1),
    glide = fly(0),
    flare = fly(-1);
  assert.ok(dive.speed > glide.speed + 1 && glide.speed > flare.speed + 1);
  assert.ok(dive.y < glide.y && glide.y < flare.y);
  assert.ok(dive.z < glide.z && glide.z < flare.z);
});

test('launch with the camera facing the trunk turns smoothly and obeys manual aim', () => {
  const m = catchTrunk(0),
    p = m.p;
  walkFor(m, 86);
  m.look(wrap(p.theta + Math.PI - 0.03 - p.yaw), 0.4);
  let prev = p.yaw;
  for (let i = 0; i < 34; i++) {
    m.step(dt, { pressed: i === 0, jump: true });
    assert.ok(Math.abs(wrap(p.yaw - prev)) < 0.075);
    prev = p.yaw;
  }
  assert.equal(p.mode, 'glide');
  assert.equal(p.tree, null);
  m.look(0.3, 0.03);
  const aimed = p.yaw;
  walkFor(m, 13, { jump: true });
  assert.ok(Math.abs(p.yaw - aimed) < 0.0001);
  m.step(dt, {});
  assert.equal(p.mode, 'air');
});

test('repeated spreading and folding cannot sustain or gain altitude', () => {
  const m = catchTrunk(0),
    p = m.p;
  walkFor(m, 195, { forward: 1 });
  m.look(wrap(p.theta - p.yaw), 1.4);
  // The actual flight length depends on which side of a solid fork was
  // passed. Include a catch on the side of another branch as a landing.
  for (let i = 0; i < 900; i++) {
    const last = p.y;
    m.step(dt, { pressed: i === 0, jump: i % 42 < 36 });
    if (gripping(p)) break;
    if (i > 74) assert.ok(p.y < last);
  }
  assert.ok(m.totalGlide > 4);
  assert.ok(gripping(p));
});
