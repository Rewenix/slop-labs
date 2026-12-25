import { Matrix4, Quaternion, Vector3 } from '../vendor/three.module.min.js';
import { clamp, lerp } from './math.js';
import { arcAt, around, branchFrame, lengthOf, nearestArc, tipLimit } from './wood.js';

const { abs, min, max, sin, cos } = Math;
const v = () => new Vector3();
const basis = new Matrix4();
const rotation = (f) =>
  new Quaternion().setFromRotationMatrix(basis.makeBasis(f.right, f.normal, f.forward.clone().negate()));

export function nearestFork(p, previous) {
  if (p.mode !== 'cling' || p.returning || p.mount) return null;
  const b = p.branch;
  if (b.parent) {
    if (p.along > lengthOf(b) * 0.69 && p.along > 1.23) return null;
    return { fork: true, limb: b.parent, back: true };
  }
  const gaze = new Vector3(sin(p.yaw) * cos(p.pitch), sin(p.pitch), -cos(p.yaw) * cos(p.pitch));
  let best = null,
    score = Infinity;
  for (const limb of b.children || []) {
    const s = arcAt(b, limb.u);
    const distance = abs(p.along - s),
      offered = previous?.limb === limb;
    if (distance > (offered ? 1.17 : 0.96)) continue;
    const elbow = limb.points[1],
      dir = v().subVectors(elbow, p);
    const reach = dir.length();
    const facing = dir.normalize().dot(gaze);
    const cost = distance + 0.24 * reach - 0.68 * facing - (offered ? 0.12 : 0);
    if (cost < score) {
      best = { fork: true, limb };
      score = cost;
    }
  }
  return best;
}

// A fork is a junction of two surfaces. Carry the head and shoulders
// over the outside of that joint, sampling the same solid capsules that
// stop a gliding squirrel. Both endpoints remain proper gripping poses.
export function forkPath(p, limb, minAlong, dir, wood, valid) {
  const start = p.frame;
  const torso = start.point.clone().addScaledVector(start.normal, 0.26);
  const maxAlong = max(minAlong, tipLimit(limb));
  const along = clamp(nearestArc(limb, torso), minAlong, maxAlong);
  const initial = rotation(start);
  const options = [];
  for (const shift of [0, 0.19, -0.19, 0.43, -0.43]) {
    const s = along + shift;
    if (s < minAlong || s > maxAlong) continue;
    const base = branchFrame(limb, s);
    const toward = torso.clone().sub(base.center);
    const a = around(base, toward.x, toward.y, toward.z);
    for (const delta of [0, 0.36, -0.36, 0.74, -0.74, 1.15, -1.15, 1.56, -1.56]) {
      const end = branchFrame(limb, s, a + delta, dir);
      if (start.normal.dot(end.normal) < -0.55 || !valid(end)) continue;
      const turn = rotation(end);
      const cost = end.point.distanceTo(start.point) + 0.24 * turn.angleTo(initial) + abs(shift) * 0.18;
      options.push({ cost, turn, end, along: s, angle: a + delta });
    }
  }
  for (const candidate of options.sort((a, b) => a.cost - b.cost)) {
    const { turn, end } = candidate;
    const path = [];
    let length = 0;
    for (let i = 0; i <= 36; i++) {
      const f = i / 36,
        rot = initial.clone().slerp(turn, f);
      const normal = new Vector3(0, 1, 0).applyQuaternion(rot);
      const point = v().lerpVectors(start.point, end.point, f).addScaledVector(normal, 0.015);
      let blocked = false;
      for (let j = 0; j < 7; j++) {
        const hit = wood.contact(point, { axis: normal, low: 0.138, high: 0.35, radius: 0.146 });
        if (!hit) break;
        const facing = normal.x * hit.nx + normal.y * hit.ny + normal.z * hit.nz;
        if ((hit.limb === limb || hit.limb === p.branch) && facing > 0.57 && hit.gap > -0.045) break;
        if (!i || i === 36 || j === 6) {
          blocked = true;
          break;
        }
        const k = 0.004 - hit.gap;
        point.x += hit.nx * k;
        point.y += hit.ny * k;
        point.z += hit.nz * k;
      }
      if (blocked) break;
      const step = i ? point.distanceTo(path.at(-1)) : 0;
      if (step > 0.107) break;
      length += step;
      path.push(point);
    }
    if (path.length !== 37 || length > 1.85) continue;
    return {
      fork: true,
      limb,
      path,
      initial,
      turn,
      end,
      dir,
      along: candidate.along,
      angle: candidate.angle,
      source: p.branch,
      sourceAlong: p.along,
      sourceOrbit: p.orbit,
      sourceDir: p.direction,
      r: start.radius,
      yaw: p.lookYaw,
      pitch: p.lookPitch,
      autoLook: true,
      elapsed: 0,
      fraction: 0,
      duration: min(0.72, 0.19 + 0.128 * initial.angleTo(turn) + 0.186 * length),
    };
  }
  return null;
}

export function forkPose(m, u) {
  m.fraction = u;
  const rot = m.initial.clone().slerp(m.turn, u);
  const normal = new Vector3(0, 1, 0).applyQuaternion(rot);
  const at = u * (m.path.length - 1),
    i = min(m.path.length - 2, Math.floor(at));
  const point = v()
    .lerpVectors(m.path[i], m.path[i + 1], at - i)
    .addScaledVector(normal, -0.015);
  const radius = lerp(m.r, m.end.radius, u);
  const center = point.clone().addScaledVector(normal, -radius);
  return {
    point,
    normal,
    radius,
    center,
    forward: new Vector3(0, 0, -1).applyQuaternion(rot),
    right: new Vector3(1, 0, 0).applyQuaternion(rot),
  };
}
