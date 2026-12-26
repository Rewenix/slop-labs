import { LightPass } from './light.js';
import * as T from '../vendor/three.module.min.js';
import { makeForest, trunkAt } from './forests.js';
import { makeTextures, woodlandMaterials } from './materials.js';
import { growTrees } from './trees.js';
import { growGround } from './ground.js';
import { weather } from './weather.js';
import { breeze } from './breeze.js';
import { forage } from './forage.js';
import { createPaws } from './paws.js';
import { Squirrel } from './squirrel.js';
import { ChaseCamera } from './chase.js';
import { SquirrelShadow, shadeLandmark } from './shade.js';
import { createLandmark } from './landmarks.js';
import { createHawk, createFox } from './predators.js';
import { V, Visibility } from './mesh.js';
import { damp, wrap, dist } from './math.js';
import { clinging } from './motion.js';
import { cameraPoint } from './traverse.js';
import { gripSurface } from './wood.js';
import { Run } from './game.js';

const { sin, cos, min } = Math;
const tick = () => new Promise((resolve) => requestAnimationFrame(resolve));
// Three reuses one depth material for solid shadow casters. It can otherwise
// upload a previous forest's diffuse texture again on the next shadow pass.
// Only cutout leaves need a color map to determine their silhouette.
function opaqueDepth(renderer, object, camera, lightCamera, geometry, depthMaterial) {
  depthMaterial.map = null;
}
function disposeScene(scene) {
  const mats = new Set(),
    geos = new Set();
  scene.traverse((obj) => {
    if (obj.isInstancedMesh) obj.dispose();
    if (obj.geometry) geos.add(obj.geometry);
    if (obj.material) mats.add(obj.material);
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  scene.clear();
}
export class ForestView {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    const r = (this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    }));
    r.outputColorSpace = T.SRGBColorSpace;
    r.autoClear = false;
    r.info.autoReset = false;
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    this.cam = new T.PerspectiveCamera(73, 1, 0.028, 275);
    this.cam.layers.enable(1);
    this.cam.rotation.order = 'YXZ';
    this.clock = 0;
    this.scale = 1;
    this.auto = 1;
    this.sunView = V();
    this.mobile = matchMedia('(pointer:coarse)').matches;
    this.paws = createPaws({ lowDetail: this.mobile || settings.quality === 'low' });
    this.paws.gripRoot.traverse((child) => child.layers.set(1));
    this.post = new LightPass(r);
    this.scratch = new T.WebGLRenderTarget(4, 4);
  }
  resize(width = innerWidth, height = innerHeight) {
    if (!width || !height) return;
    const q = this.settings.quality;
    const target = q === 'high' ? 2700000 : q === 'low' ? 490000 : this.mobile ? 820000 : 1500000;
    const density = min(devicePixelRatio, q === 'low' ? 1.1 : 1.75, Math.sqrt(target / (width * height)));
    const scale = density * (q === 'auto' ? this.auto : 1);
    this.width = width;
    this.height = height;
    this.scale = scale;
    const W = Math.round(width * scale),
      H = Math.round(height * scale);
    if (W !== this.canvas.width || H !== this.canvas.height) this.renderer.setSize(W, H, false);
    this.cam.aspect = width / height;
    this.cam.updateProjectionMatrix();
  }
  async load(id, progress = () => {}) {
    const low = this.settings.quality === 'low' || (this.mobile && this.settings.quality !== 'high');
    if (this.world?.map.id === id && this.low === low) return;
    this.release();
    this.low = low;
    progress(0.08);
    await tick();
    const w = (this.world = makeForest(id)),
      cfg = w.map;
    const scene = (this.scene = new T.Scene());
    scene.fog = new T.FogExp2(cfg.fog, cfg.fogDensity * 0.89);
    scene.background = new T.Color(cfg.fog);
    this.sun = new T.DirectionalLight(cfg.sunlight, 3.8);
    const sun = this.sun;
    sun.position
      .set(...cfg.sun)
      .normalize()
      .multiplyScalar(118);
    sun.castShadow = true;
    const sh = sun.shadow;
    const size = min(this.renderer.capabilities.maxTextureSize, low ? 2048 : 3072);
    sh.mapSize.set(size, size);
    sh.bias = -0.000234;
    sh.normalBias = 0.044;
    Object.assign(sh.camera, { left: -63, right: 63, bottom: -62, top: 69, near: 1, far: 240 });
    sh.camera.updateProjectionMatrix();
    scene.add(sun, sun.target, new T.HemisphereLight(cfg.sky, cfg.ground, 1.66));
    const load = makeTextures(this.renderer, low);
    this.landmarks = w.landmarks.map((l) => {
      const model = createLandmark(l.kind);
      model.object.position.set(l.x, l.y, l.z);
      model.object.rotation.y = l.angle;
      l.colliders = model.colliders;
      scene.add(model.object);
      return model;
    });
    progress(0.25);
    await tick();
    const textures = (this.textures = await load);
    this.m = woodlandMaterials(cfg, textures, sun, low);
    for (const landmark of this.landmarks) shadeLandmark(landmark.object, this.m.uniforms);
    progress(0.4);
    await tick();
    this.visibility = new Visibility();
    this.canopy = growTrees(w, scene, this.m, this.visibility, low);
    progress(0.57);
    await tick();
    this.ground = growGround(w, scene, this.m, low, this.visibility);
    progress(0.66);
    await tick();
    this.water = weather(scene, w, this.m, textures, low);
    this.breeze = breeze(w, scene, this.m, textures, low);
    this.food = forage(w, scene, this.paws.scene, low);
    scene.traverse((o) => {
      if (o.castShadow && o.material?.map && !o.material.alphaTest) o.onBeforeShadow = opaqueDepth;
      // Small near-camera details are sub-pixel in the lake reflection.
      if (
        o.parent?.name === 'Acorns' ||
        o.material === this.m.plants ||
        o.material === this.m.details ||
        o.material === this.m.outerLeaves ||
        o.material === this.m.twigStrips ||
        o.name === 'Near twigs' ||
        o.name === 'Pollen' ||
        o.name === 'Falling leaves'
      )
        o.layers.set(1);
    });
    this.foxes = Array.from({ length: cfg.id === 0 ? 1 : 2 }, () => createFox());
    this.bird = createHawk();
    for (const animal of [...this.foxes, this.bird]) scene.add(animal.object);
    progress(0.8);
    await Promise.all(this.landmarks.map((l) => l.ready));
    await tick();
    const r = this.renderer;
    this.cam.position.set(w.spawn.x, w.spawn.y + 0.5, w.spawn.z);
    this.cam.rotation.set(-0.15, 0, 0, 'YXZ');
    // Bake one high resolution sun pass. It stays fixed to the forest, so
    // running, gliding and mobile camera motion never re-render this depth map.
    this.visibility.update(null);
    r.shadowMap.needsUpdate = true;
    r.setRenderTarget(this.scratch);
    r.clear();
    r.render(scene, this.cam);
    this.m.uniforms.shadows.value = sh.map.texture;
    r.setRenderTarget(null);
    scene.add(this.paws.gripRoot);
    this.squirrel = new Squirrel(this.paws.coat, this.m.uniforms, low);
    this.shade = new SquirrelShadow(this.squirrel, this.m.uniforms, low);
    scene.add(this.squirrel.object);
    progress(0.96);
    await tick();
  }
  newRun(practice, emit) {
    this.run = new Run(this.world, practice, emit);
    this.chase = new ChaseCamera(this.world, this.run.move.bark.wood);
    this.squirrel.reset();
    this.fov = 73;
    this.clock = 0;
    this.headAngle = 0;
    this.lastGrip = null;
    this.sway = null;
    this.resize();
    return this.run;
  }
  camera(dt) {
    const p = this.run.p,
      cam = this.cam;
    const k = this.settings.reduced ? 0.14 : 1;
    const bob = (sin(p.step) * p.bob * 0.021 + sin(this.clock * 2.7) * 0.006 - p.bounce) * k;
    const roll = k * (p.bank + p.bob * 0.007 * cos(p.step * 0.5));
    const fov = 73 + (clinging(p) ? 2 : 0) + k * (p.glide * 6.4 + min(p.speed * 0.32, 5.8) + p.impact * 0.89);
    this.fov = damp(this.fov, fov, 6, dt);
    cam.fov = this.fov;
    cam.updateProjectionMatrix();
    const pos = cameraPoint(p);
    if (p.mode === 'cling') pos.addScaledVector(p.frame.normal, bob * 0.56);
    else pos.y += bob;
    this.headAngle = damp(this.headAngle, p.mode === 'climb' ? p.vy * 0.015 : 0, 7, dt);
    const pitch = p.pitch + k * (sin(p.step * 0.5) * p.bob * 0.005 + this.headAngle * cos(p.pitch));
    const desired = new T.Quaternion().setFromEuler(new T.Euler(pitch, -p.yaw, p.roll + roll, 'YXZ'));
    const grip = p.mode === 'cling' ? p.branch : p.tree;
    // Keep local look responsive through a catch or release. Fade the old
    // head orientation out along the shortest arc, including inverted leaps.
    if (grip !== this.lastGrip) {
      const offset = cam.quaternion.clone().multiply(desired.clone().invert());
      const angle = 2 * Math.acos(Math.min(1, Math.abs(offset.w)));
      const delta = cam.position.clone().sub(pos);
      const slide = 0.135 + Math.min(0.18, delta.length() * 0.125);
      this.sway = { offset, delta, slide, time: 0, length: Math.max(slide, 0.165 + angle * 0.106) };
      this.lastGrip = grip;
    }
    cam.quaternion.copy(desired);
    cam.position.copy(pos);
    if (this.sway) {
      const m = this.sway;
      m.time += dt;
      const weight = 1 - T.MathUtils.smoothstep(m.time, 0, m.length);
      cam.quaternion.premultiply(new T.Quaternion().slerp(m.offset, weight));
      cam.position.addScaledVector(m.delta, 1 - T.MathUtils.smoothstep(m.time, 0, m.slide));
      if (!weight) this.sway = null;
    }
    // A close branch still occludes the view. Keep the near plane outside
    // the wood during brief changes from an upright to a prone posture.
    this.run.move.bark.wood.clearEye(cam.position);
    cam.updateMatrixWorld();
  }
  draw(dt, custom = false, showHands = true) {
    const { renderer: r, cam, run, scene, m } = this;
    const p = run.p;
    this.clock += dt;
    const time = this.clock;
    const actor = this.settings.thirdPerson ? this.squirrel : null;
    if (actor) {
      const grip = gripSurface(p, true);
      actor.update(run, grip, time, dt, this.settings.reduced);
      if (!custom) this.chase.update(cam, p, actor.focus, grip, dt, this.settings.reduced);
      showHands = false;
    } else {
      if (this.squirrel.ready) {
        this.squirrel.reset();
        this.chase.reset();
        // A perspective switch should never interpolate through the animal.
        this.lastGrip = p.mode === 'cling' ? p.branch : p.tree;
        this.sway = null;
      }
      if (!custom) this.camera(dt);
    }
    cam.updateMatrixWorld();
    m.uniforms.seconds.value = time;
    const level =
      this.settings.quality === 'low' ? 0.62 : this.settings.quality === 'auto' ? 0.38 + 0.62 * this.auto : 1;
    this.visibility.update(cam, level);
    this.ground(cam.position, level);
    m.uniforms.mainEye.value.copy(cam.position);
    m.uniforms.follow.value = actor ? 1 : 0;
    const brush = this.canopy(cam.position, dt, p, actor);
    this.breeze(this.canvas.height, p, this.settings.reduced);
    for (const l of this.landmarks) l.update?.(time);
    this.food.update(run, cam, time, brush, actor);
    const animal = (model, f, i) => {
      const d = dist(f, cam.position);
      const obj = model.object;
      obj.visible = d < 68;
      if (!obj.visible) return;
      obj.position.set(f.x, f.y, f.z);
      obj.rotation.set(f.pitch, f.yaw, f.roll, 'YXZ');
      model.update({
        dt,
        time: time + i * 1.83,
        speed: f.speed,
        alert: f.alert,
        attack: f.attack,
        turn: f.turn,
        grounded: f.kind === 'fox',
        distance: d,
      });
    };
    this.foxes.forEach((v, i) => animal(v, run.hunt.foxes[i], i));
    animal(this.bird, run.hunt.hawk, 2);
    if (showHands) {
      const sunDirection = this.sunView
        .copy(m.uniforms.lightDir.value)
        .transformDirection(cam.matrixWorldInverse);
      this.paws.update({
        dt,
        time,
        camera: cam,
        grip: gripSurface(p),
        wood: run.move.bark.wood,
        aspect: cam.aspect,
        mode: p.mode,
        speed: p.speed,
        vy: p.vy,
        strafe: p.lean,
        turn: p.turn,
        pitch: p.pitch,
        reach: sin(p.reach * Math.PI),
        dig: run.dig,
        stashPose: this.food.pose,
        impact: p.impact,
        sun: this.sun.color,
        sunDirection,
        barkAngle: wrap(p.theta + Math.PI - p.yaw),
        barkRadius: p.tree ? trunkAt(p.tree, p.h).r : 0.8,
        light: 0.82,
        reducedMotion: this.settings.reduced,
      });
    } else this.paws.gripRoot.visible = false;
    brush.clearPaws(actor?.object || this.paws.gripRoot);
    r.info.reset();
    if (actor) this.shade.render(r, actor);
    this.water?.render(r, cam, level < 0.82 ? 'low' : this.settings.quality);
    r.setRenderTarget(null);
    this.post.start(r);
    r.render(scene, cam);
    this.post.finish(this);
    if (showHands) {
      r.clearDepth();
      r.render(this.paws.scene, this.paws.camera);
    }
  }
  release() {
    if (!this.world) return;
    this.sun.shadow.dispose();
    for (const l of this.landmarks || []) l.dispose();
    for (const v of [...(this.foxes || []), this.bird].filter(Boolean)) {
      v.object.removeFromParent();
      v.dispose();
    }
    this.paws.gripRoot.removeFromParent();
    this.shade?.dispose();
    this.food?.dispose();
    this.water?.dispose();
    disposeScene(this.scene);
    for (const t of Object.values(this.textures || {})) t.dispose();
    this.scene = null;
    this.world = null;
    this.visibility = this.ground = this.food = this.m = this.textures = null;
    this.foxes = this.bird = this.landmarks = this.run = this.water = this.canopy = this.breeze = null;
    this.squirrel = this.chase = this.shade = null;
  }
  dispose() {
    this.release();
    this.post.dispose();
    this.paws.dispose();
    this.scratch.dispose();
    this.renderer.dispose();
  }
}
