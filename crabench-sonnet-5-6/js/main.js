// Renderer, camera, input and the frame loop.
import {
  ACESFilmicToneMapping, DoubleSide, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera,
  Raycaster, RingGeometry, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Behaviour } from './behavior.js';
import { Crab } from './crab.js';
import { clamp } from './noise.js';
import { createUI } from './ui.js';
import { createWorld } from './world.js';

const canvas = document.getElementById('scene');
const loading = document.getElementById('loading');
const touch = matchMedia('(pointer: coarse)').matches;

let renderer;
try {
  renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (error) {
  loading.textContent = 'This needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari.';
  throw error;
}
let pixelRatio = Math.min(devicePixelRatio, touch ? 1.75 : 2);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;

const scene = new Scene();
const camera = new PerspectiveCamera(33, innerWidth / innerHeight, 0.05, 200);
const world = createWorld(renderer, scene);
const crab = new Crab(world);
crab.reset(0, 0, 0.22);
scene.add(crab.root);
const behaviour = new Behaviour(crab, world, scene, camera);

/* ------------------------------------------------------------------ camera */

const controls = new OrbitControls(camera, canvas);
Object.assign(controls, {
  enableDamping: true,
  dampingFactor: 0.08,
  enablePan: false,
  minDistance: 2.1,
  maxDistance: 16,
  minPolarAngle: 0.12,
  maxPolarAngle: Math.PI / 2 - 0.07,
  rotateSpeed: 0.8,
});

/** Choose a lens and distance that keep the whole crab in frame at this window shape. */
function framing() {
  const aspect = innerWidth / innerHeight;
  camera.aspect = aspect;
  camera.fov = aspect < 0.8 ? 40 : 33;
  camera.updateProjectionMatrix();
  const halfWidth = Math.tan((camera.fov * Math.PI) / 360) * aspect;
  return {
    distance: clamp(2.05 / halfWidth, 6, 12.2),
    elevation: aspect < 0.8 ? 0.66 : 0.43,
  };
}

function resetView() {
  const { distance, elevation } = framing();
  const azimuth = 0.46;
  const height = world.height(crab.pos.x, crab.pos.y) + 0.24;
  controls.target.set(crab.pos.x, height, crab.pos.y);
  camera.position.set(
    crab.pos.x + Math.sin(azimuth) * Math.cos(elevation) * distance,
    height + Math.sin(elevation) * distance,
    crab.pos.y + Math.cos(azimuth) * Math.cos(elevation) * distance,
  );
  controls.update();
}
resetView();

const ui = createUI({ behaviour, crab, camera, resetView });
if (matchMedia('(pointer: fine)').matches) {
  document.getElementById('hint').textContent =
    'Click the sand to send the crab there, or click the crab to provoke it. Drag to look around. Arrow keys steer.';
}
if (matchMedia('(prefers-reduced-motion: reduce)').matches) ui.toggle('wander');

let wasPortrait = innerWidth < innerHeight;
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight, false);
  const portrait = innerWidth < innerHeight;
  if (portrait !== wasPortrait) resetView();
  else framing();
  wasPortrait = portrait;
});

/* ------------------------------------------------------------------ pointer */

const raycaster = new Raycaster();
const pointer = new Vector2();
const ground = new Vector3();

const marker = new Mesh(
  new RingGeometry(0.1, 0.128, 40).rotateX(-Math.PI / 2),
  new MeshBasicMaterial({ color: 0xfff1d8, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide }),
);
marker.visible = false;
scene.add(marker);
let markerAge = 1;

function aim(event) {
  pointer.set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2);
  camera.updateMatrixWorld();
  raycaster.setFromCamera(pointer, camera);
}

const crabHit = () => raycaster.intersectObjects(crab.pickables, false)[0];

function tap(event) {
  aim(event);
  ui.dismissHint();
  if (crabHit()) {
    behaviour.provoke();
  } else if (world.intersect(raycaster.ray, ground)) {
    behaviour.walkTo(ground);
    marker.position.set(behaviour.goal.point.x, 0, behaviour.goal.point.y);
    marker.position.y = world.height(marker.position.x, marker.position.z) + 0.022;
    markerAge = 0;
  }
}

const pointers = new Set();
let press = null;
let lastHover = 0;
let hoverAt = null; // where the mouse is resting over the beach
let hoverAge = 0;

