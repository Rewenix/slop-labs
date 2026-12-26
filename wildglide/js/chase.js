import { Euler, Quaternion, Vector3 } from '../vendor/three.module.min.js';
import { clamp, damp, lerp, wrap, smooth } from './math.js';
import { trunkAt } from './forests.js';

const { abs, asin, atan2, cos, sin, min, max, exp } = Math;
const xAxis = new Vector3(1, 0, 0);
const euler = new Euler(0, 0, 0, 'YXZ');
const q = new Quaternion(),
  tiltQ = new Quaternion();
const v = new Vector3();
const probe = new Vector3();

// Sweep from the animal to the lens. Walls, rails, roof slabs and decks
// use the same local coordinates as the player's solid contacts.
function crossesBox(axis, distance, site, box, padding) {
  const { c, s } = site;
  const x = site.x - box.x,
    z = site.z - box.z;
  const y = site.y - (box.bottom + box.top) * 0.5;
  const w = box.w * 0.5,
    d = box.d * 0.5,
    h = (box.top - box.bottom) * 0.5;
  const gap = max(abs(x) - w, abs(z) - d, abs(y) - h);
  if (gap > distance + padding) return false;
  // A pivot damping toward a wall can start inside the safety margin.
  // Keep the outward half of the orbit available in that case.
  const pad = min(gap - 0.001, padding);
  let near = 0,
    far = distance;
  function slab(a, velocity, r) {
    r += pad;
    if (abs(velocity) < 1e-7) return abs(a) < r;
    const t = -a / velocity,
      span = r / abs(velocity);
    near = max(near, t - span);
    far = min(far, t + span);
    return near < far;
  }
  return slab(x, axis.x * c - axis.z * s, w) && slab(z, axis.x * s + axis.z * c, d) && slab(y, axis.y, h);
}

// When the desired view is obstructed, look for a close clear bearing.
// Slightly prefer going over a shoulder to going under the animal.
const exits = [
  [-1, 0],
  [1, 0],
  [0, 1],
  [0, -1],
];
for (const x of [-1, 1])
  for (const y of [1, -1]) {
    exits.push([x * 0.707, y * 0.707], [x * 0.924, y * 0.383], [x * 0.383, y * 0.924]);
  }
const tangents = [
  [0.854, 0.354],
  [0.5, 0.5],
  [0.146, 0.354],
  [0.038, 0.191],
];
const radii = [0.035, 0.085, 0.155, 0.26, 0.43, 0.66, 0.92, 1.21, 1.54, 1.95, 2.45, 3.06];

export class ChaseCamera {
  constructor(world, wood) {
    this.world = world;
    this.wood = wood;
    this.level = new Quaternion();
    this.follow = new Quaternion();
    this.pivot = new Vector3();
    this.arm = new Vector3();
    this.trunks = [];
    this.rocks = [];
    this.sites = [];
    this.reset();
  }

  reset() {
    this.ready = false;
  }

  nearby() {
    const { world, pivot: p, trunks, rocks, sites } = this;
    trunks.length = rocks.length = sites.length = 0;
    for (const t of world.trees) {
      if (abs(t.x - p.x) < 7.5 && abs(t.z - p.z) < 7.5 && abs(p.y - t.y - t.h * 0.5) < t.h * 0.5 + 4)
        trunks.push(t);
    }
    for (const r of world.rocks) {
      if (abs(r.x - p.x) < 5 && abs(r.z - p.z) < 5 && p.y - r.y < 5) rocks.push(r);
    }
    for (const l of world.landmarks) {
      if (!l.colliders || abs(l.x - p.x) > 14 || abs(l.z - p.z) > 14) continue;
      const c = cos(l.angle),
        s = sin(l.angle);
      const x = p.x - l.x,
        z = p.z - l.z;
      sites.push({ c, s, x: x * c - z * s, z: x * s + z * c, y: p.y - l.y, colliders: l.colliders });
    }
    this.low = p.y < max(world.height(p.x, p.z), world.map.water) + 6;
  }

