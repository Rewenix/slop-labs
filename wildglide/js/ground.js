import * as T from '../vendor/three.module.min.js';
import { TAU, random, lerp, smooth } from './math.js';
import { Batch, V, point, bounds, tint, card, stone, tube } from './mesh.js';
import { trunkAt } from './forests.js';
const { sin, cos, hypot, min, abs } = Math;

// Bake broad ambient shadows and path weights on the continuous ground.
function terrain(w, scene, m, low, culler) {
  const size = 168,
    n = low ? 192 : 240;
  const g = new T.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2);
  const a = g.attributes.position,
    values = [],
    weights = [];
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i),
      z = a.getZ(i),
      h = w.height(x, z);
    a.setY(i, h);
    let ao = 1;
    for (const t of w.trees) {
      const sq = ((x - t.x) ** 2 + (z - t.z) ** 2) / (t.r * t.r);
      if (sq < 30) ao *= 1 - 0.8 * Math.exp(-0.32 * sq) - 0.15 * Math.exp(-0.05 * sq);
    }
    for (const t of w.rocks) {
      const sq = ((x - t.x) ** 2 + (z - t.z) ** 2) / (t.r * t.r);
      if (sq < 9) ao *= 1 - 0.86 * Math.exp(-sq * 0.78);
    }
    for (const l of w.landmarks)
      ao *= lerp(l.kind === 'fence' ? 0.87 : 0.53, 1, smooth(0, 2.1, l.dist(x, z)));
    const grade = 0.88 + 0.16 * sin(0.7 * x + 0.46 * z) * cos(0.22 * z) + 0.115 * sin(0.47 * z - 0.31 * x);
    values.push(min(4, w.path(x, z)), 0.18 + 0.82 * ao, grade * (0.63 + 0.37 * ao));
    weights.push(0);
  }
  g.setAttribute('color', new T.Float32BufferAttribute(values, 3));
  g.setAttribute('weight', new T.Float32BufferAttribute(weights, 1));
  g.computeVertexNormals();
  // Tile the continuous heightfield, retaining every shared edge vertex in
  // the coarse grid as well. Neighbouring LODs meet without skirts or cracks.
  const idx = [],
    parts = [],
    cells = 16;
  for (let z = 0; z < n; z += cells)
    for (let x = 0; x < n; x += cells) {
      const box = new T.Box3(),
        v = V();
      const at = (i, j) => (z + j) * (n + 1) + x + i;
      for (let i = 0; i <= cells; i++)
        for (let j = 0; j <= cells; j++) box.expandByPoint(v.fromBufferAttribute(a, at(i, j)));
      const far = hypot(box.getCenter(v).x, v.z) > 54 ? 4 : 2;
      for (const s of [1, far]) {
        const first = idx.length;
        for (let j = 0; j < cells; j += s)
          for (let i = 0; i < cells; i += s) {
            const a = at(i, j),
              b = at(i, j + s),
              c = at(i + s, j + s),
              d = at(i + s, j);
            if (s === 1 || (i > 0 && j > 0 && i + s < cells && j + s < cells)) {
              idx.push(a, b, d, b, c, d);
              continue;
            }
            const mid = at(i + s / 2, j + s / 2);
            function edge(from, to, border) {
              const stride = (to - from) / (border ? s : 1);
              for (let k = from; k !== to; k += stride) idx.push(mid, k, k + stride);
            }
            edge(a, b, i === 0);
            edge(b, c, j + s === cells);
            edge(c, d, i + s === cells);
            edge(d, a, j === 0);
          }
        parts.push({ bounds: box, first, end: idx.length, range: s === 1 ? 34 : -34 });
      }
    }
  g.setIndex(idx);
  const floor = new T.Mesh(g, m.floor);
  floor.receiveShadow = true;
  floor.castShadow = true;
  scene.add(floor);
  culler.track(floor, parts);
}
function fern(b, p, size, rng, color) {
  for (let k = 0; k < 8; k++) {
    const a = (TAU * (k + rng.r(-0.4, 0.4))) / 8;
    const h = rng.r(0.24, 0.86) * size;
    const length = (1 - h * 0.46) * size * rng.r(0.59, 1.08);
    const v = point(p, a, length, h * 0.7);
    const width = V(cos(a), 0, sin(a)).multiplyScalar(length * 0.14 + 0.035);
    card(
      b,
      p,
      v,
      width,
      rng.pick([2, 3]),
      4,
      3,
      tint(color, 0.26),
      tint(color, 1.34),
      0.6,
      V(0, 1, 0),
      rng() > 0.5,
      0.26 * size
    );
  }
}
function clump(b, p, h, idx, rng, c, blades = 3) {
  const start = rng() * TAU;
  for (let k = 0; k < blades; k++) {
    const angle = start + (Math.PI * (k + rng.r(-0.18, 0.18))) / blades;
    const tip = point(p, angle, rng.r(-0.22, 0.22) * h, h * rng.r(0.81, 1.17));
    const across = V(cos(angle), 0, sin(angle)).multiplyScalar(h * rng.r(0.56, 0.85));
    card(
      b,
      p,
      tip,
      across,
      idx,
      4,
      3,
      tint(c, 0.44),
      c,
      h * 0.59,
      V(0.29 * sin(angle), 1, 0.29 * cos(angle)),
      rng() > 0.5
    );
  }
}
function mushrooms(b, p, rng) {
  const red = rng() < 0.37;
  const c = red ? [1.23, 0.102, 0.018] : [0.67, 0.37, 0.11],
    cream = [0.86, 0.75, 0.53];
  for (let i = 0; i < 5; i++) {
    const q = point(p, rng() * TAU, rng.r(0.04, 0.46), -0.028);
    const h = rng.r(0.099, 0.31),
      a = rng() * TAU;
    const mid = point(q, a, 0.02, h * 0.64),
      top = point(q, a, 0.041, h);
    tube(
      b,
      [
        { ...q, r: h * 0.14 },
        { ...mid, r: h * 0.096 },
        { ...top, r: h * 0.145 },
      ],
      6,
      { color: cream, rough: 0.1 }
    );
    const cap = [
      [-0.13, 0.37],
      [-0.076, 0.49],
      [0.01, 0.47],
      [0.175, 0.32],
      [0.225, 0.112],
    ];
    tube(
      b,
      cap.map(([y, r], j) => ({ ...top, y: top.y + y * h, r: r * h, color: j > 0 ? c : cream })),
      9,
      { rough: 0.03 }
    );
  }
}

