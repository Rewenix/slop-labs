// Puts the beach, the crab and the camera together and keeps them running.
import {
  DirectionalLight,
  MathUtils,
  OrbitControls,
  PCFShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { bumpVolume, cloudVolume } from './noise.js';
import { Sky } from './sky.js';
import { Camera35 } from './post.js';
import { Ground, Sand, sandTile, Tide, Tracks } from './beach.js';
import { Water } from './water.js';
import { Crab, loadParts } from './crab.js';
import { Walker } from './gait.js';
import { Arm } from './claws.js';
import { Brain } from './brain.js';
import { Dust, dunes, litter, Mussel } from './props.js';
import { Sound } from './sound.js';

export const TIERS = {
  low: {
    dpr: 1,
    pixels: 0.9e6,
    samples: 0,
    dof: false,
    taps: 16,
    shadow: 1024,
    sandGrid: 150,
    waterGrid: 70,
    pearl: 1024,
    hair: false,
    coarse: true,
    tracks: 512,
    tile: 512,
    sky: 256,
  },
  mid: {
    dpr: 1.5,
    pixels: 1.5e6,
    samples: 4,
    dof: true,
    taps: 28,
    shadow: 1536,
    sandGrid: 200,
    waterGrid: 100,
    pearl: 1024,
    hair: true,
    tracks: 768,
    tile: 1024,
    sky: 384,
  },
  high: {
    dpr: 2,
    pixels: 3.4e6,
    samples: 4,
    dof: true,
    taps: 48,
    shadow: 2048,
    sandGrid: 280,
    waterGrid: 140,
    pearl: 2048,
    hair: true,
    tracks: 1024,
    tile: 1024,
    sky: 512,
  },
};
const DAY = { low: 4, high: 58 },
  clamp = MathUtils.clamp,
  lerp = MathUtils.lerp,
  _a = new Vector3(),
  _b = new Vector3(),
  _c = new Vector3();
const breathe = () => new Promise(r => setTimeout(r)); // let the loading line repaint

export class App {
  constructor(canvas, { quality, reduced = false, progress = () => {}, state = () => {} } = {}) {
    this.canvas = canvas;
    this.reduced = reduced;
    this.progress = progress;
    this.state = state;
    this.time = 0;
    this.keys = new Set();
    this.follow = new Vector3();
    this.idle = 0;
    this.food = null;
    const r = (this.renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    r.outputColorSpace = SRGBColorSpace;
    r.info.autoReset = false;
    const gl = r.getContext(),
      dbg = gl.getExtension('WEBGL_debug_renderer_info'),
      name = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '',
      soft = /swiftshader|llvmpipe|lavapipe|software|basic render/i.test(name),
      small = Math.min(screen.width, screen.height) < 820 && matchMedia('(pointer: coarse)').matches,
      modest = /intel|uhd|iris|mali|adreno|powervr|vega \d+ |radeon\(tm\) graphics|radeon graphics/i.test(name);
    this.tierName = quality && TIERS[quality] ? quality : soft ? 'low' : small || modest ? 'mid' : 'high';
    this.q = { ...TIERS[this.tierName] };
    this.soft = soft && !quality;
    this.scale = 1;
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(30, 1, 1, 40000);
    this.sound = new Sound();
    this.sunAt = 0.42;
  }

  async load(url = './assets/crab.glb') {
    const { renderer: r, scene, q, progress } = this,
      aniso = Math.min(8, r.capabilities.getMaxAnisotropy());
    progress(0.04);
    const parts = loadParts(url, e =>
      progress(0.04 + 0.5 * (e.lengthComputable ? e.loaded / e.total : Math.min(1, e.loaded / 1.8e6))),
    );
    await breathe();
    const vol = { bump: bumpVolume() };
    await breathe();
    vol.cloud = cloudVolume();
    await breathe();
    const ground = (this.ground = new Ground());
    await breathe();
    const tile = (vol.tile = sandTile(q.tile, aniso));
    await breathe();
    const P = await parts;
    progress(0.62);
    await breathe();
    this.crab = new Crab(P, vol, q, aniso);
    progress(0.72);
    await breathe();
    this.sky = new Sky(r, scene, q.sky);
    this.tracks = new Tracks(r, q.tracks);
    this.tide = new Tide();
    this.sand = new Sand(ground, this.tracks, tile, vol.cloud, q);
    this.water = new Water(this.sand, vol.bump, q, this.sky.rt.texture);
    this.obstacles = litter(scene, ground, vol);
    dunes(scene, vol.cloud);
    scene.add(this.sand.mesh, this.water.mesh);
    this.crab.addTo(scene);
    this.dust = new Dust(scene, ground, q.hair ? 700 : 300);
    this.food = new Mussel(scene, ground);
    progress(0.8);
    await breathe();
    const L = (this.light = new DirectionalLight(0xffffff, 5));
    L.castShadow = true;
    L.shadow.mapSize.set(q.shadow, q.shadow);
    Object.assign(L.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 100 });
    L.shadow.bias = -0.0004;
    L.shadow.normalBias = 0.018;
    L.shadow.radius = 1.6;
    scene.add(L, L.target);
    this.post = new Camera35(r, { samples: q.samples, dof: q.dof, taps: q.taps });
    this.walker = new Walker(this.crab.rig, ground, this.obstacles, (l, k) => this.planted(l, k));
    this.arms = this.crab.rig.claws.map(c => new Arm(c));
    this.brain = new Brain(this.crab, this.walker, this.arms, this.world());
    this.brain.on.state = n => this.state(n);
    this.brain.on.ate = () => this.state('ate');
    this.brain.yaw = 0;
    this.walker.yaw = 0.16;
    this.walker.place();
    for (const l of this.walker.legs) {
      this.walker.home(l, 0, 0, 0.16, l.pos);
      l.pos.y = this.walker.floor(l.pos.x, l.pos.z) - 0.08;
    }
    this.food.onLand = (x, z, k) => {
      this.sound.thud(k);
      if (k > 0.5) {
        this.tracks.stamp(x, z, 0, 1.3, 0.8, 0.16, 0.1, 0.5);
        for (let i = 0; i < 14; i++) this.dust.emit(x, ground.y(x, z) + 0.05, z, 0, 34, 0, 60);
      }
    };
    this.controls = new OrbitControls(this.camera, this.canvas);
    Object.assign(this.controls, {
      enablePan: false,
      enableDamping: true,
      dampingFactor: 0.07,
      rotateSpeed: 0.62,
      zoomSpeed: 0.8,
      minDistance: 10,
      maxDistance: 110,
      minPolarAngle: 0.12,
      maxPolarAngle: 1.52,
    });
    this.setSun(this.sunAt);
    this.resize();
    this.frameUp();
    this.bind();
    this.simulate(1 / 60);
    this.sync(1 / 60);
    progress(0.86);
    await breathe();
    r.setRenderTarget(this.post.scene); // compile for the target we really draw to, or every shader gets built twice
    if (r.extensions.has('KHR_parallel_shader_compile')) await r.compileAsync(scene, this.camera);
    else r.compile(scene, this.camera);
    r.setRenderTarget(null);
    progress(0.97);
    await breathe();
    // Time one frame. The first also pays for texture uploads, so measure the second, and read a pixel
    // back to be sure it is finished: gl.finish() returns early in some browsers.
    const gl = r.getContext(),
      px = new Uint8Array(4),
      settle = () => {
        r.setRenderTarget(null);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      };
    this.draw();
    settle();
    const t0 = performance.now();
    this.draw();
    settle();
    this.firstFrame = performance.now() - t0;
    progress(1);
    if (!this.reduced && this.firstFrame < 80) {
      this.opening(); // slow machines start with the crab already out
      this.simulate(1 / 60);
      this.sync(1 / 60);
      this.draw();
    }
  }

  // the first thing you see: two eyes on wet sand, then the rest of it
  opening() {
    const W = this.walker,
      b = this.brain;
    b.buried = 1;
    b.sand = b.sandTo = 0.92;
    W.sink = 1;
    W.dig = 0.02;
    W.height = W.h = -0.92;
    W.pitch = W.p = -0.27;
    for (const l of W.legs) {
      W.home(l, W.x, W.z, W.yaw, l.pos, 0.88);
      l.pos.y = W.floor(l.pos.x, l.pos.z) - 6.3;
    }
    for (const a of this.arms) {
      a.pose('tuck', 0.03, 90);
      a.a = [...a.goal];
    }
    this.world().burrow(W.x, W.z, W.yaw, 1, 1, true);
    b.run(
      'emerge',
      (function* () {
        yield* b.wait(0.8);
        yield* b.emerge();
      })(),
      5,
    );
  }

  world() {
    if (this._world) return this._world;
    const T = this,
      W = {
        get camera() {
          return T.camera;
        },
        get tide() {
          return T.tide;
        },
        get food() {
          return T.food;
        },
        cameraYaw: () => Math.atan2(T.camera.position.x - T.walker.x, T.camera.position.z - T.walker.z),
        click: k => T.sound.click(k),
        crunch: k => {
          T.sound.crunch(k);
        },
        digging: on => {
          T.digging = on;
        },
        crumb: () => {
          const p = T.food.meat.position;
          for (let i = 0; i < 3; i++) T.dust.emit(p.x, p.y, p.z, 0, 4, 0, 14, -0.4);
        },
        pick: (x, z) => {
          _a.set(x, 0, z).applyMatrix4(T.crab.rig.body.matrixWorld);
          T.tracks.stamp(_a.x, _a.z, 0, 0.3, 0.2, 0.17, 0.07, 0.7);
        },
        burrow: (x, z, yaw, f, u, quiet) => {
          T.washed = false;
          const s = Math.sin(yaw),
            c = Math.cos(yaw);
          T.tracks.stamp(x - s * 0.5, z - c * 0.5, -yaw, 5.2, 3.9, -0.98 * f, 0.1 * f, 1.3 * f);
          if (!quiet) T.spray(4, u);
        },
        unburrow: (x, z, yaw, f) => {
          const s = Math.sin(yaw),
            c = Math.cos(yaw);
          T.tracks.stamp(x - s * 0.5, z - c * 0.5, -yaw, 5.0, 3.8, (T.washed ? 0.24 : 1.18) * f, 0.13 * f, 0.4 * f);
          T.spray(5, 0.5);
        }, // a wave may already have flattened the mound
        shakeOff: () => {
          const R = T.crab.rig.body.matrixWorld;
          for (let i = 0; i < 70; i++) {
            const a = Math.random() * 6.28,
              d = Math.random() * 3.6;
            _a.set(Math.cos(a) * d, 1.1, Math.sin(a) * d * 0.8).applyMatrix4(R);
            T.dust.emit(_a.x, _a.y, _a.z, Math.cos(a) * 10, 8, Math.sin(a) * 10, 40);
          }
        },
      };
    return (this._world = W);
  }
  spray(n, u) {
    const W = this.walker;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28,
        x = W.x + Math.cos(a) * 4.6,
        z = W.z + Math.sin(a) * 3.7;
      this.dust.emit(x, this.ground.y(x, z) + 0.1, z, Math.cos(a) * 34, 40 + 40 * (1 - u), Math.sin(a) * 34, 40, 0.5);
    }
  }
  planted(l, k) {
    const p = l.pos,
      a = Math.atan2(p.z - this.walker.z, p.x - this.walker.x);
    this.tracks.stamp(p.x, p.z, a, 0.25, 0.15, 0.2 + 0.14 * k, 0.07 + 0.05 * k, 0.6);
    this.sound.step(k);
    if (k > 0.7)
      for (let i = 0; i < 3; i++)
        this.dust.emit(p.x, p.y + 0.12, p.z, this.walker.vx * -0.4, 26 * k, this.walker.vz * -0.4, 26);
  }

  // ---- light
  setSun(t) {
    // 0 = sun on the horizon, 1 = high noon
    this.sunAt = t;
    const e = lerp(DAY.low, DAY.high, Math.pow(t, 1.15)),
      s = this.sky;
    s.set(e, -99 + t * 12);
    const L = this.light;
    L.color.copy(s.sunColor);
    L.intensity = lerp(6.2, 5.0, t);
    this.sunExposure = lerp(2.3, 1.42, Math.pow(t, 0.5));
    this.dust.m.uniforms.uLight.value.copy(s.sunColor).multiplyScalar(1.1).addScalar(0.35);
  }
  setAge(t) {
    this.crab.pigment.set(t);
  }

  // ---- camera
  frameUp() {
    const a = this.camera.aspect,
      d = this.homeDistance(),
      yaw = 0.44,
      pit = a < 1 ? 0.42 : 0.235;
    this.follow.set(this.walker.x, this.walker.y + 1.55, this.walker.z);
    this.controls.target.copy(this.follow);
    this.camera.position
      .set(Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit))
      .multiplyScalar(d)
      .add(this.follow);
    this.controls.update();
  }
  homeDistance() {
    const v = Math.tan((this.camera.fov * Math.PI) / 360);
    return clamp(Math.max(29, 9.8 / (v * this.camera.aspect)), 26, 80);
  }
  resize() {
    const w = this.canvas.clientWidth || 1,
      h = this.canvas.clientHeight || 1,
      dpr = Math.min(devicePixelRatio || 1, this.q.dpr, Math.sqrt(this.q.pixels / (w * h))) * this.scale;
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? lerp(42, 32, clamp((w / h - 0.5) / 0.5, 0, 1)) : 30;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    const s = this.renderer.getDrawingBufferSize(new Vector2());
    this.post.resize(s.x, s.y);
    this.dust.m.uniforms.uScale.value = s.y / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
  }

  // ---- what is under the pointer
  bind() {
    const c = this.canvas,
      ray = new Raycaster(),
      ndc = new Vector2();
    let down = null;
    const aim = e => {
      const b = c.getBoundingClientRect();
      ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2);
      ray.setFromCamera(ndc, this.camera);
      return ray.ray;
    };
    c.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch' && !down) return;
      const r = aim(e),
        hit = this.hit(r),
        g = hit ? hit.point : this.onGround(r);
      this.brain.pointer = g && g.distanceTo(this.follow) < 70 ? g.clone() : null;
      c.classList.toggle('over', !!hit);
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 9) down.moved = true;
    });
    c.addEventListener('pointerleave', () => {
      this.brain.pointer = null;
      c.classList.remove('over');
    });
    c.addEventListener('pointerdown', e => {
      this.idle = 0;
      if (e.isPrimary) down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
      else if (down) down.moved = true;
    });
    c.addEventListener('pointercancel', () => {
      down = null;
    });
    c.addEventListener('pointerup', e => {
      const d = down;
      if (!e.isPrimary) return;
      down = null;
      if (e.pointerType === 'touch') this.brain.pointer = null;
      if (!d || d.moved || performance.now() - d.t > 600) return;
      this.tap(aim(e));
    });
    c.addEventListener(
      'wheel',
      () => {
        this.idle = 0;
      },
      { passive: true },
    );
    const K = { ArrowLeft: 'l', a: 'l', ArrowRight: 'r', d: 'r', ArrowUp: 'u', w: 'u', ArrowDown: 'd', s: 'd' };
    addEventListener('keydown', e => {
      const k = K[e.key];
      if (!k || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|BUTTON|A)$/.test(document.activeElement?.tagName))
        return;
      this.keys.add(k);
      e.preventDefault();
      this.idle = 0;
    });
    addEventListener('keyup', e => {
      this.keys.delete(K[e.key]);
    });
    addEventListener('blur', () => this.keys.clear());
  }
  tap(ray) {
    this.idle = 0;
    const h = this.hit(ray);
    if (h) {
      this.brain.poke(h.point, h.part, h.side);
      return 'poke';
    }
    const g = this.onGround(ray);
    if (g && Math.hypot(g.x - this.walker.x, g.z - this.walker.z) < 90) {
      this.goTo(g.x, g.z);
      return 'walk';
    }
    return null;
  }
  goTo(x, z) {
    const b = this.brain;
    this.tracks.stamp(x, z, 0, 0.42, 0.4, 0.26, 0.13, 0.5);
    if (b.buried > 0.5) {
      b.poke(null, 'shell', 1);
      return;
    }
    if (b.rank > 1) return;
    b.walk(x, z);
  }
  onGround(ray) {
    if (ray.direction.y > -0.004) return null;
    let y = 0;
    for (let i = 0; i < 5; i++) {
      const t = (y - ray.origin.y) / ray.direction.y;
      _a.copy(ray.origin).addScaledVector(ray.direction, t);
      y = this.ground.y(_a.x, _a.z);
    }
    return _a.clone();
  }
  hit(ray) {
    // simple solids stand in for the detailed model
    const R = this.crab.rig;
    let best = null;
    const see = (t, part, side) => {
      if (t > 0 && (!best || t < best.t)) best = { t, part, side };
    };
    const o = _b.copy(ray.origin).applyMatrix4(R.inv).divide(E),
      d = _c.copy(ray.direction).transformDirection(R.inv).divide(E),
      A = d.dot(d),
      B = o.dot(d),
      C = o.dot(o) - 1,
      D = B * B - A * C;
    if (D > 0) see((-B - Math.sqrt(D)) / A, 'shell', 1);
    const seg = (m, x0, x1, r, part, side) => {
      const a = new Vector3(x0, 0, 0).applyMatrix4(m),
        b = new Vector3(x1, 0, 0).applyMatrix4(m),
        ba = b.clone().sub(a),
        oa = ray.origin.clone().sub(a),
        rd = ray.direction,
        bb = ba.dot(ba),
        bd = ba.dot(rd),
        bo = ba.dot(oa),
        ro = rd.dot(oa),
        oo = oa.dot(oa),
        k2 = bb - bd * bd,
        k1 = bb * ro - bo * bd,
        k0 = bb * oo - bo * bo - r * r * bb,
        h = k1 * k1 - k2 * k0;
      if (h < 0) return;
      const t = (-k1 - Math.sqrt(h)) / k2,
        y = bo + t * bd;
      if (y > 0 && y < bb) see(t, part, side);
      else {
        const oc = y <= 0 ? oa : ray.origin.clone().sub(b),
          q = rd.dot(oc),
          z = oc.dot(oc) - r * r,
          w = q * q - z;
        if (w > 0) see(-q - Math.sqrt(w), part, side);
      }
    };
    for (const c of R.claws) {
      seg(c.j[3].matrixWorld, 0.2, 4.6, 0.95, 'claw', c.side);
      seg(c.j[1].matrixWorld, 0, 2.3, 0.6, 'claw', c.side);
    }
    for (const l of R.legs) {
      seg(l.j[1].matrixWorld, 0, l.L.len[1], 0.5, 'leg', l.side);
      seg(l.j[3].matrixWorld, -1, l.L.len[3] + 1, 0.4, 'leg', l.side);
    }
    for (const e of R.eyes) seg(e.j.matrixWorld, 0.3, 0.7, 0.36, 'eye', e.side);
    if (best) best.point = ray.origin.clone().addScaledVector(ray.direction, best.t);
    return best;
  }

  // ---- actions behind the buttons
  feed() {
    const W = this.walker,
      f = this.food,
      b = this.brain;
    if (b.name === 'eat' || (b.rank > 3 && b.buried < 0.5)) return false;
    if (!f.active) {
      const c = this._world.cameraYaw();
      let x, z;
      for (let i = 0; i < 20; i++) {
        const a = c + (Math.random() - 0.5) * 1.9,
          d = 11 + Math.random() * 5;
        x = W.x + Math.sin(a) * d;
        z = W.z + Math.cos(a) * d;
        if (Math.hypot(x, z) < 34 && !this.obstacles.some(o => o.h > 0.5 && Math.hypot(x - o.x, z - o.z) < o.r + 6))
          break;
      }
      f.drop_at(x, z);
    }
    this.idle = 0;
    b.feed(f);
    return true;
  }
  provoke() {
    this.idle = 0;
    const p = this.camera.position.clone();
    p.y = 2;
    this.brain.poke(p, 'shell', 1);
    return true;
  }
  bury() {
    this.idle = 0;
    return this.brain.dig() !== false;
  }
  wave() {
    this.idle = 0;
    const t = this.tide;
    if (this.waveOut) return false;
    t.send(Math.min(62, this.walker.z + 18), 4.6);
    this.waveOut = true;
    return true;
  }

  // ---- the loop
  simulate(dt) {
    this.time += dt;
    this.idle += dt;
    const { walker: W, brain: b, tide } = this;
    tide.update(dt);
    if (this.keys.size && b.rank <= 1 && b.buried < 0.5) {
      const yaw = Math.atan2(this.camera.position.x - W.x, this.camera.position.z - W.z),
        k = this.keys,
        x = k.has('r') - k.has('l'),
        y = k.has('d') - k.has('u'),
        c = Math.cos(yaw),
        s = Math.sin(yaw);
      if (x || y) {
        if (b.name !== 'drive')
          b.run(
            'drive',
            (function* () {
              b.both('carry', 0.1, 60);
              for (;;) yield;
            })(),
            1,
          );
        b.quiet = 0;
        W.go(W.x + (x * c + y * s) * 8, W.z + (-x * s + y * c) * 8, 19);
      }
    } else if (b.name === 'drive') {
      W.stop();
      b.done();
    }
    const f = tide.front(W.x) - W.z;
    if (f > -13 && !this.wetFeet) {
      this.wetFeet = true;
      if (b.rank < 4) b.wave();
    }
    if (f < -24) {
      this.wetFeet = false;
    }
    if (tide.t > tide.w0.x + tide.w0.y) this.waveOut = false;
    if (f > 0) {
      this.food.wash();
      if (b.buried > 0.5) this.washed = true;
    }
    if (f > 0 && W.speed > 4 && Math.random() < dt * 14) this.sound.burst(1400, 0.8, 0.08, 0.12);
    b.update(dt);
    for (const a of this.arms) {
      a.update(dt, this.time);
      this.crab.rig.setClaw(a.claw, a.a, a.open);
    }
    W.update(dt);
    this.crab.rig.update();
    this.food.update(dt);
    this.dust.update(dt);
    this.crab.updateWhips(dt, this.time);
  }
  sync(dt) {
    // hand the simulation's results to the renderer
    const { walker: W, crab, sand, tide, light: L, camera: cam, controls } = this,
      R = crab.rig,
      B = sand.u.uBlob.value;
    crab.pigment.u.uBody.value.copy(R.inv);
    _a.set(0, 0.1, 0).applyMatrix4(R.body.matrixWorld);
    B[0].set(_a.x, _a.y, _a.z, 2.5);
    let i = 1;
    for (const c of R.claws)
      for (const [k, x, r] of [
        [3, 1.3, 0.95],
        [3, 3.6, 0.42],
        [2, 0.8, 0.6],
      ]) {
        _a.set(x, 0, 0).applyMatrix4(c.j[k].matrixWorld);
        B[i++].set(_a.x, _a.y, _a.z, r);
      }
    for (const l of R.legs) {
      _a.set(0.8, 0, 0).applyMatrix4(l.j[4].matrixWorld);
      B[i++].set(_a.x, _a.y, _a.z, 0.24);
    }
    W.legs.forEach((l, n) => {
      const p = l.pos;
      this.water.u.uFeet.value[n].set(p.x, p.z, l.up || this.brain.buried > 0.5 ? 0 : 1, n * 1.9);
    });
    this.tracks.update(W.x, W.z, dt, tide);
    sand.update(W.x, W.z, tide);
    L.target.position.set(W.x, W.y + 1, W.z);
    L.position.copy(this.sky.sun).multiplyScalar(48).add(L.target.position);
    _b.set(W.x, W.y + 1.55 - 0.7 * this.brain.buried, W.z);
    const k = 1 - Math.exp(-dt * 4.5);
    _c.copy(this.follow).lerp(_b, k);
    _a.copy(_c).sub(this.follow);
    this.follow.copy(_c);
    cam.position.add(_a);
    controls.target.copy(this.follow);
    if (!this.reduced && this.idle > 16) {
      const s = Math.min(1, (this.idle - 16) / 5) * 0.035 * dt;
      _a.copy(cam.position).sub(controls.target);
      const c = Math.cos(s),
        n = Math.sin(s);
      cam.position.set(_a.x * c + _a.z * n, _a.y, -_a.x * n + _a.z * c).add(controls.target);
    }
    controls.update(dt);
    const g = this.ground.y(cam.position.x, cam.position.z) + 0.9;
    if (cam.position.y < g) cam.position.y = g;
    const D = cam.position.distanceTo(controls.target);
    this.post.focus = D - 3;
    this.post.aperture = clamp(30 / D, 0.35, 1.5);
    this.post.final.u.uExposure.value = this.sunExposure;
    this.sound.frame(this.time, tide, W.z, this.digging);
  }
  draw() {
    this.renderer.info.reset();
    this.post.render(this.scene, this.camera, this.time);
  }

  start() {
    let last = null;
    const tick = now => {
      this.raf = requestAnimationFrame(tick);
      const raw = Math.max(0, now - (last ?? now)) / 1000;
      last = now; // frame clock only: it can trail performance.now()
      if (this.level !== this.wanted) this.setLevel(this.wanted); // resizing blanks the canvas, so do it just before drawing
      // the simulation is cheap, so it keeps real time however slowly frames are drawn
      const dt = Math.min(raw, 0.5),
        m = Math.ceil(dt / 0.034);
      for (let i = 0; i < m; i++) this.simulate(dt / m);
      this.sync(dt);
      this.draw();
      this.pace(raw);
    };
    this.raf = requestAnimationFrame(tick);
  }
  // Trade resolution and lens quality for smoothness on machines that need it. If two steps down change
  // nothing, the limit is not the GPU (a 30 fps battery saver, say), so put the quality back and stop.
  level = 0;
  wanted = 0;
  clock = { sum: 0, n: 0, warm: 0, before: 0, vain: 0, done: false };
  pace(raw) {
    const c = this.clock;
    if (c.done || raw > 0.5 || (c.warm += raw) < 1.2) return;
    c.sum += raw;
    if (++c.n < 45) return;
    const avg = c.sum / c.n;
    c.sum = c.n = 0;
    if (c.before) {
      if (avg > c.before * 0.93) c.vain++;
      else c.vain = 0;
      if (c.vain >= 2) {
        this.wanted = Math.max(0, this.level - 2);
        c.done = true;
        return;
      }
    }
    if (avg > 0.0235 && this.level < 5) {
      c.before = avg;
      this.wanted = this.level + 1;
      c.warm = 0.6;
    } else c.done = avg < 0.0195 || this.level === 5;
  }
  setLevel(n) {
    const q = this.q,
      L = [
        [1, q.taps, q.dof, q.samples],
        [0.82, q.taps, q.dof, q.samples],
        [0.68, 24, q.dof, q.samples],
        [0.58, 20, q.dof, 0],
        [0.58, 20, false, 0],
        [0.46, 20, false, 0],
      ][n];
    this.level = n;
    this.scale = L[0];
    this.post.configure({ taps: Math.min(L[1], q.taps), dof: L[2], samples: L[3] });
    this.resize();
  }
  stop() {
    cancelAnimationFrame(this.raf);
  }
}
const E = new Vector3(4.2, 1.45, 3.15);
