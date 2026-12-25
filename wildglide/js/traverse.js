import { Detour } from './detour.js';
import { forkPath, forkPose } from './forks.js';
import { Vector3, Quaternion, Euler } from '../vendor/three.module.min.js';
import { clamp, lerp, damp, smooth, wrap, flat } from './math.js';
import { trunkAt } from './forests.js';
import {
  arcAt,
  lengthOf,
  tipLimit,
  branchFrame,
  nearestArc,
  around,
  woodIndex,
  stepHeight,
  surfaceRotation,
} from './wood.js';

const { abs, atan2, asin, cos, sin, hypot, min, max, sign, PI } = Math;
const WORLD_UP = new Vector3(0, 1, 0);
const neck = 0.35;
const pad = 0.015;
const upper = 0.65;
// At a crowded fork the upright head and the lowered paws can have
// different clearances. Allow a short step within the squirrel's stance.
const footwork = [0, 0.052, -0.052, 0.106, -0.106, 0.167, -0.167, 0.226, -0.226];
const from = (p) => new Vector3(p.x, p.y, p.z);
const eye = (p) => from(p).addScaledVector(WORLD_UP, 0.52);
const bearing = (p, q) => atan2(q.x - p.x, p.z - q.z);

export function gripAction(p, limb, atCache = false) {
  if (p.mount) return '';
  if (p.mode === 'branch') return 'Grip';
  if (p.mode === 'climb' && limb) return atCache ? 'Fork' : 'Walk';
  if (p.mode === 'cling') {
    if (p.returning) return 'Stop';
    return abs(wrap(p.orbit)) < upper ? 'Walk' : 'Top';
  }
  return '';
}

export function cameraPoint(p) {
  if (p.mount?.eye) return p.mount.eye.clone();
  if (p.mode === 'cling') return from(p).addScaledVector(p.frame.normal, neck);
  const pos = eye(p);
  pos.y = p.smoothY;
  return pos;
}

// Mouse movement is relative to the head, not the horizon. Reconstruct the
// world view from two rotations in this branch's local body frame. This also
// gives the flight controls a world bearing for a leap from either side.
function orient(p) {
  const f = p.frame;
  const x = sin(p.lookYaw),
    z = cos(p.lookYaw),
    y = sin(p.lookPitch),
    c = cos(p.lookPitch);
  const horizontal = f.forward.clone().multiplyScalar(z).addScaledVector(f.right, x);
  const gaze = horizontal.clone().multiplyScalar(c).addScaledVector(f.normal, y);
  const rightY = f.right.y * z - f.forward.y * x;
  const upY = f.normal.y * c - horizontal.y * y;
  p.yaw += wrap(atan2(gaze.x, -gaze.z) - p.yaw);
  p.pitch = asin(clamp(gaze.y, -1, 1));
  p.roll = atan2(rightY, upY);
}

function rootLimit(limb) {
  if (limb.parent)
    return min(lengthOf(limb) * 0.54, branchFrame(limb.parent, arcAt(limb.parent, limb.u)).radius + 0.44);
  const r = trunkAt(limb.tree, limb.h).r;
  return min(lengthOf(limb) * 0.54, r + 0.52);
}

function foot(frame) {
  return frame.point.clone().addScaledVector(frame.normal, pad);
}

function place(p, q) {
  p.x = q.x;
  p.y = q.y;
  p.z = q.z;
}

function gripState(p, frame) {
  p.frame = frame;
  place(p, foot(frame));
  orient(p);
}

export class Traverse {
  constructor(move) {
    this.move = move;
    this.detour = new Detour();
    this.inStride = false;
    this.p = move.p;
    this.wood = woodIndex(move.w);
  }

  look(dx, dy) {
    const p = this.p;
    if (p.mount?.cling) {
      const m = p.mount;
      m.pan += dx;
      m.tilt = clamp(m.tilt + dy, -1.23, 1.49);
      this.aimAlong(m);
      return;
    }
    p.lookYaw = wrap(p.lookYaw + dx);
    p.lookPitch = clamp(p.lookPitch + dy, -1.47, 1.49);
    orient(p);
  }

