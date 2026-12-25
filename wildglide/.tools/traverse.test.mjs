import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from '../vendor/three.module.min.js';
import { makeForest, forests } from '../js/forests.js';
import { Run } from '../js/game.js';
import { Movement } from '../js/motion.js';
import { Controls } from '../js/input.js';
import { wrap } from '../js/math.js';
import { ForestView } from '../js/view.js';
import { arcAt, branchFrame, gripSurface, woodIndex, lengthOf } from '../js/wood.js';
import { cameraPoint, gripAction } from '../js/traverse.js';

const dt = 1 / 120;
const { abs, PI } = Math;
const V = () => new Vector3();
const xyz = (p) => V().set(p.x, p.y, p.z);
const worlds = forests.map((f) => makeForest(f.id));
function setup(world, reduced = false) {
  const g = new Run(world, true),
    p = g.p;
  const cam = new PerspectiveCamera(73, 16 / 9, 0.028, 275);
  const view = {
    run: g,
    cam,
    clock: 0,
    headAngle: 0,
    fov: 73,
    settings: { reduced },
    sway: null,
    lastGrip: null,
  };
  const render = () => {
    view.clock += dt;
    ForestView.prototype.camera.call(view, dt);
  };
  render();
  function tick(input = {}) {
    g.update(dt, input);
    render();
    const contact = woodIndex(world).contact(cam.position, { low: 0, high: 0, radius: 0.079 });
    assert.ok(!contact, 'eye clipped a branch');
  }
  function hold(count, input = {}) {
    for (let i = 0; i < count; i++) tick(input);
  }
  function until(predicate, input = {}, max = 380) {
    for (let i = 0; i < max && !predicate(); i++) tick(input);
    assert.ok(
      predicate(),
      'did not reach target from ' +
        p.mode +
        ' at ' +
        p.x.toFixed(2) +
        ', ' +
        p.y.toFixed(2) +
        ', ' +
        p.z.toFixed(2)
    );
  }
  const up = () => V().set(0, 1, 0).applyQuaternion(cam.quaternion);
  const ahead = () => cam.getWorldDirection(V());
  const right = () => V().set(1, 0, 0).applyQuaternion(cam.quaternion);
  const orbit = (angle) => {
    const turn = Math.sign(angle);
    until(() => p.orbit * turn >= abs(angle) - 0.14, { right: turn });
    hold(60);
    assert.ok(abs(wrap(p.orbit - angle)) < 0.055);
  };
  return { g, p, tick, hold, until, cam, up, ahead, right, orbit };
}

