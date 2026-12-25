// Run with node wildglide/.tools/predator-check.mjs from the gallery root.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { createFox, createHawk } from '../js/predators.js';

const idle = { dt: 1 / 60, time: 0, speed: 0, alert: 0, attack: 0, turn: 0 };

// Node has no HTMLImageElement. Check that the actual local WebP is present,
// and isolate image decoding from the geometry and animation checks.
function create(factory) {
  const load = THREE.TextureLoader.prototype.load;
  try {
    THREE.TextureLoader.prototype.load = (url) => {
      const file = readFileSync(new URL(url));
      assert.equal(file.toString('ascii', 0, 4), 'RIFF');
      assert.equal(file.toString('ascii', 8, 12), 'WEBP');
      return new THREE.Texture();
    };
    return factory();
  } finally {
    THREE.TextureLoader.prototype.load = load;
  }
}

for (const factory of [createFox, createHawk]) {
  test(factory.name + ' builds valid animated LODs with safe shared resources', () => {
    const first = create(factory),
      second = create(factory);
    const mesh = first.object.getObjectByProperty('isSkinnedMesh', true);
    const clone = second.object.getObjectByProperty('isSkinnedMesh', true);
    assert.equal(mesh.material, clone.material);
    assert.equal(mesh.geometry, clone.geometry);
    assert.notEqual(mesh.skeleton, clone.skeleton);

    const full = mesh.geometry;
    const { position, skinIndex, skinWeight } = full.attributes;
    for (const attr of Object.values(full.attributes)) {
      assert.equal(attr.count, position.count);
      assert.ok(attr.array.every(Number.isFinite));
    }
    assert.ok(full.attributes.uv.array.every((v) => v >= 0 && v <= 1));
    const normal = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      normal.fromBufferAttribute(full.attributes.normal, i);
      assert.ok(Math.abs(normal.lengthSq() - 1) < 1e-4);
    }
    assert.ok(skinIndex.array.every((i) => i < mesh.skeleton.bones.length));
    for (let i = 0; i < skinWeight.count; i++) {
      const sum = skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i);
      assert.ok(Math.abs(sum - 1) < 1e-5);
    }
    let previous = Infinity;
    for (const distance of [0, 12, 32]) {
      first.update({ ...idle, distance });
      const { index, attributes } = mesh.geometry;
      assert.equal(attributes.position, position);
      assert.equal(index.count % 3, 0);
      assert.ok(index.count > 0 && index.count < previous && index.count / 3 <= 40000);
      assert.ok(index.array.every((i) => i < position.count));
      previous = index.count;
    }
    assert.equal(clone.geometry, full);
    const p = new THREE.Vector3();
    for (let frame = 0; frame < 60; frame++) {
      const k = frame / 59;
      first.update({ ...idle, time: 1 + k, speed: 22 * k, turn: 2 * k - 1, alert: 1, attack: k });
      first.object.updateMatrixWorld(true);
      for (let i = frame; i < position.count; i += 83) {
        mesh.applyBoneTransform(i, p.fromBufferAttribute(position, i));
        assert.ok(mesh.boundingSphere.containsPoint(p));
      }
    }
    assert.equal(mesh.geometry, full);
    let freed = 0;
    full.addEventListener('dispose', () => freed++);
    first.dispose();
    first.dispose();
    assert.equal(freed, 0);
    second.dispose();
    assert.equal(freed, 1);
  });
}

test('fox clears the ground through a walk, trot and gallop', () => {
  const f = create(createFox);
  const paws = f.object.getObjectsByProperty('name', 'Paw');
  assert.equal(paws.length, 4);
  const point = new THREE.Vector3();
  for (const speed of [0, 0.5, 1.42, 2.4, 3.8, 5.23, 6.43, 9.35, 11]) {
    let grounded = 0;
    for (let frame = 0; frame < 120; frame++) {
      f.update({ ...idle, speed, time: frame / 60, alert: 1 });
      f.object.updateMatrixWorld(true);
      const nearest = Math.min(
        ...paws.map((p) =>
          Math.min(
            point.set(0, -0.065, 0.07).applyMatrix4(p.matrixWorld).y,
            point.set(0, -0.06, -0.004).applyMatrix4(p.matrixWorld).y
          )
        )
      );
      assert.ok(nearest > -0.006);
      if (nearest < 0.025) grounded++;
    }
    assert.ok(grounded > 90);
  }
  f.dispose();
});
