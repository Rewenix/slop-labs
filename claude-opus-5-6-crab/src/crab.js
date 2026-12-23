// Builds the crab from its plates and poses it. Limbs are solved as right-hand limbs;
// the left side lives in a mirrored group, so both sides share geometry and maths.

import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Matrix4, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, Quaternion, SphereGeometry, Vector2, Vector3,
} from '../vendor/three.js';
import {
  CLAW, EYE, HINGE, LEG, PARTS, eyeStalk, shellUV, sliceU, surfaceNormal,
} from './anatomy.js';
import { TAU, clamp, lerp, random, smooth } from './math.js';

const V = (x, y, z) => new Vector3(x, y, z);

/* ---------------------------------------------------------------- geometry */

function meshPart({ surface, nu, nv, slice }, detail) {
  const cols = Math.max(12, Math.round(nu * detail)), rows = Math.max(10, Math.round(nv * detail));
  const count = (cols + 1) * (rows + 1);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  let k = 0;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++, k++) {
    const u = i / cols, v = j / rows;
    const p = surface(u, v);
    position.set(p, k * 3);
    normal.set(surfaceNormal(surface, u, v), k * 3);
    uv.set(slice ? [sliceU(slice, u), v] : shellUV(p[0], p[2]), k * 2);
  }
  const index = new Uint32Array(cols * rows * 6);
  k = 0;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
    index.set([a, c, b, b, c, d], k);
    k += 6;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}

