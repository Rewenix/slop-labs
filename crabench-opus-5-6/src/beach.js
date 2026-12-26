// The beach: ground shape, a sand texture built grain by grain, footprints, and the tide's timing.
// World units are centimetres. The sea lies towards -z.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DataUtils,
  DynamicDrawUsage,
  GLSL3,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshPhysicalMaterial,
  OrthographicCamera,
  RawShaderMaterial,
  RedFormat,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import { periodicFbm, rng } from './noise.js';
import { Pass } from './post.js';

export const WATERLINE = -58,
  FIELD = 80; // resting waterline (z) and half-width of the detailed ground
const PROFILE_JS = z => {
  const d = Math.max(0, 20 - z),
    u = Math.max(0, z - 70);
  return -0.0012 * Math.pow(d, 1.8) + 0.0011 * Math.pow(u, 1.5);
};
export const SEA_Y = PROFILE_JS(WATERLINE);
const PROFILE_GL = `
  float profile(float z){
    float d = max(0., 20. - z), u = max(0., z - 70.);
    return -.0012 * pow(d, 1.8) + .0011 * pow(u, 1.5);
  }
`;

// ---- ground undulation, shared by the CPU (footholds) and GPU (shading)
export class Ground {
  constructor(n = 384) {
    const a = periodicFbm(5, 3, 21),
      b = periodicFbm(17, 2, 23);
    this.n = n;
    this.h = new Float32Array(n * n);
    const half = new Uint16Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1),
          v = j / (n - 1),
          e = Math.min(1, (0.5 - Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5))) * 9);
        const h = (a(u, v) * 1.25 + b(u, v) * 0.22) * e;
        this.h[j * n + i] = h;
        half[j * n + i] = DataUtils.toHalfFloat(h);
      }
    this.tex = new DataTexture(half, n, n, RedFormat, HalfFloatType);
    this.tex.minFilter = this.tex.magFilter = LinearFilter;
    this.tex.needsUpdate = true;
  }
  y(x, z) {
    const n = this.n,
      u = (x / (2 * FIELD) + 0.5) * (n - 1),
      v = (z / (2 * FIELD) + 0.5) * (n - 1);
    let h = 0;
    if (u >= 0 && v >= 0 && u < n - 1 && v < n - 1) {
      const i = u | 0,
        j = v | 0,
        a = u - i,
        b = v - j,
        k = j * n + i,
        g = this.h;
      h = (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + n] * (1 - a) + g[k + n + 1] * a) * b;
    }
    return PROFILE_JS(z) + h;
  }
}

