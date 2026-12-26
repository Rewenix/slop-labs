import * as THREE from './three.module.min.js';
import { OrbitControls } from './OrbitControls.js';

const {
  Vector3, Color, Group, Mesh, BufferGeometry, Float32BufferAttribute,
  MeshStandardMaterial, SphereGeometry, IcosahedronGeometry,
} = THREE;
const canvas = document.querySelector('#scene');
const stage = document.querySelector('#stage');
const viewer = document.querySelector('.viewer');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const modes = [...document.querySelectorAll('.mode-button')];
const pins = [...document.querySelectorAll('.pin')];
const mix = THREE.MathUtils.lerp;
const curve = THREE.MathUtils.smoothstep;
const tau = Math.PI * 2;

function rng(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function noise(x, y, z = 0) {
  return (Math.sin(x * 13.1 + y * 26.3 + z * 17.71)
    + Math.sin(x * 29.62 - y * 11.55 + z * 7.1) * .43
    + Math.cos(x * 8.19 + y * 6.37 - z * 8.61) * .72) / 2.15;
}

function field(x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const a = curve(x - x0, 0, 1), b = curve(y - y0, 0, 1);
  const sample = (i, j) => {
    const raw = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return raw - Math.floor(raw);
  };
  return mix(mix(sample(x0, y0), sample(x0 + 1, y0), a),
    mix(sample(x0, y0 + 1), sample(x0 + 1, y0 + 1), a), b);
}

function texture(size, sampler, color = false, repeat = 1) {
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const ctx = tile.getContext('2d');
  const data = ctx.createImageData(size, size);
  const random = rng(47381);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = (x + y * size) * 4;
      const sample = sampler(x / size, y / size, random);
      data.data.set([...sample, 255], px);
    }
  }
  ctx.putImageData(data, 0, 0);
  const map = new THREE.CanvasTexture(tile);
  if (color) map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.anisotropy = 4;
  return map;
}

function grit(x, y, random) {
  const broad = noise(x * 1.4, y * 1.4);
  const fleck = random() - .5;
  const chip = random() < .018 ? -42 : 0;
  return 7 * broad + 33 * fleck + chip;
}

function createMaterials() {
  const grain = texture(512, (x, y, random) => {
    const d = 127 + grit(x, y, random) * 2;
    return [d, d, d];
  });
  const pearly = new MeshStandardMaterial({ vertexColors: true, roughness: .48, bumpMap: grain, bumpScale: .024 });
  const colored = (color, roughness, bumpScale) => new MeshStandardMaterial({ color, roughness, bumpMap: grain, bumpScale });
  return {
    shell: pearly,
    underside: colored('#765141', .72, .026),
    hinge: colored('#704731', .60, .013),
    eye: colored('#0d1410', .21, .006),
    eyeEdge: colored('#777046', .50, .011),
    mouth: colored('#463527', .87, .013),
    sable: colored('#b7a079', .86, .010),
  };
}

const shellDark = new Color('#293a26');
const shellGreen = new Color('#616a42');
const shellOchre = new Color('#a97434');
const shellAccent = new Color('#b6a36e');
const shellShadow = new Color('#492b19');
const legDark = new Color('#67442c');
const palmGold = new Color('#ae663a');
const palmShadow = new Color('#6d3c25');
const clawIvory = new Color('#c2a678');
const clawTip = new Color('#4d3323');