  direction(out, turn, rise) {
    return out.set(-sin(turn) * cos(rise), sin(rise), cos(turn) * cos(rise)).applyQuaternion(this.level);
  }

  clear(turn, rise, length, padding) {
    const { world, wood, pivot: p } = this;
    const axis = this.direction(v, turn, rise);
    // Each query is centred within the wood index's 85 cm overlap.
    // Taper the required clearance near the feet in crowded junctions.
    for (let a = 0; a < length; a += 1.12) {
      const h = min(1.12, length - a) * 0.5;
      probe.copy(p).addScaledVector(axis, a + h);
      if (wood.contact(probe, { axis, low: -h, high: h, radius: a ? padding : padding * 0.49 })) return false;
    }
    // Project the whole arm onto successive sections of each leaning trunk.
    for (const tree of this.trunks) {
      let a = trunkAt(tree, p.y - tree.y),
        x = p.x - a.x,
        z = p.z - a.z;
      for (let d = 0; d < length; ) {
        const step = min(0.71, length - d);
        d += step;
        const h = p.y + axis.y * d - tree.y;
        const b = trunkAt(tree, h);
        const dx = p.x + axis.x * d - b.x - x,
          dz = p.z + axis.z * d - b.z - z;
        const t = clamp(-(x * dx + z * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const along = d - step * (1 - t);
        if (p.y + axis.y * along < tree.y + tree.h + padding) {
          const r = lerp(a.r, b.r, t) * 1.064 + min(padding, padding * 0.48 + along * 0.22);
          if ((x + t * dx) ** 2 + (z + t * dz) ** 2 < r * r) return false;
        }
        x += dx;
        z += dz;
        a = b;
      }
    }
    for (const site of this.sites) {
      for (const box of site.colliders)
        if (crossesBox(axis, length, site, box, min(0.115, padding))) return false;
    }
    if (this.low || this.rocks.length) {
      const steps = Math.ceil(length / 0.43);
      for (let i = steps; i > 0; i--) {
        const d = (length * i) / steps;
        const x = p.x + axis.x * d,
          z = p.z + axis.z * d,
          y = p.y + axis.y * d - min(padding, 0.06 + d * 0.19);
        if (y < max(world.map.water, world.height(x, z))) return false;
        for (const r of this.rocks) {
          if ((x - r.x) ** 2 + (z - r.z) ** 2 + (max(0, y - r.y) / r.k) ** 2 < (r.r + padding) ** 2)
            return false;
        }
      }
    }
    return true;
  }

  // If last frame's arm is still free, sweep the step along the
  // obstacle's tangent. Every candidate reduces the remaining arc. Once
  // the player stops, the arm can settle without hunting across a fork.
  slide(turn, rise, dx, dy, floor, length, padding) {
    for (const [x, y] of tangents) {
      for (const sign of [-1, 1]) {
        const a = turn + x * dx - sign * y * dy,
          b = rise + x * dy + sign * y * dx;
        if (b >= floor && b <= 1.27 && this.clear(a, b, length, padding)) return { turn: a, rise: b };
      }
    }
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 6; i++) {
      const t = (lo + hi) * 0.5;
      if (this.clear(turn + t * dx, rise + t * dy, length, padding)) lo = t;
      else hi = t;
    }
    return { turn: turn + lo * dx, rise: rise + lo * dy };
  }

  clearance(turn, rise, dx, dy, length, padding) {
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 6; i++) {
      const k = (lo + hi) * 0.5;
      if (this.clear(turn + dx * k, rise + dy * k, length, padding)) hi = k;
      else lo = k;
    }
    return hi;
  }

