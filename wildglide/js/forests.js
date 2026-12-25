import { TAU, random, lerp, clamp, smooth, flat } from './math.js';
import { placeAcorns } from './acorns.js';

export const forests = [
  {
    id: 0,
    seed: 136,
    name: 'Oak Hollow',
    goal: 6,
    radius: 51,
    level: 'Gentle',
    theme: 'Morning',
    species: [0, 0, 0, 0, 1, 1, 2, 2, 3],
    mood: 'Misty oak groves in the morning sun.',
    sun: [-0.53, 0.74, -0.82],
    sunlight: 0xffe1ae,
    fog: 0xa2b99f,
    sky: 0xe7f2ff,
    ground: 0xa39b73,
    fogDensity: 0.016,
    skyHue: [1.01, 1, 0.95],
    water: -10,
    silhouette: 0x7b8b74,
  },
  {
    id: 1,
    seed: 915,
    name: 'Pine Lake',
    goal: 8,
    radius: 56,
    level: 'Brisk',
    theme: 'Noon',
    species: [2, 2, 2, 2, 2, 2, 0, 1, 1],
    mood: 'Alpine evergreens above a glacial lake.',
    sun: [0.56, 0.89, -0.79],
    sunlight: 0xffeed9,
    fog: 0x99b3c9,
    sky: 0xe0f3ff,
    ground: 0x8e9986,
    fogDensity: 0.0108,
    skyHue: [0.82, 0.96, 1.08],
    water: -0.2,
    silhouette: 0x6287a1,
  },
  {
    id: 2,
    seed: 2202,
    name: 'Maple Run',
    goal: 10,
    radius: 55,
    level: 'Wild',
    theme: 'Dusk',
    species: [0, 0, 1, 2, 2, 3, 3, 3, 3, 3],
    mood: 'Red maples over a winding mill creek.',
    sun: [0.69, 0.46, -0.88],
    sunlight: 0xffc689,
    fog: 0xe1b690,
    sky: 0xffecdf,
    ground: 0xad897a,
    fogDensity: 0.016,
    skyHue: [1.27, 0.85, 0.67],
    water: -0.2,
    silhouette: 0x927c79,
  },
];
const { sin, cos, hypot, min, max, abs, atan2 } = Math;

