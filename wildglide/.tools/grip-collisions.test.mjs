import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DoubleSide,
  Group,
  MeshBasicMaterial,
  PerspectiveCamera,
  Vector3,
} from '../vendor/three.module.min.js';
import { makeForest } from '../js/forests.js';
import { Visibility } from '../js/mesh.js';
import { Movement } from '../js/motion.js';
import { createPaws } from '../js/paws.js';
import { growTrees } from '../js/trees.js';
import { arcAt, clawGap, gripSurface } from '../js/wood.js';

function setup(t, map = 0, index = 0) {
  const world = makeForest(map);
  const tree = world.trees[index],
    branch = world.opening;
  const scene = new Group();
  const bark = new MeshBasicMaterial({ side: DoubleSide });
  growTrees({ ...world, trees: [tree] }, scene, { tree: Array(4).fill(bark) }, new Visibility(), true);
  const move = new Movement(world),
    { p } = move;
  const wood = move.bark.wood;
  const paws = createPaws({ lowDetail: true });
  t.after(() => {
    paws.dispose();
    scene.traverse((m) => m.geometry?.dispose());
    bark.dispose();
  });
  const hands = ['Left', 'Right'].map((side) => paws.gripRoot.getObjectByName(side + ' bark grip'));
  const camera = new PerspectiveCamera(75, 16 / 9, 0.028, 275);
  let time = 0;
  function trunk(h, theta) {
    const at = move.bark.trunkPose(tree, h, theta);
    assert.ok(!wood.contact(at));
    Object.assign(p, at, {
      h,
      theta,
      tree,
      mode: 'climb',
      treeTime: 1,
      yaw: theta + Math.PI,
      pitch: -0.22,
      smoothY: at.y + 0.52,
      branch: null,
      mount: null,
      support: null,
      climbSpeed: 0,
      orbitSpeed: 0,
    });
  }
  // Use the nearest actual bark strip, including the branch the paw is
  // gripping. Transform bones just as the world-space skinning shader does.
  function clearance(point, min, name) {
    const hit = wood.contact(point, { low: 0, high: 0, radius: 0.1 });
    if (!hit) return;
    const gap = clawGap({ id: hit.limb }, point);
    assert.ok(gap > min, name + ' gap ' + gap + ' on limb ' + tree.wood.indexOf(hit.limb));
  }
  function frame(reset = false, yaw = 0, pitch = -0.65, dt = 1 / 60) {
    const grip = gripSurface(p);
    const onLimb = p.mode === 'cling';
    const { point, normal, forward } = grip;
    camera.position.copy(point).addScaledVector(normal, onLimb ? 0.365 : 0.46);
    if (!onLimb) camera.position.addScaledVector(forward, 0.52);
    wood.clearEye(camera.position);
    camera.up.copy(onLimb ? normal : forward);
    camera.lookAt(camera.position.clone().addScaledVector(onLimb ? forward : normal, onLimb ? 1 : -1));
    camera.rotateY(yaw);
    camera.rotateX(pitch);
    camera.updateMatrixWorld();
    if (reset) time -= 1;
    paws.update({
      mode: p.mode,
      camera,
      wood,
      grip,
      dt,
      time: (time += dt),
      speed: 0,
      vy: p.vy,
      aspect: camera.aspect,
      pitch,
      turn: 0,
      strafe: 0,
      dig: 0,
      reach: 0,
      impact: 0,
      reducedMotion: false,
      light: 0.82,
    });
    assert.ok(hands.some((hand) => hand.userData.planted));
    for (const [i, hand] of hands.entries()) {
      assert.ok(hand.visible);
      const bones = hand.material.uniforms.bones.value;
      const at = (index, y) => new Vector3(0, y, 0).applyMatrix4(bones[index]).applyMatrix4(hand.matrix);
      const { palm, elbow } = paws.gripRoot.userData.forearms[i];
      assert.ok(palm.distanceTo(at(1, 1.3)) < 1e-6);
      assert.ok(elbow.distanceTo(at(0, -6)) < 1e-6);
      clearance(hand.position, 0.023, 'wrist');
      clearance(palm, 0.023, 'palm');
      clearance(at(0, -3.3), 0.04, 'forearm');
      clearance(elbow, 0.04, 'elbow');
      for (const [i, tip] of hand.geometry.userData.clawTips.entries()) {
        const point = tip
          .clone()
          .applyMatrix4(bones[4 + 3 * i])
          .applyMatrix4(hand.matrix);
        clearance(point, -0.027, 'claw');
      }
    }
  }
  function advance(input) {
    move.step(1 / 120, input);
    move.step(1 / 120, input);
    frame();
  }
  const body = paws.gripRoot.getObjectByName('Flying squirrel body');
  return { tree, branch, move, p, trunk, hands, frame, advance, camera, body };
}

