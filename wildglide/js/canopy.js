import * as T from '../vendor/three.module.min.js';
import { Batch, V, card, rgb, tube } from './mesh.js';
import { random } from './math.js';
import { Brush, moveShoot } from './brush.js';

// Dimensions in shoot-local coordinates, also used by the offline atlas
// generator. The wider pine needles need more room either side of the stem.
export const shootProjection = {
  height: 1.22,
  width: (kind) => (kind === 2 ? 1.6 : 1.24),
  spread: (low) => (low ? 1.37 : 1.12),
};

// Each nearby shoot is also the source of its distant silhouette.
// Blades have independent tilt, curl, color and wind weights.
export function makeShoot(kind, low) {
  const rng = random(kind * 47 + 621);
  const pine = kind === 2;
  const blades = new Batch(),
    wood = new Batch(),
    lines = new Batch();
  const count = low ? 7 : 10;
  const spine = (t) => V(0.037 * Math.sin(t * 7), Math.sin(t * 3.1) * 0.067, t);
  // Give each fork a real knot on the stem. Both sides of the joint use
  // that same point when applying wind, bend and local leaf displacement.
  const knots = [],
    roots = [],
    ends = [],
    curls = [],
    flat = [];
  function stem(points, sides) {
    tube(wood, points, sides, { cap: false });
    for (const p of points) for (let j = 0; j <= sides; j++) knots.push(p.x, p.y, p.z);
    // At range a twig is narrower than a pixel. A tapered strip between
    // the same knots keeps the leaves connected to the rest of the tree.
    for (const [i, p] of points.entries()) {
      const tangent = V()
        .subVectors(points[Math.min(i + 1, points.length - 1)], points[Math.max(0, i - 1)])
        .normalize();
      const v = lines.vertex(p, tangent, 0, 0, rgb(1), -p.r);
      lines.vertex(p, tangent, 1, 1, rgb(1), p.r);
      if (i) lines.quad(v - 2, v - 1, v + 1, v);
    }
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
      const flip = rng() > 0.5;
      const curl = low ? 0 : rng.r(0.007, 0.032);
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
        flip,
        curl
      );
      if (!low) {
        // Straighten the fold before removing the two middle vertices.
        // Interpolate their wind and tint just like the UVs.
        curls.push(0, 0, curl, curl, 0, 0);
        for (let j = first + 2; j <= first + 3; j++) {
          blades.weight[j] = blades.weight[first + 4] * 0.5;
          blades.col.fill(tone * 0.87, j * 3, j * 3 + 3);
        }
        flat.push(first, first + 1, first + 4, first + 1, first + 5, first + 4);
      }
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
  const outer = new T.BufferGeometry();
  for (const [key, attr] of Object.entries(leaves.attributes)) outer.setAttribute(key, attr);
  outer.setIndex(low ? leaves.index : flat);
  if (!low) leaves.setAttribute('curl', new T.Float32BufferAttribute(curls, 1));
  return { leaves, stems, outer, lines: lines.geometry() };
}

// The first pair sets the distance at which leaves reach their full
// projected size and the end of the fade. The second pair controls when
// round stems and curled blades give way to the simpler geometry.
export function canopyRanges(low) {
  return low ? new T.Vector4(11, 19, 5, 8.5) : new T.Vector4(15, 25, 6.5, 11);
}

function upload(attribute, count) {
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}

function leafBatch(scene, geometry, material, capacity, name) {
  const mesh = new T.InstancedMesh(geometry, material, Math.max(1, capacity));
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.setColorAt(0, new T.Color());
  mesh.instanceColor.setUsage(T.DynamicDrawUsage);
  mesh.renderOrder = 2;
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  return { mesh, visible: [], drawn: [], stems: [] };
}

const axis = V(),
  across = V(),
  up = V(),
  matrix = new T.Matrix4(),
  color = new T.Color();
function pose({ from, tip, width, bend }) {
  axis.subVectors(tip, from);
  up.crossVectors(axis, width).normalize().multiplyScalar(axis.length());
  across.copy(width).multiplyScalar(2);
  if (bend) {
    across.applyQuaternion(bend.turn);
    up.applyQuaternion(bend.turn);
    axis.applyQuaternion(bend.turn);
  }
  // The world also stores limb knots as plain coordinates.
  return matrix.makeBasis(across, up, axis).setPosition(from.x, from.y, from.z);
}

function addStems(scene, batch, geometry, material, name) {
  const mesh = new T.InstancedMesh(geometry, material, 0);
  mesh.instanceMatrix = batch.mesh.instanceMatrix;
  mesh.name = name;
  mesh.frustumCulled = false;
  scene.add(mesh);
  batch.stems.push(mesh);
}

function drawBatch({ mesh, visible, drawn, stems }) {
  const count = visible.length;
  mesh.count = count;
  mesh.visible = count > 0;
  const curve = mesh.geometry.attributes.curve;
  for (const stem of stems) {
    stem.count = count;
    stem.visible = mesh.visible;
  }
  let dirty = false;
  for (let i = 0; i < count; i++) {
    const q = visible[i];
    if (drawn[i] === q && !q.bend) continue;
    const c = q.bend?.curve;
    if (curve) curve.setXYZ(i, c?.x ?? 0, c?.y ?? 0, c?.z ?? 0);
    mesh.setMatrixAt(i, pose(q));
    mesh.setColorAt(i, color.fromArray(q.hue));
    // Always write the rest pose once after a spring settles.
    drawn[i] = q.bend ? null : q;
    dirty = true;
  }
  drawn.length = count;
  if (dirty) {
    if (curve) upload(curve, count);
    upload(mesh.instanceMatrix, count);
    upload(mesh.instanceColor, count);
  }
}