function landscape(map) {
  const creek = (z) => -5.8 + 1.65 * sin(z * 0.12) + 0.75 * cos(0.23 * z);
  const shore =
    map.id === 1
      ? (x, z) => (hypot((x + 12) / 19, (z + 12) / 16) - 1) * 16 + 0.58 * sin(x * 0.38) * sin(z * 0.34)
      : map.id === 2
        ? (x, z) => abs(x - creek(z)) - 3.2 + sin(z * 0.9) * 0.13
        : () => 100;
  const landmarks =
    map.id === 0
      ? [
          { kind: 'cabin', x: -12, z: -10, w: 11, d: 13, y: 1.55, angle: 0.32 },
          { kind: 'fence', x: -16, z: 1.3, w: 14, d: 2, y: 1.45, angle: 0.15 },
        ]
      : map.id === 1
        ? [
            { kind: 'tower', x: 14, z: -12, w: 8, d: 8, y: 3.3, angle: 0 },
            { kind: 'dock', x: -12, z: -28, w: 7, d: 3, y: 0, angle: 0 },
          ]
        : [
            { kind: 'mill', x: creek(-13) - 7, z: -13, w: 9, d: 9, y: 0, angle: 0 },
            { kind: 'bridge', x: creek(5), z: 5, w: 12, d: 4, y: 0, angle: 0 },
          ];
  for (const l of landmarks) {
    const s = sin(l.angle),
      c = cos(l.angle);
    l.dist = (x, z) => {
      const u = x - l.x,
        v = z - l.z;
      return hypot(max(0, abs(u * c - v * s) - l.w * 0.5), max(0, abs(u * s + v * c) - l.d * 0.5));
    };
  }
  const height = (x, z) => {
    const r = hypot(x, z);
    const h =
      2.45 * sin(0.116 * x + 0.25) * cos(0.083 * z + 1.6) +
      1.85 * cos(0.13 * z - 0.05 * x) +
      0.68 * cos(0.29 * x + 0.21 * z) +
      0.38 * sin(0.42 * x - 0.42 * z) +
      0.175 * cos(0.74 * x + 0.4 * z) +
      0.1 * sin(x * 1.41) * sin(z * 1.24);
    const slope = smooth(32, 75, r);
    let y = 1.1 + (map.id === 1 ? 1.6 : 1) * h;
    if (map.id !== 0) {
      const bank = shore(x, z);
      // Outside the shoreline keep the lowest valleys above the water plane.
      y = lerp(
        clamp(0.47 * bank - 0.2, -2.8, 0.74),
        max(0.12, max(0.35, 0.38 * y + 1) + 0.3 * h),
        smooth(1, 10, bank)
      );
      y += 0.12 * sin(z * 1.52 + x * 1.01) * cos(x * 0.64 - z * 0.83) * smooth(2.1, 0.16, abs(bank));
      if (map.id === 1) y += smooth(10, 32, bank) * max(0, h + 1.6) * 0.8;
    }
    // Blend the ridges where the polar angle wraps on the west slope.
    const polar = atan2(z, x);
    y +=
      slope * (map.id === 1 ? 13 : 7) * (1 + 0.4 * sin(polar * 6.5) * smooth(0, 0.27, Math.PI - abs(polar)));
    for (const l of landmarks) {
      let mix = smooth(6, 0.05, l.dist(x, z));
      if (map.id !== 0 && l.y === 0) mix *= smooth(-1.72, 0.35, shore(x, z));
      y = lerp(y, l.y, mix);
    }
    if (map.id === 2) {
      const dx = x - landmarks[0].x,
        dz = z - landmarks[0].z;
      const wheel = smooth(3.21, 3.8, dx) * smooth(6.6, 5.25, dx) * smooth(3.8, 2.38, abs(dz));
      y = lerp(y, min(y, -0.93), wheel);
    }
    return y;
  };
  // Footpaths meet the doors, the bridge and the shoreline.
  const path =
    map.id === 0
      ? (x, z) =>
          min(abs(x + 10.9 - 3.1 * sin(z * 0.18) - 0.15 * z) * 0.94, abs(z + 5.25 - 2.6 * sin(0.21 * x)))
      : map.id === 1
        ? (x, z) => min(abs(x - 10.3 - 3.3 * cos(0.14 * z)), abs(z + 32 + 3 * sin(0.17 * x)))
        : (x, z) => min(abs(z - 5 - 2 * sin(0.16 * (x + 6))), abs(x + 13 - 3 * sin(z * 0.11)));
  return { shore, height, path, landmarks };
}

// A tree is described by one centre line. Taper, lean and root flare are shared by
// the collision code, cache placement, branch attachment and the renderer.
export function trunkAt(tree, h) {
  const f = clamp(h / tree.h, 0, 1);
  const x = tree.x + tree.leanX * f * f + tree.bendX * sin(f * 6.28) * f;
  const z = tree.z + tree.leanZ * f * f + tree.bendZ * sin(f * 6.28) * f;
  const radius = tree.r * (1 - 0.5 * f - 0.36 * f ** 3 + 0.31 * Math.exp(-max(0, h) * 1.6));
  return { x, z, r: radius, y: tree.y + h };
}
export function branchAt(b, t) {
  t = clamp(t, 0, 0.9999999);
  const p = t * (b.points.length - 1),
    i = Math.floor(p),
    u = p - i;
  const a = b.points[i],
    e = b.points[i + 1];
  return { x: lerp(a.x, e.x, u), y: lerp(a.y, e.y, u), z: lerp(a.z, e.z, u), r: lerp(a.r, e.r, u) };
}
export function onBranch(b, t) {
  const p = branchAt(b, t);
  return { x: p.x, y: p.y + p.r * 0.93, z: p.z };
}
function growBranch(tree, h, a, l, r, rng, perch = false) {
  const root = trunkAt(tree, h),
    points = [];
  let dx = sin(a),
    dz = -cos(a),
    rise = perch ? 0.64 : rng.r(0.52, 2.13),
    bend = perch ? 0.34 : rng.r(-0.73, 0.73);
  for (let i = 0; i <= 6; i++) {
    const t = i / 6,
      b = sin(t * Math.PI) * bend + sin(t * 12) * (perch ? 0.069 : 0.142);
    const crook = perch ? 0 : sin(t * Math.PI) * (0.19 * cos(h + t * 7.7) + 0.33 * sin(h));
    const thick = perch ? 1 : 1 + 0.45 * Math.exp(-t * t * 18);
    points.push({
      x: root.x + t * l * dx - dz * b,
      y: root.y + rise * (0.42 * t + 0.58 * t * t) + 0.05 * sin(t * 8) + crook,
      z: root.z + t * l * dz + dx * b,
      r: r * thick * lerp(1, perch ? 0.42 : 0.25, t) + 0.025 * sin(t * 8),
    });
  }
  const branch = { tree, h, a, l, r, points, perch };
  tree.branches.push(branch);
  return branch;
}