for (const w of worlds) {
  test(w.map.name + ' supports a full roll, local look, inverted crawl and walk on top', () => {
    for (const dir of [-1, 1]) {
      const { g, p, cam, tick, hold, up, orbit, ahead, right, until } = setup(w, dir < 0);
      assert.equal(gripAction(p), 'Grip');
      tick({ grip: true });
      hold(42);
      assert.equal(p.mode, 'cling');
      assert.ok(g.start);
      assert.equal(gripAction(p), 'Walk');
      assert.ok(up().y > 0.9);
      const start = p.along,
        b = p.branch;
      orbit((dir * PI) / 2);
      assert.ok(abs(up().y) < 0.11);
      assert.ok(right().y * dir < -0.95);
      assert.ok(up().dot(p.frame.normal) > 0.9);
      hold(29, { forward: 1 });
      hold(50);
      assert.ok(p.along > start + 0.8);
      assert.ok(abs(wrap(p.orbit - (dir * PI) / 2)) < 0.055);
      orbit(dir * PI);
      assert.ok(up().y < -0.9);
      assert.ok(cam.position.y < p.frame.center.y - p.frame.radius - 0.27);
      assert.equal(gripAction(p), 'Top');
      const feet = xyz(p),
        contact = gripSurface(p).sample(0.32, 0.08);
      const original = ahead(),
        localRight = right(),
        localUp = up();
      g.move.look(0.23, 0.18);
      tick();
      assert.ok(ahead().dot(localRight) > 0.2);
      assert.ok(ahead().dot(localUp) > 0.15);
      g.move.look(-0.23, -0.18);
      tick();
      assert.ok(original.dot(ahead()) > 0.9999);
      for (let j = 0; j < 90; j++) {
        g.move.look(0.073, Math.cos(j * 0.17) * 0.082);
        tick();
        assert.ok(xyz(p).distanceTo(feet) < 1e-5);
        assert.ok(gripSurface(p).sample(0.32, 0.08).point.distanceTo(contact.point) < 1e-5);
      }
      g.move.look(-p.lookYaw, -0.23 - p.lookPitch);
      const halfway = p.along;
      hold(27, { forward: 1 });
      assert.ok(p.along > halfway + 0.55);
      assert.ok(up().y < -0.85);
      tick({ grip: true });
      until(() => p.mode === 'branch');
      hold(46);
      assert.equal(p.support, b);
      assert.ok(up().y > 0.89);
      tick({ grip: true });
      hold(18);
      tick({ grip: true });
      assert.equal(p.mode, 'branch');
      assert.equal(p.support, b);
    }
  });

  test(w.map.name + ' lets go below the branch into an upright glide', () => {
    const { g, p, cam, tick, hold, orbit, up } = setup(w);
    tick({ grip: true });
    orbit(PI);
    const y = cam.position.y;
    for (let i = 0; i < 77; i++) {
      const q = cam.quaternion.clone();
      tick({ jump: true, pressed: i === 0 });
      assert.ok(q.angleTo(cam.quaternion) < 0.15);
      assert.ok(cam.position.y < y + 0.03);
      assert.ok(p.mode === 'air' || p.mode === 'glide');
    }
    hold(9, { jump: true });
    assert.equal(p.mode, 'glide');
    assert.ok(up().y > 0.84);
    assert.ok(g.move.totalGlide > 3);
    assert.equal(g.jumps, 1);
  });
}

test('looking back on a limb never reverses an active stride or turns planted hands', () => {
  for (const angle of [0, PI]) {
    const { p, g, tick, hold, orbit, ahead } = setup(worlds[0]);
    tick({ grip: true });
    if (angle) orbit(angle);
    hold(20, { forward: 1 });
    const start = p.along;
    g.move.look(PI, 0);
    hold(24, { forward: 1 });
    assert.equal(p.direction, 1);
    assert.ok(p.along > start + 0.75);
    hold(40);
    assert.equal(p.direction, 1);
    const view = ahead();
    const turn = p.along;
    tick({ forward: 1 });
    assert.equal(p.direction, -1);
    assert.ok(view.dot(ahead()) > 0.999);
    hold(34, { forward: 1 });
    assert.ok(p.along < turn - 0.8);
  }
});

test('switching stance finds space at a fork and keeps the head below an overhang', () => {
  const w = worlds[0];
  for (const [tree, index, fraction] of [
    [0, 3, 0.44],
    [1, 10, 0.8],
    [13, 33, 0.44],
  ]) {
    const m = new Movement(w);
    const b = w.trees[tree].wood[index];
    assert.ok(m.bark.grip(b, lengthOf(b) * fraction, 0, 'mount', 1));
    const base = xyz(m.p);
    m.step(dt, { grip: true });
    for (let i = 0; i < 16; i++) m.step(dt, {});
    assert.equal(m.p.mode, 'branch');
    assert.equal(m.p.support, b);
    m.step(dt, { grip: true });
    assert.equal(m.p.mode, 'cling');
    assert.equal(m.p.branch, b);
    assert.ok(base.distanceTo(m.p) < 0.25);
  }
  const m = new Movement(w);
  const low = w.trees[3].wood[16];
  assert.ok(m.bark.grip(low, lengthOf(low) * 0.61, 0, 'mount', 1));
  const before = cameraPoint(m.p);
  m.step(dt, { grip: true });
  assert.equal(m.p.mode, 'cling');
  assert.equal(m.p.branch, low);
  assert.ok(before.distanceTo(cameraPoint(m.p)) < 0.01);
});

function atFork(world, tree, limb, offset = -1.6, turn = 0.12) {
  const scene = setup(world);
  const { g, p, hold } = scene;
  const h = limb.h + offset;
  const theta = limb.a + turn;
  const q = g.move.bark.trunkPose(tree, h, theta);
  Object.assign(p, q, {
    tree,
    h,
    theta,
    mode: 'climb',
    support: null,
    yaw: limb.a,
    pitch: 0.16,
    smoothY: q.y + 0.52,
    treeTime: 1,
  });
  g.start = true;
  hold(70);
  assert.ok(g.limb?.trunk && g.limb.limb === limb);
  return scene;
}