  // Turn the head as the claws cross the junction. Interpolate the complete
  // orientation so a transfer underneath rolls continuously through 180°.
  // Free look is relative to that moving frame, even during the transfer.
  aimAlong(m) {
    const p = this.p;
    const rot = m.startView.clone().slerp(m.endView, m.fraction);
    rot.multiply(new Quaternion().setFromEuler(new Euler(m.tilt - 0.24 * m.fraction, -m.pan, 0, 'YXZ')));
    const a = new Euler().setFromQuaternion(rot, 'YXZ');
    p.yaw += wrap(-a.y - p.yaw);
    p.pitch = a.x;
    p.roll = a.z;
  }

  toggle(reach, atCache = false) {
    const p = this.p;
    if (p.mount) return;
    if (p.mode === 'branch') {
      const b = p.support;
      const along = nearestArc(b, p);
      const frame = branchFrame(b, along);
      // Crouch on the same side of the crown as the feet, including near
      // its lip. Free look survives the change of posture.
      const offset = from(p).sub(frame.center).dot(frame.right);
      const angle = clamp(atan2(offset, max(frame.radius, 0.2)), -0.52, 0.52);
      if (!footwork.some((ds) => this.grip(b, along + ds, angle, 'walk'))) this.move.emit('blocked');
    } else if (p.mode === 'cling') {
      if (p.returning) {
        p.returning = false;
        return;
      }
      if (abs(wrap(p.orbit)) < upper) {
        if (!this.stand()) this.move.emit('blocked');
      } else {
        p.returning = true;
        p.returnTime = 0;
      }
    } else if (p.mode === 'climb') {
      const limb = reach || this.move.nearbyLimb();
      if (limb && !this.mount(limb, atCache)) this.move.emit('blocked');
    }
  }

