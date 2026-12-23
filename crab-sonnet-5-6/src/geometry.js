import * as THREE from 'three';
import { clamp, lerp, smoothstep, fbm } from './math.js';

/** Packs vertex data for the shell material. */
function shellGeometry(positions, zones, shades, indices, seed) {
  const count = positions.length / 3;
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) seeds.set(seed, i * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('zone', new THREE.Float32BufferAttribute(zones, 4));
  geometry.setAttribute('shade', new THREE.Float32BufferAttribute(shades, 1));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A raised plate on the underside, following `surface(x, z)` so it always sits flush.
 * Spans from the midline out to one side, between zFront and zBack.
 */
export function plate({ side, surface, zFront, zBack, inner, width, depth, seed, zone, columns = 14, rows = 18 }) {
  const positions = [], zones = [], shades = [], indices = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    const z = lerp(zFront, zBack, v);
    for (let i = 0; i <= columns; i++) {
      const u = i / columns;
      const x = side * (inner + u * width * (0.62 + 0.38 * Math.sin(Math.PI * (0.25 + 0.65 * v))));
      // Zero on the outline, full depth across the middle.
      const rise = Math.sqrt(Math.sin(Math.PI * u) * Math.sin(Math.PI * v));
      positions.push(x, surface(x, z) + 0.006 - (depth + 0.006) * Math.min(1, rise * 1.6), z);
      zones.push(...zone(u, v));
      // A dark rim around each plate, so the seam between them reads from a distance.
      shades.push(0.32 + 0.68 * smoothstep(0.05, 0.7, Math.min(Math.sin(Math.PI * u), Math.sin(Math.PI * v))));
    }
  }
  const row = columns + 1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = j * row + i, b = a + row, c = a + 1, d = b + 1;
      // Wind so the faces point down and out on both sides of the body.
      if (side > 0) indices.push(a, b, c, c, b, d);
      else indices.push(a, c, b, c, d, b);
    }
  }
  return shellGeometry(positions, zones, shades, indices, seed);
}

/** Catmull-Rom through [t, ry, rz] control points. */
export function sampleProfile(profile, t) {
  let i = 0;
  while (i < profile.length - 2 && t > profile[i + 1][0]) i++;
  const p1 = profile[i], p2 = profile[i + 1];
  const p0 = profile[i - 1] ?? p1, p3 = profile[i + 2] ?? p2;
  const u = clamp((t - p1[0]) / (p2[0] - p1[0]), 0, 1);
  return [1, 2].map(k => {
    const m1 = (p2[k] - p0[k]) * 0.5, m2 = (p3[k] - p1[k]) * 0.5;
    const u2 = u * u, u3 = u2 * u;
    return Math.max(0, (2 * u3 - 3 * u2 + 1) * p1[k] + (u3 - 2 * u2 + u) * m1
      + (-2 * u3 + 3 * u2) * p2[k] + (u3 - u2) * m2);
  });
}

function capRadius(t, start, end) {
  let r = 1;
  if (start > 0 && t < start) r *= Math.sqrt(Math.max(0, 1 - (1 - t / start) ** 2));
  if (end > 0 && t > 1 - end) r *= Math.sqrt(Math.max(0, 1 - (1 - (1 - t) / end) ** 2));
  return r;
}

/**
 * One tapered limb segment running along +X with +Y up.
 * zone(t, up) returns [belly, tip, accent, part]; `up` is -1 underneath and 1 on top.
 */