test('forking off the trunk moves one paw at a time and rolls continuously into an inverted grip', () => {
  for (const w of worlds) {
    const { p, g, tick, cam, up } = atFork(w, w.trees[0], w.opening);
    tick({ hide: true });
    assert.ok(p.mount?.cling);
    const pos = cam.position.clone();
    const rot = cam.quaternion.clone();
    const lifted = new Set();
    const planted = new Map();
    let turned = false;
    let sideways = false;
    for (let i = 0; i < 160 && p.mount; i++) {
      const surface = gripSurface(p);
      assert.ok(surface.transfer);
      const moving = [-1, 1].filter((side) => surface.lift(side) > 0);
      assert.ok(moving.length < 2, 'at least one hand must remain on bark');
      if (moving.length) lifted.add(moving[0]);
      for (const side of [-1, 1]) {
        if (surface.lift(side) > 0) continue;
        const hold = surface.hand(side);
        assert.ok([w.trees[0], w.opening].includes(hold.id));
        const anchor = hold.sample(0.407, side * 0.14).point;
        const prior = planted.get(side);
        if (prior?.id === hold.id)
          assert.ok(prior.anchor.distanceTo(anchor) < 1e-6, 'a planted claw slid over the bark');
        else planted.set(side, { id: hold.id, anchor });
      }
      if (p.mount.fraction >= 0.35 && !turned) {
        g.move.look(0.025, -0.02);
        turned = true;
      }
      tick();
      assert.ok(cam.position.distanceTo(pos) < 0.09, 'sudden eye displacement');
      assert.ok(cam.quaternion.angleTo(rot) < 0.09, 'sudden view rotation');
      if (abs(up().y) < 0.1) sideways = true;
      pos.copy(cam.position);
      rot.copy(cam.quaternion);
    }
    assert.equal(lifted.size, 2);
    assert.ok(sideways && up().y < -0.85);
    assert.equal(p.mode, 'cling');
    assert.ok(p.branch === w.opening);
    assert.ok(abs(p.lookYaw - 0.025) < 1e-4);
    assert.ok(abs(p.lookPitch + 0.26) < 1e-4);
  }
});

test('a trunk fork takes either flank or the crown according to the approach, even facing the trunk', () => {
  for (const w of worlds) {
    for (const side of [-1, 0, 1]) {
      const { p, g, tick, hold, until, up } = atFork(
        w,
        w.trees[0],
        w.opening,
        side ? -0.1 : 0.85,
        side * 0.94
      );
      g.move.look(PI + p.theta - p.yaw, 0);
      hold(8);
      assert.ok(g.limb?.limb === w.opening);
      tick({ hide: true });
      assert.ok(p.mount?.cling);
      until(() => !p.mount);
      assert.equal(p.mode, 'cling');
      assert.ok(p.branch === w.opening);
      hold(45);
      if (side) {
        assert.ok(side * up().x > 0.88);
        assert.ok(abs(up().y) < 0.28);
      } else {
        assert.ok(up().y > 0.88);
        assert.equal(gripAction(p), 'Walk');
      }
    }
  }
});

test('at a hollow with nuts, Hide has priority and the other button still forks onto the limb', () => {
  const w = worlds[0];
  const t = w.trees[1];
  const b = t.branches[0];
  for (const stash of [true, false]) {
    const { p, g, tick, hold } = atFork(w, t, b);
    g.pouch.push(w.nuts[0]);
    assert.ok(g.cache === t.cache);
    tick(stash ? { hide: true } : { grip: true });
    assert.equal(!!g.dig, stash);
    assert.equal(!!p.mount?.cling, !stash);
    hold(125);
    assert.equal(g.stored, stash ? 1 : 0);
    assert.equal(p.mode, stash ? 'climb' : 'cling');
    if (!stash) assert.ok(p.branch === b);
  }
});