  // Plan the short reach around the fork in cylindrical coordinates. In
  // particular, going from below to above must go around the bark. Keep
  // both the body and the eye on this side of any adjacent solid wood.
  mount({ limb: b, u }, cling) {
    const p = this.p,
      t = p.tree;
    const start = from(p),
      torso = from(p).addScaledVector(WORLD_UP, 0.31);
    // Take the nearest clear handhold just beyond the shoulder. The
    // upright shortcut needs the wider foothold farther along the branch.
    const minS = rootLimit(b),
      maxS = tipLimit(b),
      s0 = nearestArc(b, torso),
      walkAt = arcAt(b, u),
      s1 = cling ? clamp(s0 + 0.225, minS, maxS) : walkAt;
    const f0 = branchFrame(b, s0),
      dir = torso.clone().sub(f0.center);
    const a0 = around(f0, dir.x, dir.y, dir.z);
    const d0 = dir.length();
    const offset = dir.sub(branchFrame(b, s0, a0).normal.multiplyScalar(d0));
    const angles = cling ? [a0, a0 + 0.29, a0 - 0.29, a0 + 0.61, a0 - 0.61, a0 + 0.9, a0 - 0.9] : [0];
    const offsets = [0, 0.16, -0.16, 0.33, -0.33, 0.5, 0.68, 0.85, 1.08, 1.37, 1.7];
    const holds = new Set(offsets.map((ds) => clamp(s1 + ds, minS, maxS)));
    holds
      .add(clamp(s0, minS, maxS))
      .add(minS)
      .add(clamp(walkAt, minS, maxS));
    for (const along of holds) {
      for (const angle of angles) {
        const f1 = branchFrame(b, along, angle);
        if (!this.validFrame(b, f1)) continue;
        const dest = cling
          ? f1.point
              .clone()
              .addScaledVector(f1.normal, 0.214 + 0.213 * abs(f1.normal.y))
              .addScaledVector(WORLD_UP, -0.31)
          : f1.center.clone().addScaledVector(WORLD_UP, 0.93 * f1.radius);
        if (this.wood.contact(dest, { ignore: b })) continue;
        const turn = wrap(angle - a0),
          path = [{ point: start, d: 0 }];
        let length = 0;
        for (let i = 1; i <= 60; i++) {
          const v = i / 60;
          const f = branchFrame(b, lerp(s0, along, v), a0 + turn * v);
          const r = f.radius + 0.24 + 0.2 * abs(f.normal.y);
          const q = f.center
            .clone()
            .addScaledVector(f.normal, lerp(d0, r, v))
            .addScaledVector(offset, 1 - v)
            .addScaledVector(WORLD_UP, -0.31);
          q.lerp(dest, smooth(0.74, 1, v));
          // Project a reach out of the trunk and any other fork. Reject
          // paths with a discontinuity instead of moving through a branch.
          for (let j = 0; j < 8; j++) {
            const c = trunkAt(t, q.y - t.y),
              dist = flat(q, c);
            if (dist < c.r + 0.24) {
              const k = (c.r + 0.24) / max(0.001, dist);
              q.x = c.x + (q.x - c.x) * k;
              q.z = c.z + (q.z - c.z) * k;
            }
            const hit = this.wood.contact(q);
            if (!hit) break;
            const k = 0.003 - hit.gap;
            q.x += k * hit.nx;
            q.y += k * hit.ny;
            q.z += k * hit.nz;
          }
          const step = q.distanceTo(path.at(-1).point);
          if (step > 0.174 || this.wood.contact(q, { ignore: b, radius: 0.15 })) break;
          path.push({ point: q, d: (length += step) });
        }
        if (path.length !== 61 || path.at(-1).point.distanceTo(dest) > 0.095) continue;
        const aim = wrap(atan2(f1.forward.x, -f1.forward.z) - p.yaw);
        const slope = asin(clamp(f1.forward.y, -1, 1));
        p.mount = {
          limb: b,
          path,
          length,
          cling,
          along,
          angle,
          aim,
          yaw: p.yaw,
          pitch: p.pitch,
          slope: clamp(slope - 0.238, -0.43, 0.17),
          autoLook: true,
          elapsed: 0,
          fraction: 0,
          duration: 0.32 + 0.086 * abs(aim) + 0.083 * length,
        };
        if (cling) {
          const m = p.mount;
          m.startH = p.h;
          m.startTheta = p.theta;
          m.lead = (f1.point.x - start.x) * cos(p.theta) + (f1.point.z - start.z) * sin(p.theta) > 0 ? -1 : 1;
          m.startView = new Quaternion().setFromEuler(new Euler(p.pitch, -p.yaw, p.roll, 'YXZ'));
          m.endView = surfaceRotation(f1);
          m.duration = max(m.duration, 0.22 + 0.157 * m.startView.angleTo(m.endView) + 0.067 * length);
          m.pan = m.tilt = 0;
          m.eye = eye(start);
          m.offset = foot(f1)
            .addScaledVector(f1.normal, neck)
            .sub(eye(path.at(-1).point));
        }
        p.orbitSpeed = p.climbSpeed = p.assist = 0;
        this.move.emit('perch');
        return true;
      }
    }
    return false;
  }

