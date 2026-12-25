// Run from wildglide/ with node .tools/hunt.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeForest } from '../js/forests.js';
import { createLandmark } from '../js/landmarks.js';
import { Run } from '../js/game.js';
import { bearing, flat, wrap } from '../js/math.js';

const obstacles = new Map();

// Use the real opening branch, terrain and colliders. Every encounter starts at
// spawn and advances through player inputs, including the predator grace period.
function play(id, { hz = 120, practice = false } = {}) {
  const world = makeForest(id);
  for (const site of world.landmarks) {
    if (!obstacles.has(site.kind)) {
      const model = createLandmark(site.kind);
      obstacles.set(site.kind, model.colliders);
      model.dispose();
    }
    site.colliders = obstacles.get(site.kind);
  }
  const events = [];
  const g = new Run(world, practice, (type, data) => {
    if (type !== 'step') events.push({ type, time: g.time, ...data });
  });
  const tick = (input = {}) => g.update(1 / hz, input);
  const hold = (seconds, input) => {
    for (let i = 0; i < Math.round(seconds * hz); i++) tick(input);
  };
  const until = (condition, seconds, input) => {
    const limit = Math.ceil(seconds * hz);
    for (let i = 0; i < limit && !condition() && !g.result; i++) tick(input);
    assert.ok(
      condition(),
      world.map.name + ' at ' + g.time.toFixed(2) + ' s, ' + g.p.mode + ', waiting for ' + condition
    );
  };
  return {
    g,
    hunt: g.hunt,
    p: g.p,
    world,
    tick,
    hold,
    until,
    events: (type) => events.filter((e) => e.type === type),
  };
}

const forward = { forward: 1 },
  back = { forward: -1 },
  glide = { jump: true };

function exposedBranch(sim) {
  sim.hold(0.69, forward);
  assert.equal(sim.g.carried, 2);
  assert.equal(sim.p.mode, 'branch');
  sim.until(() => sim.hunt.hawk.mode === 'mark', 21);
  assert.equal(sim.hunt.threat, sim.hunt.hawk);
  assert.equal(sim.events('screech').length, 1);
  assert.equal(sim.g.hearts, 3);
}

function catchNextTree(sim) {
  sim.tick({ pressed: true, jump: true });
  sim.until(() => sim.p.mode === 'climb', 2.4, glide);
  assert.equal(sim.events('open').length, 1);
  assert.equal(sim.events('climb')[0].caught, true);
  assert.equal(sim.p.tree, sim.world.caches[0].tree);
}

test('the opening fox chase can be escaped by reaching a trunk on each map', () => {
  for (const id of [0, 1, 2]) {
    const { g, hunt, p, world, hold, until, events } = play(id);
    hold(6);
    assert.equal(g.time, 0);
    assert.equal(hunt.threat, null);
    hold(1.55, forward);
    until(() => p.mode === 'ground', 1.5);
    assert.equal(g.carried, 2);
    assert.equal(events('bark').length, 0);
    until(() => hunt.threat?.kind === 'fox', 5);
    const fox = hunt.threat;
    assert.equal(fox.mode, 'chase');
    assert.ok(fox.warning && events('bark').length > 0);
    const gap = flat(fox, p);
    hold(0.25);
    assert.ok(flat(fox, p) < gap);
    const tree = world.caches[0].tree;
    g.move.look(wrap(bearing(p, tree) - p.yaw), 0);
    until(() => p.mode === 'climb', 1.8, forward);
    hold(0.86, forward);
    assert.equal(p.tree, tree);
    assert.ok(p.h > 3);
    assert.equal(hunt.threat, null);
    assert.ok(hunt.foxes.every((f) => !f.warning && f.mode === 'wander'));
    assert.equal(g.hearts, 3);
    assert.equal(g.carried, 2);
  }
});

test('pounces cost one heart each, with recovery time, loss and a clean restart', () => {
  const { g, hunt, p, world, hold, until, events } = play(0);
  hold(1.55, forward);
  until(() => hunt.foxes[0].mode === 'pounce', 9);
  assert.equal(hunt.threat, hunt.foxes[0]);
  assert.equal(g.hearts, 3);
  assert.ok(g.time - events('bark')[0].time > 1);
  until(() => g.hearts < 3, 1);
  assert.equal(g.hearts, 2);
  assert.equal(g.carried, 1);
  assert.ok(g.invincible > 0 && p.vy > 0 && p.mode === 'air');
  const recovery = g.invincible;
  hold(recovery - 0.1);
  assert.equal(g.hearts, 2);
  until(() => g.result === 'lost', 30);
  const hits = events('hit');
  assert.equal(hits.length, 3);
  assert.equal(hits[0].enemy.kind, 'fox');
  assert.deepEqual(
    hits.map((hit) => hit.lost),
    [true, true, false]
  );
  assert.ok(hits.slice(1).every((hit, i) => hit.time - hits[i].time >= recovery));
  const ended = g.time;
  hold(1, forward);
  assert.equal(g.time, ended);
  assert.equal(events('finish').length, 1);
  assert.equal(events('finish')[0].win, false);
  const fresh = new Run(world);
  assert.equal(fresh.hearts, 3);
  assert.equal(fresh.carried, 0);
  assert.equal(fresh.hunt.threat, null);
  assert.ok(world.nuts.every((n) => !n.taken));
});

