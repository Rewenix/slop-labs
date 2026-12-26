import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, PerspectiveCamera, Line3, Matrix4 } from '../vendor/three.module.min.js';
import { createPaws } from '../js/paws.js';
import { gripSurface } from '../js/wood.js';
import { trunkAt } from '../js/forests.js';

function setup(t, lowDetail = false) {
  const view = createPaws({ lowDetail });
  t.after(view.dispose);
  const object = (name) => view.scene.getObjectByName(name);
  const left = object('Left forepaw'),
    right = object('Right forepaw');
  const wings = [object('Left patagium'), object('Right patagium')];
  let time = 0;
  function step(options, count = 1) {
    for (let i = 0; i < count; i++) {
      view.update({
        mode: 'branch',
        speed: 0,
        vy: 0,
        aspect: 16 / 9,
        dt: 1 / 60,
        time: (time += 1 / 60),
        pitch: 0,
        turn: 0,
        strafe: 0,
        impact: 0,
        reach: 0,
        dig: 0,
        reducedMotion: false,
        light: 0.82,
        ...options,
      });
    }
  }
  const hands = ['Left', 'Right'].map((side) => view.gripRoot.getObjectByName(side + ' bark grip'));
  return { ...view, step, left, right, wings, hands };
}

const tree = { x: 3, y: 0, z: -5, r: 0.94, h: 24, leanX: 0.5, leanZ: 0.35, bendX: 0, bendZ: 0 };
const limb = (r) => ({
  points: [
    { x: 0, y: 0, z: 0, r },
    { x: 0, y: 0, z: -26, r },
  ],
});
function gripState(mode, owner, along = 12, angle = 0, direction = 1) {
  const grip = gripSurface({
    mode,
    tree: owner,
    branch: owner,
    h: along,
    along,
    theta: angle,
    orbit: angle,
    direction,
  });
  return { mode, grip };
}

function anchor(hand) {
  // The wrist is a world transform. Its child finger bones must also be
  // invariant while the shoulder follows a moving squirrel.
  return [hand.matrix, ...hand.material.uniforms.bones.value.slice(1)].flatMap((m) => m.elements);
}

function gripCamera(g, aspect = 16 / 9) {
  const trunk = g.kind === 'trunk';
  const camera = new PerspectiveCamera(75, aspect, 0.028, 275);
  camera.position.copy(g.point).addScaledVector(g.normal, trunk ? 0.46 : 0.365);
  if (trunk) camera.position.addScaledVector(g.forward, 0.52);
  camera.up.copy(trunk ? g.forward : g.normal);
  camera.lookAt(camera.position.clone().addScaledVector(trunk ? g.normal : g.forward, trunk ? -1 : 1));
  return camera;
}

// Evaluate the same two-bone skinning as the renderer. Visual regressions
// here include a missing chest, a detached collar and a blocked sightline.
function chestBounds(body, camera) {
  const bones = body.material.uniforms.bones.value;
  const { position, joints } = body.geometry.attributes;
  const pt = new Vector3(),
    end = new Vector3();
  let low = Infinity,
    high = -Infinity,
    near = Infinity;
  for (let i = 0; i < position.count; i++) {
    const k = joints.getX(i);
    if (k > 4) continue;
    pt.fromBufferAttribute(position, i);
    end.copy(pt).applyMatrix4(bones[joints.getY(i)]);
    pt.applyMatrix4(bones[k]).lerp(end, joints.getZ(i)).applyMatrix4(body.matrix);
    near = Math.min(near, pt.distanceTo(camera.position));
    pt.project(camera);
    if (Math.abs(pt.x) > 0.35 || Math.abs(pt.y) > 1 || Math.abs(pt.z) > 1) continue;
    low = Math.min(low, pt.y);
    high = Math.max(high, pt.y);
  }
  return { low, high, near };
}

test('looking down reveals connected fur below the eye through a full turn around a trunk', (t) => {
  for (const lowDetail of [false, true]) {
    const { step, gripRoot } = setup(t, lowDetail);
    const body = gripRoot.getObjectByName('Flying squirrel body');
    const state = gripState('climb', tree, 10, 0.5);
    const camera = gripCamera(state.grip, lowDetail ? 22 / 9 : 16 / 9);
    const rest = camera.quaternion.clone();
    for (let i = 0; i < 36; i++) {
      camera.quaternion.copy(rest);
      camera.rotateY((i * Math.PI) / 18).rotateX(-1.47);
      camera.updateMatrixWorld();
      step({ ...state, camera, aspect: camera.aspect, pitch: -1.47 });
      assert.ok(body.visible);
      const { low, high, near } = chestBounds(body, camera);
      assert.ok(low < -0.92 && high > -0.56 && high < 0.2, 'chest projection ' + [i, low, high]);
      assert.ok(near > camera.near + 0.09);
    }
    camera.quaternion.copy(rest);
    camera.updateMatrixWorld();
    step({ ...state, camera });
    assert.equal(chestBounds(body, camera).high, -Infinity);
  }
});