  stepOntoBranch(dt) {
    const p = this.p,
      m = p.mount;
    m.elapsed += dt;
    const u = smooth(0, m.duration, m.elapsed);
    m.fraction = u;
    if (m.fork) {
      if (m.autoLook) {
        p.lookYaw = m.yaw * (1 - u);
        p.lookPitch = lerp(m.pitch, -0.24, u);
      }
      const last = p.y;
      gripState(p, forkPose(m, u));
      p.vy = (p.y - last) / dt;
      if (u === 1) {
        p.branch = p.support = m.limb;
        p.along = m.along;
        p.orbit = m.angle;
        p.direction = m.dir;
        p.mount = null;
        p.treeTime = 0.12;
        p.vy = 0;
        this.inStride = false;
        this.detour.goal = null;
      }
      return;
    }
    const d = u * m.length;
    const path = m.path;
    let i = 1;
    while (i < path.length - 1 && path[i].d < d) i++;
    const a = path[i - 1],
      b = path[i],
      prev = p.y;
    const q = a.point.clone().lerp(b.point, (d - a.d) / max(0.00001, b.d - a.d));
    place(p, q);
    p.h = p.y - p.tree.y;
    const tr = trunkAt(p.tree, p.h);
    p.theta = bearing(tr, p);
    p.vy = (p.y - prev) / dt;
    p.bank = damp(p.bank, 0, 9, dt);
    if (m.cling) {
      // Lower the head from its trunk position to the branch surface while
      // there is still forward motion, without a second drop on arrival.
      m.eye.copy(eye(q)).addScaledVector(m.offset, u);
      this.wood.clearEye(m.eye);
      this.aimAlong(m);
    } else if (m.autoLook) {
      p.yaw = m.yaw + m.aim * u;
      p.pitch = lerp(m.pitch, m.slope, u);
    }
    if (u < 1) return;
    p.ignore = p.tree;
    p.grabCooldown = 0.18;
    if (m.cling && this.grip(m.limb, m.along, m.angle, m.autoLook ? 'mount' : 'manual', 1)) return;
    p.mode = 'branch';
    p.tree = p.mount = null;
    p.support = m.limb;
    p.coyote = 0.11;
    p.vx = p.vy = p.vz = p.orbitSpeed = 0;
    p.bounce = 0.037;
    this.move.emit('land', { impact: 0.24, branch: true });
  }

  takeFork(b, dir = 1) {
    const p = this.p;
    const m = forkPath(p, b, rootLimit(b), dir, this.wood, (frame) => this.validFrame(b, frame));
    if (!m) return false;
    p.mount = m;
    p.orbitSpeed = p.climbSpeed = p.alongSpeed = 0;
    p.returning = false;
    this.move.emit('perch');
    return true;
  }

  validFrame(b, frame) {
    const pos = foot(frame),
      n = frame.normal;
    const block = this.wood.contact(pos, { axis: n, low: 0.138, high: neck, radius: 0.146, ignore: b });
    if (block) return false;
    const c = pos.clone().addScaledVector(n, 0.23);
    for (const tree of this.move.w.trees) {
      if (abs(tree.x - c.x) > 4 || abs(tree.z - c.z) > 4 || c.y > tree.y + tree.h) continue;
      const center = trunkAt(tree, c.y - tree.y);
      if (flat(center, c) < center.r + 0.21) return false;
    }
    return true;
  }

  grip(b, along, orbit, source = 'catch', requestedSign = 0) {
    const p = this.p;
    const distance = clamp(along, rootLimit(b), tipLimit(b));
    const base = branchFrame(b, distance, orbit);
    const heading = sin(p.yaw) * base.forward.x - cos(p.yaw) * base.forward.z;
    const dir = requestedSign || (heading < 0 ? -1 : 1);
    let frame = branchFrame(b, distance, orbit, dir);
    if (!this.validFrame(b, frame)) return false;
    if (
      source === 'walk' &&
      !this.wood.clearPath(cameraPoint(p), foot(frame).addScaledVector(frame.normal, neck))
    )
      return false;
    this.detour.goal = null;
    this.inStride = false;
    const sight = new Vector3(sin(p.yaw) * cos(p.pitch), sin(p.pitch), -cos(p.yaw) * cos(p.pitch));
    p.branch = b;
    p.support = b;
    p.tree = null;
    p.mount = null;
    p.mode = 'cling';
    p.along = distance;
    p.orbit = wrap(orbit);
    p.direction = dir;
    p.lookYaw = atan2(sight.dot(frame.right), sight.dot(frame.forward));
    p.lookPitch = asin(clamp(sight.dot(frame.normal), -1, 1));
    if (source === 'manual') {
      p.lookPitch = clamp(p.lookPitch, -1.47, 1.49);
    } else if (source === 'walk') {
      p.lookPitch = clamp(p.lookPitch, -1.45, 1.43);
      if (abs(p.lookPitch) < 0.36) p.lookPitch = lerp(p.lookPitch, -0.27, 0.68);
    } else {
      // A catch often comes from exactly normal to the wood. Angle the
      // head out of the bark so the path along the limb is immediately clear.
      p.lookYaw = source === 'mount' ? 0 : clamp(p.lookYaw, -0.62, 0.62);
      p.lookPitch = source === 'mount' ? -0.24 : clamp(p.lookPitch, -0.38, 0.19);
    }
    p.assist = p.pushTime = p.coyote = p.flight = 0;
    p.orbitSpeed = p.climbSpeed = p.alongSpeed = 0;
    p.vx = p.vy = p.vz = 0;
    p.returning = false;
    p.water = false;
    p.treeTime = 0;
    p.impact = source === 'catch' ? 0.6 : 0.15;
    p.bounce = 0;
    p.bank = 0;
    p.ignoreBranch = null;
    p.branchLock = 0;
    gripState(p, frame);
    if (source === 'catch') this.move.catches++;
    this.move.emit('climb', { caught: source === 'catch', branch: b });
    return true;
  }

