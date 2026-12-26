import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ----------------------------------------------------------------------------
 * Math and noise helpers
 * -------------------------------------------------------------------------- */

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fade = (t) => t * t * (3 - 2 * t);
const smoothstep = (a, b, x) => fade(clamp((x - a) / (b - a), 0, 1));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function seededRandom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash2 = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const hash3 = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const h = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz);
  const x00 = lerp(h(0, 0, 0), h(1, 0, 0), u);
  const x10 = lerp(h(0, 1, 0), h(1, 1, 0), u);
  const x01 = lerp(h(0, 0, 1), h(1, 0, 1), u);
  const x11 = lerp(h(0, 1, 1), h(1, 1, 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

function fbm3(x, y, z, octaves = 4) {
  let sum = 0, amp = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x, y, z);
    total += amp;
    x *= 2.03;
    y *= 2.03;
    z *= 2.03;
    amp *= 0.5;
  }
  return sum / total;
}

// Tileable 2D noise, so canvas textures repeat without visible seams.
function tileNoise(x, y, period) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const u = fade(x - xi), v = fade(y - yi);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
  return lerp(
    lerp(hash2(x0, y0), hash2(x1, y0), u),
    lerp(hash2(x0, y1), hash2(x1, y1), u),
    v
  );
}

function tileFbm(u, v, basePeriod, octaves = 3) {
  let sum = 0, amp = 0.5, total = 0, period = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += amp * tileNoise(u * period, v * period, period);
    total += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / total;
}

/* ----------------------------------------------------------------------------
 * Crab proportions and tuning
 * -------------------------------------------------------------------------- */

const BODY_Y = 0.25;                                        // carapace centre above the sand
const SHELL = { halfWidth: 0.5, halfLength: 0.4, top: 0.22, bottom: 0.12 };
const SEG = { merus: 0.22, carpus: 0.2, propodus: 0.2, dactyl: 0.07 };   // leg segment lengths
const DOWN = { merus: -0.2, carpus: 0.5, propodus: 0.56, dactyl: 1.0 }; // resting angles below horizontal (negative = rising)
const LEG_LAYOUT = [
  { z: 0.16, yaw: -0.45 },
  { z: -0.02, yaw: -0.2 },
  { z: -0.2, yaw: 0.15 },
  { z: -0.4, yaw: 0.45 },
];
const CLAW_CLOSED = -0.42;
const SNAP_TIME = 0.8;
const WALK_RADIUS = 2.4;
const WALK_SPEED = 0.42;
const TURN_SPEED = 2.6;
const SHELL_COLORS = {
  deep: [0.4, 0.11, 0.05],
  mid: [0.76, 0.27, 0.12],
  pale: [0.92, 0.55, 0.33],
  belly: [0.93, 0.8, 0.6],
};

/* ----------------------------------------------------------------------------
 * Renderer, scene, camera, lights
 * -------------------------------------------------------------------------- */

const canvas = document.querySelector('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const horizon = new THREE.Color('#e9d2a6');
scene.background = horizon;
scene.fog = new THREE.Fog(horizon, 9, 26);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();
scene.environmentIntensity = 0.85;

const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 60);
camera.position.set(1.85, 1.25, 2.55);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0.22, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.enablePan = false;
controls.minDistance = 1.3;
controls.maxDistance = 6;
controls.maxPolarAngle = Math.PI * 0.49;
controls.update();

scene.add(new THREE.HemisphereLight('#fff4e2', '#b98d5c', 0.7));

const key = new THREE.DirectionalLight('#fff0d8', 2.4);
key.position.set(2.4, 4.2, 2.6);
key.target.position.set(0, 0.2, 0);
scene.add(key.target);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -2.6;
key.shadow.camera.right = 2.6;
key.shadow.camera.top = 2.6;
key.shadow.camera.bottom = -2.6;
key.shadow.camera.near = 0.5;
key.shadow.camera.far = 14;
key.shadow.camera.updateProjectionMatrix();
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.02;
key.shadow.radius = 3;
scene.add(key);

