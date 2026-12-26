import * as THREE from './three.module.min.js';
import { OrbitControls } from './OrbitControls.js';

const host = document.querySelector('#canvas-host');
const stage = document.querySelector('#stage');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x081619);
scene.fog = new THREE.FogExp2(0x081619, 0.035);

const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
camera.position.set(0.1, 3.45, 8.25);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(1, 1, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.domElement.setAttribute('aria-label', 'Three-dimensional interactive red shore crab');
host.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.enablePan = false;
controls.minDistance = 4.9;
controls.maxDistance = 11.5;
controls.minPolarAngle = 0.52;
controls.maxPolarAngle = 1.49;
controls.target.set(0, 1.03, 0.08);
controls.update();

const shellMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xc94f42,
  roughness: 0.34,
  metalness: 0.02,
  clearcoat: 0.25,
  clearcoatRoughness: 0.21,
});
const shellLightMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xe87559,
  roughness: 0.31,
  metalness: 0.01,
  clearcoat: 0.24,
  clearcoatRoughness: 0.18,
});
const shellDarkMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x8e3035,
  roughness: 0.45,
  metalness: 0.02,
  clearcoat: 0.12,
});
const shellShadowMaterial = new THREE.MeshStandardMaterial({ color: 0x6d2830, roughness: 0.56 });
const jointMaterial = new THREE.MeshStandardMaterial({ color: 0x7e2c32, roughness: 0.48 });
const eyeStalkMaterial = new THREE.MeshStandardMaterial({ color: 0xdc694f, roughness: 0.4 });
const eyeMaterial = new THREE.MeshPhysicalMaterial({ color: 0x101718, roughness: 0.12, metalness: 0.08, clearcoat: 0.9, clearcoatRoughness: 0.08 });
const eyeHighlightMaterial = new THREE.MeshBasicMaterial({ color: 0xfff6df });
const ridgeMaterial = new THREE.MeshStandardMaterial({ color: 0x772b31, roughness: 0.5 });
const legMaterial = new THREE.MeshPhysicalMaterial({ color: 0xb93f3c, roughness: 0.41, metalness: 0.01, clearcoat: 0.16 });
const legLightMaterial = new THREE.MeshStandardMaterial({ color: 0xd75c48, roughness: 0.43 });
const footMaterial = new THREE.MeshStandardMaterial({ color: 0x672c33, roughness: 0.64 });
const antennaMaterial = new THREE.MeshStandardMaterial({ color: 0xf18a69, roughness: 0.37 });
const floorMaterial = new THREE.MeshStandardMaterial({ color: 0x0b2225, roughness: 0.86, metalness: 0.03 });

const crab = new THREE.Group();
crab.position.y = 0.075;
crab.rotation.y = -0.105;
scene.add(crab);

