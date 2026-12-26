import { Euler, Quaternion, Matrix4, Vector3 } from '../vendor/three.module.min.js';
import { clamp, damp, lerp, sat, smooth, TAU, wrap } from './math.js';
import { trunkAt } from './forests.js';
import { nearestArc, onLimb, pawHold, surfaceRotation, branchFrame } from './wood.js';
import { Coat } from './coat.js';
import { makePelt } from './pelt.js';
import { makeFace } from './face.js';
import { Footing } from './footing.js';
import { GroundGait } from './gait.js';

const { sin, cos, atan2, abs, min, max, hypot, exp, PI } = Math;
const V = (x, y, z) => new Vector3(x, y, z);
const UP = V(0, 1, 0),
  RIGHT = V(1, 0, 0),
  AXIS = V(0, 0, 1);
const euler = new Euler(0, 0, 0, 'YXZ');
const tmp = V(),
  u = V(),
  v = V(),
  axis = V(),
  twist = new Quaternion(),
  rotation = new Quaternion();

// Parallel transport the frame down a curved limb. A fixed world-up vector
// would flip its coat where the tail curls over or a forearm points down.
function frame(matrix, center, dir, right) {
  v.crossVectors(dir, right);
  if (v.lengthSq() < 1e-6) v.crossVectors(dir, abs(dir.y) < 0.8 ? UP : AXIS);
  v.normalize();
  right.crossVectors(v, dir).normalize();
  matrix.makeBasis(right, v, dir).setPosition(center);
}
function connect(bones, points, right) {
  for (let i = 0; i < points.length; i++) {
    const a = points[max(0, i - 1)],
      b = points[min(points.length - 1, i + 1)];
    axis.subVectors(b, a).normalize();
    frame(bones[i], points[i], axis, right);
  }
}

// On a narrow perch the paws curl around the sides even in walking mode.
function perchSurface(p, heading) {
  if (p.mode !== 'branch' || !p.support) return null;
  const s = nearestArc(p.support, p, true),
    f = branchFrame(p.support, s);
  const alignment = f.forward.dot(heading);
  if (abs(alignment) < 0.54 && f.radius > 0.275) return null;
  const side = tmp.subVectors(p, f.point).dot(f.right);
  return onLimb(p.support, s, clamp(side / f.radius, -0.68, 0.68), alignment < 0 ? -1 : 1, heading);
}

export class Squirrel {
  constructor(grain, uniforms, low) {
    const coat = new Coat();
    const { spine, tail, legs } = makePelt(coat, low);
    this.face = makeFace(coat, low);
    const mesh = (this.object = coat.finish(grain, uniforms));
    mesh.name = 'Flying squirrel';
    this.spine = spine;
    this.tail = tail;
    this.back = spine.map(() => V());
    this.brush = tail.map(() => V());
    this.directions = tail.map(() => V());
    this.legs = legs;
    for (const limb of legs) {
      Object.assign(limb, {
        root: V(),
        joint: V(),
        wrist: V(),
        previousWrist: V(),
        shift: V(),
        palm: V(),
        elbow: V(),
        foot: new Quaternion(),
        visible: true,
      });
      limb.points = [limb.root, V(), limb.joint, V(), limb.wrist];
    }
    mesh.userData.forearms = legs.filter((l) => !l.hind);
    this.previous = V();
    this.groundGait = new GroundGait();
    this.travel = V();
    this.focus = V();
    this.hip = V();
    this.head = V();
    this.mouth = V();
    this.hollow = V();
    this.cranium = new Matrix4();
    this.inverse = new Quaternion();
    this.previousFrame = new Quaternion();
    this.turn = new Quaternion();
    this.offset = V();
    this.near = [];
    this.reset();
  }

  reset() {
    this.ready = false;
    this.gait = null;
    this.grounded = false;
    this.object.visible = false;
  }

