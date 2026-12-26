import { Color, Vector3 } from '../vendor/three.module.min.js';
import { smooth, lerp, TAU, clamp } from './math.js';

const { sin, cos, abs, floor, min, max } = Math;
const V = (x, y, z) => new Vector3(x, y, z);
const cocoa = new Color(0x533326),
  russet = new Color(0xb16a36),
  silver = new Color(0xb49b82),
  walnut = new Color(0x9c6845),
  buff = new Color(0xffedc9),
  pad = new Color(0xab6652),
  pink = new Color(0xd58c68);

// Joint coordinate, lateral/dorsal radii and optional vertical offset. The
// shoulder, waist, haunches and root of the brush form one continuous hide.
const profile = [
  [0, 0.125, 0.129],
  [0.38, 0.157, 0.153],
  [0.79, 0.177, 0.169],
  [1, 0.183, 0.171],
  [1.32, 0.194, 0.177],
  [1.67, 0.205, 0.186],
  [2, 0.209, 0.191],
  [2.4, 0.205, 0.188],
  [2.75, 0.196, 0.181],
  [3, 0.187, 0.178],
  [3.4, 0.183, 0.175],
  [3.75, 0.186, 0.181],
  [4, 0.193, 0.184],
  [4.4, 0.199, 0.181],
  [4.75, 0.189, 0.168],
  [5, 0.163, 0.148],
  [5.36, 0.137, 0.126],
  [5.76, 0.093, 0.092],
  [6, 0.061, 0.061],
];
const brush = [
  [0, 0.049, 0.043],
  [0.45, 0.083, 0.061],
  [1, 0.099, 0.071],
  [1.5, 0.105, 0.069],
  [2, 0.129, 0.072],
  [2.5, 0.145, 0.078],
  [3, 0.156, 0.085],
  [4, 0.174, 0.091],
  [5, 0.187, 0.096],
  [6, 0.193, 0.097],
  [7, 0.191, 0.097],
  [8, 0.185, 0.092],
  [9, 0.165, 0.082],
  [9.5, 0.146, 0.075],
  [10, 0.125, 0.061],
  [10.5, 0.091, 0.046],
  [11, 0.048, 0.03],
  [11.4, 0.019, 0.013],
  [12, 0.001, 0.001],
];
const arm = [
  [0, 0.046, 0.048],
  [0.27, 0.085, 0.081],
  [0.57, 0.096, 0.091],
  [0.85, 0.093, 0.092],
  [1, 0.09, 0.093],
  [1.46, 0.081, 0.082],
  [1.84, 0.076, 0.073],
  [2, 0.071, 0.071],
  [2.41, 0.063, 0.065],
  [2.94, 0.059, 0.059],
  [3.46, 0.049, 0.05],
  [3.83, 0.046, 0.045],
  [4, 0.034, 0.029],
];
const thigh = [
  [0, 0.054, 0.047],
  [0.21, 0.102, 0.107],
  [0.57, 0.123, 0.123],
  [0.84, 0.134, 0.125],
  [1, 0.134, 0.128],
  [1.36, 0.127, 0.121],
  [1.75, 0.111, 0.109],
  [2, 0.097, 0.098],
  [2.31, 0.078, 0.082],
  [2.67, 0.066, 0.069],
  [3, 0.056, 0.059],
  [3.46, 0.049, 0.05],
  [3.83, 0.046, 0.049],
  [4, 0.038, 0.034],
];
function mantle(color, x, y, t) {
  const waist = sin(t * Math.PI);
  const border = y + 0.22 + 0.041 * sin(t * 19) + 0.017 * sin(39 * t);
  // A darker seam follows the folded membrane at the flanks.
  return color
    .copy(walnut)
    .lerp(cocoa, 0.36 * smooth(0.67, 1, y) + 0.12 * sin(t * 22) ** 2)
    .lerp(silver, 0.46 * smooth(0.68, 0.27, y) * waist)
    .lerp(russet, 0.34 * smooth(0.39, 0.09, y))
    .lerp(cocoa, 0.94 * smooth(0.18, 0.035, abs(border)))
    .lerp(buff, smooth(-0.04, -0.21, border))
    .multiplyScalar(0.96 - 0.14 * smooth(0.78, 1, t) - 0.11 * smooth(0.2, 0.0, t));
}
function plume(color, x, y, t) {
  const w = abs(x);
  const ridge = w + 0.057 * sin(t * 25 + 3 * x);
  return color
    .copy(cocoa)
    .lerp(russet, 0.68 * smooth(0.0, 0.43, ridge))
    .lerp(silver, 0.44 * smooth(0.28, 0.64, ridge))
    .lerp(cocoa, 0.74 * smooth(0.6, 0.82, ridge))
    .lerp(buff, 0.45 * smooth(0.82, 0.98, ridge))
    .lerp(silver, 0.53 * smooth(0.77, 1, t))
    .multiplyScalar(0.61 + 0.39 * smooth(0.01, 0.25, t) + 0.12 * sin(12 * x + t * 31));
}
function sock(color, x, y, t) {
  return color
    .copy(walnut)
    .lerp(russet, 0.5 * t)
    .lerp(buff, 0.61 * smooth(0.04, -0.66, y))
    .lerp(pad, smooth(0.83, 1, t))
    .multiplyScalar(0.84 + 0.16 * t);
}