  stand() {
    const b = this.p.branch;
    const lo = rootLimit(b),
      hi = tipLimit(b);
    return footwork.some((ds) => this.standAt(clamp(this.p.along + ds, lo, hi)));
  }

  standAt(along) {
    const p = this.p,
      b = p.branch;
    const frame = branchFrame(b, along);
    if (!this.validFrame(b, frame)) return false;
    const target = foot(frame).addScaledVector(frame.normal, 0.084 * (1 - frame.normal.y));
    for (const seg of this.wood.segments(target)) {
      if (seg.limb !== b) continue;
      const y = stepHeight(target, seg);
      if (y > target.y + 0.22) return false;
      target.y = max(target.y, y);
    }
    if (this.wood.contact(target, { low: 0.226, high: 0.516, radius: 0.146 })) return false;
    if (!this.wood.clearPath(cameraPoint(p), eye(target))) return false;
    place(p, target);
    p.mode = 'branch';
    p.support = b;
    p.alongSpeed = p.orbitSpeed = p.climbSpeed = p.vx = p.vy = p.vz = 0;
    p.coyote = 0.11;
    p.branch = null;
    p.frame = null;
    p.returning = false;
    p.smoothY = p.y + 0.52;
    this.move.emit('perch');
    return true;
  }

  // Put the body on the parent surface near a junction. Never pop to the
  // opposite side of the branch or put the camera inside a neighbouring fork.
  backToTree() {
    const p = this.p,
      b = p.branch,
      t = b.tree;
    const torso = from(p).addScaledVector(p.frame.normal, 0.23);
    if (b.parent) {
      return this.takeFork(b.parent, p.direction);
    }
    const h = clamp(torso.y - t.y - 0.31, 0, t.h - 0.64);
    const ceiling = max(t.maxH, min(t.h - 0.64, h + 0.32));
    const c = trunkAt(t, h);
    const theta = bearing(c, torso);
    const options = [];
    for (const dh of [0, 0.16, -0.16, 0.32, -0.32, 0.52, -0.52]) {
      for (const da of [0, 0.14, -0.14, 0.28, -0.28, 0.45, -0.45, 0.64, -0.64]) {
        const hh = clamp(h + dh, 0, ceiling);
        const q = this.trunkPose(t, hh, theta + da);
        if (this.wood.contact(q)) continue;
        const cost = flat(q, p) ** 2 + (q.y + 0.31 - torso.y) ** 2;
        options.push({ cost, q, hh, theta: theta + da });
      }
    }
    if (!options.length) return false;
    const origin = cameraPoint(p);
    const sel = options.sort((a, b) => a.cost - b.cost).find((v) => this.wood.clearPath(origin, eye(v.q)));
    if (!sel) return false;
    place(p, sel.q);
    p.h = sel.hh;
    p.theta = sel.theta;
    p.tree = t;
    p.support = p.branch = p.frame = null;
    p.orbitSpeed = p.alongSpeed = p.climbSpeed = p.vx = p.vy = p.vz = 0;
    p.mode = 'climb';
    p.treeTime = 0;
    p.flightCatch = false;
    p.returning = false;
    p.peek = p.yaw;
    p.assist = 0;
    this.move.emit('climb', { tree: t, caught: false });
    return true;
  }

