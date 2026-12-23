// What the crab does: an alternating sideways gait with planted feet, plus idling,
// feeding, a threat display and running away. All timing is in seconds.

import { Matrix4, Quaternion, Vector3 } from '../vendor/three.js';
import { POSES, aim } from './crab.js';
import { ROAM, SEGMENTS, sandHeight } from './beach.js';
import { TAU, clamp, lerp, random, smooth } from './math.js';

const V = (x, y, z) => new Vector3(x, y, z);
const wrap = a => a - TAU * Math.round(a / TAU);
const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));

// Neighbouring legs, and the two sides, work half a cycle apart with a slight ripple.
const PHASE = [[0, 0.5, 0.07, 0.57], [0.52, 0.03, 0.59, 0.1]];
const SWING = 0.44; // share of the cycle a foot spends in the air
const TOP_SPEED = 2.5;
const STAND = 0.6;

const tmp = V(), tmp2 = V(), foot = V(), q = new Quaternion(), inverse = new Matrix4();

export class Behaviour {
  constructor(crab, beach, { restless = true } = {}) {
    this.crab = crab;
    this.beach = beach;
    this.restless = restless;
    this.rnd = random(20261223);
    this.x = 0; this.z = 0; this.yaw = 0;
    this.vx = 0; this.vz = 0; this.spin = 0;
    this.goal = null; // { x, z, yaw?, fast? }
    this.phase = 0;
    this.time = 0;
    this.height = STAND; this.heightSpeed = 0; this.crouch = 0;
    this.pitch = 0; this.roll = 0; this.rear = 0;
    this.alarm = 0; this.pokes = []; this.threatUntil = 0; this.flinch = 0; this.nextSnap = 0;
    this.face = null; // yaw to turn towards while threatening
    this.gaze = null; this.gazeYaw = 0; this.gazePitch = 0; this.fold = 0;
    this.saccade = [0, 0]; this.nextSaccade = 1;
    this.nextIdle = 5; this.nextFidget = 2.5; this.fidget = [null, null];
    this.snacks = []; this.meal = null;
    this.chew = 0; this.mouth = 0;
    this.claws = crab.sides.map(() => ({ pose: POSES.rest, rate: 5, open: null, aimAt: null, now: {
      merus: POSES.rest.merus.clone(), carpus: POSES.rest.carpus.clone(), hand: POSES.rest.hand.clone(), open: 0.05,
    } }));

    this.feet = crab.sides.map((side, s) => crab.homes().map((home, i) => {
      const p = this.toWorld(home[0] * side.sign, home[1]);
      beach.prints.add(...p, 0, 0.11, 0.6);
      return { x: p[0], y: sandHeight(...p), z: p[1], from: V(), swing: 1, time: 0.25, lift: 0.18, s, i };
    }));
    this.height = STAND + this.#ground();
    this.#pose();
  }

  toWorld(lx, lz, x = this.x, z = this.z, yaw = this.yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return [x + lx * c + lz * s, z - lx * s + lz * c];
  }

  get moving() { return Math.hypot(this.vx, this.vz) > 0.06 || Math.abs(this.spin) > 0.12; }

  /* ------------------------------------------------------------ requests */

  walkTo(x, z, options = {}) {
    const r = Math.hypot(x, z), k = r > ROAM ? ROAM / r : 1;
    this.goal = { x: x * k, z: z * k, ...options };
    this.#dropMeal();
    this.nextIdle = this.time + 9;
  }

  /** Steer with the keyboard: a world-space direction, or null to stop. */
  drive(dx, dz) {
    this.walkTo(this.x + dx * 0.9, this.z + dz * 0.9, { driven: true });
  }