test('a buried branch root never offers a shortcut through the trunk', () => {
  const w = worlds[0],
    tree = w.trees[3],
    limb = tree.wood[4];
  const { g, p, tick } = atFork(w, tree, limb);
  const h = limb.h - 0.8;
  const theta = limb.a + PI;
  Object.assign(p, g.move.bark.trunkPose(tree, h, theta), { h, theta });
  assert.ok(!woodIndex(w).contact(p));
  // The fat root is very close, but its exposed end is on the other side.
  assert.ok(g.move.nearbyLimb()?.limb !== limb);
  tick();
  assert.ok(g.limb?.limb !== limb, 'release a previous offer if the trunk comes between us');
});

test('letting the stick settle beside a hollow keeps the same fork action', () => {
  const w = worlds[0],
    tree = w.trees[1],
    limb = tree.branches[0];
  const { g, p, tick, hold } = atFork(w, tree, limb);
  g.pouch.push(w.nuts[0]);
  p.climbSpeed = 5.8;
  assert.equal(gripAction(p, g.limb, !!g.cache), 'Fork');
  hold(32);
  assert.ok(p.y + 0.42 - tree.cache.y > 1.86);
  assert.equal(gripAction(p, g.limb, !!g.cache), 'Fork');
  tick({ grip: true });
  assert.ok(p.mount?.cling && p.mount.limb === limb);
});

test('a side fork can be taken from above, either side and underneath, then climbed back', () => {
  const w = worlds[0],
    primary = w.opening;
  for (const angle of [0, PI / 2, -PI / 2, PI]) {
    const { g, p, cam, tick, hold, until, orbit } = setup(w);
    tick({ grip: true });
    if (angle) orbit(angle);
    until(() => g.limb?.fork, { forward: 1 });
    hold(25);
    assert.equal(g.limb.limb, primary.children[0]);
    tick({ hide: true });
    assert.ok(p.mount?.fork);
    let frames = 0;
    while (p.mount && frames++ < 130) {
      const before = cam.position.clone();
      tick();
      assert.ok(before.distanceTo(cam.position) < 0.11);
      assert.ok(gripSurface(p).sample(0.21, 0.08).point.length() > 0);
    }
    assert.equal(p.branch, primary.children[0]);
    const start = p.along;
    hold(34, { forward: 1 });
    assert.ok(p.along > start + 0.78);
    until(() => p.branch === primary, { forward: -1 });
    assert.equal(p.mode, 'cling');
    assert.equal(g.jumps, 0);
  }
});

test('the body slides around a solid side spur while crawling', () => {
  const w = worlds[0],
    b = w.opening;
  const { p, tick, orbit } = setup(w);
  tick({ grip: true });
  orbit(PI / 2);
  const target = arcAt(b, b.children[0].u);
  const index = woodIndex(w);
  let turn = 0;
  for (let i = 0; i < 480 && p.along < target + 0.37; i++) {
    tick({ forward: 1 });
    const hit = index.contact(p, { ignore: b, axis: p.frame.normal, low: 0.138, high: 0.35, radius: 0.146 });
    assert.ok(!hit, 'gripping body crossed a side spur');
    turn = Math.max(turn, abs(wrap(p.orbit - PI / 2)));
  }
  assert.ok(p.along > target + 0.32);
  assert.ok(turn > 0.25);
});

test('glancing and high-speed impacts catch both sides and the underside without crossing', () => {
  const w = worlds[0];
  for (const b of [w.opening, w.opening.children[0]]) {
    for (const angle of [PI / 2, -PI / 2, PI]) {
      const m = new Movement(w),
        p = m.p;
      const f = branchFrame(b, lengthOf(b) * 0.54, angle),
        n = f.normal;
      const start = f.point.clone().addScaledVector(n, 1.3);
      start.y -= 0.32;
      const end = start.clone().addScaledVector(n, -2.8);
      Object.assign(p, {
        mode: 'air',
        support: null,
        x: end.x,
        y: end.y,
        z: end.z,
        vx: -19 * n.x,
        vy: -19 * n.y,
        vz: -19 * n.z,
      });
      m.bark.intercept(start);
      assert.equal(p.mode, 'cling');
      assert.equal(p.branch, b);
      assert.ok(p.frame.normal.dot(n) > 0.78);
      assert.ok(cameraPoint(p).sub(f.center).dot(n) > f.radius + 0.14);
      assert.equal(m.catches, 1);
    }
  }
});

