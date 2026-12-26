import { Color, MathUtils, Matrix4, Vector3 } from '../vendor/three.module.min.js';

const { sin, cos, abs, exp, PI } = Math;
const { smoothstep, lerp } = MathUtils;
const vec = (x, y, z) => new Vector3(x, y, z);
const tau = PI * 2;
const cream = new Color(0xffedc9);
const wheat = new Color(0xe4c49a);
const russet = new Color(0xa5683f);
const umber = new Color(0x51362b);
const ink = new Color(0x261815);

// From the split lip back through the zygomatic arches to the nape.
// Each row gives the longitudinal position, height, and two half-axes.
const profile = [
  [-0.249, -0.089, 0, 0],
  [-0.239, -0.087, 0.039, 0.028],
  [-0.224, -0.081, 0.059, 0.046],
  [-0.205, -0.063, 0.073, 0.067],
  [-0.187, -0.043, 0.084, 0.093],
  [-0.167, -0.024, 0.102, 0.116],
  [-0.145, -0.012, 0.121, 0.133],
  [-0.109, -0.008, 0.143, 0.143],
  [-0.076, -0.001, 0.158, 0.15],
  [-0.021, 0.001, 0.169, 0.158],
  [0.035, 0.004, 0.161, 0.152],
  [0.085, 0.006, 0.136, 0.135],
  [0.125, 0.002, 0.102, 0.107],
  [0.154, 0.001, 0.065, 0.067],
  [0.166, 0, 0, 0],
];

function section(rows, t) {
  const q = t * (rows.length - 1);
  const i = Math.min(rows.length - 2, Math.floor(q));
  const u = q - i,
    a = rows[i - 1] || rows[i],
    b = rows[i],
    c = rows[i + 1],
    d = rows[i + 2] || c;
  return b.map(
    (v, k) =>
      lerp(v, c[k], u * u * (3 - 2 * u)) + 0.5 * u * (1 - u) * ((1 - u) * (c[k] - a[k]) - u * (d[k] - v))
  );
}

function sheet(coat, width, height, at) {
  let prev;
  for (let j = 0; j <= height; j++) {
    const row = [];
    for (let i = 0; i <= width; i++) {
      const id = at(i / width, j / height, j);
      if (i && j) {
        coat.tri(prev[i - 1], prev[i], id);
        coat.tri(prev[i - 1], id, row[i - 1]);
      }
      row.push(id);
    }
    prev = row;
  }
}