test('hind feet brace on a bough below the hips and stay there through a look around', (t) => {
  const { branch, trunk, frame, body } = setup(t);
  const bones = body.material.uniforms.bones.value;
  for (const [height, angle] of [
    [10.17, 0.044],
    [10.085, 0.472],
    [10.45, 0.17],
  ]) {
    trunk(height, angle);
    let planted;
    for (let i = 0; i < 10; i++) {
      frame(i === 0, (i * Math.PI) / 5, -1.47);
      const feet = [14, 15].map((k) =>
        new Vector3(0, -0.535, 0).applyMatrix4(bones[k]).applyMatrix4(body.matrix)
      );
      for (const [j, foot] of feet.entries()) {
        const gap = clawGap({ id: branch }, foot);
        assert.ok(gap > 0.029 && gap < 0.069, 'heel gap ' + gap);
        if (planted) assert.ok(foot.distanceTo(planted[j]) < 1e-6);
      }
      assert.ok(feet[0].distanceTo(feet[1]) > 0.1);
      planted = feet;
    }
  }
});

test('a paw braces on the crossing bough and stays there through sharp head turns', (t) => {
  const { branch, move, trunk, hands, frame, camera } = setup(t);
  const anchor = (hand) =>
    [hand.matrix, ...hand.material.uniforms.bones.value.slice(1)].flatMap((m) => m.elements);
  for (const angle of [null, 1.5, 2.25, 3.5]) {
    if (angle === null) trunk(8.972, 0.776);
    else assert.ok(move.bark.grip(branch, angle === 3.5 ? 6.493 : 4.713, angle, 'mount', 1));
    frame(true);
    const planted = hands.map(anchor);
    const crossing = angle === null ? branch : branch.children[angle === 3.5 ? 1 : 0];
    assert.ok(hands.some((hand) => Math.abs(clawGap({ id: crossing }, hand.position) - 0.04) < 0.012));
    for (let i = 1; i < 10; i++) {
      frame(false, 1.8 * Math.sin(i), 1.2 * Math.cos(i));
      assert.deepEqual(hands.map(anchor), planted);
    }
  }
  // When looking straight down, the wrists stay overhead. The upper arms
  // should pass behind the eye instead of obscuring the chest.
  trunk(5.05, 0.5);
  for (const yaw of [0, -1.26, 1.26]) {
    frame(yaw === 0, yaw, -1.45);
    for (const hand of hands) {
      const wrist = hand.position.clone().applyMatrix4(camera.matrixWorldInverse);
      if (wrist.y < 0.34) continue;
      const elbow = new Vector3(0, -6, 0)
        .applyMatrix4(hand.material.uniforms.bones.value[0])
        .applyMatrix4(hand.matrix)
        .applyMatrix4(camera.matrixWorldInverse);
      assert.ok(elbow.z > 0.075);
    }
  }
});

test('descending past overlapping maple limbs clears both hands and releases the hind feet', (t) => {
  const { tree, trunk, frame, advance, body } = setup(t, 2, 1);
  const fork = tree.branches[4];
  const bones = body.material.uniforms.bones.value;
  for (const angle of [-0.8, -0.25]) {
    trunk(fork.h + 1.75, fork.a + angle);
    frame(true, 0, -0.23);
    for (let i = 0; i < 48; i++) {
      advance({ forward: -0.72 });
      for (const k of [14, 15]) {
        const heel = new Vector3(0, -0.535, 0).applyMatrix4(bones[k]);
        assert.ok(heel.y < 0.205, 'hind foot rose to chest height at frame ' + i);
      }
    }
  }
});