// Loft a succession of elliptical cross sections. For the guard coat,
// sample the same surface between rings and sweep small tufts backwards.
function loft(coat, joints, rows, paint, sides, length, hairs, hairLength, sweep = 0) {
  const { random } = coat;
  const point = V(),
    normal = V(),
    tangent = V(),
    dye = new Color(),
    tip = V(),
    streak = new Color();
  const bone = [0, 0, 0],
    last = rows.length - 1,
    steps = joints.length - 1;
  const du = Math.round((rows[floor(last / 2)][1] * TAU) / 0.19);
  const dv = length / 0.18;
  let u, v, t;
  function sample(a, j, k) {
    const row = rows[j],
      next = rows[min(j + 1, last)],
      p = rows[max(0, j - 1)];
    const along = lerp(row[0], next[0], k);
    const base = min(steps - 1, floor(along));
    bone[0] = joints[base];
    bone[1] = joints[base + 1];
    bone[2] = along - base;
    t = along / steps;
    const rx = lerp(row[1], next[1], k),
      ry = lerp(row[2], next[2], k);
    const x = cos(a),
      y = sin(a);
    const dx = x * (next[1] - p[1]),
      dy = y * (next[2] - p[2]);
    const dz = ((next[0] - p[0]) * length) / steps;
    point.set(x * rx, y * ry, 0);
    tangent.set(dx, dy, dz).normalize();
    normal.set(x * ry, y * rx, 0);
    normal.z = -(normal.x * dx + normal.y * dy) / dz;
    normal.normalize();
    // Hairs on the tail fan sideways. On the flanks they drape downwards.
    const fan = x * (sweep > 0 ? sweep * y : sweep);
    tangent.x += fan * y;
    tangent.y -= fan * x;
    tangent.normalize();
    u = (a / TAU) * max(1, du);
    v = t * dv;
    paint(dye, x, y, t);
  }
  for (let j = 0; j <= last; j++)
    for (let i = 0; i <= sides; i++) {
      sample((i / sides) * TAU, j, 0);
      const n = coat.vertex(point, normal, dye, bone, u, v, tangent);
      if (i && j) {
        coat.tri(n - sides - 2, n - sides - 1, n);
        coat.tri(n - sides - 2, n, n - 1);
      }
    }
  const along = V(),
    root = V();
  const isTail = sweep > 0;
  for (let i = 0; i < hairs; ) {
    const theta = random() * TAU;
    const alongRing = random() * steps * 0.985;
    let j = 0;
    while (rows[j + 1][0] < alongRing) j++;
    const k = (alongRing - rows[j][0]) / (rows[j + 1][0] - rows[j][0]);
    const sheen = random();
    const length = hairLength * (0.55 + 0.58 * random()) * (1 - 0.53 * smooth(0.88, 1, alongRing / steps));
    const scatter = (random() - 0.5) * 0.49;
    const size = isTail ? 5 : 3;
    for (let b = 0; b < size && i < hairs; b++, i++) {
      sample(theta + (random() - 0.5) * 0.089, j, clamp(k + 0.25 * (random() - 0.5), 0, 1));
      const len = length * (0.77 + 0.53 * random());
      const width = (0.0011 + 0.0017 * random()) * (isTail ? 1.27 : 1);
      const fly = (isTail ? 0.28 : 0.21) + 0.36 * random();
      along.copy(tangent).addScaledVector(normal, fly);
      along.x += scatter * normal.y;
      along.y -= scatter * normal.x;
      along.normalize();
      root.copy(point).addScaledVector(normal, -0.004);
      tip.copy(root).addScaledVector(along, len);
      // The light tips and irregular dark bands follow each lock of hair.
      dye.multiplyScalar(0.45 + 0.57 * sheen + 0.36 * random());
      streak.copy(dye);
      if (sheen > 0.57) streak.lerp(buff, (isTail ? 0.6 : 0.42) * (sheen - 0.56) * 2.21);
      else streak.multiplyScalar(0.48 + 1.23 * random());
      const a = coat.vertex(root, normal, dye, bone, u, v, along, -width);
      const b0 = coat.vertex(root, normal, dye, bone, u, v, along, width);
      const c = coat.vertex(tip, normal, streak, bone, u, v + len / 0.18, along);
      coat.tri(a, b0, c);
    }
  }
}
// Short raised knuckles lead into a hooked amber claw. Feet are posed
// independently of the shins, so a squirrel can turn its hind feet out.
function foot(coat, bone, hind, side, low) {
  const n = hind ? 5 : 4;
  const point = V(),
    normal = V(),
    tangent = V(),
    dye = new Color();
  function ellipse(rows, offset, fan, count) {
    for (let j = 0; j < rows.length; j++) {
      const [z, y, w, h, base, kind] = rows[j];
      const dz = rows[min(rows.length - 1, j + 1)][0] - rows[max(0, j - 1)][0];
      const dy = rows[min(rows.length - 1, j + 1)][1] - rows[max(0, j - 1)][1];
      tangent.set(fan * dz, dy, -dz).normalize();
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU,
          x = cos(a),
          b = sin(a);
        point.set(offset + z * fan + w * x, y + h * b, -z);
        normal.set(x, b, fan * x + (b * dy) / max(0.001, dz)).normalize();
        dye.copy(base).multiplyScalar(0.83 + 0.17 * b);
        const id = coat.vertex(point, normal, dye, bone, i / count, z * 7, tangent, 0, kind);
        if (!j) continue;
        const next = i === count - 1 ? id + 1 - count : id + 1;
        coat.tri(id - count, next - count, next);
        coat.tri(id - count, next, id);
      }
    }
  }
  ellipse(
    [
      [-0.044, 0, 0.002, 0.003, walnut, 0],
      [-0.019, 0.001, 0.04, 0.034, walnut, 0],
      [0.018, 0.0, 0.046, 0.032, russet, 0],
      [0.048, -0.006, 0.052, 0.025, pad, 1],
      [0.068, -0.008, 0.044, 0.019, pink, 1],
      [0.075, -0.01, 0.003, 0.003, pad, 1],
    ],
    0,
    0,
    low ? 8 : 12
  );
  for (let i = 0; i < n; i++) {
    const f = i - (n - 1) * 0.5;
    const fan = f * 0.125 + side * 0.017;
    const d = 0.12 - f * f * 0.006 + 0.003 * f * side + (hind ? 0.024 : 0);
    ellipse(
      [
        [0.047, -0.008, 0.011, 0.014, pad, 1],
        [0.067, -0.007, 0.014, 0.015, pink, 1],
        [d - 0.017, -0.015, 0.009, 0.012, pad, 1],
        [d, -0.009, 0.011, 0.012, pink, 1],
        [d + 0.011, -0.01, 0.009, 0.009, cocoa, 2],
        [d + 0.024, -0.016, 0.005, 0.006, silver, 2],
        [d + 0.032, -0.032, 0.001, 0.001, buff, 2],
      ],
      f * 0.014,
      fan,
      low ? 5 : 7
    );
  }
}