export function segment({
  length, profile, bend = () => 0, sides = 24, rings = 30, zone, square = 0.9, ridge = 0,
  capStart = 0.06, capEnd = 0.06, seed = [0, 0, 0], shade = () => 1,
}) {
  const positions = [], zones = [], shades = [], indices = [];
  for (let i = 0; i <= rings; i++) {
    const u = i / rings;
    const t = lerp(u, 0.5 - 0.5 * Math.cos(Math.PI * u), 0.75);
    const [ry, rz] = sampleProfile(profile, t);
    const round = capRadius(t, capStart, capEnd);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const sy = Math.sign(s) * Math.abs(s) ** square;
      const cz = Math.sign(c) * Math.abs(c) ** square;
      const keel = 1 + ridge * Math.max(0, s) ** 8;
      positions.push(t * length, bend(t) + sy * ry * round * keel, cz * rz * round);
      zones.push(...zone(t, s));
      shades.push(shade(t, s));
    }
  }
  const row = sides + 1;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * row + j, b = a + row, c = a + 1, d = b + 1;
      indices.push(a, b, c, c, b, d);
    }
  }
  const geometry = shellGeometry(positions, zones, shades, indices, seed);

  // Close the shading seam where the tube wraps, and give the pointed ends clean normals.
  const normal = geometry.attributes.normal;
  const n = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i <= rings; i++) {
    const a = i * row, b = a + sides;
    n.fromBufferAttribute(normal, a).add(m.fromBufferAttribute(normal, b)).normalize();
    normal.setXYZ(a, n.x, n.y, n.z);
    normal.setXYZ(b, n.x, n.y, n.z);
  }
  for (let j = 0; j <= sides; j++) {
    if (capStart > 0) normal.setXYZ(j, -1, 0, 0);
    if (capEnd > 0) normal.setXYZ(rings * row + j, 1, 0, 0);
  }
  return geometry;
}

const X_AXIS = new THREE.Vector3(1, 0, 0);

/** A tapered spine or tooth pointing from `at` along `dir`. */
export function spine(at, dir, length, radius, zoneValue, seed) {
  const geometry = segment({
    length,
    profile: [[0, radius, radius], [0.45, radius * 0.66, radius * 0.66], [1, radius * 0.06, radius * 0.06]],
    sides: 8, rings: 8, capStart: 0, capEnd: 0.08, square: 1, seed,
    zone: t => [zoneValue[0], Math.max(zoneValue[1], smoothstep(0.45, 1, t) * 0.55), zoneValue[2], zoneValue[3]],
  });
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(X_AXIS, dir.clone().normalize()));
  geometry.translate(at.x, at.y, at.z);
  return geometry;
}

export function mergeShell(list) {
  const out = new THREE.BufferGeometry();
  const names = ['position', 'normal', 'zone', 'shade', 'seed'];
  for (const name of names) {
    const size = list[0].attributes[name].itemSize;
    const array = new Float32Array(list.reduce((sum, g) => sum + g.attributes[name].array.length, 0));
    let offset = 0;
    for (const g of list) {
      array.set(g.attributes[name].array, offset);
      offset += g.attributes[name].array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(array, size));
  }
  const indices = [];
  let base = 0;
  for (const g of list) {
    for (const index of g.index.array) indices.push(index + base);
    base += g.attributes.position.count;
  }
  out.setIndex(indices);
  list.forEach(g => g.dispose());
  return out;
}