  // The rig is driven by the movement frame, independently of the camera.
  // Compute an orbit target on the sternum, never on a swinging extremity.
  update(run, grip, time, dt, reduced = false) {
    const p = run.p,
      obj = this.object;
    const first = !this.ready;
    this.object.visible = this.ready = true;
    const air = p.mode === 'glide' || p.mode === 'air';
    const grounded = p.mode === 'ground';
    const flying = p.mode === 'glide';
    const approaching = (a, b, k) => (first ? b : damp(a, b, k, dt));
    const yaw = hypot(p.vx, p.vz) > 0.23 ? atan2(p.vx, -p.vz) : first ? p.yaw : this.yaw;
    this.yaw = first ? yaw : this.yaw + wrap(yaw - this.yaw) * (1 - exp(-(air ? 12 : 19) * dt));
    if (grip && abs(grip.forward.y) < 0.99) this.yaw = atan2(grip.forward.x, -grip.forward.z);
    this.run = run;
    this.time = time;
    this.near.length = 0;
    for (const t of run.world.trees) {
      if (abs(p.x - t.x) < 5 && abs(p.z - t.z) < 5 && p.y < t.y + t.h + 1.6) this.near.push(t);
    }
    this.wood = run.move.bark.wood;
    if (this.ground?.world !== run.world) this.ground = new Footing(run.world);
    this.ground.nearby(p);
    const base = this.ground.position;
    const contact = grip?.point || base;
    this.spread = approaching(this.spread, flying ? 1 : 0, flying ? 14 : 22);
    this.leap = approaching(this.leap, air ? 1 : 0, air ? 19 : 26);
    this.motion = approaching(this.motion, air || p.mount ? 0 : smooth(0.03, 2.4, p.speed), 16);
    this.grasp = approaching(this.grasp, grip ? 1 : 0, 18);
    this.dig = sin(PI * run.dig);
    const reach = sin(PI * p.reach);
    this.reach = grounded ? approaching(this.reach, reach, 16) : reach;
    const { spread, leap, motion, grasp } = this;
    obj.material.uniforms.opening.value = spread;
    obj.material.uniforms.seconds.value = time;
    const pitch = clamp(atan2(p.vy, max(5, p.speed)), -1.02, 0.87) * lerp(0.7, 0.56, spread) + 0.11 * spread;
    const bank = clamp(p.bank * 2.08, -0.54, 0.54);
    const goal = grip
      ? surfaceRotation(grip)
      : rotation.setFromEuler(euler.set(air ? pitch : 0, -this.yaw, bank));
    if (grounded) goal.premultiply(twist.setFromUnitVectors(UP, this.ground.normal));
    const forward = V(0, 0, -1).applyQuaternion(goal);
    const perch = grip || perchSurface(p, forward);
    if (!grip && perch && perch.radius < 0.42) {
      goal.slerp(surfaceRotation(perch), smooth(0.42, 0.175, perch.radius) * 0.86);
    }
    const offset = tmp.subVectors(contact, base);
    if (!grip && !air && !this.ground.terrain && !this.ground.ramp && !this.ground.platform)
      offset.y = clamp(p.smoothY - p.y - 0.52, -0.084, 0.055);
    if (first) {
      this.turn.copy(goal);
      this.offset.copy(offset);
    } else {
      const k = 1 - exp(-(grip ? 28 : 20) * dt);
      this.turn.slerp(goal, min(k, (11.5 * dt) / max(0.001, this.turn.angleTo(goal))));
      // The collision capsule steps up in one tick. Carry the old
      // body height into the spring while the paws take the new load.
      if (this.grounded && grounded && (this.platform || this.ground.platform))
        this.offset.y = clamp(this.previous.y + this.offset.y - base.y, -0.215, 0.215);
      // The upright travel capsule is replaced by a radial grip at
      // the last step of a fork. Both refer to the same contact. Never
      // carry the old foot offset through the wood on that frame.
      this.offset.lerp(offset, this.transfer || grip?.transfer ? 1 : k);
    }
    this.platform = this.ground.platform;
    this.transfer = grip?.transfer;
    this.previousFrame.copy(obj.quaternion);
    obj.quaternion.copy(this.turn);
    obj.position.copy(base).add(this.offset);
    const takingOff = air && !first && this.gait && leap < 0.995;
    if (air || (grip && !grip.transfer)) {
      // Roll around the animal's centre of mass on a catch or release,
      // even when the feet change from upright to inverted or back.
      const pivot = air ? 0.293 * (takingOff ? leap : 1) : 0.25;
      obj.position.add(tmp.set(0, pivot, 0).applyQuaternion(goal));
      obj.position.sub(tmp.set(0, pivot, 0).applyQuaternion(this.turn));
    }
    this.inverse.copy(obj.quaternion).invert();
    this.previousFrame.premultiply(this.inverse);
    let distance = p.speed * dt;
    if (first) this.travel.set(0, 0, -1);
    else {
      tmp.subVectors(contact, this.previous).applyQuaternion(this.inverse);
      tmp.y = 0;
      if (this.grounded) distance = tmp.length();
      if (tmp.lengthSq() > 1e-7) this.travel.lerp(tmp.normalize(), 1 - exp(-31 * dt));
    }
    // Let the last ground pose unfold into the first part of a jump.
    const gait = grounded || takingOff ? this.groundGait : null;
    if (grounded) {
      tmp.set(p.vx, 0, p.vz).applyQuaternion(this.inverse);
      tmp.y = 0;
      const alignment = p.speed < 0.05 ? 1 : -tmp.normalize().z;
      gait.update(distance, dt, first || !this.grounded, alignment);
    }
    if (gait) gait.pose(leap, reduced);
    this.gait = gait;
    this.grounded = grounded;
    this.previous.copy(contact);
    // Relative look is deliberately limited at the neck. Continue orbiting
    // past the shoulder to see the face without twisting the whole body.
    const gaze = tmp
      .set(sin(p.yaw) * cos(p.pitch), sin(p.pitch), -cos(p.yaw) * cos(p.pitch))
      .applyQuaternion(this.inverse);
    // Sight a landing over the shoulder. The forelegs straighten to push
    // the chest away from the trunk, keeping the claws on their holds.
    // Limit the neck's sideways turn as the gaze passes over the head.
    const outward = p.mode === 'climb' && !p.mount ? smooth(0.35, 0.94, gaze.y) : 0;
    const poised = (this.poised = approaching(
      this.poised,
      outward * (1 - 0.62 * motion) * (1 - this.dig),
      13
    ));
    if (abs(gaze.x) > 0.2) this.lookSide = Math.sign(gaze.x);
    else if (first) this.lookSide = -1;
    this.neckRoll = approaching(this.neckRoll, 0.91 * this.lookSide * poised, 12);
    const look = atan2(gaze.x, -gaze.z + 0.53 * poised);
    const idle = (1 - motion) * (1 - leap) * (reduced ? 0.27 : 1);
    const watch =
      idle * (0.066 * sin(time * 1.94) + 0.21 * sin(time * 2.54) * smooth(0.58, 0.98, sin(time * 1.23)));
    this.pan = approaching(
      this.pan,
      clamp(look, -0.89, 0.89) * smooth(3.14, 2.21, abs(look)) * 0.85 - 0.15 * this.neckRoll + watch,
      11
    );
    this.tilt = approaching(
      this.tilt,
      clamp(gaze.y * 0.57, -0.25 - 0.09 * grasp, 0.42) +
        0.074 * idle +
        0.48 * poised -
        0.32 * this.dig -
        0.21 * this.reach,
      14
    );
    // Let the player keep looking around. During a deposit the nose
    // follows the opening and only the closer forepaw leaves the bark.
    let pan = this.pan,
      tilt = this.tilt,
      stretch = 0;
    this.placing = null;
    if (run.dig && run.cache) {
      const target = this.toLocal(this.hollow.copy(run.cache));
      const side = target.x < -0.02 ? -1 : 1;
      this.placing = obj.userData.forearms.find((arm) => arm.side === side);
      const turn = smooth(0, 0.33, run.dig) * smooth(1, 0.76, run.dig);
      const angle = atan2(target.x, max(0.125, -target.z - 0.18));
      pan = lerp(pan, clamp(angle, -1.04, 1.04), turn);
      tilt = lerp(tilt, clamp((target.y - 0.19) * 0.85, -0.41, 0.24), turn);
      stretch = turn * smooth(-0.15, -0.75, target.z);
    }
    this.stride = gait ? gait.phase * TAU : p.step * 1.27;
    this.bound = motion * smooth(1.7, 5.8, p.speed) * (1 - grasp * 0.89);
    const settle = clamp(0.065 * p.impact + 0.074 * this.dig + 0.034 * this.reach, 0, 0.104);
    const breathe = (0.007 + 0.004 * idle) * sin(time * 4.85);
    const bob = gait
      ? gait.chest
      : 0.038 * this.bound * sin(this.stride - 0.18) + 0.012 * motion * sin(this.stride * 2);
    const height = 0.323 - 0.068 * grasp - 0.019 * motion - 0.015 * leap;
    const h = height - settle;
    const chest = h + 0.045 * (1 - grasp) + breathe + bob;
    const hip = h - 0.021 * (1 - grasp) + (gait ? gait.hip : -0.47 * bob);
    const flex = gait ? gait.flex : this.bound * 0.055 * cos(this.stride - 0.54);
    const shoulder = gait ? gait.sway : 0.021 * motion * sin(this.stride) * (1 - this.bound);
    const length = 0.41 + flex + 0.046 * leap;
    const b = this.back;
    b[0].set(
      (0.075 + 0.085 * stretch) * sin(pan),
      chest + 0.055 + 0.135 * poised,
      -length - 0.01 + 0.071 * poised - 0.06 * stretch
    );
    b[1].set(
      shoulder + (0.036 + 0.061 * stretch) * sin(pan),
      chest + 0.018 + 0.09 * poised,
      -0.302 - flex * 0.63 + 0.025 * poised - 0.045 * stretch
    );
    b[2].set(
      0.7 * shoulder + 0.04 * stretch * sin(pan),
      chest - 0.016 + 0.043 * poised,
      -0.174 - flex * 0.35 - 0.029 * stretch
    );
    b[3].set(0, 0.5 * (chest + hip) + 0.018 - 0.56 * flex + 0.014 * poised, -0.024);
    b[4].set(-0.73 * shoulder, hip + 0.027, 0.133 + flex * 0.5);
    b[5].set(-shoulder, hip, 0.261 + flex * 0.8);
    b[6].set(-0.5 * shoulder, hip + 0.004, length);
    if (gait) {
      b[0].y -= 0.55 * bob;
      b[0].z += 0.71 * flex;
      b[1].y -= 0.18 * bob;
      b[1].z += 0.23 * flex;
    }
    const skull = V(
      0.055 * sin(pan),
      0.031 + 0.011 * idle + 0.037 * tilt - 0.026 * leap,
      -0.018 + 0.056 * (1 - cos(pan)) + 0.018 * poised
    ).add(b[0]);
    b[0].lerp(skull, 0.94 * poised);
    this.cranium
      .makeRotationFromEuler(
        euler.set(tilt, -pan, this.neckRoll - 0.095 * pan - 0.21 * bank + 0.021 * idle * sin(2.4 * time))
      )
      .setPosition(skull);
    const snout = this.mouth.set(0.006, -0.154, -0.282).applyMatrix4(this.cranium);
    // At the roots and on a fast catch, brace the body as a unit before
    // flexing individual joints. Otherwise the skull can retreat all the
    // way to the hips while the torso is still turning to face the bark.
    this.brace(b[5], 0.167);
    this.brace(skull, 0.174);
    this.brace(snout, run.carried ? 0.073 : 0.038);
    for (let i = 0; i < b.length; i++) this.clear(b[i], i === 6 ? 0.084 : 0.167);
    snout.sub(skull);
    this.clear(skull, 0.174);
    snout.add(skull);
    const push = this.clear(tmp.copy(snout), run.carried ? 0.073 : 0.038).sub(snout);
    skull.add(push);
    this.cranium.setPosition(skull);
    b[0].add(push);
    b[1].addScaledVector(push, 0.6);
    b[2].addScaledVector(push, 0.23);
    connect(this.spine, b, u.set(1, 0, 0));
    if (poised > 0.001) {
      // Share the head turn with the upper spine. The nape stays inside
      // the skull and the white throat continues onto the chest.
      twist.setFromRotationMatrix(this.cranium);
      for (let i = 0; i < 3; i++) {
        rotation.setFromRotationMatrix(this.spine[i]).slerp(twist, poised * (1 - i / 3) ** 2);
        this.spine[i].makeRotationFromQuaternion(rotation).setPosition(b[i]);
      }
    }
    this.face(this.cranium, time, spread, sat(p.speed * 0.15 + this.dig + this.reach));
    this.toWorld(this.head.copy(skull));
    this.toWorld(this.mouth.set(0.006, -0.154, -0.282).applyMatrix4(this.cranium));
    this.toWorld(this.hip.copy(b[5]));
    // Keep breathing, footfalls and successive pickups out of the lens.
    const focusY = gait ? height + 0.012 - 0.065 * p.impact : 0.5 * (chest + hip);
    this.toWorld(this.focus.set(0, focusY, -0.049));
    for (const limb of this.legs) this.step(limb, perch, first ? Infinity : dt);
    this.sweep(dt, first);
    return this.focus;
  }

