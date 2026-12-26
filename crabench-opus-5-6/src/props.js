// Things on the beach: pebbles, shells, rocks, a mussel to eat, and flying sand.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector3,
  GLSL3,
  SRGBColorSpace,
} from 'three';
import { periodicFbm, rng } from './noise.js';

const hex = (h, k = 1) => new Color().setStyle(h, SRGBColorSpace).multiplyScalar(k);

// Build a surface from a function of (u, v), with normals from its own slope
function sheet(nu, nv, f, wrapU = false) {
  const p = [],
    n = [],
    uv = [],
    idx = [],
    a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    e = 1e-3;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = i / nu,
        v = j / nv;
      f(u, v, a);
      p.push(a.x, a.y, a.z);
      const u1 = Math.min(1, u + e),
        u0 = Math.max(0, u - e),
        v1 = Math.min(1, v + e),
        v0 = Math.max(0, v - e);
      f(wrapU ? u + e : u1, v, b);
      f(wrapU ? u - e : u0, v, c);
      b.sub(c);
      f(u, v1, a);
      f(u, v0, c);
      a.sub(c);
      c.crossVectors(b, a).normalize();
      if (!isFinite(c.x) || c.lengthSq() < 0.5) c.set(0, 1, 0);
      n.push(c.x, c.y, c.z);
      uv.push(u, v);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const q = j * (nu + 1) + i;
      idx.push(q, q + 1, q + nu + 1, q + 1, q + nu + 2, q + nu + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function pebble(seed, rough, detail, crag = 0) {
  const N = periodicFbm(3, 3, seed),
    C = crag ? periodicFbm(4, 4, seed + 5, 0.55) : null,
    q = new Vector3();
  return sheet(
    detail,
    Math.round(detail * 0.6),
    (u, v, o) => {
      const a = u * 6.283185,
        b = (v * 0.998 + 0.001) * 3.141593;
      q.set(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a));
      let s = 1 + N(q.x * 0.21 + 0.5, q.y * 0.21 + 0.5, q.z * 0.21 + 0.5) * rough;
      if (C) {
        const c = C(q.x * 0.27 + 0.5, q.y * 0.27 + 0.5, q.z * 0.27 + 0.5);
        s += (0.5 - Math.abs(c) * 2.4) * crag + (Math.round(c * 7) / 7) * crag * 0.9;
      }
      o.set(q.x * s, q.y * s, q.z * s);
    },
    true,
  );
}

// speckled, banded or plain stone, wet towards the sea
function stoneMaterial(cloud, bump) {
  const m = new MeshPhysicalMaterial({ roughness: 0.62, clearcoat: 0.7, clearcoatRoughness: 0.22 });
  m.onBeforeCompile = s => {
    s.uniforms.tCloud = { value: cloud };
    s.uniforms.tBump = { value: bump };
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vO, vN0; varying float vI, sBig; varying vec3 vWP;',
      )
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vO = position * sc; sBig = sc.x; vN0 = normal; vI = fract(float(gl_InstanceID) * .618034); vWP = (instanceMatrix * vec4(position, 1.)).xyz;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vO, vN0; varying float vI; varying vec3 vWP; varying float sBig; uniform highp sampler3D tCloud, tBump; float sAo, sRough, sCoat; vec3 sBump;',
      )
      .replace(
        '#include <color_fragment>',
        `
          #include <color_fragment>
          {
            vec3 q = vO + vI * 17.;
            vec4 a = texture(tCloud, q * .11), b = texture(tCloud, q * .5), c = texture(tBump, q * .9);
            float band = smoothstep(.46, .54, fract(q.y * .55 + a.r * 1.7 + vI * 3.)) * step(.55, fract(vI * 7.3));
            vec3 k = diffuseColor.rgb;
            k *= .95 + .62 * a.g;
            k = mix(k, k * 1.7 + .05, band * .45);
            k = mix(k, vec3(.62, .58, .52), smoothstep(.55, .95, b.b) * step(.4, fract(vI * 3.1)) * .55);
            k = mix(k, k * .35, smoothstep(.6, .8, b.r) * .6);
            k *= .85 + .3 * c.a;
            sAo = smoothstep(-.2, .9, vN0.y + .55);
            float big = smoothstep(5., 8., sBig); // boulders: matt, streaked, barnacled above, weedy below
            vec4 d = texture(tCloud, vWP * .021), e = texture(tCloud, vWP * .085), f = texture(tBump, vWP * .20);
            vec3 rk = mix(vec3(.060, .058, .056), vec3(.20, .185, .165), smoothstep(.3, .7, d.g * .6 + e.r * .4));
            rk = mix(rk, vec3(.055, .060, .018), smoothstep(.52, .66, d.r + .22 - vN0.y * .22) * .8);
            rk = mix(rk, vec3(.50, .47, .41), smoothstep(.25, .7, f.a) * smoothstep(.46, .62, e.g + vN0.y * .12) * .75);
            rk *= .55 + .75 * e.a;
            k = mix(k, rk, big);
            sRough = mix(.62, .92, big);
            sCoat = mix(1., .22, big);
            sBump = (vec3(e.a, texture(tCloud, vWP * .085 + .37).a, texture(tCloud, vWP.zxy * .085 + .11).a) - .5) * 1.5 * big + (f.rgb - .5) * 2. * big;
            diffuseColor.rgb = k * mix(.55, 1., sAo);
          }
        `,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal - (viewMatrix * vec4(sBump, 0.)).xyz);')
      .replace(
        '#include <lights_physical_fragment>',
        '#include <lights_physical_fragment>\n material.clearcoat *= sCoat;',
      )
      .replace(
        '#include <aomap_fragment>',
        'reflectedLight.indirectDiffuse *= mix(.35, 1., sAo); reflectedLight.indirectSpecular *= mix(.2, 1., sAo); clearcoatSpecularIndirect *= mix(.2, 1., sAo);',
      );
  };
  m.customProgramCacheKey = () => 'stone';
  return m;
}

