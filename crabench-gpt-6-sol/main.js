import * as THREE from './three.module.min.js';
import { OrbitControls } from './OrbitControls.js';

const sceneElement = document.querySelector('#scene');
const walkButton = document.querySelector('#walk-button');
const walkLabel = document.querySelector('#walk-label');
const pinchButton = document.querySelector('#pinch-button');
const resetButton = document.querySelector('#reset-button');
const statusElement = document.querySelector('#status');

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const shellRed = new THREE.Color('#a94d32');
const shellAmber = new THREE.Color('#d27a4b');
const shellDark = new THREE.Color('#6b3027');
const clawIvory = new THREE.Color('#efcf9b');
const white = new THREE.Color('#ffffff');

let seed = 89172;
function random() {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 4294967296;
}
function between(a, b) { return a + random() * (b - a); }
function mat(color, roughness = .68, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

const materials = {
  leg: mat('#a95235', .59),
  legLight: mat('#bc6840', .57),
  joint: mat('#713d2d', .76),
  legTip: mat('#664539', .73),
  palm: new THREE.MeshPhysicalMaterial({ color: '#bd5d39', roughness: .48, clearcoat: .18, clearcoatRoughness: .46 }),
  palmHighlight: mat('#da8a54', .63),
  underside: mat('#633d2c', .83),
  mouth: mat('#4e3028', .78),
  stalk: mat('#ad6641', .65),
  eye: new THREE.MeshPhysicalMaterial({ color: '#121a19', roughness: .16, clearcoat: 1, clearcoatRoughness: .08 }),
  glint: new THREE.MeshBasicMaterial({ color: '#fff7de' }),
  rim: mat('#843c2e', .58),
  ridge: mat('#c67243', .61),
  seaGrass: mat('#2c605c', .93),
  seaGrassLight: mat('#42746b', .9),
  dust: new THREE.MeshBasicMaterial({ color: '#c4e1d4', transparent: true, opacity: .38, depthWrite: false }),
};
const fingerMaterial = new THREE.MeshPhysicalMaterial({ color: white, vertexColors: true, roughness: .49, clearcoat: .16, side: THREE.DoubleSide });
const sphere = new THREE.SphereGeometry(1, 16, 10);

function ball(parent, position, scale, material, geometry = sphere) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function segment(parent, from, to, startRadius, endRadius, material, sides = 12) {
  const delta = to.clone().sub(from);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(endRadius, startRadius, delta.length(), sides, 1), material);
  mesh.position.copy(from).add(to).multiplyScalar(.5);
  mesh.quaternion.setFromUnitVectors(V(0, 1, 0), delta.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function tube(parent, points, radii, material, colorAt = null, samples = 22, sides = 9) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => p.clone()), false, 'centripetal');
  const positions = [], colors = [], indices = [];
  const side = V(1, 0, 0), up = V(0, 1, 0), tangent = V(0, 0, 0), other = V(0, 0, 0);
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const center = curve.getPoint(t);
    curve.getTangent(t, tangent);
    side.crossVectors(tangent, up).normalize();
    if (side.lengthSq() < .01) side.set(1, 0, 0);
    other.crossVectors(tangent, side).normalize();
    const scaled = t * (radii.length - 1);
    const k = Math.min(radii.length - 2, Math.floor(scaled));
    const radius = lerp(radii[k], radii[k + 1], scaled - k);
    for (let j = 0; j < sides; j++) {
      const theta = j * Math.PI * 2 / sides;
      const point = center.clone().addScaledVector(side, Math.cos(theta) * radius).addScaledVector(other, Math.sin(theta) * radius);
      positions.push(point.x, point.y, point.z);
      if (colorAt) {
        const c = colorAt(t);
        colors.push(c.r, c.g, c.b);
      }
      if (i < samples) {
        const a = i * sides + j, b = i * sides + (j + 1) % sides;
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (colorAt) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const shellSurface = (r, a) => {
  const z = Math.sin(a) * r;
  return 1.61 + .51 * Math.pow(Math.max(0, 1 - r * r), .8) - .055 * z + .018 * Math.sin(4 * a + .2) * r * r;
};
function shellPoint(r, a) {
  const ripple = 1 + .029 * Math.cos(10 * a + .4) * Math.pow(r, 7);
  const x = 1.62 * r * Math.cos(a) * ripple;
  const z = 1.08 * r * Math.sin(a) * (Math.sin(a) > 0 ? .98 : 1.08);
  return V(x, shellSurface(r, a), z);
}

function buildCarapace(crab) {
  const rings = 13, sides = 96;
  const positions = [], colors = [], indices = [];
  for (let i = 0; i <= rings; i++) {
    const r = Math.max(.00001, i / rings);
    for (let j = 0; j < sides; j++) {
      const a = j * Math.PI * 2 / sides;
      const p = shellPoint(r, a);
      const wave = .5 + .5 * Math.sin(p.x * 17 + Math.sin(p.z * 13)) * Math.cos(p.z * 21 - p.x * 8);
      const irregular = .5 + .5 * Math.sin(p.x * 49 + p.z * 27) * Math.sin(p.z * 38 - p.x * 14);
      const color = shellRed.clone().lerp(shellAmber, clamp(.19 + .52 * wave + .22 * irregular, 0, 1));
      color.lerp(shellDark, .13 + .31 * Math.pow(r, 3));
      if (p.z > .35) color.lerp(shellAmber, .11);
      positions.push(p.x, p.y, p.z);
      colors.push(color.r, color.g, color.b);
      if (i < rings) {
        const a0 = i * sides + j, a1 = i * sides + (j + 1) % sides;
        indices.push(a0, a1, a0 + sides, a1, a1 + sides, a0 + sides);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .53, clearcoat: .23, clearcoatRoughness: .58 }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  crab.add(mesh);

  ball(crab, V(0, 1.44, -.02), [1.50, .31, 1.04], materials.underside);
  const outline = Array.from({ length: 96 }, (_, j) => shellPoint(1, j * Math.PI * 2 / 96).add(V(0, -.025, 0)));
  const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outline, true), 128, .039, 7, true), materials.rim);
  rim.castShadow = true;
  crab.add(rim);

  for (const sign of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const a = (sign === 1 ? 0 : Math.PI) + sign * (-.60 + i * .38);
      const p = shellPoint(.99, a);
      segment(crab, p, p.clone().add(V(sign * (.11 + i * .01), -.035, .018)), .067 - i * .006, .002, materials.rim, 7);
    }
  }

  // The fine flecks are raised a few millimetres above the sculpted shell.
  const fleckGeometry = new THREE.SphereGeometry(1, 5, 3);
  const flecks = new THREE.InstancedMesh(fleckGeometry, new THREE.MeshStandardMaterial({ roughness: .7, vertexColors: false }), 240);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 240; i++) {
    const r = Math.sqrt(random()) * .88, a = random() * Math.PI * 2;
    const p = shellPoint(r, a);
    dummy.position.copy(p).add(V(0, .009, 0));
    dummy.rotation.set(0, random() * 6.28, 0);
    const size = between(.014, .043);
    dummy.scale.set(size, between(.002, .007), size * between(.45, 1.4));
    dummy.updateMatrix();
    flecks.setMatrixAt(i, dummy.matrix);
    flecks.setColorAt(i, (random() > .33 ? shellDark : clawIvory).clone().lerp(shellRed, random() * .45));
  }
  flecks.instanceMatrix.needsUpdate = true;
  flecks.castShadow = false;
  crab.add(flecks);

  for (const sign of [-1, 1]) {
    const ridges = [
      [[.13, 1.86, .51], [.48, 1.96, .34], [1.04, 1.77, .35]],
      [[.10, 1.95, -.30], [.50, 1.94, -.39], [1.19, 1.68, -.52]],
    ];
    for (const points of ridges) {
      tube(crab, points.map(([x, y, z]) => V(x * sign, y, z)), [.014, .021, .006], materials.ridge, null, 17, 6);
    }
  }
}