// Span between the two limbs. The shader follows each moving elbow and
// ankle and gives the hem a concave outline under tension.
function web(coat, arm, leg, low) {
  coat.web = true;
  const { side } = arm;
  const across = low ? 14 : 24,
    down = low ? 16 : 26;
  const point = V(leg.joints[0], leg.joints[2], leg.joints[4]),
    normal = V(),
    dye = new Color(),
    hem = V();
  const leading = [arm.joints[0], arm.joints[2], arm.joints[4]];
  function node(u, v, splay, width = 0) {
    normal.set(u, v, side);
    const edge = min(1 - u, 1 - v, v);
    dye
      .copy(walnut)
      .lerp(silver, 0.66 * sin(Math.PI * v))
      .lerp(cocoa, 0.82 * smooth(0.105, 0.026, edge))
      .lerp(buff, 0.86 * smooth(0.048, 0.0, edge))
      .multiplyScalar((1.05 - 0.23 * smooth(0.48, 0.16, u)) * (1 + 0.1 * sin(19 * u + 2 * v)));
    return coat.vertex(point, normal, dye, leading, u * 2, v * 3.1, splay, width, 6);
  }
  for (let j = 0; j <= down; j++)
    for (let i = 0; i <= across; i++) {
      const k = node(i / across, j / down, hem);
      if (i && j) {
        const a = k - across - 2,
          b = k - across - 1,
          c = k - 1;
        coat.tri(a, side > 0 ? c : b, k);
        coat.tri(k, side > 0 ? b : c, a);
      }
    }
  for (let i = 0; i < (low ? 240 : 595); i++) {
    const v = coat.random(),
      w = 0.001 + 0.0015 * coat.random();
    hem.set(0, 0, 0);
    const a = node(0.992, v, hem, -w),
      b = node(0.992, v, hem, w);
    hem.set(
      side * (0.009 + 0.021 * coat.random()),
      0.014 * coat.random() - 0.005,
      0.015 + 0.018 * coat.random()
    );
    const c = node(1, v, hem);
    coat.tri(a, b, c);
  }
}

export function makePelt(coat, low) {
  const joints = (n) => Array.from({ length: n }, () => coat.joint());
  const frames = (ids) => ids.map((i) => coat.bones[i]);
  const spine = joints(7),
    tail = joints(13);
  loft(coat, spine, profile, mantle, low ? 24 : 40, 0.82, low ? 3100 : 7600, 0.048, -0.37);
  loft(coat, tail, brush, plume, low ? 20 : 32, 1.15, low ? 4700 : 13200, 0.118, 0.59);
  const legs = [];
  for (const side of [-1, 1]) {
    for (const hind of [false, true]) {
      const ids = joints(6);
      loft(
        coat,
        ids.slice(0, 5),
        hind ? thigh : arm,
        sock,
        low ? 12 : 18,
        hind ? 0.5 : 0.43,
        low ? 375 : 1050,
        0.042
      );
      foot(coat, ids[5], hind, side, low);
      legs.push({ side, hind, bones: frames(ids), joints: ids });
    }
    web(coat, legs[legs.length - 2], legs[legs.length - 1], low);
  }
  return { spine: frames(spine), tail: frames(tail), legs };
}
