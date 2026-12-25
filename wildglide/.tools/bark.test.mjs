import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DoubleSide, Group, MeshBasicMaterial, Raycaster } from '../vendor/three.module.min.js';
import { Batch, V, vec, tube, Visibility } from '../js/mesh.js';
import { branchAt, makeForest, trunkAt } from '../js/forests.js';
import { growTrees } from '../js/trees.js';
import { conformBark, recordBark } from '../js/bark.js';

function frame(p, normal, forward = V(0, 1, 0)) {
  return {
    point: vec(p).addScaledVector(normal, p.r),
    normal,
    forward,
    right: V().crossVectors(forward, normal),
    radius: p.r,
  };
}

function checkBasis({ normal, forward, right }) {
  for (const v of [normal, forward, right]) assert.ok(Math.abs(v.length() - 1) < 1e-8);
  assert.ok(V().crossVectors(forward, normal).distanceTo(right) < 1e-8);
  assert.ok(Math.abs(forward.dot(normal)) < 1e-8);
}

test('unrecorded wood and probes off an open end retain the analytic grip', () => {
  const owner = {},
    batch = new Batch();
  const grip = frame({ x: 0, y: -2, z: 0, r: 1 }, V(1, 0, 0));
  const original = structuredClone(grip);
  assert.equal(conformBark(owner, grip), grip);
  tube(
    batch,
    [
      { x: 0, y: 0, z: 0, r: 1 },
      { x: 0, y: 1, z: 0, r: 0.7 },
    ],
    12
  );
  recordBark(owner, batch, 0, 0);
  assert.equal(conformBark(owner, grip), grip);
  assert.deepEqual(structuredClone(grip), original);
});

test('a tapered tube follows its own facets with smooth tilt across the texture seam', () => {
  const owner = {},
    batch = new Batch();
  const add = (r) =>
    tube(
      batch,
      [
        { x: 0, y: 0, z: 0, r },
        { x: 0, y: 2, z: 0, r: r - 0.5 },
      ],
      16,
      { rough: 0 }
    );
  add(1.2);
  const start = batch.weight.length,
    first = batch.idx.length;
  add(1);
  recordBark(owner, batch, start, first);
  batch.pos.length = batch.idx.length = 0;
  const at = (a) => conformBark(owner, frame({ x: 0, y: 1, z: 0, r: 0.8 }, V(Math.sin(a), 0, Math.cos(a))));
  const seam = at(0);
  assert.ok(seam.point.distanceTo(V(0, 1, 0.75)) < 1e-6);
  assert.ok(seam.normal.distanceTo(V(0, 0.25, 1).normalize()) < 1e-6);
  assert.ok(at(0.0001).normal.angleTo(at(-0.0001).normal) < 0.003);
  const mid = at(Math.PI / 16);
  assert.ok(Math.abs(Math.hypot(mid.point.x, mid.point.z) - 0.75 * Math.cos(Math.PI / 16)) < 1e-6);
  checkBasis(mid);
});

test('trunks, hollows, lips, branches and smaller forks match the rendered detail mesh', () => {
  const world = makeForest(0);
  const [start, tree] = world.trees;
  const branch = start.branches[0];
  const scene = new Group(),
    culler = new Visibility();
  const material = new MeshBasicMaterial({ side: DoubleSide });
  growTrees({ ...world, trees: [start, tree] }, scene, { tree: Array(4).fill(material) }, culler, true);
  culler.update(null); // retain only the near-detail index ranges
  const wood = scene.children.filter((m) => m.material === material);
  function check(owner, grip) {
    const origin = grip.point.clone(),
      n = grip.normal.clone();
    const probe = new Raycaster(origin.clone().addScaledVector(n, 0.45), n.clone().negate(), 0, 0.9);
    const [hit] = probe.intersectObjects(wood);
    assert.ok(hit);
    const result = conformBark(owner, grip);
    assert.ok(hit.point.distanceTo(result.point) < 1e-5);
    assert.ok(result.normal.angleTo(n) < 0.612);
    checkBasis(result);
    return result.point.clone().sub(origin).dot(n);
  }
  function trunk(dy, da) {
    const a = tree.cache.a + da;
    return check(tree, frame(trunkAt(tree, tree.cache.h + dy), V(Math.sin(a), 0, -Math.cos(a))));
  }
  assert.ok(trunk(0, 0.01) < -0.15);
  assert.ok(trunk(0, 0.39) > 0.08);
  for (const [dy, da] of [
    [0, 0.28],
    [0.4, 0.15],
    [0.5, 0],
    [-0.7, 0],
    [2, 0.31],
    [4, 2],
  ])
    trunk(dy, da);
  for (const limb of [branch, branch.children[0], start.leaders[0]]) {
    for (const t of [0.3, 0.43, 0.5, 0.75, 0.9]) {
      const forward = vec(branchAt(limb, t + 0.001))
        .sub(branchAt(limb, t - 0.001))
        .normalize();
      for (const a of [-0.35, 0, 0.35]) {
        const n = V(0, 1, 0).projectOnPlane(forward).normalize().applyAxisAngle(forward, a);
        check(limb, frame(branchAt(limb, t), n, forward.clone()));
      }
    }
  }
});