  crawl(dt, right, forward) {
    const p = this.p,
      b = p.branch;
    p.treeTime += dt;
    if (p.returning && abs(right) > 0.22) p.returning = false;
    // Let the player look behind without reversing mid-stride. Turn the
    // body only on a fresh movement command, keeping the head facing ahead.
    const moving = hypot(forward, right) > 0.1;
    if (moving && !this.inStride && abs(p.lookYaw) > 1.82) {
      p.lookYaw = wrap(p.lookYaw - PI);
      p.direction *= -1;
    }
    this.inStride = moving;
    const easeIn = smooth(0.04, 0.18, p.treeTime);
    const thrust = (p.returning ? 0 : forward) * p.direction * easeIn;
    p.alongSpeed = damp(p.alongSpeed, thrust * 4.85, thrust ? 12 : 19, dt);
    const turn = p.returning ? clamp(-wrap(p.orbit) * 2, -1, 1) : right * p.direction;
    p.orbitSpeed = damp(p.orbitSpeed, turn * 3.48, turn ? 14 : 22, dt);
    const old = p.along,
      prev = p.orbit,
      limit = rootLimit(b),
      tip = tipLimit(b);
    const next = clamp(old + p.alongSpeed * dt, limit, tip);
    const angle = prev + p.orbitSpeed * dt;
    if (thrust < -0.31 && next <= limit + 0.001 && p.treeTime > 0.26 && this.backToTree()) return;
    // Try both tangents separately to slide along the solid side of a fork.
    // Always retain a last valid grip if the space between branches closes.
    const attempt = (s, a) => {
      const f = branchFrame(b, s, a, p.direction);
      if (!this.validFrame(b, f)) return false;
      p.orbit = a;
      p.along = s;
      p.frame = f;
      return true;
    };
    const bypass = this.detour.step(
      dt,
      b,
      old,
      prev,
      thrust,
      turn,
      p.frame.radius + 0.23,
      limit,
      tip,
      (s, a) => this.validFrame(b, branchFrame(b, s, a, p.direction))
    );
    let moved = bypass ? attempt(bypass.s, bypass.a) : attempt(next, angle);
    if (!moved && next !== old) moved = attempt(next, prev);
    if (!moved && angle !== prev) moved = attempt(old, angle);
    if (!moved && abs(thrust) > 0.1 && abs(right) < 0.1) {
      // A thin spur can be rounded by the nearest free quarter turn.
      const nudge = dt * 2.85 * (sin(prev) > 0.001 ? -1 : 1);
      moved = attempt(old, prev + nudge) || attempt(old, prev - nudge);
    }
    if (!moved) {
      p.frame = branchFrame(b, old, prev, p.direction);
    }
    if (p.returning && (p.returnTime += dt) > 2.7) {
      p.returning = false;
      this.move.emit('blocked');
    }
    if (p.along === old) p.alongSpeed = 0;
    if (p.orbit === prev) p.orbitSpeed = 0;
    if (p.returning && abs(wrap(p.orbit)) < 0.055) {
      p.returning = false;
      if (this.stand()) return;
      this.move.emit('blocked');
    }
    const y = p.y;
    gripState(p, p.frame);
    p.vy = (p.y - y) / dt;
    p.climbSpeed = ((p.along - old) * p.direction) / dt;
    p.bank = 0;
  }

