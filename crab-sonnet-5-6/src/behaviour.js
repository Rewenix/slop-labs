import * as THREE from 'three';
import { BODY_HEIGHT, POSES } from './crab.js';
import { makeMorsel, MORSEL_SIZE } from './effects.js';
import { angleDiff, clamp, damp, lerp, smoothstep } from './math.js';
import { groundHeight, SHORE_LIMIT, WALK_RADIUS } from './terrain.js';

const EAT_HEIGHT = 0.45;
const STAND_OFF = 1.3;
const MOUTH = new THREE.Vector3(0.02, -0.14, 0.86);
const CLEARANCE = 1.15;

/** Decides what the crab is doing and moves its body; the gait then places the legs. */
export class Behaviour {
  constructor({ crab, gait, effects, scene, obstacles }) {
    Object.assign(this, { crab, gait, effects, scene, obstacles });
    this.position = crab.root.position;
    this.velocity = new THREE.Vector3();
    this.omega = 0;
    this.target = null;
    this.steering = null;
    this.running = false;
    this.action = null;
    this.burrow = 0;
    this.lift = 0;
    this.squash = 0;
    this.chew = 0;
    this.retract = 0;
    this.foods = [];
    this.wander = true;
    this.idle = 0;
    this.nextWander = 7;
    this.nextGraze = 3;
    this.nextBubble = 2;
    this.sprayTimer = 0;
    this.height = BODY_HEIGHT;
    this.pitch = 0;
    this.roll = 0;
    this.stuck = 0;
    this.facing = false;
    this.time = 0;
    this.status = '';
    this.cameraHeading = 0;

    // Poses for picking food out of the sand, worked out once.
    const [, left] = crab.claws;
    this.grazeDown = crab.solveClaw(left, new THREE.Vector3(-0.28, -0.53, 1.18));
    this.grazeMouth = crab.solveClaw(left, new THREE.Vector3(-MOUTH.x, MOUTH.y, MOUTH.z));
  }

  // ---- commands -----------------------------------------------------------

  /** Nudge a point back inside the walking area and out of the rocks. */
  push(point, clearance = CLEARANCE) {
    for (let pass = 0; pass < 3; pass++) {
      const r = Math.hypot(point.x, point.z);
      if (r > WALK_RADIUS) { point.x *= WALK_RADIUS / r; point.z *= WALK_RADIUS / r; }
      point.z = Math.max(point.z, SHORE_LIMIT);
      for (const rock of this.obstacles) {
        let dx = point.x - rock.x, dz = point.z - rock.z, d = Math.hypot(dx, dz);
        const min = rock.radius + clearance;
        if (d >= min) continue;
        // Dead centre has no "outward", so head for the middle of the beach.
        if (d < 1e-4) { dx = -rock.x; dz = -rock.z; d = Math.hypot(dx, dz); }
        point.x = rock.x + (dx / d) * min;
        point.z = rock.z + (dz / d) * min;
      }
    }
    return point;
  }

  /** The nearest usable destination for a request that may lie anywhere. */
  constrain(point, clearance = CLEARANCE) {
    this.push(point, clearance);
    // Where a rock meets the shore or the edge, those pushes can fight. The middle is always clear.
    for (let step = 0; step < 400 && !this.isClear(point, clearance); step++) {
      point.x *= 0.99;
      point.z *= 0.99;
    }
    return point;
  }

  isClear(point, clearance = CLEARANCE) {
    return Math.hypot(point.x, point.z) <= WALK_RADIUS + 1e-6 && point.z >= SHORE_LIMIT - 1e-6
      && this.obstacles.every(rock => Math.hypot(point.x - rock.x, point.z - rock.z) >= rock.radius + clearance - 1e-6);
  }

  get carried() {
    return this.action?.type === 'held' || this.action?.type === 'falling';
  }