// The comb follows the long axis of the surface. The same derivatives orient
// the overlying whiskery guard hairs, including on the folds inside each ear.
function pelt(coat, bone, surface, pigment, cols, rows, across, along, hairs, side = 1) {
  const random = coat.random;
  const points = [];
  const stride = cols + 1;
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const u = i / cols,
        t = MathUtils.clamp(j / rows, 0.0001, 0.9999);
      const p = surface(u, t);
      const [color, length] = pigment(p, u, t);
      points.push({ p, color, length });
    }
  sheet(coat, cols, rows, (u, t, j) => {
    const i = Math.round(u * cols),
      k = j * stride + i;
    const sample = points[k];
    const next = points[j === rows ? k : k + stride],
      prev = points[j === 0 ? k : k - stride];
    const tangent = next.p.clone().sub(prev.p).normalize();
    const lateral = points[i === cols ? k - cols + 1 : k + 1].p
      .clone()
      .sub(points[i === 0 ? k + cols - 1 : k - 1].p)
      .normalize();
    const n = vec().crossVectors(tangent, lateral).normalize().multiplyScalar(side);
    sample.tangent = tangent;
    sample.n = n;
    return coat.vertex(sample.p, n, sample.color, bone, u * across, t * along, tangent);
  });
  const root = vec(),
    tip = vec(),
    comb = vec(),
    n = vec(),
    lateral = vec(),
    color = new Color();
  for (let i = 0; i < hairs; i++) {
    const u = random(),
      t = 0.92 * (0.13 * random() + 0.87 * random());
    const x0 = u * cols,
      y0 = t * rows,
      j = Math.floor(y0) * stride + Math.floor(x0);
    const r = x0 % 1,
      s = y0 % 1;
    const A = points[j],
      B = points[j + stride + 1],
      C = points[r > s ? j + 1 : j + stride];
    const a = 1 - Math.max(r, s),
      b = Math.min(r, s),
      c = abs(r - s);
    const length = A.length * a + B.length * b + C.length * c;
    if (length < 0.0005) continue;
    const x = u * across,
      y = t * along;
    const size = length * (0.55 + random() * 0.85);
    const width = 0.00046 + 0.00111 * random();
    n.copy(A.n).multiplyScalar(a).addScaledVector(B.n, b).addScaledVector(C.n, c).normalize();
    root
      .copy(A.p)
      .multiplyScalar(a)
      .addScaledVector(B.p, b)
      .addScaledVector(C.p, c)
      .addScaledVector(n, -0.00045);
    comb.copy(A.tangent).multiplyScalar(a).addScaledVector(B.tangent, b).addScaledVector(C.tangent, c);
    lateral.crossVectors(n, comb);
    comb
      .addScaledVector(lateral, random() * 0.41 - 0.205)
      .addScaledVector(n, 0.19 + 0.34 * random())
      .normalize();
    tip.copy(root).addScaledVector(comb, size);
    color
      .copy(A.color)
      .lerp(B.color, b / (a + b))
      .lerp(C.color, c);
    color.multiplyScalar(0.35 + random() * 1.02);
    const q = coat.vertex(root, n, color, bone, x, y, comb, width);
    const w = coat.vertex(root, n, color, bone, x, y, comb, -width);
    if (random() < 0.22) color.lerp(wheat, 0.54);
    color.multiplyScalar(0.67 + random() * 0.96);
    coat.tri(q, w, coat.vertex(tip, n, color, bone, x, y + size * 6, comb));
  }
}

const orbit = vec(0.091, 0.009, -0.162);
const east = vec(0.75, 0, 0.66).normalize();
const normal = vec(0.66, 0.26, -0.75).normalize();
const north = vec().crossVectors(east, normal).normalize();

function skull(coat, head, low) {
  const skin = (u, t) => {
    const [z, y, w, h] = section(profile, t);
    const a = (u - 0.5) * tau;
    const j = cos(a);
    const swell = exp(-(((z + 0.085) * 7.4) ** 2)) * (0.121 * exp(-(((j + 0.31) * 2.65) ** 2)) - 0.104 * j);
    const p = vec(w * abs(sin(a)) * (1 + swell), y + h * j, z);
    const pad =
      exp(-(((p.x - 0.023) * 61) ** 2 + ((p.y + 0.091) * 54) ** 2)) * (1 - smoothstep(z, -0.241, -0.213));
    const cleft = exp(-((p.x * 142) ** 2)) * (1 - smoothstep(z, -0.244, -0.213)) * Math.max(-j, 0);
    p.z += 0.003 * cleft - 0.005 * pad;
    const offset = p.clone().sub(orbit);
    const d = Math.hypot(offset.dot(east) / 0.03, offset.dot(north) / 0.033);
    const depth = offset.dot(normal);
    if (abs(depth) < 0.07) p.addScaledVector(normal, (-0.004 - depth) * (1 - smoothstep(d, 1.02, 1.73)));
    p.x *= Math.sign(a);
    return p;
  };
  const pigment = (p, u, t) => {
    const x = abs(p.x),
      y = p.y,
      z = p.z;
    const mark = vec(x, y, z).sub(orbit);
    const d = Math.hypot(mark.dot(east) / 0.03, mark.dot(north) / 0.033, mark.dot(normal) / 0.058);
    const cap = cos((u - 0.5) * tau) + 0.025;
    const bib = 1 - smoothstep(cap, -0.59, -0.18);
    const snout = 1 - smoothstep(z, -0.195, -0.14);
    const muzzle = smoothstep(x, 0.013, 0.047) * (1 - smoothstep(y, -0.085, -0.037));
    const cheek =
      smoothstep(x, 0.053, 0.092) * (1 - smoothstep(y, -0.021, 0.067)) * (1 - smoothstep(z, -0.035, 0.059));
    const crown = russet.clone().lerp(umber, 0.25 + 0.27 * smoothstep(z, -0.193, 0.018));
    crown.lerp(wheat, 0.55 * cheek).lerp(cream, Math.max(bib, snout * muzzle));
    crown.lerp(
      umber,
      0.38 * exp(-(((x - 0.021) * 62) ** 2 + ((y + 0.103) * 125) ** 2)) * (1 - smoothstep(z, -0.232, -0.209))
    );
    crown.lerp(
      umber,
      0.86 * exp(-(((z + 0.015) * 18) ** 2 + ((x - 0.133) * 27) ** 2 + ((y - 0.111) * 23) ** 2))
    );
    crown.lerp(
      cream,
      0.67 * exp(-(((d - 1.61) * 3.1) ** 2)) * smoothstep(y, -0.007, 0.054) * (1 - smoothstep(x, 0.11, 0.14))
    );
    crown.lerp(umber, 0.87 * (1 - smoothstep(d, 1.05, 1.53)));
    const length = lerp(0.009, 0.027, smoothstep(z, -0.21, -0.055)) * smoothstep(d, 1.06, 1.55);
    return [crown, length];
  };
  pelt(coat, head, skin, pigment, low ? 38 : 56, low ? 24 : 36, 5.5, 3.8, low ? 2800 : 6080);
  return skin;
}