  /** Someone touched the crab, from the direction of (fromX, fromZ). */
  poke(fromX, fromZ) {
    const t = this.time;
    this.pokes = this.pokes.filter(p => t - p < 6);
    this.pokes.push(t);
    this.flinch = 1;
    this.heightSpeed = -1.6;
    this.goal = null;
    this.#dropMeal();
    this.nextIdle = t + 8;
    const towards = Math.atan2(fromX - this.x, fromZ - this.z);
    if (this.pokes.length >= 3) {
      // Enough: run for it, sideways, to whichever flank has more room.
      this.pokes.length = 0;
      this.threatUntil = 0;
      const [left, right] = [0.6, -0.6].map(turn => {
        const a = towards + turn * Math.PI;
        return [this.x + Math.sin(a) * 3, this.z + Math.cos(a) * 3];
      });
      this.walkTo(...(Math.hypot(...left) < Math.hypot(...right) ? left : right), { fast: true });
      return 'flee';
    }
    this.threatUntil = t + 3.1;
    this.nextSnap = t + 0.75;
    this.face = towards;
    return 'threaten';
  }

  /** Drop a snack mesh onto the beach; it falls from wherever it is. */
  addSnack(mesh) {
    this.snacks.push({ mesh, held: false, rested: false, speed: 0 });
    this.nextIdle = this.time + 6;
  }

