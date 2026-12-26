// Procedural anatomy of a red rock crab (Cancer productus): carapace, chelipeds,
// walking legs, eyes, antennae and mouthparts. Every limb segment is modelled along +X
// with its dorsal side toward +Y, so the rig only has to aim it from joint to joint.
import { BufferGeometry, Float32BufferAttribute, Color, Vector3 } from 'three';
import { clamp, lerp, smooth, noise3, fbm3, rng } from './noise.js';

const hex = value => new Color(value);
const COL = {
  deep: hex(0x561308),
  red: hex(0x972a11),
  brick: hex(0xb54526),
  orange: hex(0xcf6b2d),
  brown: hex(0x3a170c),
  tip: hex(0x140b08),
  cream: hex(0xe8d1a6),
  buff: hex(0xd29d6c),
  setae: hex(0x8d6641),
  mouth: hex(0x24100b),
};
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const tint = new Color();

/* ------------------------------------------------------------------ mesh building */

class Mesher {
  pos = [];
  col = [];
  mask = [];
  idx = [];

  vertex(p, color, mask) {
    this.pos.push(p.x, p.y, p.z);
    this.col.push(color.r, color.g, color.b);
    this.mask.push(mask[0], mask[1], mask[2]);
    return this.pos.length / 3 - 1;
  }

