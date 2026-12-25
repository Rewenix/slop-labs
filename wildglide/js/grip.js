import * as T from '../vendor/three.module.min.js';
import { clawGap } from './wood.js';

const {
  Vector3,
  Quaternion,
  Matrix4,
  MathUtils: { clamp, lerp, smoothstep },
} = T;
const { abs, min, max, hypot, sqrt, sin, PI } = Math;
const V = () => new Vector3();
const axis = new Vector3(0, 1, 0);
const holds = [
  [0, 0],
  [0.032, 0],
  [-0.032, 0],
  [0, -0.035],
  [0, 0.035],
  [0.065, 0],
  [-0.065, 0],
  [0.045, -0.065],
  [-0.045, -0.065],
  [0, -0.089],
  [0.104, 0],
  [-0.104, 0],
  [0.16, 0],
  [-0.16, 0],
  [null, 0],
];

// Surface frames are ordered right, forward, outward. The same handed frame
// is valid above and below a branch, on a trunk or around an inclined limb.
function orient(target, surface, matrix) {
  matrix.makeBasis(surface.right, surface.forward, surface.normal);
  target.setFromRotationMatrix(matrix).normalize();
}

// During a transfer, the shoulders and each wrist change posture at
// different times. Ease between holds instead of snapping at the midpoint.
function branchWeight(g) {
  return g.branchWeight ?? (g.kind === 'branch' ? 1 : 0);
}

function light(material, state, sky) {
  const u = material.uniforms;
  u.skyUp.value.copy(sky);
  if (state.sun) u.sunlight.value.copy(state.sun);
  if (state.sunDirection) u.lightDir.value.copy(state.sunDirection);
  u.exposure.value = state.light;
}