export function litter(scene, ground, vol, seed = 41) {
  const r = rng(seed),
    stones = [],
    obstacles = [],
    mat = stoneMaterial(vol.cloud, vol.bump),
    tones = ['#6f6a63', '#8a7f70', '#3d3f44', '#a08a6c', '#7a5546', '#b3a894', '#55524d', '#94694f'];
  const add = (x, z, rad, flat, tone) => {
    const a = 0.78 + r() * 0.44,
      b = 0.78 + r() * 0.44,
      h = rad * flat;
    stones.push({
      x,
      z,
      sx: rad * a,
      sy: h,
      sz: rad * b,
      y: ground.y(x, z) + h * (0.18 + r() * 0.3),
      rot: r() * 6.28,
      tone: tone || tones[(r() * tones.length) | 0],
      kind: (r() * 3) | 0,
    });
    return stones.at(-1);
  };
  // small drifts of pebbles, and a few to step over near the middle
  for (const [cx, cz, n, s] of [
    [-17, -11, 12, 5],
    [21, 6, 9, 4],
    [-26, 17, 9, 5],
    [12, -27, 10, 7],
    [30, -20, 8, 5],
  ])
    for (let i = 0; i < n; i++)
      add(cx + (r() + r() - 1) * s * 2, cz + (r() + r() - 1) * s, 0.22 + r() * r() * 1.1, 0.5 + r() * 0.25);
  for (let i = 0; i < 26; i++) {
    const a = r() * 6.28,
      d = 8 + r() * 46;
    add(Math.cos(a) * d, Math.sin(a) * d, 0.12 + r() * 0.24, 0.6);
  }
  add(-13.5, -9.5, 2.5, 0.62, '#4a4c50');
  add(24, 9.5, 2.0, 0.6, '#8a7f70');
  add(-31, 13, 3.1, 0.6, '#6b5a4c');
  for (const [x, z, s] of [
    [-78, -66, 17],
    [-98, -78, 25],
    [-60, -84, 11],
    [92, -92, 21],
    [118, -76, 14],
    [150, -120, 34],
    [-165, -110, 38],
    [-120, 40, 10],
    [140, 90, 15],
  ]) {
    const k = add(x, z, s, 0.55, '#3f3d3a');
    k.y = ground.y(x, z) - s * 0.08;
    k.kind = 3;
  }
  const kinds = [pebble(61, 0.55, 24), pebble(62, 0.75, 24), pebble(63, 0.4, 24), pebble(64, 1.1, 72, 0.2)],
    M = new Matrix4(),
    Q = new Quaternion(),
    P = new Vector3(),
    S = new Vector3(),
    up = new Vector3(0, 1, 0);
  kinds.forEach((g, k) => {
    const list = stones.filter(s => s.kind === k);
    if (!list.length) return;
    const im = new InstancedMesh(g, mat, list.length);
    list.forEach((s, i) => {
      im.setMatrixAt(i, M.compose(P.set(s.x, s.y, s.z), Q.setFromAxisAngle(up, s.rot), S.set(s.sx, s.sy, s.sz)));
      im.setColorAt(i, hex(s.tone));
    });
    im.castShadow = k < 3;
    im.receiveShadow = true;
    im.frustumCulled = false;
    scene.add(im);
  });
  for (const s of stones)
    if (Math.hypot(s.x, s.z) < 56)
      obstacles.push({ x: s.x, z: s.z, r: Math.max(s.sx, s.sz) * 0.95, y: s.y, h: s.sy * 0.95 });
  shells(scene, ground, r);
  return obstacles;
}