/** A thin tapering whisker through a few points. */
function whisker(points, r0, r1, sides = 6, steps = 20) {
  const at = t => {
    const f = t * (points.length - 1), i = Math.min(points.length - 2, Math.floor(f)), s = f - i;
    const p = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    return [0, 1, 2].map(a => 0.5 * (2 * p[1][a] + (p[2][a] - p[0][a]) * s
      + (2 * p[0][a] - 5 * p[1][a] + 4 * p[2][a] - p[3][a]) * s * s
      + (3 * p[1][a] - p[0][a] - 3 * p[2][a] + p[3][a]) * s ** 3));
  };
  const position = [], normal = [], index = [];
  const dir = V(), side = V(), up = V(), n = V();
  for (let j = 0; j <= steps; j++) {
    const t = j / steps, p = at(t);
    dir.set(...at(Math.min(1, t + 0.01))).sub(V(...at(Math.max(0, t - 0.01)))).normalize();
    side.set(0, 1, 0.13).cross(dir).normalize();
    up.crossVectors(dir, side);
    const r = lerp(r0, r1, t) * (1 + 0.12 * Math.cos(t * 90)); // faint rings
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * TAU;
      n.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      position.push(p[0] + n.x * r, p[1] + n.y * r, p[2] + n.z * r);
      normal.push(n.x, n.y, n.z);
      if (j < steps && i < sides) {
        const q = j * (sides + 1) + i;
        index.push(q, q + 1, q + sides + 1, q + 1, q + sides + 2, q + sides + 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  g.setIndex(index);
  return g;
}

/**
 * Bristles rooted on a limb surface.
 * rows: [angle u, spread, from v, to v, count, length, lean towards the tip]
 */
function bristles(surface, rows, seed, density) {
  const rnd = random(seed);
  const position = [], normal = [], color = [], index = [];
  const root = new Color(0x3a2015), tip = new Color(0xb98a55);
  const n = V(), along = V(), side = V(), a = V(), p = V(), q = V();
  for (const [u0, spread, v0, v1, count, length, lean] of rows) {
    for (let i = 0; i < count * density; i++) {
      const u = u0 + (rnd() + rnd() - 1) * spread, v = lerp(v0, v1, rnd());
      const s = surface(u, v), t = surface(u, Math.min(1, v + 0.01));
      n.set(...surfaceNormal(surface, u, v));
      along.set(t[0] - s[0], t[1] - s[1], t[2] - s[2]).normalize();
      a.copy(n).addScaledVector(along, lean * (0.7 + 0.6 * rnd()));
      side.crossVectors(n, along).normalize();
      a.addScaledVector(side, (rnd() - 0.5) * 0.5).normalize();
      const len = length * (0.55 + 0.7 * rnd()), thick = 0.0013 + 0.0009 * rnd();
      const base = position.length / 3;
      for (let j = 0; j < 3; j++) {
        const f = j / 2;
        p.set(...s).addScaledVector(n, -0.003).addScaledVector(a, len * f).addScaledVector(along, len * 0.22 * f * f);
        const r = thick * (1 - f) + 0.0003;
        for (let k = 0; k < 3; k++) {
          const w = (k / 3) * TAU;
          q.copy(side).multiplyScalar(Math.cos(w)).addScaledVector(n, Math.sin(w) * 0.6).addScaledVector(along, Math.sin(w) * 0.6);
          position.push(p.x + q.x * r, p.y + q.y * r, p.z + q.z * r);
          normal.push(q.x * 0.6 + n.x * 0.4, q.y * 0.6 + n.y * 0.4, q.z * 0.6 + n.z * 0.4);
          color.push(lerp(root.r, tip.r, f * f), lerp(root.g, tip.g, f * f), lerp(root.b, tip.b, f * f));
          if (j < 2) {
            const c = base + j * 3 + k, d = base + j * 3 + ((k + 1) % 3);
            index.push(c, d, c + 3, d, d + 3, c + 3);
          }
        }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
  g.setIndex(index);
  return g;
}

/* -------------------------------------------------------------------- pose */

const UP = V(0, 1, 0);
const m = new Matrix4();
const ax = V(), ay = V(), az = V();

/** Orientation whose +x follows `dir` and whose +y leans towards `up`. */
export function aim(out, dir, up) {
  ax.copy(dir).normalize();
  az.crossVectors(ax, up).normalize();
  ay.crossVectors(az, ax);
  return out.setFromRotationMatrix(m.makeBasis(ax, ay, az));
}

const pose = (merus, carpus, hand, handUp, open, carpusUp = [0, 1, 0]) => ({
  merus: aim(new Quaternion(), V(...merus), UP),
  carpus: aim(new Quaternion(), V(...carpus), V(...carpusUp)),
  hand: aim(new Quaternion(), V(...hand), V(...handUp)),
  handUp: V(...handUp),
  open,
});

// Claw poses for a right-hand claw in body space: directions of each segment.
export const POSES = {
  rest: pose([0.9, 0.02, 0.44], [0.44, 0.08, 0.9], [-0.8, -0.2, 0.56], [-0.1, 1, 0.12], 0.05),
  tuck: pose([0.92, 0.06, 0.34], [0.46, 0.14, 0.88], [-0.83, -0.15, 0.46], [-0.06, 1, 0.2], 0),
  aside: pose([0.94, 0.03, 0.34], [0.66, 0.07, 0.75], [-0.5, -0.06, 0.86], [-0.1, 1, 0.25], 0.12),
  threat: pose([0.86, 0.28, 0.42], [0.78, 0.4, 0.48], [0.5, 0.66, 0.56], [-0.7, 0.55, -0.05], 0.72, [-0.45, 0.85, 0]),
  // The hand rolls over so the fingers close from either side of the food, clear of the sand.
  reach: pose([0.72, 0.12, 0.68], [0.34, 0.12, 0.93], [-0.36, -0.5, 0.78], [-1, 0.1, 0.1], 0.5),
  grab: pose([0.72, 0.12, 0.68], [0.34, 0.09, 0.93], [-0.36, -0.53, 0.76], [-1, 0.1, 0.1], 0.14),
  raise: pose([0.8, 0.2, 0.56], [0.36, 0.26, 0.9], [-0.5, 0, 0.86], [-0.9, 0.4, 0.1], 0.14),
  eat: pose([0.96, -0.02, 0.26], [0.36, 0.12, 0.92], [-0.985, -0.12, 0.05], [-0.05, 1, 0.28], 0.12),
};

const HIPS = [
  // position, knee lean (pole z), resting foot (x, z)
  { hip: V(0.5, -0.255, 0.2), lean: 0.1, home: [1.62, 0.68] },
  { hip: V(0.52, -0.265, 0.035), lean: 0.05, home: [1.88, 0.24] },
  { hip: V(0.5, -0.265, -0.13), lean: -0.05, home: [1.82, -0.35] },
  { hip: V(0.42, -0.255, -0.28), lean: -0.12, home: [1.42, -0.86] },
];
const SHOULDER = V(0.35, -0.19, 0.27);
const LEG_SIZE = [0.95, 1.03, 1, 0.9];
const MAX_REACH = 1.76;

const TIP = Math.hypot(1, 0.048 / LEG.dactyl); // the tip hooks slightly inwards
const HOOK = Math.atan(0.048 / LEG.dactyl);
const KINK = 0.24;
const CHORD = Math.hypot(LEG.carpus + LEG.propodus * Math.cos(KINK), LEG.propodus * Math.sin(KINK));
const LIFT = Math.atan2(LEG.propodus * Math.sin(KINK), LEG.carpus + LEG.propodus * Math.cos(KINK));

const e1 = V(), e2 = V(), dirn = V(), pt = V();

function placeAlong(mesh, from, angle, size) {
  dirn.copy(e1).multiplyScalar(Math.cos(angle)).addScaledVector(e2, Math.sin(angle));
  mesh.position.copy(from);
  aim(mesh.quaternion, dirn, pt.copy(e1).multiplyScalar(-Math.sin(angle)).addScaledVector(e2, Math.cos(angle)));
  mesh.scale.setScalar(size);
  return dirn;
}

const shift = V(); // carried down the limb, so each segment follows the one before
function hingeAtTop(mesh, before, after, height) {
  shift
    .addScaledVector(e1, height * (Math.sin(after) - Math.sin(before)))
    .addScaledVector(e2, height * (Math.cos(before) - Math.cos(after)))
    .addScaledVector(pt.copy(e1).multiplyScalar(Math.cos(after)).addScaledVector(e2, Math.sin(after)), -0.17 * height);
  mesh.position.add(shift);
}

export class Crab {
  constructor(textures, { detail = 1 } = {}) {
    this.root = new Group();
    this.body = new Group();
    this.root.add(this.body);
    this.materials = this.#makeMaterials(textures);
    const { shell, under, legs, claws, eye, hair, soft } = this.materials;

    const geo = {};
    for (const [name, part] of Object.entries(PARTS)) geo[name] = meshPart(part, detail);
    const stalk = meshPart({ surface: eyeStalk, nu: 24, nv: 24, slice: PARTS.legCarpus.slice }, detail);
    const add = (parent, geometry, material) => {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    this.back = add(this.body, geo.carapace, shell);
    add(this.body, geo.underside, under);

    const density = detail < 1 ? 0.6 : 1;
    const hairs = {
      legMerus: bristles(PARTS.legMerus.surface, [[0.25, 0.05, 0.35, 0.92, 36, 0.02, 1.1], [0.75, 0.05, 0.3, 0.92, 60, 0.026, 1.1]], 1, density),
      legCarpus: bristles(PARTS.legCarpus.surface, [[0.25, 0.04, 0.2, 0.9, 60, 0.026, 1.1], [0.75, 0.04, 0.3, 0.9, 40, 0.026, 1.1]], 2, density),
      legPropodus: bristles(PARTS.legPropodus.surface, [[0.25, 0.04, 0.1, 0.92, 170, 0.034, 1.2], [0.75, 0.04, 0.1, 0.92, 170, 0.034, 1.2], [0, 0.02, 0.2, 0.9, 50, 0.02, 1.4], [0.5, 0.02, 0.2, 0.9, 50, 0.02, 1.4]], 3, density),
      legDactyl: bristles(PARTS.legDactyl.surface, [[0.25, 0.04, 0.06, 0.78, 150, 0.03, 1.5], [0.75, 0.04, 0.06, 0.78, 150, 0.03, 1.5], [0, 0.03, 0.08, 0.7, 90, 0.022, 1.6], [0.5, 0.03, 0.08, 0.7, 90, 0.022, 1.6]], 4, density),
      mouthDoor: bristles(PARTS.mouthDoor.surface, [[0.25, 0.06, 0.1, 0.95, 60, 0.026, 0.4], [0.75, 0.06, 0.1, 0.95, 30, 0.022, 0.4]], 5, density),
    };

    this.sides = [1, -1].map(sign => {
      const group = new Group();
      group.scale.x = sign;
      this.body.add(group);

      const legParts = HIPS.map((h, i) => {
        const meshes = ['legMerus', 'legCarpus', 'legPropodus', 'legDactyl'].map(name => {
          const mesh = add(group, geo[name], legs);
          const fringe = add(mesh, hairs[name], hair);
          fringe.castShadow = false;
          return mesh;
        });
        return { ...h, size: LEG_SIZE[i], meshes, knee: V(), wrist: V(), ankle: V(), tip: V(), stretch: 0 };
      });

      const size = sign > 0 ? 1.04 : 0.96; // crusher and cutter claws differ slightly
      const claw = {
        size,
        merus: add(group, geo.clawMerus, claws),
        carpus: add(group, geo.clawCarpus, claws),
        hand: add(group, geo.clawHand, claws),
        quats: { merus: new Quaternion(), carpus: new Quaternion(), hand: new Quaternion() },
        open: 0,
      };
      claw.finger = add(claw.hand, geo.clawFinger, claws);
      claw.finger.position.set(...HINGE);
      for (const k of ['merus', 'carpus', 'hand']) claw[k].scale.setScalar(size);

      const eyeball = new Group();
      eyeball.position.set(...EYE);
      add(eyeball, stalk, legs);
      const cornea = add(eyeball, new SphereGeometry(1, 28, 20), eye);
      cornea.position.set(0.084, 0.003, 0);
      cornea.scale.set(0.037, 0.0385, 0.0375);
      group.add(eyeball);

      const antenna = add(group, whisker([[0, 0, 0], [0.03, 0.02, 0.07], [0.09, 0.07, 0.16], [0.18, 0.1, 0.25]], 0.0095, 0.002), soft);
      antenna.position.set(0.15, -0.045, 0.565);
      const antennule = new Group();
      antennule.position.set(0.062, -0.05, 0.575);
      add(antennule, whisker([[0, 0, 0], [0.012, 0.035, 0.035], [0.02, 0.05, 0.075]], 0.011, 0.006), soft);
      add(antennule, whisker([[0.02, 0.05, 0.075], [0.024, 0.085, 0.09], [0.03, 0.11, 0.075]], 0.006, 0.0015), soft);
      add(antennule, whisker([[0.02, 0.05, 0.075], [0.028, 0.075, 0.1], [0.036, 0.09, 0.115]], 0.0045, 0.0012), soft);
      group.add(antennule);

      const door = add(group, geo.mouthDoor, under);
      add(door, hairs.mouthDoor, hair).castShadow = false;
      const guard = add(group, geo.mouthDoor, under); // the slim outer branch
      guard.scale.set(0.98, 0.36, 0.8);
      const palp = add(group, whisker([[0, 0, 0], [0.012, 0.035, 0.03], [-0.02, 0.02, 0.05], [-0.045, -0.03, 0.045]], 0.013, 0.004, 8), soft);

      return { sign, group, legs: legParts, claw, eyeball, antenna, antennule, door, guard, palp };
    });

    this.eyeAim = [new Quaternion(), new Quaternion()];
    this.setEyes(0, 0, 0);
    this.setMouth(0, 0);
    this.sides.forEach((_, s) => this.setClaw(s, POSES.rest));
  }

  #makeMaterials(t) {
    const shelly = (set, extra = {}) => new MeshPhysicalMaterial({
      color: 0xffffff, map: set.color, normalMap: set.normal, roughnessMap: set.surface, aoMap: set.surface,
      roughness: 1, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.3,
      clearcoatNormalMap: set.normal, clearcoatNormalScale: new Vector2(0.6, 0.6), ...extra,
    });
    const clay = () => new MeshStandardMaterial({ color: 0xb8704f, roughness: 0.55 });
    const soft = new MeshPhysicalMaterial({ color: 0x74351f, roughness: 0.45, clearcoat: 0.3 });
    return {
      shell: t ? shelly(t.shell) : clay(),
      under: t ? shelly(t.under) : clay(),
      legs: t ? shelly(t.legs) : clay(),
      claws: t ? shelly(t.claws, { clearcoat: 0.45 }) : clay(),
      eye: new MeshPhysicalMaterial({ color: 0x0b0706, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04 }),
      hair: new MeshStandardMaterial({ vertexColors: true, roughness: 0.65, side: DoubleSide }),
      soft,
    };
  }

  /** Shade the crab by its own bulk and by the sand close beneath it. */
  shadeWith(uniforms, occlusion) {
    for (const [name, material] of Object.entries(this.materials)) {
      const limb = name === 'legs' || name === 'claws' || name === 'hair';
      material.onBeforeCompile = shader => {
        shader.uniforms.uBodyInverse = uniforms.uBodyInverse;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>\nvarying vec3 vPlace;\n${occlusion}`)
          .replace('#include <aomap_fragment>', `#include <aomap_fragment>
            vec3 facing = inverseTransformDirection(normal, viewMatrix);
            float own = 1.0 - 0.62 * clamp(0.5 - 0.5 * facing.y, 0.0, 1.0) * exp(-max(vPlace.y, 0.0) * 1.7);
            ${limb ? 'own *= 1.0 - 0.8 * bodyShade(vPlace, facing);' : ''}
            reflectedLight.indirectDiffuse *= own;
            reflectedLight.indirectSpecular *= own;
            #ifdef USE_CLEARCOAT
              clearcoatSpecularIndirect *= own;
            #endif
          `);
      };
      material.customProgramCacheKey = () => (limb ? 'limb' : 'trunk');
    }
  }

  /** Put a foot at a point given in body space. Joint positions stay on the leg for others to use. */
  setLeg(side, i, footInBody) {
    const { sign, legs } = this.sides[side];
    const leg = legs[i], k = leg.size;
    const foot = leg.tip.copy(footInBody);
    foot.x *= sign;
    e1.subVectors(foot, leg.hip);
    let reach = e1.length();
    const max = MAX_REACH * k;
    leg.stretch = reach / max;
    if (reach > max) { e1.multiplyScalar(max / reach); foot.copy(leg.hip).add(e1); reach = max; }
    e1.divideScalar(reach);
    const elevation = Math.asin(clamp(e1.y, -1, 1));
    e2.set(0, 1, leg.lean).addScaledVector(e1, -(e1.y + leg.lean * e1.z)).normalize();

    // The upper leg leaves from under the shell rim, so it may only rise so far. It drops
    // as the foot reaches out; the lower leg then closes the gap from knee to foot.
    const L1 = LEG.merus * k, L2 = CHORD * k, L3 = LEG.dactyl * TIP * k;
    const spread = smooth(1.3, 1.78, Math.hypot(foot.x - leg.hip.x, foot.z - leg.hip.z) / k);
    const far = (L2 + L3) * 0.995;
    const limit = Math.acos(clamp((L1 * L1 + reach * reach - far * far) / (2 * L1 * reach), -1, 1));
    const a1 = Math.min(lerp(0.345, 0.02, spread) - elevation, limit);
    const kx = reach - Math.cos(a1) * L1, ky = -Math.sin(a1) * L1; // knee to foot
    const d = clamp(Math.hypot(kx, ky), Math.abs(L2 - L3) * 1.05, far);
    const a2 = Math.atan2(ky, kx) + Math.acos(clamp((L2 * L2 + d * d - L3 * L3) / (2 * L2 * d), -1, 1));

    const [merus, carpus, propodus, claw] = leg.meshes;
    leg.knee.copy(leg.hip).addScaledVector(placeAlong(merus, leg.hip, a1, k), L1);
    placeAlong(carpus, leg.knee, a2 + LIFT, k);
    leg.wrist.copy(leg.knee).addScaledVector(dirn, LEG.carpus * k);
    placeAlong(propodus, leg.wrist, a2 + LIFT - KINK, k);
    leg.ankle.copy(leg.wrist).addScaledVector(dirn, LEG.propodus * k);
    pt.subVectors(foot, leg.ankle);
    const a3 = Math.atan2(pt.dot(e2), pt.dot(e1));
    placeAlong(claw, leg.ankle, a3 + HOOK, k);

    // Real joints hinge along the upper edge, so each segment tucks into the one before.
    shift.set(0, 0, 0);
    hingeAtTop(carpus, a1, a2 + LIFT, 0.07 * k);
    hingeAtTop(propodus, a2 + LIFT, a2 + LIFT - KINK, 0.065 * k);
    hingeAtTop(claw, a2 + LIFT - KINK, a3 + HOOK, 0.045 * k);
    // Re-aim the last segment from its shifted base so the tip still meets the sand exactly.
    pt.subVectors(foot, claw.position);
    const reachDown = pt.length();
    placeAlong(claw, ax.copy(claw.position), Math.atan2(pt.dot(e2), pt.dot(e1)) + HOOK, k);
    claw.scale.x = reachDown / (LEG.dactyl * TIP);
  }

  /** Lay the claw segments end to end from the current orientations. */
  setClaw(side, { merus, carpus, hand, open }) {
    const { claw } = this.sides[side];
    const { size } = claw;
    claw.merus.position.copy(SHOULDER);
    claw.merus.quaternion.copy(merus);
    claw.carpus.position.set(CLAW.merus * 0.93 * size, 0, 0).applyQuaternion(merus).add(claw.merus.position);
    claw.carpus.quaternion.copy(carpus);
    claw.hand.position.set(CLAW.carpus * 0.93 * size, 0, 0).applyQuaternion(carpus).add(claw.carpus.position);
    claw.hand.quaternion.copy(hand);
    claw.finger.rotation.z = open - 0.1;
    claw.open = open;
  }

  /** Point between the fingertips, in body space. */
  pinch(side, out = V()) {
    const { claw, sign } = this.sides[side];
    out.set(CLAW.propodus * 0.93, -0.02, 0).multiplyScalar(claw.size).applyQuaternion(claw.hand.quaternion).add(claw.hand.position);
    out.x *= sign;
    return out;
  }

  /** yaw/pitch steer the gaze, fold (0..1) tucks the eyes into their sockets. */
  setEyes(yaw, pitch, fold) {
    this.sides.forEach(({ sign, eyeball }) => {
      const y = yaw * sign;
      dirn.set(lerp(0.34, 0.95, fold) + y * 0.42, lerp(0.74, 0.06, fold) + pitch * 0.4, lerp(0.58, 0.3, fold) + Math.abs(y) * -0.05);
      aim(eyeball.quaternion, dirn, pt.set(0, 0.2, -1));
    });
  }

  /** open (0..1) parts the mouth doors, chew is a signed shuffle. */
  setMouth(open, chew) {
    this.sides.forEach(({ sign, door, guard, palp }) => {
      const slide = chew * sign * 0.012;
      door.position.set(0.058 + open * 0.018, -0.298 + slide, 0.485);
      aim(door.quaternion, dirn.set(open * 0.16 + 0.02, 0.925, 0.36 + open * 0.14), pt.set(-1, 0.1, 0));
      guard.position.set(0.13 + open * 0.008, -0.288 - slide * 0.6, 0.478);
      aim(guard.quaternion, dirn.set(0.02, 0.925, 0.36 + open * 0.05), pt.set(-1, 0.1, 0));
      palp.position.set(0.062 + open * 0.02, -0.095 + slide, 0.573 + open * 0.012);
      palp.rotation.set(open * 0.5 + chew * 0.25, 0, chew * sign * 0.3);
    });
  }

  /** time-driven flicks for the feelers */
  setFeelers(t, alert) {
    this.sides.forEach(({ antenna, antennule }, s) => {
      const p = t * 1.3 + s * 2.1;
      antenna.rotation.set(Math.sin(p) * 0.14 - alert * 0.35, Math.sin(p * 0.77 + 1) * 0.22, 0);
      const flick = Math.max(0, Math.sin(t * 2.3 + s * 1.7)) ** 12;
      antennule.rotation.set(flick * 0.7 * Math.sin(t * 40), Math.sin(p * 0.9) * 0.18, 0);
    });
  }

  homes() { return HIPS.map(h => h.home); }
}