  // Search around the current spring position.
  // This keeps the same shoulder as the squirrel rounds a trunk. Refine the
  // best bearing continuously so the discrete probes never set the angle.
  steer(turn, rise, startYaw, startPitch, floor, length, padding, limit) {
    if (this.clear(turn, rise, length, padding)) return { turn, rise };
    if (startPitch >= floor && this.clear(startYaw, startPitch, length, padding))
      return this.slide(startYaw, startPitch, turn - startYaw, rise - startPitch, floor, length, padding);
    const yaw = turn,
      pitch = rise;
    turn = lerp(startYaw, yaw, 0.24);
    rise = lerp(startPitch, pitch, 0.24);
    for (const radius of radii) {
      let best = Infinity,
        dx = 0,
        dy = 0;
      for (const [x, y] of exits) {
        let a = turn + radius * x,
          b = rise + radius * y;
        if (b < floor || b > 1.27) continue;
        let cost = (a - yaw) ** 2 + (b - pitch) ** 2 * 1.14 + max(0, rise - b) * 0.018;
        if (!this.grounded && cost >= best) continue;
        if (!this.clear(a, b, length, padding)) continue;
        // While passing a trunk on foot the arm can enter it again
        // every frame. Pick the smallest correction from the last
        // clear angle, so neighbouring high and low probes don't
        // alternately kick the camera up and down.
        if (this.grounded) {
          const f = this.clearance(turn, rise, a - turn, b - rise, length, padding);
          a = lerp(turn, a, f);
          b = lerp(rise, b, f);
          cost = (a - startYaw) ** 2 + (b - startPitch) ** 2 * 1.14;
        }
        if (cost < best) {
          best = cost;
          dx = a - turn;
          dy = b - rise;
        }
      }
      if (!Number.isFinite(best)) continue;
      const hi = this.grounded ? 1 : this.clearance(turn, rise, dx, dy, length, padding);
      const a = turn + dx * hi,
        b = rise + dy * hi;
      const ratio = limit / Math.hypot(a - startYaw, b - startPitch);
      if (ratio < 1 && padding > 0.1) {
        // Use the physical clearance a second time if the comfort
        // margin would kick the camera sideways on a fast crossing.
        const a1 = lerp(startYaw, a, ratio),
          b1 = lerp(startPitch, b, ratio);
        const alternate = this.steer(a1, b1, startYaw, startPitch, floor, length, 0.099, limit);
        if (alternate && Math.hypot(alternate.turn - startYaw, alternate.rise - startPitch) < limit / ratio)
          return alternate;
      }
      return { turn: a, rise: b };
    }
    return null;
  }

