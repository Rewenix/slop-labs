// Run from wildglide/ with node --test .tools/landmarks.test.mjs.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { makeForest } from '../js/forests.js';
import { createLandmark } from '../js/landmarks.js';
import { Movement } from '../js/motion.js';

const worlds = [0, 1, 2].map(makeForest);
const sites = new Map();
for (const world of worlds) {
  for (const site of world.landmarks) {
    const model = createLandmark(site.kind);
    site.colliders = model.colliders;
    sites.set(site.kind, { site, model, world });
  }
}
after(() => {
  for (const { model } of sites.values()) model.dispose();
});

test('landmark geometry, animations, bounds and static render budgets', () => {
  assert.equal(sites.size, 6);
  for (const world of worlds) {
    let calls = 0,
      tris = 0;
    for (const { kind } of world.landmarks) {
      const { model } = sites.get(kind);
      assert.ok(model.colliders.length);
      for (const c of model.colliders) {
        assert.ok(Object.values(c).every(Number.isFinite));
        assert.ok(c.w > 0 && c.d > 0 && c.top > c.bottom, kind);
      }
      for (const time of [0, 0.37, 10.1]) model.update?.(time);
      model.object.traverse((child) => {
        if (!child.isMesh) return;
        ++calls;
        tris += child.geometry.index.count / 3;
        for (const attr of Object.values(child.geometry.attributes)) {
          assert.ok(attr.array.every(Number.isFinite), child.name);
        }
      });
    }
    assert.ok(calls <= 40, world.map.name + ' draws ' + calls + ' meshes');
    assert.ok(tris <= 80000, world.map.name + ' draws ' + tris + ' triangles');
  }
});

// Move in local X/Z with exactly the same analog control inputs as a player.
// The controller handles acceleration, collisions, stepping and gravity.
function approach(kind, x, z, altitude) {
  const { world, site } = sites.get(kind);
  const c = Math.cos(site.angle),
    s = Math.sin(site.angle);
  const m = new Movement(world),
    p = m.p;
  p.x = site.x + x * c + z * s;
  p.z = site.z - x * s + z * c;
  p.y = altitude == null ? world.height(p.x, p.z) : site.y + altitude;
  p.smoothY = p.y + 0.52;
  p.mode = 'ground';
  p.yaw = -site.angle;
  p.support = null;
  const local = () => {
    const u = p.x - site.x,
      v = p.z - site.z;
    return [u * c - v * s, u * s + v * c, p.y - site.y];
  };
  return { m, p, local };
}

const routes = {
  tower: [
    [-4.8, 0.821],
    [2.171, 0.821, 2.8125],
    [2.171, 2.214, 2.8125],
    [-2.171, 2.214, 5.625],
    [-2.171, 0.821, 5.625],
    [2.171, 0.821, 8.4375],
    [2.171, 2.214, 8.4375],
    [-2.36, 2.214, 11.25],
    [-2.54, -2.61, 11.25],
    [2.56, -2.61, 11.25],
    [2.56, 1.55, 11.25],
  ],
  bridge: [
    [-5.65, 0],
    [0, 0, 1.14],
    [5.65, 0, 0],
    [-5.65, 0, 0],
  ],
  dock: [
    [-0.55, -2.3],
    [-0.55, 5.95, 0.34],
    [-0.55, -1.69, 0],
  ],
  cabin: [
    [0, 6.45],
    [0, 4, 0.518],
    [-1.93, 4, 0.518],
    [0, 4, 0.518],
    [0, 6.42, 0],
  ],
  mill: [
    [0, 5.4],
    [0, 3.713, 0.148],
    [0, 5, 0],
  ],
};

for (const [kind, [start, ...goals]] of Object.entries(routes)) {
  test(kind + ' can be traversed without jumping or falling', () => {
    for (const hz of [90, 120, 180]) {
      for (const sprint of [false, true]) {
        const { m, p, local } = approach(kind, ...start);
        for (const [x, z, height] of goals) {
          let tick = 0;
          while (true) {
            const [u, v, h] = local();
            const d = Math.hypot(x - u, z - v);
            if (d < 0.04 && Math.hypot(p.vx, p.vz) < 0.3) {
              assert.ok(Math.abs(h - height) < 0.22, 'unexpected height at ' + [u, v, h]);
              break;
            }
            assert.ok(++tick < hz * 4, 'blocked at ' + [u, v, h]);
            const k = 1 / Math.max(0.63, d);
            m.step(1 / hz, { right: (x - u) * k, forward: (v - z) * k, sprint });
            assert.equal(p.mode, 'ground');
          }
        }
      }
    }
  });
}

test('a running jump clears the split rails', () => {
  const { m, local } = approach('fence', 0, 4.4);
  let jumped = false;
  for (let i = 0; i < 130; ++i) {
    const pressed = !jumped && local()[1] < 3.49;
    m.step(1 / 120, { forward: 1, pressed });
    jumped ||= pressed;
  }
  assert.ok(local()[1] < -1);
});

test('a glide into a gable stops at the wall', () => {
  for (const [kind, altitude] of [
    ['cabin', 5.7],
    ['mill', 7.4],
  ]) {
    const { m, p, local } = approach(kind, 0, 7.6, altitude);
    p.mode = 'glide';
    p.flight = 1;
    p.pitch = 0;
    p.vx = 12.4 * Math.sin(p.yaw);
    p.vz = -12.4 * Math.cos(p.yaw);
    for (let i = 0; i < 120; ++i) {
      m.step(1 / 120, { jump: true });
      assert.ok(local()[1] > 3.19, kind + ' wall crossed');
    }
  }
});