  // Release from the current side of the limb. Below the wood, drop into
  // the glide instead of launching vertically through the branch overhead.
  launch() {
    const p = this.p,
      n = p.frame.normal;
    const point = from(p).addScaledVector(n, 0.24);
    p.ignoreBranch = p.branch;
    p.branchLock = 0.38;
    p.vx = sin(p.yaw) * 8.65;
    p.vz = -cos(p.yaw) * 8.65;
    p.vy = lerp(-2.2, 6.85, smooth(-0.86, 0.75, n.y));
    const dot = p.vx * n.x + p.vy * n.y + p.vz * n.z;
    const out = max(0, 3.8 - dot);
    p.vx += n.x * out;
    p.vy += n.y * out;
    p.vz += n.z * out;
    const floor = point.y - 0.28;
    p.x = point.x;
    p.z = point.z;
    p.y = floor;
    if (n.y < -0.12) p.y -= 0.157;
    // A tangent launch eases toward its horizontal velocity, like trunk leaps.
    p.pushYaw = atan2(p.vx, -p.vz);
    p.pushPitch = clamp(p.pitch, -0.8, 0.46);
    p.pushTime = p.pushDuration = 0.24 + abs(wrap(p.pushYaw - p.yaw)) * 0.14;
    p.branch = p.frame = null;
    p.returning = false;
    p.alongSpeed = p.orbitSpeed = p.climbSpeed = 0;
  }

  // Body sweeps retain the old contact when moving away. The intervening
  // samples also protect a narrow twig at maximum dive speed.
  intercept(previous) {
    const p = this.p;
    const dx = p.x - previous.x,
      dy = p.y - previous.y,
      dz = p.z - previous.z;
    const steps = max(1, Math.ceil(hypot(dx, dy, dz) / 0.105));
    const q = { x: p.x, y: p.y, z: p.z };
    const standing = p.mode === 'branch' || p.mode === 'ground';
    const shape = standing ? { low: 0.226, high: 0.516, radius: 0.146 } : {};
    for (let i = 1; i <= steps; i++) {
      q.x = previous.x + (dx * i) / steps;
      q.y = previous.y + (dy * i) / steps;
      q.z = previous.z + (dz * i) / steps;
      const hit = this.wood.contact(q, shape);
      if (!hit) continue;
      const b = hit.limb;
      // The soles can settle on a rising branch. A side impact cannot be
      // resolved by teleporting up to the top of the limb.
      if (standing && hit.ny > 0.18 && hit.height < 0.24 && stepHeight(q, hit.seg) <= q.y + 0.22) continue;
      if (!standing && hit.ny > 0.48 && q.y >= hit.y + hit.r - 0.132 && p.vy <= 0.2) continue;
      const speed = p.vx * hit.nx + p.vy * hit.ny + p.vz * hit.nz;
      const outgoing = p.branchLock > 0 && p.ignoreBranch === b;
      if (outgoing && speed > 0 && i !== steps) continue;
      if (!standing && !outgoing && speed < -0.075 && p.stagger <= 0) {
        const f = branchFrame(b, hit.along);
        const orbit = around(f, hit.nx, hit.ny, hit.nz);
        if (hit.along > rootLimit(b) - 0.26 && this.grip(b, hit.along, orbit)) return;
      }
      place(p, q);
      for (let j = 0; j < 5; j++) {
        const h = j === 0 ? hit : this.wood.contact(p, shape);
        if (!h) break;
        const push = -h.gap + 0.002;
        p.x += h.nx * push;
        p.y += h.ny * push;
        p.z += h.nz * push;
        const vn = min(0, p.vx * h.nx + p.vy * h.ny + p.vz * h.nz);
        p.vx -= h.nx * vn;
        p.vy -= h.ny * vn;
        p.vz -= h.nz * vn;
      }
      break;
    }
  }

  trunkPose(t, h, a) {
    const tr = trunkAt(t, h);
    const x = tr.x + sin(a) * (tr.r + 0.46),
      z = tr.z - cos(a) * (tr.r + 0.46);
    return { x, z, y: t.y + h };
  }