function makeLeg(crab, side, index) {
  const zAnchors = [-.78, -.40, .04, .45];
  const spread = [-.92, -.48, .17, .81][index];
  const root = new THREE.Group();
  root.position.set(side * (1.19 + .08 * Math.sin(index)), 1.47, zAnchors[index]);
  root.scale.x = side;
  crab.add(root);

  const upper = V(.55, .11, spread * .22);
  ball(root, V(0, 0, 0), [.19, .16, .19], materials.joint);
  segment(root, V(0, 0, 0), upper, .19, .145, materials.leg);
  ball(root, upper, [.15, .14, .14], materials.joint);

  const elbow = new THREE.Group();
  elbow.position.copy(upper);
  root.add(elbow);
  const middle = V(.66, -.28, spread * .43);
  segment(elbow, V(0, 0, 0), middle, .155, .11, materials.legLight);
  ball(elbow, middle, [.12, .12, .12], materials.joint);

  const knee = new THREE.Group();
  knee.position.copy(middle);
  elbow.add(knee);
  const lower = V(.57, -.83, spread * .29);
  segment(knee, V(0, 0, 0), lower, .115, .068, materials.leg);
  ball(knee, lower, [.073, .074, .073], materials.joint);
  const tip = lower.clone().add(V(.31, -.24, spread * .11));
  segment(knee, lower, tip, .074, .004, materials.legTip, 9);
  return { root, elbow, knee, side, index, phase: index * Math.PI * .83 + (side === 1 ? 0 : Math.PI) };
}