// banded, glossy, two-sided: cockles, whelks and mussel meat share one shader
function shellLike(a, b, freq, across = false) {
  const m = new MeshPhysicalMaterial({ roughness: 0.48, clearcoat: 0.6, clearcoatRoughness: 0.25, side: DoubleSide });
  m.onBeforeCompile = s => {
    s.uniforms.cA = { value: hex(a) };
    s.uniforms.cB = { value: hex(b) };
    s.uniforms.uBand = { value: [across ? freq : 0, across ? 0 : freq] };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vQ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = uv;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vQ; uniform vec3 cA, cB; uniform vec2 uBand;')
      .replace(
        '#include <color_fragment>',
        'diffuseColor.rgb = mix(cA, cB, smoothstep(.2, .8, .5 + .5 * sin(dot(vQ, uBand) + sin(vQ.x * 9.) * .7)) * .75) * (gl_FrontFacing ? 1. : .8);',
      );
  };
  m.customProgramCacheKey = () => 'shell-like';
  return m;
}

function shells(scene, ground, r) {
  // cockle: a ribbed fan, humped at the hinge
  const cockle = sheet(72, 22, (u, v, o) => {
    const a = (u - 0.5) * 2.7,
      rib = Math.pow(Math.abs(Math.cos((u * 72) / 2)), 0.7),
      R = Math.pow(v, 0.85) * (1 - 0.1 * a * a * 0.4),
      h = 0.62 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v * 1.28 - 0.28), 2.1)), 0.62) * (1 - 0.3 * a * a * 0.45);
    o.set(Math.sin(a) * R, Math.max(0, h) + 0.045 * rib * v, Math.cos(a) * R - 0.45);
  });
  // whelk: one tube wound up a cone
  const whelk = sheet(150, 18, (u, v, o) => {
    const t = u * 5.2,
      k = Math.pow(0.62, 5.2 - t),
      an = t * 6.283,
      b = v * 6.283,
      rr = 0.42 * k,
      R = 0.4 * k,
      y = 1.9 * (1 - k);
    o.set(
      (R + rr * Math.cos(b) * 0.92) * Math.cos(an),
      -y + rr * Math.sin(b) * 1.25 + 1.0,
      (R + rr * Math.cos(b) * 0.92) * Math.sin(an),
    );
  });
  const mat = shellLike;
  const put = (g, m, x, z, s, tilt, yaw, dy = 0) => {
    const o = new Mesh(g, m);
    o.position.set(x, ground.y(x, z) + dy, z);
    o.rotation.set(tilt, yaw, r() * 0.3 - 0.15);
    o.scale.setScalar(s);
    o.castShadow = o.receiveShadow = true;
    scene.add(o);
  };
  const c1 = mat('#d9c3a0', '#a8653e', 26),
    c2 = mat('#e2d8c8', '#8d8478', 30),
    w1 = mat('#cdb892', '#75553a', 70, true);
  put(cockle, c1, -10.5, -14, 1.5, 0.1, 0.9, -0.05);
  put(cockle, c2, 16.5, -9, 1.2, 3.0, 2.2, 0.75);
  put(cockle, c1, 27, 12, 1.6, -0.1, 4.1, -0.05);
  put(cockle, c2, -22, 10, 1.1, 0.15, 5.2, -0.05);
  put(whelk, w1, 14, -13.5, 1.25, 1.35, 0.7, 0.55);
  put(whelk, w1, -19.5, -16, 1.0, 1.5, 2.6, 0.42);
}