  // Slow or redirect the step before the head or body can enter a side
  // branch. Use the same rule for vertical climbing and deliberate orbits.
  trunkStep(dt, right, fwd, dh, da) {
    const p = this.p,
      t = p.tree;
    const start = p.theta,
      h = p.h;
    // A glide can catch a high bough above the normal launch point.
    // Keep that elevation during the handoff instead of snapping down.
    const ceiling = max(t.maxH, h);
    const target = clamp(h + dh, 0, ceiling);
    const attempt = (height, angle) => {
      const q = this.trunkPose(t, height, angle);
      const obstacle = this.wood.contact(q);
      if (obstacle) return obstacle;
      place(p, q);
      p.h = height;
      p.theta = angle;
      return null;
    };
    const bypass = this.detour.step(
      dt,
      t,
      h,
      start,
      fwd,
      right,
      trunkAt(t, h).r + 0.46,
      0,
      ceiling,
      (s, a) => !this.wood.contact(this.trunkPose(t, s, a))
    );
    const stop = bypass ? attempt(bypass.s, bypass.a) : attempt(target, start + da);
    if (stop) {
      let blocked = true;
      // When both axes push into a convex fork the free direction can
      // be slightly uphill or outwards. Follow the local tangent so a
      // diagonal command doesn't oscillate between two blocked positions.
      if (abs(right) > 0.08 || abs(fwd) > 0.08) {
        const r = trunkAt(t, h).r + 0.46;
        const wall = this.wood.contact(this.trunkPose(t, h, start), { range: 0.11 }) || stop;
        const x = wall.nx * cos(start) + wall.nz * sin(start),
          y = wall.ny;
        const projection = da * r * y - dh * x;
        const s = sign(projection) || 1;
        const gain = min(
          (3.83 * dt) / max(0.05, abs(y)),
          (r * 3.23 * dt) / max(0.05, abs(y)),
          (5.9 * dt) / max(0.05, abs(x))
        );
        const turn = (s * y * gain) / r,
          rise = -s * x * gain;
        for (const clear of [0, 0.16, 0.34]) {
          const a = start + turn + (x * dt * clear) / r;
          if (!attempt(clamp(h + rise + y * dt * clear, 0, ceiling), a)) {
            blocked = false;
            break;
          }
        }
      }
      if (blocked && abs(dh) > dt * 0.14 && target !== h) blocked = !!attempt(target, start);
      if (blocked && abs(da) > dt * 0.14) blocked = !!attempt(h, start + da);
      if (blocked && abs(fwd) > 0.08 && target !== h) {
        const toward = stop.nx * cos(start) + stop.nz * sin(start);
        const side = abs(toward) > 0.055 ? sign(toward) : sign(right) || 1;
        const slide = side * dt * min(3.21, 4.6 / (trunkAt(t, h).r + 0.46));
        blocked = !!attempt(h, start + slide);
        if (blocked) blocked = !!attempt(h, start - slide);
      }
      if (blocked && abs(right) > 0.1 && abs(fwd) < 0.12) {
        // A paw circling at the height of a fork can step up over its
        // shoulder or dip underneath without ever crossing the wood.
        const s = (stop.ny >= 0 ? 1 : -1) * dt * 3.15;
        if (!attempt(clamp(h + s, 0, ceiling), start)) blocked = false;
      }
      if (blocked) {
        // Remaining still is preferable to a correction through another limb.
        let lo = 0,
          hi = 1;
        for (let i = 0; i < 5; i++) {
          const mid = (lo + hi) * 0.5;
          if (attempt(lerp(h, target, mid), start + da * mid)) hi = mid;
          else lo = mid;
        }
      }
    }
    const turn = p.theta - start;
    p.yaw += turn;
    p.peek += turn;
    p.vy = (p.h - h) / dt;
    if (p.h === h && target !== h) p.climbSpeed *= 0.54;
    if (!turn && da) p.orbitSpeed *= 0.45;
  }
}
