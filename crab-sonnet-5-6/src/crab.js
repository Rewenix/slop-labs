import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, seeded } from './math.js';
import { carapaceGeometry, segment, spine, mergeShell, hairGeometry, sampleProfile, plate } from './geometry.js';
import { makeShellMaterial, eyeMaterial, hairMaterial } from './materials.js';

export const BODY_HEIGHT = 0.57;
const DEG = Math.PI / 180;

/** Claw poses in degrees: shoulder yaw/lift, elbow yaw/lift, wrist yaw/lift. Positive yaw swings forward. */
export const POSES = {
  rest: [40, 7, 55, -6, 44, -8],
  threat: [6, 36, 40, 24, 40, 16],
  held: [14, 20, 46, 10, 40, -6],
  waveHigh: [10, 48, 34, 32, 28, 30],
  waveOut: [-14, 44, 24, 36, 16, 26],
  tuck: [58, 2, 62, -8, 62, -8],
};
const POSE_LIMITS = [[-10, 85], [-55, 50], [20, 108], [-48, 45], [8, 118], [-68, 45]];

const LEG_LAYOUT = [
  // `bow` curves the outer segments forward (+) or back (-) when seen from above.
  { x: 0.50, z: 0.18, angle: 31, size: 1.0, bow: 0.13 },
  { x: 0.53, z: -0.04, angle: 5, size: 1.07, bow: 0.09 },
  { x: 0.50, z: -0.25, angle: -23, size: 1.04, bow: -0.1 },
  { x: 0.37, z: -0.42, angle: -53, size: 0.9, bow: -0.17 },
];
const HIP_Y = -0.17;
const COXA_ANGLE = -0.07;
const KNEE_BEND = 0.38;
const DACTYL_ANGLE = -1.15;

export class Crab {
  constructor() {
    this.random = seeded(7);
    this.scratch = new THREE.Vector3();
    this.material = makeShellMaterial();
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.body.position.y = BODY_HEIGHT;
    this.root.add(this.body);

    this.buildShell();
    this.buildEyes();
    this.buildFace();
    this.claws = [this.buildClaw(1, 1.1), this.buildClaw(-1, 0.94)];
    this.legs = [];
    for (const side of [1, -1]) {
      LEG_LAYOUT.forEach((layout, i) => this.legs.push(this.buildLeg(side, i, layout)));
    }
  }

