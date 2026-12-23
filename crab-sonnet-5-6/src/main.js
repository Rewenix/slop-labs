import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createBeach } from './beach.js';
import { Behaviour } from './behaviour.js';
import { Crab } from './crab.js';
import { createEffects } from './effects.js';
import { Gait } from './gait.js';
import { PALETTES, setPalette, updatePalette } from './materials.js';
import { groundHeight } from './terrain.js';

const canvas = document.getElementById('scene');
const loading = document.getElementById('loading');
const help = document.querySelector('.help');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (error) {
  loading.textContent = 'This crab needs WebGL, which your browser could not start.';
  throw error;
}
const coarsePointer = matchMedia('(pointer: coarse)').matches;
renderer.setPixelRatio(Math.min(devicePixelRatio, coarsePointer ? 1.6 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
camera.position.set(2.7, 2.55, 4.7);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0.42, 0.2);
Object.assign(controls, {
  enableDamping: true, dampingFactor: 0.08, enablePan: false,
  minDistance: 2.4, maxDistance: 13, minPolarAngle: 0.08, maxPolarAngle: 1.45,
});

const beach = createBeach(scene, renderer);
const effects = createEffects(scene, beach.sandMaterial);
const crab = new Crab();
scene.add(crab.root);
const gait = new Gait(crab);
const behaviour = new Behaviour({ crab, gait, effects, scene, obstacles: beach.obstacles });
gait.onStep = foot => {
  effects.tracks.add(foot, crab.root.rotation.y);
  if (behaviour.velocity.length() > 1.9) effects.spray.burst(foot, 3, 0.05, 0.6);
};
// With reduced motion requested, the crab stays put until asked to move.
behaviour.wander = !matchMedia('(prefers-reduced-motion: reduce)').matches;

function resize() {
  const width = innerWidth, height = innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  // Keep the whole crab in frame on tall screens.
  const narrow = Math.max(1, 1.2 / camera.aspect);
  camera.fov = Math.min(70, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(18)) * narrow)));
  camera.updateProjectionMatrix();
  effects.spray.material.uniforms.scale.value =
    (height * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
}
addEventListener('resize', resize);
resize();
// Upright phones also start a step further back.
if (camera.aspect < 0.75) camera.position.sub(controls.target).multiplyScalar(1.2).add(controls.target);

// ---- pointer --------------------------------------------------------------

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const pointers = new Set();
let press = null, lastTap = null, hover = null;

function rayFrom(event) {
  const box = canvas.getBoundingClientRect();
  ndc.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster.ray;
}

function groundPoint(ray) {
  if (ray.direction.y > -0.02) return null;
  let t = -ray.origin.y / ray.direction.y;
  const p = new THREE.Vector3();
  for (let i = 0; i < 6; i++) {
    ray.at(t, p);
    t += (groundHeight(p.x, p.z) - p.y) / ray.direction.y;
  }
  return t > 0 && t < 40 ? ray.at(t, p) : null;
}

canvas.addEventListener('pointerdown', event => {
  help.open = false;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  pointers.add(event.pointerId);
  if (pointers.size > 1) {
    // A second finger means a pinch, not a tap.
    if (press && !press.dragging) {
      press = null;
      controls.enableRotate = true;
    }
    return;
  }
  const onCrab = crab.hitTest(rayFrom(event));
  press = { id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now(), onCrab, dragging: false, moved: false };
  if (onCrab) {
    // Only rotation is held back, so a pinch that starts on the crab still zooms.
    controls.enableRotate = false;
    canvas.setPointerCapture(event.pointerId);
  }
}, { capture: true });

canvas.addEventListener('pointermove', event => {
  hover = { x: event.clientX, y: event.clientY, at: performance.now(), type: event.pointerType };
  if (!press || press.id !== event.pointerId) {
    if (event.pointerType === 'mouse' && !event.buttons) canvas.style.cursor = crab.hitTest(rayFrom(event)) ? 'grab' : '';
    return;
  }
  const slop = event.pointerType === 'mouse' ? 6 : 12;
  if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > slop) press.moved = true;
  if (!press.onCrab || !press.moved) return;

  const ray = rayFrom(event);
  if (!press.dragging) {
    // Drag on a plane facing the camera, so the grabbed spot stays under the finger.
    const centre = crab.body.getWorldPosition(new THREE.Vector3());
    const normal = camera.getWorldDirection(new THREE.Vector3()).negate();
    press.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, centre);
    const grabbed = ray.intersectPlane(press.plane, new THREE.Vector3()) ?? centre;
    press.offset = crab.root.position.clone().sub(grabbed);
    press.offset.y += 0.3;
    press.dragging = true;
    controls.enableZoom = false;
    behaviour.grab();
    canvas.style.cursor = 'grabbing';
  }
  const hit = ray.intersectPlane(press.plane, new THREE.Vector3());
  if (hit) {
    hit.add(press.offset);
    hit.y = Math.min(hit.y, 1.8);
    behaviour.dragTo(hit);
  }
});