// Generate rigid side forks once, independent of graphics quality. Movement,
// bark contacts and the near mesh all use these exact same tapered spines.
function growForks(t, near) {
  const rng = random(t.seed ^ 0x1afc51),
    pine = t.kind === 2;
  const tip = (p, angle, reach, rise, r) => ({
    x: p.x + sin(angle) * reach,
    y: p.y + rise,
    z: p.z - cos(angle) * reach,
    r,
  });
  t.wood = t.branches.slice();
  for (const b of t.branches) {
    b.children = [];
    const add = (u, a, points, spray = false) => {
      const limb = { tree: t, parent: b, u, a, points, r: points[0].r, h: points[0].y - t.y, spray };
      b.children.push(limb);
      t.wood.push(limb);
    };
    if (b.perch) {
      for (let k = 0; k < 3; k++) {
        const side = k === 1 ? -1 : 1,
          u = [0.67, 0.88, 0.94][k];
        const a = b.a + side * [1.45, 0.81, 0.65][k];
        const from = { ...branchAt(b, u), r: 0.174 };
        const elbow = tip(from, a, 0.94, k === 1 ? -0.55 : -0.29, 0.123);
        const mid = tip(elbow, a + 0.18, 0.84, k === 1 ? -0.71 : 0.04, 0.082);
        add(u, a, [from, elbow, mid, tip(mid, a - 0.33, 1.08, 0.32, 0.022)]);
      }
      continue;
    }
    const framing = t.id === 2 && t.x === -8 && b === t.branches[0];
    const count = framing ? 1 : near && !pine ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const u = rng.r(0.61, 0.93),
        a = b.a + (i % 2 === 1 ? -1 : 1) * rng.r(0.62, 1.43);
      const from = branchAt(b, u);
      const rise = framing ? -0.61 : pine ? 0.29 : rng.r(0.36, 1.05);
      from.r = clamp(from.r * 0.53, 0.068, 0.15);
      const elbow = tip(from, a, rng.r(0.63, 1.12), rise * 0.21, from.r * 0.67);
      add(u, a, [from, elbow, tip(elbow, a + rng.r(-0.39, 0.39), rng.r(0.45, 0.94), rise * 0.87, 0.027)]);
    }
    if (near) {
      const u = rng.r(0.42, 0.58),
        a = b.a + (rng() > 0.5 ? 1 : -1) * rng.r(0.91, 1.72);
      const from = { ...branchAt(b, u), r: 0.102 };
      add(u, a, [from, tip(from, a, rng.r(0.96, 1.53), rng.r(-0.43, 0.23), 0.038)], true);
    }
  }
  t.leaders = [];
  if (pine) return;
  const count = t.kind === 0 ? 4 : 3,
    angle = rng.r(0, TAU);
  for (let i = 0; i < count; i++) {
    const a = angle + (TAU * (i + rng() * 0.39)) / count;
    const h = t.h * rng.r(0.52, 0.71),
      base = trunkAt(t, h);
    const length = rng.r(2.74, 4.78) * (0.76 + t.r * 0.26),
      rise = t.h * rng.r(0.83, 0.99) - h;
    const r = base.r * 0.55;
    const points = [
      { ...base, r },
      tip(base, a + 0.17, length * 0.48, rise * 0.23, 0.19),
      tip(base, a - 0.045, length * 0.75, rise * 0.62, 0.108),
      tip(base, a + 0.045, length, rise, 0.048),
    ];
    const limb = { tree: t, a, h, r, l: length, points, leader: true };
    t.wood.push(limb);
    t.leaders.push(limb);
  }
}