function sphere(name, radius, scale, position, material, segments = 32) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, segments, Math.max(12, Math.round(segments * 0.55))), material);
  mesh.name = name;
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function cylinderBetween(name, start, end, radius, material, radialSegments = 12) {
  const a = new THREE.Vector3(...start);
  const b = new THREE.Vector3(...end);
  const direction = b.clone().sub(a);
  const length = direction.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.94, radius, length, radialSegments, 1), material);
  mesh.name = name;
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function tube(name, points, radius, material, tubularSegments = 18, radialSegments = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false), material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function torus(name, radius, tubeRadius, scale, position, material, rotation = [Math.PI / 2, 0, 0]) {
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tubeRadius, 10, 64), material);
  mesh.name = name;
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function addShell() {
  const underside = sphere('soft underside', 1, [1.46, 0.49, 0.96], [0, 0.93, -0.02], shellDarkMaterial, 48);
  crab.add(underside);

  const rearPlate = sphere('rear carapace plate', 1, [1.56, 0.51, 0.93], [0, 1.22, -0.18], shellShadowMaterial, 48);
  crab.add(rearPlate);

  const carapace = sphere('faceted carapace', 1, [1.71, 0.7, 1.17], [0, 1.34, 0.05], shellMaterial, 56);
  crab.add(carapace);
  crab.add(torus('carapace edge rim', 1, 0.044, [1.57, 1.09, 1], [0, 1.16, 0.08], shellDarkMaterial));

  const cheekL = sphere('left cheek', 1, [0.61, 0.31, 0.52], [-1.25, 1.19, 0.49], shellDarkMaterial, 32);
  const cheekR = cheekL.clone();
  cheekR.name = 'right cheek';
  cheekR.position.x = 1.25;
  crab.add(cheekL, cheekR);

  const ridgePaths = [
    [[-1.22, 1.43, 0.43], [-0.86, 1.62, 0.77], [-0.37, 1.77, 0.83]],
    [[1.22, 1.43, 0.43], [0.86, 1.62, 0.77], [0.37, 1.77, 0.83]],
    [[-0.84, 1.49, -0.62], [-0.42, 1.68, -0.82], [0, 1.76, -0.85]],
    [[0.84, 1.49, -0.62], [0.42, 1.68, -0.82], [0, 1.76, -0.85]],
  ];
  ridgePaths.forEach((path, index) => crab.add(tube(`shell ridge ${index + 1}`, path, 0.018, ridgeMaterial, 18, 6)));

  const spots = [
    [-1.02, 0.08, 0.062], [-0.75, 0.58, 0.043], [-0.48, -0.4, 0.048], [-0.2, 0.42, 0.035],
    [1.02, 0.08, 0.062], [0.75, 0.58, 0.043], [0.48, -0.4, 0.048], [0.2, 0.42, 0.035],
    [-0.03, -0.59, 0.052], [0.03, 0.65, 0.038],
  ];
  spots.forEach(([x, z, size], index) => {
    const surfaceY = 1.91 - 0.24 * (x * x) - 0.13 * (z * z);
    const spot = sphere(`shell pore ${index + 1}`, 1, [size * 1.25, size * 0.42, size], [x, surfaceY, z], shellLightMaterial, 14);
    crab.add(spot);
  });
}

function addWalkingLeg(side, index, details) {
  const group = new THREE.Group();
  group.name = `${side < 0 ? 'left' : 'right'} walking leg ${index + 1}`;

  const anchor = [side * details.anchor[0], details.anchor[1], details.anchor[2]];
  const knee = [side * details.knee[0], details.knee[1], details.knee[2]];
  const ankle = [side * details.ankle[0], details.ankle[1], details.ankle[2]];
  const toe = [side * details.toe[0], details.toe[1], details.toe[2]];

  group.add(cylinderBetween('upper leg', anchor, knee, details.upperRadius, legMaterial, 12));
  group.add(cylinderBetween('lower leg', knee, ankle, details.lowerRadius, legLightMaterial, 12));
  group.add(cylinderBetween('tarsus', ankle, toe, details.tarsusRadius, legMaterial, 10));
  group.add(sphere('anchor joint', 1, [details.upperRadius * 1.24, details.upperRadius * 1.24, details.upperRadius * 1.24], anchor, jointMaterial, 16));
  group.add(sphere('knee joint', 1, [details.lowerRadius * 1.4, details.lowerRadius * 1.4, details.lowerRadius * 1.4], knee, jointMaterial, 16));
  group.add(sphere('ankle joint', 1, [details.tarsusRadius * 1.5, details.tarsusRadius * 1.5, details.tarsusRadius * 1.5], ankle, shellDarkMaterial, 14));
  group.add(sphere('foot pad', 1, [0.18, 0.04, 0.095], [toe[0] + side * 0.08, toe[1] - 0.02, toe[2] + 0.02], footMaterial, 16));
  group.userData.phase = index * 0.62 + (side < 0 ? 0.25 : 0);
  crab.add(group);
}