function ear(coat, side, low) {
  const id = coat.joint();
  const profile = [
    [-0.036, 0, 0, 0.019, 0.019],
    [0, 0.001, 0, 0.031, 0.03],
    [0.04, 0.005, 0.004, 0.038, 0.034],
    [0.073, 0.012, 0.014, 0.041, 0.033],
    [0.1, 0.015, 0.019, 0.035, 0.026],
    [0.115, 0.014, 0.023, 0.024, 0.016],
    [0.122, 0.011, 0.025, 0, 0],
  ];
  const shell = (u, t) => {
    const [y, x, z, w, d] = section(profile, t);
    const a = (u - 0.5) * tau,
      j = cos(a);
    const notch = 0.0055 * exp(-(((t - 0.47) * 7) ** 2 + ((sin(a) - 1) * 6) ** 2));
    const v = j < 0 ? j : j * (0.08 + 2.04 * sin(a) ** 2) + 0.32 * j * sin(a);
    return vec(side * (x + w * sin(a) - notch), y, z - d * v);
  };
  const pigment = (p, u, t) => {
    const j = cos((u - 0.5) * tau);
    const edge = smoothstep(j, 0.12, 0.43) * (1 - smoothstep(j, 0.62, 0.92));
    const pink = smoothstep(j, 0.55, 0.98);
    const flesh = new Color(0x391e18).lerp(new Color(0xcf7950), smoothstep(t, 0.24, 0.81));
    const color = umber
      .clone()
      .lerp(russet, 0.58)
      .lerp(wheat, 0.78 * edge)
      .lerp(flesh, pink);
    color
      .lerp(cream, 0.44 * smoothstep(t, 0.84, 0.99))
      .multiplyScalar(0.55 + 0.45 * smoothstep(t, 0.19, 0.57));
    return [color, 0.019 * (1 - 0.84 * pink)];
  };
  pelt(coat, id, shell, pigment, low ? 18 : 26, low ? 10 : 15, 1.25, 1.38, low ? 370 : 810, side);
  const yaw = new Matrix4();
  return (time, glide, alert) => {
    const t = time + side * 0.37;
    const flick = Math.pow(0.5 + 0.5 * cos(t * 2.39 + sin(1.69 * t)), 12) * sin(23 * t);
    const swivel = 0.43 + 0.11 * sin(2.6 * t) + 0.21 * flick + 0.13 * alert;
    return coat.bones[id]
      .makeRotationX(-0.07 + 0.15 * alert + 0.58 * glide + 0.17 * flick)
      .multiply(yaw.makeRotationY(-side * swivel))
      .setPosition(0.121 * side, 0.094, -0.004);
  };
}