  toWorld(point) {
    return point.applyQuaternion(this.object.quaternion).add(this.object.position);
  }
  toLocal(point) {
    return point.sub(this.object.position).applyQuaternion(this.inverse);
  }

  brace(point, radius) {
    const shift = this.clear(tmp.copy(point), radius).sub(point);
    const length = shift.length();
    if (length > 0.073) {
      shift.applyQuaternion(this.object.quaternion);
      this.object.position.addScaledVector(shift, 1 - 0.073 / length);
    }
  }

  // Resolve a posing joint locally against the same tapered branches that
  // stop the player. These corrections never feed back into game physics.
  clear(point, radius, ignore) {
    this.toWorld(point);
    for (const t of this.near) {
      const h = point.y - t.y;
      if (t === ignore || h > t.h || h < -0.84) continue;
      const c = trunkAt(t, h),
        dx = point.x - c.x,
        dz = point.z - c.z;
      const r = c.r * 1.026 + radius;
      if (dx * dx + dz * dz < r * r) {
        const scale = r / max(0.001, hypot(dx, dz));
        point.x = c.x + dx * scale;
        point.z = c.z + dz * scale;
      }
    }
    const hit = this.wood.contact(point, { low: 0, high: 0, radius, ignore });
    if (hit) {
      point.x -= hit.nx * hit.gap;
      point.y -= hit.ny * hit.gap;
      point.z -= hit.nz * hit.gap;
    }
    if (this.ground.boxes.length || this.ground.stones.length) this.ground.clear(point, radius);
    if (point.y < this.run.p.ground + 1.2)
      point.y = max(point.y, this.run.world.height(point.x, point.z) + radius);
    return this.toLocal(point);
  }
  step(limb, support, dt) {
    const { hind, side, wrist, previousWrist, root, joint, foot, bones } = limb;
    const { spread, leap, motion, bound, time, grasp, gait } = this;
    const p = this.run.p;
    const sign = hind ? -1 : 1;
    root.copy(this.back[hind ? 5 : 2]);
    root.x += side * (hind ? 0.084 : 0.121);
    root.y += hind ? 0.019 : -0.012;
    let stride, lift;
    if (gait) {
      gait.step(limb);
      stride = limb.stroke;
      lift = limb.lift;
    } else {
      const phase = this.stride + (side === 1 ? lerp(PI, 0.43, bound) : 0) + (hind ? PI - 0.36 * bound : 0);
      const cycle = (phase / TAU) % 1;
      const duty = 0.44 - 0.13 * bound;
      const recover = sat((cycle - duty) / (1 - duty));
      stride =
        ((cycle < duty ? duty * 0.5 - cycle : -0.5 * duty * cos(recover * PI)) * motion * TAU) / (5.7 * 1.27);
      lift = (0.098 + 0.058 * bound) * sin(recover * PI) * motion;
    }
    const scrape =
      this.placing === limb ? this.dig * (0.53 + 0.47 * sin(19 * this.run.dig + side * 1.57)) : 0;
    lift += 0.105 * scrape;
    const tuck = gait && hind ? 0.018 * gait.weight : 0;
    const reach =
      sign * ((hind ? 0.316 : lerp(0.29, 0.348, grasp)) - tuck) - this.travel.z * stride + 0.083 * scrape;
    // On a bend, lead with the shoulders and let the hind feet follow
    // the inside arc. This also keeps a sudden reversal from crossing
    // the left and right paws while the torso is still turning.
    const lateral = gait
      ? clamp(this.travel.x, -0.2, 0.2) * lerp(sign * 0.36 * gait.weight, stride * 0.55, gait.bound)
      : this.travel.x * stride;
    const width = side * ((hind ? 0.175 : 0.184) + (gait ? limb.width : 0)) + lateral;
    let surface = support;
    if (support?.transfer) {
      surface = support.hand(side, hind);
      lift += 0.085 * support.lift(side, hind);
    }
    const turn = (hind ? 0.53 : 0.15) * side * (gait ? 1 - 0.49 * gait.weight : 1);
    previousWrist.copy(wrist);
    let planted = surface?.id;
    if (surface) {
      const offset = clamp(width, -surface.radius * 1.03, surface.radius * 1.03);
      const hold = hind || !surface.id ? null : pawHold(this.wood, surface, side, reach, offset);
      const f = hold ? hold.support.sample(hold.a, hold.b) : surface.sample(reach, offset);
      if (hold) planted = hold.support.id;
      this.toLocal(wrist.copy(f.point).addScaledVector(f.normal, 0.032 + lift));
      foot.copy(surfaceRotation(f)).premultiply(this.inverse);
      foot.multiply(rotation.setFromAxisAngle(UP, -turn * (surface.kind === 'branch' ? 0.42 : 1)));
      if (support.transfer) {
        // A wide fork takes a short bound. Release the rear feet last,
        // gather the legs under the belly and lead with the front claws.
        // Keep sampling real holds at both ends and on narrow crossings.
        const lead = side === p.mount.lead;
        const leave = smooth(
          hind ? 0.095 : 0.035,
          lead ? 0.36 : 0.46,
          support.point.distanceTo(support.from.point)
        );
        const land = smooth(
          hind ? 0.032 : 0.07,
          lead ? 0.49 : 0.39,
          support.point.distanceTo(support.to.point)
        );
        const free = max(leave * land, smooth(0.38, 0.67, root.distanceTo(wrist)));
        const t = smooth(0.21, 0.82, p.mount.fraction);
        const extension = (hind ? lerp(0.273, 0.082, t) : lerp(0.14, 0.326, t)) + (lead ? 0.03 : -0.02);
        tmp.set(side * (lead ? 0.135 : 0.105), -0.133 - 0.062 * t, -sign * extension).add(root);
        wrist.lerp(tmp, free);
        foot.slerp(rotation.setFromEuler(euler.set(-0.49, -side * (hind ? 1.39 : 0.32), -0.16 * side)), free);
      }
    } else {
      wrist.set(width, 0.032 + lift, -reach);
      foot.setFromAxisAngle(UP, -turn);
      if (gait) {
        foot.multiply(rotation.setFromAxisAngle(RIGHT, limb.curl));
        if (this.grounded && leap < 0.16) {
          const pad = v.set(0, 0, -0.076).applyQuaternion(foot);
          lift += gait.plant(limb, this.toLocal(tmp.copy(limb.palm)).sub(pad), dt);
        } else {
          limb.stance = false;
          limb.replant = 0;
          limb.shift.set(0, 0, 0);
        }
      }
      if (p.mode === 'ground' || p.mode === 'branch') {
        this.toWorld(wrist);
        let height = this.ground.height(wrist, this.ground.position.y, u);
        if (gait && this.ground.steps) {
          const toe = v
            .set(0, 0, hind ? -0.151 : -0.128)
            .applyQuaternion(foot)
            .applyQuaternion(this.turn)
            .add(wrist);
          height = this.ground.stepTop(toe.x, toe.z, height, height, 0.048 + 0.106 * gait.weight);
        }
        wrist.y = height + (gait ? (0.032 + lift) / max(0.65, u.y) : 0.032 + lift);
        if (gait || u.y < 0.999)
          foot.premultiply(rotation.setFromUnitVectors(UP, u.applyQuaternion(this.inverse)));
        this.toLocal(wrist);
      }
    }
    if (this.placing === limb) {
      const progress = this.run.dig;
      const lift = smooth(0.04, 0.3, progress) * smooth(0.98, 0.74, progress);
      const push = smooth(0.32, 0.68, progress);
      const aim = atan2(this.hollow.x - root.x, max(0.2, root.z - this.hollow.z));
      tmp.set(0.047 * side, -0.17, -0.191).applyMatrix4(this.cranium);
      tmp.lerp(this.hollow, push * 0.77);
      tmp.y = max(tmp.y, 0.04);
      wrist.lerp(tmp, lift);
      foot.slerp(rotation.setFromEuler(euler.set(0.1, -aim, -side * (0.85 - push * 0.67))), lift);
      if (lift > 0) planted = null;
    }
    const flight = V(
      side * lerp(0.286, hind ? 0.57 : 0.841, spread),
      lerp(0.13, hind ? 0.26 : 0.345, spread) + 0.022 * spread * sin(time * 8.15 + 1.6 * side),
      -sign * lerp(hind ? 0.6 : 0.512, hind ? 0.497 : 0.364, spread)
    );
    const unfold = gait && !this.grounded ? leap * (0.25 + 0.75 * leap) : leap;
    wrist.lerp(flight, unfold);
    const angle = hind ? lerp(2.77, 2.1, spread) : lerp(0.37, 1.42, spread);
    rotation.setFromEuler(euler.set(lerp(-0.36, 0.137, spread), -side * angle, -side * 0.17));
    foot.slerp(rotation, unfold);
    // Keep an extra long transfer between fork holds inside arm's reach.
    tmp.subVectors(wrist, root);
    if (tmp.lengthSq() > 0.57 ** 2 && leap < 0.99)
      wrist.copy(root).addScaledVector(tmp, lerp(0.57 / tmp.length(), 1, leap));
    // Ease between distant holds. A palm or the tips can cross a lip
    // of bark even when the centre of its wrist has plenty of clearance.
    tmp.subVectors(wrist, previousWrist).clampLength(0, (gait ? 12.5 : 10.5) * dt);
    wrist.copy(previousWrist).add(tmp);
    if (
      leap > 0.025 ||
      support?.transfer ||
      (Number.isFinite(dt) && previousWrist.distanceToSquared(wrist) > 0.09)
    )
      planted = null;
    this.clear(wrist, 0.031, planted);
    for (const z of [-0.076, hind ? -0.151 : -0.128]) {
      tmp.set(0, 0, z).applyQuaternion(foot).add(wrist);
      const shift = this.clear(v.copy(tmp), z === -0.076 ? 0.029 : 0.018, planted).sub(tmp);
      wrist.add(shift);
    }
    joint.lerpVectors(root, wrist, 0.48);
    const bend = (1 - spread) * smooth(0.6, 0.17, root.distanceTo(wrist));
    // Close the elbows under the chest while the knees pass outside.
    // The wrist path stays independent so the toes don't slide sideways.
    const weight = gait ? gait.weight * (1 - leap) : 0;
    const fold = weight * smooth(-0.09, 0.18, sign * (wrist.z - root.z));
    const haunch = 0.103 - 0.03 * weight;
    joint.x += side * ((hind ? haunch : 0.083) * bend + 0.02 * spread + (hind ? 0.048 : -0.061) * fold);
    joint.y += (hind ? 0.018 : -0.026) * bend + 0.022 * spread;
    joint.z += sign * ((hind ? 0.148 : 0.132) * bend - 0.013 * spread - 0.044 * fold);
    this.clear(joint, hind ? 0.081 : 0.069);
    // Two extra sections on either side round the elbow and the flexed
    // haunch. They straighten and flatten as the patagium takes the load.
    const upper = limb.points[1],
      lower = limb.points[3];
    upper.lerpVectors(root, joint, 0.56);
    upper.x += side * (hind ? 0.048 : 0.015) * bend;
    upper.y += (hind ? 0.013 : 0.006) * bend;
    lower.lerpVectors(joint, wrist, 0.41);
    lower.x += side * (hind ? 0.012 : 0.006) * bend;
    lower.y -= 0.016 * bend;
    lower.z += sign * 0.016 * bend;
    joint.lerp(tmp.lerpVectors(upper, lower, 0.5), 0.193 * bend);
    u.subVectors(wrist, root).cross(UP).negate().normalize();
    if (gait) {
      // The wrist passes straight under the shoulder on every stride.
      // Start on the outside of the shoulder instead, so the pale
      // inner fur stays inside even when the paw crosses vertical.
      axis.subVectors(upper, root).normalize();
      v.set(side, 0.62, 0).cross(axis).normalize();
      u.lerp(v, smooth(0.98, 0.43, unfold)).normalize();
    }
    if (u.lengthSq() < 0.001) u.set(1, 0, 0);
    connect(bones, limb.points, u);
    bones[5].makeRotationFromQuaternion(foot).setPosition(wrist);
    this.toWorld(limb.palm.set(0, 0, -0.076).applyMatrix4(bones[5]));
    this.toWorld(limb.elbow.copy(joint));
  }