export class Mussel {
  // falls, gets cracked, gets eaten
  constructor(scene, ground, sand) {
    this.g = new Group();
    this.p = this.g.position;
    this.scene = scene;
    this.ground = ground;
    this.sand = sand;
    this.g.visible = false;
    scene.add(this.g);
    this.active = false;
    const W = t => 0.74 * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, t)), 0.6)), 0.62),
      H = t => 0.52 * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, t)), 0.56)), 0.7);
    const valve = sheet(24, 34, (u, v, o) => {
      const t = v * 0.996 + 0.002,
        s = Math.sin((u - 0.5) * Math.PI),
        w = W(t);
      o.set((t - 0.5) * 3.0, H(t) * Math.pow(Math.max(0, 1 - s * s), 0.5) + 0.012, s * w + 0.16 * Math.sin(t * 3));
    });
    const m = new MeshPhysicalMaterial({ roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.08, side: DoubleSide });
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vQ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = uv;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;').replace(
        '#include <color_fragment>',
        `
            {
              float s = abs(vQ.x - .5) * 2., g = .5 + .5 * sin((vQ.y * .8 + s * .22) * 74.), e = smoothstep(.55, 1., s);
              vec3 out_ = mix(vec3(.012, .016, .034), vec3(.045, .040, .075), g * .6);
              out_ = mix(out_, vec3(.10, .055, .028), e * .55 * (.5 + .5 * g));
              vec3 in_ = mix(vec3(.62, .64, .70), vec3(.16, .18, .30), smoothstep(.5, .95, s));
              diffuseColor.rgb = gl_FrontFacing ? out_ : in_;
            }
          `,
      );
    };
    m.customProgramCacheKey = () => 'mussel';
    this.a = new Mesh(valve, m);
    this.b = new Mesh(valve, m);
    this.b.scale.y = -1;
    this.meat = new Mesh(pebble(66, 1.5, 36), shellLike('#e07f30', '#b9551c', 5));
    this.meat.scale.set(0.92, 0.3, 0.46);
    for (const o of [this.a, this.b, this.meat]) {
      o.castShadow = o.receiveShadow = true;
    }
    this.g.add(this.a, this.b);
    scene.add(this.meat);
    this.meat.visible = false;
    this.tmp = new Vector3();
  }
  drop_at(x, z) {
    this.x = x;
    this.z = z;
    this.rest = this.ground.y(x, z) + 0.34;
    this.p.set(x, 24, z);
    this.vy = 0;
    this.spin = 7;
    this.g.visible = true;
    this.g.rotation.set(0.4, Math.random() * 6.28, 0.3);
    this.landed = this.cracked = this.held = this.done = false;
    this.active = true;
    this.open = 0;
    this.left = 1;
    this.claw = null;
    this.fade = 0;
    this.meat.visible = false;
    this.meatY = 0;
    this.a.position.set(0, 0, 0);
    this.b.position.set(0, 0, 0);
    this.a.rotation.set(0, 0, 0);
    this.b.rotation.set(0, 0, 0);
    this.g.scale.setScalar(1);
  }
  crack() {
    this.cracked = true;
    this.meat.visible = true;
    this.meat.position.copy(this.p);
    this.meat.rotation.y = this.g.rotation.y;
  }
  hold(claw) {
    this.held = true;
    this.claw = claw;
  }
  bite(u) {
    this.left = Math.max(0.12, 1 - u * 0.88);
  }
  finish() {
    this.held = false;
    this.done = true;
    this.active = false;
    this.meat.visible = false;
  }
  drop() {
    this.held = false;
    this.claw = null;
    this.meatV = 0;
    this.p2 = this.meat.position;
    this.x = this.p2.x;
    this.z = this.p2.z;
  }
  update(dt) {
    if (!this.g.visible && !this.meat.visible) return;
    if (!this.landed) {
      this.vy -= 420 * dt;
      this.p.y += this.vy * dt;
      this.g.rotation.x += this.spin * dt;
      if (this.p.y < this.rest) {
        this.p.y = this.rest;
        if (Math.abs(this.vy) > 34) {
          this.vy *= -0.22;
          this.spin *= 0.3;
          this.onLand?.(this.x, this.z, 1);
        } else {
          this.landed = true;
          this.onLand?.(this.x, this.z, 0.3);
        }
      }
    } else {
      this.g.rotation.x +=
        (Math.round(this.g.rotation.x / Math.PI) * Math.PI - this.g.rotation.x) * (1 - Math.exp(-dt * 12));
      this.g.rotation.z *= Math.exp(-dt * 12);
    }
    if (this.cracked) {
      this.open += (1 - this.open) * (1 - Math.exp(-dt * 9));
      const o = this.open;
      this.a.position.set(0.25 * o, 0.12 * o, 1.25 * o);
      this.a.rotation.x = 2.75 * o;
      this.b.position.set(-0.35 * o, 0.02, -1.15 * o);
      this.b.rotation.x = 0.22 * o;
    }
    if (this.meat.visible) {
      const s = this.left;
      this.meat.scale.set(0.92 * s, 0.34 * Math.sqrt(s), 0.48 * s);
      if (this.held) this.claw.tip.getWorldPosition(this.meat.position);
      else if (this.cracked) {
        const y = this.ground.y(this.meat.position.x, this.meat.position.z) + 0.22;
        if (this.meat.position.y > y) {
          this.meatV = (this.meatV || 0) - 420 * dt;
          this.meat.position.y = Math.max(y, this.meat.position.y + this.meatV * dt);
        }
      }
    }
    if (this.fade > 0) {
      this.fade -= dt;
      this.p.y -= dt * 0.35;
      if (this.fade <= 0) this.g.visible = false;
    }
  }
  get target() {
    return this.cracked ? this.meat.position : this.p;
  }
  wash() {
    if (this.done && this.g.visible && !this.fade) this.fade = 2.2;
  }
}