// A domed cornea and a dark wet line nest in a flexible almond-shaped lid.
// The fur at the outer edge stays fixed as the inner edge follows the blink.
function eye(coat, side, low) {
  const root = coat.joint(),
    lid = coat.joint();
  const mirror = (v) => vec(side * v.x, v.y, v.z);
  const basis = new Matrix4()
    .makeBasis(mirror(east), mirror(north), mirror(normal))
    .setPosition(mirror(orbit));
  const iris = [
    [0, 0.0145, 0x070507],
    [0.35, 0.013, 0x070506],
    [0.67, 0.009, 0x090708],
    [0.79, 0.006, 0x211810],
    [0.94, 0.002, 0x503118],
    [1, -0.0005, 0x160f0c],
  ];
  const rim = [iris.at(-1), [1.024, 0.0014, 0x100c0b], [1.072, 0.0027, 0x2a1813], [1.128, 0.0016, 0x31201d]];
  const outer = [rim.at(-1), [1.17, 0.001, 0x5b3e31], [1.29, -0.0017, 0x765540], [1.54, -0.014, 0x865f4a]];
  const layer = (rings, kind) => {
    sheet(coat, low ? 18 : 28, rings.length - 1, (u, t, j) => {
      const a = u * tau;
      const [r, z, c] = rings[j];
      const p = vec(r * (0.028 * cos(a) * (1 - 0.097 * sin(a)) - 0.0004 * sin(a)), 0.031 * r * sin(a), z);
      const n = vec(cos(a) * r, sin(a) * r, kind === 3 ? 1.09 - 0.31 * r * r : 2.1).normalize();
      const color = new Color(c);
      if (kind === 3) color.multiplyScalar(0.63 - 0.37 * sin(a));
      if (!kind) color.lerp(cream, 0.18 * t * Math.max(0, sin(a)));
      const bone = kind ? lid : [lid, root, smoothstep(j, 0, 2)];
      return coat.vertex(p, n, color, bone, u, t, null, 0, kind);
    });
  };
  layer(iris, 3);
  layer(rim, 4);
  layer(outer, 0);
  for (const [x, y, size] of [
    [-0.005, 0.011, 0.0037],
    [0.001, 0.014, 0.00146],
  ]) {
    const p = vec(x * side, y, 0.0154 - 0.013 * ((x / 0.028) ** 2 + (y / 0.031) ** 2));
    const n = vec(x * side, y, 0.028).normalize();
    const color = new Color(0xdff4ff).multiplyScalar(1.5);
    const center = coat.vertex(p, n, color, lid, 0, 0, null, 0, 5);
    let prev;
    for (let i = 0; i <= 7; i++) {
      const a = (i / 7) * tau;
      const pos = p.clone().add(vec(size * cos(a), size * sin(a), 0));
      pos.addScaledVector(n, -pos.clone().sub(p).dot(n));
      const id = coat.vertex(pos, n, color, lid, 0, 0, null, 0, 5);
      if (i) coat.tri(center, prev, id);
      prev = id;
    }
  }
  const scale = vec();
  return (head, blink) => {
    coat.bones[root].multiplyMatrices(head, basis);
    coat.bones[lid].copy(coat.bones[root]).scale(scale.set(1, 1 - 0.98 * blink, 1 - 0.982 * blink));
  };
}

function thread(coat, bone, steps, at, width, color) {
  let prev;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = at(t);
    const tangent = at(t + 0.002)
      .sub(at(t - 0.002))
      .normalize();
    const n = vec(0, 0, -1);
    const ids = [-1, 1].map((s) =>
      coat.vertex(p, n, color, bone, 0, t, tangent, s * width * (1 - 0.95 * t), 0)
    );
    if (i) {
      coat.tri(prev[0], prev[1], ids[0]);
      coat.tri(prev[1], ids[1], ids[0]);
    }
    prev = ids;
  }
}