const rim = new THREE.DirectionalLight('#ffe0bd', 0.9);
rim.position.set(-3, 2.2, -3.2);
scene.add(rim);

/* ----------------------------------------------------------------------------
 * Sand, pebbles, contact shadow, walk marker
 * -------------------------------------------------------------------------- */

function makeSandCanvases(size = 512) {
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colorCanvas.width = colorCanvas.height = size;
  bumpCanvas.width = bumpCanvas.height = size;
  const colorData = colorCanvas.getContext('2d').createImageData(size, size);
  const bumpData = bumpCanvas.getContext('2d').createImageData(size, size);

  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size, v = j / size;
      const patch = tileFbm(u, v, 4, 3);                 // soft light and dark patches
      const grain = hash2(i + 0.5, j + 0.5);            // per-pixel grain
      const k = 0.86 + 0.14 * patch + 0.08 * (grain - 0.5);
      const p = (j * size + i) * 4;
      colorData.data[p] = 224 * k;
      colorData.data[p + 1] = 188 * k;
      colorData.data[p + 2] = 134 * k;
      colorData.data[p + 3] = 255;
      const h = (0.6 * grain + 0.4 * tileFbm(u, v, 32, 2)) * 255;
      bumpData.data[p] = h;
      bumpData.data[p + 1] = h;
      bumpData.data[p + 2] = h;
      bumpData.data[p + 3] = 255;
    }
  }
  colorCanvas.getContext('2d').putImageData(colorData, 0, 0);
  bumpCanvas.getContext('2d').putImageData(bumpData, 0, 0);
  return { color: colorCanvas, bump: bumpCanvas };
}

const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
const sandCanvases = makeSandCanvases();
const sandMap = new THREE.CanvasTexture(sandCanvases.color);
sandMap.colorSpace = THREE.SRGBColorSpace;
const sandBump = new THREE.CanvasTexture(sandCanvases.bump);
for (const tex of [sandMap, sandBump]) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.anisotropy = maxAnisotropy;
}

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 60),
  new THREE.MeshStandardMaterial({ map: sandMap, bumpMap: sandBump, bumpScale: 1.5, roughness: 0.96 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

function makePebbleGeometry(seed) {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const r = 0.78 + 0.45 * fbm3(v.x * 2.2 + seed, v.y * 2.2 - seed, v.z * 2.2, 3);
    pos.setXYZ(i, v.x * r, v.y * r * 0.6, v.z * r);
  }
  geo.computeVertexNormals();
  return geo;
}

const pebbleMaterials = ['#6f6052', '#8e7c69', '#5b4d42', '#a99a86', '#4f463f'].map(
  (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true })
);
const pebbleRandom = seededRandom(7);
for (let i = 0; i < 90; i++) {
  const angle = pebbleRandom() * Math.PI * 2;
  const dist = 0.85 + Math.sqrt(pebbleRandom()) * 2.8;
  const size = 0.018 + pebbleRandom() ** 2 * 0.06;
  const pebble = new THREE.Mesh(
    makePebbleGeometry(pebbleRandom() * 50),
    pebbleMaterials[i % pebbleMaterials.length]
  );
  pebble.position.set(Math.cos(angle) * dist, size * 0.2, Math.sin(angle) * dist);
  pebble.scale.setScalar(size);
  pebble.rotation.y = pebbleRandom() * Math.PI * 2;
  pebble.castShadow = true;
  pebble.receiveShadow = true;
  scene.add(pebble);
}

// Soft contact shadow that follows the crab across the sand.
const blobCanvas = document.createElement('canvas');
blobCanvas.width = blobCanvas.height = 128;
{
  const g = blobCanvas.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(60, 28, 10, 0.5)');
  grad.addColorStop(0.55, 'rgba(60, 28, 10, 0.22)');
  grad.addColorStop(1, 'rgba(60, 28, 10, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
}
const blob = new THREE.Mesh(
  new THREE.PlaneGeometry(1.7, 1.7),
  new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blobCanvas), transparent: true, depthWrite: false })
);
blob.rotation.x = -Math.PI / 2;
blob.position.y = 0.002;
scene.add(blob);