  sweep(dt, first) {
    const { time, brush, leap, spread, motion, grasp, directions, gait } = this;
    const p = this.run.p;
    const trail = gait ? gait.trail : motion;
    const curl = (1 - grasp) * (1 - 0.68 * trail) * (1 - leap);
    const turn = clamp(2.7 * p.bank - 0.18 * p.turn, -0.8, 0.8);
    const base = brush[0].copy(this.back[6]);
    base.z -= 0.078;
    for (let i = 1; i < brush.length; i++) {
      const s = (i - 0.5) / (brush.length - 1);
      const wave = sin(time * 2.9 - s * 4.85);
      const ripple = gait
        ? gait.tail * sin(this.stride - 2.8 * s)
        : 0.095 * sin(this.stride - 5 * s) * motion;
      const lift = 0.12 + 0.37 * s + 0.11 * wave + ripple;
      const arc = lift + curl * (1.71 * smooth(0.06, 0.73, s) - 0.43 * smooth(0.8, 1, s));
      const elevation = lerp(arc, -0.12 + 0.31 * s + 0.088 * sin(time * 6 - 6 * s), leap);
      const cant = 0.84 + 0.08 * cos(time * 1.54 - s * 2);
      const lateral = (0.25 + (gait ? 0.31 : 0.58) * trail) * (1 - 0.73 * grasp) * (1 - 0.91 * leap);
      const drift =
        turn * (1.26 * s - 0.28) +
        (0.12 + 0.12 * grasp) * sin(2.13 * time - 4 * s) +
        0.06 * spread * wave +
        lateral * (0.43 + 0.58 * sin(PI * s));
      const side = cant * curl;
      const d = directions[i];
      tmp
        .set(
          sin(side) * sin(elevation) + sin(drift) * cos(elevation),
          cos(side) * sin(elevation),
          cos(drift) * cos(elevation)
        )
        .normalize();
      if (first) d.copy(tmp);
      else
        d.applyQuaternion(this.previousFrame)
          .lerp(tmp, 1 - exp(-(28 - 16 * s) * dt))
          .normalize();
      const last = brush[i - 1];
      const length = 0.09 + 0.008 * leap;
      const next = brush[i].copy(last).addScaledVector(d, length);
      this.clear(next, 0.067 + 0.05 * sin(s * PI));
      d.subVectors(next, last).normalize();
      next.copy(last).addScaledVector(d, length);
    }
    connect(this.tail, brush, u.set(1, -0.28 * curl - turn * 0.38, 0).normalize());
  }
}
