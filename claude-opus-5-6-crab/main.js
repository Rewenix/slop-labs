import {
  ACESFilmicToneMapping, EquirectangularReflectionMapping, HDRLoader, LinearFilter, OrbitControls,
  PCFShadowMap, PMREMGenerator, PerspectiveCamera, Raycaster, SRGBColorSpace, Scene, TextureLoader,
  Vector2, Vector3, WebGLRenderer,
} from './vendor/three.js';
import { Beach, OCCLUSION, ROAM, sandHeight } from './src/beach.js';
import { Behaviour } from './src/behaviour.js';
import { Crab } from './src/crab.js';
import { clamp } from './src/math.js';
import { makeSnack } from './src/snack.js';

const $ = id => document.getElementById(id);
const canvas = $('view'), veil = $('veil'), say = $('say');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(pointer: coarse), (max-width: 700px)').matches;

const texture = file => new URL(`./textures/${file}`, import.meta.url).href;

async function loadTextures(renderer) {
  const loader = new TextureLoader();
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const sets = {};
  await Promise.all(['shell', 'under', 'legs', 'claws'].flatMap(name => {
    sets[name] = {};
    return ['color', 'normal', 'surface'].map(async kind => {
      const map = await loader.loadAsync(texture(`${name}-${kind}.webp`));
      if (kind === 'color') map.colorSpace = SRGBColorSpace;
      map.anisotropy = anisotropy;
      sets[name][kind] = map;
    });
  }));
  return sets;
}