// Ring that marks where the crab is heading after a click on the sand.
const marker = new THREE.Mesh(
  new THREE.RingGeometry(0.05, 0.066, 48),
  new THREE.MeshBasicMaterial({ color: '#fff6e3', transparent: true, opacity: 0, depthWrite: false })
);
marker.rotation.x = -Math.PI / 2;
marker.position.y = 0.004;
scene.add(marker);
let markerLife = 0;

/* ----------------------------------------------------------------------------
 * Geometry builders
 * -------------------------------------------------------------------------- */

// SphereGeometry duplicates vertices along its seam. Average their normals so
// the carapace shades without a visible crease.
function weldSeamNormals(geo) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const groups = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    const list = groups.get(key);
    if (list) list.push(i);
    else groups.set(key, [i]);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    let nx = 0, ny = 0, nz = 0;
    for (const i of list) {
      nx += nor.getX(i);
      ny += nor.getY(i);
      nz += nor.getZ(i);
    }
    const len = Math.hypot(nx, ny, nz) || 1;
    for (const i of list) nor.setXYZ(i, nx / len, ny / len, nz / len);
  }
  nor.needsUpdate = true;
}

// Carapace: a deformed sphere with a squarer front, a flattened top and
// vertex colours for mottling and a pale underside.
function buildShellGeometry() {
  const geo = new THREE.SphereGeometry(1, 160, 110);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i), uy = pos.getY(i), uz = pos.getZ(i);

    const taper = 1 - 0.2 * uz - 0.06 * uz * uz;           // narrower toward the front
    let x = Math.sign(ux) * Math.pow(Math.abs(ux), 0.8) * SHELL.halfWidth * taper;
    let y = uy >= 0 ? uy * SHELL.top : uy * SHELL.bottom;
    let z = Math.sign(uz) * Math.pow(Math.abs(uz), uz > 0 ? 0.7 : 0.9) * SHELL.halfLength;

    const r = Math.hypot(x, y, z) || 1;                    // organic surface bumps
    const bump = (fbm3(ux * 2.6, uy * 2.6, uz * 2.6) - 0.5) * 0.024;
    x += (x / r) * bump;
    y += (y / r) * bump;
    z += (z / r) * bump;
    pos.setXYZ(i, x, y, z);

    const m = fbm3(ux * 3.2 + 7.1, uy * 3.2 - 2.3, uz * 3.2 + 1.9);
    const s = fbm3(ux * 9.5 - 4.2, uy * 9.5 + 5.1, uz * 9.5 + 0.7, 3);
    let rgb = mix3(SHELL_COLORS.deep, SHELL_COLORS.mid, smoothstep(0.32, 0.7, m));
    rgb = mix3(rgb, SHELL_COLORS.pale, smoothstep(0.64, 0.78, s) * 0.55);
    rgb = mix3(rgb, SHELL_COLORS.belly, smoothstep(-0.1, -0.5, uy));
    c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  weldSeamNormals(geo);
  return geo;
}

// Tapered limb running from the origin to +length along +x or +z.
function segment(length, rStart, rEnd, axis) {
  const geo = new THREE.CylinderGeometry(rEnd, rStart, length, 20, 1, false);
  geo.translate(0, length / 2, 0);
  if (axis === 'x') geo.rotateZ(-Math.PI / 2);
  else geo.rotateX(Math.PI / 2);
  return geo;
}

const joint = (radius, material) => new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 12), material);