function muzzle(coat, head, low) {
  const trough = (a) => -0.41 + 0.53 * (abs(a) - 0.36) ** 2;
  const nose = (a, b) => {
    const groove = exp(-(((b - trough(a)) * 5.2) ** 2 + ((abs(a) - 0.95) * 2.2) ** 2));
    return vec(
      0.025 * sin(a) * cos(b) * (1 + 0.23 * sin(b)),
      -0.079 + 0.017 * sin(b),
      -0.245 - (0.019 - 0.004 * groove) * cos(a) * cos(b)
    );
  };
  sheet(coat, low ? 17 : 28, low ? 11 : 16, (u, t) => {
    const p = nose((u - 0.5) * tau, (t - 0.5) * PI);
    const n = p
      .clone()
      .sub(vec(0, -0.079, -0.245))
      .normalize();
    const color = new Color(0x4f2e25).lerp(new Color(0x916048), t);
    return coat.vertex(p, n, color, head, u, t, null, 0, 4);
  });
  for (const side of [-1, 1]) {
    sheet(coat, 9, 2, (u, t) => {
      const a = side * (0.29 + 1.02 * u);
      const p = nose(a, trough(a) + (t - 0.5) * sin(PI * u) * 0.187);
      const n = p
        .clone()
        .sub(vec(0, -0.079, -0.245))
        .normalize();
      p.addScaledVector(n, 0.0012);
      return coat.vertex(p, n, ink, head, u, t, null, 0, 1);
    });
    thread(
      coat,
      head,
      8,
      (t) =>
        vec(
          side * 0.032 * t,
          -0.105 - 0.0026 * sin(t * PI) + 0.0045 * t * t,
          -0.247 + 0.001 * t + 0.005 * t * t
        ),
      0.0015,
      ink
    );
  }
  thread(coat, head, 5, (t) => vec(0, -0.086 - 0.02 * t, -0.252 + 0.0047 * t * t), 0.0015, ink);
}

function whiskers(coat, side, low, skin) {
  const id = coat.joint();
  const pivot = vec(0.041 * side, -0.084, -0.231);
  const count = low ? 8 : 12;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const root = skin(0.5 + side * (0.141 + 0.18 * t), 0.065 + 0.017 * (i % 3) + 0.014 * coat.random()).sub(
      pivot
    );
    root.z += 0.003;
    const length = 0.153 + 0.105 * coat.random() - 0.05 * t;
    const rise = 0.07 - 0.166 * t + 0.016 * coat.random();
    const fall = 0.022 + 0.053 * coat.random();
    const z = 0.105 * coat.random() - 0.028;
    const bend = 0.061 + 0.04 * coat.random();
    thread(
      coat,
      id,
      low ? 6 : 9,
      (a) => vec(side * length * a, rise * a - fall * a * a, z * a * a - bend * a * (1 - a)).add(root),
      0.00041 + 0.00034 * coat.random(),
      ink
    );
  }
  return (time, glide) =>
    coat.bones[id].makeRotationY(-side * (glide * 0.38 + 0.063 * sin(time * 6))).setPosition(pivot);
}

export function makeFace(coat, low) {
  const head = coat.joint();
  const skin = skull(coat, head, low);
  muzzle(coat, head, low);
  const sides = [-1, 1].map((side) => ({
    eye: eye(coat, side, low),
    ear: ear(coat, side, low),
    whiskers: whiskers(coat, side, low, skin),
  }));
  return (headMatrix, time, glide, alert) => {
    coat.bones[head].copy(headMatrix);
    const phase = time + 1.23 + 0.61 * sin(0.77 * time);
    const blink = 1 - smoothstep(abs((phase % 4.12) - 2.06), 0.018, 0.113);
    for (const pair of sides) {
      pair.eye(headMatrix, blink);
      pair.ear(time, glide, alert).premultiply(headMatrix);
      pair.whiskers(time, glide).premultiply(headMatrix);
    }
  };
}