export class Dust {
  // loose grains thrown about by feet and digging
  constructor(scene, ground, n = 700) {
    this.n = n;
    this.k = 0;
    this.ground = ground;
    this.p = new Float32Array(n * 3).fill(-99);
    this.v = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.c = new Float32Array(n * 4);
    const g = new BufferGeometry();
    this.pa = new BufferAttribute(this.p, 3).setUsage(DynamicDrawUsage);
    this.ca = new BufferAttribute(this.c, 4).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.pa);
    g.setAttribute('tint', this.ca);
    this.m = new ShaderMaterial({
      glslVersion: GLSL3,
      uniforms: { uScale: { value: 1 }, uLight: { value: new Color(1, 1, 1) } },
      vertexShader:
        'in vec4 tint; out vec3 vC; uniform float uScale; uniform vec3 uLight; void main(){ vC = tint.rgb * uLight; vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = max(1.2, tint.a * uScale / -m.z); }',
      fragmentShader:
        'precision highp float; in vec3 vC; out vec4 o; void main(){ vec2 q = gl_PointCoord * 2. - 1.; float d = dot(q, q); if (d > 1.) discard; o = vec4(vC * (.55 + .6 * sqrt(1. - d) - q.y * .15), 1.); }',
    });
    this.pts = new Points(g, this.m);
    this.pts.frustumCulled = false;
    scene.add(this.pts);
    this.alive = 0;
  }
  emit(x, y, z, vx, vy, vz, spread, dark = 0) {
    const i = (this.k = (this.k + 1) % this.n),
      j = i * 3,
      r = () => (Math.random() - 0.5) * spread;
    this.p[j] = x + r() * 0.06;
    this.p[j + 1] = y;
    this.p[j + 2] = z + r() * 0.06;
    this.v[j] = vx + r();
    this.v[j + 1] = vy + Math.abs(r()) * 0.8;
    this.v[j + 2] = vz + r();
    this.life[i] = 1.4;
    const t = (0.55 + Math.random() * 0.6) * (1 - dark * 0.45);
    this.c.set([0.62 * t, 0.46 * t, 0.29 * t, 0.028 + Math.random() * 0.035], i * 4);
    this.alive = 1.5;
  }
  update(dt) {
    if (this.alive <= 0) return;
    this.alive -= dt;
    const { p, v, life } = this;
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) continue;
      const j = i * 3;
      life[i] -= dt;
      v[j + 1] -= 620 * dt;
      p[j] += v[j] * dt;
      p[j + 1] += v[j + 1] * dt;
      p[j + 2] += v[j + 2] * dt;
      const g = this.ground.y(p[j], p[j + 2]);
      if (p[j + 1] < g && v[j + 1] < 0) {
        p[j + 1] = g + 0.01;
        v[j] *= 0.3;
        v[j + 2] *= 0.3;
        v[j + 1] = 0;
        life[i] = Math.min(life[i], 0.5);
      }
      if (life[i] <= 0) p[j + 1] = -99;
    }
    this.pa.needsUpdate = this.ca.needsUpdate = true;
  }
}