// Fine granular relief for the carapace. The noise is tileable, so the seam of
// the sphere's UVs does not show.
function makeShellBumpCanvas(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const h = 0.55 * tileFbm(i / size, j / size, 24, 3) + 0.45 * hash2(i + 0.5, j + 0.5);
      const p = (j * size + i) * 4;
      img.data[p] = h * 255;
      img.data[p + 1] = h * 255;
      img.data[p + 2] = h * 255;
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
const shellBump = new THREE.CanvasTexture(makeShellBumpCanvas());
shellBump.wrapS = THREE.RepeatWrapping;
shellBump.wrapT = THREE.RepeatWrapping;
shellBump.repeat.set(3, 2);

const shellMat = new THREE.MeshPhysicalMaterial({
  vertexColors: true,
  roughness: 0.55,
  clearcoat: 0.25,
  clearcoatRoughness: 0.4,
  bumpMap: shellBump,
  bumpScale: 1.2,
});
const legMat = new THREE.MeshPhysicalMaterial({
  color: '#a8412a', roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35,
});
const clawMat = new THREE.MeshPhysicalMaterial({
  color: '#c9502e', roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.25,
});
const tipMat = new THREE.MeshPhysicalMaterial({ color: '#3a1d12', roughness: 0.55, clearcoat: 0.2 });
const eyeMat = new THREE.MeshPhysicalMaterial({
  color: '#120d0b', roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05,
});
const bellyMat = new THREE.MeshPhysicalMaterial({ color: '#e7c08f', roughness: 0.6 });
const mouthMat = new THREE.MeshPhysicalMaterial({ color: '#8d4327', roughness: 0.6 });
const antennaMat = new THREE.MeshStandardMaterial({ color: '#d9764a', roughness: 0.5 });

const TOOTH_UP = new THREE.ConeGeometry(0.009, 0.024, 6);
const TOOTH_DOWN = TOOTH_UP.clone().rotateX(Math.PI);

/* ----------------------------------------------------------------------------
 * Crab assembly
 * -------------------------------------------------------------------------- */

const crab = new THREE.Group();          // position on the sand and heading
const body = new THREE.Group();          // carapace, bobs up and down
body.position.y = BODY_Y;
crab.add(body);

body.add(new THREE.Mesh(buildShellGeometry(), shellMat));

// Rostrum, the small spike between the eyes.
const rostrum = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.13, 14).rotateX(Math.PI / 2), legMat);
rostrum.position.set(0, 0.035, 0.38);
rostrum.rotation.x = -0.12;
body.add(rostrum);

// Lateral spines, mirrored for the other side.
const spineGeo = new THREE.ConeGeometry(0.028, 0.085, 12).rotateZ(-Math.PI / 2);
const spines = new THREE.Group();
for (const [z, yaw] of [[0.2, -0.35], [-0.08, 0.2]]) {
  const spine = new THREE.Mesh(spineGeo, legMat);
  spine.position.set(0.47, -0.035, z);
  spine.rotation.y = yaw;
  spines.add(spine);
}
body.add(spines);
const mirroredSpines = spines.clone();
mirroredSpines.scale.x = -1;
body.add(mirroredSpines);

// Mouthparts and folded abdomen underneath.
const mouth = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), mouthMat);
mouth.scale.set(0.11, 0.04, 0.08);
mouth.position.set(0, -0.09, 0.3);
body.add(mouth);

const abdomen = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), bellyMat);
abdomen.scale.set(0.16, 0.035, 0.18);
abdomen.position.set(0, -0.095, -0.12);
body.add(abdomen);

// Eyes on stalks.
const stalkGeo = new THREE.CylinderGeometry(0.026, 0.034, 0.13, 18).translate(0, 0.065, 0);
const eyeGeo = new THREE.SphereGeometry(0.04, 36, 24);
const eyes = [-1, 1].map((side) => {
  const pivot = new THREE.Group();
  pivot.position.set(0.15 * side, 0.09, 0.3);
  const eye = new THREE.Mesh(eyeGeo, eyeMat);
  eye.position.y = 0.14;
  pivot.add(new THREE.Mesh(stalkGeo, legMat), eye);
  body.add(pivot);
  return pivot;
});

// Antennae.
const antennaGeo = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.05, 0.03),
    new THREE.Vector3(0, 0.12, 0.07),
    new THREE.Vector3(0, 0.2, 0.09),
  ]),
  24, 0.01, 8, false
);
const antennae = [-1, 1].map((side) => {
  const pivot = new THREE.Group();
  pivot.position.set(0.05 * side, 0.09, 0.36);
  pivot.add(new THREE.Mesh(antennaGeo, antennaMat));
  body.add(pivot);
  return pivot;
});