async function start() {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const [textures, sky] = await Promise.all([loadTextures(renderer), new HDRLoader().loadAsync(texture('beach.hdr'))]);
  sky.mapping = EquirectangularReflectionMapping;
  sky.minFilter = sky.magFilter = LinearFilter;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(sky).texture;
  scene.environmentIntensity = 0.95;
  pmrem.dispose();

  const beach = new Beach(renderer, sky, small ? { cells: 190, grain: 1024, shadow: 1536 } : {});
  const crab = new Crab(textures, { detail: small ? 0.65 : 1 });
  crab.shadeWith(beach.uniforms, OCCLUSION);
  scene.add(beach.group, crab.root);
  const behaviour = new Behaviour(crab, beach, { restless: !calm });

  /* camera */
  const camera = new PerspectiveCamera(30, 1, 0.08, 80);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, {
    enablePan: false, enableDamping: true, dampingFactor: 0.07, rotateSpeed: 0.7,
    minDistance: 2.3, maxDistance: 16, minPolarAngle: 0.35, maxPolarAngle: 1.5,
  });
  const focus = new Vector3(0, 0.42, 0.15);
  controls.target.copy(focus);

  let scale = 1; // resolution scale, lowered if the device struggles
  let framing = 1; // distance at which the whole leg span fits this screen shape
  camera.position.set(0.5, 0.265, 1).normalize().add(focus);
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.75 : 2) * scale);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = clamp(30 + (1 - camera.aspect) * 26, 30, 44);
    camera.updateProjectionMatrix();
    const fit = clamp(2.25 / (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect), 6.1, 14);
    camera.position.sub(controls.target).multiplyScalar(fit / framing).add(controls.target);
    framing = fit;
  }
  resize();
  controls.update();
  new ResizeObserver(resize).observe(canvas);

  /* pointing */
  const ray = new Raycaster(), ndc = new Vector2(), hit = new Vector3(), local = new Vector3(), dir = new Vector3();

  function aimRay(event) {
    const box = canvas.getBoundingClientRect();
    ndc.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    ray.setFromCamera(ndc, camera);
  }

  // Ellipsoids around the body and claws are a kinder touch target than the exact mesh.
  function overCrab() {
    const blobs = [[crab.body, [0, 0.04, 0], [1.02, 0.4, 0.68]],
      ...crab.sides.map(({ claw }) => [claw.hand, [0.5, 0, 0], [0.6, 0.3, 0.24]])];
    return blobs.some(([part, centre, radii]) => {
      local.copy(ray.ray.origin);
      part.worldToLocal(local);
      dir.copy(ray.ray.origin).add(ray.ray.direction);
      part.worldToLocal(dir).sub(local);
      const o = [local.x - centre[0], local.y - centre[1], local.z - centre[2]].map((v, i) => v / radii[i]);
      const d = [dir.x, dir.y, dir.z].map((v, i) => v / radii[i]);
      const a = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2];
      return b < 0 && b * b - a * (o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - 1) > 0;
    });
  }

  function onSand() {
    const { origin, direction } = ray.ray;
    if (direction.y > -0.02) return null;
    let y = 0;
    for (let i = 0; i < 6; i++) {
      hit.copy(origin).addScaledVector(direction, (y - origin.y) / direction.y);
      y = sandHeight(hit.x, hit.z);
    }
    return Math.hypot(hit.x, hit.z) < 16 ? hit : null;
  }

  /* actions */
  function poke() {
    const did = behaviour.poke(camera.position.x, camera.position.z);
    say.textContent = did === 'flee' ? 'The crab runs away.' : 'The crab rears up and spreads its claws.';
  }

  function dropSnack() {
    if (behaviour.snacks.length >= 4) {
      say.textContent = 'There is plenty to eat already.';
      return;
    }
    // Somewhere between the crab and the viewer, clear of its claws.
    const towards = Math.atan2(camera.position.x - behaviour.x, camera.position.z - behaviour.z);
    let x, z, tries = 0;
    do {
      const a = towards + (Math.random() - 0.5) * 2, r = 2.1 + Math.random() * 0.8;
      x = behaviour.x + Math.sin(a) * r;
      z = behaviour.z + Math.cos(a) * r;
    } while (Math.hypot(x, z) > ROAM && ++tries < 30);
    if (Math.hypot(x, z) > ROAM) { x *= 0.4; z *= 0.4; }
    const snack = makeSnack();
    snack.position.set(x, sandHeight(x, z) + 1.9, z);
    snack.rotation.y = Math.random() * 6.28;
    scene.add(snack);
    behaviour.addSnack(snack);
    say.textContent = 'A shrimp lands on the sand.';
  }
  behaviour.onFed = () => { say.textContent = 'The crab finishes its snack.'; };

  $('poke').addEventListener('click', poke);
  $('snack').addEventListener('click', dropSnack);

  let press = null;
  canvas.addEventListener('pointerdown', e => {
    press = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
  });
  canvas.addEventListener('pointermove', e => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) press.moved = true;
    if (e.pointerType === 'touch' && !press) return;
    aimRay(e);
    const near = overCrab();
    canvas.style.cursor = press?.moved ? 'grabbing' : near ? 'pointer' : 'crosshair';
    // Follow the pointer with its eyes.
    behaviour.gaze = (behaviour.gaze ?? new Vector3()).copy(ray.ray.origin)
      .addScaledVector(ray.ray.direction, Math.max(1, camera.position.distanceTo(controls.target) - 1.3));
  });
  canvas.addEventListener('pointerleave', () => { behaviour.gaze = null; });
  canvas.addEventListener('pointerup', e => {
    const tap = press && e.isPrimary && !press.moved && e.timeStamp - press.t < 500;
    press = null;
    if (!tap) return;
    aimRay(e);
    if (overCrab()) { poke(); return; }
    const point = onSand();
    if (!point) return;
    beach.prints.add(point.x, point.z, 0, 0.1, 0.55);
    behaviour.walkTo(point.x, point.z);
    say.textContent = 'The crab walks over.';
  });
  canvas.addEventListener('pointercancel', () => { press = null; });

  /* keyboard */
  const held = new Set();
  const steps = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (steps[e.code]) { held.add(e.code); e.preventDefault(); }
    if (e.repeat) return;
    if (e.code === 'KeyP') poke();
    if (e.code === 'KeyF') dropSnack();
  });
  addEventListener('keyup', e => {
    if (held.delete(e.code) && !held.size && behaviour.goal?.driven) behaviour.goal = null;
  });
  addEventListener('blur', () => held.clear());

  function steer() {
    if (!held.size) return;
    let right = 0, ahead = 0;
    for (const code of held) { right += steps[code][0]; ahead += steps[code][1]; }
    if (!right && !ahead) return;
    const view = Math.atan2(controls.target.x - camera.position.x, controls.target.z - camera.position.z);
    const sin = Math.sin(view), cos = Math.cos(view), l = Math.hypot(right, ahead);
    behaviour.drive((ahead * sin - right * cos) / l, (ahead * cos + right * sin) / l);
  }

  /* frame loop */
  const shift = new Vector3();
  function advance(dt) {
    steer();
    for (let left = Math.min(dt, 0.1); left > 1e-6;) {
      const step = Math.min(left, 1 / 60);
      behaviour.update(step);
      left -= step;
    }
    beach.prints.update(dt);
    // The camera drifts along with the crab.
    shift.set(behaviour.x, 0.42 + sandHeight(behaviour.x, behaviour.z), behaviour.z).sub(controls.target)
      .multiplyScalar(1 - Math.exp(-3.4 * dt));
    controls.target.add(shift);
    camera.position.add(shift);
    controls.update(dt);
    const floor = sandHeight(camera.position.x, camera.position.z) + 0.16;
    if (camera.position.y < floor) camera.position.y = floor;
  }

  let last = 0, slow = 0, frames = 0, total = 0;
  function frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    advance(dt);
    renderer.render(scene, camera);
    // Trade resolution for smoothness on slower devices.
    total += dt;
    if (++frames === 45) {
      slow = total / frames > 1 / 40 ? slow + 1 : 0;
      if (slow >= 2 && scale > 0.5) { scale *= 0.82; slow = 0; resize(); }
      frames = total = 0;
    }
  }

  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    renderer.setAnimationLoop(null);
    fail('The browser dropped the 3D view. Reload the page to bring the crab back.');
  });

  await renderer.compileAsync(scene, camera);
  advance(1 / 60);
  renderer.render(scene, camera);
  document.body.classList.add('ready');
  last = performance.now();
  renderer.setAnimationLoop(frame);
}

function fail(message) {
  document.body.classList.remove('ready');
  document.body.classList.add('failed');
  veil.textContent = message;
}

start().catch(error => {
  console.error(error);
  fail(document.createElement('canvas').getContext('webgl2')
    ? 'The crab could not be loaded. Check your connection and reload the page.'
    : 'This page needs WebGL 2. Turn on hardware acceleration or try another browser.');
});