  /** Stop whatever the crab is doing so a new request can start. */
  interrupt() {
    const food = this.action?.food;
    if (food && this.action.carrying) {
      food.userData.falling = true;
      food.userData.speed = 0;
    }
    this.action = null;
    this.chew = 0;
    this.idle = 0;
    this.facing = false;
    for (const claw of this.crab.claws) {
      claw.goal = POSES.rest.slice();
      claw.openGoal = 0.12;
      claw.rate = 8;
    }
  }

  walkTo(point) {
    if (this.carried) return;
    this.interrupt();
    this.target = this.constrain(new THREE.Vector3(point.x, 0, point.z));
    this.stuck = 0;
    this.effects.marker.show(this.target);
  }

  steer(direction, running) {
    this.running = running;
    this.steering = direction;
    if (direction && !this.carried) {
      if (this.action) this.interrupt();
      this.target = null;
      this.idle = 0;
    }
  }

  perform(type) {
    if (this.carried) return;
    this.interrupt();
    this.target = null;
    this.action = { type, t: 0 };
  }

  threaten() { this.perform('threat'); }
  wave() { this.perform('wave'); }

  get buried() { return this.action?.type === 'burrow'; }

  toggleBurrow() {
    if (this.carried) return;
    if (this.buried) this.interrupt();
    else this.perform('burrow');
  }

  feed(point) {
    if (this.foods.length >= 6) return false;
    let at;
    if (point) {
      at = new THREE.Vector3(point.x, 0, point.z);
    } else {
      // Drop it on the viewer's side, so the crab eats facing the camera.
      const angle = this.cameraHeading + (Math.random() - 0.5) * 1.3;
      const distance = 1.9 + Math.random() * 0.9;
      at = new THREE.Vector3(
        this.position.x + Math.sin(angle) * distance, 0, this.position.z + Math.cos(angle) * distance);
    }
    this.constrain(at, 1.5);
    const mesh = makeMorsel(this.scene);
    mesh.position.set(at.x, groundHeight(at.x, at.z) + 2.2, at.z);
    mesh.userData = { falling: true, speed: 0 };
    this.foods.push(mesh);
    // Food wakes a buried or lazing crab.
    if (this.buried || this.action?.type === 'graze') this.interrupt();
    this.target = null;
    return true;
  }

  grab() {
    this.interrupt();
    if (this.burrow > 0.2) this.effects.spray.burst(this.position, 90, 1.1, 1.8);
    this.burrow = 0;
    this.effects.mound.set(this.position, 0);
    this.target = null;
    this.action = { type: 'held', t: 0, goal: this.position.clone().setY(this.position.y + 0.3) };
  }

  dragTo(point) {
    if (this.action?.type !== 'held') return;
    const goal = this.action.goal;
    goal.copy(point);
    const r = Math.hypot(goal.x, goal.z);
    if (r > WALK_RADIUS) { goal.x *= WALK_RADIUS / r; goal.z *= WALK_RADIUS / r; }
    goal.z = Math.max(goal.z, SHORE_LIMIT);
  }

  release() {
    if (this.action?.type !== 'held') return;
    this.action = { type: 'falling', t: 0, speed: 0, safe: this.constrain(this.position.clone()) };
  }

  // ---- per frame ----------------------------------------------------------

