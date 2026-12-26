// The rig: assembles the crab, keeps its feet planted on the sand with inverse kinematics,
// and animates claws, eyes, antennules and mouthparts.
import { Group, Mesh, Matrix4, Quaternion, Raycaster, SphereGeometry, Vector2, Vector3 } from 'three';
import {
  CLAW, buildAntenna, buildAntennule, buildCarapace, buildClaw, buildCornea, buildEyeStalk,
  buildLeg, buildMaxilliped, buildMouthCavity,
} from './crab-model.js';
import { createBubbleMaterial, createEyeMaterial, createShellMaterial } from './materials.js';
import { clamp, damp, lerp, rng } from './noise.js';

const STAND = 0.43; // height of the body centre above the sand
const SWING = 0.44; // share of a step cycle a foot spends in the air
const DACTYL_PITCH = -1.2; // how steeply the leg tips meet the ground
const KNEE_BEND = 0.7; // bend between carpus and propodus

// Left-hand legs, front to back. The right side mirrors them.
const LEGS = [
  { attach: [0.6, -0.11, 0.15], home: [1.6, 0.68], scale: 0.94 },
  { attach: [0.68, -0.12, -0.04], home: [1.9, 0.1], scale: 1.05 },
  { attach: [0.64, -0.12, -0.22], home: [1.76, -0.58], scale: 1.0 },
  { attach: [0.5, -0.11, -0.38], home: [1.18, -1.04], scale: 0.83 },
];

// Claw poses, written for the left claw: where the wrist sits, which way the hand points,
// which way the movable finger faces, where the elbow swings and how far the pincer opens.
export const POSES = {
  rest: { wrist: [0.73, -0.14, 0.76], dir: [-0.9, -0.1, 0.42], up: [0, 1, 0.12], pole: [1, 0.1, 0.1], gape: 0.07 },
  walk: { wrist: [0.79, -0.09, 0.74], dir: [-0.82, -0.05, 0.57], up: [0, 1, 0], pole: [1, 0.2, 0], gape: 0.14 },
  threat: { wrist: [1.01, 0.19, 0.66], dir: [0.3, 0.9, 0.3], up: [-0.95, 0.3, 0.05], pole: [1, -0.35, 0], gape: 0.78 },
  guard: { wrist: [0.86, 0.04, 0.78], dir: [-0.72, 0.4, 0.57], up: [0.1, 1, -0.45], pole: [1, -0.1, 0], gape: 0.5 },
  lift: { wrist: [0.92, 0.04, 0.76], dir: [-0.84, 0.26, 0.48], up: [-0.1, 1, -0.2], pole: [1, 0, 0], gape: 0.42 },
  nibble: { wrist: [0.68, -0.19, 0.96], dir: [-0.82, 0.06, -0.57], up: [0.1, 1, 0.1], pole: [1, 0.05, 0.1], gape: 0.12 },
};

export const MOUTH = new Vector3(0, -0.15, 0.71);

// Stand-in for the carapace in visibility tests.
const SHELL_CENTRE = new Vector3(0, 0.02, 0.04);
const SHELL_RADII = new Vector3(0.94, 0.21, 0.58);
const probe = new Raycaster();
const probeMatrix = new Matrix4();
const probeFrom = new Vector3();
const probeAlong = new Vector3();

const UP = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);
const basis = new Matrix4();
const ax = new Vector3();
const ay = new Vector3();
const az = new Vector3();

/** Point a part's +X along `forward`, keeping its +Y as close to `up` as possible. */
function orient(quaternion, forward, up) {
  ax.copy(forward).normalize();
  ay.copy(up).addScaledVector(ax, -up.dot(ax));
  if (ay.lengthSq() < 1e-6) ay.set(0, 0, 1).addScaledVector(ax, -ax.z);
  ay.normalize();
  az.crossVectors(ax, ay);
  basis.makeBasis(ax, ay, az);
  return quaternion.setFromRotationMatrix(basis);
}

