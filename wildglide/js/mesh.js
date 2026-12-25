import * as T from '../vendor/three.module.min.js';
import { TAU, lerp } from './math.js';

export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const vec = (p) => V(p.x, p.y, p.z);
export const point = (p, a, d, h = 0) => V(p.x + Math.sin(a) * d, p.y + h, p.z - Math.cos(a) * d);
export const tint = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const rgb = (k) => [k, k, k];
const up = V(0, 1, 0),
  right = V(1, 0, 0);

// Merge small parts by texture and neighborhood. Color and weight are also
// available to shaders for ambient occlusion, seasonal tint and foliage sway.
export class Batch {
  constructor() {
    this.pos = [];
    this.norm = [];
    this.tex = [];
    this.col = [];
    this.weight = [];
    this.idx = [];
    this.parts = [];
  }
  vertex(p, n, u, v, color, w = 0) {
    this.pos.push(p.x, p.y, p.z);
    this.norm.push(n.x, n.y, n.z);
    this.tex.push(u, v);
    this.col.push(...color);
    this.weight.push(w);
    return this.weight.length - 1;
  }
  quad(a, b, c, d) {
    this.idx.push(a, b, d, b, c, d);
  }
  // Close the index range for this part. Negative distances describe a
  // simplified replacement for when the full part is too far to resolve.
  part(bounds, range = 0) {
    const first = this.parts.at(-1)?.end || 0;
    if (first < this.idx.length) this.parts.push({ first, end: this.idx.length, bounds, range });
  }
  geometry() {
    const g = new T.BufferGeometry();
    for (const [name, arr, n] of [
      ['position', this.pos, 3],
      ['normal', this.norm, 3],
      ['uv', this.tex, 2],
      ['color', this.col, 3],
      ['weight', this.weight, 1],
    ]) {
      g.setAttribute(name, new T.Float32BufferAttribute(arr, n));
    }
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
  mesh(parent, mat, cast = false, receive = true, culler = null) {
    if (!this.pos.length) return;
    const mesh = new T.Mesh(this.geometry(), mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    parent.add(mesh);
    if (culler && this.parts.length) culler.track(mesh, this.parts);
    return mesh;
  }
}

// Keep vertex buffers static. A compact index list per material gives the GPU
// just the visible plots, without a draw call for every tree, rock and bush.
export function bounds(p, width, height = width, offset = 0) {
  return new T.Box3(
    V(p.x - width, p.y + offset - height, p.z - width),
    V(p.x + width, p.y + offset + height, p.z + width)
  );
}
export class Visibility {
  constructor() {
    this.groups = [];
    this.frustum = new T.Frustum();
    this.proj = new T.Matrix4();
    this.sequence = 0;
  }
  track(mesh, parts) {
    const g = mesh.geometry;
    const original = g.index.array.slice();
    if (parts.at(-1).end !== original.length) throw Error('Missing bounds for forest geometry');
    g.index.setUsage(T.DynamicDrawUsage);
    for (const { bounds: box } of parts) if (!box.mid) box.mid = box.getCenter(V());
    this.groups.push({ g, original, parts });
  }
  update(camera, quality = 1) {
    if (camera)
      this.frustum.setFromProjectionMatrix(
        this.proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      );
    this.sequence++;
    for (const { g, original, parts } of this.groups) {
      let dirty = false;
      for (const q of parts) {
        const { bounds: b, range } = q;
        if (b.check !== this.sequence) {
          b.check = this.sequence;
          b.shown = !camera || this.frustum.intersectsBox(b);
          b.distance = camera ? camera.position.distanceToSquared(b.mid) : 0;
        }
        const near = b.distance < (range * quality) ** 2;
        const visible = b.shown && (!range || (range > 0 ? near : !near));
        if (visible !== q.visible) {
          q.visible = visible;
          dirty = true;
        }
      }
      if (!dirty) continue;
      const index = g.index;
      let offset = 0;
      for (const q of parts) {
        if (!q.visible) continue;
        index.array.set(original.subarray(q.first, q.end), offset);
        offset += q.end - q.first;
      }
      g.setDrawRange(0, offset);
      if (offset) {
        index.clearUpdateRanges();
        index.addUpdateRange(0, offset);
        index.needsUpdate = true;
      }
    }
  }
}

// Cross sections follow the spine with a parallel transported seam, keeping
// photographed grain along the branch even on sharply rising twigs and roots.
export function tube(b, points, sides, style = {}) {
  const {
    color = [1, 1, 1],
    rough = 0.04,
    groove = 0,
    repeat = 1,
    meters = 1.6,
    off = 0,
    cap = true,
  } = style;
  let u = null,
    v = null,
    d = off,
    base = b.weight.length;
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      first = i === 0,
      last = i === points.length - 1;
    const a = points[first ? 0 : i - 1],
      z = points[last ? i : i + 1];
    const axis = vec(z).sub(a).normalize();
    if (first) {
      u = V()
        .crossVectors(Math.abs(axis.y) > 0.9 ? right : up, axis)
        .normalize();
    } else {
      d += vec(p).distanceTo(a) / meters;
      u.addScaledVector(axis, -u.dot(axis)).normalize();
    }
    v = V().crossVectors(axis, u);
    const slope = (a.r - z.r) / (vec(a).distanceTo(z) || 1);
    for (let j = 0; j <= sides; j++) {
      const turn = j / sides,
        angle = turn * TAU;
      const n = u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v, Math.sin(angle));
      const lobe =
        rough * (Math.sin(angle * 5 + i * 0.3) + 0.53 * Math.cos(angle * 8 - i * 0.11)) +
        (p.groove || groove) * Math.sin(7 * angle + off * 73 + i * 0.036);
      const q = vec(p).addScaledVector(n, p.r * (1 + lobe));
      n.addScaledVector(axis, slope).normalize();
      const c = tint(p.color || color, (p.ao ?? 1) * (1 + lobe * 0.85));
      const weight = p.weight || 0;
      const k = b.vertex(
        q,
        n,
        off + turn * repeat,
        d,
        c,
        style.twig ? -3 : style.limb ? -1 - weight : weight
      );
      if (j && i) b.quad(k - sides - 2, k - sides - 1, k, k - 1);
    }
    if (cap && last) {
      const k = b.vertex(
        p,
        axis,
        off + 0.5,
        d + 0.1,
        tint(p.color || color, 1.12),
        style.twig ? -3 : style.limb ? -1 : 0
      );
      for (let j = 0; j < sides; j++) b.idx.push(k - sides - 1 + j, k - sides + j, k);
    }
  }
  return base;
}

