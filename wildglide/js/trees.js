import { TAU, random, lerp, clamp, smooth } from './math.js';
import { Batch, V, vec, point, tint, tube, card, bounds } from './mesh.js';
import { trunkAt, branchAt } from './forests.js';
import { detailedCanopy } from './canopy.js';
const { sin, cos, hypot, min, max, abs } = Math;
const PINE = 2;
function leafColor(type, rnd, map) {
  const warmth = rnd();
  if (type === 2)
    return map === 1
      ? [0.19 + 0.23 * warmth, 0.35 + 0.21 * warmth, 0.47 + 0.14 * warmth]
      : [0.31, 0.44, 0.42];
  if (map === 2) {
    if (type === 3)
      return rnd.pick([
        [2.44, 0.18, 0.07],
        [2.5, 0.44, 0.1],
        [3.17, 0.82, 0.16],
        [2.19, 0.13, 0.06],
      ]);
    if (type === 1) return [1.73, 1.3, 0.28];
    return rnd.pick([
      [1.68, 0.78, 0.26],
      [1.45, 0.64, 0.19],
      [0.71, 0.89, 0.34],
    ]);
  }
  if (map === 1) return type === 1 ? [1.24, 1.08, 0.41] : [0.57, 0.82, 0.59];
  if (type === 3) return warmth > 0.64 ? [2.36, 0.63, 0.1] : [1.84, 1.28, 0.2];
  return warmth < 0.22 ? [1.15, 0.88, 0.25] : type === 0 ? [0.39, 0.68, 0.39] : [0.69, 0.87, 0.49];
}
const woodColor = [
  [0.94, 0.97, 0.85],
  [1.31, 1.29, 1.23],
  [1.1, 0.98, 0.93],
  [1.02, 1.13, 0.97],
];