export class Crab {
  constructor(terrain) {
    this.terrain = terrain;
    this.root = new Group();
    this.body = new Group();
    this.root.add(this.body);
    this.pickables = [];
    this.footfall = null;

    // Set by the behaviour code.
    this.pos = new Vector2(0, 0);
    this.heading = 0;
    this.velocity = new Vector2();
    this.turnRate = 0;
    this.lift = 0;
    this.lean = 0;
    this.eyeRetract = 0;
    this.eyeTarget = new Vector3(2, 0.6, 6);
    this.mouthBusy = 0;

    this.time = 0;
    this.gaitPhase = 0;
    this.bodyY = STAND;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.retract = 0;
    this.random = rng(23);

    this.shell = createShellMaterial();
    this.eyeMaterial = createEyeMaterial();
    this.build();
    this.reset(0, 0, 0);
  }

  mesh(geometry, parent, part, material = this.shell) {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (part) {
      mesh.userData.part = part;
      this.pickables.push(mesh);
    }
    parent.add(mesh);
    return mesh;
  }

  build() {
    const shell = this.mesh(buildCarapace(), this.body, 'Carapace');
    // A spot on the shell for its name, found before anything has moved.
    probe.set(new Vector3(-0.22, 2, -0.14), new Vector3(0, -1, 0));
    this.shellSpot = probe.intersectObject(shell)[0].point.clone();

    const legGeometry = LEGS.map((layout, i) => buildLeg(layout.scale, i + 1));
    this.legs = [];
    for (const side of [1, -1]) {
      LEGS.forEach((layout, index) => {
        const g = legGeometry[index];
        const ordinal = ['First', 'Second', 'Third', 'Last'][index];
        this.legs.push({
          side,
          index,
          dims: g.dims,
          attach: new Vector3(layout.attach[0] * side, layout.attach[1], layout.attach[2]),
          home: new Vector2(layout.home[0] * side, layout.home[1]),
          // Neighbouring legs step in opposite halves of the cycle (a tetrapod gait).
          offset: (((index + (side > 0 ? 0 : 1)) % 2) * 0.5 + index * 0.055) % 1,
          foot: new Vector3(),
          from: new Vector3(),
          to: new Vector3(),
          swing: false,
          s: 0,
          wasWindow: false,
          knee: new Vector3(),
          merusMid: new Vector3(),
          base: this.mesh(g.base, this.body, `${ordinal} walking leg, coxa (hip)`),
          merus: this.mesh(g.merus, this.body, `${ordinal} walking leg, merus`),
          carpus: this.mesh(g.carpus, this.body, `${ordinal} walking leg, carpus`),
          propodus: this.mesh(g.propodus, this.body, `${ordinal} walking leg, propodus`),
          dactylus: this.mesh(g.dactylus, this.body, `${ordinal} walking leg, dactylus (tip)`),
        });
      });
    }

    this.claws = [1, -1].map(side => {
      const g = buildClaw(side > 0 ? 3 : 9);
      const hand = new Group();
      const finger = new Group();
      this.body.add(hand);
      hand.add(finger);
      finger.position.copy(CLAW.hinge);
      this.mesh(g.manus, hand, 'Claw hand with the fixed finger (manus and pollex)');
      this.mesh(g.dactyl, finger, 'Movable finger (dactylus)');
      const claw = {
        side,
        attach: new Vector3(0.4 * side, -0.09, 0.36),
        shoulder: new Vector3(0.52 * side, -0.11, 0.47),
        coxa: this.mesh(g.coxa, this.body, 'Cheliped base (coxa)'),
        merus: this.mesh(g.merus, this.body, 'Cheliped arm (merus)'),
        carpus: this.mesh(g.carpus, this.body, 'Cheliped wrist (carpus)'),
        hand,
        finger,
        current: { wrist: new Vector3(), dir: new Vector3(), up: new Vector3(), pole: new Vector3(), gape: 0 },
        target: { wrist: new Vector3(), dir: new Vector3(), up: new Vector3(), pole: new Vector3(), gape: 0 },
        rate: 7,
        snapTime: null, // seconds into a snap; negative while waiting to start
      };
      this.setPose(claw, POSES.rest);
      for (const key of ['wrist', 'dir', 'up', 'pole']) claw.current[key].copy(claw.target[key]);
      claw.current.gape = claw.target.gape;
      return claw;
    });

    const stalkGeometry = buildEyeStalk();
    const corneaGeometry = buildCornea();
    this.eyes = [1, -1].map(side => {
      const group = new Group();
      this.body.add(group);
      this.mesh(stalkGeometry, group, 'Eyestalk');
      this.mesh(corneaGeometry, group, 'Compound eye', this.eyeMaterial);
      const rest = new Vector3(0.36 * side, 0.7, 0.62).normalize();
      return { side, group, base: new Vector3(0.3 * side, 0.0, 0.57), rest, dir: rest.clone() };
    });

    const antennaGeometry = buildAntenna();
    const antennule = buildAntennule();
    this.feelers = [1, -1].map(side => {
      const antenna = this.mesh(antennaGeometry, this.body, 'Antenna');
      antenna.position.set(0.168 * side, -0.035, 0.652);
      const stalk = new Group();
      stalk.position.set(0.072 * side, -0.022, 0.655);
      this.body.add(stalk);
      this.mesh(antennule.stalk, stalk, 'Antennule (flicks to taste the water and air)');
      const tip = new Group();
      tip.position.x = 0.062;
      stalk.add(tip);
      this.mesh(antennule.tip, tip, 'Antennule (flicks to taste the water and air)');
      orient(stalk.quaternion, new Vector3(0.28 * side, 0.34, 0.9), UP);
      return { side, antenna, stalk, tip, flick: 0, next: 0.5 + this.random() * 2 };
    });

    this.mouth = [1, -1].map(side => {
      const g = buildMaxilliped(side > 0 ? 13 : 17);
      const plate = new Group();
      const palp = new Group();
      this.body.add(plate, palp);
      this.mesh(g.plate, plate, 'Third maxilliped (mouthpart)');
      this.mesh(g.palp, palp, 'Maxilliped palp');
      const base = new Vector3(0.0455 * side, -0.068, 0.655);
      const axis = new Vector3(-0.004 * side, -0.082, -0.11);
      const closed = orient(new Quaternion(), axis, new Vector3(side, 0, 0));
      return { side, plate, palp, base, closed };
    });
    this.mesh(buildMouthCavity(), this.body, 'Mouth').position.set(0, -0.102, 0.55);

    const bubbleGeometry = new SphereGeometry(1, 12, 9);
    const bubbleMaterial = createBubbleMaterial();
    this.bubbles = Array.from({ length: 46 }, () => {
      const mesh = new Mesh(bubbleGeometry, bubbleMaterial);
      mesh.visible = false;
      this.body.add(mesh);
      return { mesh, age: 0, life: 0, size: 0 };
    });
    this.limbs = this.pickables.filter(mesh => mesh !== shell);
  }