// Tiny curved cards. UVs are inset half a percent to preserve atlas gutters.
// 'across' is a half-width vector. Top and bottom may have unequal widths.
export function card(
  b,
  root,
  tip,
  across,
  tile,
  cols,
  rows,
  baseColor,
  tipColor,
  weight = 0,
  normal = up,
  flip = false,
  lean = 0,
  tipScale = 1
) {
  const x = tile % cols,
    y = Math.floor(tile / cols);
  const u = (x + (flip ? 0.996 : 0.004)) / cols,
    v = 1 - (y + 0.996) / rows;
  const r = (x + (flip ? 0.004 : 0.996)) / cols,
    t = 1 - (y + 0.004) / rows;
  const a = vec(root).sub(across),
    d = vec(root).add(across);
  const e = vec(tip).addScaledVector(across, -tipScale),
    f = vec(tip).addScaledVector(across, tipScale);
  const i = b.vertex(a, normal, u, v, baseColor, 0);
  b.vertex(d, normal, r, v, baseColor, 0);
  if (lean) {
    const ml = a.clone().lerp(e, 0.5),
      mr = d.clone().lerp(f, 0.5);
    ml.y += lean;
    mr.y += lean;
    const col = baseColor.map((c, j) => lerp(c, tipColor[j], 0.62));
    b.vertex(ml, normal, u, (t + v) * 0.5, col, weight * 0.48);
    b.vertex(mr, normal, r, (t + v) * 0.5, col, weight * 0.48);
    b.quad(i, i + 1, i + 3, i + 2);
  }
  const last = b.vertex(e, normal, u, t, tipColor, weight);
  b.vertex(f, normal, r, t, tipColor, weight);
  b.quad(last - 2, last - 1, last + 1, last);
}

// A small range of irregular faceted shapes, with blended normals and seams
// at the bottom of the stones. Their axes match the physical rock mounds.
export function stone(b, p, rx, ry, rz, a, rng, c, detail = 8) {
  const m = Math.max(4, Math.floor(detail * 0.61));
  let base = b.weight.length;
  const ca = Math.cos(a),
    sa = Math.sin(a);
  for (let j = 0; j <= m; j++) {
    const phi = (j / m - 0.5) * Math.PI;
    for (let i = 0; i <= detail; i++) {
      const theta = (i / detail) * TAU;
      const x = Math.sin(theta) * Math.cos(phi),
        z = -Math.cos(theta) * Math.cos(phi),
        y = Math.sin(phi);
      const k =
        1 +
        0.088 * Math.sin(theta * 4 + phi * 2) * Math.cos(phi) +
        0.066 * Math.cos(phi * 5 + theta * 3) * Math.cos(phi);
      const pt = V(x * rx * k, ry * y * (k - 0.03), z * rz * k);
      const n = V((x * ca - z * sa) / rx, y / ry, (z * ca + x * sa) / rz).normalize();
      const pos = V(pt.x * ca - pt.z * sa, pt.y, pt.z * ca + pt.x * sa).add(p);
      const ix = b.vertex(pos, n, ((rx * i) / detail) * 2, (rx * j) / m, tint(c, 0.6 + 0.47 * y));
      if (i && j) b.quad(ix - detail - 2, ix - 1, ix, ix - detail - 1);
    }
  }
  return base;
}