function makeClaw(crab, side, scale) {
  const rig = new THREE.Group();
  rig.position.set(side * 1.03, 1.44, .68);
  rig.scale.set(side * scale, scale, scale);
  crab.add(rig);
  const a = V(0, 0, 0), b = V(.45, -.03, .17), c = V(.82, -.22, .58), d = V(1.09, -.35, 1.09);
  ball(rig, a, [.25, .20, .24], materials.joint);
  segment(rig, a, b, .22, .18, materials.leg);
  ball(rig, b, [.20, .18, .19], materials.joint);
  segment(rig, b, c, .19, .15, materials.legLight);
  ball(rig, c, [.19, .18, .18], materials.joint);
  segment(rig, c, d, .17, .22, materials.leg);
  ball(rig, d, [.24, .20, .24], materials.joint);

  const palm = new THREE.Group();
  palm.position.set(1.30, -.34, 1.30);
  rig.add(palm);
  const hand = ball(palm, V(0, 0, 0), [.46, .33, .57], materials.palm);
  hand.rotation.y = -.13;
  const ridge = ball(palm, V(-.09, .27, -.08), [.31, .07, .42], materials.palmHighlight);
  ridge.rotation.z = .12;
  ball(palm, V(.05, -.13, -.30), [.36, .17, .28], materials.leg);

  const fingerColor = t => shellAmber.clone().lerp(clawIvory, THREE.MathUtils.smoothstep(t, .30, .92));
  tube(palm, [V(.18, -.07, .36), V(.29, -.07, .68), V(.26, -.075, .92), V(.06, -.07, 1.16)], [.20, .16, .085, .007], fingerMaterial, fingerColor, 28, 10);

  const movable = new THREE.Group();
  movable.position.set(-.19, .06, .37);
  palm.add(movable);
  tube(movable, [V(0, 0, 0), V(-.10, .02, .34), V(-.07, -.02, .59), V(.11, -.07, .79)], [.19, .15, .08, .006], fingerMaterial, fingerColor, 28, 10);
  ball(palm, V(-.22, .09, .38), [.10, .10, .10], materials.palmHighlight);

  // Tiny gripping teeth run along the inner faces of the pincers.
  for (let i = 0; i < 4; i++) {
    const z = .60 + i * .12;
    segment(palm, V(.21 - i * .011, -.08, z), V(.12 - i * .008, -.08, z + .025), .037 - i * .006, .001, materials.palmHighlight, 6);
    segment(movable, V(-.09 + i * .005, -.02, .23 + i * .12), V(.005 + i * .006, -.02, .25 + i * .12), .032 - i * .005, .001, materials.palmHighlight, 6);
  }
  return { rig, palm, movable, side };
}