test('rear feet remain planted through head turns and step with the opposite forelimb', (t) => {
  const { step, gripRoot, hands } = setup(t, true);
  const body = gripRoot.getObjectByName('Flying squirrel body');
  const bones = body.material.uniforms.bones.value;
  let last;
  const steps = [0, 0];
  for (let i = 0; i < 120; i++) {
    const state = gripState('climb', tree, 7 + Math.max(0, i - 35) * 0.051);
    const camera = gripCamera(state.grip);
    camera.rotateY(0.18 * i).rotateX(-1.35);
    camera.updateMatrixWorld();
    step({ ...state, camera, pitch: -1.35, speed: i > 35 ? 3.06 : 0 });
    const planted = [14, 15].map((k) => new Matrix4().multiplyMatrices(body.matrix, bones[k]));
    if (last) {
      for (let j = 0; j < 2; j++) {
        const moved = planted[j].elements.some((x, k) => Math.abs(x - last[j].elements[k]) > 1e-6);
        if (moved) steps[j]++;
        if (i <= 35) assert.ok(!moved);
        if (!hands[j].userData.planted) assert.ok(!moved);
      }
    }
    last = planted;
  }
  assert.ok(steps.every((n) => n > 18));
});

test('looking around leaves both planted grips fixed to the wood, including upside down', (t) => {
  const { step, hands, gripRoot, scene } = setup(t);
  const camera = new PerspectiveCamera(75, 16 / 9, 0.028, 275);
  for (const state of [gripState('climb', tree), gripState('cling', limb(0.21), 12, Math.PI)]) {
    step(state);
    const planted = hands.map(anchor);
    for (let i = 0; i < 60; i++) {
      camera.rotation.set(Math.sin(i * 0.14) * 1.47, i * 0.12, i * 0.08);
      camera.position.copy(state.grip.point).addScaledVector(state.grip.normal, 0.38 + 0.01 * Math.sin(i));
      camera.updateMatrixWorld();
      step({ ...state, camera, pitch: camera.rotation.x, turn: 1 });
      assert.ok(gripRoot.visible);
      assert.ok(scene.children.every((m) => !m.visible));
      assert.ok(hands.every((h) => h.visible && h.userData.planted));
      assert.deepEqual(hands.map(anchor), planted);
    }
  }
});

test('looking down or behind keeps the top of the chest and arm joints below the view', (t) => {
  const { step, hands, gripRoot } = setup(t, true);
  const body = gripRoot.getObjectByName('Flying squirrel body');
  assert.ok(body);
  const eye = new Vector3();
  const segment = new Line3();
  for (const state of [
    gripState('climb', tree),
    gripState('cling', limb(0.38)),
    gripState('cling', limb(0.13), 12, Math.PI),
  ]) {
    const g = state.grip;
    const trunk = state.mode === 'climb';
    const camera = gripCamera(g, trunk ? 4 / 3 : 22 / 9);
    camera.fov = trunk ? 75 : 82;
    camera.updateProjectionMatrix();
    const facing = camera.quaternion.clone();
    const f = camera.projectionMatrix.elements[5];
    for (let i = 0; i < 32; i++) {
      for (const pitch of [-1.47, -1.2, -0.9, -0.45, 0, 0.6, 1.49]) {
        camera.quaternion.copy(facing);
        camera.rotateY((i * Math.PI) / 16).rotateX(pitch);
        camera.updateMatrixWorld();
        step({ ...state, camera, pitch });
        assert.ok(body.visible);
        const { position, joints } = body.geometry.attributes;
        const collar = body.material.uniforms.bones.value[0];
        for (let v = 0; v < position.count && joints.getY(v) === 0; v++) {
          eye
            .fromBufferAttribute(position, v)
            .applyMatrix4(collar)
            .applyMatrix4(body.matrix)
            .applyMatrix4(camera.matrixWorldInverse);
          assert.ok((eye.z - f * eye.y) / Math.hypot(f, 1) > 0.035);
        }
        for (const hand of hands) {
          // Neither segment can pass through the near plane at the eye.
          segment.start.copy(hand.position);
          const u = hand.material.uniforms;
          for (const y of [-6, -13]) {
            const bone = y === -6 ? u.upperArm : u.shoulder;
            segment.end.set(0, y, 0).applyMatrix4(bone.value).applyMatrix4(hand.matrix);
            segment.closestPointToPoint(camera.position, true, eye);
            assert.ok(eye.distanceTo(camera.position) > camera.near + 0.06);
            segment.start.copy(segment.end);
          }
          // Both ends of the last section must clear the bottom of the
          // actual view, including the radius of the fur around the joint.
          for (const y of [-13, -20]) {
            eye
              .set(0, y, 0)
              .applyMatrix4(u.shoulder.value)
              .applyMatrix4(hand.matrix)
              .applyMatrix4(camera.matrixWorldInverse);
            assert.ok((eye.z - f * eye.y) / Math.hypot(f, 1) > 0.075);
          }
        }
      }
    }
  }
});