  mesh(geometry, parent, material = this.material) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = material !== hairMaterial;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  group(parent, x = 0, y = 0, z = 0) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    parent.add(group);
    return group;
  }

  seed() {
    return [this.random() * 20, this.random() * 20, this.random() * 20];
  }

  buildShell() {
    const shell = carapaceGeometry();
    this.underside = (x, z) => shell.ventral(x, z, Math.min(1, Math.hypot(x, z) / 0.705)).y;
    this.mesh(shell.top, this.body);
    this.mesh(shell.bottom, this.body);

    // Abdomen: the tail every true crab keeps folded flat underneath.
    const plates = [[-0.56, 0.23], [-0.43, 0.175], [-0.3, 0.132], [-0.17, 0.098], [-0.05, 0.064]];
    const geometries = plates.map(([z, halfWidth]) => {
      const y = shell.ventral(0, z, clamp(-z / 0.665, 0, 1)).y - 0.002;
      const g = segment({
        length: halfWidth * 2,
        profile: [[0, 0.022, 0.066], [0.5, 0.034, 0.078], [1, 0.022, 0.066]],
        capStart: 0.2, capEnd: 0.2, zone: () => [1, 0, 0, 0], shade: () => 0.9,
      });
      g.translate(-halfWidth, y, z);
      return g;
    });
    this.mesh(mergeShell(geometries), this.body);

    // Fringe of bristles under the front half of the rim.
    const hairs = [];
    const outline = shell.outline;
    for (let i = 0; i < outline.length; i += 2) {
      const [x, z] = outline[i];
      if (z < 0.05) continue;
      hairs.push({
        at: new THREE.Vector3(x * 0.965, -0.035, z * 0.965),
        dir: new THREE.Vector3(x, -0.45 + this.random() * 0.2, z),
        length: 0.025 + this.random() * 0.035, radius: 0.0035,
      });
    }
    this.mesh(hairGeometry(hairs), this.body, hairMaterial);
  }

  buildEyes() {
    this.eyes = [1, -1].map(side => {
      const aim = this.group(this.body, side * 0.335, -0.005, 0.548);
      const stalk = segment({
        length: 0.175,
        profile: [[0, 0.058, 0.058], [0.5, 0.043, 0.043], [1, 0.056, 0.056]],
        capStart: 0.05, capEnd: 0.05, seed: this.seed(),
        zone: (t, up) => [0.4 * smoothstep(0, -0.8, up), 0, 0.22 * smoothstep(0.6, 1, t), 1],
      });
      stalk.rotateZ(Math.PI / 2);
      this.mesh(stalk, aim);
      const eye = this.mesh(new THREE.SphereGeometry(0.06, 32, 24), aim, eyeMaterial);
      eye.position.y = 0.197;
      eye.scale.set(1, 1.3, 1);
      return { side, aim, leanX: 0, leanZ: 0 };
    });
  }

  buildFace() {
    const thin = (from, dir, length, radius, curve, parent) => {
      const pivot = this.group(parent, from.x, from.y, from.z);
      const g = segment({
        length,
        profile: [[0, radius, radius], [1, radius * 0.18, radius * 0.18]],
        bend: t => curve * t * t, sides: 7, rings: 18, capStart: 0, capEnd: 0.04, seed: this.seed(),
        zone: () => [0.1, 0.3, 0.25, 1],
      });
      this.mesh(g, pivot).quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.normalize());
      return pivot;
    };
    this.antennae = [1, -1].map(side => thin(
      new THREE.Vector3(side * 0.16, -0.035, 0.63), new THREE.Vector3(side * 0.9, 0.0, 0.6), 0.44, 0.008, 0.07, this.body));
    this.antennules = [1, -1].map(side => thin(
      new THREE.Vector3(side * 0.065, -0.035, 0.67), new THREE.Vector3(side * 0.25, 0.08, 0.96), 0.13, 0.009, 0.045, this.body));

    // The two plates that cover the mouth (third maxillipeds).
    this.maxillipeds = [1, -1].map(side => {
      const pivot = this.group(this.body);
      this.mesh(plate({
        side, surface: this.underside, zFront: 0.668, zBack: 0.43, inner: 0.007, width: 0.135, depth: 0.032,
        seed: this.seed(), zone: (u, v) => [0.5, 0, 0.55 * (1 - v) + 0.25 * u, 0],
      }), pivot);
      const hairs = [];
      for (let i = 0; i < 22; i++) {
        // A fringe along the front edge and the inner seam.
        const front = i < 13;
        const x = side * (front ? 0.012 + this.random() * 0.085 : 0.012);
        const z = front ? 0.652 - this.random() * 0.012 : 0.48 + this.random() * 0.16;
        hairs.push({
          at: new THREE.Vector3(x, this.underside(x, z) - 0.018, z),
          dir: new THREE.Vector3((this.random() - 0.5) * 0.5, -0.7, front ? 0.8 : 0.2),
          length: 0.018 + this.random() * 0.022, radius: 0.0032,
        });
      }
      this.mesh(hairGeometry(hairs), pivot, hairMaterial);
      return { side, pivot };
    });
  }

  bristles(parent, count, length, profile, bend = () => 0) {
    const hairs = [];
    for (let i = 0; i < count; i++) {
      const t = 0.08 + this.random() * 0.84;
      // Mostly along the lower half of the limb.
      const a = -Math.PI / 2 + (this.random() - 0.5) * 3.4;
      const [ry, rz] = sampleProfile(profile, t);
      hairs.push({
        at: new THREE.Vector3(t * length, bend(t) + Math.sin(a) * ry * 0.93, Math.cos(a) * rz * 0.93),
        dir: new THREE.Vector3(0.75, Math.sin(a), Math.cos(a)),
        length: 0.022 + this.random() * 0.04, radius: 0.0034,
      });
    }
    this.mesh(hairGeometry(hairs), parent, hairMaterial);
  }

  joint(radius, part, shade = 0.55) {
    const g = segment({
      length: radius * 2,
      profile: [[0, radius, radius], [1, radius, radius]],
      capStart: 0.5, capEnd: 0.5, sides: 16, rings: 12, square: 1, seed: this.seed(),
      zone: () => [0.15, 0, 0.3, part], shade: () => shade,
    });
    g.translate(-radius, 0, 0);
    return g;
  }

  buildClaw(side, size) {
    const mirror = this.group(this.body, side * 0.4, -0.13, 0.46);
    mirror.scale.set(side * size, size, size);
    const shoulder = this.group(mirror);
    const limbZone = (t, up) => [
      smoothstep(0.3, -0.8, up) * 0.9, 0,
      Math.max(1 - smoothstep(0, 0.14, t), smoothstep(0.86, 1, t)) * 0.6, 2,
    ];

    const merusLength = 0.44;
    const merusProfile = [[0, 0.075, 0.072], [0.45, 0.118, 0.098], [0.8, 0.124, 0.098], [1, 0.084, 0.074]];
    const merus = segment({ length: merusLength, profile: merusProfile, ridge: 0.18, zone: limbZone, seed: this.seed() });
    const merusSpine = spine(new THREE.Vector3(0.37, 0.115, 0), new THREE.Vector3(0.7, 0.7, 0.1), 0.06, 0.024, [0, 0, 0.3, 2], this.seed());
    this.mesh(mergeShell([merus, merusSpine, this.joint(0.07, 2, 0.8)]), shoulder);
    const base = segment({
      length: 0.2, profile: [[0, 0.075, 0.085], [1, 0.072, 0.078]], seed: this.seed(),
      zone: () => [0.75, 0, 0.25, 2],
    });
    base.rotateY(-0.75);
    base.translate(-0.135, 0, -0.125);
    this.mesh(base, mirror);
    this.bristles(shoulder, 22, merusLength, merusProfile);

    const elbow = this.group(shoulder, merusLength, 0, 0);
    const carpusProfile = [[0, 0.085, 0.082], [0.5, 0.132, 0.116], [1, 0.1, 0.085]];
    const carpus = segment({ length: 0.28, profile: carpusProfile, zone: limbZone, seed: this.seed() });
    const carpusSpine = spine(new THREE.Vector3(0.17, 0.035, 0.092), new THREE.Vector3(0.55, 0.25, 0.8), 0.085, 0.032, [0.15, 0, 0.35, 2], this.seed());
    this.mesh(mergeShell([carpus, carpusSpine, this.joint(0.076, 2)]), elbow);

    const wrist = this.group(elbow, 0.28, 0, 0);
    const palmProfile = [[0, 0.084, 0.074], [0.22, 0.147, 0.1], [0.62, 0.188, 0.118], [0.87, 0.172, 0.103], [1, 0.136, 0.078]];
    const palm = segment({
      length: 0.47, profile: palmProfile, ridge: 0.12, square: 0.84, sides: 36, rings: 44, capEnd: 0.13,
      seed: this.seed(),
      zone: (t, up) => [smoothstep(0.15, -0.75, up), 0, Math.max(1 - smoothstep(0, 0.12, t), smoothstep(0.85, 1, t) * 0.6) * 0.6, 2],
    });
    const fingerBend = t => 0.078 * t * t;
    const fingerProfile = [[0, 0.088, 0.066], [0.45, 0.058, 0.046], [1, 0.006, 0.006]];
    const finger = segment({
      length: 0.37, profile: fingerProfile, bend: fingerBend, capStart: 0.1, capEnd: 0.02, seed: this.seed(),
      zone: (t, up) => [smoothstep(0.2, -0.8, up) * 0.8 * (1 - t), smoothstep(0.34, 0.74, t), 0, 2],
    });
    finger.translate(0.4, -0.082, 0);
    const extras = [];
    for (const [t, len] of [[0.1, 0.035], [0.25, 0.046], [0.4, 0.028], [0.54, 0.032], [0.68, 0.02]]) {
      const [ry] = sampleProfile(fingerProfile, t);
      extras.push(spine(new THREE.Vector3(0.4 + t * 0.37, -0.082 + fingerBend(t) + ry * 0.8, 0),
        new THREE.Vector3(0.2, 1, 0), len, 0.02, [0.95, 0, 0, 2], this.seed()));
    }
    // A row of granules along the top of the hand.
    for (let i = 0; i < 6; i++) {
      const t = 0.3 + i * 0.11;
      const [ry] = sampleProfile(palmProfile, t);
      extras.push(spine(new THREE.Vector3(t * 0.47, ry * 1.06, 0.012), new THREE.Vector3(0.6, 1, 0.1),
        0.026, 0.016, [0, 0, 0.12, 2], this.seed()));
    }
    this.mesh(mergeShell([palm, finger, ...extras, this.joint(0.072, 2)]), wrist);
    this.bristles(wrist, 30, 0.47, palmProfile);

    const dactyl = this.group(wrist, 0.43, 0.077, 0);
    const dactylBend = t => 0.046 * Math.sin(Math.PI * t) - 0.088 * t * t;
    const dactylProfile = [[0, 0.074, 0.06], [0.45, 0.051, 0.041], [1, 0.006, 0.006]];
    const movable = segment({
      length: 0.375, profile: dactylProfile, bend: dactylBend, capStart: 0.12, capEnd: 0.02, seed: this.seed(),
      zone: (t) => [0, smoothstep(0.36, 0.78, t), 0.5 * (1 - smoothstep(0, 0.2, t)), 2],
    });
    const teeth = [[0.2, 0.03], [0.36, 0.044], [0.52, 0.026], [0.66, 0.022]].map(([t, len]) => {
      const [ry] = sampleProfile(dactylProfile, t);
      return spine(new THREE.Vector3(t * 0.375, dactylBend(t) - ry * 0.8, 0), new THREE.Vector3(0.2, -1, 0),
        len, 0.019, [0.95, 0, 0, 2], this.seed());
    });
    this.mesh(mergeShell([movable, ...teeth]), dactyl);

    const tip = this.group(wrist, 0.765, -0.012, 0);
    for (const joint of [shoulder, elbow, wrist]) joint.rotation.order = 'YZX';

    const claw = {
      side, mirror, shoulder, elbow, wrist, dactyl, tip,
      pose: POSES.rest.slice(), goal: POSES.rest.slice(), open: 0.12, openGoal: 0.12, rate: 8,
    };
    this.applyClaw(claw, claw.pose);
    return claw;
  }

  applyClaw(claw, pose) {
    claw.shoulder.rotation.set(0, -pose[0] * DEG, pose[1] * DEG);
    claw.elbow.rotation.set(0, -pose[2] * DEG, pose[3] * DEG);
    claw.wrist.rotation.set(0, -pose[4] * DEG, pose[5] * DEG);
    claw.dactyl.rotation.z = claw.open;
  }

  updateClaws(dt) {
    for (const claw of this.claws) {
      for (let i = 0; i < 6; i++) claw.pose[i] = damp(claw.pose[i], claw.goal[i], claw.rate, dt);
      claw.open = damp(claw.open, claw.openGoal, 16, dt);
      this.applyClaw(claw, claw.pose);
    }
  }

  /** Joint angles that bring a claw's pincers to a point given in body space. */
  solveClaw(claw, target) {
    const point = new THREE.Vector3();
    const cost = pose => {
      this.applyClaw(claw, pose);
      claw.mirror.updateWorldMatrix(true, true);
      this.body.worldToLocal(claw.tip.getWorldPosition(point));
      let penalty = 0;
      for (let i = 0; i < 6; i++) penalty += (pose[i] - POSES.rest[i]) ** 2;
      return point.distanceToSquared(target) + penalty * 2e-6;
    };
    const best = POSES.rest.slice();
    let bestCost = cost(best), step = 22;
    for (let guard = 0; guard < 200 && step > 0.5; guard++) {
      let improved = false;
      for (let i = 0; i < 6; i++) {
        for (const direction of [1, -1]) {
          const trial = best.slice();
          trial[i] = clamp(trial[i] + direction * step, ...POSE_LIMITS[i]);
          const value = cost(trial);
          if (value < bestCost - 1e-7) {
            best[i] = trial[i];
            bestCost = value;
            improved = true;
          }
        }
      }
      if (!improved) step /= 2;
    }
    this.applyClaw(claw, claw.pose);
    return best;
  }

  buildLeg(side, index, { x, z, angle, size, bow }) {
    const lengths = {
      coxa: 0.28 * size, merus: 0.56 * size, carpus: 0.27 * size, propodus: 0.36 * size, dactyl: 0.36 * size,
    };
    const thick = 0.55 + 0.45 * size;
    const scale = profile => profile.map(([t, ry, rz]) => [t, ry * thick, rz * thick]);
    const zone = (t, up) => [
      smoothstep(0.25, -0.85, up) * 0.85, 0,
      Math.max(1 - smoothstep(0, 0.14, t), smoothstep(0.86, 1, t)) * 0.45, 1,
    ];

    const root = this.group(this.body, side * x, HIP_Y, z);
    const coxa = this.group(root);
    this.mesh(segment({
      length: lengths.coxa, profile: scale([[0, 0.085, 0.1], [0.6, 0.08, 0.094], [1, 0.068, 0.078]]),
      zone: () => [0.55, 0, 0.3, 1], seed: this.seed(),
    }), coxa);

    const limb = (parent, offset, length, profile, options = {}) => {
      const joint = this.group(parent, offset, 0, 0);
      const parts = [segment({ length, profile, zone, seed: this.seed(), ...options })];
      return { joint, parts };
    };

    const merusProfile = scale([[0, 0.066, 0.058], [0.3, 0.102, 0.072], [0.72, 0.096, 0.066], [1, 0.066, 0.053]]);
    const merus = limb(coxa, lengths.coxa, lengths.merus, merusProfile, { ridge: 0.16 });
    merus.parts.push(spine(new THREE.Vector3(lengths.merus * 0.86, 0.082 * thick, 0), new THREE.Vector3(0.85, 0.55, 0),
      0.055, 0.018, [0, 0, 0.3, 1], this.seed()));

    const carpusProfile = scale([[0, 0.064, 0.052], [0.4, 0.078, 0.06], [1, 0.058, 0.046]]);
    const carpus = limb(merus.joint, lengths.merus, lengths.carpus, carpusProfile, { ridge: 0.2 });
    carpus.parts.push(spine(new THREE.Vector3(lengths.carpus * 0.82, 0.068 * thick, 0), new THREE.Vector3(0.8, 0.6, 0),
      0.045, 0.015, [0, 0, 0.3, 1], this.seed()));

    const propodusProfile = scale([[0, 0.059, 0.046], [0.5, 0.062, 0.043], [1, 0.04, 0.032]]);
    const propodus = limb(carpus.joint, lengths.carpus, lengths.propodus, propodusProfile);

    const dactylProfile = scale([[0, 0.042, 0.033], [0.5, 0.03, 0.022], [1, 0.004, 0.004]]);
    const dactylBend = t => 0.042 * size * Math.sin(Math.PI * t);
    const dactyl = limb(propodus.joint, lengths.propodus, lengths.dactyl, dactylProfile, {
      bend: dactylBend, capEnd: 0.02,
      zone: (t, up) => [smoothstep(0.2, -0.8, up) * 0.6 * (1 - t), smoothstep(0.52, 0.95, t) * 0.9, 0.4 * (1 - smoothstep(0, 0.2, t)), 1],
    });

    for (const [part, radius] of [[merus, 0.06], [carpus, 0.051], [propodus, 0.044], [dactyl, 0.033]]) {
      this.mesh(mergeShell([...part.parts, this.joint(radius * thick, 1)]), part.joint);
    }
    this.bristles(merus.joint, 30, lengths.merus, merusProfile);
    this.bristles(carpus.joint, 14, lengths.carpus, carpusProfile);
    this.bristles(propodus.joint, 34, lengths.propodus, propodusProfile);
    this.bristles(dactyl.joint, 16, lengths.dactyl * 0.7, dactylProfile, dactylBend);

    const direction = new THREE.Vector2(side * Math.cos(angle * DEG), Math.sin(angle * DEG));
    const reach = 1.28 * size;
    return {
      side, index, size, lengths, root, coxa, bow,
      merus: merus.joint, carpus: carpus.joint, propodus: propodus.joint, dactyl: dactyl.joint,
      hip: new THREE.Vector3(side * x, HIP_Y, z),
      direction, reach,
      // Legs alternate so that four stay planted while four swing.
      group: side === 1 ? index % 2 : (index + 1) % 2,
      foot: new THREE.Vector3(), from: new THREE.Vector3(), stepping: false, t: 0,
    };
  }

  /** Two-bone inverse kinematics in the vertical plane through hip and foot. */
  solveLeg(leg, footInBody) {
    const { lengths, side, bow } = leg;
    const dx = footInBody.x - leg.hip.x, dy = footInBody.y - leg.hip.y, dz = footInBody.z - leg.hip.z;
    const u = Math.hypot(dx, dz);
    const a = lengths.merus;
    const c = lengths.carpus, p = lengths.propodus;
    const b = Math.hypot(c + p * Math.cos(KNEE_BEND), p * Math.sin(KNEE_BEND));
    const offset = Math.atan2(-p * Math.sin(KNEE_BEND), c + p * Math.cos(KNEE_BEND));

    leg.merus.rotation.y = side * bow;
    leg.carpus.rotation.y = leg.propodus.rotation.y = leg.dactyl.rotation.y = -side * bow;

    // The sideways bow shifts the tip a little, so solve, measure and correct.
    const tip = this.scratch;
    let reach = u, rise = dy;
    for (let pass = 0; pass < 3; pass++) {
      const au = reach - lengths.dactyl * Math.cos(DACTYL_ANGLE) - lengths.coxa * Math.cos(COXA_ANGLE);
      const av = rise - lengths.dactyl * Math.sin(DACTYL_ANGLE) - lengths.coxa * Math.sin(COXA_ANGLE);
      const distance = clamp(Math.hypot(au, av), Math.abs(a - b) + 0.01, a + b - 0.005);
      const base = Math.atan2(av, au);
      const upper = base + Math.acos(clamp((a * a + distance * distance - b * b) / (2 * a * distance), -1, 1));
      const lower = Math.atan2(Math.sin(base) * distance - Math.sin(upper) * a, Math.cos(base) * distance - Math.cos(upper) * a);
      const carpus = lower - offset;
      const propodus = carpus - KNEE_BEND;

      leg.coxa.rotation.z = COXA_ANGLE;
      leg.merus.rotation.z = upper - COXA_ANGLE;
      leg.carpus.rotation.z = carpus - upper;
      leg.propodus.rotation.z = propodus - carpus;
      leg.dactyl.rotation.z = DACTYL_ANGLE - propodus;

      tip.set(lengths.dactyl, 0, 0);
      for (const joint of [leg.dactyl, leg.propodus, leg.carpus, leg.merus, leg.coxa]) {
        joint.updateMatrix();
        tip.applyMatrix4(joint.matrix);
      }
      reach += u - Math.hypot(tip.x, tip.z);
      rise += dy - tip.y;
    }
    leg.root.rotation.y = Math.atan2(-dz, dx) - Math.atan2(-tip.z, tip.x);
  }

  updateEyes(dt, targetWorld, retract) {
    const local = this.body.worldToLocal(targetWorld.clone());
    for (const eye of this.eyes) {
      const d = local.clone().sub(eye.aim.position).normalize();
      eye.leanX = damp(eye.leanX, clamp(d.x * 0.42, -0.36, 0.36), 7, dt);
      eye.leanZ = damp(eye.leanZ, clamp((d.z - 0.45) * 0.3, -0.34, 0.2), 7, dt);
      eye.aim.rotation.x = lerp(0.36 + eye.leanZ, -0.12, retract);
      eye.aim.rotation.z = -lerp(eye.side * 0.3 + eye.leanX, eye.side * 1.32, retract);
      eye.aim.scale.y = 1 - 0.42 * retract;
    }
  }

  /** Antenna flicks and mouthpart flutter; `chew` is 0..1. */
  updateFace(time, chew) {
    this.antennae.forEach((antenna, i) => {
      antenna.rotation.y = Math.sin(time * 1.3 + i * 2) * 0.12 + Math.sin(time * 3.7 + i) * 0.05;
      antenna.rotation.x = Math.sin(time * 0.9 + i * 4) * 0.1;
    });
    this.antennules.forEach((antennule, i) => {
      // Antennules flick in quick bursts to sample the water and air.
      const burst = Math.max(0, Math.sin(time * 0.8 + i * 1.7)) ** 6;
      antennule.rotation.x = -burst * Math.abs(Math.sin(time * 23 + i)) * 0.45;
    });
    const idle = Math.max(0, Math.sin(time * 0.55)) ** 12 * 0.5;
    for (const { side, pivot } of this.maxillipeds) {
      const open = Math.max(chew, idle) * Math.max(0, Math.sin(time * 13 + (side > 0 ? 0 : 1.4)));
      pivot.position.x = side * open * 0.03;
      pivot.position.y = -open * 0.02;
    }
  }

  /** Generous hit volume (body plus claws) for clicking and dragging. */
  hitTest(ray) {
    this.body.updateWorldMatrix(true, false);
    const local = ray.clone().applyMatrix4(this.body.matrixWorld.clone().invert());
    local.origin.y *= 2;
    local.direction.y *= 2;
    local.direction.normalize();
    const spheres = [[0, 0, 0, 1.05], [0.42, -0.1, 1.15, 0.5], [-0.42, -0.1, 1.12, 0.45]];
    let nearest = Infinity;
    const hit = new THREE.Vector3();
    for (const [x, y, z, radius] of spheres) {
      if (local.intersectSphere(new THREE.Sphere(new THREE.Vector3(x, y * 2, z), radius), hit)) {
        nearest = Math.min(nearest, hit.distanceTo(local.origin));
      }
    }
    return nearest < Infinity;
  }
}