  reset(x, z, heading) {
    this.pos.set(x, z);
    this.heading = heading;
    this.velocity.set(0, 0);
    this.turnRate = 0;
    for (const leg of this.legs) {
      this.homeWorld(leg, 0, leg.foot);
      leg.to.copy(leg.foot);
      leg.swing = false;
    }
    this.bodyY = this.terrain.height(x, z) + STAND;
    this.update(0);
  }

  /* ---------------------------------------------------------------- commands */

  setPose(claw, pose, rate = 7) {
    const s = claw.side;
    claw.rate = rate;
    claw.target.wrist.set(pose.wrist[0] * s, pose.wrist[1], pose.wrist[2]);
    claw.target.dir.set(pose.dir[0] * s, pose.dir[1], pose.dir[2]).normalize();
    claw.target.up.set(pose.up[0] * s, pose.up[1], pose.up[2]).normalize();
    claw.target.pole.set(pose.pole[0] * s, pose.pole[1], pose.pole[2]).normalize();
    claw.target.gape = pose.gape;
  }

  snap(claw, delay = 0) {
    if (claw.snapTime === null) claw.snapTime = -delay;
  }

  blow(count) {
    let spawned = 0;
    for (const bubble of this.bubbles) {
      if (spawned >= count) break;
      if (bubble.mesh.visible) continue;
      const r = this.random;
      bubble.mesh.position.set((r() - 0.5) * 0.15, -0.105 - r() * 0.075, 0.655 + r() * 0.03);
      bubble.size = 0.008 + r() * r() * 0.02;
      bubble.life = 1.2 + r() * 2.6;
      bubble.age = -r() * 1.2;
      bubble.mesh.visible = true;
      bubble.mesh.scale.setScalar(1e-4);
      spawned++;
    }
  }

