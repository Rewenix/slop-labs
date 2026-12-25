import test from 'node:test';
import assert from 'node:assert/strict';
import { Object3D, Vector3 } from '../vendor/three.module.min.js';
import { makeForest, forests, branchAt } from '../js/forests.js';
import { attachment, poseAcorn, fitToSoil } from '../js/acorns.js';
import { woodIndex, branchFrame, arcAt } from '../js/wood.js';

for (const map of forests) {
  test(map.name + ' acorns hang from a fixed shoot clear of the wood throughout their sway', () => {
    const w = makeForest(map.id),
      wood = woodIndex(w);
    const group = w.nuts.filter((n) => n.branch),
      obj = new Object3D();
    assert.ok(group.length >= 40);
    assert.equal(group.filter((n) => n.branch === w.opening).length, 2);
    for (const n of group) {
      assert.ok(n.fruit.distanceTo(n) < 0.98);
      const base = branchAt(n.branch, n.stem.start);
      assert.ok(n.stem.from.distanceTo(base) < base.r * 0.9);
      if (n.branch === w.opening) {
        // A squirrel approaching the introductory pair can spot each fruit
        // both while walking on top and while gripping the underside.
        for (const angle of [0, Math.PI]) {
          const frame = branchFrame(n.branch, arcAt(n.branch, n.u) - 1.9, angle);
          const eye = frame.point.clone().addScaledVector(frame.normal, 0.365);
          for (let j = 1; j <= 20; j++) {
            const sight = eye.clone().lerp(n.fruit, j / 20);
            assert.ok(
              !wood.contact(sight, { low: 0, high: 0, radius: 0.02 }),
              'opening fruit hidden by wood'
            );
          }
        }
      }
      let moved = 0;
      for (let i = 0; i < 25; i++) {
        poseAcorn(obj, n, 0.419 * i);
        const top = new Vector3(0, attachment, 0).applyMatrix4(obj.matrix);
        assert.ok(top.distanceTo(n.stem.tip) < 1e-6);
        moved = Math.max(moved, obj.position.distanceTo(n.fruit));
        const touch = wood.contact(obj.position, {
          axis: n.axis,
          low: -0.034,
          high: 0.093,
          radius: 0.159 * n.size,
        });
        assert.ok(!touch, 'fruit intersected solid wood at nut ' + n.id);
      }
      assert.ok(moved > 0.004 && moved < 0.018);
    }
  });
  test(map.name + ' fallen acorns rest against the terrain or deck and stay still', () => {
    const w = makeForest(map.id),
      obj = new Object3D();
    const group = w.nuts.filter((n) => !n.branch);
    assert.ok(group.length >= 30);
    assert.equal(group.filter((n) => n.deck).length, [0, 6, 3][map.id]);
    for (const low of [false, true]) {
      fitToSoil(w, low);
      for (const n of group) {
        assert.ok(!n.stem);
        poseAcorn(obj, n, 0);
        const rest = obj.matrix.clone();
        poseAcorn(obj, n, 61.203);
        assert.deepEqual(obj.matrix, rest);
        assert.ok(n.normal.dot(n.axis) < 0.3);
        assert.ok(obj.position.distanceTo(n) < 0.36);
        assert.ok(Math.abs(((n.fruit.y - n.floor) * n.normal.y) / n.size - 0.128) < 0.00001);
        if (n.deck) assert.equal(n.floor, n.y - 0.01);
      }
    }
  });
}
