import * as THREE from './three.module.min.js';
import { OrbitControls } from './OrbitControls.js';

const canvas = document.querySelector('#scene');
const wrap = document.querySelector('#scene-wrap');
const pinchButton = document.querySelector('#pinch');
const resetButton = document.querySelector('#reset');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
} catch (error) {
  document.querySelector('#fallback').hidden = false;
  pinchButton.disabled = true;
  resetButton.disabled = true;
}

if (renderer) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(33, 1, 0.1, 100);
  camera.position.set(6.7, 5.2, 8.5);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, .8, 0);
  controls.enableDamping = true;
  controls.dampingFactor = .06;
  controls.enablePan = false;
  controls.minDistance = 7;
  controls.maxDistance = 17;
  controls.minPolarAngle = .45;
  controls.maxPolarAngle = Math.PI / 2.03;
  controls.update();
  controls.saveState();

  scene.add(new THREE.HemisphereLight(0xfff8e9, 0x7d8f78, 2.0));
  const sun = new THREE.DirectionalLight(0xffe6c7, 3.0);
  sun.position.set(-4, 9, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -7; sun.shadow.camera.right = 7;
  sun.shadow.camera.top = 7; sun.shadow.camera.bottom = -7;
  sun.shadow.normalBias = .025;
  sun.shadow.bias = -.0001;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xc8e0cb, 1.2);
  fill.position.set(5, 4, -5);
  scene.add(fill);

  const mat = (color, roughness = .68, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const shellMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .56, metalness: .03 });
  const carmine = mat(0xa84631, .56);
  const darkRed = mat(0x783c2b, .7);
  const orange = mat(0xc86740, .56);
  const jointMat = mat(0x6d392a, .72);
  const cream = mat(0xe4b28b, .7);
  const black = mat(0x172820, .25);
  const shine = new THREE.MeshBasicMaterial({ color: 0xfff6df });
  const crab = new THREE.Group();
  scene.add(crab);
  const sphereGeo = new THREE.SphereGeometry(1, 24, 16);
  function ellipsoid(parent, material, pos, scale, rotation) {
    const mesh = new THREE.Mesh(sphereGeo, material);
    mesh.position.set(...pos); mesh.scale.set(...scale);
    if (rotation) mesh.rotation.set(...rotation);
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh);
    return mesh;
  }
  function tapered(parent, points, radii, material, segments = 28, sides = 10) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const positions = [], indices = [], normals = [];
    const reference = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= segments; i++) {
      const t = i / segments, p = curve.getPoint(t), tangent = curve.getTangent(t).normalize();
      let side = new THREE.Vector3().crossVectors(tangent, reference).normalize();
      if (side.lengthSq() < .001) side.set(1, 0, 0);
      const up = new THREE.Vector3().crossVectors(side, tangent).normalize();
      const f = t * (radii.length - 1), ri = Math.min(Math.floor(f), radii.length - 2);
      const radius = THREE.MathUtils.lerp(radii[ri], radii[ri + 1], f - ri);
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * Math.PI * 2;
        const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        positions.push(p.x + n.x * radius, p.y + n.y * radius, p.z + n.z * radius);
        normals.push(n.x, n.y, n.z);
        if (i < segments && j < sides) {
          const q = i * (sides + 1) + j;
          indices.push(q, q + sides + 1, q + 1, q + 1, q + sides + 1, q + sides + 2);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setIndex(indices); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }
  const noise = (x, z) => .5 + .5 * Math.sin(x * 13.7 + Math.sin(z * 9.2) * 2.3) * Math.sin(z * 15.9 - x * 4.1);
  const shellPositions = [], shellColors = [], shellIndices = [];
  const rings = 34, slices = 128;
  const baseColor = new THREE.Color(), darkColor = new THREE.Color(0x833b2d), lightColor = new THREE.Color(0xd67a4d);
  function shellPoint(r, a) {
    const scallop = 1 + .025 * Math.cos(a * 14) * Math.pow(r, 7);
    const x = Math.cos(a) * r * 1.43 * scallop;
    const z = Math.sin(a) * r * 1.03 * scallop;
    const y = 1.03 + .58 * Math.pow(Math.max(0, 1 - r * r), .67) + .018 * Math.sin(a * 8 + r * 14) * r;
    return [x, y, z];
  }
  for (let i = 0; i <= rings; i++) {
    const r = i / rings;
    for (let j = 0; j <= slices; j++) {
      const a = j / slices * Math.PI * 2;
      const [x, y, z] = shellPoint(r, a);
      shellPositions.push(x, y, z);
      const mottling = noise(x, z) * .34 + .16 * Math.sin(x * 4.2 + z * 3.1) + .2 * (1-r);
      baseColor.copy(darkColor).lerp(lightColor, THREE.MathUtils.clamp(.38 + mottling, 0, 1));
      shellColors.push(baseColor.r, baseColor.g, baseColor.b);
      if (i < rings && j < slices) {
        const q = i * (slices + 1) + j;
        shellIndices.push(q, q + 1, q + slices + 1, q + 1, q + slices + 2, q + slices + 1);
      }
    }
  }
  const shellGeo = new THREE.BufferGeometry();
  shellGeo.setAttribute('position', new THREE.Float32BufferAttribute(shellPositions, 3));
  shellGeo.setAttribute('color', new THREE.Float32BufferAttribute(shellColors, 3));
  shellGeo.setIndex(shellIndices); shellGeo.computeVertexNormals();
  const shell = new THREE.Mesh(shellGeo, shellMat); shell.castShadow = true; shell.receiveShadow = true; crab.add(shell);
  ellipsoid(crab, darkRed, [0,.99,0], [1.39,.33,1.01]);
  ellipsoid(crab, cream, [0,.81,.07], [1.16,.19,.8]);
  // Raised rim and the small teeth around the carapace edge.
  const rimPoints = [];
  for (let i = 0; i <= 128; i++) { const a = i / 128 * Math.PI * 2; const p = shellPoint(1, a); rimPoints.push(new THREE.Vector3(p[0], p[1] + .006, p[2])); }
  const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPoints), 128, .035, 6, false), darkRed); crab.add(rim);
  for (let side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const z = -.47 + i * .24, x = side * (1.33 - .25 * Math.abs(z));
      tapered(crab, [[x,1.07,z],[x + side*.14,1.065,z+.035],[x + side*.23,1.04,z+.09]], [.065,.05,.002], orange, 10, 7);
    }
  }
  // Subtle small shell flecks, each laid on the surface.
  const fleckMat = mat(0xe1a070, .8);
  for (let i = 0; i < 95; i++) {
    const a = i * 2.39996, r = .1 + .82 * Math.sqrt((i + .5) / 95);
    const p = shellPoint(r, a); const s = .012 + .012 * ((i * 17 % 11) / 10);
    ellipsoid(crab, fleckMat, [p[0],p[1]+.008,p[2]], [s*1.35,.007,s]);
  }
  // Walking legs: each segment has its own articulated taper and dark joint.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = .44 - i * .36;
      const start = [side*1.13, .86, z];
      const elbow = [side*(1.75 + .08*i), .78, z - .12];
      const knee = [side*(2.20 + .08*i), .77, z - .23 - .10*i];
      const ankle = [side*(2.48 + .09*i), .35, z - .18 - .14*i];
      const tip = [side*(2.66 + .09*i), .07, z - .07 - .16*i];
      ellipsoid(crab, jointMat, start, [.18,.15,.16]);
      tapered(crab, [start, [side*1.46,.86,z-.05], elbow], [.15,.18,.13], carmine);
      ellipsoid(crab, jointMat, elbow, [.14,.13,.14]);
      tapered(crab, [elbow, knee, ankle], [.14,.13,.075], i % 2 ? carmine : orange);
      ellipsoid(crab, jointMat, ankle, [.075,.075,.075]);
      tapered(crab, [ankle, [side*(2.56+.09*i),.18,z-.13-.15*i], tip], [.085,.065,.008], darkRed, 18);
    }
  }
  // Stalked eyes, with a bright catchlight on each glossy black eye.
  for (const side of [-1, 1]) {
    tapered(crab, [[side*.57,1.32,.76],[side*.61,1.60,.91],[side*.64,1.73,.95]], [.12,.095,.075], darkRed, 18);
    ellipsoid(crab, black, [side*.64,1.75,.97], [.105,.12,.105]);
    ellipsoid(crab, shine, [side*.615,1.795,1.058], [.025,.029,.012]);
    // Mouth parts under the front edge.
    tapered(crab, [[side*.12,.91,1.0],[side*.22,.83,1.06],[side*.30,.77,1.03]], [.055,.045,.01], jointMat, 12, 8);
    tapered(crab, [[side*.34,1.12,1.0],[side*.43,1.07,1.16],[side*.45,1.04,1.27]], [.018,.012,.002], darkRed, 12, 6);
  }
  const pincers = [];
  for (const side of [-1, 1]) {
    const a = [side*1.03,.96,.58], b = [side*1.57,1.02,1.04], c = [side*1.98,1.04,1.38];
    ellipsoid(crab, jointMat, a, [.22,.18,.19]);
    tapered(crab, [a,[side*1.31,1.02,.76],b], [.20,.23,.17], carmine);
    ellipsoid(crab, jointMat, b, [.17,.16,.17]);
    tapered(crab, [b,[side*1.8,1.06,1.18],c], [.18,.23,.22], orange);
    const claw = new THREE.Group(); claw.position.set(...c); crab.add(claw);
    ellipsoid(claw, carmine, [0,.03,.20], [.31,.26,.42], [0,side*.12,side*-.12]);
    ellipsoid(claw, orange, [side*.03,.10,.27], [.275,.17,.31], [0,side*.1,0]);
    // Lower fixed finger curves inward; the upper finger pivots at its base.
    tapered(claw, [[side*.13,-.09,.43],[side*.16,-.09,.67],[side*.08,-.04,.91],[side*.015,.02,1.02]], [.17,.135,.065,.003], carmine, 28);
    tapered(claw, [[side*.08,-.04,.72],[side*.06,-.015,.87],[side*.015,.02,1.02]], [.073,.047,.003], cream, 16);
    const finger = new THREE.Group(); finger.position.set(-side*.1,.14,.42); claw.add(finger);
    tapered(finger, [[0,0,0],[-side*.08,.05,.20],[-side*.08,.035,.43],[side*.06,-.06,.59]], [.16,.13,.075,.003], orange, 28);
    tapered(finger, [[-side*.08,.035,.42],[-side*.03,-.01,.52],[side*.06,-.06,.59]], [.07,.045,.003], cream, 14);
    pincers.push(finger);
  }

  // An understated sandy island gives the model a soft, believable contact shadow.
  const sand = new THREE.Mesh(new THREE.CircleGeometry(3.55, 96), mat(0xc8cbb8, .97));
  sand.rotation.x = -Math.PI / 2; sand.position.y = -.025; sand.receiveShadow = true; scene.add(sand);
  const pebbleMats = [mat(0x9da894), mat(0xb7b8a5), mat(0x899988)];
  const pebbles = [[-2.65,-1.7,.20],[-2.85,.9,.13],[2.5,-1.75,.21],[2.8,.0,.12],[-1.85,2.1,.12],[1.2,-2.35,.13],[-.9,-2.5,.1],[2.15,1.85,.13]];
  pebbles.forEach(([x,z,s],i) => {const pebble = ellipsoid(scene, pebbleMats[i%3], [x,s*.35,z], [s*1.4,s*.55,s]); pebble.rotation.y = i;});
  for (let i=0;i<60;i++) {
    const a=i*2.39996, r=2.2+(i%9)*.13, x=Math.cos(a)*r, z=Math.sin(a)*r;
    ellipsoid(scene, pebbleMats[i%3], [x,.007,z], [.012+(i%3)*.006,.005,.009+(i%4)*.004]);
  }

  const clock = new THREE.Clock();
  let pinchUntil = 0;
  function pinch() { pinchUntil = clock.getElapsedTime() + 1.25; }
  pinchButton.addEventListener('click', pinch);
  resetButton.addEventListener('click', () => controls.reset());
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX-down[0], e.clientY-down[1]) > 5) { down = null; return; }
    const rect = canvas.getBoundingClientRect();
    pointer.set((e.clientX-rect.left)/rect.width*2-1, -(e.clientY-rect.top)/rect.height*2+1);
    raycaster.setFromCamera(pointer,camera);
    if (raycaster.intersectObject(crab, true).length) pinch();
    down = null;
  });
  function resize() {
    const width = Math.max(1, wrap.clientWidth), height = Math.max(1, wrap.clientHeight);
    camera.aspect = width / height;
    // Mobile receives a little extra breathing room around the entire specimen.
    camera.fov = width < 500 ? 42 : 33;
    camera.updateProjectionMatrix(); renderer.setSize(width, height, false);
  }
  window.addEventListener('resize', resize); resize();
  function animate() {
    requestAnimationFrame(animate);
    const t = clock.getElapsedTime();
    const pinching = t < pinchUntil;
    const action = pinching ? Math.pow(Math.sin((pinchUntil-t)*Math.PI*2.4), 2) * .45 : 0;
    pincers.forEach((finger,i) => { finger.rotation.x = -.13 - action; finger.rotation.z = (i ? 1 : -1) * action * .15; });
    crab.position.y = reducedMotion ? 0 : Math.sin(t*1.25)*.025;
    crab.rotation.y = reducedMotion ? 0 : Math.sin(t*.55)*.018;
    controls.update(); renderer.render(scene, camera);
  }
  animate();
}
