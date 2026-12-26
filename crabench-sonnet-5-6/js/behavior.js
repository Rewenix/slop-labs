// What the crab decides to do: walk, graze, threaten, back away and feed.
import { Mesh, MeshPhysicalMaterial, MeshStandardMaterial, TetrahedronGeometry, Vector2, Vector3 } from 'three';
import { buildShrimp } from './crab-model.js';
import { MOUTH, POSES } from './crab.js';
import { clamp, damp, rng, smooth, wrapAngle } from './noise.js';

const BOUNDS = { x: 3.8, near: 3.2, far: -3.1 };
const REACH = 1.24; // how far ahead of its centre the crab picks up food
const FOOD_REST = 0.055;

const clampPoint = point => {
  point.x = clamp(point.x, -BOUNDS.x, BOUNDS.x);
  point.y = clamp(point.y, BOUNDS.far, BOUNDS.near);
  return point;
};

function makeFood() {
  const mesh = new Mesh(buildShrimp(), new MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.12,
  }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export class Behaviour {
  constructor(crab, world, scene, camera) {
    this.crab = crab;
    this.world = world;
    this.camera = camera;
    this.random = rng(101);
    this.time = 0;
    this.state = 'idle';
    this.stateTime = 0;
    this.goal = null;
    this.face = null;
    this.keys = new Vector2();
    this.wander = true;
    this.quiet = 0;
    this.status = 'Resting';
    this.lastProvoked = -100;
    this.fidget = null;
    this.nextFidget = 2.5;
    this.nextWander = 6;
    this.nextGlance = 1;
    this.nextFoam = 14;
    this.glance = new Vector3(0.5, 0.4, 6);
    this.pointer = new Vector3();
    this.pointerUntil = 0;
    this.startled = 0;

    this.food = makeFood();
    this.food.visible = false;
    this.foodHeld = false;
    this.foodResting = false;
    this.foodSpeed = 0;
    this.amount = 1; // how much of the morsel is left
    this.grab = 0;
    this.biter = null;
    scene.add(this.food);

    const crumbGeometry = new TetrahedronGeometry(1);
    const crumbMaterial = new MeshStandardMaterial({ color: 0xf3a98a, roughness: 0.5 });
    this.crumbs = Array.from({ length: 28 }, () => {
      const mesh = new Mesh(crumbGeometry, crumbMaterial);
      mesh.visible = false;
      mesh.castShadow = true;
      scene.add(mesh);
      return { mesh, velocity: new Vector3(), age: 0 };
    });
    this.nextCrumb = 0;

    crab.footfall = (x, z, angle) => world.footprint(x, z, angle);
  }

  /* ---------------------------------------------------------------- commands */

  enter(state) {
    this.state = state;
    this.stateTime = 0;
    this.goal = null;
    this.face = null;
    this.fidget = null;
  }

  cameraAngle() {
    return Math.atan2(this.camera.position.x - this.crab.pos.x, this.camera.position.z - this.crab.pos.y);
  }

  travel(point, { face = null, speed = 1.1, turn = 1.7 } = {}) {
    this.goal = { point: clampPoint(point), face, speed, turn };
  }

  walkTo(point) {
    this.quiet = 0;
    this.releaseFood();
    this.enter('walk');
    this.travel(new Vector2(point.x, point.z), { speed: 1.2 });
  }

  provoke() {
    this.quiet = 0;
    this.releaseFood();
    const again = this.state === 'display' || this.time - this.lastProvoked < 4.5;
    this.lastProvoked = this.time;
    this.startled = 0.32;
    if (again && this.state !== 'retreat') {
      this.enter('retreat');
      const away = this.cameraAngle() + Math.PI + (this.random() - 0.5) * 1.6;
      const point = new Vector2(this.crab.pos.x + Math.sin(away) * 1.9, this.crab.pos.y + Math.cos(away) * 1.9);
      this.travel(point, { face: this.cameraAngle(), speed: 1.9, turn: 2.6 });
    } else {
      this.enter('display');
    }
  }

  snapClaws() {
    this.quiet = 0;
    if (this.state === 'eat') return;
    for (const [i, claw] of this.crab.claws.entries()) this.crab.snap(claw, i * 0.14);
    if (this.state === 'idle') this.fidget = { kind: 'show', time: 0, duration: 0.95 };
  }

  dropFood() {
    this.quiet = 0;
    const crab = this.crab;
    const angle = this.cameraAngle() + (this.random() < 0.5 ? -1 : 1) * (0.35 + this.random() * 0.75);
    const distance = 1.85 + this.random() * 0.7;
    const spot = clampPoint(new Vector2(crab.pos.x + Math.sin(angle) * distance, crab.pos.y + Math.cos(angle) * distance));
    this.releaseFood();
    this.food.position.set(spot.x, this.world.height(spot.x, spot.y) + 1.25, spot.y);
    this.food.rotation.set(0.3, this.random() * Math.PI * 2, 0.2);
    this.amount = 1;
    this.food.scale.setScalar(1);
    this.food.visible = true;
    this.startFall();
    this.enter('notice');
  }

  startFall() {
    this.foodResting = false;
    this.foodSpeed = 0;
    this.bounced = false;
  }

  /** Let go of the food; it drops to the sand and waits to be found again. */
  releaseFood() {
    if (!this.foodHeld) return;
    this.foodHeld = false;
    this.startFall();
  }

  setWander(on) {
    this.wander = on;
    if (!on && this.state === 'idle') this.goal = null;
    this.nextWander = this.time + 1.5;
    this.quiet = 10;
  }

  look(point) {
    this.pointer.copy(point);
    this.pointerUntil = this.time + 2.5;
  }

  /* ---------------------------------------------------------------- movement */

  steer(dt) {
    const crab = this.crab;
    const velocity = new Vector2();
    let turn = 0;

    if (this.keys.lengthSq() > 0) {
      const heading = this.bestHeading(this.keys.x, this.keys.y);
      turn = clamp(wrapAngle(heading - crab.heading) * 3.5, -1.9, 1.9);
      velocity.copy(this.keys).normalize().multiplyScalar(1.3 * this.sideways(this.keys.x, this.keys.y));
      const next = clampPoint(new Vector2().copy(crab.pos).addScaledVector(velocity, 0.1));
      velocity.copy(next).sub(crab.pos).divideScalar(0.1);
    } else if (this.goal) {
      const { point, face, speed, turn: maxTurn } = this.goal;
      const delta = point.clone().sub(crab.pos);
      const distance = delta.length();
      let heading = crab.heading;
      if (face !== null) heading = face;
      else if (distance > 0.7) heading = this.bestHeading(delta.x, delta.y);
      const error = wrapAngle(heading - crab.heading);
      turn = clamp(error * 3.5, -maxTurn, maxTurn);
      if (distance > 0.035) {
        velocity.copy(delta).divideScalar(distance)
          .multiplyScalar(speed * this.sideways(delta.x, delta.y) * clamp(distance * 2.6, 0.22, 1));
      } else if (face === null || Math.abs(error) < 0.12) {
        this.goal = null;
      }
    } else if (this.face !== null) {
      turn = clamp(wrapAngle(this.face - crab.heading) * 3, -2.2, 2.2);
    }

    crab.velocity.x = damp(crab.velocity.x, velocity.x, 7, dt);
    crab.velocity.y = damp(crab.velocity.y, velocity.y, 7, dt);
    crab.turnRate = damp(crab.turnRate, turn, 9, dt);
    crab.heading = wrapAngle(crab.heading + crab.turnRate * dt);
    crab.pos.addScaledVector(crab.velocity, dt);
  }

  /** Crabs walk sideways: pick whichever flank leads, preferring to keep the face in view. */
  bestHeading(dx, dz) {
    const along = Math.atan2(dx, dz);
    const camera = this.cameraAngle();
    const cost = h => Math.abs(wrapAngle(h - this.crab.heading)) + Math.abs(wrapAngle(h - camera)) * 0.55;
    const a = along + Math.PI / 2;
    const b = along - Math.PI / 2;
    return cost(a) < cost(b) ? a : b;
  }

  /** Full speed sideways, slower head first or in reverse. */
  sideways(dx, dz) {
    const length = Math.hypot(dx, dz) || 1;
    const along = Math.abs((Math.sin(this.crab.heading) * dx + Math.cos(this.crab.heading) * dz) / length);
    return 1 - along * 0.5;
  }

  /* ---------------------------------------------------------------- update */

  update(dt) {
    this.time += dt;
    this.stateTime += dt;
    this.quiet += dt;
    const crab = this.crab;
    const moving = crab.velocity.length() > 0.14;

    crab.lift = 0;
    crab.lean = 0;
    crab.mouthBusy = 0;
    this.startled = Math.max(0, this.startled - dt);
    crab.eyeRetract = this.startled > 0 ? 1 : 0;

    const [left, right] = crab.claws;
    let poses = [moving ? POSES.walk : POSES.rest, moving ? POSES.walk : POSES.rest];
    let rates = [6, 6];
    let lookAt = null;

    if (this.keys.lengthSq() > 0) {
      if (this.state !== 'manual') {
        this.releaseFood();
        this.enter('manual');
      }
      this.quiet = 0;
      this.status = 'Scuttling';
    } else if (this.state === 'manual') {
      this.enter('idle');
    }

    switch (this.state) {
      case 'walk':
        this.status = 'Scuttling over';
        if (!this.goal) this.enter('idle');
        break;

      case 'display': {
        const t = this.stateTime;
        this.status = 'Threat display';
        this.face = this.cameraAngle();
        const raised = t > 0.14;
        crab.lift = raised ? 0.11 : -0.09;
        crab.lean = raised ? -0.12 : 0;
        if (raised) {
          const sway = Math.sin(t * 6) * 0.035;
          const pose = { ...POSES.threat, wrist: [POSES.threat.wrist[0] + sway, POSES.threat.wrist[1] - sway, POSES.threat.wrist[2]] };
          poses = [pose, pose];
          rates = [10, 10];
        }
        for (const at of [0.85, 1.7]) {
          if (t - dt < at && t >= at) for (const claw of crab.claws) crab.snap(claw);
        }
        lookAt = this.camera.position;
        if (t > 2.8) this.enter('idle');
        break;
      }

      case 'retreat':
        this.status = 'Backing off';
        poses = [POSES.guard, POSES.guard];
        rates = [10, 10];
        lookAt = this.camera.position;
        if (this.goal) this.goal.face = this.cameraAngle();
        if (!this.goal || this.stateTime > 3.5 || (this.stateTime > 0.6 && crab.pos.distanceTo(this.goal.point) < 0.12)) {
          this.enter('idle');
          this.fidget = { kind: 'guard', time: 0, duration: 1.3 };
        }
        break;

      case 'notice':
        // A moment of attention before setting off.
        this.status = 'Smelled food';
        lookAt = this.food.position;
        this.face = null;
        if (this.foodResting && this.stateTime > 0.9) this.enter('hunt');
        break;

      case 'hunt': {
        this.status = 'Going for the food';
        lookAt = this.food.position;
        const at = new Vector2(this.food.position.x, this.food.position.z);
        const to = at.clone().sub(crab.pos);
        const distance = to.length();
        let face = Math.atan2(to.x, to.y);
        // Stop so the food ends up just in front of the mouth, facing it.
        let stand = new Vector2(at.x - Math.sin(face) * REACH, at.y - Math.cos(face) * REACH);
        if (stand.distanceTo(clampPoint(stand.clone())) > 0.05) {
          // No room to back up that way, so come at it from the middle of the beach.
          face = Math.atan2(at.x, at.y);
          stand = new Vector2(at.x - Math.sin(face) * REACH, at.y - Math.cos(face) * REACH);
        }
        this.travel(stand, { face: distance < 2.8 ? face : null, speed: 1.15, turn: 2 });
        const ready = Math.abs(distance - REACH) < 0.16 && Math.abs(wrapAngle(face - crab.heading)) < 0.16;
        if (ready || this.stateTime > 9) {
          const local = crab.body.worldToLocal(this.food.position.clone());
          this.enter('eat');
          this.biter = local.x >= 0 ? left : right;
        }
        break;
      }

      case 'eat':
        this.eat(dt, poses, rates);
        lookAt = this.food.visible ? this.food.position : null;
        break;

      case 'idle':
        this.idle(dt, poses, rates);
        break;
    }

    crab.setPose(left, poses[0], rates[0]);
    crab.setPose(right, poses[1], rates[1]);
    this.gaze(dt, lookAt);
    this.steer(dt);
    this.updateFood(dt);
    this.updateCrumbs(dt);
  }

  idle(dt, poses, rates) {
    const crab = this.crab;
    this.status = this.goal ? 'Out for a wander' : 'Resting';

    // Interrupted meals are not forgotten.
    if (this.food.visible && this.foodResting && this.quiet > 3.5) {
      this.enter('hunt');
      return;
    }

    if (this.wander && !this.goal && !this.fidget && this.quiet > 5 && this.time > this.nextWander) {
      const angle = this.random() * Math.PI * 2;
      const distance = 0.8 + this.random() * 1.7;
      // Drift back toward the middle of the beach so it stays in good light.
      const point = new Vector2(crab.pos.x * 0.6 + Math.sin(angle) * distance, crab.pos.y * 0.6 + Math.cos(angle) * distance);
      this.travel(point, { speed: 0.75, turn: 1.3 });
      this.nextWander = this.time + 7 + this.random() * 7;
    }

    if (!this.goal && !this.fidget && this.time > this.nextFidget) {
      const roll = this.random();
      const side = this.random() < 0.5 ? 0 : 1;
      if (roll < 0.45) this.fidget = { kind: 'graze', side, time: 0, duration: 2.8 };
      else if (roll < 0.75) this.fidget = { kind: 'lift', side, time: 0, duration: 1.1 };
      else {
        this.fidget = { kind: 'click', side, time: 0, duration: 0.8 };
        crab.snap(crab.claws[side]);
      }
      this.nextFidget = this.time + 4 + this.random() * 5;
    }

    if (this.time > this.nextFoam) {
      crab.blow(10 + Math.floor(this.random() * 14));
      this.nextFoam = this.time + 16 + this.random() * 18;
    }

    const fidget = this.fidget;
    if (!fidget) return;
    fidget.time += dt;
    if (fidget.kind === 'show') {
      poses[0] = poses[1] = POSES.lift;
      rates[0] = rates[1] = 11;
    } else if (fidget.kind === 'guard') {
      poses[0] = poses[1] = POSES.guard;
    } else if (fidget.kind === 'lift') {
      poses[fidget.side] = POSES.lift;
    } else if (fidget.kind === 'graze') {
      // Pinch a morsel off the sand, then carry it to the mouth, twice.
      this.status = 'Picking at the sand';
      const claw = crab.claws[fidget.side];
      const beat = (fidget.time % 1.4) / 1.4;
      if (beat < 0.42) {
        const local = new Vector3(0.34 * claw.side, -0.4, 1.12);
        poses[fidget.side] = this.pickPose(claw, local, beat < 0.28 ? 0.5 : 0.05);
      } else {
        poses[fidget.side] = POSES.nibble;
        crab.mouthBusy = 1;
      }
      rates[fidget.side] = 8;
    }
    if (fidget.time >= fidget.duration) this.fidget = null;
  }

  pickPose(claw, local, gape) {
    const dir = new Vector3(-0.24, -0.52, 0.82).normalize();
    const wrist = new Vector3(local.x * claw.side, local.y, local.z).addScaledVector(dir, -0.64);
    return { wrist: [wrist.x, wrist.y, wrist.z], dir: [dir.x, dir.y, dir.z], up: [-0.1, 0.85, 0.5], pole: [1, 0.15, 0], gape };
  }

  eat(dt, poses, rates) {
    const crab = this.crab;
    const t = this.stateTime;
    const claw = this.biter;
    const mine = claw.side > 0 ? 0 : 1;
    const other = 1 - mine;
    this.status = 'Feeding';
    crab.lift = -0.05;
    crab.lean = t < 1 ? 0.13 : 0.03;

    if (t < 0.95) {
      const local = crab.body.worldToLocal(this.food.position.clone());
      poses[mine] = this.pickPose(claw, local, t < 0.68 ? 0.62 : 0.12);
      poses[other] = POSES.guard;
      rates[mine] = 9;
      if (t > 0.78 && !this.foodHeld) {
        this.foodHeld = this.food.visible;
        this.grab = 0;
      }
    } else if (t < 6.4) {
      // Hold with one claw while the other plucks pieces off.
      const chew = Math.sin(t * 7);
      poses[mine] = { ...POSES.nibble, wrist: [POSES.nibble.wrist[0], POSES.nibble.wrist[1] + chew * 0.012, POSES.nibble.wrist[2] + 0.03] };
      const pluck = Math.max(0, Math.sin((t - 2) * 3.6));
      poses[other] = { ...POSES.nibble, wrist: [POSES.nibble.wrist[0] + 0.14 - pluck * 0.16, POSES.nibble.wrist[1] + 0.02, POSES.nibble.wrist[2] + 0.1 - pluck * 0.12], gape: 0.45 - pluck * 0.4 };
      rates[other] = 10;
      crab.mouthBusy = smooth(1.5, 2, t);
      this.nextCrumb -= dt;
      if (t > 2 && this.nextCrumb <= 0) {
        this.spawnCrumb();
        this.nextCrumb = 0.22 + this.random() * 0.25;
      }
    } else {
      this.foodHeld = false;
      this.food.visible = false;
      this.amount = 0;
      crab.blow(16);
      this.enter('idle');
      this.quiet = 0;
      this.nextFidget = this.time + 3;
    }
  }

  gaze(dt, lookAt) {
    const crab = this.crab;
    if (lookAt) {
      crab.eyeTarget.copy(lookAt);
      return;
    }
    if (this.time < this.pointerUntil) {
      crab.eyeTarget.copy(this.pointer);
      return;
    }
    if (this.time > this.nextGlance) {
      this.nextGlance = this.time + 0.8 + this.random() * 2.6;
      if (this.random() < 0.35) this.glance.copy(this.camera.position);
      else {
        const a = crab.heading + (this.random() - 0.5) * 3;
        this.glance.set(crab.pos.x + Math.sin(a) * 4, 0.1 + this.random() * 1.6, crab.pos.y + Math.cos(a) * 4);
      }
    }
    crab.eyeTarget.copy(this.glance);
  }

  updateFood(dt) {
    const food = this.food;
    if (!food.visible) return;

    if (this.foodHeld) {
      // Ride along with the claw that holds it, shrinking as it is eaten.
      const eating = this.state === 'eat';
      if (eating) this.amount = Math.min(this.amount, 1 - smooth(2, 6.3, this.stateTime) * 0.82);
      const tip = this.crab.clawTip(this.biter, new Vector3());
      if (eating) tip.lerp(this.crab.body.localToWorld(MOUTH.clone()), smooth(1.2, 1.9, this.stateTime) * 0.6);
      this.grab = Math.min(1, this.grab + dt * 6);
      food.position.lerp(tip, this.grab);
      food.scale.setScalar(this.amount * (1 - this.grab * 0.22));
      return;
    }

    if (this.foodResting) return;
    this.foodSpeed -= 9 * dt;
    food.position.y += this.foodSpeed * dt;
    food.rotation.x += dt * 4;
    const floor = this.world.height(food.position.x, food.position.z) + FOOD_REST * this.amount;
    if (food.position.y > floor) return;
    food.position.y = floor;
    food.rotation.set(0.05, food.rotation.y, 0.04);
    this.world.scuff(food.position.x, food.position.z, 0, 0.13, 0.13, 0.6);
    if (!this.bounced && this.foodSpeed < -1) {
      this.bounced = true;
      this.foodSpeed *= -0.26;
    } else {
      this.foodResting = true;
    }
  }

  spawnCrumb() {
    const crumb = this.crumbs.find(c => !c.mesh.visible);
    if (!crumb) return;
    const r = this.random;
    this.crab.body.localToWorld(crumb.mesh.position.set((r() - 0.5) * 0.14, -0.16, 0.74));
    crumb.velocity.set((r() - 0.5) * 0.5, 0.2 + r() * 0.3, (r() - 0.5) * 0.5);
    crumb.mesh.scale.setScalar(0.01 + r() * 0.012);
    crumb.mesh.rotation.set(r() * 3, r() * 3, r() * 3);
    crumb.mesh.visible = true;
    crumb.age = 0;
  }

  updateCrumbs(dt) {
    for (const crumb of this.crumbs) {
      const { mesh, velocity } = crumb;
      if (!mesh.visible) continue;
      crumb.age += dt;
      const floor = this.world.height(mesh.position.x, mesh.position.z) + 0.008;
      if (mesh.position.y > floor) {
        velocity.y -= 4 * dt;
        mesh.position.addScaledVector(velocity, dt);
        mesh.rotation.x += dt * 8;
      } else {
        mesh.position.y = floor;
      }
      if (crumb.age > 9) mesh.visible = false;
    }
  }
}