function addLegs() {
  const legs = [
    { anchor: [1.03, 1.09, 0.39], knee: [1.72, 0.81, 0.9], ankle: [2.12, 0.35, 1.12], toe: [2.47, 0.16, 1.28], upperRadius: 0.145, lowerRadius: 0.105, tarsusRadius: 0.06 },
    { anchor: [1.31, 1.02, 0.1], knee: [2.02, 0.67, 0.38], ankle: [2.42, 0.3, 0.52], toe: [2.8, 0.14, 0.65], upperRadius: 0.14, lowerRadius: 0.095, tarsusRadius: 0.055 },
    { anchor: [1.39, 0.98, -0.24], knee: [2.1, 0.58, -0.3], ankle: [2.5, 0.27, -0.47], toe: [2.88, 0.13, -0.57], upperRadius: 0.13, lowerRadius: 0.09, tarsusRadius: 0.05 },
    { anchor: [1.2, 0.93, -0.55], knee: [1.86, 0.55, -0.9], ankle: [2.21, 0.28, -1.18], toe: [2.57, 0.13, -1.38], upperRadius: 0.125, lowerRadius: 0.085, tarsusRadius: 0.047 },
  ];
  [-1, 1].forEach((side) => legs.forEach((details, index) => addWalkingLeg(side, index, details)));
}

function addClaw(side) {
  const group = new THREE.Group();
  group.name = `${side < 0 ? 'left' : 'right'} cheliped`;
  const base = [side * 1.02, 1.18, 0.57];
  const elbow = [side * 1.65, 0.86, 0.9];
  const wrist = [side * 2.08, 0.71, 1.2];
  const palm = [side * 2.48, 0.72, 1.43];
  group.add(cylinderBetween('cheliped upper arm', base, elbow, 0.19, shellMaterial, 14));
  group.add(cylinderBetween('cheliped forearm', elbow, wrist, 0.15, shellLightMaterial, 14));
  group.add(sphere('elbow socket', 1, [0.2, 0.2, 0.2], elbow, jointMaterial, 18));
  group.add(sphere('claw palm', 1, [0.45, 0.34, 0.53], palm, shellLightMaterial, 32));

  const upperBase = [side * 2.49, 0.84, 1.68];
  const upperMid = [side * 2.55, 1.08, 1.93];
  const upperTip = [side * 2.49, 1.22, 2.14];
  const lowerBase = [side * 2.5, 0.6, 1.7];
  const lowerMid = [side * 2.58, 0.42, 1.95];
  const lowerTip = [side * 2.53, 0.36, 2.14];
  group.add(tube('upper pincer finger', [upperBase, upperMid, upperTip], 0.13, shellMaterial, 20, 10));
  group.add(tube('lower pincer finger', [lowerBase, lowerMid, lowerTip], 0.12, shellMaterial, 20, 10));
  group.add(sphere('upper finger tip', 1, [0.14, 0.14, 0.14], upperTip, shellDarkMaterial, 16));
  group.add(sphere('lower finger tip', 1, [0.13, 0.13, 0.13], lowerTip, shellDarkMaterial, 16));
  group.add(torus('palm seam', 0.43, 0.015, [0.9, 0.8, 1], [palm[0], palm[1], palm[2] + 0.04], ridgeMaterial, [Math.PI / 2, 0, 0]));
  group.userData.phase = side * 0.4;
  crab.add(group);
}

function addFace() {
  [-1, 1].forEach((side) => {
    const base = [side * 0.37, 1.73, 0.68];
    const top = [side * 0.43, 2.08, 0.91];
    crab.add(cylinderBetween('eye stalk', base, top, 0.065, eyeStalkMaterial, 12));
    crab.add(sphere('eye socket', 1, [0.105, 0.105, 0.105], top, shellDarkMaterial, 18));
    const eye = sphere('glossy eye', 0.13, [1, 1, 0.84], [top[0], top[1] + 0.02, top[2] + 0.07], eyeMaterial, 24);
    crab.add(eye);
    crab.add(sphere('eye catchlight', 1, [0.026, 0.026, 0.026], [top[0] - side * 0.03, top[1] + 0.08, top[2] + 0.16], eyeHighlightMaterial, 12));

    const antennaBase = [side * 0.2, 1.51, 0.91];
    const antennaMid = [side * 0.56, 1.66, 1.3];
    const antennaTip = [side * 0.91, 1.69, 1.63];
    crab.add(tube('feeler', [antennaBase, antennaMid, antennaTip], 0.015, antennaMaterial, 22, 6));
    crab.add(sphere('feeler tip', 1, [0.031, 0.031, 0.031], antennaTip, antennaMaterial, 10));
  });

  crab.add(sphere('mouth shadow', 1, [0.24, 0.12, 0.12], [0, 1.1, 0.96], eyeMaterial, 20));
  [-1, 1].forEach((side) => {
    const mandible = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.28, 8), shellLightMaterial);
    mandible.name = 'mandible';
    mandible.position.set(side * 0.16, 1.11, 1.01);
    mandible.rotation.set(Math.PI / 2, side * 0.45, side * 0.34);
    mandible.castShadow = true;
    crab.add(mandible);
  });
}