function buildFace(crab) {
  const eyeStalks = [];
  for (const side of [-1, 1]) {
    const stalk = new THREE.Group();
    stalk.position.set(side * .48, 1.77, .90);
    crab.add(stalk);
    tube(stalk, [V(0, 0, 0), V(side * .07, .28, .18), V(side * .12, .42, .32)], [.105, .083, .064], materials.stalk, null, 17, 8);
    const eye = ball(stalk, V(side * .125, .45, .34), [.142, .128, .115], materials.eye);
    eye.rotation.z = side * -.18;
    ball(stalk, V(side * .125 - .035, .50, .443), [.019, .015, .009], materials.glint, new THREE.SphereGeometry(1, 8, 6));
    eyeStalks.push(stalk);
  }
  for (const side of [-1, 1]) {
    const mouth = ball(crab, V(side * .19, 1.33, 1.03), [.16, .13, .046], materials.mouth);
    mouth.rotation.z = side * -.24;
    tube(crab, [V(side * .24, 1.30, 1.04), V(side * .13, 1.20, 1.12), V(side * .05, 1.25, 1.16)], [.027, .023, .004], materials.stalk, null, 12, 6);
  }
  const antennae = [];
  for (const side of [-1, 1]) {
    const antenna = new THREE.Group();
    antenna.position.set(side * .14, 1.73, 1.04);
    crab.add(antenna);
    tube(antenna, [V(0, 0, 0), V(side * .03, .18, .21), V(side * .10, .32, .36), V(side * .18, .29, .55)], [.028, .017, .011, .002], materials.stalk, null, 24, 5);
    antennae.push(antenna);
  }
  return { eyeStalks, antennae };
}

function buildCrab() {
  const crab = new THREE.Group();
  crab.name = 'shore-crab';
  buildCarapace(crab);
  const legs = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) legs.push(makeLeg(crab, side, i));
  }
  const claws = [makeClaw(crab, -1, 1.08), makeClaw(crab, 1, .87)];
  const face = buildFace(crab);
  return { crab, legs, claws, ...face };
}