function nameUnderMouse() {
  aim(hoverAt);
  const hit = crabHit();
  canvas.style.cursor = hit ? 'pointer' : '';
  ui.showName(hit?.object.userData.part ?? null, hoverAt.clientX, hoverAt.clientY);
}

function forgetMouse() {
  hoverAt = null;
  ui.showName(null);
}

canvas.addEventListener('pointerdown', event => {
  pointers.add(event.pointerId);
  press = pointers.size === 1 && event.button === 0
    ? { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now() }
    : null;
  forgetMouse();
});

canvas.addEventListener('pointermove', event => {
  if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 9) press = null;
  if (event.pointerType !== 'mouse' || event.buttons) return;
  hoverAt = { clientX: event.clientX, clientY: event.clientY };
  const now = performance.now();
  if (now - lastHover < 70) return;
  lastHover = now;
  nameUnderMouse();
  // The eyes follow the mouse across the sand.
  if (world.intersect(raycaster.ray, ground)) behaviour.look(ground.setY(ground.y + 0.25));
});

canvas.addEventListener('pointerleave', forgetMouse);

const release = event => {
  pointers.delete(event.pointerId);
  if (press && press.id === event.pointerId && event.type === 'pointerup' && performance.now() - press.time < 600) tap(event);
  if (press?.id === event.pointerId) press = null;
};
addEventListener('pointerup', release);
addEventListener('pointercancel', release);

/* ------------------------------------------------------------------ keyboard */

const MOVES = {
  ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
};
const SHORTCUTS = { KeyF: 'feed', KeyT: 'display', KeyL: 'labels', KeyR: 'reset' };
const held = new Set();

addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (MOVES[event.code]) {
    held.add(event.code);
    ui.dismissHint();
    event.preventDefault();
  } else if (event.code === 'Space' && !event.target.closest?.('button, a')) {
    event.preventDefault();
    if (!event.repeat) ui.toggle('snap');
  } else if (SHORTCUTS[event.code] && !event.repeat) {
    ui.toggle(SHORTCUTS[event.code]);
  }
});
addEventListener('keyup', event => held.delete(event.code));
addEventListener('blur', () => held.clear());

const forward = new Vector3();
function steerFromKeys() {
  let x = 0, y = 0;
  for (const code of held) {
    x += MOVES[code][0];
    y += MOVES[code][1];
  }
  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();
  // Screen-relative: up walks away from the viewer.
  behaviour.keys.set(forward.x * y - forward.z * x, forward.z * y + forward.x * x);
}

/* ------------------------------------------------------------------ loop */

const follow = new Vector3();
let last = null;
let slowFrames = 0;
let frames = 0;

renderer.setAnimationLoop(now => {
  const elapsed = last === null ? 0 : Math.max(0, (now - last) / 1000);
  last = now;
  const dt = Math.min(elapsed, 1 / 20);

  steerFromKeys();
  behaviour.update(dt);
  crab.update(dt);
  world.update(dt, crab);

  markerAge += dt;
  marker.visible = markerAge < 0.9;
  marker.material.opacity = Math.max(0, 1 - markerAge / 0.9) * 0.9;
  marker.scale.setScalar(1.6 - Math.min(1, markerAge * 3) * 0.6);

  follow.set(crab.pos.x, world.height(crab.pos.x, crab.pos.y) + 0.24, crab.pos.y)
    .sub(controls.target).multiplyScalar(1 - Math.exp(-2.2 * dt));
  controls.target.add(follow);
  camera.position.add(follow);
  controls.update();

  renderer.render(scene, camera);
  ui.update();
  if (hoverAt && (hoverAge += dt) > 0.2) {
    hoverAge = 0;
    nameUnderMouse();
  }

  // Trade a little sharpness for smoothness on slower graphics hardware.
  if (elapsed > 0 && elapsed < 0.5) {
    frames++;
    if (elapsed > 1 / 34) slowFrames++;
    if (frames >= 120) {
      if (slowFrames > 80 && pixelRatio > 1) {
        pixelRatio = Math.max(1, pixelRatio - 0.35);
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(innerWidth, innerHeight, false);
      }
      frames = slowFrames = 0;
    }
  }

  if (!loading.classList.contains('done')) loading.classList.add('done');
});