// ---- a 6 cm square of sand, assembled from individual grains so it holds up close to
export function sandTile(n, aniso, seed = 3) {
  const r = rng(seed),
    z = new Float32Array(n * n).fill(-1),
    col = new Uint8Array(n * n * 4),
    nor = new Uint8Array(n * n * 4),
    px = n / 6;
  const kinds = [
    [0.42, [214, 190, 152]],
    [0.68, [193, 154, 106]],
    [0.78, [236, 226, 206]],
    [0.85, [176, 112, 66]],
    [0.9, [62, 54, 48]],
    [0.96, [150, 138, 122]],
    [1.01, [208, 160, 136]],
  ];
  const count = Math.round((36 / 0.00125) * 1.5);
  for (let g = 0; g < count; g++) {
    const big = r() < 0.03 ? 1.8 : 1,
      a = (0.013 + 0.014 * r()) * big * px,
      b = a * (0.62 + 0.38 * r()),
      th = r() * 6.283,
      c = Math.cos(th),
      s = Math.sin(th),
      cx = r() * n,
      cy = r() * n,
      z0 = r() * 0.75 + (big > 1 ? 0.15 : 0),
      hh = 0.3 + 0.25 * r();
    const q = r(),
      k = kinds.find(k => q < k[0])[1],
      v = 0.8 + 0.36 * r(),
      id = (r() * 255) | 0,
      R = Math.ceil(a) + 1,
      x0 = Math.floor(cx) - R,
      y0 = Math.floor(cy) - R,
      tx = (r() - 0.5) * 0.5,
      ty = (r() - 0.5) * 0.5;
    for (let y = y0; y <= y0 + 2 * R; y++)
      for (let x = x0; x <= x0 + 2 * R; x++) {
        const dx = x + 0.5 - cx,
          dy = y + 0.5 - cy,
          u = (dx * c + dy * s) / a,
          w = (-dx * s + dy * c) / b,
          m = u * u + w * w;
        if (m >= 1) continue;
        const f = Math.sqrt(1 - m),
          zz = z0 + hh * f + (tx * u + ty * w) * 0.12,
          i = (((y % n) + n) % n) * n + (((x % n) + n) % n);
        if (zz <= z[i]) continue;
        z[i] = zz;
        const nu = (u / Math.max(f, 0.35)) * 0.62 - tx * 0.5,
          nw = (w / Math.max(f, 0.35)) * 0.62 - ty * 0.5,
          nx = nu * c - nw * s,
          ny = nu * s + nw * c,
          l = 1 / Math.hypot(nx, ny, 1),
          o = i * 4,
          e = 0.9 + 0.1 * f;
        nor[o] = (nx * l * 0.5 + 0.5) * 255;
        nor[o + 1] = (ny * l * 0.5 + 0.5) * 255;
        nor[o + 3] = id;
        for (let t = 0; t < 3; t++) col[o + t] = Math.min(255, k[t] * v * e);
      }
  }
  for (let i = 0; i < n * n; i++) {
    const h = Math.max(0, Math.min(1, z[i] / 1.15));
    col[i * 4 + 3] = h * 255;
    nor[i * 4 + 2] = Math.min(255, (0.18 + 0.95 * Math.pow(h, 1.1)) * 255);
    if (z[i] < 0) {
      nor[i * 4] = nor[i * 4 + 1] = 128;
      col.set([70, 54, 38], i * 4);
    }
  }
  const t = (d, srgb) => {
    const x = new DataTexture(d, n, n);
    x.wrapS = x.wrapT = RepeatWrapping;
    x.minFilter = LinearMipmapLinearFilter;
    x.magFilter = LinearFilter;
    x.generateMipmaps = true;
    x.anisotropy = aniso;
    if (srgb) x.colorSpace = SRGBColorSpace;
    x.needsUpdate = true;
    return x;
  };
  return { color: t(col, true), normal: t(nor, false) };
}