// Chelipeds: a jointed arm, a palm and a hinged moving finger.
function buildClaw(phase) {
  const root = new THREE.Group();
  const shoulder = new THREE.Group();
  shoulder.position.set(0.27, -0.01, 0.33);
  shoulder.rotation.set(-0.35, 0.35, 0, 'YXZ');
  root.add(shoulder);
  shoulder.add(new THREE.Mesh(segment(0.16, 0.07, 0.055, 'z'), clawMat), joint(0.07, clawMat));

  const elbow = new THREE.Group();
  elbow.position.set(0, 0, 0.16);
  elbow.rotation.x = 0.75;
  shoulder.add(elbow);
  elbow.add(joint(0.055, clawMat), new THREE.Mesh(segment(0.14, 0.055, 0.045, 'z'), clawMat));

  const wrist = new THREE.Group();
  wrist.position.set(0, 0, 0.14);
  wrist.rotation.x = -0.2;
  elbow.add(wrist);
  wrist.add(joint(0.045, clawMat));

  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), clawMat);
  palm.scale.set(0.11, 0.07, 0.14);
  palm.position.z = 0.14;
  wrist.add(palm);

  const fixedFinger = new THREE.Mesh(segment(0.17, 0.03, 0.01, 'z'), clawMat);
  fixedFinger.position.set(0, 0.04, 0.17);
  wrist.add(fixedFinger);
  for (const z of [0.25, 0.28, 0.31]) {
    const tooth = new THREE.Mesh(TOOTH_DOWN, clawMat);
    tooth.position.set(0, 0.012, z);
    wrist.add(tooth);
  }

  const dactylJoint = new THREE.Group();   // the moving finger hinges here
  dactylJoint.position.set(0, -0.035, 0.17);
  dactylJoint.rotation.x = 0.22;
  wrist.add(dactylJoint);
  dactylJoint.add(new THREE.Mesh(segment(0.17, 0.028, 0.008, 'z'), clawMat));
  for (const z of [0.1, 0.14]) {
    const tooth = new THREE.Mesh(TOOTH_UP, clawMat);
    tooth.position.set(0, 0.024, z);
    dactylJoint.add(tooth);
  }
  return { root, shoulder, elbow, dactylJoint, phase };
}

const claws = [buildClaw(0), buildClaw(1.7)];
claws[0].root.scale.setScalar(1.12);      // one claw slightly bigger
claws[1].root.scale.set(-1, 1, 1);        // mirrored for the other side
for (const claw of claws) body.add(claw.root);

// Walking legs: hip, knee, ankle and a pointed tip, four pairs per side.
function buildLeg(z, yaw, phase) {
  const hip = new THREE.Group();
  hip.position.set(0.36, -0.03, z);
  hip.rotation.set(0, yaw, -DOWN.merus);
  hip.add(new THREE.Mesh(segment(SEG.merus, 0.058, 0.042, 'x'), legMat), joint(0.058, legMat));

  const knee = new THREE.Group();
  knee.position.set(SEG.merus, 0, 0);
  knee.rotation.z = DOWN.merus - DOWN.carpus;
  hip.add(knee);
  knee.add(joint(0.042, legMat), new THREE.Mesh(segment(SEG.carpus, 0.042, 0.032, 'x'), legMat));

  const ankle = new THREE.Group();
  ankle.position.set(SEG.carpus, 0, 0);
  ankle.rotation.z = DOWN.carpus - DOWN.propodus;
  knee.add(ankle);
  ankle.add(joint(0.032, legMat), new THREE.Mesh(segment(SEG.propodus, 0.032, 0.02, 'x'), legMat));

  const tip = new THREE.Group();
  tip.position.set(SEG.propodus, 0, 0);
  tip.rotation.z = DOWN.propodus - DOWN.dactyl;
  ankle.add(tip);
  tip.add(joint(0.02, legMat), new THREE.Mesh(segment(SEG.dactyl, 0.018, 0.002, 'x'), tipMat));

  return {
    hip,
    knee,
    ankle,
    yaw,
    phase,
    restKnee: DOWN.merus - DOWN.carpus,
    restAnkle: DOWN.carpus - DOWN.propodus,
  };
}