  clawTip(claw, target) {
    return claw.hand.localToWorld(target.copy(CLAW.tip));
  }

  /* ---------------------------------------------------------------- animation */

  homeWorld(leg, ahead, target) {
    const yaw = this.heading + this.turnRate * ahead;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const { x, y: z } = leg.home;
    target.x = this.pos.x + this.velocity.x * ahead + x * cos + z * sin;
    target.z = this.pos.y + this.velocity.y * ahead - x * sin + z * cos;
    target.y = this.terrain.height(target.x, target.z) - 0.004;
    return target;
  }

  updateGait(dt) {
    const speed = this.velocity.length();
    const effective = speed + Math.abs(this.turnRate) * 1.25;
    const moving = effective > 0.06;
    let unsettled = false;
    const home = new Vector3();
    for (const leg of this.legs) {
      this.homeWorld(leg, 0, home);
      leg.error = Math.hypot(leg.foot.x - home.x, leg.foot.z - home.z);
      if (leg.swing || leg.error > 0.16) unsettled = true;
    }
    const frequency = moving ? clamp(effective / 0.5, 1.1, 4.2) : unsettled ? 2.2 : 0;
    this.gaitPhase = (this.gaitPhase + frequency * dt) % 1;

    for (const leg of this.legs) {
      const window = (this.gaitPhase + leg.offset) % 1 < SWING;
      const due = (window && !leg.wasWindow) || leg.error > 0.62;
      leg.wasWindow = window;
      if (!leg.swing && frequency > 0 && due && (moving || leg.error > 0.16)) {
        leg.swing = true;
        leg.s = 0;
        leg.from.copy(leg.foot);
      }
      if (!leg.swing) continue;
      const rate = Math.max(frequency, 2.2) / SWING;
      leg.s = Math.min(1, leg.s + dt * rate);
      // Aim where the body will be, so the foot passes under its resting spot mid-stance.
      const remaining = (1 - leg.s) / rate;
      const ahead = moving ? remaining + ((1 - SWING) / frequency) * 0.5 : remaining;
      this.homeWorld(leg, Math.min(ahead, 0.34), leg.to);
      const s = leg.s;
      leg.foot.lerpVectors(leg.from, leg.to, s * s * (3 - 2 * s));
      leg.foot.y += Math.sin(Math.PI * s) * (0.11 + Math.min(speed, 1.8) * 0.035);
      if (s >= 1) {
        leg.swing = false;
        leg.foot.copy(leg.to);
        this.footfall?.(leg.foot.x, leg.foot.z, Math.atan2(leg.foot.x - this.pos.x, leg.foot.z - this.pos.y));
      }
    }
  }

  updateBody(dt) {
    let all = 0, front = 0, back = 0, left = 0, right = 0;
    for (const leg of this.legs) {
      const y = leg.swing ? leg.to.y : leg.foot.y;
      all += y;
      if (leg.index === 0) front += y;
      if (leg.index === 3) back += y;
      if (leg.side > 0) left += y;
      else right += y;
    }
    const moving = this.velocity.length() > 0.05;
    const bob = (moving ? Math.sin(this.gaitPhase * Math.PI * 4) * 0.012 : 0) + Math.sin(this.time * 1.7) * 0.004;
    const height = Math.max(all / 8 + STAND + this.lift + bob, this.terrain.height(this.pos.x, this.pos.y) + 0.3);
    const pitch = clamp(-Math.atan2((front - back) / 2, 1.7) * 0.8 + this.lean, -0.34, 0.34);
    const roll = clamp(Math.atan2((left - right) / 4, 3.4) * 0.8, -0.22, 0.22);
    this.bodyY = damp(this.bodyY, height, 9, dt);
    this.bodyPitch = damp(this.bodyPitch, pitch, 8, dt);
    this.bodyRoll = damp(this.bodyRoll, roll, 8, dt);
    this.root.position.set(this.pos.x, 0, this.pos.y);
    this.root.rotation.y = this.heading;
    this.body.position.y = this.bodyY;
    this.body.rotation.set(this.bodyPitch, 0, this.bodyRoll);
    this.root.updateMatrixWorld(true);
  }

