import { Vector3, Quaternion, Euler } from '../vendor/three.module.min.js';
import { random, TAU, clamp, lerp, smooth } from './math.js';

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

// Use exactly the same seats for the handoff and the settled cache.
export function poseStored(o, c, slot) {
  const side = slot === 0 ? -0.1 : slot === 1 ? 0.108 : 0.02;
  o.position.set(
    c.x + 0.033 * sin(c.a) + side * cos(c.a),
    c.y + (slot === 2 ? 0.059 : -0.137),
    c.z - 0.033 * cos(c.a) + side * sin(c.a)
  );
  o.rotation.set(0.52, Math.PI - c.a, 0.61 * sin(slot * 3 + 0.4), 'YXZ');
  o.scale.set(0.79, 0.77, 0.79);
  o.updateMatrix();
}

const bite = new Quaternion().setFromEuler(new Euler(-0.27, 0.1, -1.18, 'YXZ'));
const palm = new Vector3();
export function poseCarried(o, run, squirrel, index) {
  const { dig, cache, carried, stashCount } = run;
  const placing = squirrel.placing && index < stashCount;
  // Stagger the shells. Keep a remaining nut in the mouth if the last
  // slot filled before the whole pouch could be emptied.
  const phase = dig - index * 0.115;
  let take = 1;
  if (index > 0) take = placing ? smooth(0.18, 0.35, phase) : smooth(0.77, 1, dig);
  else if (carried === 1) take = smooth(1, 0.79, run.p.reach);
  if (!take) return false;
  o.position.copy(squirrel.mouth);
  o.quaternion.setFromRotationMatrix(squirrel.cranium).premultiply(squirrel.object.quaternion).multiply(bite);
  o.scale.setScalar(0.52 * take);
  if (placing) {
    o.position.lerp(squirrel.placing.palm, smooth(0.22, 0.44, phase));
    const push = smooth(0.43, 0.74, phase);
    if (push) {
      palm.copy(o.position);
      turn.copy(o.quaternion);
      poseStored(o, cache, cache.count + index);
      // The tree is also accessible from the far side. In that case
      // tuck the nut under the bark by the paw, then into the recess.
      const deep = smooth(0.59, 0.87, palm.distanceTo(o.position));
      const arch = 4 * push * (1 - push);
      o.position.lerp(palm, 1 - push);
      o.position.y += arch * 0.108;
      o.position.x += sin(cache.a) * 0.073 * arch;
      o.position.z -= cos(cache.a) * 0.073 * arch;
      o.quaternion.slerp(turn, 1 - push);
      o.scale.lerp(axis.setScalar(0.52), 1 - push);
      const visible = 1 - deep * smooth(0, 0.18, push) * smooth(1, 0.82, push);
      if (visible < 0.001) return false;
      o.scale.multiplyScalar(visible);
    }
  }
  o.updateMatrix();
  return true;
}