function endPress(event, cancelled) {
  pointers.delete(event.pointerId);
  if (!pointers.size) controls.enableRotate = controls.enableZoom = true;
  if (!press || press.id !== event.pointerId) return;
  const { dragging, onCrab, moved, at } = press;
  press = null;
  controls.enableRotate = controls.enableZoom = true;
  canvas.style.cursor = '';
  if (dragging) { behaviour.release(); return; }
  if (cancelled || moved || performance.now() - at > 600) return;

  if (onCrab) {
    if (behaviour.buried) behaviour.toggleBurrow();
    else behaviour.threaten();
    return;
  }
  const point = groundPoint(rayFrom(event));
  if (!point) return;
  const now = performance.now();
  const double = lastTap && now - lastTap.at < 350 && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 32;
  lastTap = double ? null : { x: event.clientX, y: event.clientY, at: now };
  if (double) behaviour.feed(point);
  else behaviour.walkTo(point);
}
canvas.addEventListener('pointerup', event => endPress(event, false));
canvas.addEventListener('pointercancel', event => endPress(event, true));

// ---- keyboard and buttons -------------------------------------------------

const MOVES = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const keys = new Set();
let shift = false, wasSteering = false;
let colour = 'shore';

const burrowButton = document.querySelector('[data-action="burrow"]');
const wanderButton = document.querySelector('[data-action="wander"]');
const swatches = [...document.querySelectorAll('[data-colour]')];
const statusLine = document.getElementById('status');

function chooseColour(name) {
  colour = name;
  setPalette(name);
  swatches.forEach(swatch => swatch.setAttribute('aria-pressed', String(swatch.dataset.colour === name)));
}

const actions = {
  feed: () => behaviour.feed(),
  threaten: () => behaviour.threaten(),
  wave: () => behaviour.wave(),
  burrow: () => behaviour.toggleBurrow(),
  wander: () => {
    behaviour.wander = !behaviour.wander;
    if (!behaviour.wander && behaviour.action?.type === 'stroll') { behaviour.interrupt(); behaviour.target = null; }
  },
  colour: () => {
    const names = Object.keys(PALETTES);
    chooseColour(names[(names.indexOf(colour) + 1) % names.length]);
  },
};
const SHORTCUTS = { KeyF: 'feed', Space: 'threaten', KeyV: 'wave', KeyB: 'burrow', KeyR: 'wander', KeyC: 'colour' };

document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => actions[button.dataset.action]()));
swatches.forEach(swatch => swatch.addEventListener('click', () => chooseColour(swatch.dataset.colour)));

addEventListener('keydown', event => {
  shift = event.shiftKey;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  // Leave Space and Enter to whichever control has focus.
  if (event.code === 'Space' && event.target.closest?.('button, a, summary')) return;
  if (MOVES[event.code]) {
    keys.add(event.code);
    event.preventDefault();
  } else if (SHORTCUTS[event.code]) {
    if (!event.repeat) actions[SHORTCUTS[event.code]]();
    event.preventDefault();
  }
});
addEventListener('keyup', event => { shift = event.shiftKey; keys.delete(event.code); });
addEventListener('blur', () => {
  keys.clear();
  shift = false;
  if (press) endPress({ pointerId: press.id }, true);
  pointers.clear();
  controls.enableRotate = controls.enableZoom = true;
});

function steer() {
  let x = 0, y = 0;
  for (const code of keys) { x += MOVES[code][0]; y += MOVES[code][1]; }
  if (!x && !y) {
    if (wasSteering) behaviour.steer(null, false);
    wasSteering = false;
    return;
  }
  const forward = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
  const right = new THREE.Vector3(-forward.z, 0, forward.x);
  const direction = forward.multiplyScalar(y).addScaledVector(right, x).normalize();
  behaviour.steer(direction, shift);
  wasSteering = true;
}

// ---- loop -----------------------------------------------------------------

function lookTarget() {
  if (!hover || performance.now() - hover.at > 3500) return null;
  const ray = rayFrom({ clientX: hover.x, clientY: hover.y });
  return ray.at(camera.position.distanceTo(crab.root.position) * 0.75, new THREE.Vector3());
}

function step(dt) {
  steer();
  updatePalette(dt);
  behaviour.update(dt, { camera, lookAt: lookTarget() });
  effects.update(dt, behaviour.time);

  // Follow the crab, keeping the viewer's chosen angle and distance.
  if (!behaviour.carried) {
    const delta = new THREE.Vector3(crab.root.position.x, 0.42, crab.root.position.z).sub(controls.target);
    delta.multiplyScalar(1 - Math.exp(-2.4 * dt));
    controls.target.add(delta);
    camera.position.add(delta);
  }
  controls.update();
  beach.update(behaviour.time);

  if (statusLine.textContent !== behaviour.status) statusLine.textContent = behaviour.status;
  const buried = behaviour.buried;
  if (burrowButton.getAttribute('aria-pressed') !== String(buried)) {
    burrowButton.setAttribute('aria-pressed', String(buried));
    burrowButton.textContent = buried ? 'Come out' : 'Dig in';
  }
  wanderButton.setAttribute('aria-pressed', String(behaviour.wander));
}

let previous;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = previous === undefined ? 1 / 60 : Math.min(0.05, (now - previous) / 1000);
  previous = now;
  if (dt <= 0) return;
  step(dt);
  renderer.render(scene, camera);
  if (!loading.hidden) loading.hidden = true;
}
requestAnimationFrame(frame);

export { behaviour, camera, controls, crab, renderer, scene };