function shelves(b, t, rng) {
  const base = t.cache;
  const a = base ? base.a + (t.id === 1 ? -0.61 : rng.pick([-0.57, 0.57])) : rng() * TAU;
  const h = base ? base.h - 0.35 : rng.r(0.61, 4.2);
  for (let i = 0; i < 5; i++) {
    const y = h - 0.13 * i + rng.r(-0.075, 0.075);
    if (y < 0.15) break;
    const stem = trunkAt(t, y),
      d = rng.r(0.074, 0.21);
    const p = point(stem, a + (0.11 * i + 0.12) * cos(i * 3 + 0.97), stem.r - 0.068);
    const bands = [
      [0, 0.38, [0.27, 0.14, 0.036]],
      [0.15, 0.84, [0.64, 0.42, 0.18]],
      [0.21, 1, [1.01, 0.7, 0.42]],
      [0.27, 0.94, [0.68, 0.37, 0.11]],
      [0.32, 0.82, [0.39, 0.14, 0.033]],
      [0.33, 0.76, [0.71, 0.32, 0.059]],
      [0.36, 0.64, [0.46, 0.17, 0.036]],
      [0.43, 0.42, [0.21, 0.082, 0.022]],
    ];
    tube(
      b,
      bands.map(([height, r, c]) => ({ x: p.x, y: p.y + d * height, z: p.z, r: r * d, color: c })),
      12,
      { rough: 0.076 }
    );
  }
}

function thicket(b, p, size, rng, id) {
  const autumn = id === 2;
  const hue = autumn
    ? rng.pick([
        [2.07, 0.69, 0.14],
        [0.94, 0.76, 0.32],
        [2.31, 0.45, 0.17],
      ])
    : rng.pick([
        [0.45, 0.81, 0.41],
        [0.69, 0.99, 0.47],
        [0.38, 0.68, 0.44],
        [1.08, 0.99, 0.55],
      ]);
  for (let j = 0; j < 10; j++) {
    const a = (TAU * (j + rng())) / 10;
    const h = size * rng.r(0.41, 1.1);
    const distance = size * (1.12 - (0.52 * h) / size) * rng.r(0.52, 0.98);
    const tip = point(p, a, distance, h);
    const across = V(cos(a), 0, sin(a)).multiplyScalar(size * rng.r(0.28, 0.61));
    across.y = size * rng.r(-0.18, 0.18);
    const n = V(sin(a), 0.73, -cos(a)).normalize();
    card(
      b,
      p,
      tip,
      across,
      j % 3 === 0 ? 5 : 4,
      4,
      3,
      tint(hue, 0.16),
      tint(hue, rng.r(0.84, 1.52)),
      0.49,
      n,
      rng() > 0.5,
      0.09 * size
    );
  }
}

