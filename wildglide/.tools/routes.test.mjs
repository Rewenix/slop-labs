// Run with node .tools/routes.test.mjs. Each attempt starts at the spawn
// branch in normal predator mode and controls the player only via look/update.
import test from 'node:test';
import assert from 'node:assert/strict';
import { forests, makeForest } from '../js/forests.js';
import { Run, CACHE_SIZE } from '../js/game.js';
import { createLandmark } from '../js/landmarks.js';
import { bearing, clamp, flat, wrap } from '../js/math.js';

// Supply the same static collision boxes that the renderer normally installs.
const boxes = new Map();
function withCollision(site) {
  if (!boxes.has(site.kind)) {
    const model = createLandmark(site.kind);
    boxes.set(site.kind, model.colliders);
    model.dispose();
  }
  return { ...site, colliders: boxes.get(site.kind) };
}

function start(id, hz, stick) {
  const forest = makeForest(id);
  const world = { ...forest, landmarks: forest.landmarks.map(withCollision) };
  const events = [];
  const run = new Run(world, false, (type) => events.push(type));
  const { p } = run;
  const dt = 1 / hz,
    steps = Math.ceil(100 * dt);

  // Match main.js substeps and one-shot button presses. The stick profile
  // models the circular range and automatic ground sprint from input.js.
  function frame(input, yaw = p.yaw, pitch = p.pitch) {
    const turn = 5.7 * dt;
    run.move.look(clamp(wrap(yaw - p.yaw), -turn, turn), clamp(pitch - p.pitch, -turn, turn));
    if (stick) {
      const { forward = 0, right = 0 } = input;
      const scale = 1 / Math.max(1, Math.hypot(forward, right));
      input = {
        ...input,
        forward: forward * scale,
        right: right * scale,
        sprint: forward * scale > 0.93 && p.mode === 'ground',
      };
    }
    run.update(dt / steps, input);
    const held = { ...input, pressed: false, hide: false, grip: false };
    for (let i = 1; i < steps; i++) run.update(dt / steps, held);
  }

  function until(label, done, control) {
    for (let i = 0; i < hz * 5 && !run.result && !done(); i++) control(i);
    assert.ok(
      done(),
      label +
        ' at ' +
        run.time.toFixed(2) +
        ' s, ' +
        p.mode +
        ' near ' +
        p.x.toFixed(2) +
        ', ' +
        p.z.toFixed(2) +
        ', stored ' +
        run.stored
    );
  }
  return { world, run, p, frame, until, events };
}