// Small contact shadows follow the barycentric surface samples. The main
// forest shadow map is baked once and cannot resolve a single moving claw.
function contacts(hand) {
  const shape = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(20 * 3), 3).setUsage(T.DynamicDrawUsage);
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const uv = [],
    idx = [];
  for (let i = 0; i < 20; i += 4) {
    for (const [x, y] of corners) uv.push(x, y);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  shape.setAttribute('position', positions);
  shape.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  shape.setIndex(idx);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      varying vec2 offset;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
        offset=uv;
      }`,
    fragmentShader: `
      varying vec2 offset;
      void main(){
        float opacity=max(0.0,1.0-dot(offset,offset));
        gl_FragColor=vec4(.003,.001,.0,.58*opacity*opacity);
      }`,
  });
  const mesh = new T.Mesh(shape, material);
  mesh.name = 'Paw contact';
  mesh.frustumCulled = false;
  hand.add(mesh);
  const p = V();
  function mark(index, surface, inverse, center, radius) {
    const width = index ? 0.024 : 0.081;
    const length = index ? 0.032 : 0.112;
    for (let i = 0; i < 4; i++) {
      const [x, y] = corners[i];
      p.copy(center)
        .addScaledVector(surface.normal, 0.0015)
        .addScaledVector(surface.right, x * min(width, 0.53 * radius))
        .addScaledVector(surface.forward, y * length + (index ? -0.01 : 0.029))
        .applyMatrix4(inverse);
      positions.setXYZ(index * 4 + i, p.x, p.y, p.z);
    }
    positions.needsUpdate = true;
  }
  return { mesh, mark };
}

// Each planted wrist and its four distal phalanges stay fixed in world space.
// Only the elbow and shoulder follow the squirrel while the other paw steps.
function createArm(geometry, fingers, rig, root) {
  const { side, pose, material, uniforms: u } = rig;
  const hand = new T.Mesh(geometry, material);
  hand.name = (side === 1 ? 'Right' : 'Left') + ' bark grip';
  hand.frustumCulled = false;
  root.add(hand);
  const contact = contacts(hand);
  const bones = u.bones.value;
  const base = new Matrix4(),
    inverse = new Matrix4(),
    around = new Matrix4();
  const q = new Quaternion(),
    from = V(),
    to = V(),
    knuckle = V(),
    tip = V(),
    n = V(),
    point = V();
  const elbow = V(),
    shoulder = V(),
    pole = V(),
    arm = V(),
    mid = V(),
    inside = V();
  const upper = new Quaternion(),
    lower = new Quaternion();
  const h = { hand, side, place, follow, a: 0, b: 0 };
  const tips = geometry.userData.clawTips;

  // Pin each claw to the *actual* bark rather than a common tangent plane.
  // Rotate the finger about its knuckle, keeping all phalanx lengths intact.
  // The target has a few millimetres of bite so no tip hovers above a facet.
  function pin(surface, support, palm, reach) {
    let gap = -Infinity;
    contact.mark(0, surface, inverse, surface.point, support.radius);
    for (let i = 0; i < fingers.length; i++) {
      const finger = fingers[i],
        start = 2 + i * 3;
      knuckle.set(finger.x, finger.y, finger.z).applyMatrix4(bones[1]);
      tip.copy(tips[i]).applyMatrix4(bones[start + 2]);
      point.copy(tip).applyMatrix4(hand.matrix).sub(surface.point);
      const narrow = support.kind === 'branch' ? 1 - smoothstep(support.radius, 0.06, 0.15) : 0;
      let across = lerp(
        palm + point.dot(surface.right),
        side * (0.6 + 0.7 * finger.x) * max(0.061, support.radius),
        narrow
      );
      let along = reach + point.dot(surface.forward);
      from.subVectors(tip, knuckle);
      const length = from.length();
      let sample;
      // Refine the probe if the tip crossed a facet or a crease while curling.
      for (let attempt = 0; attempt < 3; attempt++) {
        sample = support.sample(along, across);
        n.copy(sample.normal).transformDirection(inverse);
        point.copy(sample.point).applyMatrix4(inverse).sub(knuckle);
        const depth = clamp(point.dot(n) - 0.17, -length * 0.95, length * 0.95);
        to.copy(from)
          .addScaledVector(n, -from.dot(n))
          .setLength(sqrt(length * length - depth * depth))
          .addScaledVector(n, depth);
        // On a very thin twig, draw all four tips together around the
        // circumference. The span of a flat hand can exceed the diameter.
        if (narrow > 0) {
          point.addScaledVector(n, -0.17);
          point.y = 0;
          point.clampLength(0, length * 0.96);
          point.y = sqrt(length * length - point.lengthSq());
          to.lerp(point, narrow).setLength(length);
        }
        point.copy(knuckle).add(to).applyMatrix4(hand.matrix).sub(sample.point);
        const da = point.dot(sample.forward),
          db = point.dot(sample.right);
        if (da * da + db * db < 0.00012) break;
        along += da;
        across += db;
      }
      q.setFromUnitVectors(from.normalize(), to.normalize());
      around.makeRotationFromQuaternion(q);
      point.copy(knuckle).applyMatrix4(around).negate().add(knuckle);
      around.setPosition(point);
      for (let j = start; j < start + 3; j++) bones[j].premultiply(around);
      tip.applyMatrix4(around).applyMatrix4(hand.matrix);
      gap = max(gap, clawGap(support, tip));
      point.subVectors(tip, sample.point);
      tip.addScaledVector(sample.normal, -point.dot(sample.normal));
      contact.mark(i + 1, sample, inverse, tip, support.radius);
    }
    return gap;
  }

  function place(support, a, b, arc = 0) {
    h.a = a;
    h.b = b;
    // Brace against the woody lip of a cache instead of reaching into the hole.
    // While circling past a lip, test nearby holds for room for all four claws.
    const cache = support.id?.cache;
    if (cache) {
      const dy = support.point.y + a + 0.07 - cache.y;
      const x = cache.x - support.point.x,
        z = cache.z - support.point.z;
      const center = x * support.right.x + z * support.right.z;
      if (abs(dy) < 0.86 && x * support.normal.x + z * support.normal.z > -0.52 && abs(center - b) < 0.89) {
        const rim = 0.54 * sqrt(1 - (dy / 0.86) ** 2);
        b = lerp(
          side * max(side * b, min(0.698, side * center + rim)),
          b,
          smoothstep(abs(center), 0.325, 0.46)
        );
        if (abs(center) > 0.16) {
          let best = Infinity,
            rest = b;
          for (const d of [0, 0.064, -0.064, 0.133, -0.133, 0.212, -0.212, 0.282, -0.282]) {
            const w = b + d * side;
            if (w * side < 0.096 || w * side > 0.736) continue;
            const candidate = support.sample(a, w);
            let error = 0;
            for (const edge of [-0.078, -0.027, 0.023]) {
              const claw = support.sample(a + 0.107, w + edge * side);
              point.subVectors(claw.point, candidate.point);
              error = max(error, abs(point.dot(candidate.normal)));
            }
            if (error < best) {
              rest = w;
              best = error;
            }
            if (best < 0.013) break;
          }
          b = rest;
        }
      }
    }
    // If the desired grip straddles a tight bend, shift the wrist a few
    // centimeters to find a purchase for all four digits.
    let best = Infinity,
      rest = b,
      restA = a;
    for (let i = 0; i < holds.length; i++) {
      const [delta, shift] = holds[i];
      const w = delta === null ? rest : b + side * delta;
      const reach = delta === null ? restA : a + shift;
      if ((delta && w * side < 0.022) || (shift > 0 && reach > support.ahead - 0.135)) continue;
      const surface = support.sample(reach, w);
      const branch = branchWeight(support);
      const scale = lerp(0.041, 0.0395, branch);
      const normal = surface.normal;
      hand.position.copy(surface.point).addScaledVector(normal, scale + arc * 0.075);
      orient(hand.quaternion, surface, base);
      hand.scale.set(side * scale, scale, scale);
      hand.updateMatrix();
      inverse.copy(hand.matrix).invert();
      u.furScale.value = scale;
      // Curl the wrist inward, open on recovery, close before taking weight.
      const fan = lerp(1, smoothstep(support.radius, 0.084, 0.29), branch);
      pose(
        0,
        0,
        0,
        0,
        0,
        lerp(14, 4 + 36 * fan, branch) + arc * 7,
        lerp(3, -3, branch) + arc * 6,
        0,
        0.62 - 0.43 * arc,
        0.32 + 0.53 * fan + 0.3 * arc
      );
      contact.mesh.visible = hand.userData.planted = arc === 0;
      contact.mesh.position.z = 0;
      if (arc) break;
      let gap = pin(surface, support, w, reach);
      if (gap < -0.0008) break;
      // Let the pads compress a little before looking for another foothold.
      // The small contact shadows remain on the stationary bark.
      if (gap < 0.006) {
        const give = gap + 0.0029;
        hand.position.addScaledVector(surface.normal, -give);
        hand.updateMatrix();
        contact.mesh.position.z = give / scale;
        gap = -Infinity;
        for (let j = 0; j < tips.length; j++) {
          point
            .copy(tips[j])
            .applyMatrix4(bones[4 + 3 * j])
            .applyMatrix4(hand.matrix);
          gap = max(gap, clawGap(support, point));
        }
        if (gap < -0.00045) break;
      }
      if (gap < best) {
        best = gap;
        rest = w;
        restA = reach;
      }
    }
  }
  // Map the three bind-pose sections (wrist, elbow, shoulder) to a bent
  // arm in paw space. Transport roll about the whole chain to avoid flips.
  function segment(matrix, rotation, delta, span, offset, origin) {
    const length = delta.length();
    matrix.makeRotationFromQuaternion(rotation);
    const e = matrix.elements;
    e[4] *= length / span;
    e[5] *= length / span;
    e[6] *= length / span;
    e[12] = origin.x + offset * e[4];
    e[13] = origin.y + offset * e[5];
    e[14] = origin.z + offset * e[6];
  }
  function follow(g, camera, chin) {
    const branch = branchWeight(g);
    shoulder
      .copy(g.point)
      .addScaledVector(g.forward, lerp(0.065, -0.082, branch))
      .addScaledVector(g.right, side * lerp(0.166, 0.138, branch))
      .addScaledVector(g.normal, lerp(0.195, 0.106, branch));
    arm.subVectors(hand.position, shoulder);
    const length = arm.length();
    arm.normalize();
    // The elbow bends out to the side and back toward the ribs, away from
    // both the bark and the animal's line of sight.
    pole
      .copy(g.right)
      .multiplyScalar(side)
      .addScaledVector(g.forward, lerp(-0.58, -0.28, branch))
      .addScaledVector(g.normal, lerp(0.38, -0.19, branch));
    pole.addScaledVector(arm, -arm.dot(pole)).normalize();
    const bend = clamp(sqrt(max(0, 0.27 * 0.27 - 0.25 * length * length)), 0.068, 0.196);
    elbow.lerpVectors(shoulder, hand.position, 0.5).addScaledVector(pole, bend);
    inside
      .copy(g.point)
      .addScaledVector(g.forward, lerp(-0.11, -0.21, branch))
      .addScaledVector(g.normal, lerp(0.16, 0.12, branch))
      .addScaledVector(g.right, side * 0.057);
    // Tuck the shoulders below the chin when looking back or down.
    // Keep the wrist on its hold, flaring the elbow for overhead grips
    // and drawing it in for sideways glances so it clears the lens.
    if (camera) {
      const clearance = max(chin.distanceToPoint(shoulder), chin.distanceToPoint(inside)) + 0.084;
      if (clearance > -0.1) {
        const weight = smoothstep(clearance, -0.1, 0.1);
        const facing = mid.setFromMatrixColumn(camera.matrixWorld, 0).dot(g.right);
        arm.copy(hand.position).applyMatrix4(camera.matrixWorldInverse);
        const overhead = smoothstep(arm.y, 0, 0.4);
        const across = 1 - smoothstep(abs(facing), 0.1, 0.58);
        const spread = side * 0.205 * clamp(facing * 1.63, -1, 1);
        const x = clamp(spread * (1 + 0.7 * overhead) + 0.58 * arm.x, -0.34, 0.34);
        mid.set(x, -0.28, -0.145).applyMatrix4(camera.matrixWorld);
        shoulder.lerp(mid, weight);
        mid.set(x * 0.85, -0.37, -0.075).applyMatrix4(camera.matrixWorld);
        inside.lerp(mid, weight);
        mid
          .set(x * 1.31 + spread * 0.45 * overhead, -0.15 - 0.08 * across, -0.245 + 0.1 * across)
          .lerp(arm, 0.44)
          .applyMatrix4(camera.matrixWorld);
        elbow.lerp(mid, weight * 0.85);
      }
    }
    elbow.applyMatrix4(inverse);
    shoulder.applyMatrix4(inverse);
    inside.applyMatrix4(inverse);
    from.copy(elbow).negate();
    to.subVectors(elbow, shoulder);
    mid.subVectors(shoulder, inside);
    lower.setFromUnitVectors(axis, arm.copy(from).normalize());
    upper.setFromUnitVectors(arm, pole.copy(to).normalize()).multiply(lower);
    q.setFromUnitVectors(pole, arm.copy(mid).normalize()).multiply(upper);
    segment(bones[0], lower, from, 6, 0, point.set(0, 0, 0));
    segment(u.upperArm.value, upper, to, 7, 6, elbow);
    segment(u.shoulder.value, q, mid, 7, 13, shoulder);
  }
  return h;
}

// A trunk and a narrow limb need different grip widths during a transfer.
function reachAhead(g) {
  // Leave room for the longest claw before the cut end of a branch.
  return lerp(0.407, min(0.433, (g.ahead ?? Infinity) - 0.145 - 0.037), branchWeight(g));
}

function gripWidth(g) {
  return lerp(clamp(g.radius * 0.54, 0.135, 0.383), clamp(g.radius * 0.51, 0.063, 0.193), branchWeight(g));
}

export function createGrip(geometry, fingers, makeRig) {
  const root = new T.Group();
  root.name = 'Climbing squirrel';
  root.visible = false;
  const chin = new T.Plane();
  const arms = [-1, 1].map((side) => createArm(geometry, fingers, makeRig(side), root));
  const sky = V(),
    previous = V(),
    delta = V(),
    lastForward = V(),
    lastNormal = V();
  let active = null,
    kind = null,
    swinging = null,
    phase = 0,
    duration = 0,
    next = 1;
  let speedA = 0,
    speedB = 0,
    lastRadius = 0,
    startA = 0,
    startB = 0;
  function update(s, g, offering, restart) {
    root.visible = !!g;
    if (!g) {
      active = null;
      swinging = null;
      return;
    }
    const dt = max(0, s.dt);
    delta.subVectors(g.point, previous);
    const reset =
      g.transfer ||
      restart ||
      active !== g.id ||
      kind !== g.kind ||
      delta.lengthSq() > 0.81 ||
      g.forward.dot(lastForward) < 0 ||
      g.normal.dot(lastNormal) < 0.55 ||
      abs(g.radius - lastRadius) > 0.1;
    if (reset) {
      active = g.id;
      kind = g.kind;
      swinging = null;
      next = 1;
      speedA = speedB = 0;
      for (const h of arms) {
        const hold = g.hand?.(h.side) || g;
        h.place(hold, reachAhead(hold) + h.side * 0.037, gripWidth(hold) * h.side, g.lift?.(h.side));
      }
    } else {
      const limit = (g.ahead ?? Infinity) - 0.145;
      const a = reachAhead(g),
        b = gripWidth(g);
      // Only progression on the surface drives the step. Camera turns, roll,
      // bob and free look cannot tug a planted hand loose.
      const da = delta.dot(g.forward),
        db = delta.dot(g.right);
      const moving = hypot(da, db) > 1e-5;
      const k = 1 - Math.exp(-dt * 29);
      speedA = lerp(speedA, dt ? da / dt : 0, k);
      speedB = lerp(speedB, dt ? db / dt : 0, k);
      const speed = max(hypot(speedA, speedB), dt ? hypot(da, db) / dt : 0);
      for (const h of arms) {
        h.a -= da;
        h.b -= db;
      }
      if (!swinging && !offering) {
        // Predict which planted arm will be most stretched. Priority
        // alternates on a steady run but adapts if the player reverses.
        const stepTime = clamp(min(0.345 / max(speed, 1), (b * 0.75) / max(abs(speedB), 0.01)), 0.051, 0.159);
        let urgent = 1;
        const fore = clamp(speed * 0.033, 0.095, 0.212);
        const lateral = clamp(g.radius * 0.33, 0.046, 0.115);
        for (const h of arms) {
          const forearm = (h.a - a - (moving ? speedA * stepTime * 0.34 : 0)) / fore;
          const across = (h.b - b * h.side - (moving ? speedB * stepTime * 0.34 : 0)) / lateral;
          const need = hypot(forearm, across) + (moving && h.side === next ? 0.34 : 0);
          if (need > urgent) {
            swinging = h;
            urgent = need;
          }
        }
        if (swinging) {
          next = -swinging.side;
          phase = 0;
          startA = swinging.a + da;
          startB = swinging.b + db;
          const other = arms[swinging.side > 0 ? 0 : 1];
          const spare = (other.a - a) * Math.sign(speedA) + 0.23;
          duration = min(stepTime, max(dt * 1.35, spare / max(0.01, speed) + dt));
        }
      }
      if (swinging) {
        phase = min(1, phase + dt / duration);
        if (offering) phase = 1;
        const h = swinging;
        const lead = moving ? clamp(speedA * (0.5 * duration + 0.01), -0.213, 0.226) : 0;
        const across = moving ? clamp(speedB * duration * 0.58, -b * 0.46, b * 0.46) : 0;
        const lift = phase < 1 ? sin(PI * phase) ** 2 * (s.reducedMotion ? 0.4 : 1) : 0;
        const weight = smoothstep(phase, 0, 1);
        h.place(
          g,
          min(limit, lerp(startA, a + lead, weight)),
          lerp(startB, b * h.side + across, weight),
          lift
        );
        if (phase === 1) swinging = null;
      }
    }
    previous.copy(g.point);
    lastForward.copy(g.forward);
    lastNormal.copy(g.normal);
    lastRadius = g.radius;
    sky.set(0, 1, 0);
    if (s.camera) {
      sky.transformDirection(s.camera.matrixWorldInverse);
      // Reconstruct the lower edge of the view in world space. This
      // follows the actual FOV and roll including on inverted branches.
      const m = s.camera.projectionMatrix.elements;
      const n = chin.normal.set(0, m[5], m[9] - 1).transformDirection(s.camera.matrixWorld);
      chin.constant = -n.dot(s.camera.position);
    }
    for (const h of arms) {
      h.hand.visible = !(offering && h.side > 0);
      h.follow(g, s.camera, chin);
      light(h.hand.material, s, sky);
    }
  }
  function dispose() {
    root.removeFromParent();
    root.traverse((mesh) => {
      if (!mesh.isMesh) return;
      if (mesh.geometry !== geometry) mesh.geometry.dispose();
      mesh.material.dispose();
    });
    root.clear();
  }
  return { root, update, dispose };
}