// Leave space between the stiff boughs at the base of each fork.
// Dense fans of greenery beyond them consist of supple shoots.
function roomForBough(t, p) {
  if (p.y - t.y > t.maxH - 0.62 && p.y - t.y < t.maxH + 1.54) return false;
  for (const limb of t.wood) {
    if (limb.parent) continue;
    for (let i = 1; i < limb.points.length; i++) {
      const a = limb.points[i - 1],
        b = limb.points[i],
        dx = b.x - a.x,
        dz = b.z - a.z;
      const u = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
      const dy = max(0, abs(p.y - lerp(a.y, b.y, u)) - 0.4);
      if (hypot(p.x - a.x - u * dx, p.z - a.z - u * dz, dy) < lerp(a.r, b.r, u) + 0.56) return false;
    }
  }
  return true;
}

// Crown boughs are rigid like the lower branches. Reserve one open
// sector per whorl so there is a path between the denser upper forks.
function growCrown(t, near) {
  const pine = t.kind === 2;
  t.crown = [];
  const rng = random(t.seed ^ 0x6e5f91);
  const point = (p, a, l, rise, r) => ({ x: p.x + l * sin(a), y: p.y + rise, z: p.z - l * cos(a), r });
  const count = pine ? (near ? 14 : 12) : near ? 12 : 9;
  let a = rng.r(0, TAU);
  for (let j = 0; j < count; j++) {
    const f = j / count;
    // Let the leader rise out of the densest part of the crown. The top
    // handhold is between its lower boughs and its final spray of leaves.
    const level = t.h * (pine ? 0.4 + 0.607 * f : 0.62 + 0.34 * f);
    const high = level > t.maxH + 0.12;
    const h = pine
      ? level
      : high
        ? max(level, min(t.h - 0.2, t.maxH + 1.9))
        : min(level, t.maxH - 1.82 - 0.36 * cos(12 * f));
    const base = trunkAt(t, h);
    a += 2.412;
    const n = pine ? 6 : 2;
    for (let k = 0; k < n; k++) {
      const dir = a + (k * TAU) / n + rng.r(-0.19, 0.19);
      const reach = (pine ? 0.91 - f * 0.77 : 0.9 - f * 0.64) * (t.r + 2.55) * rng.r(0.76, 1.38);
      let dy = pine ? rng.r(-1.22, 0.19) + 0.21 * f : rng.r(0.73, 2.39);
      if (!high && t.maxH - h < 3.6) dy = dy * 0.37 - 0.29;
      if (t.id === 0 && pine && f < 0.23 && cos(dir) > 0.02) continue;
      if (t.id === 1 && pine && h < 13.3 && cos(dir) < 0.62) continue;
      let limb = null;
      const q = point(base, dir + 0.08, base.r + 0.46, (dy * 0.88 * (base.r + 0.46)) / reach, 0);
      if ((pine ? k % 3 === 0 : !k || high) && reach > base.r + 0.63 && roomForBough(t, q)) {
        const r = min(0.095, base.r * (pine ? 0.23 : 0.44));
        const points = [
          { ...base, r },
          point(base, dir + 0.1, reach * 0.66, dy * 0.54, 0.055),
          point(base, dir, reach, dy, 0.024),
        ];
        limb = { tree: t, a: dir, h, r, l: reach, points, crown: true };
        t.wood.push(limb);
      }
      t.crown.push({ limb, dir, dy, reach, base, f, k });
    }
  }
  t.crownAngle = a;
}

