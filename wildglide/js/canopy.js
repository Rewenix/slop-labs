import * as T from '../vendor/three.module.min.js';
import { Batch, V, card, rgb, tube } from './mesh.js';
import { random } from './math.js';

// Each nearby shoot uses the same spine as its distant, textured silhouette.
// The individual blades have independent tilt, curl, color and wind weights.
function makeShoot(kind, low) {
  const rng = random(kind * 47 + 621);
  const pine = kind === 2;
  const blades = new Batch(),
    wood = new Batch();
  const count = low ? 7 : 10;
  const spine = (t) => V(0.037 * Math.sin(t * 7), Math.sin(t * 3.1) * 0.067, t);
  const stem = [0, 0.37, 0.71, 0.98].map((t) => ({ ...spine(t), r: 0.0059 * (1 - t) + 0.001 }));
  tube(wood, stem, 4, { cap: false });
  for (let i = 0; i < count; i++) {
    const t = 0.14 + (0.74 * i) / count;
    const side = i % 2 ? 1 : -1;
    const from = spine(t);
    const dx = (0.15 + 0.22 * Math.sin(t * Math.PI)) * rng.r(0.68, 1.14) * side;
    const tip = from.clone().add(V(dx, rng.r(-0.115, 0.11), 0.167));
    tube(
      wood,
      [
        { ...from, r: 0.0034 },
        { ...tip, r: 0.0012 },
      ],
      3,
      { cap: false }
    );
    const num = pine ? 3 : low ? 4 : 6;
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
    }
  }
  return { leaves: blades.geometry(), stems: wood.geometry() };
}

export function detailedCanopy(scene, clusters, material, low) {
  const capacity = low ? 69 : 159;
  const color = new T.Color(),
    matrix = new T.Matrix4(),
    axis = V(),
    up = V();
  const stemMaterial = new T.MeshLambertMaterial({ color: 0x382716 });
  const groups = [];
  for (let kind = 0; kind < 4; kind++) {
    const geo = makeShoot(kind, low);
    const blades = new T.InstancedMesh(geo.leaves, material, capacity);
    const twigs = new T.InstancedMesh(geo.stems, stemMaterial, capacity);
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
    groups.push({ blades, twigs, candidates: [] });
  }
  const last = V(200, 0, 0),
    mid = V();
  return (p) => {
    if (last.distanceToSquared(p) < 0.12) return;
    last.copy(p);
    for (const g of groups) g.candidates.length = 0;
    for (const { tree, sources } of clusters) {
      if ((p.x - tree.x) ** 2 + (p.z - tree.z) ** 2 > 21 ** 2) continue;
      const group = groups[tree.kind];
      for (const q of sources) {
        const d = mid.copy(q.tip).lerp(q.from, 0.5).distanceToSquared(p);
        if (d > 8.3 ** 2 || d < 1.38 ** 2) continue;
        if (d < 9) {
          axis.subVectors(q.tip, q.from);
          const t = up.subVectors(p, q.from).dot(axis) / axis.lengthSq();
          mid.copy(q.from).addScaledVector(axis, Math.min(1, Math.max(0, t)));
          if (mid.distanceToSquared(p) < 1.02) continue;
        }
        q.d = d;
        group.candidates.push(q);
      }
    }
    for (const { blades, twigs, candidates } of groups) {
      if (candidates.length > capacity) candidates.sort((a, b) => a.d - b.d);
      const count = Math.min(capacity, candidates.length);
      blades.count = twigs.count = count;
      blades.visible = twigs.visible = count > 0;
      for (let i = 0; i < count; i++) {
        const { from, tip, width, hue } = candidates[i];
        axis.subVectors(tip, from);
        up.crossVectors(axis, width).normalize().multiplyScalar(axis.length());
        matrix.makeBasis(mid.copy(width).multiplyScalar(2), up, axis).setPosition(from);
        blades.setMatrixAt(i, matrix);
        blades.setColorAt(i, color.fromArray(hue));
      }
      if (count) blades.instanceColor.needsUpdate = blades.instanceMatrix.needsUpdate = true;
    }
  };
}