function play(id, hz, stick) {
  const { world, run, p, frame, until, events } = start(id, hz, stick);
  function approach(target) {
    const yaw = bearing(p, target);
    frame({ forward: Math.abs(wrap(yaw - p.yaw)) < 0.53 ? 1 : 0, sprint: true }, yaw, -0.158);
  }
  function stash(cache) {
    until(
      'reach hollow ' + cache.id,
      () => p.tree === cache.tree && run.cache === cache,
      () => {
        if (!p.tree) return approach(cache.tree);
        assert.equal(p.tree.id, cache.tree.id, 'climbed a different tree');
        frame({ forward: Math.sign(cache.y - p.y - 0.42) });
      }
    );
    const before = run.stored;
    until(
      'hide at hollow ' + cache.id,
      () => run.stored > before,
      (i) => frame({ hide: i === 0 })
    );
  }
  function descend() {
    until(
      'leave trunk',
      () => !p.tree,
      () => frame({ forward: -1 })
    );
  }
  function collect(nut) {
    until(
      'collect nut ' + nut.id,
      () => nut.taken,
      () => approach(nut)
    );
  }

  // Pick targets by their position, independent of procedural item IDs.
  const hollow = (x, z) => world.caches.find((c) => c.tree.x === x && c.tree.z === z);
  const roots = ({ tree }) =>
    world.nuts
      .filter((n) => flat(n, tree) < 4.4 && Math.abs(n.y - world.height(n.x, n.z)) < 0.05)
      .sort((a, b) => flat(a, tree) - flat(b, tree));
  const glide = { forward: 1, jump: true };

  function catchTree(tree) {
    until(
      'catch tree ' + tree.id,
      () => p.tree === tree && p.mode === 'climb',
      () => approach(tree)
    );
  }

  // Line up on the outward side of the trunk. Steering around the trunk
  // changes the camera heading too, so both angles need to settle.
  function launch({ tree }, target, height, pitch) {
    catchTree(tree);
    const angle = () => wrap(bearing(tree, target) - p.theta);
    const heading = () => bearing(p, target);
    until(
      'line up leap from tree ' + tree.id,
      () =>
        Math.abs(height - p.h) < 0.3 && Math.abs(angle()) < 0.2 && Math.abs(wrap(heading() - p.yaw)) < 0.08,
      () => {
        const forward = Math.abs(height - p.h) > 0.25 ? Math.sign(height - p.h) : 0;
        const right = Math.abs(angle()) > 0.19 ? Math.sign(angle()) : 0;
        frame({ forward, right }, heading(), pitch);
      }
    );
    frame({ ...glide, pressed: true }, heading(), pitch);
  }
  function branchPair(cache) {
    const { tree } = cache;
    const pair = world.nuts
      .filter((n) => flat(n, tree) < 6 && n.y - tree.y > 3)
      .sort((a, b) => flat(a, tree) - flat(b, tree));
    assert.equal(pair.length, 2);

    // Approach the fork from the side, rotate onto its upper surface and
    // crawl out to the pair before switching back to walking.
    catchTree(tree);
    const limb = tree.branches[0];
    const height = limb.h + 0.95;
    const theta = bearing(tree, pair[0]) - 1;
    until(
      'reach first fork',
      () => run.limb?.limb === limb && Math.abs(height - p.h) < 0.24 && !run.cooldown,
      () => {
        const angle = wrap(theta - p.theta);
        const right = Math.abs(angle) > 0.17 ? Math.sign(angle) : 0;
        const forward = Math.abs(height - p.h) > 0.2 ? Math.sign(height - p.h) : 0;
        frame({ forward, right }, bearing(p, pair[0]), -0.07);
      }
    );
    // Take the same Fork action used between branches (E on keyboard).
    // No intermediate walking step, jump or second grip press is needed.
    assert.equal(run.limb.trunk, true);
    assert.equal(run.limb.fork, true);
    frame({ hide: true });
    until(
      'grip first fork',
      () => p.mode === 'cling' && p.branch === limb,
      () => {
        assert.notEqual(p.mode, 'branch', 'stood up while changing surfaces');
        frame({});
      }
    );
    assert.ok(Math.abs(wrap(p.orbit)) > 0.2, 'gripped the side of the branch');
    until(
      'circle to top',
      () => Math.abs(wrap(p.orbit)) < 0.18,
      () => frame({ right: -Math.sign(wrap(p.orbit)) })
    );
    until(
      'collect branch pair',
      () => pair.every((nut) => nut.taken),
      () => frame({ forward: 1 })
    );
    frame({ grip: true });
    until(
      'resume walking on the branch',
      () => p.mode === 'branch' && p.support === limb,
      () => frame({})
    );
  }

  // Straight ahead, with no camera assistance from the test driver.
  const first = world.caches[0];
  until(
    'opening pair',
    () => run.carried === 2,
    () => frame({ forward: 1 })
  );
  until(
    'catch after opening glide',
    () => p.mode === 'climb',
    (i) => frame({ ...glide, pressed: i === 0 })
  );
  assert.equal(run.cache?.id, first.id, 'opening glide should reach the first hollow');
  assert.ok(run.move.catches >= 1 && run.move.maxGlide > 10);
  stash(first);

  if (id === 2) {
    // Maple Run: collect the acorns behind the trunk, then glide to
    // the next hollow without crossing the fox's hunting ground on foot.
    const east = hollow(10, 10),
      takeoff = hollow(16, -1);
    branchPair(first);
    launch(first, east.tree, 6, -0.24);
    until(
      'catch eastern tree',
      () => p.tree === east.tree,
      () => frame(glide)
    );
    assert.ok(run.move.catches >= 2);
    stash(east);
    descend();
    roots(east).forEach(collect);
    collect(roots(takeoff)[0]);
    stash(takeoff);

    // Circle up the trunk, leap west, then fold just before the bridge ramp.
    const bridge = world.landmarks.find((l) => l.kind === 'bridge');
    const ramp = { x: bridge.x + 3.6, z: bridge.z };
    launch(takeoff, ramp, 2.4, -0.29);
    until(
      'glide to bridge',
      () => p.x < bridge.x + bridge.w / 2 + 0.5,
      () => frame(glide)
    );
    const deck = world.nuts.filter((n) => flat(n, bridge) < 2).sort((a, b) => b.x - a.x);
    assert.equal(deck.length, 3);
    deck.forEach(collect);
    const exit = { x: bridge.x - bridge.w / 2 - 0.25, z: bridge.z };
    until(
      'clear west railing',
      () => flat(p, exit) < 0.65,
      () => approach(exit)
    );
    stash(hollow(-16, 11));
    assert.ok(events.includes('screech'), 'hawk threatened the crossing');
  } else {
    // Oak Hollow and Pine Lake share the same low route to the west.
    descend();
    roots(first).forEach(collect);
    const west = hollow(-8, 13);
    const [inner, outer] = roots(west);
    collect(outer);
    stash(west);
    descend();
    collect(inner);
    // In Pine Lake the second fox is close. Escape up the trunk and collect
    // the branch pair on the way back to the starting tree.
    if (id === 1) branchPair(west);
    stash(world.opening.tree.cache);
  }

  assert.equal(run.result, 'won');
  assert.equal(run.stored, world.map.goal);
  assert.equal(
    run.stored,
    world.caches.reduce((sum, c) => sum + c.count, 0)
  );
  assert.ok(world.caches.every((c) => c.count <= CACHE_SIZE));
  assert.equal(world.nuts.filter((n) => n.taken).length, run.stored + run.carried);
  assert.ok(events.includes('bark'), 'foxes gave chase');
  assert.equal(run.hearts, 3, 'escaped without damage');
  return run;
}