function buildGround(scene) {
  const geometry = new THREE.PlaneGeometry(34, 34, 90, 90);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const colors = [];
  const dark = new THREE.Color('#516765'), light = new THREE.Color('#8a9080');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), z = positions.getZ(i);
    const ripple = .026 * Math.sin(x * 3.2 + z * 1.7) + .018 * Math.cos(z * 6.8 - x * 1.2);
    const scatter = .014 * Math.sin(x * 19.7) * Math.cos(z * 16.1);
    positions.setY(i, ripple + scatter - .065);
    const shade = .33 + .20 * Math.sin(x * 1.9) * Math.cos(z * 2.4) + .16 * Math.sin(x * 10.1 + z * 7.3);
    const c = dark.clone().lerp(light, clamp(shade, 0, 1));
    colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const floor = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  floor.receiveShadow = true;
  scene.add(floor);

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(3.35, 64), new THREE.MeshBasicMaterial({ color: '#14282b', transparent: true, opacity: .15, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.y = .75;
  shadow.position.y = -.015;
  scene.add(shadow);

  const pebbleGeo = new THREE.IcosahedronGeometry(1, 0);
  const pebbles = new THREE.InstancedMesh(pebbleGeo, new THREE.MeshStandardMaterial({ roughness: 1 }), 115);
  const dummy = new THREE.Object3D();
  const stoneColors = [new THREE.Color('#77877d'), new THREE.Color('#9d9b84'), new THREE.Color('#495c59')];
  for (let i = 0; i < 115; i++) {
    const angle = random() * Math.PI * 2, radius = between(3.35, 14);
    const size = between(.025, .14);
    dummy.position.set(Math.cos(angle) * radius, -.015, Math.sin(angle) * radius);
    dummy.rotation.set(between(0, 1), random() * 6.28, random() * 6.28);
    dummy.scale.set(size * between(.7, 1.7), size * .5, size);
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
    pebbles.setColorAt(i, stoneColors[i % 3]);
  }
  pebbles.instanceMatrix.needsUpdate = true;
  pebbles.receiveShadow = true;
  scene.add(pebbles);

  const grasses = [];
  for (let i = 0; i < 15; i++) {
    const group = new THREE.Group();
    const angle = random() * Math.PI * 2, radius = between(4.5, 10.5);
    group.position.set(Math.cos(angle) * radius, -.025, Math.sin(angle) * radius);
    for (let j = 0; j < 3; j++) {
      const dx = between(-.17, .17), dz = between(-.17, .17), height = between(.33, .95);
      tube(group, [V(dx, 0, dz), V(dx * 1.4, height * .42, dz + .035), V(dx * 2.5, height, dz + between(-.22, .22))], [.025, .019, .001], j === 0 ? materials.seaGrassLight : materials.seaGrass, null, 12, 5);
    }
    scene.add(group);
    grasses.push(group);
  }
  return grasses;
}

function buildMotes(scene) {
  const particles = new THREE.Group();
  const geometry = new THREE.SphereGeometry(.012, 5, 4);
  for (let i = 0; i < 70; i++) {
    const mote = new THREE.Mesh(geometry, materials.dust);
    mote.position.set(between(-10, 10), between(.6, 5.2), between(-8, 6));
    mote.scale.setScalar(between(.6, 2.4));
    particles.add(mote);
  }
  scene.add(particles);
  return particles;
}

function init() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#102e35');
  scene.fog = new THREE.FogExp2('#102e35', .037);

  const camera = new THREE.PerspectiveCamera(38, 1, .1, 80);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.5;
  sceneElement.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight('#a9d1c8', '#504b3d', 2.3));
  const key = new THREE.DirectionalLight('#fff0d6', 3.0);
  key.position.set(-3.5, 8, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -8;
  key.shadow.camera.right = 8;
  key.shadow.camera.top = 8;
  key.shadow.camera.bottom = -8;
  key.shadow.normalBias = .025;
  key.shadow.bias = -.0002;
  scene.add(key);
  const rimLight = new THREE.DirectionalLight('#75b7b2', 1.8);
  rimLight.position.set(4, 5, -5);
  scene.add(rimLight);

  const grasses = buildGround(scene);
  const motes = buildMotes(scene);
  const model = buildCrab();
  scene.add(model.crab);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = .07;
  controls.minDistance = 6.1;
  controls.maxDistance = 23;
  controls.minPolarAngle = .35;
  controls.maxPolarAngle = 1.48;
  controls.enablePan = false;

  function resetView() {
    if (window.innerWidth < 640) {
      camera.position.set(4.4, 6.0, 17.8);
      controls.target.set(0, 1.86, 0);
      camera.fov = 43;
    } else {
      camera.position.set(4.6, 4.65, 10.4);
      controls.target.set(-.55, 1.36, 0);
      camera.fov = 38;
    }
    camera.updateProjectionMatrix();
    controls.update();
  }
  resetView();

  function resize() {
    const width = sceneElement.clientWidth, height = sceneElement.clientHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  resize();
  window.addEventListener('resize', resize);
  resetButton.addEventListener('click', resetView);

  let walking = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let activity = walking ? 1 : 0;
  let pinchUntil = 0;
  let statusUntil = 0;
  let pointerOrigin = null;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function setStatus(message, duration = 1800) {
    statusElement.textContent = message;
    statusUntil = performance.now() + duration;
  }
  function setWalking(value) {
    walking = value;
    walkButton.classList.toggle('active', walking);
    walkButton.setAttribute('aria-pressed', String(walking));
    walkLabel.textContent = walking ? 'Walking' : 'At rest';
    setStatus(walking ? 'A sideways stroll through the shallows.' : 'The crab settles into the sand.');
  }
  function pinch() {
    pinchUntil = performance.now() + 1400;
    setStatus('Pincers raised. A gentle warning.', 2100);
  }
  setWalking(walking);
  statusElement.textContent = "A little life at the water's edge.";
  statusUntil = 0;
  walkButton.addEventListener('click', () => setWalking(!walking));
  pinchButton.addEventListener('click', pinch);
  window.addEventListener('keydown', event => {
    if (event.target instanceof HTMLElement && /^(BUTTON|INPUT|TEXTAREA)$/.test(event.target.tagName)) return;
    if (event.code === 'Space') { event.preventDefault(); setWalking(!walking); }
    if (event.key.toLowerCase() === 'p') pinch();
    if (event.key.toLowerCase() === 'r') resetView();
  });
  sceneElement.addEventListener('pointerdown', event => { pointerOrigin = { x: event.clientX, y: event.clientY }; });
  sceneElement.addEventListener('pointerup', event => {
    if (!pointerOrigin || Math.hypot(event.clientX - pointerOrigin.x, event.clientY - pointerOrigin.y) > 5) { pointerOrigin = null; return; }
    pointerOrigin = null;
    const box = renderer.domElement.getBoundingClientRect();
    pointer.set((event.clientX - box.left) / box.width * 2 - 1, -(event.clientY - box.top) / box.height * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.intersectObjects(model.crab.children, true).length) pinch();
  });

  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), .05);
    const t = clock.elapsedTime;
    const now = performance.now();
    activity = lerp(activity, walking ? 1 : 0, Math.min(1, delta * 4));
    const step = t * 5.0;
    const defense = now < pinchUntil ? Math.sin(Math.PI * (pinchUntil - now) / 1400) ** 2 : 0;

    model.crab.position.set(Math.sin(t * 1.15) * .19 * activity, Math.sin(step * 2) * .026 * activity, 0);
    model.crab.rotation.y = -.04 + Math.sin(t * .9) * .045 * activity;
    model.crab.rotation.z = Math.sin(step) * .015 * activity;
    for (const leg of model.legs) {
      const phase = step + leg.phase;
      leg.root.rotation.y = Math.sin(phase) * .12 * activity;
      leg.root.rotation.z = leg.side * Math.max(0, Math.sin(phase)) * .055 * activity;
      leg.elbow.rotation.z = -.08 * Math.sin(phase + .6) * activity;
      leg.knee.rotation.z = .09 * Math.sin(phase - .5) * activity;
    }
    for (const claw of model.claws) {
      claw.rig.rotation.z = claw.side * (.035 * Math.sin(t * 2.2 + claw.side) * activity + .13 * defense);
      claw.rig.rotation.y = claw.side * .09 * defense;
      claw.movable.rotation.y = -.08 - .04 * Math.sin(t * 2.6 + claw.side) - .58 * defense;
    }
    model.eyeStalks.forEach((eye, i) => { eye.rotation.z = (i ? 1 : -1) * (.035 * Math.sin(t * 2 + i) + .09 * defense); });
    model.antennae.forEach((antenna, i) => { antenna.rotation.z = .045 * Math.sin(t * 3.5 + i * 1.6); });
    grasses.forEach((grass, i) => { grass.rotation.z = .025 * Math.sin(t * 1.2 + i); });
    motes.position.y = Math.sin(t * .42) * .035;
    if (statusUntil && now > statusUntil) {
      statusElement.textContent = "A little life at the water's edge.";
      statusUntil = 0;
    }
    controls.update();
    renderer.render(scene, camera);
  }
  animate();
}

try { init(); }
catch (error) {
  console.error('Unable to render the shore crab:', error);
  document.querySelector('#error').hidden = false;
}

export { buildCrab, buildGround, shellPoint };