  update(cam, p, focus, grip, dt, reduced = false) {
    const first = !this.ready;
    this.ready = true;
    const { level, arm, pivot, follow } = this;
    const glide = p.glide,
      branch = p.mode === 'cling' ? 1 : p.mount?.cling ? grip.branchWeight : 0;
    const trunk = p.mode === 'climb' ? 1 - branch : 0;
    const flying = p.mode === 'glide' || p.mode === 'air';
    const launch = flying ? smooth(-0.15, 5.5, p.vy) : 0;
    // Remove only the local head tilt from the movement camera. Its other
    // two axes carry the entire roll around a bough, including an inverted
    // release where independently easing yaw and roll would flip the view.
    const facing = q.setFromEuler(euler.set(p.pitch, -p.yaw, p.roll));
    let tilt = p.pitch;
    if (p.mode === 'cling') tilt = p.lookPitch;
    else if (branch)
      tilt = lerp(
        p.pitch,
        asin(clamp(v.set(0, 0, -1).applyQuaternion(facing).dot(grip.normal), -1, 1)),
        branch
      );
    facing.multiply(tiltQ.setFromAxisAngle(xAxis, -tilt));
    // Let the animal push off before rolling the horizon upright. Ease
    // into the half turn and settle it without slowing ordinary jumps.
    if (first || !flying) this.inversion = 0;
    else if (this.hanging) this.inversion = smooth(0.7, 2.5, level.angleTo(facing));
    this.hanging = p.mode === 'cling';
    const recovery = this.inversion ? this.inversion * smooth(0.69, 0.41, p.flight) : 0;
    const ease = recovery ? recovery * smooth(0.116, 0, p.flight) : 0;
    const rate = (reduced ? 6.8 : 8.6) * (1 - 0.17 * recovery - 0.66 * ease);
    const chase = first ? 1 : 1 - exp(-dt * lerp(32, 16, recovery));
    if (first) level.copy(facing);
    else level.slerp(facing, min(chase, (rate * dt) / max(0.001, level.angleTo(facing))));
    level.normalize();

    // Give steps and landings a little suspension without lagging a fast
    // dive, letting the body leave the frame, or dragging the aim through bark.
    pivot.lerp(focus, first ? 1 : 1 - exp(-dt * (reduced ? 42 : grip ? 22 : 29)));
    // Keep the lag shorter than a claw once planted. Otherwise a fast
    // sidestep can slide a nearby spur between our pivot and the chest.
    const settled = grip && !p.mount ? smooth(0.05, 0.18, p.treeTime) : 0;
    v.subVectors(pivot, focus).clampLength(0, grip ? lerp(0.17, 0.045, settled) : 0.12);
    pivot.copy(focus).add(v);
    this.wood.clearEye(pivot);
    this.nearby();
    this.grounded = p.mode === 'ground';
    const standing = this.grounded || p.mode === 'branch';
    const floor = lerp(standing ? 0.14 : -0.74, 0.19, branch);
    // On a perch with the trunk immediately behind us, leave space
    // for the whole curled tail beyond the line of sight to the chest.
    let perch = 0;
    if (p.mode === 'branch' && p.support?.tree) {
      const t = p.support.tree,
        c = trunkAt(t, pivot.y - t.y);
      const x = pivot.x - c.x,
        z = pivot.z - c.z;
      const heading = abs(wrap(p.yaw - atan2(x, -z)));
      perch = smooth(2.46, 1.13, Math.hypot(x, z) - c.r) * smooth(1.18, 0.19, heading);
    }
    const pitch = clamp(
      0.35 -
        trunk * 0.31 -
        tilt * 0.79 -
        launch * 0.31 +
        branch * 0.096 +
        (standing ? 0.045 : 0) +
        perch * 0.05,
      floor,
      1.22
    );
    const shoulder = standing ? 0.24 + 0.79 * perch : 0.16 - 0.105 * glide;
    let turn = shoulder,
      rise = pitch,
      startYaw = turn,
      startPitch = rise;
    const limit = first ? Infinity : dt * (reduced ? 4.1 : 5.2) * (1 - 0.66 * ease);
    if (!first) {
      v.copy(arm).applyQuaternion(q.copy(level).invert());
      startYaw = atan2(-v.x, v.z);
      startPitch = asin(clamp(v.y, -1, 1));
      let dx = wrap(shoulder - startYaw);
      let dy = pitch - startPitch;
      if (!branch && !p.mount && abs(dx) > 0.35)
        for (const tree of this.trunks) {
          const c = trunkAt(tree, pivot.y - tree.y);
          const radial = atan2(pivot.x - c.x, c.z - pivot.z);
          const now = wrap(atan2(-arm.x, arm.z) - radial);
          // Change shoulders symmetrically around the intended launch
          // bearing, with a dead band to keep a steady aim on a trunk.
          const own = p.mode === 'climb' && p.tree === tree;
          const aim = wrap(now + dx);
          const look = own ? wrap(p.yaw - radial) : aim;
          if (aim * now >= 0 || abs(look) < (own ? 0.18 : 0.52) || abs(aim - now) >= Math.PI) continue;
          const clearance = Math.hypot(pivot.x - c.x, pivot.z - c.z) - c.r * 1.065 - 0.186;
          if (clearance > this.length || pivot.y > tree.y + tree.h) continue;
          // Pan past a trunk by swinging over the perch. With claws on
          // the trunk, sweep around its exposed face instead.
          if (clearance > this.length * 0.28) {
            dy = max(dy, min(1.31, Math.acos(clearance / this.length) + 0.08) - startPitch);
          } else dx += Math.sign(now) * Math.PI * 2;
          break;
        }
      const spring = min(1 - exp(-dt * (reduced ? 26 : 20)), limit / max(0.001, Math.hypot(dx, dy)));
      turn = startYaw + dx * spring;
      rise = startPitch + dy * spring;
    }

    const steep = smooth(0.54, 1.08, pitch);
    // At a drop the tail still points down the trunk while the nose
    // turns forward. Retain room for it until it streams out behind us.
    const drop = flying ? smooth(0.42, 0.13, p.flight ?? 1) * (1 - launch) : 0;
    const distance = flying
      ? 3.12 + 0.15 * launch + 0.19 * steep + 0.52 * drop
      : 2.61 + 0.71 * trunk + 0.3 * branch + 0.21 * steep - 0.5 * perch;
    let length = first ? distance : damp(this.length, distance, flying ? 11 : 7, dt);
    let path = this.steer(turn, rise, startYaw, startPitch, min(floor, startPitch), length, 0.186, limit);
    // Trade some room behind the tail for a sightline in a tight fork.
    if (!path) {
      for (const d of [length, 2.1, 1.62, 1.14]) {
        length = min(length, d);
        path = this.steer(turn, rise, startYaw, startPitch, -0.98, length, 0.078, limit);
        if (path) break;
      }
    }
    if (path) ({ turn, rise } = path);
    this.length = length;
    this.direction(v, turn, rise);
    // Transport the previous right and up directions along the arm,
    // then ease the remaining twist. At steep fork transfers this
    // avoids a sudden roll as the old arm passes a pole of the new frame.
    const target = q.copy(level).multiply(tiltQ.setFromEuler(euler.set(-rise, -turn, 0)));
    if (first) follow.copy(target);
    else {
      follow.premultiply(tiltQ.setFromUnitVectors(arm, v));
      const twist = recovery ? min(rate * dt, follow.angleTo(target) * chase) : rate * dt;
      follow.rotateTowards(target, twist).normalize();
    }
    arm.copy(v);
    cam.position.copy(pivot).addScaledVector(arm, length);
    this.wood.clearEye(cam.position);
    cam.position.y = max(
      cam.position.y,
      0.13 + max(this.world.height(cam.position.x, cam.position.z), this.world.map.water)
    );

    // Pan back toward the intended route when the camera is off to one
    // side. Account for the new optical depth when framing a steep slope.
    // When the desired eye would be inside the trunk, place the
    // squirrel to the side and leave room to see the landing tree.
    const outward = trunk ? trunk * smooth(1.23, 0.19, abs(wrap(p.yaw - p.theta))) : 0;
    const shoulderLimit = standing
      ? 0.055 + 0.16 * smooth(1.48, 1.96, cam.aspect)
      : 0.36 - 0.095 * branch + 0.24 * outward;
    const shift =
      clamp(sin(turn) * 0.66, -shoulderLimit, shoulderLimit) * min(1, cam.aspect / (1.53 - 0.21 * outward));
    const compensation = (this.pan = first ? shift : damp(this.pan, shift, 20, dt));
    const pan = compensation * cos(rise);
    const bank = reduced ? 0 : p.bank * 0.53;
    // The long brush trails straight down on a trunk and fans out on a
    // leap. Leave room below the hips without tracking individual tail beats.
    const lift = flying ? 0.069 - 0.086 * launch - 0.043 * drop : 0.095 - 0.121 * trunk - 0.03 * branch;
    const look = (this.lift = first ? lift : damp(this.lift, lift, flying ? 14 : 9, dt));
    cam.quaternion
      .copy(follow)
      .multiply(q.setFromEuler(euler.set(look, pan, bank)))
      .normalize();
    const fov =
      56.5 +
      3.7 * trunk +
      (2.4 + 33 * max(0, 1.55 - cam.aspect)) * outward +
      1.15 * branch +
      perch * (1.15 + 3 * smooth(1.74, 1.4, cam.aspect)) +
      (flying ? 3.4 + launch * 2.1 : 0) +
      (reduced ? 0 : min(2, p.speed * 0.153));
    cam.fov = first ? fov : damp(cam.fov, fov, 6, dt);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
