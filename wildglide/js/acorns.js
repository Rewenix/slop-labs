import { Vector3, Quaternion } from '../vendor/three.module.min.js';
import { random, TAU, clamp, lerp } from './math.js';

const { cos, sin, sqrt } = Math;
const up = new Vector3(0, 1, 0);
const v = (p) => new Vector3(p.x, p.y, p.z);
export const attachment = 0.26;
function touchesChild(b, p, radius) {
  for (const child of b.children) {
    for (let i = 1; i < child.points.length; i++) {
      const a = child.points[i - 1],
        c = child.points[i];
      const delta = v(c).sub(a);
      const k = clamp(delta.dot(v(p).sub(a)) / delta.lengthSq(), 0, 1);
      if (v(a).addScaledVector(delta, k).distanceTo(p) < radius + lerp(a.r, c.r, k)) return true;
    }
  }
  return false;
}

// Keep the harvest point on the accessible bark. The seed itself hangs
// beside it on a slender spur, free of the bark and of the running surface.
function attach(n, at, rnd) {
  const b = n.branch;
  const p = at(b, n.u);
  const ahead = v(at(b, n.u + 0.02)).sub(at(b, n.u - 0.02));
  ahead.y = 0;
  ahead.normalize();
  const sign = n.u < 0.7 ? -1 : 1;
  const out = ahead.clone().cross(up).multiplyScalar(sign);
  const distance = p.r + (b.perch ? rnd.r(0.37, 0.432) : rnd.r(0.295, 0.392));
  const offset = b.perch ? rnd.r(-0.011, 0.043) - 0.824 * p.r : rnd.r(-0.02, 0.11) - 0.67 * p.r;
  n.fruit = v(n).addScaledVector(out, distance).addScaledVector(up, offset);
  // Lift a few crowded clusters clear of a rigid side fork.
  for (let i = 0; i < 11 && touchesChild(b, n.fruit, 0.206 * n.size); i++) n.fruit.y += 0.068;
  n.axis = up
    .clone()
    .addScaledVector(ahead, rnd.r(-0.15, 0.15))
    .addScaledVector(out, rnd.r(-0.16, -0.07))
    .normalize();
  const tip = v(n.fruit).addScaledVector(n.axis, attachment * n.size);
  const start = Math.min(0.98, n.u + (0.495 + 0.126 * sin(2.49 + n.id * 2.7)) / b.l);
  const root = at(b, start);
  const from = v(root)
    .addScaledVector(out, root.r * 0.62)
    .addScaledVector(up, root.r * 0.34);
  n.stem = { from, tip, out, ahead, start };
}

// Tilt the fallen nuts into the slope. The bridge, pier and lookout
// pickups are on paving or planks 1 cm below their gameplay coordinates.
function settle(n, height) {
  const deck = n.deck;
  const y = deck ? n.y - 0.01 : height(n.x, n.z);
  const normal = deck
    ? up.clone()
    : new Vector3(
        height(n.x - 0.11, n.z) - height(n.x + 0.11, n.z),
        0.22,
        height(n.x, n.z - 0.11) - height(n.x, n.z + 0.11)
      ).normalize();
  const dir = new Vector3(cos(n.roll), 0, sin(n.roll));
  dir.addScaledVector(normal, -normal.dot(dir)).normalize();
  n.axis = dir.multiplyScalar(sqrt(1 - n.tilt * n.tilt)).addScaledVector(normal, n.tilt);
  n.normal = normal;
  n.floor = y;
  n.fruit = new Vector3(n.x, y + (0.128 * n.size) / normal.y, n.z);
}

export function placeAcorns(w, at) {
  // Independent placement stream so a change to the stalks never moves
  // a tree, a rock, a hollow or a pickup point.
  const rnd = random(w.map.seed ^ 0x84baf1);
  for (const n of w.nuts) {
    n.size = rnd.r(0.94, 1.08);
    n.roll = rnd() * TAU;
    if (n.branch) attach(n, at, rnd);
    else {
      n.tilt = rnd.r(-0.04, 0.28);
      settle(n, w.height);
    }
  }
}

// Match the two triangles of each visible near-terrain cell. On a slope
// the analytical height can be off by half a shell on the coarser mesh.
export function fitToSoil(w, low) {
  const edge = 168 / (low ? 192 : 240);
  const cell = (x) => Math.floor(x / edge) * edge;
  const floor = (x, z) => {
    const a = cell(x),
      b = cell(z);
    const u = (x - a) / edge,
      v = (z - b) / edge;
    const lo = w.height(a, b + edge),
      hi = w.height(a + edge, b);
    return u + v <= 1
      ? w.height(a, b) * (1 - u - v) + hi * u + lo * v
      : w.height(a + edge, b + edge) * (u + v - 1) + lo * (1 - u) + hi * (1 - v);
  };
  for (const n of w.nuts) if (!n.branch && !n.deck) settle(n, floor);
}

const axis = new Vector3(),
  turn = new Quaternion();
export function poseAcorn(o, n, t) {
  axis.copy(n.axis);
  if (n.stem) {
    // Pivot about the attachment. No point of the stalk separates from
    // the shoot, even as the fruit shifts in the wind.
    const drift = 0.031 * sin(2.42 * t + n.id) + 0.018 * cos(1.71 * t + 1.36 * n.id);
    axis.addScaledVector(n.stem.out, drift).normalize();
    o.position.copy(n.stem.tip).addScaledVector(axis, -attachment * n.size);
  } else o.position.copy(n.fruit);
  o.quaternion.setFromUnitVectors(up, axis).multiply(turn.setFromAxisAngle(up, n.roll));
  o.scale.setScalar(n.size);
  o.updateMatrix();
}