/** Bristles (setae) as thin three-sided spikes: [{at, dir, length, radius}]. */
export function hairGeometry(hairs) {
  const positions = [];
  const side = new THREE.Vector3(), other = new THREE.Vector3(), tip = new THREE.Vector3();
  for (const { at, dir, length, radius } of hairs) {
    const d = dir.clone().normalize();
    side.set(0, 1, 0).cross(d);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0).cross(d);
    side.normalize();
    other.crossVectors(d, side);
    tip.copy(at).addScaledVector(d, length);
    const base = [0, 1, 2].map(k => {
      const a = (k / 3) * Math.PI * 2;
      return at.clone().addScaledVector(side, Math.cos(a) * radius).addScaledVector(other, Math.sin(a) * radius);
    });
    for (let k = 0; k < 3; k++) {
      const p = base[k], q = base[(k + 1) % 3];
      positions.push(p.x, p.y, p.z, q.x, q.y, q.z, tip.x, tip.y, tip.z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Right half of the carapace outline (x, z), front centre to rear centre.
// The points that stick out are the frontal lobes and five side teeth of a shore crab.
const HALF_OUTLINE = [
  [0, 0.705], [0.055, 0.668], [0.15, 0.697], [0.215, 0.645], [0.265, 0.59], [0.345, 0.566], [0.43, 0.59],
  [0.505, 0.668], [0.548, 0.594], [0.668, 0.604], [0.682, 0.528], [0.81, 0.505], [0.806, 0.43],
  [0.928, 0.372], [0.905, 0.292], [1.02, 0.175], [0.955, 0.102], [0.885, -0.078], [0.765, -0.3],
  [0.605, -0.495], [0.48, -0.595], [0.38, -0.632], [0.2, -0.655], [0, -0.665],
];

function smoothLoop(points, passes) {
  let loop = points;
  for (let p = 0; p < passes; p++) {
    const n = loop.length;
    loop = loop.map((point, i) => {
      const a = loop[(i + n - 1) % n], b = loop[(i + 1) % n];
      return [(a[0] + 2 * point[0] + b[0]) / 4, (a[1] + 2 * point[1] + b[1]) / 4];
    });
  }
  return loop;
}

function carapaceOutline() {
  const half = [];
  for (let i = 0; i < HALF_OUTLINE.length - 1; i++) {
    const [ax, az] = HALF_OUTLINE[i], [bx, bz] = HALF_OUTLINE[i + 1];
    const steps = Math.max(3, Math.round(Math.hypot(bx - ax, bz - az) / 0.017));
    for (let k = 0; k < steps; k++) half.push([lerp(ax, bx, k / steps), lerp(az, bz, k / steps)]);
  }
  half.push(HALF_OUTLINE.at(-1));
  const loop = half.slice();
  for (let i = half.length - 2; i > 0; i--) loop.push([-half[i][0], half[i][1]]);
  return { detailed: smoothLoop(loop, 1), smooth: smoothLoop(loop, 90) };
}

const GROOVES = [
  [[0.8, 0.29], [0.56, 0.2], [0.38, 0.055], [0.21, -0.015], [0, 0.015]],
  [[0.19, -0.01], [0.235, -0.17], [0.175, -0.31], [0.28, -0.47]],
  [[0, 0.68], [0, 0.44]],
  [[0.5, 0.42], [0.36, 0.2]],
];

function distanceToPolyline(x, z, line) {
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/** Height of the top shell at (x, z); s is 0 at the centre and 1 on the rim. */
function dorsal(x, z, s) {
  const ax = Math.abs(x);
  const dome = 0.35 * Math.max(0, 1 - s ** 2.4) ** 0.62;
  let y = dome * (1 - 0.36 * smoothstep(0.1, 0.68, z)) * (1 - 0.16 * smoothstep(-0.2, -0.65, z));
  const fade = 1 - s ** 5;
  const lump = (cx, cz, rx, rz) => Math.exp(-(((ax - cx) / rx) ** 2 + ((z - cz) / rz) ** 2));
  y += fade * (0.05 * lump(0.14, 0.2, 0.13, 0.13) + 0.055 * lump(0, -0.13, 0.13, 0.12)
    + 0.055 * lump(0.52, -0.1, 0.22, 0.22) + 0.038 * lump(0.47, 0.29, 0.15, 0.12)
    + 0.026 * lump(0, -0.45, 0.16, 0.1) + 0.028 * lump(0.11, 0.48, 0.07, 0.07));
  let groove = 0;
  for (const line of GROOVES) groove = Math.max(groove, Math.exp(-((distanceToPolyline(ax, z, line) / 0.03) ** 2)));
  y -= fade * 0.026 * groove;
  y += 0.016 * Math.exp(-(((s - 0.95) / 0.028) ** 2)) * smoothstep(-0.15, 0.2, z);
  y += fade * 0.03 * (fbm(ax * 7, z * 7, 3.1, 3) - 0.5);
  // Little tubercles, thicker toward the front edges.
  const bumps = Math.max(0, fbm(ax * 17, z * 17, 8.4, 2) - 0.56);
  y += bumps * 0.07 * (0.35 + 0.65 * smoothstep(0.4, 0.9, s)) * (1 - s ** 12);
  return { y, groove: groove * fade };
}

function ventral(x, z, s) {
  const ax = Math.abs(x);
  let y = -0.19 * Math.max(0, 1 - s ** 2.6) ** 0.55 * (1 - 0.3 * smoothstep(0.25, 0.7, z));
  // Sutures between the plates of the breast.
  const lines = [0.27, 0.12, -0.04, -0.2];
  let groove = Math.exp(-((ax / 0.016) ** 2));
  for (const offset of lines) {
    groove = Math.max(groove, Math.exp(-(((z - offset + ax * 0.22) / 0.016) ** 2)) * smoothstep(0.62, 0.45, ax));
  }
  y -= 0.085 * Math.exp(-((ax / 0.28) ** 2) - ((z - 0.5) / 0.16) ** 2) * (1 - s ** 8);
  y += 0.012 * groove * (1 - s ** 8); // fade out so both sheets still meet at the rim
  return { y, groove };
}

export function carapaceGeometry() {
  const { detailed, smooth } = carapaceOutline();
  const around = detailed.length, rings = 76;

  function sheet(isTop) {
    const positions = [], zones = [], shades = [], indices = [];
    for (let k = 0; k <= rings; k++) {
      const s = Math.sin((k / rings) * Math.PI / 2);
      const w = smoothstep(0.7, 1, s);
      for (let i = 0; i < around; i++) {
        const x = s * lerp(smooth[i][0] * 1.015, detailed[i][0], w);
        const z = s * lerp(smooth[i][1] * 1.015, detailed[i][1], w);
        if (isTop) {
          const { y, groove } = dorsal(x, z, s);
          positions.push(x, y, z);
          const orbit = Math.exp(-((((Math.abs(x) - 0.34) / 0.1) ** 2) + (((z - 0.55) / 0.07) ** 2)));
          zones.push(0.8 * smoothstep(0.972, 1, s), 0, 0.38 * smoothstep(0.9, 0.99, s) * smoothstep(-0.2, 0.3, z), 0);
          shades.push((1 - 0.42 * groove) * (1 - 0.4 * orbit));
        } else {
          const { y, groove } = ventral(x, z, s);
          positions.push(x, y, z);
          zones.push(1 - 0.55 * smoothstep(0.7, 1, s), 0, 0.3 * smoothstep(0.88, 1, s), 0);
          // The shadowed frame around the mouth.
          const edge = Math.hypot(Math.max(Math.abs(x) - 0.13, 0), Math.max(Math.abs(z - 0.55) - 0.1, 0)) - 0.035;
          shades.push((1 - 0.3 * groove) * (1 - 0.55 * Math.exp(-((edge / 0.017) ** 2))));
        }
      }
    }
    for (let k = 0; k < rings; k++) {
      for (let i = 0; i < around; i++) {
        const a = k * around + i, b = a + around;
        const c = k * around + ((i + 1) % around), d = c + around;
        if (isTop) indices.push(a, b, c, c, b, d);
        else indices.push(a, c, b, c, d, b);
      }
    }
    const geometry = shellGeometry(positions, zones, shades, indices, [0, 0, 0]);
    // The innermost ring collapses to a point; point its normals straight out.
    const normal = geometry.attributes.normal;
    for (let i = 0; i < around; i++) normal.setXYZ(i, 0, isTop ? 1 : -1, 0);
    return geometry;
  }

  return { top: sheet(true), bottom: sheet(false), outline: detailed, dorsal, ventral };
}