export function growGround(w, scene, m, low, culler) {
  terrain(w, scene, m, low, culler);
  const rng = random(w.map.seed + 624),
    rocks = new Batch(),
    details = new Batch(),
    wood = new Batch();
  const sections = new Map(),
    rendered = [];
  const section = (x, z) => {
    const col = Math.floor(x / 12),
      row = Math.floor(z / 12),
      key = row * 100 + col;
    if (!sections.has(key))
      sections.set(key, { x: (col + 0.5) * 12, z: (row + 0.5) * 12, blades: new Batch() });
    return sections.get(key).blades;
  };
  const id = w.map.id;
  for (const s of w.rocks) {
    const c = tint(id === 1 ? [0.96, 0.97, 1.02] : [0.85, 0.89, 0.73], rng.r(0.81, 1.27));
    stone(rocks, s, s.r, s.r * s.k, s.r * 0.96, s.a, rng, c, s.r > 1 ? 12 : 8);
    const box = bounds(s, 2.7);
    rocks.part(box, 64);
    for (let i = 0; i < 4; i++) {
      const d = rng.r(0.054, 0.28),
        q = point(s, rng() * TAU, s.r + rng.r(0.05, 0.71));
      q.y = w.height(q.x, q.z);
      stone(rocks, q, d, d * rng.r(0.31, 0.78), d * 0.76, rng() * TAU, rng, c, 5);
    }
    rocks.part(box, 24);
  }
  // Litter, grasses and flowers grow in patches so the trail remains visible.
  for (let i = 0; i < (low ? 34000 : 46900); i++) {
    const a = rng() * TAU,
      d = Math.sqrt(rng()) * (w.map.radius + 9);
    const x = d * sin(a),
      z = d * cos(a),
      y = w.height(x, z);
    if (y < w.map.water - 0.15 || w.busy(x, z, 0.22)) continue;
    const trail = w.path(x, z),
      p = V(x, y - 0.05, z);
    const b = section(x, z);
    const lush = 0.51 + 0.29 * sin(x * 0.53 + z * 0.28) + 0.24 * cos(x * 0.21 - z * 0.49);
    if (rng() < 0.17) {
      const len = rng.r(0.095, 0.255),
        k = rng() * TAU;
      p.y = y + 0.033;
      const col = rng.pick([
        [1.08, 0.64, 0.27],
        [0.71, 0.42, 0.19],
        [2, 0.45, 0.11],
        [1.27, 0.83, 0.26],
      ]);
      card(
        b,
        p,
        point(p, k, len, 0.017),
        V(cos(k) * len * 0.45, 0, sin(k) * len * 0.45),
        rng.pick([7, 8, 9, 11]),
        4,
        3,
        col,
        col,
        0,
        V(0, 1, 0),
        rng() > 0.5,
        0.018
      );
      continue;
    }
    if (trail < 0.88 + rng() * 0.52 || rng() > lush + 0.19) continue;
    const h = rng.r(0.18, 0.47) * (0.65 + lush * 0.53);
    const r = rng();
    const c = tint(
      id === 0 ? [0.68, 0.88, 0.51] : id === 1 ? [0.61, 0.78, 0.64] : [1.16, 0.83, 0.36],
      rng.r(0.7, 1.29)
    );
    if (r < 0.035) fern(b, p, rng.r(0.46, 1.13), rng, c);
    else if (r < 0.14) clump(b, p, h * 1.77, rng.pick([4, 5, 6]), rng, c, 3);
    else clump(b, p, h, rng() < (id === 2 ? 0.51 : 0.11) ? 1 : 0, rng, c, 2);
  }
  // Clusters along trails and at the feet of trees leave clear routes
  // through the forest. Scale back tall plants around acorns and landmarks.
  for (let j = 0; j < 1150; j++) {
    const a = rng() * TAU,
      d = Math.sqrt(rng()) * (w.map.radius + 3);
    const x = d * sin(a),
      z = d * cos(a),
      y = w.height(x, z);
    if (
      y < w.map.water ||
      w.busy(x, z, 0.88) ||
      w.path(x, z) < 1.76 ||
      w.nuts.some((n) => (n.x - x) ** 2 + (n.z - z) ** 2 < 1.6)
    )
      continue;
    const size = rng.r(0.38, 1.56);
    if (abs(x) < 2.5 && z > -2 && z < 21) continue;
    const b = section(x, z),
      p = V(x, y - 0.07, z);
    thicket(b, p, size, rng, id);
    for (let k = 0; k < 4; k++) {
      const q = point(p, rng() * TAU, rng.r(0.48, 1.52) * size);
      q.y = w.height(q.x, q.z) - 0.04;
      if (q.y < w.map.water) continue;
      clump(b, q, rng.r(0.31, 0.6), k === 2 ? 6 : 0, rng, [0.72, 0.87, 0.49], 2);
    }
  }
  for (const t of w.trees) {
    const b = section(t.x, t.z);
    if (t.cache || t.id % 3 === 1) shelves(details, t, rng);
    for (let i = 0; i < 6; i++) {
      const p = point(t, rng() * TAU, t.r * rng.r(1.22, 2.35));
      p.y = w.height(p.x, p.z) - 0.038;
      if (p.y < w.map.water || w.busy(p.x, p.z, 0.12)) continue;
      if (i === 0 && t.id % 3 === 0) mushrooms(details, p, rng);
      else if (i < 3) fern(b, p, rng.r(0.52, 0.98), rng, [0.69, 0.99, 0.47]);
      else clump(b, p, rng.r(0.33, 0.64), rng.pick([0, 4]), rng, [0.58, 0.85, 0.64], 3);
    }
    details.part(bounds(t, 3.8, 4, 2), 19);
    // A mix of young saplings, fallen branches and weathered stumps.
    if (t.id < 2 || t.id % 3) continue;
    const p = point(t, rng() * TAU, t.r * 2.08);
    if (w.path(p.x, p.z) < 1.42 || w.busy(p.x, p.z, 1.12)) continue;
    p.y = w.height(p.x, p.z) - 0.13;
    if (t.id % 2) {
      const q = point(p, rng() * TAU, rng.r(1.56, 3.8));
      q.y = w.height(q.x, q.z) + 0.083;
      tube(
        wood,
        [
          { ...p, r: 0.24 },
          { ...q, r: 0.124 },
        ],
        9,
        { color: [0.67, 0.54, 0.42] }
      );
      tube(
        wood,
        [
          { ...q, r: 0.113 },
          { ...q, y: q.y + 0.018, x: q.x + 0.022, r: 0.109 },
        ],
        9,
        { color: [1.92, 1.46, 1.22] }
      );
    } else {
      const k = rng.r(0.65, 1.06);
      tube(
        wood,
        [
          { ...p, r: 0.45 },
          { ...p, y: p.y + 0.25, r: 0.36 },
          { ...p, y: p.y + k, r: 0.29 },
        ],
        11,
        { rough: 0.06 }
      );
      tube(
        wood,
        [
          { ...p, y: p.y + k, r: 0.273 },
          { ...p, y: p.y + k + 0.01, r: 0.268 },
        ],
        11,
        { color: [2, 1.72, 1.29] }
      );
    }
  }
  if (id > 0)
    for (let i = 0; i < 5800; i++) {
      const x = rng.r(-36, 10),
        z = rng.r(-47, 47),
        bank = w.shore(x, z);
      if (abs(bank) > 1.38 || w.busy(x, z, 0.51)) continue;
      const y = w.height(x, z);
      let r = rng.r(0.055, 0.34);
      if (rng() < 0.28 && bank > 0)
        clump(section(x, z), V(x, y - 0.04, z), rng.r(0.48, 0.97), id === 2 ? 1 : 0, rng, [0.78, 0.82, 0.59]);
      else {
        stone(rocks, V(x, y, z), r, r * rng.r(0.33, 0.76), r * 0.82, rng() * TAU, rng, [0.88, 0.84, 0.83], 6);
        rocks.part(bounds({ x, y, z }, r * 1.3), 30);
      }
    }
  rocks.mesh(scene, m.rock, true, true, culler);
  wood.mesh(scene, m.tree[0], true);
  const caps = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  details.mesh(scene, caps, true, true, culler);
  for (const { x, z, blades } of sections.values()) {
    const mesh = blades.mesh(scene, m.plants);
    if (!mesh) continue;
    mesh.renderOrder = 3;
    rendered.push({ x, z, mesh });
  }
  return (p, level) => {
    const radius = (low ? 29 : 39) * level;
    for (const b of rendered) b.mesh.visible = (p.x - b.x) ** 2 + (p.z - b.z) ** 2 < radius ** 2;
  };
}