export function makeForest(id) {
  const map = forests[id],
    land = landscape(map),
    { height, shore, path, landmarks } = land;
  const rng = random(map.seed),
    trees = [],
    nuts = [],
    caches = [],
    rocks = [],
    branches = [];
  const busy = (x, z, gap) => landmarks.some((l) => l.dist(x, z) < gap);
  function plant(x, z, r, h, kind) {
    const t = {
      id: trees.length,
      kind,
      x,
      z,
      r,
      h,
      y: height(x, z),
      branches: [],
      seed: Math.round(rng() * 0xffffff),
      leanX: rng.r(-2.2, 2.2),
      leanZ: rng.r(-2.2, 2.2),
      bendX: rng.r(-0.76, 0.76),
      bendZ: rng.r(-0.76, 0.76),
      maxH: h * (kind === 2 ? 0.77 : 0.81),
    };
    trees.push(t);
    return t;
  }
  const addNut = (p) => nuts.push({ ...p, id: nuts.length, taken: false });
  const fruit = (branch, u) => addNut({ ...onBranch(branch, u), branch, u });
  const cache = (t, h, a) => {
    const p = trunkAt(t, h);
    const c = {
      id: caches.length,
      x: p.x + sin(a) * p.r,
      y: p.y,
      z: p.z - cos(a) * p.r,
      h,
      a,
      tree: t,
      count: 0,
    };
    t.cache = c;
    caches.push(c);
    return c;
  };
  const main = [0, 2, 3][id];
  const start = plant(0, 21, 1.26, 26, main);
  start.leanX = start.leanZ = start.bendX = start.bendZ = 0;
  const target = plant([1.15, 0.88, 1.15][id], [-1.3, 1.15, -1.7][id], 1.22, 23, main);
  const startH = [9.4, 11.3, 10.4][id];
  const opening = growBranch(start, startH, 0, 7.65, 0.69, rng, true);
  const spawn = onBranch(opening, 0.26);
  fruit(opening, 0.51);
  fruit(opening, 0.84);
  // Allow for a running launch and a little upward motion as claws bite.
  cache(target, clamp(spawn.y - target.y - [2.4, 0.48, 1.91][id], 3, 11.0), Math.PI + 0.09);
  cache(start, 1.24, 0);
  // A low and a high circuit cross through the middle. These trees form
  // deliberate catch points, with the tall exterior ring filling in the view.
  const sites = [
    [-8, 13, 0.95, 21],
    [10, 10, 1.1, 25],
    [-15, 20, 0.78, 18],
    [15, 26, 0.76, 22],
    [16, -1, 0.86, 23],
    [-16, 11, 1.16, 22],
    [-4, -15, 1.13, 27],
    [9, -19, 0.89, 21],
    [23, -11, 1.08, 24],
    [25, 14, 0.91, 18],
    [-23, -16, 1.04, 23],
    [-20, 0, 0.78, 19],
    [-12, -25, 1.04, 25],
    [-4, 32, 0.96, 20],
    [23, 1, 0.89, 26],
    [-23, 25, 0.75, 20],
    [-28, 8, 0.95, 23],
    [6, 33, 1.12, 28],
    [-29, -8, 1, 27],
    [0, -25, 1.17, 25],
  ];
  for (const [x, z, r, h] of sites) {
    if (busy(x, z, 2.2) || shore(x, z) < 1.75) continue;
    const t = plant(x, z, r, h, rng.pick(map.species));
    if (t.id === 2 || t.id === 3 || t.id % 3 === 0) {
      cache(t, [1.03, 4.35, 1.28, 7.15, 1.17, 2.4][caches.length % 6], atan2(-x, z - 10));
    }
  }
  for (let i = 0; i < 1800; i++) {
    const a = rng() * TAU,
      d = Math.sqrt(rng()) * (map.radius + 9);
    const x = sin(a) * d,
      z = cos(a) * d,
      r = rng.r(0.47, 1.23);
    if (d < 19 || busy(x, z, r + 1.65) || shore(x, z) < r + 0.34 || path(x, z) < 1.6) continue;
    if (trees.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < (5.55 + r + t.r) ** 2)) continue;
    const kind = rng.pick(map.species);
    plant(x, z, r, rng.r(10.3, 18.3) + r * 7.7 + (kind === 2 ? 3 : 0), kind);
  }
  for (const t of trees) {
    const dist = hypot(t.x, t.z);
    const low = t.kind === 2 ? 0.28 : 0.24;
    let a = rng.r(0, TAU);
    const count = t.kind === 2 ? 4 : 5;
    for (let i = 0; i < count; i++) {
      a += rng.r(1.95, 2.7);
      const h = t.h * (low + i * 0.107 + rng.r(-0.022, 0.022));
      if (t.cache && Math.abs(h - t.cache.h) < 1.15 && cos(a - t.cache.a) > 0) a += Math.PI;
      if (t === start && abs(h - startH) < 3) continue;
      if (t === target && cos(a) < -0.54 && h < 12) a += Math.PI;
      growBranch(t, h, a, rng.r(3.2, 5.5) + t.r * 0.81, min(0.58, t.r * 0.49) * rng.r(0.81, 1.14), rng);
    }
    growForks(t, dist < map.radius - 1);
    growCrown(t, dist < map.radius - 1);
    branches.push(...t.branches);
    if (dist > map.radius - 4) continue;
    if (!t.cache && (t.id < 10 || (t.id % 6 === 0 && dist < 40))) {
      cache(t, rng.pick([1, 1.08, 3.7, 6.42]), atan2(-t.x, t.z));
    }
    if (t.id < 16 || (rng() < 0.35 && dist < 39)) {
      const b = t === start ? t.branches.at(-1) : t.branches[0];
      fruit(b, 0.58);
      fruit(b, 0.85);
    }
    if ((t.id < 21 || rng() < 0.31) && t !== start) {
      let dir = t === target ? Math.PI + 0.56 : atan2(-t.x, t.z) + rng.r(-0.7, 0.7);
      const num = t.id < 13 ? 2 : 1;
      for (let j = 0; j < num; j++) {
        const d = t.r * 1.51 + 1.2 + j * 1.18;
        const x = t.x + sin(dir) * d,
          z = t.z - cos(dir) * d;
        if (!busy(x, z, 0.4) && shore(x, z) > 0.25) addNut({ x, y: height(x, z), z });
        dir += 0.43;
      }
    }
  }
  const [l1, l2] = landmarks;
  if (id === 1) {
    for (let i = 0; i < 3; i++)
      addNut({ x: l2.x - 0.55, y: l2.y + 0.35, z: l2.z + 2.6 + i * 1.6, deck: true });
    for (let i = 0; i < 3; i++)
      addNut({ x: l1.x + 2.56, y: l1.y + 11.26, z: l1.z - 1.6 + i * 1.55, deck: true });
  } else if (id === 2) {
    for (let i = -1; i <= 1; i++) addNut({ x: l2.x + i * 1.5, y: 1.15, z: l2.z, deck: true });
  } else {
    for (let i = 0; i < 3; i++) {
      const x = -9.4 + 1.31 * i,
        z = -2.9 - i * 0.33;
      addNut({ x, y: height(x, z), z });
    }
  }
  // Rocks with exposed upper surfaces double as small take-off platforms.
  for (let i = 0; i < 550; i++) {
    const a = rng() * TAU,
      d = Math.sqrt(rng()) * (map.radius + 14),
      x = sin(a) * d,
      z = cos(a) * d;
    const r = rng.r(0.28, 1.53);
    const p = { x, z };
    if (busy(x, z, r + 0.23) || path(x, z) < r * 0.93 || (abs(x) < 3 && z > 0 && z < 22)) continue;
    if (trees.some((t) => flat(p, t) < r + t.r + 0.61) || nuts.some((n) => flat(p, n) < r + 0.6)) continue;
    const y = height(x, z);
    if (y < map.water - 1.12) continue;
    // Sink the downhill edge into the soil. Otherwise a steep approach to
    // a take-off rock can lift the squirrel a full metre in a single step.
    let rim = y;
    for (let j = 0; j < 10; j++) {
      const angle = (j * TAU) / 10;
      rim = min(rim, height(x + (r + 0.16) * sin(angle), z + (r + 0.16) * cos(angle)));
    }
    rocks.push({
      x,
      y: min(y - 0.09, rim + 0.035),
      z,
      r,
      k: rng.r(0.33, 0.87),
      a: rng() * TAU,
      seed: Math.floor(rng() * 5000),
    });
    if (rocks.length > 193) break;
  }
  const forest = { map, ...land, busy, spawn, opening, trees, nuts, caches, branches, rocks };
  placeAcorns(forest, branchAt);
  return forest;
}