const legs = [];
for (const side of [1, -1]) {
  const group = new THREE.Group();
  if (side < 0) group.scale.x = -1;       // left side mirrors the right
  body.add(group);
  LEG_LAYOUT.forEach((spec, i) => {
    // Alternating gait: diagonal legs move together, the two sides are offset.
    const phase = (i % 2) * Math.PI + (side < 0 ? Math.PI : 0);
    const leg = buildLeg(spec.z, spec.yaw, phase);
    group.add(leg.hip);
    legs.push(leg);
  });
}

crab.traverse((object) => {
  if (object.isMesh) {
    object.castShadow = true;
    object.receiveShadow = true;
  }
});
scene.add(crab);

/* ----------------------------------------------------------------------------
 * Animation
 * -------------------------------------------------------------------------- */

function animateLeg(leg, t, gait, gaitPhase) {
  const p = gaitPhase + leg.phase;
  const swing = Math.sin(p) * 0.2 * gait;
  const lift = Math.pow(Math.max(0, Math.cos(p)), 0.8) * gait;
  const idle = Math.sin(t * 1.3 + leg.phase) * 0.01 * (1 - gait);
  leg.hip.rotation.y = leg.yaw + swing + idle;
  leg.knee.rotation.z = leg.restKnee + lift * 0.42;
  leg.ankle.rotation.z = leg.restAnkle - lift * 0.3;
}

// Claw snap: close fast, hold, then reopen smoothly. u runs from 0 to 1.
function snapAngle(u, idleOpen) {
  if (u < 0.12) return lerp(idleOpen, CLAW_CLOSED, u / 0.12);
  if (u < 0.35) return CLAW_CLOSED;
  return lerp(CLAW_CLOSED, idleOpen, smoothstep(0.35, 1, u));
}

let snapClock = -1;                       // seconds into a snap, or -1 when idle
let autoSnapIn = 4 + Math.random() * 4;
function triggerSnap() {
  snapClock = 0;
}

let walkTarget = null;
let gait = 0;
let gaitPhase = 0;

const lookWorld = new THREE.Vector3();
const lookLocal = new THREE.Vector3();
const forwardPoint = new THREE.Vector3();
const eyePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.45);
let pointerLooked = false;

function updateCrab(dt) {
  // Scuttle toward the clicked spot, turning first when needed.
  let alignment = 0;
  if (walkTarget) {
    const dx = walkTarget.x - crab.position.x;
    const dz = walkTarget.z - crab.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.03) {
      walkTarget = null;
    } else {
      const diff = wrapAngle(Math.atan2(dx, dz) - crab.rotation.y);
      crab.rotation.y = wrapAngle(crab.rotation.y + clamp(diff, -TURN_SPEED * dt, TURN_SPEED * dt));
      alignment = clamp(Math.cos(diff), 0, 1);
      const step = Math.min(dist, WALK_SPEED * dt * alignment);
      crab.position.x += Math.sin(crab.rotation.y) * step;
      crab.position.z += Math.cos(crab.rotation.y) * step;
    }
  }
  const gaitGoal = walkTarget ? Math.max(0.3, alignment) : 0;
  gait = lerp(gait, gaitGoal, 1 - Math.exp(-dt * 6));
  gaitPhase += dt * 9.5 * gait;
  return alignment;
}