for (const map of forests) {
  test(map.name + ' can reach the opening pair upside down directly from the trunk', () => {
    const hz = 60;
    const { world, run, p, frame, until } = start(map.id, hz, false);
    const limb = world.opening;
    const settle = () => {
      for (let i = 0; i < hz * 0.3; i++) frame({});
    };
    const circle = (target) => {
      const delta = () => wrap(target - p.theta);
      until(
        'circle the trunk',
        () => Math.abs(delta()) < 0.17,
        () => frame({ right: Math.sign(delta()) })
      );
      settle();
    };

    // Crawl backward from spawn, around the shoulder of the limb and down.
    // Approaching from below used to leave this fork out of reach.
    frame({ grip: true });
    until(
      'crawl back to the trunk',
      () => p.tree === limb.tree && p.mode === 'climb',
      () => frame({ forward: -1 })
    );
    circle(1.35);
    until(
      'descend past branch',
      () => p.h < limb.h - 1.05,
      () => frame({ forward: -1 })
    );
    settle();
    circle(0.2);
    assert.ok(p.h < limb.h - 1);
    assert.ok(run.limb?.limb === limb, 'wrong fork selected under spawn');
    assert.equal(run.carried, 0);
    frame({ hide: true });
    until(
      'transfer onto the underside',
      () => p.mode === 'cling' && p.branch === limb,
      () => {
        assert.notEqual(p.mode, 'branch', 'climbed on top before gripping');
        frame({});
      }
    );
    assert.ok(p.frame.normal.y < -0.9, 'started upside down');
    until(
      'collect both acorns while hanging',
      () => run.carried === 2,
      () => {
        assert.ok(p.mode === 'cling' && p.frame.normal.y < -0.65);
        frame({ forward: 1 });
      }
    );
    assert.equal(run.jumps, 0);
    assert.equal(run.hearts, 3);
  });

  for (const [hz, stick] of [
    [60, false],
    [30, true],
  ]) {
    test(map.name + ' wild win at ' + hz + ' Hz with ' + (stick ? 'stick' : 'keyboard'), (t) => {
      const run = play(map.id, hz, stick);
      t.diagnostic(
        run.stored +
          ' hidden in ' +
          run.stashes +
          ' visits, ' +
          run.time.toFixed(2) +
          ' s, longest glide ' +
          run.move.maxGlide.toFixed(2) +
          ' m'
      );
    });
  }
  test(map.name + ' can continue into the full forest challenge', () => {
    const run = play(map.id, 60, false);
    const { world, stored, time, carried, hearts } = run;
    const filled = world.caches.map((c) => c.count);
    assert.equal(run.extend(), true);
    assert.equal(run.extended, true);
    assert.equal(run.goal, world.caches.length * CACHE_SIZE);
    assert.equal(run.result, null);
    assert.equal(run.stored, stored);
    assert.equal(run.carried, carried);
    assert.equal(run.hearts, hearts);
    assert.deepEqual(
      world.caches.map((c) => c.count),
      filled
    );
    run.update(0.01, {});
    assert.ok(run.time > time);
    assert.equal(run.extend(), false);
  });
}