  #fall(dt) {
    for (const snack of this.snacks) {
      if (snack.held || snack.rested) continue;
      const p = snack.mesh.position, floor = sandHeight(p.x, p.z) + 0.04;
      snack.speed -= 12 * dt;
      p.y += snack.speed * dt;
      if (p.y > floor) continue;
      p.y = floor;
      if (snack.speed < -2.2) {
        snack.speed *= -0.22;
        this.beach.prints.add(p.x, p.z, 0, 0.3, 0.3);
      } else {
        snack.rested = true;
      }
    }
  }

  /* --------------------------------------------------------------- meals */

  #dropMeal() {
    const { meal } = this;
    if (!meal) return;
    if (meal.held) {
      Object.assign(meal.snack, { held: false, rested: false, speed: 0 });
    }
    this.meal = null;
    for (const c of this.claws) c.aimAt = null;
  }

  #dine(dt) {
    const t = this.time;
    if (!this.meal) {
      const ready = this.snacks.filter(s => s.rested);
      if (!ready.length || this.goal || t < this.threatUntil + 0.6) return;
      const near = s => Math.hypot(s.mesh.position.x - this.x, s.mesh.position.z - this.z);
      const snack = ready.sort((a, b) => near(a) - near(b))[0];
      this.meal = { snack, stage: 'approach', since: t, side: null, held: false };
    }
    const { meal } = this;
    const p = meal.snack.mesh.position;
    const dx = p.x - this.x, dz = p.z - this.z, far = Math.hypot(dx, dz);
    const age = t - meal.since;
    const next = stage => { meal.stage = stage; meal.since = t; };

    if (meal.stage === 'approach') {
      const yaw = Math.atan2(dx, dz);
      if (meal.yaw === undefined || far > 2.6) meal.yaw = yaw;
      if (meal.side === null || far > 2.6) meal.side = this.rnd() < 0.5 ? 0 : 1;
      const reach = this.#reachPoint(meal.side);
      const [ox, oz] = this.toWorld(reach.x, reach.z, 0, 0, meal.yaw);
      this.goal = { x: p.x - ox, z: p.z - oz, yaw: meal.yaw, exact: true };
      const off = Math.hypot(this.goal.x - this.x, this.goal.z - this.z);
      if (off < 0.07 && Math.abs(wrap(meal.yaw - this.yaw)) < 0.07) { this.goal = null; next('reach'); }
      else if (age > 14) { this.goal = null; next('reach'); }
    } else if (meal.stage === 'reach') {
      this.#useClaw(meal.side, POSES.reach, 6, null, p);
      if (age > 0.75) next('grab');
    } else if (meal.stage === 'grab') {
      this.#useClaw(meal.side, POSES.grab, 9, null, p);
      if (age > 0.4) {
        meal.held = true;
        meal.snack.held = true;
        meal.offset = this.#pinchWorld(meal.side).sub(p).multiplyScalar(-1);
        meal.turn = meal.snack.mesh.quaternion.clone();
        meal.amount = 1;
        next('lift');
      }
    } else if (meal.stage === 'lift' || meal.stage === 'chew') {
      const nibble = meal.stage === 'chew' ? Math.sin(t * 9) * 0.012 : 0;
      if (meal.stage === 'lift' && age < 0.4) this.#useClaw(meal.side, POSES.raise, 8); // clear the sand first
      else this.#useClaw(meal.side, POSES.eat, 5, 0.1, null, V(0.05 * (meal.side ? -1 : 1), -0.13 + nibble, 0.66 + nibble));
      meal.offset.multiplyScalar(Math.exp(-6 * dt));
      p.copy(this.#pinchWorld(meal.side)).add(meal.offset);
      if (meal.stage === 'lift' && age > 1.3) next('chew');
      if (meal.stage === 'chew') {
        this.chew = 1;
        const bite = Math.floor(age / 0.85) + smooth(0.55, 0.85, age % 0.85);
        meal.amount = clamp(1 - bite / 7);
        meal.snack.mesh.scale.setScalar(Math.max(0.001, meal.amount ** 0.6));
        if (meal.amount <= 0.02) {
          meal.snack.mesh.removeFromParent();
          this.snacks.splice(this.snacks.indexOf(meal.snack), 1);
          this.meal = null;
          this.nextIdle = t + 6;
          this.onFed?.();
        }
      }
    }
  }

  /** Where food must lie, seen from the crab, for the fingertips to close on it. */
  #reachPoint(side) {
    this.reachCache ??= this.claws.map((claw, s) => {
      this.crab.setClaw(s, POSES.grab);
      const { hand } = this.crab.sides[s].claw;
      const tips = this.crab.pinch(s, V());
      const wrist = hand.position.clone();
      wrist.x *= this.crab.sides[s].sign;
      const length = tips.distanceTo(wrist), drop = wrist.y + STAND - 0.1; // height of the wrist above the food
      const flat = tips.sub(wrist).setY(0).normalize();
      const point = wrist.addScaledVector(flat, Math.sqrt(Math.max(0.1, length ** 2 - drop ** 2)));
      this.crab.setClaw(s, claw.now);
      return point;
    });
    return this.reachCache[side];
  }

  #pinchWorld(side) { return this.crab.body.localToWorld(this.crab.pinch(side, V())); }

  #useClaw(side, pose, rate, open = null, aimAt = null, aimBody = null) {
    Object.assign(this.claws[side], { pose, rate, open, aimAt, aimBody, used: this.time });
  }

  /* ------------------------------------------------------------- walking */

  #steer(dt) {
    const threat = this.time < this.threatUntil;
    let wantX = 0, wantZ = 0, wantYaw = this.yaw;
    const { goal } = this;
    if (goal && !threat) {
      const dx = goal.x - this.x, dz = goal.z - this.z, dist = Math.hypot(dx, dz);
      const top = goal.fast ? TOP_SPEED * 1.45 : TOP_SPEED;
      if (dist > (goal.exact ? 0.02 : 0.06)) {
        const heading = Math.atan2(-dz, dx); // yaw that puts +x along the path
        const a = wrap(heading - this.yaw), b = wrap(heading + Math.PI - this.yaw);
        const turn = Math.abs(a) < Math.abs(b) ? a : b;
        if (dist > 0.7 && !(goal.yaw !== undefined && dist < 1.3)) wantYaw = this.yaw + turn;
        else if (goal.yaw !== undefined) wantYaw = this.yaw + wrap(goal.yaw - this.yaw);
        const sideways = Math.abs(Math.cos(turn));
        const speed = Math.min(top * lerp(0.4, 1, sideways), dist * 3.2 + 0.04);
        wantX = (dx / dist) * speed; wantZ = (dz / dist) * speed;
      } else if (goal.yaw !== undefined) {
        wantYaw = this.yaw + wrap(goal.yaw - this.yaw);
        if (Math.abs(wantYaw - this.yaw) < 0.04 && !goal.exact) this.goal = null;
      } else {
        this.goal = null;
      }
    } else if (threat && this.face !== null) {
      wantYaw = this.yaw + wrap(this.face - this.yaw);
    }
    const accel = 11 * dt;
    const ax = wantX - this.vx, az = wantZ - this.vz, al = Math.hypot(ax, az);
    const k = al > accel ? accel / al : 1;
    this.vx += ax * k; this.vz += az * k;
    const err = wantYaw - this.yaw;
    const wantSpin = clamp(err * 5, -2.8, 2.8);
    this.spin += clamp(wantSpin - this.spin, -16 * dt, 16 * dt);
    if (Math.abs(err) < 0.01 && Math.abs(this.spin) < 0.05) this.spin = 0;
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.yaw = wrap(this.yaw + this.spin * dt);
  }

  #home(f, ahead) {
    const [hx, hz] = this.crab.homes()[f.i];
    const wide = this.time < this.threatUntil ? 1.05 : 1;
    return this.toWorld(hx * wide * (f.s ? -1 : 1), hz * wide,
      this.x + this.vx * ahead, this.z + this.vz * ahead, this.yaw + this.spin * ahead);
  }

  #lift(f, time, height) {
    f.from.set(f.x, f.y, f.z);
    f.swing = 0; f.time = time; f.lift = height;
  }

  #walk(dt) {
    const speed = Math.hypot(this.vx, this.vz) + Math.abs(this.spin) * 1.2;
    const rate = Math.max(1.25, ((1 - SWING) * speed) / 0.6);
    const active = speed > 0.09;
    if (active) this.phase = (this.phase + rate * dt) % 1;
    const aloft = this.feet.flat().filter(f => f.swing < 1).length;

    for (const side of this.feet) for (const f of side) {
      if (f.swing >= 1) {
        const [hx, hz] = this.#home(f, 0);
        const drift = Math.hypot(f.x - hx, f.z - hz);
        if (active) {
          const p = (this.phase + PHASE[f.s][f.i]) % 1;
          if (p < SWING * 0.6 && drift > 0.03) this.#lift(f, ((SWING - p) / rate), 0.15 + 0.045 * Math.min(speed, 3));
          else if (drift > 0.62) this.#lift(f, 0.13, 0.12);
        }
        // Never drag a foot: if the body outruns it, step at once.
        if (f.swing >= 1 && this.crab.sides[f.s].legs[f.i].stretch > 0.965) this.#lift(f, 0.12, 0.1);
        if (!active && f.swing >= 1 && drift > 0.075 && aloft < 4) {
          const busy = [side[f.i - 1], side[f.i + 1], this.feet[1 - f.s][f.i]].some(n => n && n.swing < 1);
          if (!busy) this.#lift(f, 0.24, 0.11);
        }
      }
      if (f.swing < 1) {
        f.swing = Math.min(1, f.swing + dt / f.time);
        const left = (1 - f.swing) * f.time;
        const [tx, tz] = this.#home(f, active ? left + ((1 - SWING) / rate) * 0.5 : 0);
        const e = f.swing * f.swing * (3 - 2 * f.swing);
        const px = f.x, pz = f.z;
        f.x = lerp(f.from.x, tx, e);
        f.z = lerp(f.from.z, tz, e);
        const lift = Math.sin(Math.PI * f.swing ** 0.85) * f.lift;
        f.y = lerp(f.from.y, sandHeight(f.x, f.z), e) + lift;
        if (f.swing >= 1) {
          f.y = sandHeight(f.x, f.z) - 0.012;
          this.beach.prints.add(f.x, f.z, -Math.atan2(pz - f.z || 1e-5, px - f.x || 1e-5) + 0.0001, 0.11 + 0.02 * this.rnd(), clamp(0.5 + speed * 0.16, 0, 0.9));
        }
      }
    }
  }

  #ground() {
    let sum = 0;
    for (const [lx, lz] of [[0.9, 0], [-0.9, 0], [0, 0.6], [0, -0.6], [0, 0]]) sum += sandHeight(...this.toWorld(lx, lz));
    return sum / 5;
  }

  /* ---------------------------------------------------------------- body */

  #carry(dt) {
    const t = this.time, threat = t < this.threatUntil;
    const speed = Math.hypot(this.vx, this.vz);
    const dining = this.meal && this.meal.stage !== 'approach';
    this.rear = damp(this.rear, threat ? 1 : 0, threat ? 7 : 4, dt);
    this.crouch = damp(this.crouch, dining ? 1 : 0, 4, dt);
    const stand = STAND + 0.07 * smooth(0.1, 1.2, speed) + 0.13 * this.rear - 0.04 * this.crouch;
    const breathe = 0.006 * Math.sin(t * 1.7) + 0.013 * smooth(0.2, 1.5, speed) * Math.sin(this.phase * TAU * 2);
    const target = this.#ground() + stand + breathe;
    this.heightSpeed += ((target - this.height) * 210 - this.heightSpeed * 22) * dt;
    this.height += this.heightSpeed * dt;

    const e = 0.8;
    const slopeX = (sandHeight(...this.toWorld(e, 0)) - sandHeight(...this.toWorld(-e, 0))) / (2 * e);
    const slopeZ = (sandHeight(...this.toWorld(0, e)) - sandHeight(...this.toWorld(0, -e))) / (2 * e);
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const side = this.vx * c - this.vz * s; // speed along the crab's own x
    this.pitch = damp(this.pitch, -Math.atan(slopeZ) * 0.7 - 0.3 * this.rear + 0.05 * this.crouch, 9, dt);
    this.roll = damp(this.roll, Math.atan(slopeX) * 0.7 + 0.02 * side + 0.016 * smooth(0.2, 1.5, speed) * Math.sin(this.phase * TAU), 9, dt);
  }

  #fidgets() {
    const t = this.time, busy = this.goal || this.meal || this.snacks.length || t < this.threatUntil;
    if (this.restless && !busy && t > this.nextIdle) {
      // Left alone, it wanders a little.
      const a = this.rnd() * TAU, r = 0.5 + 1.5 * this.rnd();
      let x = this.x + Math.sin(a) * r, z = this.z + Math.cos(a) * r;
      if (Math.hypot(x, z) > 2.2) { x *= 0.5; z *= 0.5; }
      this.goal = { x, z };
      this.nextIdle = t + 7 + 7 * this.rnd();
    }
    if (t > this.nextFidget) {
      this.nextFidget = t + 1.2 + 2.6 * this.rnd();
      const s = this.rnd() < 0.5 ? 0 : 1;
      const roll = this.rnd();
      this.fidget[s] = roll < 0.4 ? [POSES.tuck, 0] : roll < 0.62 ? [POSES.rest, 0.3] : null;
    }
    if (t > this.nextSaccade) {
      this.nextSaccade = t + 0.5 + 2.2 * this.rnd();
      this.saccade = [(this.rnd() - 0.5) * 0.5, (this.rnd() - 0.5) * 0.3];
    }
  }

  #gesture(dt) {
    const t = this.time, threat = t < this.threatUntil;
    const dining = this.meal && this.meal.stage !== 'approach';
    this.claws.forEach((claw, s) => {
      if (claw.used !== t) {
        claw.aimAt = claw.aimBody = null;
        if (threat) {
          claw.pose = POSES.threat;
          claw.rate = 9;
          claw.open = 0.72 + 0.08 * Math.sin(t * 5 + s);
          const snap = t - this.nextSnap - s * 0.12;
          if (snap > 0 && snap < 0.16) claw.open = 0;
          if (snap > 0.55) this.nextSnap = t + 0.35;
        } else {
          const f = this.fidget[s];
          claw.pose = dining ? POSES.aside : f && !this.moving ? f[0] : this.moving ? POSES.tuck : POSES.rest;
          claw.rate = 3.5;
          claw.open = f && !this.moving && !dining ? Math.max(0, f[1] * Math.sin(t * 7)) : null;
        }
      }
      const { now, pose, rate } = claw;
      const k = 1 - Math.exp(-rate * dt);
      now.merus.slerp(pose.merus, k);
      now.carpus.slerp(pose.carpus, k * 0.92);
      let hand = pose.hand;
      const goal = claw.aimAt ? this.crab.body.worldToLocal(tmp.copy(claw.aimAt)) : claw.aimBody ? tmp.copy(claw.aimBody) : null;
      if (goal) {
        // Point the hand so the fingertips meet the target exactly.
        goal.x *= this.crab.sides[s].sign;
        const { hand: mesh } = this.crab.sides[s].claw;
        goal.sub(mesh.position);
        aim(q, goal, pose.handUp);
        hand = q;
      }
      now.hand.slerp(hand, k * 0.92);
      const open = claw.open ?? pose.open;
      now.open = damp(now.open, open, open < now.open ? 26 : 12, dt);
      this.crab.setClaw(s, now);
    });
  }

  #look(dt) {
    const t = this.time;
    this.flinch = Math.max(0, this.flinch - dt * 2.6);
    this.fold = damp(this.fold, this.flinch > 0.25 ? 1 : 0, this.flinch > 0.25 ? 40 : 7, dt);
    let yaw = this.saccade[0], pitch = this.saccade[1];
    const target = this.meal ? this.meal.snack.mesh.position : this.gaze;
    if (target) {
      const p = this.crab.body.worldToLocal(tmp.copy(target)).sub(tmp2.set(0, 0.05, 0.55));
      yaw = clamp(Math.atan2(p.x, Math.max(0.15, p.z + 0.6)), -1.1, 1.1) + yaw * 0.12;
      pitch = clamp(Math.atan2(p.y, Math.hypot(p.x, p.z)), -0.8, 0.8) + pitch * 0.12;
    }
    this.gazeYaw = damp(this.gazeYaw, yaw, 11, dt);
    this.gazePitch = damp(this.gazePitch, pitch, 11, dt);
    this.crab.setEyes(this.gazeYaw, this.gazePitch, this.fold);

    this.mouth = damp(this.mouth, this.chew ? 0.55 + 0.45 * Math.sin(t * 11) : 0.06 + 0.05 * Math.sin(t * 1.9), 14, dt);
    this.crab.setMouth(this.mouth, this.chew ? Math.sin(t * 13) : 0.25 * Math.sin(t * 2.6));
    this.crab.setFeelers(t, this.rear);
    this.chew = 0;
  }

  #pose() {
    const { root, body } = this.crab;
    root.position.set(this.x, 0, this.z);
    root.rotation.y = this.yaw;
    body.position.set(0, this.height, -0.1 * this.rear);
    body.rotation.set(this.pitch, 0, this.roll, 'YXZ');
    root.updateMatrixWorld(true);
    inverse.copy(body.matrixWorld).invert();

    const from = this.beach.uniforms.uFrom.value, to = this.beach.uniforms.uTo.value;
    let n = 0;
    const segment = (side, a, b, r) => {
      tmp.copy(a); tmp.x *= side.sign; tmp.applyMatrix4(body.matrixWorld);
      from[n].set(tmp.x, tmp.y, tmp.z, r);
      tmp.copy(b); tmp.x *= side.sign;
      to[n++].copy(tmp.applyMatrix4(body.matrixWorld));
    };
    this.crab.sides.forEach((side, s) => {
      side.legs.forEach((leg, i) => {
        const f = this.feet[s][i];
        this.crab.setLeg(s, i, foot.set(f.x, f.y, f.z).applyMatrix4(inverse));
        segment(side, leg.knee, leg.ankle, 0.065);
        segment(side, leg.ankle, leg.tip, 0.035);
      });
      const { claw } = side;
      segment(side, claw.carpus.position, claw.hand.position, 0.15);
      tmp2.set(0.8, -0.06, 0).applyQuaternion(claw.hand.quaternion).add(claw.hand.position);
      segment(side, claw.hand.position, foot.copy(tmp2), 0.17);
    });
    if (n > SEGMENTS) throw Error('Too many shading segments');
    this.beach.follow(this.x, this.z, body.matrixWorld);
  }

  update(dt) {
    this.time += dt;
    this.#fidgets();
    this.#fall(dt);
    this.#dine(dt);
    this.#steer(dt);
    this.#walk(dt);
    this.#carry(dt);
    this.#gesture(dt);
    this.#look(dt);
    this.#pose();
  }
}
