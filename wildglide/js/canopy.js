import * as T from '../vendor/three.module.min.js';
import { Batch, V, card, rgb, tube } from './mesh.js';
import { random } from './math.js';
import { Brush, moveShoot } from './brush.js';

// Each nearby shoot uses the same spine as its distant, textured silhouette.
// The individual blades have independent tilt, curl, color and wind weights.
function makeShoot(kind, low) {
  const rng = random(kind * 47 + 621);
  const pine = kind === 2;
  const blades = new Batch(),
    wood = new Batch();
  const count = low ? 7 : 10;
  const spine = (t) => V(0.037 * Math.sin(t * 7), Math.sin(t * 3.1) * 0.067, t);
  // Give each fork a real knot on the stem. Both sides of the joint use
  // that same point when applying wind, bend and local leaf displacement.
  const knots = [],
    roots = [],
    ends = [];
  function stem(points, sides) {
    tube(wood, points, sides, { cap: false });
    for (const p of points) for (let j = 0; j <= sides; j++) knots.push(p.x, p.y, p.z);
  }
  const levels = Array.from({ length: count }, (_, i) => 0.14 + (0.74 * i) / count);
  stem(
    [0, ...levels, 0.98].map((t) => ({ ...spine(t), r: 0.0059 * (1 - t) + 0.001 })),
    low ? 3 : 4
  );
  for (let i = 0; i < count; i++) {
    const t = levels[i];
    const side = i % 2 ? 1 : -1;
    const from = spine(t);
    const dx = (0.15 + 0.22 * Math.sin(t * Math.PI)) * rng.r(0.68, 1.14) * side;
    const tip = from.clone().add(V(dx, rng.r(-0.115, 0.11), 0.167));
    const num = pine ? 3 : low ? 4 : 6;
    const segments = low && Math.abs(dx) < 0.3 ? 1 : 2;
    const nodes = Array.from({ length: segments + 1 }, (_, j) => ({
      ...from.clone().lerp(tip, j / segments),
      r: 0.0034 - (0.0022 * j) / segments,
    }));
    stem(nodes, 3);
    for (let k = 0; k < num; k++) {
      const progress = 0.2 + (0.8 * k) / (num - 1);
      const start = from.clone().lerp(tip, progress);
      const angle = Math.atan2(dx, 0.167) + (k === num - 1 ? 0 : k % 2 === 0 ? 1 : -1) * rng.r(0.49, 1.51);
      const length = pine ? rng.r(0.16, 0.27) : rng.r(0.078, 0.149);
      const end = start
        .clone()
        .add(V(Math.sin(angle) * length, rng.r(-0.068, 0.064), Math.cos(angle) * length));
      const across = V(Math.cos(angle), rng.r(-0.78, 0.78), -Math.sin(angle)).multiplyScalar(
        length * rng.r(0.32, 0.54)
      );
      const normal = new T.Vector3().crossVectors(end.clone().sub(start), across).normalize();
      const tile = pine ? 10 : kind === 3 ? 8 : rng.pick(kind === 0 ? [9, 7, 9, 11] : [7, 11]);
      const tone = rng.r(0.64, 1.38) * (0.84 + 0.32 * t);
      const first = blades.weight.length;
      card(
        blades,
        start,
        end,
        across,
        tile,
        4,
        3,
        rgb(tone * 0.57),
        rgb(tone * 1.17),
        0.25 + 0.21 * t,
        normal,
        rng() > 0.5,
        low ? 0 : rng.r(0.007, 0.032)
      );
      // Interpolate between bent knots, not through an imaginary curve
      // between them. The leaf base stays on the rendered twig itself.
      const step = progress * segments;
      const slot = Math.min(segments - 1, Math.floor(step));
      const a = nodes[slot],
        b = nodes[slot + 1];
      for (let j = first; j < blades.weight.length; j++) {
        roots.push(a.x, a.y, a.z);
        ends.push(b.x, b.y, b.z, step - slot);
      }
    }
  }
  const leaves = blades.geometry(),
    stems = wood.geometry();
  leaves.setAttribute('knot', new T.Float32BufferAttribute(roots, 3));
  leaves.setAttribute('petiole', new T.Float32BufferAttribute(ends, 4));
  stems.setAttribute('knot', new T.Float32BufferAttribute(knots, 3));
  return { leaves, stems };
}

