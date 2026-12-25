import { Vector3 } from '../vendor/three.module.min.js';

const surfaces = new WeakMap();
const block = 8 * 3; // Consecutive faces usually cover a short arc of one tube ring.

// Keep only the detailed strip. Batch also contains roots, shoots, distant
// replacements and other trees, and its indices are later culled by the view.
export function recordBark(owner, batch, vertexStart, indexStart) {
  const pos = new Float32Array(batch.pos.length - vertexStart * 3);
  const Index = pos.length / 3 <= 256 ? Uint8Array : Uint16Array;
  const idx = new Index(batch.idx.length - indexStart);
  const boxes = new Float32Array(Math.ceil(idx.length / block) * 6);
  for (let i = 0; i < pos.length; i++) pos[i] = batch.pos[i + vertexStart * 3];
  for (let i = 0; i < idx.length; i++) idx[i] = batch.idx[i + indexStart] - vertexStart;
  for (let i = 0, k = 0; i < idx.length; i += block, k += 6) {
    const end = Math.min(i + block, idx.length);
    for (let axis = 0; axis < 3; axis++) {
      let low = Infinity,
        high = -Infinity;
      for (let j = i; j < end; j++) {
        const x = pos[idx[j] * 3 + axis];
        low = Math.min(low, x);
        high = Math.max(high, x);
      }
      boxes[k + axis] = low;
      boxes[k + axis + 3] = high;
    }
  }
  surfaces.set(owner, { pos, idx, boxes });
}

// Reuse a local frame and five parallel probes: palm center, left/right, back/front.
const outward = new Vector3(),
  side = new Vector3(),
  along = new Vector3();
const a = new Vector3(),
  b = new Vector3(),
  c = new Vector3();
const dx = [0, -1, 1, 0, 0],
  dy = [0, 0, 0, -1, 1];
const hits = new Float64Array(5);

// Conform the caller's world-space frame in place. The radius stays analytic
// so later grips can still be placed relative to the same trunk or limb.
export function conformBark(owner, sample) {
  const strip = surfaces.get(owner);
  if (!strip) return sample;
  const { point, normal, forward, right, radius } = sample;
  outward.copy(normal).normalize();
  side.crossVectors(forward, outward).normalize();
  if (!side.lengthSq()) return sample;
  along.crossVectors(outward, side);

  // Limit the search to this side of the wood. Large trunks may have a
  // recessed cache. The probes stay close together even there.
  const reach = Math.min(radius * 0.98, 0.46 + 0.12 * radius);
  const step = Math.min(0.032, radius * 0.18);
  if (!(step > 0)) return sample;
  const rx = Math.abs(outward.x) * reach + step;
  const ry = Math.abs(outward.y) * reach + step;
  const rz = Math.abs(outward.z) * reach + step;
  const { pos, idx, boxes } = strip;
  hits.fill(-Infinity);
  for (let i = 0, k = 0; i < idx.length; i += block, k += 6) {
    if (
      point.x + rx < boxes[k] ||
      point.x - rx > boxes[k + 3] ||
      point.y + ry < boxes[k + 1] ||
      point.y - ry > boxes[k + 4] ||
      point.z + rz < boxes[k + 2] ||
      point.z - rz > boxes[k + 5]
    )
      continue;
    const end = Math.min(i + block, idx.length);
    for (let j = i; j < end; j += 3) {
      // Project each face once onto the palm plane. Its barycentric coordinates
      // give all five ray intersections, including on seams and folded lips.
      a.fromArray(pos, idx[j] * 3);
      b.fromArray(pos, idx[j + 1] * 3).sub(a);
      c.fromArray(pos, idx[j + 2] * 3).sub(a);
      a.sub(point);
      const ax = side.dot(a),
        ay = along.dot(a);
      const bx = side.dot(b),
        by = along.dot(b);
      const cx = side.dot(c),
        cy = along.dot(c);
      if (
        (ax > step && ax + bx > step && ax + cx > step) ||
        (ax < -step && ax + bx < -step && ax + cx < -step) ||
        (ay > step && ay + by > step && ay + cy > step) ||
        (ay < -step && ay + by < -step && ay + cy < -step)
      )
        continue;
      const det = bx * cy - by * cx;
      if (Math.abs(det) < 1e-12) continue;
      const inv = 1 / det;
      for (let p = 0; p < 5; p++) {
        const x = dx[p] * step - ax,
          y = dy[p] * step - ay;
        const u = (x * cy - y * cx) * inv;
        const v = (y * bx - x * by) * inv;
        if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue;
        const depth = outward.dot(a) + u * outward.dot(b) + v * outward.dot(c);
        // The visible rim can lie above a second triangle on the trunk.
        if (Math.abs(depth) <= reach && depth > hits[p]) hits[p] = depth;
      }
    }
  }
  const depth = hits[0];
  if (!Number.isFinite(depth)) return sample;
  point.addScaledVector(outward, depth);
  // Centered differences soften mesh facets. At an open edge the missing
  // probe contributes no tilt, and the wrist never bends beyond ~35 degrees.
  for (let i = 1; i < 5; i++) if (!Number.isFinite(hits[i])) hits[i] = depth;
  const sx = (hits[1] - hits[2]) / (2 * step);
  const sy = (hits[3] - hits[4]) / (2 * step);
  const scale = Math.min(1, 0.7 / Math.hypot(sx, sy));
  normal
    .copy(outward)
    .addScaledVector(side, sx * scale)
    .addScaledVector(along, sy * scale)
    .normalize();
  right.crossVectors(along, normal).normalize();
  forward.crossVectors(normal, right);
  return sample;
}