test('the hawk telegraphs a dive and catches a stationary squirrel', () => {
  const sim = play(0);
  exposedBranch(sim);
  const { hunt, g, p, until, events } = sim;
  const marked = g.time;
  until(() => hunt.hawk.mode === 'dive', 2.5);
  assert.ok(g.time - marked > 1);
  assert.equal(hunt.threat, hunt.hawk);
  assert.equal(g.hearts, 3);
  until(() => g.hearts < 3, 1.2);
  assert.equal(events('hit')[0].enemy.kind, 'hawk');
  assert.equal(p.mode, 'air');
  assert.equal(g.carried, 1);
  assert.equal(hunt.hawk.mode, 'leave');
  assert.equal(hunt.threat, null);
});

test('retreating to the trunk cancels the hawk warning before the dive', () => {
  const sim = play(1);
  exposedBranch(sim);
  sim.hold(0.35);
  sim.until(() => sim.hunt.hawk.mode === 'leave', 1.3, back);
  assert.equal(sim.p.mode, 'branch');
  assert.equal(sim.hunt.threat, null);
  sim.hold(3);
  assert.equal(sim.hunt.hawk.mode, 'circle');
  assert.equal(sim.g.hearts, 3);
  assert.equal(sim.g.carried, 2);
});

test('a late leap dodges a committed dive and reaches a usable hollow on all maps', () => {
  for (const id of [0, 1, 2]) {
    const sim = play(id, { hz: 100 });
    exposedBranch(sim);
    sim.until(() => sim.hunt.hawk.mode === 'dive', 2.5);
    sim.hold(0.12);
    catchNextTree(sim);
    assert.equal(sim.hunt.threat, null);
    assert.equal(sim.g.hearts, 3);
    sim.tick({ hide: true });
    sim.until(() => sim.g.stored === 2, 1);
    assert.equal(sim.world.caches[0].count, 2);
    assert.equal(sim.g.carried, 0);
  }
});

test('banking mid-flight breaks an interception that hits a straight glide', () => {
  for (const turn of [false, true]) {
    const sim = play(1);
    exposedBranch(sim);
    const { g, hunt, p, tick, hold, until, events } = sim;
    hold(0.85);
    g.move.look((2 * Math.PI) / 3, 0);
    tick({ pressed: true, jump: true });
    until(() => hunt.hawk.mode === 'dive', 1.5, glide);
    hold(0.4, glide);
    assert.equal(p.mode, 'glide');
    assert.equal(hunt.threat, hunt.hawk);
    until(() => hunt.hawk.mode === 'leave', 0.8, { jump: true, right: turn ? 1 : 0 });
    assert.equal(hunt.threat, null);
    if (turn) {
      assert.equal(p.mode, 'glide');
      assert.equal(hunt.safe(p), false, 'still in the open, clear of tree cover');
      assert.equal(g.hearts, 3);
      assert.equal(g.carried, 2);
    } else {
      assert.equal(events('hit')[0].enemy.kind, 'hawk');
      assert.equal(g.hearts, 2);
    }
  }
});

test('a hit restores the carried nut to its source and leaves cached nuts alone', () => {
  const sim = play(0);
  const { g, p, world, hold, tick, until, events } = sim;
  hold(0.69, forward);
  catchNextTree(sim);
  tick({ hide: true });
  until(() => g.stored === 2, 1);
  const stashed = events('pickup').map((e) => e.nut);
  until(() => p.mode === 'ground', 2, back);
  assert.equal(g.carried, 1);
  const held = events('pickup').at(-1).nut;
  assert.ok(held.taken && !stashed.includes(held));
  until(() => g.hearts < 3, 10);
  assert.equal(g.carried, 0);
  assert.equal(held.taken, false);
  assert.ok(stashed.every((n) => n.taken));
  assert.equal(g.stored, 2);
  assert.equal(world.caches[0].count, 2);
  const fresh = new Run(world);
  assert.equal(fresh.stored, 0);
  assert.ok(world.nuts.every((n) => !n.taken));
  assert.ok(world.caches.every((c) => c.count === 0));
});

test('the inland depression behind spawn is dry and foxes can pursue there', () => {
  for (const id of [1, 2]) {
    const { p, world, hunt, g, hold, tick, until } = play(id);
    hold(0.69, forward);
    g.move.look((5 * Math.PI) / 6, 0);
    tick({ pressed: true, jump: true });
    hold(1.2, glide);
    until(() => p.mode === 'ground', 3);
    assert.ok(world.shore(p.x, p.z) > 10);
    assert.equal(p.water, false);
    until(() => hunt.threat, 35);
    assert.equal(hunt.threat.kind, 'fox');
  }
});

test('practice permits exposed perching and ground foraging without attacks', () => {
  const { p, g, hunt, hold, until, events } = play(2, { practice: true });
  hold(0.69, forward);
  hold(19);
  assert.equal(p.mode, 'branch');
  hold(1.1, forward);
  until(() => p.mode === 'ground', 2);
  hold(21);
  assert.ok(g.time > 30);
  assert.equal(g.hearts, 3);
  assert.equal(hunt.threat, null);
  assert.equal(hunt.hawk.mode, 'circle');
  assert.ok(hunt.foxes.every((f) => f.mode === 'wander'));
  for (const type of ['hit', 'bark', 'screech']) assert.equal(events(type).length, 0);
});