test('a fork transfers one paw at a time and plants each on its own support', (t) => {
  const { step, hands } = setup(t, true);
  const from = gripState('climb', tree);
  const branch = limb(0.075);
  for (const point of branch.points) {
    point.x += from.grip.point.x;
    point.y += from.grip.point.y + 0.3;
    point.z += from.grip.point.z;
  }
  const to = gripState('cling', branch, 0.3);
  step(from);
  const start = hands.map(anchor);
  step(to);
  const end = hands.map(anchor);
  const mount = { cling: true, limb: branch, startH: 12, along: 0.3, startTheta: 0, angle: 0, lead: 1 };
  function cross(fraction, left, right) {
    mount.fraction = fraction;
    step({ mode: 'climb', grip: gripSurface({ mode: 'climb', tree, h: 12, theta: 0, mount }) });
    assert.deepEqual(
      hands.map((h) => (h.userData.planted ? anchor(h) : null)),
      [left, right]
    );
  }
  cross(0, ...start);
  // The right wrist changes surface halfway through its reach. A change
  // in support radius must not make it jump or flip at that instant.
  cross(0.2674, start[0], null);
  const wrist = hands[1].position.clone();
  const facing = hands[1].quaternion.clone();
  cross(0.2676, start[0], null);
  assert.ok(wrist.distanceTo(hands[1].position) < 0.002);
  assert.ok(facing.angleTo(hands[1].quaternion) < 0.01);
  cross(0.5, start[0], end[1]);
  cross(0.74, null, end[1]);
  cross(1, ...end);
});

test('each keratin tip bites the surface, even on a twig or near a branch end', (t) => {
  const { step, hands } = setup(t);
  const p = new Vector3();
  for (const state of [
    gripState('climb', tree, 6, 0.45),
    gripState('cling', limb(0.42), 25.87),
    gripState('cling', limb(0.16), 8, Math.PI / 2, -1),
    gripState('cling', limb(0.088), 4, Math.PI),
    gripState('cling', limb(0.037), 0.13, -1.7, -1),
  ]) {
    step(state);
    for (const hand of hands) {
      const { position, joints } = hand.geometry.attributes;
      const bones = hand.material.uniforms.bones.value;
      const depths = Array(4).fill(Infinity);
      for (let i = 0; i < position.count; i++) {
        if (joints.getW(i) !== 2) continue;
        const bone = joints.getY(i);
        p.fromBufferAttribute(position, i).applyMatrix4(bones[bone]).applyMatrix4(hand.matrix);
        let distance;
        if (state.mode === 'climb') {
          const tr = trunkAt(tree, p.y);
          distance = Math.hypot(p.x - tr.x, p.z - tr.z) - tr.r;
        } else {
          distance = Math.hypot(p.x, p.y) - state.grip.radius;
          assert.ok(p.z <= 0 && p.z >= -26);
        }
        const finger = (bone - 4) / 3;
        depths[finger] = Math.min(depths[finger], distance);
      }
      assert.ok(
        depths.every((d) => d < -0.001 && d > -0.012),
        'claw depths ' + depths.join(', ')
      );
    }
  }
});

test('climbing and circling alternate reaches with one planted paw at all times', (t) => {
  const { step, hands } = setup(t, true);
  for (const [mode, owner, speed, orbit, dt] of [
    ['climb', tree, 6.65, 0, 1 / 60],
    ['climb', tree, -7.75, 1, 1 / 30],
    ['cling', limb(0.23), 4.85, 3.48, 1 / 60],
    ['cling', limb(0.12), 0, -3.48, 1 / 30],
  ]) {
    const moves = [0, 0],
      previous = [null, null];
    let last;
    for (let i = 0; i <= Math.round(1 / dt); i++) {
      last = gripState(mode, owner, 12 + speed * dt * i, orbit * dt * i);
      step({ ...last, speed: Math.abs(speed), dt });
      assert.ok(hands.some((h) => h.userData.planted));
      for (const [index, hand] of hands.entries()) {
        assert.ok(anchor(hand).every(Number.isFinite));
        if (hand.userData.planted) {
          if (previous[index]) assert.deepEqual(anchor(hand), previous[index]);
          previous[index] = anchor(hand);
        } else {
          moves[index]++;
          previous[index] = null;
        }
      }
    }
    assert.ok(moves.every((x) => x >= 2));
    step(last, 30);
    assert.ok(hands.every((h) => h.userData.planted));
  }
});