// Boughs fan out from real branch tips. Cards are curved in opposing planes,
// so the canopy has depth from the forest floor as well as from above.
function bough(b, from, a, size, lift, kind, rng, color, amount = 3) {
  for (let i = 0; i < amount; i++) {
    const angle = a + (i === 0 ? 0 : (i % 2 === 0 ? 1 : -1) * rng.r(0.44, 1.32));
    const spread = i === 0 ? size : size * rng.r(0.58, 1.15);
    const up = lift + (i === 0 ? 0 : rng.r(-0.62, 0.39));
    const tip = point(from, angle, spread * cos(up), spread * sin(up));
    const axis = tip.clone().sub(from).normalize();
    const width = V(cos(angle), 0, sin(angle))
      .applyAxisAngle(axis, rng.r(-1.35, 1.39))
      .multiplyScalar(spread * rng.r(0.37, 0.65));
    const normal = vec(axis)
      .add(V(0, 1.07, 0))
      .normalize();
    const hue = tint(color, rng.r(0.82, 1.17));
    if (b.sources) b.sources.push({ from, tip, width, hue, kind, vertex: b.weight.length });
    card(
      b,
      from,
      tip,
      width,
      kind,
      2,
      2,
      tint(hue, 0.48),
      tint(hue, 1.17),
      0.92,
      normal,
      rng() > 0.5,
      (0.052 + 0.076 * cos(angle * 4)) * size || 0.001,
      0.89 + 0.18 * sin(angle * 7)
    );
  }
}
function roots(batch, t, w, rng, detail, c) {
  const count = detail ? 9 : 5;
  for (let i = 0; i < count; i++) {
    const a = (TAU * (i + rng() * 0.35)) / count,
      length = t.r * rng.r(1.9, 3.8);
    const root = [];
    const curve = rng.r(-0.32, 0.32);
    for (let j = 0; j <= 4; j++) {
      const d = j / 4;
      const p = point(t, a + curve * d, d * length + t.r * 0.48);
      p.y = w.height(p.x, p.z) + t.r * (1.18 * Math.pow(1 - d, 5) - 0.055 * d);
      if (t.cache && t.cache.h < 2 && cos(t.cache.a - a) > 0.68) p.y = min(p.y, t.cache.y - 0.98);
      p.r = lerp(0.42 * t.r, 0.035, d);
      p.weight = 1;
      p.ao = 0.82;
      root.push(p);
    }
    tube(batch, root, detail ? 7 : 4, { color: c, rough: 0.065, meters: 1.55, off: rng() });
  }
}
function trunk(batch, t, rng, detail, c) {
  const pts = [];
  const stops = detail ? [-0.82, 0, 0.4, 0.92, 1.7, 2.95] : [-0.81, 0, 0.86, 2.9];
  for (let h = 4.2; h < t.h - 0.3; h += detail ? 1.31 : 2.16) stops.push(h);
  stops.push(t.h);
  if (t.cache) {
    for (let i = stops.length - 1; i >= 0; i--) if (abs(stops[i] - t.cache.h) < 0.85) stops.splice(i, 1);
    for (let i = -3; i <= 3; i++) stops.push(t.cache.h + i * 0.26);
    stops.sort((a, b) => a - b);
  }
  for (const h of stops) {
    const p = trunkAt(t, h);
    p.groove = 0.058 * Math.exp(-max(0, h) * 0.66);
    p.weight = clamp(1.32 - h * 0.34, 0, 1);
    p.ao = lerp(0.49, 1, clamp((h + 0.2) / 2.3, 0, 1));
    pts.push(p);
  }
  const copies = max(2, Math.round((t.r * TAU) / 1.82));
  const sides = t.cache ? 32 : detail ? 18 : 10;
  const start = tube(batch, pts, sides, {
    color: c,
    rough: 0.032,
    repeat: copies,
    meters: t.kind === 3 ? 3.5 : 1.86,
    off: rng(),
  });
  if (!t.cache) return;
  // Depress the trunk itself so the hollow stays recessed even at grazing angles.
  const { a, h } = t.cache;
  const nx = sin(a),
    nz = -cos(a),
    p = batch.pos;
  for (let i = start; i < batch.weight.length; i++) {
    const k = 3 * i,
      dy = p[k + 1] - t.cache.y;
    if (abs(dy) > 0.86) continue;
    const center = trunkAt(t, h + dy),
      x = p[k] - center.x,
      z = p[k + 2] - center.z;
    if (x * nx + z * nz < 0) continue;
    const d = hypot((x * nz - z * nx) / 0.65, dy / 0.82);
    const s = smooth(1, 0.57, d);
    p[k] -= 0.38 * nx * s;
    p[k + 2] -= 0.38 * nz * s;
    for (let j = 0; j < 3; j++) batch.col[k + j] *= 1 - 0.96 * s;
    batch.weight[i] *= 1 - s;
  }
  hollow(batch, t, c);
}
function hollow(batch, t, c) {
  const { a, h } = t.cache,
    rng = random(t.seed + 7);
  const phase = rng() * TAU;
  const width = min(0.58, t.r * 0.86),
    height = rng.r(0.76, 0.87);
  const sides = 23;
  // The ridged cambium curls back into dark heartwood. Rows list radius,
  // offset from the tapered trunk surface, and linear reflected color.
  const profile = [
    [1.51, -0.17, c],
    [1.21, 0.017, c],
    [0.96, 0.053, tint(c, 1.12)],
    [0.84, 0.084, tint(c, 0.75)],
    [0.77, 0.112, [1.4, 0.91, 0.49]],
    [0.72, 0.116, [2.5, 1.43, 0.57]],
    [0.68, 0.112, [1.4, 0.61, 0.21]],
    [0.63, 0.096, [2.34, 1.46, 0.63]],
    [0.58, 0.065, [0.56, 0.29, 0.12]],
    [0.53, -0.008, [0.28, 0.14, 0.08]],
    [0.46, -0.105, [0.065, 0.024, 0.01]],
    [0.39, -0.18, [0.011, 0.005, 0.002]],
    [0.001, -0.203, [0.005, 0.003, 0.001]],
  ];
  for (let row = 0; row < profile.length; row++) {
    const [r, depth, col] = profile[row];
    const prev = profile[max(0, row - 1)],
      next = profile[min(row + 1, profile.length - 1)];
    for (let i = 0; i <= sides; i++) {
      const u = i / sides,
        angle = u * TAU;
      const lobe = 1 + 0.068 * sin(3 * angle + phase) + 0.036 * cos(6 * angle - 1) + 0.025 * sin(9 * angle);
      const dx = width * r * (cos(angle) * lobe + 0.15 * sin(angle) * cos(phase));
      const dy = height * r * sin(angle) * (lobe + max(0, r - 0.83) * 0.57);
      const center = trunkAt(t, h + dy);
      const ang = a + dx / center.r,
        nx = sin(ang),
        nz = -cos(ang);
      const d = center.r + depth + 0.023 * sin(angle * 5 + phase) * r;
      const v = V(center.x + nx * d, center.y, center.z + nz * d);
      const n = V(nx, 0, nz)
        .multiplyScalar((prev[0] - next[0]) * width)
        .addScaledVector(V(-nz * cos(angle), sin(angle) * 0.83, nx * cos(angle)), next[1] - prev[1])
        .normalize();
      const k = batch.vertex(
        v,
        n,
        2 * u,
        0.065 * row,
        tint(col, 0.9 + 0.14 * sin(angle * 13)),
        row < 3 ? 0.36 : 0
      );
      if (i && row) batch.quad(k - sides - 2, k - 1, k, k - sides - 1);
    }
  }
}
function fork(batch, b, t, rng, c, leaves, color, near, shoots) {
  const pine = t.kind === PINE;
  const points = b.points.map((p, i) => ({
    ...p,
    ao: 0.68 + i * 0.046,
    weight: near && b.h < 13 ? 0.62 : 0.18,
  }));
  tube(batch, points, near ? 10 : 6, {
    color: c,
    rough: 0.048,
    limb: true,
    repeat: max(1, Math.round(b.r * 3.25)),
    meters: 2.02,
    off: rng(),
  });
  // Keep the landing strip clear. Drooping shoots frame the view underneath.
  if (b.perch) {
    for (let k = 0; k < 3; k++) {
      const side = k === 1 ? -1 : 1;
      const from = branchAt(b, [0.67, 0.88, 0.94][k]),
        a = b.a + side * [1.45, 0.81, 0.65][k];
      const elbow = point(from, a, 0.94, k === 1 ? -0.55 : -0.29),
        mid = point(elbow, a + 0.18, 0.84, k === 1 ? -0.71 : 0.04);
      const end = point(mid, a - 0.33, 1.08, 0.32);
      tube(
        batch,
        [
          { ...from, r: 0.174 },
          { ...elbow, r: 0.123 },
          { ...mid, r: 0.082 },
          { ...end, r: 0.014 },
        ],
        7,
        { color: c, off: rng() }
      );
      bough(leaves, mid, a, k === 1 ? 1.39 : 1.76, k === 1 ? -0.29 : 0.17, t.kind, rng, color, 4);
      spray(batch, shoots, elbow, a + side * 0.48, 1.14, k === 1 ? -0.26 : 0.18, t.kind, rng, color, c);
    }
    spray(batch, shoots, branchAt(b, 0.54), -1.6, 1.24, 0.19, t.kind, rng, color, c);
    spray(batch, shoots, branchAt(b, 0.41), 1.91, 0.94, 0.09, t.kind, rng, color, c);
    return;
  }
  const framing = t.id === 2 && t.x === -8 && b === t.branches[0];
  const count = framing ? 1 : near && !pine ? 3 : 2;
  for (let j = 0; j < count; j++) {
    const from = branchAt(b, rng.r(0.58, 0.93));
    const dir = b.a + (j % 2 === 1 ? -1 : 1) * rng.r(0.53, 1.41);
    const lift = framing ? -0.61 : pine ? 0.29 : rng.r(0.51, 1.37);
    const elbow = point(from, dir, rng.r(0.47, 1.03), lift * 0.41);
    const end = point(elbow, dir + rng.r(-0.39, 0.39), rng.r(0.38, 0.86), lift * 0.67);
    if (near || !pine) {
      tube(
        batch,
        [
          { ...from, r: from.r * 0.52 },
          { ...elbow, r: 0.086 },
          { ...end, r: 0.026 },
        ],
        near ? 6 : 4,
        { color: c, off: rng(), meters: 1.45 }
      );
    }
    bough(
      leaves,
      elbow,
      dir,
      rng.r(1.73, 2.88),
      pine ? -0.11 : lift * 0.47,
      t.kind,
      rng,
      color,
      near ? 3 : 2
    );
  }
  bough(
    leaves,
    points[5],
    b.a,
    framing ? 1.32 : rng.r(2.07, 3.26),
    framing ? -0.49 : pine ? 0.03 : 0.43,
    t.kind,
    rng,
    color,
    near ? 4 : 2
  );
  if (near) {
    const dir = b.a + (rng() > 0.5 ? 1 : -1) * rng.r(0.91, 1.72);
    const root = branchAt(b, rng.r(0.31, 0.59)),
      rise = rng.r(-0.4, 0.67);
    const v = point(root, dir, rng.r(0.76, 1.48), rise);
    tube(
      batch,
      [
        { ...root, r: 0.1 },
        { ...v, r: 0.038 },
      ],
      5,
      { color: c, off: rng() }
    );
    bough(leaves, v, dir, rng.r(1.13, 1.94), pine ? -0.1 : 0.4, t.kind, rng, tint(color, 0.93), 2);
    spray(batch, shoots, v, dir + 0.62, 1.17, 0.3, t.kind, rng, color, c);
  }
}
function spray(batch, plants, root, dir, len, rise, kind, rng, color, c) {
  const pine = kind === 2;
  const tip = point(root, dir, len, rise);
  tube(
    batch,
    [
      { ...root, r: 0.037 },
      { ...tip, r: 0.009 },
    ],
    4,
    { color: c, off: rng() }
  );
  for (let i = 0; i < 9; i++) {
    const a = dir + (i % 2 ? 1 : -1) * rng.r(0.54, 1.41);
    const from = vec(root).lerp(tip, 0.24 + 0.092 * i);
    const l = rng.r(0.19, 0.34) * (pine ? 1.45 : 1);
    const end = point(from, a, l, rng.r(-0.13, 0.14));
    const width = V(cos(a), 0, sin(a)).multiplyScalar(l * 0.41);
    width.y = rng.r(-0.11, 0.1);
    const k = kind === 3 ? 8 : pine ? 10 : rng.pick([7, 9, 11]);
    card(
      plants,
      from,
      end,
      width,
      k,
      4,
      3,
      tint(color, 0.57),
      tint(color, 1.35),
      0.29,
      V(0, 1, 0),
      rng() > 0.5,
      0.041
    );
  }
}
function crown(batch, leaves, t, c, color, rng, near) {
  const pine = t.kind === PINE;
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
      const end = point(base, dir, reach, dy);
      if (!pine || k % 2 === 0) {
        const elbow = point(base, dir + 0.1, reach * 0.66, dy * 0.54);
        tube(
          batch,
          [
            { ...base, r: base.r * (pine ? 0.23 : 0.44) },
            { ...elbow, r: 0.085 },
            { ...end, r: 0.024 },
          ],
          4,
          { color: c, meters: 1.8, off: rng(), twig: true }
        );
      }
      const root = point(base, dir, reach * (pine ? 0.19 : 0.44), dy * (pine ? 0.14 : 0.34));
      const size = pine ? 0.79 + reach * 1.04 : 1.9 + reach * 0.79;
      bough(
        leaves,
        root,
        dir,
        size,
        Math.atan2(dy * 0.67, reach * 0.62),
        t.kind,
        rng,
        tint(color, 0.7 + f * 0.42),
        pine ? (k % 3 === 1 && f > 0.22 ? 2 : 1) : near ? 4 : 3
      );
    }
  }
  if (pine) {
    // Narrow, uneven spires keep the evergreens distinct against the sky.
    const base = trunkAt(t, t.h);
    const height = rng.r(1.09, 2.44);
    const tip = point(base, a, 0.18, height);
    tube(batch, [base, { ...tip, r: 0.025 }], 5, { color: c, twig: true });
    for (let i = 0; i < 13; i++) {
      const k = i / 13;
      const root = vec(base).lerp(tip, k);
      bough(
        leaves,
        root,
        a + 2.39 * i,
        (1.6 - k) * rng.r(0.75, 1.11),
        0.11 + 0.54 * k,
        t.kind,
        rng,
        color,
        1
      );
    }
    return;
  }
  bough(leaves, trunkAt(t, t.h - 0.88), a, 2.2, 1.32, t.kind, rng, color, 4);
  // Secondary leaders grow out towards the light, breaking up the silhouette.
  const leaders = t.kind === 0 ? 4 : 3;
  for (let i = 0; i < leaders; i++) {
    const dir = a + (TAU * (i + rng() * 0.39)) / leaders;
    const root = trunkAt(t, t.h * rng.r(0.49, 0.7));
    const reach = rng.r(2.74, 4.78) * (0.76 + t.r * 0.26);
    const rise = t.y + t.h * rng.r(0.83, 0.99) - root.y;
    const elbow = point(root, dir + 0.17, reach * 0.48, rise * 0.23);
    const fork = point(root, dir, reach * 0.75, rise * 0.62);
    const tip = point(root, dir + 0.045, reach, rise);
    tube(
      batch,
      [
        { ...root, r: root.r * 0.64 },
        { ...elbow, r: 0.21 },
        { ...fork, r: 0.13 },
        { ...tip, r: 0.048 },
      ],
      near ? 6 : 4,
      { color: c, twig: true, meters: 2.1, off: rng() }
    );
    bough(leaves, tip, dir, rng.r(2.38, 3.81), 0.61, t.kind, rng, tint(color, 1.08), near ? 5 : 3);
    bough(leaves, fork, dir - 0.47, rng.r(1.87, 3.55), 0.45, t.kind, rng, color, near ? 4 : 2);
  }
}
function distantBark(batch, t, c) {
  const pts = [];
  for (const f of [-0.045, 0.024, 0.12, 0.32, 0.5, 0.68, 0.85, 1]) pts.push(trunkAt(t, f * t.h));
  tube(batch, pts, 8, { color: c, rough: 0.045, repeat: 3, meters: 2.1 });
  for (const b of t.branches) {
    tube(batch, [b.points[0], b.points[2], b.points[4], b.points[6]], 5, { color: c, meters: 2.02 });
  }
}
export function growTrees(w, scene, mats, culler, low = false) {
  const bark = [new Batch(), new Batch(), new Batch(), new Batch()],
    leaves = new Batch(),
    shoots = new Batch();
  const clusters = [];
  for (const t of w.trees) {
    const box = bounds(t, 10.8, t.h * 0.5 + 6, t.h * 0.5 + 1);
    leaves.sources = [];
    clusters.push({ tree: t, sources: leaves.sources });
    const batch = bark[t.kind];
    const rng = random(t.seed);
    const c = tint(woodColor[t.kind], rng.r(0.82, 1.08));
    const color = leafColor(t.kind, rng, w.map.id);
    const near = hypot(t.x, t.z) < w.map.radius - 1;
    trunk(batch, t, rng, near, c);
    roots(batch, t, w, rng, near, c);
    for (const b of t.branches) fork(batch, b, t, rng, c, leaves, color, near, shoots);
    crown(batch, leaves, t, c, color, rng, near);
    batch.part(box, 35);
    distantBark(batch, t, c);
    batch.part(box, -35);
    // At range keep the silhouettes of the larger sprays and omit their
    // inner folds. The alternate indices use the very same vertex buffer.
    const threshold = low ? 42 : 53;
    leaves.part(box, threshold);
    for (let i = 0; i < leaves.sources.length; i += 2) {
      const { vertex: v } = leaves.sources[i];
      leaves.quad(v, v + 1, v + 5, v + 4);
    }
    leaves.part(box, -threshold);
    shoots.part(box, 29);
  }
  bark.forEach((batch, j) => batch.mesh(scene, mats.tree[j], true, true, culler));
  leaves.mesh(scene, mats.leaves, true, true, culler).renderOrder = 2;
  shoots.mesh(scene, mats.plants, false, true, culler).renderOrder = 3;
  const distant = new Batch(),
    rng = random(w.map.seed + 21);
  // A far crown spans several degrees. Single inward-facing trees form a
  // continuous treeline without stacking layers of discarded fragments.
  for (let ring = 0; ring < (low ? 1 : 2); ring++) {
    const r = w.map.radius + 12 + ring * 13,
      count = ring === 0 ? 78 : 54;
    for (let i = 0; i < count; i++) {
      const angle = ((i + rng() * 0.82) * TAU) / count,
        d = r + rng.r(-3.6, 3.8);
      const x = d * sin(angle),
        z = -d * cos(angle),
        y = w.height(x, z);
      if (y < w.map.water - 0.2) continue;
      const base = V(x, y - 1.6, z),
        h = rng.r(15, 35) * (w.map.id === 1 ? 0.79 : 1);
      const p = rng.pick(w.map.species);
      const end = V(x + rng.r(-1.7, 1.7), y + h, z);
      const c = leafColor(p, rng, w.map.id);
      const a = angle + rng.r(-0.16, 0.16);
      card(
        distant,
        base,
        end,
        V(cos(a), 0, sin(a)).multiplyScalar(h * (p === 2 ? 0.29 : 0.38)),
        p,
        2,
        2,
        tint(c, 0.48),
        c,
        0,
        V(0, 1, 0),
        rng() > 0.5
      );
    }
  }
  const backdrop = distant.mesh(scene, mats.distant);
  backdrop.renderOrder = 4;
  return detailedCanopy(scene, clusters, mats.details, low);
}