// Low dunes with marram grass close the view on the landward side
export function dunes(scene, cloud) {
  const N = periodicFbm(6, 4, 91),
    nu = 180,
    nv = 26,
    p = [],
    c = [],
    idx = [],
    sand = hex('#a5875c'),
    grass = hex('#6b7142'),
    dark = hex('#4b5230'),
    k = new Color();
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const a = (i / nu - 0.5) * 3.95,
        v = j / nv,
        d = 400 + 5200 * Math.pow(v, 1.6),
        x = Math.sin(a) * d,
        z = Math.cos(a) * d * 0.98 + 10,
        n = N((i / nu) * 2, v * 0.7, 0.2) + 0.55 * N((i / nu) * 7, v * 2.2, 0.6),
        land = Math.min(1, Math.max(0, (z + 40) / 500)),
        h =
          Math.max(0, z - 70) ** 1.5 * 0.0011 * Math.exp(-v * 3) +
          land * Math.pow(Math.max(0, v - 0.05), 0.9) * (300 + 420 * n) * (1 + 0.3 * Math.sin(i * 0.21));
      p.push(x, h - 1.2 - (z < -40 ? 6 : 0), z);
      const g = Math.min(1, Math.max(0, (h - 34) / 60 + n * 0.9));
      k.copy(sand)
        .lerp(grass, g * 0.85)
        .lerp(dark, Math.max(0, N((i / nu) * 13, v * 5, 0.9)) * g);
      c.push(k.r, k.g, k.b);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const q = j * (nu + 1) + i;
      idx.push(q, q + 1, q + nu + 1, q + 1, q + nu + 2, q + nu + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('color', new Float32BufferAttribute(c, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide });
  mat.onBeforeCompile = s => {
    s.uniforms.tCloud = { value: cloud };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vP; uniform highp sampler3D tCloud;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n{ vec4 a = texture(tCloud, vP * vec3(.0021, .0009, .0021)), b = texture(tCloud, vP * vec3(.013, .0045, .013)); float g = smoothstep(.02, .10, diffuseColor.g - diffuseColor.r * .82 + (a.r - .5) * .25); diffuseColor.rgb *= mix(.92 + .2 * a.g, .45 + 1.1 * b.a, g) * (.8 + .4 * b.g); }',
      );
  };
  mat.customProgramCacheKey = () => 'dunes';
  const m = new Mesh(g, mat);
  m.frustumCulled = false;
  scene.add(m);
  return m;
}