test('a blocked catch slides on the impact side and never tunnels across the spur', () => {
  const w = worlds[0],
    b = w.opening.children[0];
  const m = new Movement(w),
    p = m.p,
    f = branchFrame(b, 1.43, PI / 2),
    n = f.normal;
  const start = f.point.clone().addScaledVector(n, 1.1);
  start.y -= 0.32;
  const end = start.clone().addScaledVector(n, -2.6);
  Object.assign(p, {
    mode: 'air',
    support: null,
    stagger: 0.3,
    x: end.x,
    y: end.y,
    z: end.z,
    vx: -17 * n.x,
    vy: -17 * n.y,
    vz: -17 * n.z,
  });
  m.bark.intercept(start);
  assert.equal(p.mode, 'air');
  assert.ok(xyz(p).sub(f.center).dot(n) > f.radius + 0.07);
  assert.ok(!woodIndex(w).contact(p, { radius: 0.14 }));
});

test('walking at a sharp bend in a Maple Run leader keeps the entire head outside both segments', () => {
  const w = worlds[2],
    m = new Movement(w),
    p = m.p;
  // Recorded approach from the neighbouring branch. The next section
  // rises two metres over less than a metre of horizontal run.
  Object.assign(p, {
    mode: 'air',
    support: null,
    x: 12.313,
    y: 9.714,
    z: 19.694,
    vx: 3.85,
    vz: 5.52,
    vy: -1.155,
    yaw: 2.537,
  });
  m.step(0.01, {});
  assert.equal(p.branch, w.trees[99].leaders[2]);
  m.step(0.01, { grip: true });
  assert.equal(p.mode, 'branch');
  for (let i = 0; i < 34; i++) {
    m.step(0.01, { forward: 1 });
    assert.ok(!m.bark.wood.contact(cameraPoint(p), { low: 0, high: 0, radius: 0.085 }));
    if (p.mode === 'branch') {
      const body = m.bark.wood.contact(p, { low: 0.228, high: 0.516, radius: 0.142 });
      assert.ok(!body, 'walked inside the next segment of the same fork');
    }
  }
});

test('a right press moves right on screen from either side of the trunk, even after free look', () => {
  const p = { mode: 'climb', tree: worlds[0].trees[1], theta: 0.41, yaw: 0 };
  const controls = Object.assign(Object.create(Controls.prototype), {
    actions: { player: () => p },
    keys: new Set(),
    touchX: 0,
    touchY: 0,
  });
  for (const heading of [p.theta, p.theta + PI]) {
    p.yaw = heading;
    controls.keys.add('KeyD');
    const sign = controls.consume().right;
    assert.ok(sign * Math.cos(p.theta - p.yaw) > 0.99);
    p.yaw += PI;
    assert.equal(controls.consume().right, sign, 'free look reversed an active stride');
    controls.keys.clear();
    assert.equal(controls.consume().right, 0);
    controls.touchX = 0.72;
    assert.ok(controls.consume().right * Math.cos(p.theta - p.yaw) > 0.71);
    controls.touchX = 0;
    controls.consume();
  }
});

test('at tight trunk junctions a sustained climb goes around the fork in both directions', () => {
  for (const w of worlds)
    for (const id of [1, 23, 36, 42])
      for (const side of [0, -1, 1]) {
        const t = w.trees[id],
          m = new Movement(w),
          p = m.p;
        Object.assign(p, m.bark.trunkPose(t, 1, 0), {
          tree: t,
          h: 1,
          theta: 0,
          treeTime: 1,
          mode: 'climb',
          support: null,
        });
        for (const fwd of [1, -1]) {
          for (let i = 0; i < 780; i++) {
            m.step(dt, { forward: fwd, right: side * fwd });
            if (!p.tree) break;
            assert.ok(!m.bark.wood.contact(p));
            if (fwd > 0 && p.h === t.maxH) break;
          }
          if (fwd > 0) assert.equal(p.h, t.maxH, 'upper fork on tree ' + id);
          else assert.ok(!p.tree, 'descended tree ' + id);
        }
      }
});
