import * as T from '../vendor/three.module.min.js';
import { armContact, clawGap, palmContact, pawHold } from './wood.js';

const {
  Vector3,
  Quaternion,
  Matrix4,
  MathUtils: { clamp, lerp, smoothstep },
} = T;
const { abs, min, max, hypot, sqrt, sin, cos, PI } = Math;
const V = () => new Vector3();
const axis = new Vector3(0, 1, 0);
const arcProbes = [0.5, 0.3, 0.7, 0.1, 0.9, 0.4, 0.6, 0.2, 0.8];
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
    outward = V(),
    shoulder = V(),
    pole = V(),
    arm = V(),
    mid = V(),
    inside = V();
  const upper = new Quaternion(),
    lower = new Quaternion();
  const forearm = { palm: V(), elbow: V(), visible: true };
  const h = { hand, side, place, release, fly, follow, forearm, a: 0, b: 0 };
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

  function curl(branch, fan, arc) {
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
  }
  function place(support, a, b, wood) {
    h.crossing = h.landing = null;
    h.origin = support.id;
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
    if (wood && support.id) {
      const alternate = pawHold(wood, support, side, a, b);
      if (alternate) ({ support, a, b } = alternate);
    }
    h.support = support.id;
    h.tree = support.kind === 'branch' ? support.id?.tree : support.id;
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
      outward.copy(normal);
      hand.position.copy(surface.point).addScaledVector(normal, scale);
      if (wood && i && delta !== null && palmContact(wood, h.tree, support, side, hand.position, surface))
        continue;
      orient(hand.quaternion, surface, base);
      hand.scale.set(side * scale, scale, scale);
      hand.updateMatrix();
      inverse.copy(hand.matrix).invert();
      u.furScale.value = scale;
      // Curl the wrist inward, open on recovery, close before taking weight.
      h.branch = branch;
      h.fan = lerp(1, smoothstep(support.radius, 0.084, 0.29), branch);
      curl(branch, h.fan, 0);
      contact.mesh.visible = hand.userData.planted = true;
      contact.mesh.position.z = 0;
      let gap = pin(surface, support, w, reach);
      if (gap < -0.0008 && (gap >= -0.009 || gap === -1)) break;
      // Let the pads compress a little before looking for another foothold.
      // The small contact shadows remain on the stationary bark.
      if (gap < 0.006) {
        // A tight bend can lift the bark under all four tips. In that case
        // raise the whole pad, leaving just the tips embedded in the wood.
        const give = max(-0.031, gap + 0.0029);
        hand.position.addScaledVector(surface.normal, -give);
        hand.updateMatrix();
        inverse.copy(hand.matrix).invert();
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
  // Select both endpoints before release. During a step the hand has one
  // destination, even if a different side of the fork becomes closer.
  const start = V(),
    end = V(),
    via = V(),
    previousWrist = V(),
    initial = new Quaternion(),
    final = new Quaternion();
  const pinned = bones.map(() => new Matrix4());
  function release(support, a, b, wood) {
    start.copy(hand.position);
    previousWrist.copy(start);
    initial.copy(hand.quaternion);
    const landing = { source: h.support, branch: h.branch, fan: h.fan, scale: hand.scale.y };
    place(support, a, b, wood);
    // Keep the solved fingers and their contact marks for touchdown.
    // The shoulder and elbow continue to move independently.
    for (let i = 1; i < bones.length; i++) pinned[i].copy(bones[i]);
    h.landing = landing;
    end.copy(hand.position);
    final.copy(hand.quaternion);
    landing.target = h.support;
    via.set(0, 0, 0);
    const length = arm.subVectors(end, start).length();
    if (wood && length > 0.2) {
      const hit = wood.contact(start, {
        axis: arm.normalize(),
        low: length * 0.16,
        high: length * 0.84,
        radius: 0.086,
      });
      if (hit && hit.gap < -0.054) {
        const chord = to.copy(arm);
        via
          .set(hit.nx, hit.ny, hit.nz)
          .projectOnPlane(chord)
          .setLength(0.034 - hit.gap);
        // A tight fork may put several limbs in the path. Bend the entire
        // arc around them before leaving the bark, so the wrist cannot flip
        // to the opposite face of a branch midway through the stride.
        for (let pass = 0; pass < 2; pass++) {
          let adjusted = false;
          for (const t of arcProbes) {
            const w = 4 * t * (1 - t);
            q.slerpQuaternions(initial, final, t);
            n.set(0, 0, 1).applyQuaternion(q);
            arm.set(0, 1, 0).applyQuaternion(q);
            point
              .lerpVectors(start, end, t)
              .addScaledVector(n, 0.06 * w)
              .addScaledVector(via, w);
            const block = wood.contact(point, { axis: arm, low: 0, high: 0.13, radius: 0.085 });
            if (!block || block.gap >= -0.015) continue;
            mid.set(block.nx, block.ny, block.nz).projectOnPlane(chord).normalize();
            via.addScaledVector(mid, (0.012 - block.gap) / w).clampLength(0, 0.72);
            adjusted = true;
          }
          if (!adjusted) break;
        }
      }
    }
    return length + via.length();
  }
  function fly(t, arc, wood, eye) {
    const { landing } = h;
    hand.quaternion.slerpQuaternions(initial, final, t);
    outward.set(0, 0, 1).applyQuaternion(hand.quaternion);
    hand.position
      .lerpVectors(start, end, t)
      .addScaledVector(outward, arc * 0.075)
      .addScaledVector(via, 4 * t * (1 - t));
    h.support = t < 0.5 ? landing.source : landing.target;
    if (wood && t < 1) {
      const turn = -side * lerp(0.19, 0.6 * h.fan, h.branch);
      arm.set(sin(turn), cos(turn), 0).applyQuaternion(hand.quaternion);
      // On an inverted transfer the head can cross the wrist's path.
      // Keep the free paw outside the face without following gaze.
      if (eye) {
        mid.subVectors(hand.position, eye);
        mid.addScaledVector(arm, clamp(-mid.dot(arm), 0, 0.13));
        const distance = mid.length();
        if (distance < 0.18)
          hand.position.addScaledVector(mid.normalize(), (0.18 - distance) * min(1, arc * 2));
      }
      // On a slow frame the chord between two samples of a curved
      // reach can cut across a third limb. Steer around its near edge
      // before fitting the palm, keeping both planned holds fixed.
      const step = mid.subVectors(hand.position, previousWrist).length();
      if (step > 0.16) {
        const hit = wood.contact(previousWrist, {
          axis: mid.normalize(),
          low: 0.18 * step,
          high: 0.88 * step,
          radius: 0.039,
          ignore: landing.source,
          exclude: landing.target,
        });
        if (hit) {
          const slide = min(0.16, ((0.004 - hit.gap) * step) / hit.height);
          hand.position.addScaledVector(mid.set(hit.nx, hit.ny, hit.nz), slide);
        }
      }
      for (let i = 0; i < 6; i++) {
        const hit = armContact(wood, h.tree, null, hand.position, arm, 0.13, 0.084);
        if (!hit) break;
        const into = (hit.limb || hit.tree) === h.support;
        const give = into ? (0.048 + 0.04 * (hit.r || 1)) * max(0, 1 - arc * 2.4) : 0;
        const push = 0.002 - hit.gap - give;
        if (push <= 0) break;
        hand.position.x += hit.nx * push;
        hand.position.y += hit.ny * push;
        hand.position.z += hit.nz * push;
      }
      previousWrist.copy(hand.position);
    }
    const scale = lerp(landing.scale, u.furScale.value, t);
    hand.scale.set(side * scale, scale, scale);
    hand.updateMatrix();
    inverse.copy(hand.matrix).invert();
    contact.mesh.visible = hand.userData.planted = t === 1;
    if (t < 1) curl(lerp(landing.branch, h.branch, t), lerp(landing.fan, h.fan, t), arc);
    else {
      for (let i = 1; i < bones.length; i++) bones[i].copy(pinned[i]);
      h.landing = h.crossing = null;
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
  // Pivot the free end of an arm segment outside the head. Moving just
  // the end points clear would still leave the forearm across the eye.
  function clearHead(camera, fixed, free, radius) {
    to.subVectors(free, fixed);
    from.subVectors(fixed, camera.position);
    const t = clamp(-to.dot(from) / max(0.0001, to.lengthSq()), 0, 1);
    const gap = from.addScaledVector(to, t).length();
    if (gap >= radius || t < 0.05) return false;
    free.addScaledVector(from.normalize(), min(0.19, (radius - gap) / max(0.15, t)));
    return true;
  }
  function follow(g, camera, chin, wood) {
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
        // As a planted paw passes above the top of the view, let the
        // shoulder rise behind the head. Sweep the elbow outwards first
        // so the upper arm doesn't pass between the eye and the chest.
        const top = camera.projectionMatrix.elements[5] * arm.y + arm.z;
        const back = mid.setFromMatrixColumn(camera.matrixWorld, 2).dot(g.forward);
        const depth = (1 - branch) * smoothstep(back, 0.2, 0.6);
        const up =
          (1 - smoothstep(branch, 0.2, 0.6)) * smoothstep(top, 0.015, 0.31) * smoothstep(back, 0.45, 0.82);
        const arc = sqrt(4 * up * (1 - up));
        // As the gaze passes a planted paw on a bough, carry the elbow
        // across the view with the wrist instead of leaving it in front
        // of the eye at a sharp angle.
        const crossing = branch * smoothstep(-arm.x * side, 0.01, 0.3) * smoothstep(facing, -0.3, 0.32);
        const tucked = lerp(spread * (1 + 0.7 * overhead) + 0.58 * arm.x, 0.18 * arm.x, crossing);
        const x = lerp(clamp(tucked, -0.34, 0.34), side * 0.465, arc);
        mid
          .set(x, -0.28 - 0.1 * depth, lerp(-0.145 - 0.135 * depth, 0.23, up))
          .applyMatrix4(camera.matrixWorld);
        shoulder.lerp(mid, weight);
        mid.set(x * 0.85, -0.37, -0.075).applyMatrix4(camera.matrixWorld);
        inside.lerp(mid, weight);
        mid
          .set(x * 1.31 + spread * 0.45 * overhead, -0.15 - 0.08 * across, -0.245 + 0.1 * across)
          .lerp(arm, 0.44);
        mid.x = lerp(mid.x, x, arc);
        mid.y = lerp(mid.y, 0.19, up) + 0.25 * arc - 0.116 * crossing;
        mid.z = lerp(mid.z - 0.1 * depth, 0.255, up);
        mid.applyMatrix4(camera.matrixWorld);
        elbow.lerp(mid, weight * 0.85);
      }
    }
    if (wood) {
      // Pivot the forearm about the fixed wrist. In a narrow fork, fold
      // the elbow closer if the first corrections leave it wedged.
      for (let i = 0; i < 10; i++) {
        if (i === 4) elbow.lerp(hand.position, 0.35);
        // Two converging boughs can push the elbow back and forth.
        // Shorten the lever again to tuck it into the open space by
        // the wrist before making the last clearance corrections.
        if (i === 7) elbow.lerp(hand.position, 0.55);
        if (camera) clearHead(camera, hand.position, elbow, 0.18);
        arm.subVectors(elbow, hand.position);
        const clearance = 0.058 - arm.dot(outward);
        if (clearance > 0) {
          elbow.addScaledVector(outward, clearance);
          arm.subVectors(elbow, hand.position);
        }
        const length = arm.length();
        const hit =
          armContact(wood, h.tree, h.support, hand.position, arm.normalize(), length, 0.058) ||
          (i < 6 &&
            wood.contact(hand.position, { axis: arm, low: length * 0.5, high: length, radius: 0.054 }));
        if (!hit) break;
        const k = min(0.27, ((0.004 - hit.gap) * length) / max(0.042, hit.height));
        elbow.x += hit.nx * k;
        elbow.y += hit.ny * k;
        elbow.z += hit.nz * k;
      }
      // When backing past an overhang the hand may still be planted
      // above it. Draw the upper arm around the lip as the head passes.
      if (camera)
        for (let i = 0; i < 7; i++) {
          arm.subVectors(shoulder, elbow);
          const length = arm.length();
          const hit = wood.contact(elbow, { axis: arm.normalize(), low: 0, high: length, radius: 0.054 });
          if (hit) {
            const lift = min(0.24, ((0.006 - hit.gap) * length) / max(0.04, hit.height));
            pole.setFromMatrixColumn(camera.matrixWorld, 2);
            mid.set(hit.nx, hit.ny, hit.nz);
            if (mid.dot(pole) > -0.15) mid.lerp(pole, 0.4).normalize();
            shoulder.addScaledVector(mid, lift);
          }
          if (!clearHead(camera, elbow, shoulder, 0.191) && !hit) break;
          shoulder.addScaledVector(chin.normal, -max(0, chin.distanceToPoint(shoulder) + 0.084));
          // Stop at the first point safely under the chin. This keeps
          // the hidden end of a reaching arm close to the chest.
          const depth = chin.distanceToPoint(elbow);
          const edge = depth - chin.distanceToPoint(shoulder);
          if (edge > 0 && length > 0.42)
            shoulder.lerp(elbow, clamp(1 - max(0.42 / length, (depth + 0.085) / edge), 0, 1));
        }
    }
    // Let nearby soft shoots bend against the posed forearm in world space.
    forearm.elbow.copy(elbow);
    forearm.palm.set(0, 1.3, 0).applyMatrix4(bones[1]).applyMatrix4(hand.matrix);
    forearm.visible = hand.visible;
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
  root.userData.forearms = arms.map((h) => h.forearm);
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
    lastRadius = 0;
  function update(s, g, offering, restart) {
    root.visible = !!g;
    if (!g) {
      for (const h of arms) {
        h.origin = h.support = h.tree = h.crossing = h.landing = null;
        h.forearm.visible = false;
      }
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
        if (hold.from) {
          if (h.crossing !== g.id) {
            if (h.origin !== hold.from.id || !h.hand.userData.planted)
              h.place(
                hold.from,
                reachAhead(hold.from) + h.side * 0.037,
                gripWidth(hold.from) * h.side,
                s.wood
              );
            h.release(hold.to, reachAhead(hold.to) + h.side * 0.037, gripWidth(hold.to) * h.side, s.wood);
            h.crossing = g.id;
          }
          h.fly(hold.progress, g.lift(h.side), s.wood, s.camera?.position);
        } else if (g.transfer && h.crossing === g.id) h.fly(1, 0, s.wood);
        else if (!g.transfer || h.origin !== hold.id || !h.hand.userData.planted)
          h.place(hold, reachAhead(hold) + h.side * 0.037, gripWidth(hold) * h.side, s.wood);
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
          const other = arms[swinging.side > 0 ? 0 : 1];
          const spare = (other.a - a) * Math.sign(speedA) + 0.23;
          duration = max(0.058, min(stepTime, spare / max(0.01, speed) + dt));
          const lead = moving ? clamp(speedA * (1.5 * duration - dt + 0.01), -0.37, 0.4) : 0;
          const across = moving ? clamp(speedB * (1.58 * duration - dt), -b, b) : 0;
          const length = swinging.release(g, min(limit, a + lead), b * swinging.side + across, s.wood);
          // Give a longer reach around a fork time to follow its full arc.
          duration = max(duration, min(0.116, length / 17));
        }
      }
      if (swinging) {
        phase = min(1, phase + dt / duration);
        if (offering) phase = 1;
        const h = swinging;
        const lift = phase < 1 ? sin(PI * phase) ** 2 * (s.reducedMotion ? 0.4 : 1) : 0;
        const weight = smoothstep(phase, 0, 1);
        h.fly(weight, lift, s.wood, s.camera?.position);
        if (weight === 1) swinging = null;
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
      h.follow(g, s.camera, chin, s.wood);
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
  return {
    root,
    update,
    dispose,
    get stride() {
      return swinging && { side: swinging.side, phase, duration, speedA, speedB };
    },
  };
}