export function detailedCanopy(scene, clusters, mats, low) {
  const capacity = low ? 69 : 159;
  const color = new T.Color(),
    matrix = new T.Matrix4(),
    axis = V(),
    up = V();
  const brush = mats.brush || new Brush();
  const groups = [];
  for (let kind = 0; kind < 4; kind++) {
    const geo = makeShoot(kind, low);
    const curve = new T.InstancedBufferAttribute(new Float32Array(3 * capacity), 3);
    curve.setUsage(T.DynamicDrawUsage);
    geo.leaves.setAttribute('curve', curve);
    geo.stems.setAttribute('curve', curve);
    const blades = new T.InstancedMesh(geo.leaves, mats.details, capacity);
    const twigs = new T.InstancedMesh(geo.stems, mats.twigs, capacity);
    blades.instanceMatrix.setUsage(T.DynamicDrawUsage);
    blades.setColorAt(0, color);
    blades.instanceColor.setUsage(T.DynamicDrawUsage);
    blades.renderOrder = 2;
    twigs.instanceMatrix = blades.instanceMatrix;
    twigs.name = 'Near twigs';
    blades.name = 'Near leaves';
    blades.frustumCulled = twigs.frustumCulled = false;
    blades.count = twigs.count = 0;
    scene.add(blades, twigs);
    groups.push({ blades, twigs, curve, candidates: [] });
  }
  const last = V(200, 0, 0),
    mid = V();
  const nearby = [];
  function collect(p) {
    last.copy(p);
    nearby.length = 0;
    for (const g of groups) g.candidates.length = 0;
    for (const { tree, sources, sprays } of clusters) {
      if ((p.x - tree.x) ** 2 + (p.z - tree.z) ** 2 > 21 ** 2) continue;
      const group = groups[tree.kind];
      for (const shoot of sprays) {
        if (shoot.bend || p.distanceToSquared(shoot.from) < 5 ** 2) nearby.push(shoot);
      }
      for (const q of sources) {
        const d = mid.copy(q.tip).lerp(q.from, 0.5).distanceToSquared(p);
        if (d > 8.3 ** 2) continue;
        // Rank by the part we can touch. The middle of a long shoot can
        // still be several metres away as its tip brushes the player.
        axis.subVectors(q.tip, q.from);
        const t = up.subVectors(p, q.from).dot(axis) / axis.lengthSq();
        mid.copy(q.from).addScaledVector(axis, Math.min(1, Math.max(0, t)));
        q.d = 0.88 * mid.distanceToSquared(p) + 0.12 * d;
        group.candidates.push(q);
      }
    }
    for (const { blades, twigs, candidates } of groups) {
      if (candidates.length > capacity) candidates.sort((a, b) => a.d - b.d);
      const count = Math.min(capacity, candidates.length);
      blades.count = twigs.count = count;
      blades.visible = twigs.visible = count > 0;
    }
  }
  return (p, dt = 1 / 60, player) => {
    brush.update(p, dt, player);
    const rescan = last.distanceToSquared(p) >= 0.12;
    if (rescan) collect(p);
    for (const shoot of nearby) moveShoot(shoot, brush);
    for (const { blades, curve, candidates } of groups) {
      let dirty = false;
      for (let i = 0; i < blades.count; i++) {
        const q = candidates[i];
        const moving = q.bend;
        const bend = brush.bend(q);
        if (!rescan && !moving && !bend) continue;
        const { from, tip, width, hue } = q;
        axis.subVectors(tip, from);
        up.crossVectors(axis, width).normalize().multiplyScalar(axis.length());
        mid.copy(width).multiplyScalar(2);
        if (bend) {
          mid.applyQuaternion(bend.turn);
          up.applyQuaternion(bend.turn);
          axis.applyQuaternion(bend.turn);
          curve.setXYZ(i, bend.curve.x, bend.curve.y, bend.curve.z);
        } else curve.setXYZ(i, 0, 0, 0);
        // Limb knots are ordinary coordinate records. The one-argument
        // Matrix4 overload accepts only an actual THREE.Vector3.
        matrix.makeBasis(mid, up, axis).setPosition(from.x, from.y, from.z);
        blades.setMatrixAt(i, matrix);
        if (rescan) blades.setColorAt(i, color.fromArray(hue));
        dirty = true;
      }
      if (rescan) blades.instanceColor.needsUpdate = true;
      if (dirty) curve.needsUpdate = blades.instanceMatrix.needsUpdate = true;
    }
    return brush;
  };
}