  geometry(seed = 0) {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setAttribute('aMask', new Float32BufferAttribute(this.mask, 3));
    // Shader detail is sampled here; the offset stops identical parts looking identical.
    const shift = [seed * 1.37, seed * 2.11, seed * 0.73];
    g.setAttribute('aPaint', new Float32BufferAttribute(this.pos.map((v, i) => v + shift[i % 3]), 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

const point = new Vector3();

/** Stitch a list of elliptical cross sections into a surface. Zero-radius rings are poles. */
function addRings(m, rings, radial, paint, exponent = 2) {
  let previous = null;
  for (const ring of rings) {
    const pole = ring.ry <= 0 && ring.rz <= 0;
    const ids = [];
    for (let j = 0; j < (pole ? 1 : radial); j++) {
      const theta = (j / radial) * Math.PI * 2;
      let c = Math.cos(theta);
      let s = Math.sin(theta);
      if (exponent !== 2) {
        c = Math.sign(c) * Math.abs(c) ** (2 / exponent);
        s = Math.sign(s) * Math.abs(s) ** (2 / exponent);
      }
      point.copy(ring.c).addScaledVector(ring.n, ring.ry * c).addScaledVector(ring.b, ring.rz * s);
      const { color, mask } = paint(ring.u, pole ? 0 : theta, point);
      ids.push(m.vertex(point, color, mask));
    }
    if (previous) {
      for (let j = 0; j < radial; j++) {
        const k = (j + 1) % radial;
        if (previous.length === 1) m.idx.push(previous[0], ids[k], ids[j]);
        else if (ids.length === 1) m.idx.push(previous[j], previous[k], ids[0]);
        else m.idx.push(previous[j], previous[k], ids[k], previous[j], ids[k], ids[j]);
      }
    }
    previous = ids;
  }
}

function catmull(p0, p1, p2, p3, t) {
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
    (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
}

/** Smoothly sample stations of [x, y, halfHeight, halfWidth]; s runs from 0 to length - 1. */
function sample(stations, s) {
  const last = stations.length - 1;
  const i = Math.min(Math.floor(s), last - 1);
  const t = s - i;
  return [0, 1, 2, 3].map(k => catmull(
    stations[Math.max(i - 1, 0)][k], stations[i][k], stations[i + 1][k], stations[Math.min(i + 2, last)][k], t));
}

function capRings(ring, direction) {
  const length = Math.min(ring.ry, ring.rz) * 0.75;
  const rings = [0.4, 0.8, 1.15, 1.42].map(phi => ({
    ...ring,
    c: ring.c.clone().addScaledVector(ring.t, direction * length * Math.sin(phi)),
    ry: ring.ry * Math.cos(phi),
    rz: ring.rz * Math.cos(phi),
  }));
  rings.push({ ...ring, c: ring.c.clone().addScaledVector(ring.t, direction * length), ry: 0, rz: 0 });
  return direction < 0 ? rings.reverse() : rings;
}

/** A tube that follows a path in the local XY plane. */
function loft(m, stations, { radial = 20, steps = 18, exponent = 2, paint }) {
  const rings = [];
  const last = stations.length - 1;
  for (let k = 0; k <= steps; k++) {
    const s = (k / steps) * last;
    const [x, y, ry, rz] = sample(stations, s);
    const ahead = sample(stations, Math.min(s + 0.02, last));
    const behind = sample(stations, Math.max(s - 0.02, 0));
    const t = new Vector3(ahead[0] - behind[0], ahead[1] - behind[1], 0).normalize();
    rings.push({
      c: new Vector3(x, y, 0), t, n: new Vector3(-t.y, t.x, 0), b: Z,
      ry: Math.max(ry, 0.0016), rz: Math.max(rz, 0.0016), u: k / steps,
    });
  }
  rings.unshift(...capRings(rings[0], -1));
  rings.push(...capRings(rings[rings.length - 1], 1));
  addRings(m, rings, radial, paint, exponent);
}

function ellipsoid(m, center, rx, ry, rz, paint, radial = 14, bands = 9) {
  const rings = [];
  for (let k = 0; k <= bands; k++) {
    const phi = (k / bands) * Math.PI;
    const s = k === 0 || k === bands ? 0 : Math.sin(phi);
    rings.push({
      c: new Vector3(center.x - Math.cos(phi) * rx, center.y, center.z),
      n: Y, b: Z, ry: ry * s, rz: rz * s, u: k / bands,
    });
  }
  addRings(m, rings, radial, paint);
}

/** A tapering cone used for spines, claw teeth and bristles. */
function spike(m, base, direction, length, radius, paint, sides = 6, bend = null) {
  const t = direction.clone().normalize();
  const n = (Math.abs(t.y) < 0.9 ? Y : X).clone();
  n.addScaledVector(t, -n.dot(t)).normalize();
  const b = new Vector3().crossVectors(t, n);
  const rings = [0, 0.55, 1].map(s => {
    const c = base.clone().addScaledVector(t, length * s);
    if (bend) c.addScaledVector(bend, s * s);
    const r = s === 1 ? 0 : radius * (1 - s * 0.7);
    return { c, n, b, ry: r, rz: r, u: s };
  });
  addRings(m, rings, sides, paint);
}

const solid = (color, mask = [0.2, 0.2, 0]) => () => ({ color, mask });
const fade = (from, to, mask = [0.1, 0.1, -0.05]) => u => ({ color: tint.copy(from).lerp(to, u), mask });

/** Fine bristles along the top and bottom edges of a segment. */
function setae(m, stations, count, length, random) {
  const last = stations.length - 1;
  for (const edge of [1, -1]) {
    for (let i = 0; i < count; i++) {
      const s = ((i + 0.3 + random() * 0.6) / count) * last * 0.94 + last * 0.03;
      const [x, y, ry, rz] = sample(stations, s);
      const base = new Vector3(x, y + edge * ry * 0.9, (random() - 0.5) * rz * 1.3);
      const direction = new Vector3(0.55 + random() * 0.45, edge * 0.9, (random() - 0.5) * 0.9);
      spike(m, base, direction, length * (0.55 + random() * 0.8), 0.0036, fade(COL.brown, COL.setae, [0, 0, 0.25]), 3);
    }
  }
}

/* ------------------------------------------------------------------ walking legs */

const scaleStations = (stations, length, girth) => stations.map(([x, y, ry, rz]) => [x * length, y * girth, ry * girth, rz * girth]);

function legPaint(seed, dactyl = false) {
  return (u, theta, p) => {
    const up = Math.cos(theta);
    tint.copy(COL.cream).lerp(COL.red, smooth(-0.8, 0.0, up));
    tint.lerp(COL.deep, smooth(0.35, 0.95, up) * 0.65);
    const n = noise3(p.x * 17 + seed, p.y * 17, p.z * 17);
    if (n > 0.05) tint.lerp(COL.orange, (n - 0.05) * 0.95 * smooth(-0.45, 0.25, up));
    else if (n < -0.3) tint.lerp(COL.deep, (-n - 0.3) * 0.9);
    const joint = 1 - smooth(0.0, 0.13, u) + smooth(0.87, 1.0, u);
    tint.lerp(COL.brown, clamp(joint, 0, 1) * 0.4);
    let granule = lerp(0.25, 0.85, smooth(-0.3, 0.6, up));
    let speckle = lerp(0.3, 1.0, smooth(-0.35, 0.35, up));
    let rough = 0;
    if (dactyl) {
      tint.lerp(COL.brown, smooth(0.2, 0.55, u));
      tint.lerp(COL.tip, smooth(0.6, 0.9, u));
      granule *= 0.2;
      speckle *= 0.25;
      rough = -0.15;
    }
    return { color: tint, mask: [granule, speckle, rough] };
  };
}

// A rounded joint: it bulges sideways but stays inside the end of the segment.
const knuckle = (m, ry, rz) => ellipsoid(m, new Vector3(), Math.min(ry, rz) * 0.72, ry * 1.04, rz * 1.16,
  solid(new Color().copy(COL.brown).lerp(COL.red, 0.45), [0.2, 0.3, 0.08]), 18, 10);

/** Geometry for one walking leg. `scale` sets how long this pair of legs is. */
export function buildLeg(scale, seed) {
  const random = rng(seed * 97 + 5);
  const girth = 0.45 + scale * 0.58;
  const dims = {
    base: 0.21 * scale,
    merus: 0.53 * scale,
    carpus: 0.26 * scale,
    propodus: 0.36 * scale,
    dactyl: 0.31 * scale,
    drop: 0.06 * scale,
  };
  const part = (stations, length, options = {}, extra) => {
    const m = new Mesher();
    const scaled = scaleStations(stations, length, girth);
    loft(m, scaled, { radial: 20, steps: 18, paint: legPaint(seed, options.dactyl), ...options });
    knuckle(m, scaled[0][2], scaled[0][3]);
    extra?.(m, scaled);
    return m.geometry(seed + length * 10);
  };

  return {
    dims,
    base: part([[0, 0, 0.09, 0.082], [0.3, 0, 0.086, 0.074], [0.52, 0, 0.068, 0.06], [0.72, 0, 0.078, 0.064], [1, 0, 0.062, 0.05]], dims.base),
    merus: part([[0, 0, 0.056, 0.044], [0.12, 0.004, 0.076, 0.052], [0.42, 0.009, 0.092, 0.059], [0.74, 0.007, 0.084, 0.055], [0.93, 0.002, 0.07, 0.047], [1, 0, 0.056, 0.04]],
      dims.merus, { exponent: 2.3, steps: 22 }, (m, st) => {
        setae(m, st, 8, 0.022, random);
        for (const s of [3.4, 4.3]) {
          const [x, y, ry] = sample(st, s);
          spike(m, new Vector3(x, y + ry * 0.9, 0), new Vector3(0.7, 0.7, 0), 0.03 * girth, 0.015 * girth, fade(COL.red, COL.brown));
        }
      }),
    carpus: part([[0, 0, 0.052, 0.038], [0.3, 0.009, 0.072, 0.048], [0.7, 0.007, 0.07, 0.045], [1, 0, 0.049, 0.034]],
      dims.carpus, { exponent: 2.2, steps: 14 }, (m, st) => setae(m, st, 8, 0.034, random)),
    propodus: part([[0, 0, 0.048, 0.035], [0.3, 0.002, 0.059, 0.034], [0.7, 0, 0.049, 0.029], [1, 0, 0.035, 0.024]],
      dims.propodus, { steps: 16 }, (m, st) => setae(m, st, 15, 0.042, random)),
    dactylus: (() => {
      const m = new Mesher();
      const st = [
        [0, 0, 0.033 * girth, 0.025 * girth],
        [dims.dactyl * 0.3, -0.005, 0.027 * girth, 0.02 * girth],
        [dims.dactyl * 0.66, -dims.drop * 0.4, 0.0165 * girth, 0.013 * girth],
        [dims.dactyl, -dims.drop, 0.002, 0.002],
      ];
      loft(m, st, { radial: 14, steps: 16, paint: legPaint(seed, true) });
      knuckle(m, 0.031 * girth, 0.024 * girth);
      setae(m, st.slice(0, 3), 7, 0.03, random);
      return m.geometry(seed + 7);
    })(),
  };
}

/* ------------------------------------------------------------------ chelipeds */

export const CLAW = {
  coxa: 0.14,
  merus: 0.4,
  carpus: 0.24,
  hinge: new Vector3(0.36, 0.062, 0), // where the movable finger pivots
  tip: new Vector3(0.665, -0.02, 0), // where the two fingers meet
};

function clawPaint(seed, finger = null) {
  return (u, theta, p) => {
    const up = Math.cos(theta);
    tint.copy(COL.cream).lerp(COL.red, smooth(-0.85, 0.05, up));
    tint.lerp(COL.deep, smooth(0.25, 1.0, up) * 0.55);
    const n = noise3(p.x * 11 + seed, p.y * 11, p.z * 11);
    if (n > 0.0) tint.lerp(COL.brick, n * 0.9 * smooth(-0.6, 0.1, up));
    else if (n < -0.25) tint.lerp(COL.deep, (-n - 0.25) * 1.1);
    let granule = lerp(0.3, 1.0, smooth(-0.5, 0.45, up));
    let speckle = lerp(0.3, 1.0, smooth(-0.5, 0.3, up));
    let rough = -0.03;
    if (finger) {
      const [a, b] = finger === 'pollex' ? [0.27, 0.6] : [0.33, 0.66];
      tint.lerp(COL.brown, smooth(a, b - 0.1, u) * 0.92);
      const black = smooth(b - 0.17, b, u);
      tint.lerp(COL.tip, black);
      granule *= 1 - smooth(a, b, u) * 0.9;
      speckle *= 1 - black;
      rough = lerp(rough, -0.22, black);
    } else {
      tint.lerp(COL.brown, clamp(1 - smooth(0.0, 0.12, u), 0, 1) * 0.4);
    }
    return { color: tint, mask: [granule, speckle, rough] };
  };
}

function valueAtX(stations, x) {
  let i = 0;
  while (i < stations.length - 2 && stations[i + 1][0] < x) i++;
  const [a, b] = [stations[i], stations[i + 1]];
  const t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1);
  return { y: lerp(a[1], b[1], t), ry: lerp(a[2], b[2], t), rz: lerp(a[3], b[3], t) };
}

export function buildClaw(seed) {
  const segment = (stations, options, extra) => {
    const m = new Mesher();
    loft(m, stations, { radial: 28, steps: 18, paint: clawPaint(seed), ...options });
    extra?.(m);
    return m.geometry(seed + stations.length);
  };
  const spine = fade(COL.red, COL.tip, [0.1, 0.2, -0.1]);

  const coxa = segment([[0, 0, 0.108, 0.094], [0.07, 0, 0.098, 0.084], [0.14, 0, 0.086, 0.074]], { steps: 8 });
  const merus = segment([[0, 0, 0.072, 0.062], [0.09, 0.008, 0.11, 0.087], [0.26, 0.012, 0.13, 0.098], [0.4, 0, 0.092, 0.076]],
    { exponent: 2.45 }, m => {
      knuckle(m, 0.074, 0.062);
      spike(m, new Vector3(0.3, 0.128, 0), new Vector3(0.7, 0.7, 0), 0.055, 0.025, spine);
    });
  const carpus = segment([[0, 0, 0.084, 0.07], [0.07, 0.01, 0.12, 0.095], [0.17, 0.012, 0.12, 0.093], [0.25, 0, 0.082, 0.066]],
    { exponent: 2.2 }, m => {
      knuckle(m, 0.085, 0.07);
      spike(m, new Vector3(0.19, 0.11, 0), new Vector3(0.75, 0.66, 0), 0.1, 0.034, spine);
      for (const side of [1, -1]) spike(m, new Vector3(0.14, 0.1, side * 0.052), new Vector3(0.6, 0.7, side * 0.4), 0.04, 0.022, spine);
    });

  // The hand: swollen palm with the fixed finger (pollex) running off its lower half.
  const palm = [[0, 0, 0.08, 0.064], [0.07, 0.002, 0.124, 0.086], [0.17, 0, 0.162, 0.103], [0.27, -0.01, 0.164, 0.1], [0.36, -0.032, 0.133, 0.08], [0.43, -0.052, 0.088, 0.056]];
  const pollex = [[0.32, -0.068, 0.076, 0.059], [0.43, -0.08, 0.059, 0.045], [0.52, -0.07, 0.043, 0.033], [0.6, -0.049, 0.029, 0.023], [0.668, -0.018, 0.004, 0.004]];
  const manus = segment(palm, { radial: 36, steps: 26, exponent: 2.25 }, m => {
    loft(m, pollex, { radial: 20, steps: 20, paint: clawPaint(seed, 'pollex') });
    for (const [i, x] of [0.44, 0.49, 0.545, 0.595].entries()) {
      const at = valueAtX(pollex, x);
      const color = new Color().copy(COL.buff).lerp(COL.tip, i / 3.5);
      spike(m, new Vector3(x, at.y + at.ry * 0.72, 0), new Vector3(0.15, 1, 0), 0.034 - i * 0.004, 0.019 - i * 0.002, solid(color, [0, 0.1, -0.1]));
    }
    // Rows of blunt tubercles along the back of the palm.
    for (let i = 0; i < 6; i++) {
      const x = 0.07 + i * 0.053;
      const at = valueAtX(palm, x);
      spike(m, new Vector3(x, at.y + at.ry * 0.93, 0), new Vector3(0.45, 1, 0), 0.03, 0.021, fade(COL.red, COL.orange));
      for (const side of [1, -1]) {
        for (const [angle, size] of [[0.62, 0.017], [1.12, 0.012]]) {
          const xx = x + (angle > 1 ? 0.026 : 0.012);
          const a2 = valueAtX(palm, xx);
          const normal = new Vector3(0.1, Math.cos(angle), side * Math.sin(angle));
          const base = new Vector3(xx, a2.y + Math.cos(angle) * a2.ry * 0.95, side * Math.sin(angle) * a2.rz * 0.95);
          spike(m, base, normal, size, size * 0.95, fade(COL.brick, COL.orange));
        }
      }
    }
  });

  const finger = [[0, 0, 0.056, 0.047], [0.08, 0.012, 0.052, 0.041], [0.17, -0.004, 0.04, 0.03], [0.25, -0.038, 0.026, 0.02], [0.312, -0.082, 0.004, 0.004]];
  const dactyl = segment(finger, { radial: 20, steps: 22, paint: clawPaint(seed, 'dactyl') }, m => {
    ellipsoid(m, new Vector3(), 0.058, 0.06, 0.056, solid(new Color().copy(COL.deep), [0.3, 0.4, 0]));
    for (const [i, x] of [0.075, 0.13, 0.188, 0.238].entries()) {
      const at = valueAtX(finger, x);
      const color = new Color().copy(COL.buff).lerp(COL.tip, i / 3.4);
      spike(m, new Vector3(x, at.y - at.ry * 0.72, 0), new Vector3(0.15, -1, 0), 0.032 - i * 0.004, 0.018 - i * 0.002, solid(color, [0, 0.1, -0.1]));
    }
    for (let i = 0; i < 4; i++) {
      const x = 0.035 + i * 0.045;
      const at = valueAtX(finger, x);
      spike(m, new Vector3(x, at.y + at.ry * 0.9, 0), new Vector3(0.6, 1, 0), 0.02, 0.014, fade(COL.red, COL.orange));
    }
  });

  return { coxa, merus, carpus, manus, dactyl };
}

/* ------------------------------------------------------------------ carapace */

// Right half of the outline seen from above, front to back, as [x, z].
const OUTLINE = [
  [0.0, 0.705], [0.048, 0.652], [0.098, 0.693], [0.148, 0.645], [0.2, 0.676], [0.238, 0.614], [0.3, 0.578],
  [0.364, 0.597], [0.424, 0.65], [0.56, 0.614], [0.72, 0.537], [0.86, 0.422], [0.956, 0.286], [1.012, 0.13],
  [1.018, -0.012], [0.934, -0.152], [0.784, -0.312], [0.604, -0.456], [0.444, -0.545], [0.3, -0.576],
  [0.15, -0.592], [0.0, -0.598],
];
const CENTER_Z = 0.02;

function spline(from, to, count) {
  const out = [];
  for (let k = 0; k <= count; k++) {
    const s = from + (k / count) * (to - from);
    const i = Math.min(Math.floor(s), to - 1);
    const t = s - i;
    const at = j => OUTLINE[clamp(j, 0, OUTLINE.length - 1)];
    out.push([0, 1].map(a => catmull(at(i - 1)[a], at(i)[a], at(i + 1)[a], at(i + 2)[a], t)));
  }
  return out;
}

/**
 * Full outline as a closed loop of {x, z, bx, bz, tooth, front}. (bx, bz) is a smooth, toothless
 * version of the margin; the shell is built on it so the serrations stay at the rim instead of
 * creasing the whole surface.
 */
function outlineLoop() {
  // Frontal teeth and eye sockets: straight runs with softened corners.
  let front = [];
  for (let i = 0; i < 8; i++) {
    const [a, b] = [OUTLINE[i], OUTLINE[i + 1]];
    const n = Math.max(3, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.0085));
    for (let k = 0; k < n; k++) front.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
  }
  front.push(OUTLINE[8]);
  for (let pass = 0; pass < 2; pass++) {
    front = front.map((p, i) => (i === 0 || i === front.length - 1 ? p
      : [0, 1].map(a => front[i - 1][a] * 0.25 + p[a] * 0.5 + front[i + 1][a] * 0.25)));
  }
  const half = front.map(([x, z]) => ({
    x, z,
    bx: x,
    bz: 0.7 - 0.05 * (x / 0.424) ** 2 - 0.075 * Math.exp(-(((x - 0.3) / 0.062) ** 2)),
    tooth: z > 0.66 ? smooth(0.655, 0.7, z) : 0,
    front: 1,
  }));

  // Serrated anterolateral margin: eight forward-pointing teeth.
  const side = spline(8, 14, 168);
  const lengths = [0];
  for (let i = 1; i < side.length; i++) lengths.push(lengths[i - 1] + Math.hypot(side[i][0] - side[i - 1][0], side[i][1] - side[i - 1][1]));
  for (let i = 1; i < side.length; i++) {
    const s = lengths[i] / lengths[lengths.length - 1];
    const [ax, az] = side[i - 1];
    const [bx, bz] = side[Math.min(i + 1, side.length - 1)];
    const length = Math.hypot(bx - ax, bz - az) || 1;
    const tx = (bx - ax) / length;
    const tz = (bz - az) / length;
    const f = i === side.length - 1 ? 1 : (s * 8) % 1;
    const bump = f < 0.26 ? (f / 0.26) ** 1.15 : (1 - (f - 0.26) / 0.74) ** 1.7;
    const size = 0.05 * (0.7 + 0.3 * Math.sin(Math.PI * s));
    half.push({
      x: side[i][0] - tz * bump * size - tx * bump * size * 0.42,
      z: side[i][1] + tx * bump * size - tz * bump * size * 0.42,
      bx: side[i][0],
      bz: side[i][1],
      tooth: bump * bump,
      front: 1 - smooth(0, 0.14, s),
    });
  }

  const back = spline(14, 21, 96);
  for (let i = 1; i < back.length; i++) half.push({ x: back[i][0], z: back[i][1], bx: back[i][0], bz: back[i][1], tooth: 0, front: 0 });
  for (const end of [half[0], half[half.length - 1]]) end.x = end.bx = 0;

  const loop = half.slice();
  for (let i = half.length - 2; i >= 1; i--) loop.push({ ...half[i], x: -half[i].x, bx: -half[i].bx });

  return loop;
}

// Raised body regions as [x, z, spreadX, spreadZ, height], mirrored left and right.
const REGIONS = [
  [0.17, 0.25, 0.12, 0.1, 0.034], [0.0, 0.13, 0.11, 0.16, 0.022], [0.34, 0.31, 0.11, 0.09, 0.026],
  [0.64, 0.25, 0.14, 0.11, 0.028], [0.57, -0.08, 0.2, 0.17, 0.052], [0.44, -0.33, 0.13, 0.1, 0.028],
  [0.0, -0.19, 0.14, 0.11, 0.05], [0.0, -0.43, 0.16, 0.08, 0.018], [0.11, 0.51, 0.07, 0.07, 0.016],
];
// Grooves between regions as [depth, width, [x, z], ...], mirrored.
const GROOVES = [
  [0.018, 0.033, [0.68, 0.15], [0.48, 0.1], [0.3, 0.035], [0.17, -0.035], [0.09, -0.03]],
  [0.019, 0.031, [0.15, 0.065], [0.125, -0.06], [0.175, -0.2], [0.12, -0.34]],
  [0.011, 0.03, [0.0, -0.045], [0.125, -0.06]],
  [0.011, 0.033, [0.41, 0.5], [0.47, 0.33], [0.44, 0.17], [0.31, 0.045]],
  [0.012, 0.022, [0.0, 0.66], [0.0, 0.45]],
  [0.009, 0.03, [0.17, -0.34], [0.31, -0.47]],
].map(([depth, width, ...points]) => {
  // Round the corners of each groove.
  const dense = [];
  const at = j => points[clamp(j, 0, points.length - 1)];
  for (let i = 0; i < points.length - 1; i++) {
    for (let k = 0; k < 6; k++) dense.push([0, 1].map(a => catmull(at(i - 1)[a], at(i)[a], at(i + 1)[a], at(i + 2)[a], k / 6)));
  }
  dense.push(points[points.length - 1]);
  return [depth, width, ...dense];
});

function regionHeight(ax, z) {
  let h = 0;
  for (const [cx, cz, sx, sz, amp] of REGIONS) h += amp * Math.exp(-(((ax - cx) / sx) ** 2) - (((z - cz) / sz) ** 2));
  return h;
}

function grooveDepth(ax, z) {
  let depth = 0;
  for (const [d, w, ...pts] of GROOVES) {
    for (let i = 1; i < pts.length; i++) {
      const [x0, z0] = pts[i - 1];
      const dx = pts[i][0] - x0;
      const dz = pts[i][1] - z0;
      const t = clamp(((ax - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz), 0, 1);
      const dist = Math.hypot(ax - x0 - dx * t, z - z0 - dz * t);
      depth = Math.max(depth, d * Math.exp(-((dist / w) ** 2)));
    }
  }
  return depth;
}

const EDGE_Y = -0.025;

function topPoint(x, z, r) {
  const ax = Math.abs(x);
  const dome = 0.265 * lerp(1, 0.78, smooth(0.28, 0.66, z)) * Math.max(0, 1 - r ** 2.3) ** 0.62;
  const socket = 0.045 * Math.exp(-(((ax - 0.3) / 0.075) ** 2) - (((z - 0.565) / 0.065) ** 2));
  const lip = 0.012 * Math.exp(-(((r - 0.955) / 0.03) ** 2));
  return EDGE_Y + dome + regionHeight(ax, z) * (1 - r ** 5) - grooveDepth(ax, z) * (1 - r ** 7) +
    lip - socket * (1 - r ** 9) + fbm3(x * 6, z * 6, 3.1, 3) * 0.012 * (1 - r ** 4);
}

/** Underside: sternum plates with the folded abdomen (pleon) lying along the middle. */
function underside(x, z, r) {
  const ax = Math.abs(x);
  let y = EDGE_Y - 0.168 * Math.max(0, 1 - r ** 3.2) ** 0.62;
  let line = 0;
  const width = lerp(0.25, 0.045, clamp((z + 0.58) / 0.76, 0, 1));
  const abdomen = smooth(width + 0.018, width - 0.018, ax) * smooth(0.21, 0.15, z);
  y -= abdomen * 0.022 * smooth(1.0, 0.85, r);
  const rim = Math.exp(-(((ax - width) / 0.013) ** 2)) * smooth(0.21, 0.15, z);
  line = Math.max(line, rim);
  for (const seam of [-0.47, -0.36, -0.245, -0.12, 0.015]) line = Math.max(line, abdomen * Math.exp(-(((z - seam) / 0.011) ** 2)));
  for (const seam of [0.34, 0.18, 0.02, -0.14, -0.3]) {
    const band = smooth(width, width + 0.05, ax) * smooth(0.66, 0.5, ax);
    line = Math.max(line, band * Math.exp(-(((z - seam - ax * 0.16) / 0.012) ** 2)));
  }
  if (z > 0.17) line = Math.max(line, Math.exp(-((ax / 0.01) ** 2)) * smooth(0.55, 0.4, z));
  y += line * 0.011;
  return { y, line, abdomen };
}

export function buildCarapace() {
  const loop = outlineLoop();
  const columns = loop.length;
  const topRows = 62;
  const bottomRows = 30;
  const m = new Mesher();
  const p = new Vector3();

  const paintTop = (x, z, r, tooth) => {
    const ax = Math.abs(x);
    const broad = fbm3(x * 3.2, z * 3.2, 2.2, 4);
    const fine = fbm3(x * 9, z * 9, 5.1, 3);
    tint.copy(COL.red);
    tint.lerp(COL.brick, smooth(0.0, 0.3, broad));
    tint.lerp(COL.deep, smooth(0.0, 0.32, -broad));
    if (fine > 0.12) tint.lerp(COL.orange, clamp((fine - 0.12) * 2.2, 0, 0.8));
    if (fine < -0.2) tint.lerp(COL.brown, clamp((-fine - 0.2) * 1.8, 0, 0.6));
    tint.lerp(COL.brick, clamp(regionHeight(ax, z) * 6, 0, 0.35));
    tint.lerp(COL.brown, clamp(grooveDepth(ax, z) * 36, 0, 0.66));
    tint.lerp(COL.orange, smooth(0.88, 0.985, r) * 0.42);
    tint.lerp(COL.brown, tooth * smooth(0.93, 1.0, r) * (z > 0.6 ? 0.35 : 0.85));
    if (z > 0.6) tint.lerp(COL.buff, smooth(0.93, 1.0, r) * 0.25);
    return tint;
  };

  const paintBottom = (x, z, r, line, abdomen) => {
    tint.copy(COL.cream).lerp(COL.buff, smooth(0.5, 0.95, r));
    tint.lerp(COL.buff, abdomen * 0.35);
    tint.lerp(COL.orange, smooth(0.9, 1.0, r) * 0.65);
    const n = fbm3(x * 7, z * 7, 9.4, 3);
    if (n > 0.1) tint.lerp(COL.orange, (n - 0.1) * 0.8);
    tint.lerp(COL.brown, line * 0.5);
    return tint;
  };

  // Where a column sits at fraction r of the way from the middle to the margin.
  const along = (o, r, isTop = true) => {
    // Along the sides the teeth leave slight folds; at the front and below they stay at the rim.
    const w = isTop ? smooth(lerp(0.84, 0.965, o.front), 0.998, r) : smooth(0.98, 1.0, r);
    return [lerp(o.bx, o.x, w) * r, CENTER_Z + (lerp(o.bz, o.z, w) - CENTER_Z) * r];
  };

  // Each surface is a fan of columns running from the middle out to the outline.
  const surface = (rows, isTop, rim) => {
    const center = isTop
      ? m.vertex(p.set(0, topPoint(0, CENTER_Z, 0), CENTER_Z), paintTop(0, CENTER_Z, 0, 0), [0.75, 1, 0])
      : m.vertex(p.set(0, underside(0, CENTER_Z, 0).y, CENTER_Z), paintBottom(0, CENTER_Z, 0, 0, 1), [0.3, 0.3, 0.07]);
    const grid = [];
    for (let j = 1; j <= rows; j++) {
      const r = 1 - (1 - j / rows) ** 1.65;
      const row = [];
      for (let i = 0; i < columns; i++) {
        const o = loop[i];
        const [x, z] = along(o, r, isTop);
        if (j === rows && rim) {
          row.push(rim[i]);
        } else if (isTop) {
          p.set(x, topPoint(x, z, r), z);
          row.push(m.vertex(p, paintTop(x, z, r, o.tooth), [lerp(0.7, 1.0, r), 1, 0]));
        } else {
          const u = underside(x, z, r);
          p.set(x, u.y, z);
          row.push(m.vertex(p, paintBottom(x, z, r, u.line, u.abdomen), [0.32, 0.3, 0.07]));
        }
      }
      grid.push(row);
    }
    const tri = (a, b, c) => (isTop ? m.idx.push(a, b, c) : m.idx.push(a, c, b));
    for (let i = 0; i < columns; i++) {
      const k = (i + 1) % columns;
      tri(center, grid[0][i], grid[0][k]);
      for (let j = 0; j < rows - 1; j++) {
        tri(grid[j][i], grid[j + 1][i], grid[j + 1][k]);
        tri(grid[j][i], grid[j + 1][k], grid[j][k]);
      }
    }
    return grid[rows - 1];
  };

  const rim = surface(topRows, true);
  surface(bottomRows, false, rim);

  // A few larger pearly granules just inside the margin.
  const random = rng(41);
  for (let i = 0; i < columns; i += 7) {
    const o = loop[i];
    if (o.z > 0.5) continue;
    for (const [r, size] of [[0.9, 0.011], [0.8, 0.008]]) {
      if (random() < 0.3) continue;
      const rr = r + (random() - 0.5) * 0.05;
      const [x, z] = along(o, rr);
      const color = new Color().copy(COL.brick).lerp(COL.buff, random() * 0.5);
      spike(m, new Vector3(x, topPoint(x, z, rr) - 0.005, z), new Vector3(x * 0.3, 1, z * 0.3), size * 1.3, size, solid(color, [0.2, 0.4, -0.05]));
    }
  }
  return m.geometry(1);
}

/* ------------------------------------------------------------------ head parts */

export function buildEyeStalk() {
  const m = new Mesher();
  loft(m, [[0, 0, 0.044, 0.044], [0.045, 0.002, 0.033, 0.033], [0.092, 0, 0.04, 0.04]], {
    radial: 14, steps: 8,
    paint: u => ({ color: tint.copy(COL.brick).lerp(COL.buff, u * 0.6), mask: [0.2, 0.4, 0] }),
  });
  return m.geometry(3);
}

export function buildCornea() {
  const m = new Mesher();
  ellipsoid(m, new Vector3(0.114, 0, 0), 0.047, 0.043, 0.043, solid(COL.tip), 20, 14);
  return m.geometry(4);
}

export function buildAntenna() {
  const m = new Mesher();
  loft(m, [[0, 0, 0.016, 0.016], [0.07, 0.014, 0.01, 0.01], [0.15, 0.014, 0.0062, 0.0062], [0.25, -0.012, 0.0022, 0.0022]], {
    radial: 7, steps: 26,
    paint: u => ({ color: tint.copy(COL.orange).lerp(COL.brown, (u * 13) % 1 < 0.22 ? 0.75 : u * 0.35), mask: [0, 0, 0] }),
  });
  return m.geometry(5);
}

export function buildAntennule() {
  const stalk = new Mesher();
  loft(stalk, [[0, 0, 0.016, 0.016], [0.035, 0.002, 0.012, 0.012], [0.062, 0, 0.012, 0.012]], { radial: 8, steps: 6, paint: solid(COL.buff, [0, 0, 0]) });
  const tip = new Mesher();
  loft(tip, [[0, 0, 0.01, 0.01], [0.04, 0.004, 0.0075, 0.0075], [0.072, 0, 0.0045, 0.0045]], { radial: 7, steps: 8, paint: solid(COL.orange, [0, 0, 0]) });
  const random = rng(8);
  for (let i = 0; i < 8; i++) {
    const base = new Vector3(0.045 + random() * 0.028, 0, 0);
    const dir = new Vector3(0.4 + random() * 0.6, random() - 0.3, random() - 0.5);
    spike(tip, base, dir, 0.03 + random() * 0.025, 0.0022, solid(COL.setae, [0, 0, 0]), 3);
  }
  return { stalk: stalk.geometry(6), tip: tip.geometry(7) };
}

/** Third maxillipeds: the two flapping "doors" over the mouth, each with a small palp. */
export function buildMaxilliped(seed) {
  const random = rng(seed);
  const plate = new Mesher();
  const paint = (u, theta, p) => {
    tint.copy(COL.buff).lerp(COL.brick, smooth(0.55, 1.0, Math.abs(Math.cos(theta))) * 0.8);
    tint.lerp(COL.cream, smooth(0.25, 0.0, Math.abs(Math.cos(theta))) * 0.45);
    if (noise3(p.x * 30, p.y * 30, p.z * 30) > 0.35) tint.lerp(COL.orange, 0.5);
    return { color: tint, mask: [0.45, 0.6, 0] };
  };
  const outline = [[0, 0, 0.034, 0.012], [0.045, 0.002, 0.044, 0.019], [0.12, 0, 0.043, 0.017], [0.17, -0.002, 0.03, 0.009]];
  loft(plate, outline, { radial: 20, steps: 14, exponent: 3.6, paint });
  loft(plate, [[0.02, 0, 0.012, 0.022], [0.09, 0, 0.01, 0.024], [0.155, 0, 0.006, 0.014]], { radial: 8, steps: 8, paint: solid(COL.buff, [0.3, 0.3, 0]) });
  for (let i = 0; i < 18; i++) {
    const x = 0.02 + random() * 0.14;
    const edge = valueAtX(outline, x);
    const base = new Vector3(x, edge.y - edge.ry * 0.9, 0.006);
    spike(plate, base, new Vector3(0.3, -1, random() * 0.6), 0.018 + random() * 0.018, 0.0026, solid(COL.setae, [0, 0, 0.2]), 3);
  }
  const palp = new Mesher();
  loft(palp, [[0, 0, 0.016, 0.013], [0.035, 0.004, 0.012, 0.01], [0.062, -0.003, 0.006, 0.005]], { radial: 9, steps: 9, paint });
  for (let i = 0; i < 6; i++) {
    const base = new Vector3(0.038 + random() * 0.022, -0.004, 0);
    spike(palp, base, new Vector3(0.6 + random(), -0.5, random() - 0.5), 0.016, 0.002, solid(COL.setae, [0, 0, 0.2]), 3);
  }
  return { plate: plate.geometry(seed), palp: palp.geometry(seed + 1) };
}

export function buildMouthCavity() {
  const m = new Mesher();
  ellipsoid(m, new Vector3(), 0.066, 0.038, 0.044, solid(COL.mouth, [0, 0, 0.2]), 24, 14);
  return m.geometry(11);
}

/* ------------------------------------------------------------------ food */

/** A peeled shrimp, curled and lying on its side. */
export function buildShrimp() {
  const m = new Mesher();
  const coral = hex(0xee7d52), band = hex(0xfbe2cc), back = hex(0xc9441f), tail = hex(0xb8341c);
  const radius = 0.098;
  // Head at one end of the curl, tail at the other; the outside of the curve is the back.
  const sizes = [0.04, 0.056, 0.055, 0.05, 0.043, 0.036, 0.029, 0.022, 0.015];
  const path = sizes.map((r, i) => {
    const a = lerp(Math.PI * 1.12, -Math.PI * 0.22, i / (sizes.length - 1));
    return [Math.cos(a) * radius, Math.sin(a) * radius, r, r * 0.82];
  });
  loft(m, path, {
    radial: 18, steps: 56,
    paint: (u, theta) => {
      const stripe = smooth(0.62, 0.8, Math.sin(u * 52) * 0.5 + 0.5);
      tint.copy(coral).lerp(back, smooth(0.45, 1.0, Math.cos(theta)) * 0.75).lerp(band, stripe * 0.75);
      tint.lerp(tail, smooth(0.86, 1.0, u));
      return { color: tint, mask: [0, 0, 0] };
    },
  });
  const [tx, ty] = path[path.length - 1];
  const out = new Vector3(Math.cos(-Math.PI * 0.72), Math.sin(-Math.PI * 0.72), 0);
  for (const spread of [-0.55, 0, 0.55]) {
    const dir = out.clone().applyAxisAngle(Z, spread);
    spike(m, new Vector3(tx, ty, 0), dir, 0.07, 0.014, fade(back, tail), 5);
  }
  const random = rng(64);
  for (let i = 2; i < 9; i++) { // little swimming legs on the inside of the curl
    const a = lerp(Math.PI * 1.12, -Math.PI * 0.22, i / 12);
    const inward = new Vector3(-Math.cos(a), -Math.sin(a), (random() - 0.5) * 0.7);
    const base = new Vector3(Math.cos(a), Math.sin(a), 0).multiplyScalar(radius - 0.04);
    spike(m, base, inward, 0.04 + random() * 0.02, 0.006, fade(band, coral), 4);
  }
  const head = new Vector3(path[0][0], path[0][1], 0);
  for (const side of [-1, 1]) {
    spike(m, head, new Vector3(-0.2 + side * 0.25, -1, side * 0.2), 0.19, 0.0045, fade(coral, back), 4, new Vector3(0.09, 0.02, 0));
  }
  const geometry = m.geometry(21);
  geometry.rotateX(-Math.PI / 2); // lie flat on the sand
  return geometry;
}

export { COL };