// The atlas, detailed instances and CPU culling all use this same shoot
// center. Long shoots keep their detail farther out than short ones.
function prepare(clusters, atlas) {
  const sizes = [0, 0, 0, 0];
  const info = atlas && new T.BufferAttribute(new Float32Array(atlas.attributes.position.count * 4), 4);
  for (const cluster of clusters) {
    const { tree, sources } = cluster;
    sizes[tree.kind] += sources.length;
    cluster.reach = 0;
    for (const q of sources) {
      const center = V().copy(q.tip).lerp(q.from, 0.5);
      const length = q.tip.distanceTo(q.from);
      // Long sprays of pine needles extend well past the last knot.
      // Include the full wind excursion at either edge of the frustum.
      q.sphere = new T.Sphere(center, (tree.kind === 2 ? 1.06 : 0.86) * length + 0.2);
      q.offset = 0.5 * length - 1.5;
      const reach = Math.hypot(center.x - tree.x, center.z - tree.z) + q.offset;
      cluster.reach = Math.max(cluster.reach, reach);
      // The sign marks the silhouettes retained beyond the distant fade.
      if (info) {
        for (let j = q.vertex; j < q.vertex + 4; j++)
          info.setXYZW(j, center.x, center.y, center.z, q.thin ? -length : length);
      }
    }
  }
  if (info) atlas.setAttribute('shoot', info);
  return sizes;
}

export function detailedCanopy(scene, clusters, mats, low, frustum, atlas) {
  const ranges = canopyRanges(low);
  const brush = mats.brush || new Brush();
  // Reserve room once. Only the visible prefix is uploaded or drawn. A
  // busy neighbouring tree can never evict leaves in front of the player.
  const groups = prepare(clusters, atlas).map((capacity, kind) => {
    const geo = makeShoot(kind, low);
    const curve = new T.InstancedBufferAttribute(new Float32Array(3 * capacity), 3);
    curve.setUsage(T.DynamicDrawUsage);
    geo.leaves.setAttribute('curve', curve);
    geo.stems.setAttribute('curve', curve);
    const near = leafBatch(scene, geo.leaves, mats.details, capacity, 'Near leaves');
    const outer = leafBatch(scene, geo.outer, mats.outerLeaves || mats.details, capacity, 'Canopy leaves');
    addStems(scene, near, geo.stems, mats.twigs, 'Near twigs');
    for (const batch of [near, outer]) {
      addStems(scene, batch, geo.lines, mats.twigStrips || mats.twigs, 'Canopy twigs');
    }
    return { near, outer, candidates: [] };
  });

  const last = V(Infinity, 0, 0);
  const nearby = [];
  let follow = false;
  function collect(p, actor) {
    last.copy(p);
    follow = Boolean(actor);
    // A chase lens can be three metres behind the moving paws.
    const contactRange = follow ? 8 ** 2 : 5 ** 2;
    nearby.length = 0;
    for (const g of groups) g.candidates.length = 0;
    for (const { tree, sources, sprays, reach } of clusters) {
      const d2 = (p.x - tree.x) ** 2 + (p.z - tree.z) ** 2;
      if (d2 < 21 ** 2) {
        for (const shoot of sprays) {
          if (shoot.bend || p.distanceToSquared(shoot.from) < contactRange) nearby.push(shoot);
        }
      }
      if (d2 > (reach + ranges.y + 1) ** 2) continue;
      const group = groups[tree.kind];
      for (const q of sources) {
        if (q.sphere.center.distanceToSquared(p) < (ranges.y + q.offset + 1) ** 2) group.candidates.push(q);
      }
    }
  }
  return (p, dt = 1 / 60, player, actor) => {
    brush.update(actor?.head || p, dt, player, actor?.hip);
    // The metre of padding in collect makes this independent of scan time.
    if (follow !== Boolean(actor) || last.distanceToSquared(p) >= 1) collect(p, actor);
    for (const shoot of nearby) moveShoot(shoot, brush);
    for (const { near, outer, candidates } of groups) {
      near.visible.length = outer.visible.length = 0;
      for (const q of candidates) {
        const { center, radius } = q.sphere;
        const d2 = center.distanceToSquared(p);
        if (d2 >= (ranges.y + q.offset) ** 2) continue;
        // Continue spring motion even while looking away from a shoot.
        const contact = actor ? center.distanceToSquared(brush.eye) : d2;
        if (q.bend || contact < (radius + 2.2) ** 2) brush.bend(q);
        if (!q.bend && frustum && !frustum.intersectsSphere(q.sphere)) continue;
        const batch = d2 < (ranges.w + q.offset) ** 2 ? near : outer;
        batch.visible.push(q);
      }
      drawBatch(near);
      drawBatch(outer);
    }
    return brush;
  };
}