function addEnvironment() {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), floorMaterial);
  floor.name = 'studio floor';
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.015;
  floor.receiveShadow = true;
  scene.add(floor);

  const gridMaterial = new THREE.LineBasicMaterial({ color: 0x275052, transparent: true, opacity: 0.27 });
  for (let i = -10; i <= 10; i += 1) {
    const across = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-11, 0.002, i), new THREE.Vector3(11, 0.002, i)]);
    const depth = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(i, 0.002, -11), new THREE.Vector3(i, 0.002, 11)]);
    scene.add(new THREE.Line(across, gridMaterial), new THREE.Line(depth, gridMaterial));
  }
  const ringMaterial = new THREE.MeshBasicMaterial({ color: 0x5ca39a, transparent: true, opacity: 0.18, side: THREE.DoubleSide });
  const specimenRing = new THREE.Mesh(new THREE.RingGeometry(3.18, 3.2, 96), ringMaterial);
  specimenRing.name = 'specimen halo';
  specimenRing.rotation.x = -Math.PI / 2;
  specimenRing.position.y = 0.006;
  scene.add(specimenRing);

  const halo = new THREE.Mesh(new THREE.RingGeometry(4.05, 4.07, 96), new THREE.MeshBasicMaterial({ color: 0x285657, transparent: true, opacity: 0.13, side: THREE.DoubleSide }));
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.005;
  scene.add(halo);
}

function addLighting() {
  scene.add(new THREE.HemisphereLight(0xa6d7ce, 0x071114, 1.85));

  const key = new THREE.DirectionalLight(0xffd8c1, 3.25);
  key.position.set(-4.5, 7.5, 5.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -5;
  key.shadow.camera.right = 5;
  key.shadow.camera.top = 6;
  key.shadow.camera.bottom = -3;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 20;
  key.shadow.bias = -0.00025;
  scene.add(key);

  const warmRim = new THREE.PointLight(0xff5d49, 24, 11, 2);
  warmRim.position.set(-4.5, 3.4, -3.2);
  scene.add(warmRim);

  const coolFill = new THREE.PointLight(0x4bc9bf, 17, 10, 2);
  coolFill.position.set(4.5, 2.3, 3.8);
  scene.add(coolFill);
}

addEnvironment();
addLighting();
addShell();
addLegs();
addClaw(-1);
addClaw(1);
addFace();

const motionToggle = document.querySelector('#motion-toggle');
const resetButton = document.querySelector('#reset-view');
let moving = true;
const clock = new THREE.Clock();
const homePosition = new THREE.Vector3(0.1, 3.45, 8.25);
const homeTarget = new THREE.Vector3(0, 1.03, 0.08);

motionToggle.addEventListener('click', () => {
  moving = !moving;
  motionToggle.classList.toggle('active', moving);
  motionToggle.querySelector('.button-icon').textContent = moving ? 'Ⅱ' : '▶';
  motionToggle.querySelector('span:last-child').textContent = moving ? 'Pause motion' : 'Resume motion';
});

resetButton.addEventListener('click', () => {
  camera.position.copy(homePosition);
  controls.target.copy(homeTarget);
  controls.update();
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'Space' && event.target === document.body) {
    event.preventDefault();
    motionToggle.click();
  }
});

function resize() {
  const width = Math.max(1, host.clientWidth);
  const height = Math.max(1, host.clientHeight);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

const resizeObserver = new ResizeObserver(resize);
resizeObserver.observe(stage);
resize();

function render() {
  requestAnimationFrame(render);
  const elapsed = clock.getElapsedTime();
  if (moving) {
    crab.position.y = 0.075 + Math.sin(elapsed * 1.55) * 0.018;
    crab.rotation.y = -0.105 + Math.sin(elapsed * 0.44) * 0.018;
  }
  controls.update();
  renderer.render(scene, camera);
}

render();