test('one paw holds the tree during caching, then both return to bark and release cleanly', (t) => {
  const { step, left, right, hands, gripRoot } = setup(t);
  const state = gripState('climb', tree);
  step(state);
  const grip = anchor(hands[0]);
  step({ ...state, dig: 0.5, stashPose: { x: 0.08, lift: 1, push: 0.24 } });
  assert.deepEqual(anchor(hands[0]), grip);
  assert.deepEqual(
    [left, right, ...hands].map((m) => m.visible),
    [false, true, true, false]
  );
  step(state);
  assert.deepEqual(
    [left, right, ...hands].map((m) => m.visible),
    [false, false, true, true]
  );
  step({ mode: 'ground', time: 0 });
  assert.equal(gripRoot.visible, false);
  assert.ok(left.visible && right.visible);
});

test('both gliding wings unfold and fold, including on a run restart', (t) => {
  const { step, wings } = setup(t);
  step({ mode: 'ground' });
  assert.ok(wings.every((w) => !w.visible));
  step({ mode: 'glide', speed: 14, vy: -3.5 }, 30);
  assert.ok(wings.every((w) => w.visible && w.material.uniforms.spread.value > 0.95));
  step({ mode: 'air' }, 30);
  assert.ok(wings.every((w) => !w.visible));
  step({ mode: 'glide', speed: 13 }, 30);
  step({ mode: 'branch', time: 0 });
  assert.ok(wings.every((w) => !w.visible));
});

test('all generated buffers are valid and both detail levels stay in budget', (t) => {
  for (const lowDetail of [false, true]) {
    const { scene, gripRoot, step } = setup(t, lowDetail);
    const camera = new PerspectiveCamera(75, 16 / 9, 0.028, 275);
    const validated = new Set();
    const meshes = [...scene.children];
    gripRoot.traverse((m) => {
      if (m.isMesh) meshes.push(m);
    });
    for (const mesh of meshes) {
      const g = mesh.geometry;
      if (validated.has(g)) continue;
      validated.add(g);
      for (const attr of Object.values(g.attributes)) {
        assert.equal(attr.count, g.attributes.position.count);
        assert.ok(attr.array.every(Number.isFinite));
      }
      assert.ok(g.index.array.every((i) => i < g.attributes.position.count));
    }
    for (const mode of ['ground', 'branch', 'air', 'climb', 'cling', 'glide']) {
      step(
        { mode, camera, speed: 7, vy: 3, grip: gripState(mode, mode === 'climb' ? tree : limb(0.25)).grip },
        45
      );
      const visible = scene.children.filter((m) => m.visible);
      gripRoot.traverseVisible((m) => {
        if (m.isMesh) visible.push(m);
      });
      const tris = visible.reduce(
        (n, m) => n + Math.min(m.geometry.index.count, m.geometry.drawRange.count) / 3,
        0
      );
      assert.ok(visible.length <= 5);
      assert.ok(tris > 0 && tris <= (lowDetail ? 22000 : 45000), mode + ' triangles ' + tris);
    }
  }
});

test('banked glides leave the center clear from 4:3 to 22:9', (t) => {
  const { step, left, right, camera } = setup(t);
  const start = new Vector3(),
    end = new Vector3();
  for (const aspect of [4 / 3, 16 / 9, 22 / 9]) {
    for (const turn of [-1, 1]) {
      step({ mode: 'glide', speed: 17, vy: -8, pitch: -1.38, turn, strafe: turn, aspect }, 50);
      for (const hand of [left, right]) {
        const { position, joints, strand } = hand.geometry.attributes;
        const bones = hand.material.uniforms.bones.value;
        for (let i = 0; i < position.count; i++) {
          if (strand.getW(i) !== 0) continue;
          start.fromBufferAttribute(position, i);
          end.copy(start).applyMatrix4(bones[joints.getY(i)]);
          start.applyMatrix4(bones[joints.getX(i)]).lerp(end, joints.getZ(i)).project(camera);
          if (start.y < -1) continue;
          assert.ok(start.y < -0.04);
          assert.ok(start.x > 0.1 || start.y < -0.8);
        }
      }
    }
  }
});