// ---- footprints and scrapes: a window of height offsets that travels with the crab
export class Tracks {
  constructor(renderer, n, size = 56) {
    this.r = renderer;
    this.size = size;
    this.n = n;
    this.center = new Vector2(1e4, 1e4);
    this.queue = [];
    this.idle = 0;
    const rt = () => {
      const t = new WebGLRenderTarget(n, n, {
        type: HalfFloatType,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthBuffer: false,
      });
      t.texture.wrapS = t.texture.wrapT = RepeatWrapping;
      return t;
    };
    this.a = rt();
    this.b = rt();
    const v = x => ({ value: x });
    this.relax = new Pass(
      `
        precision highp float;
        in vec2 vUv;
        out vec4 o;
        uniform sampler2D tIn;
        uniform vec2 uC, uP;
        uniform float uS, uTexel, uDt;
        uniform vec4 uW0, uW1;
        uniform float uT;
        ${SWASH_GL} vec2 near(vec2 c){
          return vUv * uS + uS * floor((c - vUv * uS) / uS + .5);
        }
        void main(){
          vec2 w = near(uC), q = near(uP);
          if (distance(w, q) > .5) {
            o = vec4(0.);
            return;
          }
          vec4 c = texture(tIn, vUv);
          vec2 e = vec2(uTexel, 0.);
          vec4 m = (texture(tIn, vUv + e.xy) + texture(tIn, vUv - e.xy) + texture(tIn, vUv + e.yx) + texture(tIn, vUv - e.yx)) * .25;
          float steep = abs(m.r - c.r) / (uTexel * uS);
          c.r = mix(c.r, m.r, clamp(steep - .35, 0., 1.) * .35); // steep walls slump
          float wet = sheet(w, uT);
          c *= exp(-uDt * mix(.0025, 2.6, smoothstep(.0, .12, wet))); // a wave wipes the slate clean
          c.g *= exp(-uDt * .05);
          c.r = clamp(c.r, -1.6, 1.6);
          c.g = clamp(c.g, 0., 1.5);
          o = c;
        }
      `,
      {
        tIn: v(null),
        uC: v(new Vector2()),
        uP: v(new Vector2()),
        uS: v(size),
        uTexel: v(1 / n),
        uDt: v(0),
        uW0: v(new Vector4()),
        uW1: v(new Vector4()),
        uT: v(0),
      },
    );
    // stamps are little quads added on top
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.max = 64;
    this.s0 = new InstancedBufferAttribute(new Float32Array(this.max * 4), 4).setUsage(DynamicDrawUsage);
    this.s1 = new InstancedBufferAttribute(new Float32Array(this.max * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute('s0', this.s0);
    g.setAttribute('s1', this.s1);
    this.stampMat = new RawShaderMaterial({
      glslVersion: GLSL3,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: AdditiveBlending,
      premultipliedAlpha: true,
      uniforms: { uC: this.relax.u.uC, uS: v(size) },
      vertexShader: `
        in vec3 position;
        in vec4 s0, s1;
        out vec2 q;
        out vec4 k;
        uniform vec2 uC;
        uniform float uS;
        void main(){
          q = position.xy * 1.9;
          k = s1;
          vec2 ax = normalize(vec2(cos(s1.x), sin(s1.x)));
          vec2 w = s0.xy + ax * q.x * s0.z + vec2(-ax.y, ax.x) * q.y * s0.w;
          vec2 rel = (w - uC) / uS;
          vec2 base = fract(uC / uS);
          gl_Position = vec4((base + rel) * 2. - 1. + OFFSET * 2., 0., 1.);
        }
      `,
      fragmentShader: `
        precision highp float;
        in vec2 q;
        in vec4 k;
        out vec4 o;
        void main(){
          float d = length(q), p = exp(-d * d * 2.4), rim = exp(-pow((d - 1.18) / .30, 2.));
          o = vec4(-k.y * p + k.z * rim, k.w * smoothstep(1.7, .6, d), 0., 0.);
        }
      `,
    });
    // the window wraps, so a stamp near its edge has to be drawn in up to four places
    this.stamps = [
      [0, 0],
      [-1, 0],
      [0, -1],
      [-1, -1],
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
      [-1, 1],
    ].map(([x, y]) => {
      const m = this.stampMat.clone();
      m.uniforms = this.stampMat.uniforms;
      m.vertexShader = m.vertexShader.replace('OFFSET', `vec2(${x.toFixed(1)}, ${y.toFixed(1)})`);
      const o = new Mesh(g, m);
      o.frustumCulled = false;
      return o;
    });
    this.geo = g;
    this.cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  // x, z: where   along: heading of the long axis   a, b: radii   depth, rim: cm   fresh: how much it lightens the sand
  stamp(x, z, along, a, b, depth, rim, fresh = 0.6) {
    const far = Math.max(Math.abs(x - this.center.x), Math.abs(z - this.center.y)) + a * 2;
    if (this.center.x < 9000 && far > this.size / 2) return; // outside the window it would wrap round
    if (this.queue.length < 400) this.queue.push([x, z, a, b, along, depth, rim, fresh]);
    this.idle = 0;
  }
  update(cx, cz, dt, tide) {
    this.idle += dt;
    const U = this.relax.u,
      first = this.center.x > 9000,
      moved = Math.hypot(cx - this.center.x, cz - this.center.y) > 0.5;
    this.acc = (this.acc || 0) + dt;
    if (!first && !moved && !this.queue.length && !tide.busy && this.acc < 0.25) return;
    U.uP.value.copy(first ? U.uP.value.set(1e4, 1e4) : this.center);
    this.center.set(cx, cz);
    U.uC.value.copy(this.center);
    U.uDt.value = Math.min(this.acc, 0.3);
    this.acc = 0;
    tide.write(U);
    U.tIn.value = this.a.texture;
    this.relax.render(this.r, this.b);
    [this.a, this.b] = [this.b, this.a];
    while (this.queue.length) {
      const list = this.queue.splice(0, this.max);
      list.forEach((s, i) => {
        this.s0.setXYZW(i, s[0], s[1], s[2], s[3]);
        this.s1.setXYZW(i, s[4], s[5], s[6], s[7]);
      });
      this.s0.needsUpdate = this.s1.needsUpdate = true;
      this.geo.instanceCount = list.length;
      const old = this.r.getRenderTarget(),
        ac = this.r.autoClear;
      this.r.setRenderTarget(this.a);
      this.r.autoClear = false;
      for (const m of this.stamps) this.r.render(m, this.cam);
      this.r.autoClear = ac;
      this.r.setRenderTarget(old);
    }
  }
}

// ---- the tide: each wave runs up the beach and falls back under gravity (a parabola in time)
export const SWASH_GL = /* glsl */ `
  float swNoise(float x){
    return sin(x * .043 + 1.3) * 3.2 + sin(x * .101 + 4.) * 1.7 + sin(x * .29 + .7) * .55;
  }
  float front1(vec4 w, float x, float t){
    float s = (t - w.x) / w.y;
    return abs(s) > 1. ? -1e3 : ${WATERLINE.toFixed(1)} + (w.z - ${WATERLINE.toFixed(1)} + swNoise(x + w.w * 40.) * smoothstep(-1., .2, s)) * (1. - s * s);
  }
  float front(float x, float t){
    return max(max(front1(uW0, x, t), front1(uW1, x, t)), ${WATERLINE.toFixed(1)} + swNoise(x + 9.) * .4);
  }
  float sheet(vec2 p, float t){
    float d = front(p.x, t) - p.y;
    return d <= 0. ? 0. : min(.62, .16 * (1. - exp(-d * .35)) + d * .0085);
  }
  // seconds since the water last left this spot (large = never)
  float since1(vec4 w, vec2 p, float t){
    float reach = w.z + swNoise(p.x + w.w * 40.), k = (p.y - ${WATERLINE.toFixed(1)}) / max(reach - ${WATERLINE.toFixed(1)}, 1.);
    if (k >= 1.) return 1e3;
    float gone = w.x + w.y * sqrt(max(0., 1. - max(k, 0.)));
    return t < w.x ? 1e3 : max(0., t - gone);
  }
  float since(vec2 p, float t){
    return min(since1(uW0, p, t), since1(uW1, p, t));
  }
`;

export class Tide {
  constructor() {
    this.t = 0;
    this.w0 = new Vector4(-100, 5, WATERLINE, 0.2);
    this.w1 = new Vector4(-100, 5, WATERLINE, 0.6);
    this.next = 3;
    this.rand = rng(77);
    this.big = 0;
  }
  // run a wave up to `reach` (z); T is half its duration
  send(reach, T) {
    this.w1.copy(this.w0);
    this.w0.set(this.t + T, T, reach, this.rand());
    this.next = this.t + T * 1.5 + 2 + this.rand() * 3;
    return this.t + T;
  }
  update(dt) {
    this.t += dt;
    if (this.t > this.next) this.send(WATERLINE + 16 + this.rand() * 13, 3.6 + this.rand());
  }
  get busy() {
    return Math.abs(this.t - this.w0.x) < this.w0.y && this.w0.z > -30;
  }
  // the same scalloped edge the shaders draw (see front1 in SWASH_GL)
  front(x) {
    const edge = w => {
      const s = (this.t - w.x) / w.y;
      if (Math.abs(s) > 1) return -1e3;
      const k = Math.min(1, Math.max(0, (s + 1) / 1.2)),
        q = x + w.w * 40;
      const lobe = Math.sin(q * 0.043 + 1.3) * 3.2 + Math.sin(q * 0.101 + 4) * 1.7 + Math.sin(q * 0.29 + 0.7) * 0.55;
      return WATERLINE + (w.z - WATERLINE + lobe * k * k * (3 - 2 * k)) * (1 - s * s);
    };
    return Math.max(edge(this.w0), edge(this.w1), WATERLINE);
  }
  write(u) {
    u.uW0.value.copy(this.w0);
    u.uW1.value.copy(this.w1);
    u.uT.value = this.t;
  }
}

const GRID = (n, inner, outer, pow) => {
  // one mesh, dense in the middle and coarse at the edge
  const g = new BufferGeometry(),
    p = new Float32Array((n + 1) ** 2 * 3),
    f = t => {
      const a = Math.abs(t);
      return Math.sign(t) * (inner * a + (outer - inner) * Math.pow(a, pow));
    },
    idx = new Uint32Array(n * n * 6);
  let k = 0;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      p[k++] = f((i / n) * 2 - 1);
      p[k++] = 0;
      p[k++] = f((j / n) * 2 - 1);
    }
  k = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i,
        b = a + 1,
        c = a + n + 1,
        d = c + 1;
      if ((i + j) & 1) idx.set([a, c, b, b, c, d], k);
      else idx.set([a, c, d, a, d, b], k);
      k += 6;
    }
  g.setAttribute('position', new BufferAttribute(p, 3));
  g.setAttribute(
    'normal',
    new BufferAttribute(
      new Float32Array(p.length).map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3,
    ),
  );
  g.setIndex(new BufferAttribute(idx, 1));
  return g;
};

export const BLOBS = 15;
export class Sand {
  constructor(ground, tracks, tile, cloud, q) {
    const v = x => ({ value: x });
    this.ground = ground;
    this.tracks = tracks;
    this.u = {
      tGround: v(ground.tex),
      tTracks: v(null),
      tGrain: v(tile.color),
      tGrainN: v(tile.normal),
      tCloud: v(cloud),
      uC: v(new Vector2()),
      uS: v(tracks.size),
      uTexel: v(1 / tracks.n),
      uW0: v(new Vector4()),
      uW1: v(new Vector4()),
      uT: v(0),
      uBlob: v(Array.from({ length: BLOBS }, () => new Vector4(0, -50, 0, 0.01))),
      uOff: v(new Vector2()),
    };
    const m = (this.material = new MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.95,
      clearcoat: 1,
      clearcoatRoughness: 0.2,
    }));
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.u);
      const COMMON = `
        uniform sampler2D tGround, tTracks;
        uniform vec2 uC, uOff;
        uniform float uS, uTexel, uT;
        uniform vec4 uW0, uW1;
        varying vec3 vWPos;
        ${PROFILE_GL} ${SWASH_GL} float inside(vec2 p){
          vec2 d = abs(p - uC) / uS;
          return smoothstep(.49, .44, max(d.x, d.y));
        }
      `;
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `
            #include <common>\n${COMMON}
            float lay(vec2 p){
              vec2 g = p / ${(2 * FIELD).toFixed(1)} + .5;
              float h = max(abs(g.x - .5), abs(g.y - .5)) < .499 ? textureLod(tGround, g, 0.).r : 0.;
              return profile(p.y) + h;
            }
          `,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `
            vec2 wp = position.xz + uOff;
            float e0 = .5;
            vec3 objectNormal = normalize(vec3(lay(wp - vec2(e0, 0.)) - lay(wp + vec2(e0, 0.)), 2. * e0, lay(wp - vec2(0., e0)) - lay(wp + vec2(0., e0))));
          `,
        )
        .replace(
          '#include <begin_vertex>',
          `
            vec3 transformed = vec3(wp.x, lay(wp) + textureLod(tTracks, wp / uS, 0.).r * inside(wp), wp.y);
            vWPos = transformed;
          `,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `
            #include <common>\n${COMMON}
            uniform sampler2D tGrain, tGrainN;
            uniform highp sampler3D tCloud;
            uniform vec4 uBlob[${BLOBS}];
            float gWet, gFilm, gOcc, gAo, gId;
            vec3 gNs, gNf;
          `,
        )
        .replace(
          '#include <color_fragment>',
          `
            {
              vec2 w = vWPos.xz;
              float in0 = inside(w), camD = length(vViewPosition);
              vec4 tr = texture(tTracks, w / uS) * in0;
              vec2 e = vec2(uTexel * 1.25, 0.);
              float k = in0 / (2.5 * uTexel * uS);
              vec2 slope = vec2(texture(tTracks, w / uS + e.xy).r - texture(tTracks, w / uS - e.xy).r, texture(tTracks, w / uS + e.yx).r - texture(tTracks, w / uS - e.yx).r) * k;
              vec4 c1 = texture(tCloud, vec3(w * .013, .2)), c2 = texture(tCloud, vec3(w * .061, .6)), c3 = texture(tCloud, vec3(w * .27, .35));
              // two turned copies of the grain tile, blended by height, hide the repeat
              vec2 u1 = w / 6., u2 = mat2(.7986, .6018, -.6018, .7986) * w / 6.7 + .37;
              vec4 a1 = texture(tGrain, u1), a2 = texture(tGrain, u2), n1 = texture(tGrainN, u1), n2 = texture(tGrainN, u2);
              float m = smoothstep(-.12, .12, (c2.r - .5) * 1.6 + (a2.a - a1.a) * .5);
              vec4 al = mix(a1, a2, m), nm = mix(n1, n2, m);
              vec2 g1 = n1.xy * 2. - 1., g2 = n2.xy * 2. - 1.;
              g2 = vec2(.7986 * g2.x + .6018 * g2.y, -.6018 * g2.x + .7986 * g2.y);
              vec2 gn = mix(g1, g2, m);
              gId = nm.a;
              // moisture: the damp apron near the sea, plus whatever the last waves left behind
              float gone = since(w, uT), sheen = exp(-gone * .10), film = sheet(w, uT);
              float damp = smoothstep(26., -26., w.y + (c1.r - .5) * 50. + (c2.g - .5) * 14.);
              float dry = tr.g * .55;
              gWet = clamp(max(damp * .82, max(sheen, step(1e-4, film))) - dry * .6, 0., 1.);
              gFilm = clamp(max(exp(-gone * .22), step(1e-4, film)) - tr.g * .4, 0., 1.) ;
              vec3 col = al.rgb * vec3(1.26, 1.18, 1.04);
              float lum = dot(col, vec3(.3, .55, .15));
              col = mix(vec3(lum) * vec3(1.08, .97, .82), col, .84);
              col *= .84 + .34 * c1.g + .22 * (c2.r - .5);
              col *= mix(1., .70 + .30 * smoothstep(.28, .60, c3.g + al.a * .25), .55);
              vec3 wetc = pow(max(col, 0.), vec3(1.18)) * vec3(.76, .69, .62);
              col = mix(col, wetc, gWet);
              diffuseColor.rgb = col;
              vec3 up = transformDirectionByInverseViewMatrix(normalize(vNormal), viewMatrix);
              vec3 macro = normalize(up + vec3(-slope.x, 0., -slope.y));
              macro = normalize(macro + vec3(c3.r - .5, 0., c3.g - .5) * .30 * (1. - gFilm));
              float amt = mix(1.05, .55, gWet) * mix(1., .18, gFilm) * smoothstep(420., 60., camD);
              vec3 fineN = normalize(macro + vec3(gn.x, 0., gn.y) * amt);
              gNs = normalize((viewMatrix * vec4(fineN, 0.)).xyz);
              gNf = normalize((viewMatrix * vec4(normalize(macro + vec3(gn.x, 0., gn.y) * amt * mix(.55, .10, gFilm)), 0.)).xyz);
              // the crab shades the sky from the ground around it
              float oc = 1.;
              for (int i = 0; i < ${BLOBS}; i++) {
                vec3 d = uBlob[i].xyz - vWPos;
                float l2 = dot(d, d) + 1e-3, r2 = uBlob[i].w * uBlob[i].w;
                oc *= 1. - .82 * clamp(max(dot(macro, d) / sqrt(l2), 0.) * r2 / l2, 0., 1.);
              }
              gOcc = oc;
              gAo = mix(nm.b, 1., .25 + .55 * gFilm) * mix(.62, 1., smoothstep(-.6, .02, tr.r));
            }
          `,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.96, .62, gWet);')
        .replace('#include <normal_fragment_maps>', 'normal = gNs;')
        .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = gNf;')
        .replace(
          '#include <lights_physical_fragment>',
          `#include <lights_physical_fragment>\n material.clearcoat = max(gFilm, gWet * .42); material.clearcoatRoughness = clamp(mix(.46, .07, gFilm) + geometryRoughness, .05, 1.);`,
        )
        .replace(
          '#include <aomap_fragment>',
          `
            reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion(gAo * gOcc, material.diffuseContribution);
            reflectedLight.indirectSpecular *= gAo * gOcc;
            clearcoatSpecularIndirect *= gOcc;
            reflectedLight.directDiffuse *= mix(.45, 1., gAo);
            { // the odd grain has a facet that catches the sun
              vec3 fr = fract(gId * vec3(255., 91.7, 37.3)) - .5, f = normalize(gNs + fr * 1.5), H = normalize(directLight.direction + geometryViewDir);
              float g = pow(max(dot(f, H), 0.), 900.) * step(.84, fract(gId * 17.31));
              totalEmissiveRadiance += directLight.color * g * 2.2 * (1. - gFilm) * smoothstep(60., 14., length(vViewPosition));
            }
          `,
        );
    };
    m.customProgramCacheKey = () => 'sand';
    this.mesh = new Mesh(GRID(q.sandGrid, 26, 460, 5), m);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }
  update(cx, cz, tide) {
    const s = 0.2;
    this.u.uOff.value.set(Math.round(cx / s) * s, Math.round(cz / s) * s);
    this.u.uC.value.copy(this.tracks.center);
    this.u.tTracks.value = this.tracks.a.texture;
    tide.write(this.u);
  }
}