  update(dt, { camera, lookAt }) {
    this.time += dt;
    const { crab } = this;
    const root = crab.root;
    const action = this.action;
    if (action) action.t += dt;

    this.updateFood(dt);

    const cameraHeading = Math.atan2(camera.position.x - this.position.x, camera.position.z - this.position.z);
    this.cameraHeading = cameraHeading;
    const desired = new THREE.Vector3();
    let face = null, height = BODY_HEIGHT, pitch = 0, status = 'Keeping an eye on you', retract = 0;
    let chew = 0;
    const [right, left] = crab.claws;

    if (this.steering && !this.carried) {
      desired.copy(this.steering).multiplyScalar(this.running ? 2.5 : 1.45);
    } else if (this.target) {
      const to = this.target.clone().sub(this.position).setY(0);
      const distance = to.length();
      if (distance < 0.07) this.target = null;
      else {
        const top = this.action?.type === 'stroll' ? 0.75 : this.running ? 2.5 : 1.6;
        desired.copy(to).multiplyScalar(Math.min(top, distance * 2.4 + 0.25) / distance);
        // Give up if something keeps the crab from getting there.
        this.stuck = this.velocity.length() < 0.15 || distance > (this.lastDistance ?? 99) - 0.1 * dt ? this.stuck + dt : 0;
        this.lastDistance = distance;
        if (this.stuck > 1.6) this.target = null;
      }
    }
    if (!this.target) this.lastDistance = undefined;

    switch (action?.type) {
      case 'stroll':
        if (!this.target) this.action = null;
        break;

      case 'threat': {
        status = 'Claws up! Back off.';
        face = cameraHeading;
        height = BODY_HEIGHT + 0.1;
        pitch = -0.17;
        retract = action.t < 0.45 ? 0.75 : 0;
        const snap = [0.75, 1.3, 1.85].some(at => action.t > at && action.t < at + 0.17);
        for (const claw of crab.claws) {
          claw.goal = POSES.threat;
          claw.openGoal = snap ? 0.01 : 0.72;
          claw.rate = 11;
        }
        if (action.t > 2.5) this.interrupt();
        break;
      }

      case 'wave': {
        status = 'Waving hello';
        face = cameraHeading;
        height = BODY_HEIGHT + 0.06;
        const swing = 0.5 + 0.5 * Math.sin(action.t * 7.5);
        right.goal = POSES.waveHigh.map((v, i) => lerp(v, POSES.waveOut[i], swing));
        right.openGoal = 0.35 + 0.25 * swing;
        right.rate = 12;
        left.goal = POSES.rest;
        this.roll = damp(this.roll, 0.09, 5, dt);
        if (action.t > 3.4) this.interrupt();
        break;
      }

      case 'burrow':
        status = this.burrow < 0.97 ? 'Digging in' : 'Dug in, keeping watch';
        for (const claw of crab.claws) claw.goal = POSES.tuck;
        break;

      case 'graze': {
        status = 'Sifting the sand for snacks';
        const t = action.t;
        left.rate = 7;
        if (t < 0.7) { left.goal = this.grazeDown; left.openGoal = 0.55; }
        else if (t < 0.95) { left.openGoal = 0.03; }
        else if (t < 2.1) { left.goal = this.grazeMouth; chew = t > 1.35 ? 1 : 0; }
        else this.interrupt();
        height = BODY_HEIGHT - 0.05;
        break;
      }

      case 'eat':
        ({ status, face, height, chew } = this.eat(dt, action, desired));
        break;

      case 'held': {
        status = 'Dangling and not amused';
        desired.set(0, 0, 0);
        face = cameraHeading;
        pitch = -0.3;
        const snap = (action.t % 0.9) < 0.14;
        for (const claw of crab.claws) {
          claw.goal = POSES.held;
          claw.openGoal = snap ? 0.02 : 0.6;
        }
        break;
      }

      case 'falling':
        status = 'Landing';
        desired.set(0, 0, 0);
        break;
    }

    // Idle life: look round, graze, and now and then go for a stroll.
    const free = !this.action && !this.target && !this.steering;
    if (free && this.foods.some(f => !f.userData.falling)) {
      const food = this.foods.filter(f => !f.userData.falling)
        .sort((a, b) => a.position.distanceToSquared(this.position) - b.position.distanceToSquared(this.position))[0];
      this.action = { type: 'eat', food, phase: 'approach', t: 0 };
    } else if (free) {
      this.idle += dt;
      if (this.idle > 2.2 && Math.abs(angleDiff(cameraHeading, root.rotation.y)) > 1.25) this.facing = true;
      if (this.facing) {
        face = cameraHeading;
        if (Math.abs(angleDiff(cameraHeading, root.rotation.y)) < 0.45) this.facing = false;
      }
      if (this.wander && this.idle > this.nextWander) {
        const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * 2.6;
        this.target = this.constrain(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
        this.action = { type: 'stroll', t: 0 };
        this.idle = 0;
        this.stuck = 0;
        this.nextWander = 6 + Math.random() * 7;
      } else if (this.idle > this.nextGraze && this.idle < this.nextWander - 2.5) {
        this.action = { type: 'graze', t: 0 };
        this.nextGraze = 3 + Math.random() * 5;
      }
    } else if (this.action?.type !== 'graze' && this.action?.type !== 'stroll') {
      this.idle = 0;
    }

    // Burrowing.
    const digging = this.buried ? 1 : 0;
    const before = this.burrow;
    this.burrow = clamp(this.burrow + Math.sign(digging - this.burrow) * dt * 0.85, 0, 1);
    if (this.burrow !== before) {
      this.sprayTimer -= dt;
      if (this.sprayTimer <= 0) {
        this.effects.spray.burst(this.position, 14, 1.25, 1.5);
        this.sprayTimer = 0.07;
      }
    }
    if (this.burrow > 0.3) desired.set(0, 0, 0);

    this.move(dt, desired, face, cameraHeading);

    // Height, tilt and lift.
    const sunk = smoothstep(0, 1, this.burrow);
    height = lerp(height, -0.08, sunk);
    this.height = damp(this.height, height, 9, dt);
    this.squash = damp(this.squash, 0, 7, dt);
    const speed = this.velocity.length();
    const bob = Math.sin(this.time * 2) * 0.008 * (1 - sunk) + Math.abs(Math.sin(this.time * 14)) * 0.018 * Math.min(1, speed);
    const heading = root.rotation.y;
    const sideways = this.velocity.x * Math.cos(heading) - this.velocity.z * Math.sin(heading);
    this.pitch = damp(this.pitch, pitch, 8, dt);
    this.roll = damp(this.roll, clamp(-sideways * (this.carried ? 0.09 : 0.03), -0.3, 0.3), 5, dt);
    crab.body.position.y = this.height + bob - this.squash * 0.2;
    crab.body.rotation.set(this.pitch, 0, this.roll);
    root.position.y = groundHeight(this.position.x, this.position.z) + this.lift;
    this.effects.mound.set(this.position, sunk);

    this.gait.update(dt, {
      mode: this.carried ? 'dangle' : 'walk',
      velocity: this.velocity, omega: this.omega, time: this.time, burrow: this.burrow,
    });
    crab.updateClaws(dt);

    this.chew = damp(this.chew, chew, 12, dt);
    this.retract = damp(this.retract, retract, 12, dt);
    crab.updateFace(this.time, this.chew);
    crab.updateEyes(dt, lookAt ?? camera.position, this.retract);
    this.bubble(dt);

    if (status === 'Keeping an eye on you' && speed > 0.2) status = speed > 1.9 ? 'Scuttling!' : 'Sidestepping';
    this.status = status;
  }

  move(dt, desired, face, cameraHeading) {
    const root = this.crab.root;
    if (this.action?.type === 'held') {
      const goal = this.action.goal;
      const previousX = this.position.x, previousZ = this.position.z;
      this.position.x = damp(this.position.x, goal.x, 14, dt);
      this.position.z = damp(this.position.z, goal.z, 14, dt);
      this.lift = damp(this.lift, Math.max(0.15, goal.y - groundHeight(this.position.x, this.position.z)), 14, dt);
      // Remember how fast it is being swung so the body can sway.
      this.velocity.set((this.position.x - previousX) / dt, 0, (this.position.z - previousZ) / dt).clampLength(0, 4);
    } else if (this.action?.type === 'falling') {
      this.velocity.set(0, 0, 0);
      this.action.speed += 11 * dt;
      this.lift -= this.action.speed * dt;
      this.position.x = damp(this.position.x, this.action.safe.x, 9, dt);
      this.position.z = damp(this.position.z, this.action.safe.z, 9, dt);
      if (this.lift <= 0) {
        this.lift = 0;
        this.squash = clamp(this.action.speed * 0.22, 0.2, 1);
        this.position.x = this.action.safe.x;
        this.position.z = this.action.safe.z;
        this.effects.spray.burst(this.position, 110, 1.2, clamp(this.action.speed * 0.4, 0.6, 1.8));
        this.action = null;
        this.idle = 0;
        this.interrupt();
      }
    } else {
      this.velocity.lerp(desired, 1 - Math.exp(-7 * dt));
      if (desired.lengthSq() === 0 && this.velocity.length() < 0.03) this.velocity.set(0, 0, 0);
      this.position.y = 0;
      const previous = this.position.clone();
      this.position.addScaledVector(this.velocity, dt);
      const free = this.position.clone();
      this.push(this.position);
      const pushed = free.sub(this.position);
      // Slide round rocks instead of stopping dead against them.
      if (pushed.lengthSq() > 1e-9 && this.target && this.velocity.length() > 0.2) {
        const tangent = new THREE.Vector3(-pushed.z, 0, pushed.x).normalize();
        const to = this.target.clone().sub(this.position);
        this.push(this.position.addScaledVector(tangent, (Math.sign(tangent.dot(to)) || 1) * dt * 0.9));
        this.stuck = Math.max(0, this.stuck - dt * 0.5);
      }
      // Wedged into a corner: hold position rather than jump out of it.
      if (!this.isClear(this.position)) this.position.copy(previous);
    }

    // Crabs travel sideways, so turn a flank toward the direction of travel.
    let goal = face;
    const speed = this.velocity.length();
    if (goal === null && speed > 0.15 && !this.carried) {
      const travel = Math.atan2(this.velocity.x, this.velocity.z);
      const score = a => Math.abs(angleDiff(a, root.rotation.y)) - 0.6 * Math.cos(a - cameraHeading);
      goal = [travel + Math.PI / 2, travel - Math.PI / 2].sort((a, b) => score(a) - score(b))[0];
    }
    const turn = goal === null ? 0 : clamp(angleDiff(goal, root.rotation.y) * 6, -3.2, 3.2);
    this.omega = damp(this.omega, turn, 14, dt);
    root.rotation.y += this.omega * dt;
  }

  /** A spot an arm's length from the food that no rock or boundary rules out. */
  standingSpot(food) {
    const bearing = Math.atan2(food.x - this.position.x, food.z - this.position.z);
    const spot = new THREE.Vector3();
    for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 1.9, -1.9, 2.5, -2.5, Math.PI]) {
      spot.set(food.x - Math.sin(bearing + turn) * STAND_OFF, 0, food.z - Math.cos(bearing + turn) * STAND_OFF);
      if (this.isClear(spot)) return spot;
    }
    return this.constrain(spot.set(food.x, 0, food.z));
  }

  eat(dt, action, desired) {
    const { crab } = this;
    const [right] = crab.claws;
    const food = action.food;
    const to = food.position.clone().sub(this.position).setY(0);
    const distance = to.length();
    const bearing = Math.atan2(to.x, to.z);
    // Stand slightly to one side so the right claw lines up with the food.
    const facing = bearing - Math.asin(clamp(0.2 / Math.max(distance, 0.3), -1, 1));
    const next = phase => { action.phase = phase; action.t = 0; action.stand = undefined; };
    const result = { status: 'Smells lunch', face: null, height: BODY_HEIGHT, chew: 0 };

    if (action.phase === 'approach') {
      // Chosen once, so the goal does not slide about as the crab moves.
      action.stand ??= this.standingSpot(food.position);
      const stand = action.stand.clone();
      const gap = stand.sub(this.position).setY(0);
      const remaining = gap.length();
      if (remaining > 0.09) {
        desired.copy(gap).multiplyScalar(Math.min(1.7, remaining * 2.6 + 0.2) / remaining);
        if (distance < 2.2) result.face = facing;
      } else {
        next('turn');
      }
      if (action.t > 10) this.discard(food);
    } else if (action.phase === 'turn') {
      result.face = facing;
      if (Math.abs(angleDiff(facing, this.crab.root.rotation.y)) < 0.07 && this.velocity.length() < 0.08) {
        next('reach');
        const root = crab.root;
        root.updateMatrixWorld(true);
        const local = root.worldToLocal(food.position.clone());
        local.y -= EAT_HEIGHT;
        action.pose = crab.solveClaw(right, local);
      } else if (action.t > 3) {
        next('approach');
      }
    } else if (action.phase === 'reach') {
      result.status = 'Grabbing a bite';
      result.height = EAT_HEIGHT;
      right.goal = action.pose;
      right.openGoal = action.t < 0.6 ? 0.65 : 0.08;
      right.rate = 9;
      if (action.t > 0.85) {
        action.carrying = true;
        action.grabbedFrom = food.position.clone();
        action.mouthPose = crab.solveClaw(right, MOUTH);
        next('lift');
      }
    } else {
      // lift, then chew
      result.status = 'Munching';
      right.goal = action.mouthPose;
      right.openGoal = 0.08;
      right.rate = 7;
      crab.root.updateMatrixWorld(true);
      const tip = right.tip.getWorldPosition(new THREE.Vector3());
      // Ease the morsel from where it lay into the pincers.
      const settle = action.phase === 'lift' ? smoothstep(0, 0.2, action.t) : 1;
      food.position.lerpVectors(action.grabbedFrom, tip, settle);
      if (action.phase === 'lift') {
        if (action.t > 0.75) next('chew');
      } else {
        result.chew = 1;
        const bites = Math.floor(action.t / 0.7);
        food.scale.setScalar(Math.min(food.scale.x, MORSEL_SIZE * Math.max(0.15, 1 - bites * 0.27)));
        right.goal = action.mouthPose.map((v, i) => v + (i === 4 ? Math.sin(action.t * 9) * 3 : 0));
        if (action.t > 2.5) this.discard(food);
      }
    }
    return result;
  }

  discard(food) {
    this.scene.remove(food);
    this.foods.splice(this.foods.indexOf(food), 1);
    if (this.action?.food === food) {
      this.action.carrying = false;
      this.interrupt();
    }
  }

  updateFood(dt) {
    for (const food of this.foods) {
      if (!food.userData.falling) continue;
      food.userData.speed += 8 * dt;
      food.position.y -= food.userData.speed * dt;
      const floor = groundHeight(food.position.x, food.position.z) + food.scale.x * 0.6;
      if (food.position.y <= floor) {
        food.position.y = floor;
        food.userData.falling = false;
        this.effects.spray.burst(food.position, 16, 0.12, 0.7);
      }
    }
  }

  bubble(dt) {
    this.nextBubble -= dt;
    if (this.nextBubble > 0 || this.burrow > 0.5) return;
    const at = this.crab.body.localToWorld(new THREE.Vector3(0, -0.11, 0.7));
    this.effects.bubbles.emit(at);
    if (this.chew > 0.5 || this.action?.type === 'held') this.nextBubble = 0.12;
    else {
      // Bubbles come in little frothing runs.
      this.burstLeft = this.burstLeft > 0 ? this.burstLeft - 1 : 3 + Math.floor(Math.random() * 6);
      this.nextBubble = this.burstLeft > 0 ? 0.13 : 4 + Math.random() * 6;
    }
  }
}