test('the nearer bough takes the weight when two limbs converge around the elbow', (t) => {
  const { tree, move, hands, frame } = setup(t, 0, 41);
  const [near, , branch] = tree.branches[3].children;
  assert.ok(move.bark.grip(branch, 0.688, 2.391, 'mount', -1));
  const hand = hands[1];
  for (const [yaw, pitch] of [
    [-0.138, -1.47],
    [-0.378, -1.045],
    [-0.012, -0.925],
    [-2.63, -0.74],
    [1.73, 0.15],
  ]) {
    frame(false, yaw, pitch);
    assert.ok(clawGap({ id: near }, hand.position) < 0.064);
    const u = hand.material.uniforms;
    const elbow = new Vector3(0, -6, 0).applyMatrix4(u.bones.value[0]).applyMatrix4(hand.matrix);
    const upper = new Vector3(0, -13, 0).applyMatrix4(u.upperArm.value).applyMatrix4(hand.matrix).sub(elbow);
    const hit = move.bark.wood.contact(elbow, {
      low: 0,
      high: upper.length(),
      axis: upper.normalize(),
      radius: 0.045,
    });
    assert.ok(!hit, 'upper arm crossed the fork');
  }
});

test('the reaching wrist clears side branches on the trunk and under a bough', (t) => {
  const { branch, move, p, trunk, frame, advance } = setup(t);
  trunk(branch.h - 2.3, branch.a + 0.04);
  frame(true);
  for (let i = 0; i < 65 && p.h < branch.h + 1.6; i++) advance({ forward: 0.72 });
  assert.ok(p.h > branch.h);
  for (const angle of [1.5, 1.85, 3.15]) {
    assert.ok(move.bark.grip(branch, 3.55, angle, 'mount', 1));
    frame(true);
    for (let i = 0; i < 90; i++) advance({ forward: 0.85 });
    assert.ok(p.along > arcAt(branch, branch.children[0].u));
  }
});

test('trunk and inverted fork transfers carry the free paw around the junction', (t) => {
  const { branch, move, p, trunk, frame, advance } = setup(t);
  const child = branch.children[0];
  for (const target of [branch, child]) {
    if (target === branch) trunk(branch.h - 1.6, branch.a + 0.75);
    else assert.ok(move.bark.grip(branch, arcAt(branch, child.u) - 0.67, 4.71, 'mount', 1));
    frame(true);
    assert.ok(target === branch ? move.fork(move.nearbyLimb()) : move.bark.takeFork(child));
    for (let i = 0; i < 80 && p.mount; i++) advance({});
    assert.ok(!p.mount && p.branch === target);
  }
});

test('at 30 fps the wrist also clears a third branch between frames of a fork transfer', (t) => {
  const { tree, move, p, frame, hands } = setup(t, 0, 1);
  const parent = tree.branches[2];
  const child = parent.children[1];
  assert.ok(move.bark.grip(parent, arcAt(parent, child.u) - 0.67, 1.55, 'mount', 1));
  frame(true, 0, -0.62, 1 / 30);
  const last = hands[0].position.clone();
  assert.ok(move.bark.takeFork(child));
  for (let i = 0; i < 45 && p.mount; i++) {
    for (let j = 0; j < 4; j++) move.step(1 / 120, {});
    frame(false, 0, -0.65, 1 / 30);
    const midpoint = last.clone().lerp(hands[0].position, 0.5);
    const hit = move.bark.wood.contact(midpoint, {
      low: 0,
      high: 0,
      radius: 0.025,
      ignore: parent,
      exclude: child,
    });
    assert.ok(!hit || hit.gap > -0.008, 'wrist cut across a neighboring bough on frame ' + i);
    last.copy(hands[0].position);
  }
  assert.equal(p.branch, child);
});