function update(dt, t) {
  updateCrab(dt);
  body.position.y = BODY_Y + 0.004 * Math.sin(t * 1.6) + 0.006 * gait * Math.abs(Math.sin(gaitPhase));
  for (const leg of legs) animateLeg(leg, t, gait, gaitPhase);

  autoSnapIn -= dt;
  if (autoSnapIn <= 0) {
    triggerSnap();
    autoSnapIn = 6 + Math.random() * 7;
  }
  if (snapClock >= 0) {
    snapClock += dt;
    if (snapClock >= SNAP_TIME) snapClock = -1;
  }
  const u = snapClock >= 0 ? snapClock / SNAP_TIME : 1;

  for (const claw of claws) {
    const idleOpen = 0.22 + 0.06 * Math.sin(t * 1.7 + claw.phase);
    claw.shoulder.rotation.x = -0.35 + 0.035 * Math.sin(t * 1.1 + claw.phase);
    claw.elbow.rotation.x = 0.75 + 0.03 * Math.sin(t * 0.9 + claw.phase);
    claw.dactylJoint.rotation.x = snapAngle(u, idleOpen);
  }

  const kick = Math.sin(u * Math.PI) * 0.45;
  antennae.forEach((antenna, i) => {
    antenna.rotation.set(0.12 * Math.sin(t * 2.3 + i) + kick, 0, 0.12 * Math.sin(t * 1.7 + 2 * i), 'YXZ');
  });

  // Eyes follow the pointer, or look ahead when the pointer has not moved yet.
  crab.updateMatrixWorld(true);
  if (!pointerLooked) lookWorld.copy(crab.localToWorld(forwardPoint.set(0, 0.45, 1.5)));
  lookLocal.copy(lookWorld);
  body.worldToLocal(lookLocal);
  for (const eye of eyes) {
    const dx = lookLocal.x - eye.position.x;
    const dy = lookLocal.y - eye.position.y;
    const dz = lookLocal.z - eye.position.z;
    const yaw = clamp(Math.atan2(dx, dz), -0.6, 0.6);
    const lean = clamp(Math.atan2(dy, Math.hypot(dx, dz)) * 0.5, -0.3, 0.3);
    eye.rotation.set(lean, yaw, 0, 'YXZ');
  }

  blob.position.set(crab.position.x, 0.002, crab.position.z);
  markerLife = Math.max(0, markerLife - dt);
  marker.material.opacity = clamp(markerLife / 1.2, 0, 1) * 0.8;
}

/* ----------------------------------------------------------------------------
 * Interaction
 * -------------------------------------------------------------------------- */

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();

function setRayFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  pointerNdc.set(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(pointerNdc, camera);
}

function handleClick(event) {
  setRayFromEvent(event);
  if (raycaster.intersectObject(crab, true).length > 0) {
    triggerSnap();
    return;
  }
  const hit = raycaster.intersectObject(ground, false)[0];
  if (!hit) return;
  const r = Math.hypot(hit.point.x, hit.point.z);
  const k = r > WALK_RADIUS ? WALK_RADIUS / r : 1;
  walkTarget = new THREE.Vector3(hit.point.x * k, 0, hit.point.z * k);
  marker.position.set(walkTarget.x, 0.004, walkTarget.z);
  markerLife = 1.2;
}

canvas.addEventListener('pointermove', (event) => {
  setRayFromEvent(event);
  const overCrab = raycaster.intersectObject(crab, true).length > 0;
  canvas.style.cursor = overCrab ? 'pointer' : 'grab';
  if (raycaster.ray.intersectPlane(eyePlane, lookWorld)) pointerLooked = true;
});

let press = null;
canvas.addEventListener('pointerdown', (event) => {
  press = { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now() };
});
canvas.addEventListener('pointerup', (event) => {
  if (!press || press.id !== event.pointerId) return;
  const isClick = performance.now() - press.time < 500 &&
    Math.hypot(event.clientX - press.x, event.clientY - press.y) < 6;
  press = null;
  if (isClick) handleClick(event);
});
canvas.addEventListener('pointercancel', () => {
  press = null;
});

/* ----------------------------------------------------------------------------
 * Resize and loop
 * -------------------------------------------------------------------------- */

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  // Widen the view on portrait screens so the claws and legs stay in frame.
  camera.fov = camera.aspect < 0.9 ? Math.min(60, (34 / camera.aspect) * 0.9) : 34;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
let elapsed = 0;
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  elapsed += dt;
  update(dt, elapsed);
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