function mesh(geometry, material, parent, shadow = true) {
  const object = new Mesh(geometry, material);
  object.castShadow = shadow;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function ellipsoid(parent, material, geometry, x, y, z, width, height, depth) {
  const object = mesh(geometry, material, parent);
  object.position.set(x, y, z);
  object.scale.set(width, height, depth);
  return object;
}

function positionsGeometry(positions, indices, uvs, colors) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  if (uvs) geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  if (colors) geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function linkGrid(indices, rows, columns, reverse = false) {
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      if (reverse) indices.push(a, b, a + 1, b, b + 1, a + 1);
      else indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
}

function sealSeam(geometry, rows, columns, poles = false) {
  const normals = geometry.getAttribute('normal');
  const dir = new Vector3();
  const temp = new Vector3();
  for (let row = 0; row <= rows; row++) {
    const start = row * (columns + 1);
    if (poles && (row === 0 || row === rows)) {
      dir.set(0, 0, 0);
      for (let col = 0; col <= columns; col++) dir.add(temp.fromBufferAttribute(normals, start + col));
      dir.normalize();
      for (let col = 0; col <= columns; col++) normals.setXYZ(start + col, dir.x, dir.y, dir.z);
    } else {
      dir.fromBufferAttribute(normals, start).add(temp.fromBufferAttribute(normals, start + columns)).normalize();
      normals.setXYZ(start, dir.x, dir.y, dir.z);
      normals.setXYZ(start + columns, dir.x, dir.y, dir.z);
    }
  }
}

const frontTeeth = [.48, .625, .77, .915, 1.06];
function outline(theta) {
  const sine = Math.sin(theta), cosine = Math.cos(theta);
  const frontAngle = Math.min(theta, tau - theta);
  let spines = 0;
  for (const tooth of frontTeeth) {
    const d = frontAngle - tooth;
    spines += .075 * Math.exp(-Math.pow(d / (d > 0 ? .032 : .062), 2));
  }
  const squared = value => Math.sign(value) * Math.pow(Math.abs(value), .79);
  const width = 1.25 * (1 + .21 * cosine - .06 * cosine * cosine);
  const x = squared(sine) * width * (1 + spines);
  let z = squared(cosine) * (cosine > 0 ? .99 : .88) * (1 + spines);
  if (cosine > 0) {
    z += .07 * Math.exp(-Math.pow(sine / .17, 2));
    z -= .095 * Math.exp(-Math.pow((Math.abs(sine) - .44) / .16, 2));
  }
  return [x, z];
}

function shellGeometry() {
  const positions = [], uvs = [], colors = [], indices = [];
  const rings = 68, sides = 248;
  const shade = new Color();
  const mound = (x, z, cx, cz, wx, wz) => Math.exp(-(((x - cx) / wx) ** 2 + ((z - cz) / wz) ** 2));
  const edges = Array.from({ length: sides + 1 }, (_, j) => outline(j / sides * tau));

  for (let i = 0; i <= rings; i++) {
    const lat = i / rings * Math.PI;
    const r = Math.sin(lat), top = Math.cos(lat);
    for (const [edgeX, edgeZ] of edges) {
      const x = edgeX * r, z = edgeZ * r;
      const lobes = .075 * mound(Math.abs(x), z, .65, .05, .32, .63)
        + .100 * mound(x, z, 0, .35, .29, .50)
        + .068 * mound(x, z, 0, -.4, .45, .26)
        - .043 * mound(Math.abs(x), z, .38, .35, .08, .42)
        - .056 * mound(x, z + Math.abs(x) * .32, 0, -.12, .58, .10);
      const relief = .035 * field(x * 10, z * 10) + .011 * field(x * 34, z * 34);
      const y = top > 0
        ? .19 + top * .30 + r * (.040 + z * .063) + (lobes + relief) * Math.min(1, top * 2.5)
        : .19 + top * .27 + r * (.040 + z * .063);
      positions.push(x, y, z);
      uvs.push(x * .33 + .5, z * .40 + .5);
      const cloud = (field(x * 3.4, z * 3.4) - .5) * .46 + noise(x * 3, z * 3) * .09;
      const patch = (field(x * 9.5, z * 9.5) - .5) * .52;
      const rim = curve(r, .79, 1) * (top > 0 ? 1 : .55);
      const ochre = curve(z + .4 * Math.abs(x), .27, 1.11);
      const belly = curve(-top, .04, .8);
      const fleck = field(x * 69, z * 69) > .76 ? .53 : 0;
      shade.copy(shellDark).lerp(shellGreen, Math.max(0, .53 + patch + cloud))
        .lerp(shellOchre, ochre * .54 + rim * .22)
        .lerp(shellAccent, rim * .29 + fleck + Math.max(0, cloud) * .19)
        .lerp(shellShadow, belly * .78);
      colors.push(shade.r, shade.g, shade.b);
    }
  }
  linkGrid(indices, rings, sides, true);
  const geometry = positionsGeometry(positions, indices, uvs, colors);
  sealSeam(geometry, rings, sides, true);
  return geometry;
}

function tubeGeometry(knots, colorsAt, options = {}) {
  const { rings = 18, sides = 16 } = options;
  const points = knots.map(([x, y, z]) => new Vector3(x, y, z));
  const path = new THREE.CatmullRomCurve3(points, false, 'catmullrom', .40);
  const positions = [], uvs = [], colors = [], indices = [];
  const direction = new Vector3(), up = new Vector3(0, 1, 0);
  const side = new Vector3(), lift = new Vector3();
  for (let i = 0; i <= rings; i++) {
    const v = i / rings;
    const center = path.getPoint(v);
    path.getTangent(v, direction);
    if (Math.abs(direction.dot(up)) > .99) up.set(1, 0, 0);
    side.crossVectors(up, direction).normalize();
    lift.crossVectors(direction, side).normalize();
    const step = v * (knots.length - 1);
    const index = Math.min(knots.length - 2, Math.floor(step));
    const a = knots[index], b = knots[index + 1];
    let span = mix(a[3], b[3], step - index);
    let height = mix(a[4], b[4], step - index);
    if (i === 0 || i === rings) {
      span *= .01;
      height *= .01;
    }
    for (let j = 0; j <= sides; j++) {
      const angle = j / sides * tau;
      const c = Math.cos(angle), s = Math.sin(angle);
      const facets = 1 + .04 * Math.cos(angle * 4) + .028 * noise(v * 2, c, s);
      const p = center.clone().addScaledVector(side, c * span * facets).addScaledVector(lift, s * height * facets);
      const color = colorsAt(v, c, s);
      positions.push(p.x, p.y, p.z);
      uvs.push(j / sides, v);
      colors.push(color.r, color.g, color.b);
    }
  }
  linkGrid(indices, rings, sides);
  const geometry = positionsGeometry(positions, indices, uvs, colors);
  sealSeam(geometry, rings, sides, true);
  return geometry;
}

function limbColor(t, side, top) {
  const bands = (1 + Math.cos(t * tau * 3.2 + side * .37)) * .5;
  const mottle = noise(t * 3.4, side * 2, top * 1.5);
  return legDark.clone().lerp(shellGreen, Math.max(0, top) * .48)
    .lerp(palmGold, .23 + bands * .17 + mottle * .10)
    .lerp(shellAccent, curve(t, .73, .90) * .18)
    .lerp(clawTip, curve(t, .91, 1) * .6);
}

function palmColor(t, side, top) {
  const mottles = noise(t * 2.2, side, top) * .19 + noise(t * 7, side * 4, top * 5) * .1;
  return palmShadow.clone().lerp(palmGold, .49 + top * .16 + mottles)
    .lerp(shellGreen, Math.max(0, top) * .36)
    .lerp(clawIvory, Math.max(0, -.42 - top) * .54 + curve(t, .89, 1) * .15);
}

function fingerColor(t, side, top) {
  const mottles = noise(t * 3, side, top) * .12;
  return palmGold.clone().lerp(clawIvory, .28 + curve(t, 0, .57) * .40 + mottles)
    .lerp(clawTip, curve(t, .75, .99) * .94);
}

function spindle(material, radii, shader = limbColor) {
  const [radius, rise, end] = radii;
  const geometry = tubeGeometry([
    [0, 0, -.04, radius * .55, radius * .59],
    [0, rise * .57, .15, radius, radius * .78],
    [0, rise, .50, radius * .84, radius * .64],
    [0, rise * .4, .82, radius * .83, radius * .64],
    [0, 0, 1.03, radius * end, radius * end * .82],
  ], shader);
  return new Mesh(geometry, material);
}

const forward = new Vector3(0, 0, 1);
const vertical = new Vector3(0, 1, 0);
const linkDirection = new Vector3();

function orientLink(object, a, b) {
  object.position.copy(a);
  linkDirection.subVectors(b, a);
  object.scale.z = linkDirection.length();
  object.quaternion.setFromUnitVectors(forward, linkDirection.normalize());
}

function makeCrab(materials) {
  const root = new Group();
  const torso = new Group();
  root.add(torso);
  const sphere = new SphereGeometry(1, 24, 16);
  mesh(shellGeometry(), materials.shell, torso);
  ellipsoid(torso, materials.underside, sphere, 0, -.076, .06, 1.15, .20, .79);
  ellipsoid(torso, materials.mouth, sphere, 0, -.086, .91, .28, .10, .09);

  const random = rng(841747);
  const eyes = [], antennae = [], arms = [], legs = [];
  const legPlan = [
    { hip: [.99, .075, .58], knee: [1.73, .45, .70], joint: [2.41, .05, .89], foot: [2.80, 0, .94], girth: .15 },
    { hip: [1.16, .020, .29], knee: [2.01, .44, .20], joint: [2.82, -.02, .30], foot: [3.17, 0, .32], girth: .16 },
    { hip: [1.16, -.010, -.02], knee: [2.11, .38, -.41], joint: [2.84, -.05, -.68], foot: [3.17, 0, -.95], girth: .146 },
    { hip: [1.09, -.035, -.35], knee: [1.78, .29, -.95], joint: [2.25, -.06, -1.32], foot: [2.54, 0, -1.62], girth: .121 },
  ];

  for (const hand of [-1, 1]) {
    const half = new Group();
    half.scale.x = hand;
    torso.add(half);
    const eye = new Group();
    eye.position.set(.56, .215, .84);
    half.add(eye);
    ellipsoid(eye, materials.hinge, sphere, 0, .046, .022, .086, .122, .089).rotation.x = .55;
    ellipsoid(eye, materials.eyeEdge, sphere, .018, .117, .083, .096, .090, .093).rotation.x = .2;
    ellipsoid(eye, materials.eye, sphere, .033, .144, .122, .080, .072, .070);
    eyes.push(eye);

    for (let n = 0; n < 3; n++) {
      const mandible = ellipsoid(half, materials.hinge, sphere, .06 + .069 * n, -.065 - .026 * n, .94 - .024 * n, .052, .044, .060);
      mandible.rotation.z = -.36;
    }
    const feeler = new Group();
    feeler.position.set(.238, .145, .945);
    half.add(feeler);
    mesh(tubeGeometry([
      [0, 0, 0, .032, .027], [.028, .021, .085, .027, .023],
      [.073, .045, .18, .018, .013], [.122, .075, .272, .008, .008],
    ], limbColor, { rings: 12, sides: 8 }), materials.shell, feeler);
    antennae.push(feeler);

    const shoulder = new Vector3(.92, -.06, .48);
    const armBase = spindle(materials.shell, [.18, .028, .74]);
    const armFore = spindle(materials.shell, [.192, .032, .72]);
    for (const limb of [armBase, armFore]) {
      limb.castShadow = limb.receiveShadow = true;
      half.add(limb);
    }
    const armJoint = ellipsoid(half, materials.hinge, sphere, 0, 0, 0, .154, .145, .157);
    const wrist = ellipsoid(half, materials.hinge, sphere, 0, 0, 0, .16, .149, .15);
    ellipsoid(half, materials.hinge, sphere, shoulder.x, shoulder.y, shoulder.z, .195, .156, .184);

    const handGroup = new Group();
    handGroup.scale.setScalar(hand === -1 ? 1.08 : .94);
    half.add(handGroup);
    const palm = mesh(tubeGeometry([
      [0, .01, -.09, .11, .105], [.012, .032, .08, .235, .167],
      [.010, .037, .28, .325, .211], [.034, .028, .49, .332, .183],
      [.080, .01, .65, .185, .149], [.148, .00, .73, .136, .097],
    ], palmColor, { rings: 32, sides: 36 }), materials.shell, handGroup);
    mesh(tubeGeometry([
      [.18, -.03, .57, .15, .154], [.23, -.05, .77, .111, .123],
      [.23, -.06, 1.00, .084, .092], [.15, -.05, 1.18, .065, .065],
      [.023, -.03, 1.31, .038, .034], [-.043, .00, 1.33, .009, .008],
    ], fingerColor, { rings: 23, sides: 18 }), materials.shell, handGroup);

    const finger = new Group();
    finger.position.set(-.192, .075, .490);
    handGroup.add(finger);
    mesh(tubeGeometry([
      [0, 0, -.06, .11, .086], [-.116, .025, .085, .118, .104],
      [-.17, .048, .29, .094, .087], [-.166, .049, .48, .069, .067],
      [-.098, .032, .68, .047, .044], [.027, -.015, .77, .024, .023],
      [.116, -.045, .798, .006, .006],
    ], fingerColor, { rings: 26, sides: 20 }), materials.shell, finger);
    for (let n = 0; n < 6; n++) {
      const f = n / 5;
      const tooth = .018 + (1 - f) * .017 + Math.sin(n * 2.8) * .006;
      ellipsoid(handGroup, materials.sable, sphere, .145 - .075 * f * f, -.029, .78 + f * .36, tooth * 1.3, tooth * .97, tooth * 1.12);
      ellipsoid(finger, materials.sable, sphere, -.063 + .043 * f * f, .023, .16 + f * .48, tooth * 1.18, tooth * 1.03, tooth);
    }

    arms.push({ hand, shoulder, armBase, armFore, armJoint, wrist, handGroup, palm, finger });

    for (let index = 0; index < legPlan.length; index++) {
      const spec = legPlan[index];
      const hip = new Vector3(...spec.hip);
      const knee = new Vector3(...spec.knee);
      const joint = new Vector3(...spec.joint);
      const foot = new Vector3(...spec.foot);
      const g = spec.girth;
      ellipsoid(half, materials.hinge, sphere, hip.x, hip.y, hip.z, g * 1.27, g * 1.07, g * 1.03);
      const upper = spindle(materials.shell, [g, .055, .67]);
      const lower = spindle(materials.shell, [g * .74, .027, .51]);
      const toe = spindle(materials.shell, [g * .54, -.022, .055], (t, c, s) =>
        limbColor(t, c, s).lerp(clawTip, .25 + t * .46));
      for (const part of [upper, lower, toe]) {
        part.castShadow = part.receiveShadow = true;
        half.add(part);
      }
      const kneeCap = ellipsoid(half, materials.hinge, sphere, 0, 0, 0, g * .65, g * .65, g * .72);
      const jointCap = ellipsoid(half, materials.hinge, sphere, 0, 0, 0, g * .45, g * .49, g * .51);
      const hairs = [];
      for (let h = 0; h < 13; h++) {
        const path = random() * .76 + .16;
        const rad = random() * tau;
        const r = g * .53;
        const x = Math.cos(rad) * r;
        const y = Math.sin(rad) * r;
        hairs.push(x, y, path, x * 1.60, y * 1.73, path + .052);
      }
      const hairGeometry = new BufferGeometry();
      hairGeometry.setAttribute('position', new Float32BufferAttribute(hairs, 3));
      const setae = new THREE.LineSegments(hairGeometry, new THREE.LineBasicMaterial({ color: '#b3a268', transparent: true, opacity: .8 }));
      lower.add(setae);
      legs.push({ hand, index, hip, knee, joint, foot, upper, lower, toe, kneeCap, jointCap });
    }
  }
  return { root, torso, legs, arms, eyes, antennae };
}

function terrainHeight(x, z) {
  const edge = curve(Math.max(Math.abs(x) * .62, Math.abs(z) * .78), .88, 3.1);
  const swell = .16 * Math.sin(x * .8 + z * .61) + .11 * Math.sin(x * .41 - z * .80);
  const ripple = .017 * Math.cos(z * 21 - x * 3.1 + Math.cos(x * .81) * 2.2);
  return -.025 + (swell + ripple) * edge;
}

function makeTerrain(scene) {
  const random = rng(415717);
  const sand = texture(512, (x, y, random) => {
    const d = grit(x, y, random);
    return [135 + d, 121 + d * .94, 92 + d * .82];
  }, true, 12);
  const height = texture(512, (x, y, random) => {
    const d = 129 + grit(x, y, random) * 3.2;
    return [d, d, d];
  }, false, 12);
  const terrain = new THREE.PlaneGeometry(34, 34, 176, 176).rotateX(-Math.PI / 2);
  const position = terrain.getAttribute('position');
  const shades = new Float32Array(position.count * 3);
  const hue = new Color();
  const dark = new Color('#5f644f'), bright = new Color('#e5d2ac');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    position.setY(i, terrainHeight(x, z));
    hue.copy(dark).lerp(bright, .55 + noise(x * .25, z * .25) * .19);
    hue.toArray(shades, i * 3);
  }
  terrain.setAttribute('color', new Float32BufferAttribute(shades, 3));
  terrain.computeVertexNormals();
  mesh(terrain, new MeshStandardMaterial({
    vertexColors: true, map: sand, bumpMap: height, bumpScale: .072, roughness: .87,
  }), scene, false);

  const rockColors = ['#50584b', '#726b52', '#3e4740', '#8f795a', '#a0987f', '#7b7662'];
  const pebbleMat = new MeshStandardMaterial({ roughness: .87, bumpMap: height, bumpScale: .033 });
  const pebble = new THREE.InstancedMesh(new IcosahedronGeometry(1, 1), pebbleMat, 490);
  const transform = new THREE.Object3D();
  const color = new Color();
  for (let i = 0; i < pebble.count; i++) {
    const x = (random() - .5) * 23;
    const z = (random() - .5) * 20;
    const away = Math.max(Math.abs(x) * .20, Math.abs(z) * .28);
    const r = (.015 + Math.pow(random(), 3.4) * .28) * (.3 + curve(away, .23, .95) * .86);
    transform.position.set(x, terrainHeight(x, z) + r * .17, z);
    transform.scale.set(r * (1 + random() * .86), r * (.40 + random() * .42), r * (.62 + random() * .73));
    transform.rotation.set(random() * 2, random() * tau, random() * .7);
    transform.updateMatrix();
    pebble.setMatrixAt(i, transform.matrix);
    pebble.setColorAt(i, color.set(rockColors[Math.floor(random() * rockColors.length)]));
  }
  pebble.castShadow = pebble.receiveShadow = true;
  scene.add(pebble);

  const boulders = [[-4.1, -2.4, .58], [-3.6, -2.85, .29], [4.5, -2.6, .69], [5.0, -2.2, .37], [-5.7, 2.7, .52], [4.45, 2.0, .42], [1.64, -3.86, .32], [-.9, -5.3, .64], [-2.7, -4.7, .39], [7, -4, .74]];
  for (const [x, z, size] of boulders) {
    const geometry = new IcosahedronGeometry(1, 3);
    const points = geometry.getAttribute('position');
    const colors = new Float32Array(points.count * 3);
    for (let i = 0; i < points.count; i++) {
      const a = points.getX(i), b = points.getY(i), c = points.getZ(i);
      const uneven = 1 + .21 * noise(a, b, c) + .09 * noise(a * 2, b * 2, c * 2);
      points.setXYZ(i, a * uneven, b * uneven, c * uneven);
      const damp = curve(b + .18 * noise(a, c), -.6, .88);
      hue.copy(dark).lerp(bright, damp * .24 + noise(a * 2, c * 2, b * 2) * .07);
      hue.toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const rock = mesh(geometry, new MeshStandardMaterial({ vertexColors: true, bumpMap: height, bumpScale: .13, roughness: .93 }), scene);
    rock.position.set(x, terrainHeight(x, z) + size * .15, z);
    rock.scale.set(size * 1.37, size * .69, size * .98);
    rock.rotation.y = random() * tau;
  }

  const wrack = new MeshStandardMaterial({ color: '#505333', roughness: .83, side: THREE.DoubleSide });
  const wrackLight = new MeshStandardMaterial({ color: '#666744', roughness: .83, side: THREE.DoubleSide });
  for (const [x, z, size] of [[-3.7, -2.2, .59], [3.5, -2.5, .47], [4.70, .83, .47], [-3.8, 2.4, .31], [-1.4, -4.2, .49], [3.7, -3.3, .59]]) {
    for (let blade = 0; blade < 8; blade++) {
      const positions = [], indices = [];
      const azimuth = random() * tau;
      const length = size * (.66 + random() * .9);
      const base = random() * .10;
      const reach = .26 + random() * .69;
      for (let i = 0; i <= 12; i++) {
        const frac = i / 12;
        const width = (.015 + Math.sin(frac * Math.PI) * .032) * (1 - frac * .88);
        const radial = base + frac * length * reach;
        const centerX = x + Math.cos(azimuth) * radial;
        const centerZ = z + Math.sin(azimuth) * radial;
        const y = terrainHeight(centerX, centerZ) + length * frac * (1 - .49 * frac);
        for (const edge of [-1, 1]) {
          positions.push(centerX - edge * width * Math.sin(azimuth), y + edge * width * Math.sin(frac * 8 + blade) * .7, centerZ + edge * width * Math.cos(azimuth));
        }
      }
      linkGrid(indices, 12, 1);
      mesh(positionsGeometry(positions, indices), blade % 3 === 0 ? wrackLight : wrack, scene);
    }
  }
}

function poseCrab(crab, elapsed, activity, defense, motion, travelingRoom) {
  const t = elapsed * motion;
  const stride = Math.sin(t * 1.6) * 1.12 * activity * travelingRoom;
  crab.root.position.set(stride, 0, Math.cos(t * 1.6) * .1 * activity);
  crab.root.rotation.y = .155 + Math.sin(t * 1.6) * .16 * activity;
  const bodyY = .723 + Math.sin(t * 3.2) * .015 + (1 - Math.cos(t * 12)) * .037 * activity + defense * .13;
  crab.torso.position.y = bodyY;
  const worldFoot = new Vector3();
  for (const leg of crab.legs) {
    const { hand, index, hip, knee, joint, foot } = leg;
    const phase = t * 9.6 + index * Math.PI + (hand > 0 ? Math.PI : 0);
    const pull = Math.cos(phase) * .22 * activity * hand * Math.cos(t * 1.6);
    const lift = Math.max(0, Math.sin(phase)) * .22 * activity;
    const bend = Math.sin(t * 2.1 + index + hand) * .013;
    const k = knee.clone().add(new Vector3(pull * .25, bend + lift * .40, .075 * defense));
    const j = joint.clone().add(new Vector3(pull * .72, lift * .83 - defense * .11, .16 * defense));
    const f = foot.clone();
    f.x += pull + defense * .19;
    f.z += defense * (index < 2 ? .14 : -.19) + activity * .12 * Math.sin(phase);
    worldFoot.set(f.x * hand, 0, f.z).applyAxisAngle(vertical, crab.root.rotation.y).add(crab.root.position);
    f.y = terrainHeight(worldFoot.x, worldFoot.z) - bodyY + .017 + lift;
    orientLink(leg.upper, hip, k);
    orientLink(leg.lower, k, j);
    orientLink(leg.toe, j, f);
    leg.kneeCap.position.copy(k);
    leg.jointCap.position.copy(j);
  }
  for (const arm of crab.arms) {
    const pulse = .026 * Math.sin(t * 2.1 + arm.hand);
    const elbow = new Vector3(1.47 + defense * .06, .125 + defense * .22, .62 - defense * .03);
    const wrist = new Vector3(1.65 + defense * .30, -.013 + defense * .65 + pulse, 1.15 + defense * .25);
    orientLink(arm.armBase, arm.shoulder, elbow);
    orientLink(arm.armFore, elbow, wrist);
    arm.armJoint.position.copy(elbow);
    arm.wrist.position.copy(wrist);
    arm.handGroup.position.copy(wrist);
    arm.handGroup.rotation.set(.16 - defense * .53 + pulse, -.27 + defense * .45, -.075);
    arm.finger.rotation.y = -.16 - defense * (.57 + Math.sin(t * 4.1 + arm.hand * .7) * .18) + pulse;
  }
  for (let i = 0; i < crab.eyes.length; i++) {
    crab.eyes[i].rotation.x = -.13 + Math.sin(t * 2.4 + i * .8) * .06 + defense * .15;
    crab.antennae[i].rotation.y = .06 + Math.sin(t * 5 + i) * .22;
    crab.antennae[i].rotation.x = Math.cos(t * 4 + i) * .20;
  }
}

const partCopy = {
  shell: ['Carapace', 'The hard upper shell protects the crab. Five teeth run along each front side between the eye and the edge of the shell.'],
  eye: ['Eye stalk', 'Each eye sits on a short, movable stalk. Its many tiny facets give the crab a wide field of view.'],
  claw: ['Cheliped', 'The first pair of limbs ends in pincers. The larger one crushes hard prey, while the other can pick apart softer food.'],
  leg: ['Walking leg', 'Four pairs of jointed walking legs carry the crab sideways. The pointed tips grip rocks and uneven ground.'],
};

function run(renderer) {
  const scene = new THREE.Scene();
  scene.background = new Color('#243733');
  scene.fog = new THREE.FogExp2('#33433d', .081);
  const camera = new THREE.PerspectiveCamera(33.5, 1, .05, 78);
  const target = new Vector3(0, .45, .16);
  const initialOffset = new Vector3(2.85, 3.92, 7.72);
  camera.position.copy(target).add(initialOffset);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(target);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = .072;
  controls.minPolarAngle = .34;
  controls.maxPolarAngle = Math.PI / 2 - .077;
  controls.minDistance = 3.1;
  controls.maxDistance = 25;
  controls.rotateSpeed = .69;
  controls.zoomSpeed = .76;
  controls.update();

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.11;

  const ambient = new THREE.HemisphereLight('#cfebdf', '#8a6344', 2.08);
  const key = new THREE.DirectionalLight('#fff0d6', 2.75);
  key.position.set(-5.4, 9.5, 6.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -7;
  key.shadow.camera.right = 7;
  key.shadow.camera.top = 6;
  key.shadow.camera.bottom = -6;
  key.shadow.camera.near = .6;
  key.shadow.camera.far = 25;
  key.shadow.normalBias = .018;
  key.shadow.bias = -.00012;
  const rim = new THREE.DirectionalLight('#c3e4de', 2.05);
  rim.position.set(4, 5, -6);
  const fill = new THREE.DirectionalLight('#eed7bd', .33);
  fill.position.set(4, 1.4, 7);
  scene.add(ambient, key, rim, fill);

  makeTerrain(scene);
  const crab = makeCrab(createMaterials());
  scene.add(crab.root);
  const representatives = {
    shell: { object: crab.torso, point: new Vector3(-.25, .48, .00) },
    eye: { object: crab.eyes[1], point: new Vector3(.035, .15, .12) },
    claw: { object: crab.arms[1].palm, point: new Vector3(.1, .20, .52) },
    leg: { object: crab.legs[2].lower, point: new Vector3(0, .13, .52) },
  };
  const labels = document.querySelector('#anatomy');
  const labelTitle = document.querySelector('#anatomy-title');
  const labelDescription = document.querySelector('#anatomy-description');
  const stateLabel = document.querySelector('#state-label');
  const fullScreen = document.querySelector('#fullscreen');
  const fullScreenEnabled = document.fullscreenEnabled && typeof viewer.requestFullscreen === 'function';
  const stateLabels = { observe: 'OBSERVING', walk: 'WALKING', defend: 'DEFENSIVE STANCE', anatomy: 'ANATOMY VIEW' };
  let mode = 'observe';
  let walk = 0;
  let defend = 0;
  let framing = 1;
  let lastTime;
  let seconds = 0;
  const projected = new Vector3();

  function layoutLabels() {
    for (const pin of pins) {
      const rep = representatives[pin.dataset.part];
      projected.copy(rep.point);
      rep.object.localToWorld(projected);
      projected.project(camera);
      pin.style.left = `${THREE.MathUtils.clamp((projected.x / 2 + .5) * 100, 4, 79)}%`;
      pin.style.top = `${THREE.MathUtils.clamp((.5 - projected.y / 2) * 100, 11, 77)}%`;
    }
  }

  function setMode(next) {
    if (mode === next) return;
    mode = next;
    viewer.dataset.mode = mode;
    labels.hidden = mode !== 'anatomy';
    stateLabel.textContent = stateLabels[mode];
    for (const control of modes) control.setAttribute('aria-pressed', String(control.dataset.mode === mode));
  }

  for (const control of modes) control.addEventListener('click', () => setMode(control.dataset.mode));
  for (const pin of pins) {
    pin.addEventListener('click', () => {
      const [title, description] = partCopy[pin.dataset.part];
      labelTitle.textContent = title;
      labelDescription.textContent = description;
      for (const other of pins) other.setAttribute('aria-pressed', String(other === pin));
    });
  }

  function resetView() {
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(initialOffset, framing);
    controls.update();
  }

  function size() {
    const { clientWidth, clientHeight } = stage;
    if (!clientWidth || !clientHeight) return;
    const aspect = clientWidth / clientHeight;
    const previousFraming = framing;
    framing = Math.max(1, 1.30 / aspect);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.position.sub(controls.target).multiplyScalar(framing / previousFraming).add(controls.target);
    controls.update();
    renderer.setSize(clientWidth, clientHeight, false);
  }
  new ResizeObserver(size).observe(stage);
  size();
  document.querySelector('#reset').addEventListener('click', resetView);
  const keyboardView = new THREE.Spherical();
  const cameraOffset = new Vector3();
  canvas.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    cameraOffset.subVectors(camera.position, controls.target);
    keyboardView.setFromVector3(cameraOffset);
    switch (event.key) {
      case 'ArrowLeft': keyboardView.theta -= .14; break;
      case 'ArrowRight': keyboardView.theta += .14; break;
      case 'ArrowUp': keyboardView.phi -= .11; break;
      case 'ArrowDown': keyboardView.phi += .11; break;
      case '+':
      case '=': keyboardView.radius *= .88; break;
      case '-': keyboardView.radius /= .88; break;
      default: return;
    }
    event.preventDefault();
    keyboardView.phi = THREE.MathUtils.clamp(keyboardView.phi, controls.minPolarAngle, controls.maxPolarAngle);
    keyboardView.radius = THREE.MathUtils.clamp(keyboardView.radius, controls.minDistance, controls.maxDistance);
    cameraOffset.setFromSpherical(keyboardView);
    camera.position.copy(controls.target).add(cameraOffset);
    controls.update();
  });
  document.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key.toLowerCase() === 'r') resetView();
  });
  fullScreen.hidden = !fullScreenEnabled;
  if (fullScreenEnabled) {
    fullScreen.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement === viewer) await document.exitFullscreen();
        else await viewer.requestFullscreen();
      } catch {
        fullScreen.title = 'Fullscreen unavailable';
      }
    });
    document.addEventListener('fullscreenchange', () => {
      fullScreen.setAttribute('aria-label', document.fullscreenElement === viewer ? 'Exit fullscreen' : 'Enter fullscreen');
    });
  }

  renderer.setAnimationLoop((now) => {
    const dt = lastTime === undefined ? 0 : Math.min(.09, (now - lastTime) * .001);
    lastTime = now;
    seconds += dt;
    const ease = reducedMotion.matches ? 1 : 1 - Math.exp(-dt * 6.4);
    walk = mix(walk, mode === 'walk' ? 1 : 0, ease);
    defend = mix(defend, mode === 'defend' ? 1 : 0, ease);
    const motion = mode === 'walk' || !reducedMotion.matches ? 1 : 0;
    const travelingRoom = .36 + .64 * curve(camera.aspect, 1.18, 1.72);
    poseCrab(crab, seconds, walk, defend, motion, travelingRoom);
    controls.update();
    renderer.render(scene, camera);
    if (mode === 'anatomy') layoutLabels();
  });
}

try {
  run(new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false }));
} catch (error) {
  document.querySelector('#viewer-error').hidden = false;
  viewer.classList.add('unavailable');
  for (const control of [...modes, ...document.querySelectorAll('.view-actions button')]) control.disabled = true;
  document.querySelector('#state-label').textContent = 'VIEWER UNAVAILABLE';
  console.error(error);
}