  updateLegs() {
    const inverse = new Matrix4().copy(this.body.matrixWorld).invert();
    const target = new Vector3();
    const out = new Vector3();
    const joint = new Vector3();
    const forward = new Vector3();
    const up = new Vector3();

    for (const leg of this.legs) {
      const d = leg.dims;
      target.copy(leg.foot).applyMatrix4(inverse);
      out.set(target.x - leg.attach.x, 0, target.z - leg.attach.z).normalize();
      const start = leg.attach.clone().addScaledVector(out, d.base);
      start.y -= 0.015;

      // Solve in the leg's vertical plane: h runs outward, v runs up.
      const h = (target.x - start.x) * out.x + (target.z - start.z) * out.z;
      const v = target.y - start.y;
      const tipLength = Math.hypot(d.dactyl, d.drop);
      const dh = h - tipLength * Math.cos(DACTYL_PITCH);
      const dv = v - tipLength * Math.sin(DACTYL_PITCH);
      const l1 = d.merus;
      const l2 = Math.sqrt(d.carpus ** 2 + d.propodus ** 2 + 2 * d.carpus * d.propodus * Math.cos(KNEE_BEND));
      const bendA = Math.atan2(d.propodus * Math.sin(KNEE_BEND), d.carpus + d.propodus * Math.cos(KNEE_BEND));
      const reach = clamp(Math.hypot(dh, dv), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.004);
      const toward = Math.atan2(dv, dh);
      const elbow = Math.acos(clamp((l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * reach), -1, 1));
      const merus = toward + elbow;
      const kh = l1 * Math.cos(merus);
      const kv = l1 * Math.sin(merus);
      const chord = Math.atan2(reach * Math.sin(toward) - kv, reach * Math.cos(toward) - kh);
      const carpus = chord + bendA;
      const propodus = chord - (KNEE_BEND - bendA);

      orient(leg.base.quaternion, forward.copy(start).sub(leg.attach), UP);
      leg.base.position.copy(leg.attach);

      const place = (mesh, from, angle) => {
        forward.copy(out).multiplyScalar(Math.cos(angle)).addScaledVector(UP, Math.sin(angle));
        up.copy(out).multiplyScalar(-Math.sin(angle)).addScaledVector(UP, Math.cos(angle));
        mesh.position.copy(from);
        orient(mesh.quaternion, forward, up);
      };
      place(leg.merus, start, merus);
      joint.copy(start).addScaledVector(out, kh);
      joint.y += kv;
      leg.knee.copy(joint);
      leg.merusMid.copy(start).lerp(joint, 0.55);
      place(leg.carpus, joint, carpus);
      joint.addScaledVector(out, Math.cos(carpus) * d.carpus);
      joint.y += Math.sin(carpus) * d.carpus;
      place(leg.propodus, joint, propodus);
      joint.addScaledVector(out, Math.cos(propodus) * d.propodus);
      joint.y += Math.sin(propodus) * d.propodus;
      const tipAngle = Math.atan2(target.y - joint.y, (target.x - joint.x) * out.x + (target.z - joint.z) * out.z);
      place(leg.dactylus, joint, tipAngle + Math.atan2(d.drop, d.dactyl));
    }
  }

  updateClaws(dt) {
    const n = new Vector3();
    const p = new Vector3();
    const elbow = new Vector3();
    const wrist = new Vector3();
    const tip = new Vector3();
    const turn = new Quaternion();
    const l1 = CLAW.merus;
    const l2 = CLAW.carpus;

    for (const claw of this.claws) {
      const { current, target } = claw;
      const k = 1 - Math.exp(-claw.rate * dt);
      current.wrist.lerp(target.wrist, k);
      current.dir.lerp(target.dir, k).normalize();
      current.up.lerp(target.up, k).normalize();
      current.pole.lerp(target.pole, k).normalize();
      current.gape = damp(current.gape, target.gape, 14, dt);

      // A snap: cock the finger wide, slam it shut, then relax.
      let gape = current.gape;
      if (claw.snapTime !== null) {
        claw.snapTime += dt;
        const t = claw.snapTime;
        if (t >= 0.45) {
          claw.snapTime = null;
          current.gape = 0;
        } else if (t >= 0.265) gape = -0.02;
        else if (t >= 0.22) gape = lerp(0.82, -0.02, (t - 0.22) / 0.045);
        else if (t >= 0) gape = lerp(current.gape, 0.82, t / 0.22);
      }

      // Keep the pincer out of the sand: raise the wrist by however far the tips would sink.
      tip.copy(CLAW.tip).applyQuaternion(orient(turn, current.dir, current.up)).add(current.wrist);
      this.body.localToWorld(tip);
      const sink = Math.max(0, this.terrain.height(tip.x, tip.z) + 0.05 - tip.y);
      n.copy(current.wrist).setY(current.wrist.y + sink).sub(claw.shoulder);
      const distance = clamp(n.length(), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.003);
      n.normalize();
      p.copy(current.pole).addScaledVector(n, -current.pole.dot(n)).normalize();
      const cos = clamp((l1 * l1 + distance * distance - l2 * l2) / (2 * l1 * distance), -1, 1);
      elbow.copy(claw.shoulder).addScaledVector(n, l1 * cos).addScaledVector(p, l1 * Math.sqrt(1 - cos * cos));
      wrist.copy(claw.shoulder).addScaledVector(n, distance);

      claw.coxa.position.copy(claw.attach);
      orient(claw.coxa.quaternion, p.copy(claw.shoulder).sub(claw.attach), UP);
      claw.merus.position.copy(claw.shoulder);
      orient(claw.merus.quaternion, p.copy(elbow).sub(claw.shoulder), UP);
      claw.carpus.position.copy(elbow);
      orient(claw.carpus.quaternion, p.copy(wrist).sub(elbow), UP);
      claw.hand.position.copy(wrist);
      orient(claw.hand.quaternion, current.dir, current.up);
      claw.finger.rotation.z = gape;
    }
  }

  updateHead(dt) {
    const want = new Vector3();
    const tucked = new Vector3();
    const local = this.body.worldToLocal(this.eyeTarget.clone());
    this.retract = damp(this.retract, this.eyeRetract, this.eyeRetract > this.retract ? 28 : 5, dt);
    for (const eye of this.eyes) {
      want.copy(local).sub(eye.base).normalize();
      want.multiplyScalar(0.85).add(eye.rest).normalize();
      const angle = want.angleTo(eye.rest);
      if (angle > 0.72) want.lerp(eye.rest, 1 - 0.72 / angle).normalize();
      want.lerp(tucked.set(eye.side * 0.95, 0.02, 0.3).normalize(), this.retract).normalize();
      eye.dir.lerp(want, 1 - Math.exp(-14 * dt)).normalize();
      eye.group.position.copy(eye.base).addScaledVector(eye.dir, -0.012 - this.retract * 0.035);
      eye.group.quaternion.setFromUnitVectors(X, eye.dir);
    }

    for (const f of this.feelers) {
      f.next -= dt;
      if (f.next <= 0) {
        f.flick = 0.001;
        f.next = 0.35 + this.random() * (this.random() < 0.3 ? 0.2 : 2.4);
      }
      let kick = 0;
      if (f.flick > 0) {
        f.flick += dt * 6.5;
        kick = f.flick < 1 ? Math.sin(Math.PI * Math.min(1, f.flick)) : 0;
        if (f.flick >= 1) f.flick = 0;
      }
      f.tip.rotation.z = -0.55 - kick * 0.85;
      const sway = Math.sin(this.time * 1.3 + f.side * 1.7) * 0.12 + Math.sin(this.time * 3.1 + f.side) * 0.05;
      orient(f.antenna.quaternion, want.set(f.side * (0.3 + sway), 0.08 + sway * 0.5, 0.95), UP);
    }

    // Mouthparts beat in bursts; faster while eating.
    const burst = Math.max(0, Math.sin(this.time * 0.9) * Math.sin(this.time * 0.37 + 1)) * 0.3;
    const activity = Math.max(burst, this.mouthBusy);
    const roll = new Quaternion();
    for (const part of this.mouth) {
      const beat = activity * (0.5 + 0.5 * Math.sin(this.time * 13 + (part.side > 0 ? 0 : 2.2)));
      part.plate.position.copy(part.base);
      part.plate.position.x += part.side * beat * 0.022;
      part.plate.position.z += beat * 0.008;
      part.plate.quaternion.copy(part.closed).multiply(roll.setFromAxisAngle(X, part.side * beat * 0.5));
      part.palp.position.set(part.side * (0.094 + beat * 0.012), -0.07, 0.662);
      orient(part.palp.quaternion, want.set(-part.side * (0.75 - beat * 0.5), -0.36, 0.55), UP);
    }

    for (const bubble of this.bubbles) {
      const { mesh } = bubble;
      if (!mesh.visible) continue;
      bubble.age += dt;
      if (bubble.age >= bubble.life) {
        mesh.visible = false;
        continue;
      }
      const grow = clamp(bubble.age / 0.35, 0, 1);
      mesh.scale.setScalar(Math.max(1e-4, bubble.size * grow));
      mesh.position.y += dt * 0.004;
    }
  }

  update(dt) {
    this.time += dt;
    this.updateGait(dt);
    this.updateBody(dt);
    this.updateLegs();
    this.updateClaws(dt);
    this.updateHead(dt);
    this.root.updateMatrixWorld(true);
  }

  /** World position to hang a part name on; `twin` picks the copy on the other side. */
  anchor(name, target, twin = false) {
    const body = this.body;
    const mirror = twin ? -1 : 1;
    const claw = index => this.claws[twin ? 1 - index : index];
    const leg = (side, index) => this.legs[(side * mirror > 0 ? 0 : 4) + index];
    const spot = this.shellSpot;
    switch (name) {
      case 'carapace': return body.localToWorld(target.set(spot.x * mirror, spot.y, spot.z));
      case 'margin': return body.localToWorld(target.set(-0.93 * mirror, 0.0, 0.3));
      case 'rostrum': return body.localToWorld(target.set(0.01, -0.02, 0.705));
      case 'eye': return this.eyes[twin ? 1 : 0].group.localToWorld(target.set(0.135, 0, 0));
      case 'antennule': return this.feelers[twin ? 0 : 1].tip.localToWorld(target.set(0.06, 0, 0));
      case 'maxilliped': return this.mouth[twin ? 1 : 0].plate.localToWorld(target.set(0.1, 0, 0.02 * mirror));
      case 'claw': return claw(0).hand.localToWorld(target.set(0.2, 0.05, -0.1 * claw(0).side));
      case 'finger': return claw(1).finger.localToWorld(target.set(0.18, 0.04, 0));
      case 'merus': return body.localToWorld(target.copy(leg(1, 1).merusMid));
      case 'leg': return body.localToWorld(target.copy(leg(-1, 2).knee));
      case 'tip': {
        const { dactylus, dims } = leg(-1, 0);
        return dactylus.localToWorld(target.set(dims.dactyl * 0.7, -dims.drop * 0.45, 0));
      }
      default: return target.copy(this.root.position);
    }
  }

  /** Whether the crab's own body lies between `eye` and `point` (both in world space). */
  occluded(eye, point) {
    // The shell has too many triangles to ray test every frame, so an ellipsoid stands in for it.
    probeMatrix.copy(this.body.matrixWorld).invert();
    const from = probeFrom.copy(eye).applyMatrix4(probeMatrix).sub(SHELL_CENTRE).divide(SHELL_RADII);
    const along = probeAlong.copy(point).applyMatrix4(probeMatrix).sub(SHELL_CENTRE).divide(SHELL_RADII).sub(from);
    const a = along.lengthSq();
    const b = from.dot(along);
    const discriminant = b * b - a * (from.lengthSq() - 1);
    if (discriminant > 0) {
      const entry = (-b - Math.sqrt(discriminant)) / a;
      if (entry > 0 && entry < 0.98) return true;
    }
    const { origin, direction } = probe.ray;
    origin.copy(eye);
    direction.copy(point).sub(eye);
    const distance = direction.length();
    direction.divideScalar(distance);
    probe.far = distance - 0.12; // anchors may sit a little way inside a limb
    return probe.intersectObjects(this.limbs, false).length > 0;
  }
}
