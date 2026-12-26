// Full-screen passes and the camera: depth of field, bloom, grading.
import {
  BufferAttribute,
  BufferGeometry,
  DepthTexture,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  RawShaderMaterial,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
} from 'three';

const TRI = new BufferGeometry();
TRI.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const CAM = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

export class Pass {
  constructor(fragment, uniforms, extra = {}) {
    this.material = new RawShaderMaterial({
      glslVersion: GLSL3,
      depthTest: false,
      depthWrite: false,
      uniforms,
      fragmentShader: 'precision highp float; precision highp sampler2D;\n' + fragment,
      vertexShader: `
        in vec3 position;
        out vec2 vUv;
        void main(){
          vUv = position.xy * .5 + .5;
          gl_Position = vec4(position, 1.);
        }
      `,
      ...extra,
    });
    this.u = uniforms;
    this.mesh = new Mesh(TRI, this.material);
    this.mesh.frustumCulled = false;
  }
  render(r, target = null) {
    const old = r.getRenderTarget();
    r.setRenderTarget(target);
    r.render(this.mesh, CAM);
    r.setRenderTarget(old);
  }
}

const HEAD = `
  precision highp float;
  in vec2 vUv;
  out vec4 o;
  float ign(vec2 p){
    return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715))));
  }
`;

// Half-size copy with the blur radius of each pixel in alpha (in half-size pixels, negative in front of focus)
const PREP = `
  ${HEAD} uniform sampler2D tScene, tDepth;
  uniform vec2 uTexel;
  uniform float uNear, uFar, uFocus, uAperture, uMax, uKeep;
  float dist(vec2 uv){
    float z = textureLod(tDepth, uv, 0.).r;
    return uNear * uFar / (uFar - z * (uFar - uNear));
  }
  float coc(float d){
    float c = (d - uFocus) / d, a = max(abs(c) - uKeep, 0.);
    return clamp(sign(c) * a * uAperture, -uMax, uMax);
  }
  void main(){
    vec2 t = uTexel * .5;
    vec3 c = vec3(0.);
    float w = 0., near = 1e6, far = 0.;
    for (int i = 0; i < 4; i++) {
      vec2 uv = vUv + t * vec2(i & 1, i >> 1) * 2. - t;
      vec3 s = min(textureLod(tScene, uv, 0.).rgb, vec3(24.));
      float k = 1. / (1. + max(s.r, max(s.g, s.b)));
      c += s * k;
      w += k;
      float d = dist(uv);
      near = min(near, d);
      far = max(far, d);
    }
    o = vec4(c / w, coc(near));
  }
`;

// Golden-angle gather: a sample only counts if its own disc would reach this pixel
const BOKEH = `
  ${HEAD} uniform sampler2D tHalf;
  uniform vec2 uTexel;
  uniform float uMax;
  void main(){
    vec4 c = textureLod(tHalf, vUv, 0.);
    float r0 = abs(c.a), ph = ign(gl_FragCoord.xy) * 6.2831853;
    vec3 sum = c.rgb;
    float tot = 1., spread = r0, wmax = 0.;
    for (int i = 0; i < TAPS; i++) {
      float f = sqrt((float(i) + .5) / float(TAPS)), rr = f * uMax, a = float(i) * 2.39996323 + ph;
      vec4 s = textureLod(tHalf, vUv + vec2(cos(a), sin(a)) * rr * uTexel, 0.);
      float sc = abs(s.a);
      if (s.a > c.a) sc = min(sc, r0 * 2.);
      float m = smoothstep(rr - 1.2, rr + 1.2, sc);
      vec3 b = s.rgb;
      sum += mix(sum / tot, b, m);
      tot += 1.;
      if (s.a < 0.) wmax = max(wmax, m * sc);
    }
    o = vec4(sum / tot, max(r0, wmax));
  }
`;

// A second, small gather a third of the size fills the gaps between the first one's samples
const FILL = `
  ${HEAD} uniform sampler2D tHalf;
  uniform vec2 uTexel;
  void main(){
    vec4 c = textureLod(tHalf, vUv, 0.);
    float r = c.a * .30;
    vec4 s = c;
    float w = 1.;
    if (r > .4) for (int i = 0; i < 9; i++) {
      float a = float(i) * 2.39996323 + .6, f = sqrt((float(i) + .5) / 9.);
      vec4 t = textureLod(tHalf, vUv + vec2(cos(a), sin(a)) * f * r * uTexel, 0.);
      float k = step(r * .8, t.a);
      s += t * k;
      w += k;
    }
    o = s / w;
  }
`;

const DOWN = `
  ${HEAD} uniform sampler2D tIn;
  uniform vec2 uTexel;
  uniform float uFirst;
  vec3 s(vec2 d){
    return texture(tIn, vUv + d * uTexel).rgb;
  }
  void main(){
    vec3 c = s(vec2(0.)) * 4. + s(vec2(-1.)) + s(vec2(1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.));
    c /= 8.;
    if (uFirst > .5) {
      float l = max(c.r, max(c.g, c.b));
      c *= smoothstep(.95, 2.6, l);
    }
    o = vec4(c, 1.);
  }
`;
const UP = `
  ${HEAD} uniform sampler2D tIn, tAdd;
  uniform vec2 uTexel;
  uniform float uMix;
  vec3 s(vec2 d){
    return texture(tIn, vUv + d * uTexel).rgb;
  }
  void main(){
    vec3 c = s(vec2(-2., 0.)) + s(vec2(2., 0.)) + s(vec2(0., 2.)) + s(vec2(0., -2.)) + 2. * (s(vec2(-1., 1.)) + s(vec2(1.)) + s(vec2(1., -1.)) + s(vec2(-1.)));
    o = vec4(texture(tAdd, vUv).rgb + c / 12. * uMix, 1.);
  }
`;

const FINAL = `
  ${HEAD} uniform sampler2D tScene, tBlur, tBloom;
  uniform float uTime, uExposure, uBloom, uDof, uFxaa, uGrain, uVignette, uFade;
  uniform vec2 uRes;
  // ACES (Hill fit)
  vec3 aces(vec3 c){
    const mat3 A = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), B = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
    c = A * c;
    vec3 a = c * (c + .0245786) - .000090537, b = c * (.983729 * c + .4329510) + .238081;
    return clamp(B * (a / b), 0., 1.);
  }
  float lum(vec3 c){
    return sqrt(dot(min(c, 4.), vec3(.3, .6, .1)));
  }
  vec3 fxaa(){
    vec2 p = 1. / uRes;
    vec3 m = texture(tScene, vUv).rgb;
    float M = lum(m), a = lum(texture(tScene, vUv + p * vec2(-1., -1.)).rgb), b = lum(texture(tScene, vUv + p * vec2(1., -1.)).rgb), c = lum(texture(tScene, vUv + p * vec2(-1., 1.)).rgb), d = lum(texture(tScene, vUv + p).rgb), lo = min(M, min(min(a, b), min(c, d))), hi = max(M, max(max(a, b), max(c, d)));
    if (hi - lo < max(.05, hi * .12)) return m;
    vec2 g = vec2(-((a + b) - (c + d)), (a + c) - (b + d));
    g = clamp(g / (min(abs(g.x), abs(g.y)) + max((a + b + c + d) * .03, .008)), -6., 6.) * p;
    vec3 A = .5 * (texture(tScene, vUv - g / 6.).rgb + texture(tScene, vUv + g / 6.).rgb), B = A * .5 + .25 * (texture(tScene, vUv - g * .5).rgb + texture(tScene, vUv + g * .5).rgb);
    float L = lum(B);
    return L < lo || L > hi ? A : B;
  }
  void main(){
    vec3 c = uFxaa > .5 ? fxaa() : texture(tScene, vUv).rgb;
    if (uDof > .5) {
      vec2 e = 1.5 / uRes;
      vec4 b = texture(tBlur, vUv) * .2; // a small tent hides the gather's per-pixel rotation
      b += .2 * (texture(tBlur, vUv + e * vec2(1., .5)) + texture(tBlur, vUv + e * vec2(-.5, 1.)) + texture(tBlur, vUv + e * vec2(-1., -.5)) + texture(tBlur, vUv + e * vec2(.5, -1.)));
      c = mix(c, b.rgb, smoothstep(.55, 1.9, b.a));
    }
    c += texture(tBloom, vUv).rgb * uBloom;
    c *= uExposure;
    vec2 q = (vUv - .5) * vec2(min(uRes.x / uRes.y, 1.6), 1.);
    c *= mix(1., smoothstep(1.15, .25, length(q)), uVignette);
    c = aces(c);
    float l = dot(c, vec3(.2126, .7152, .0722));
    c = mix(vec3(l), c, 1.14);
    c = mix(c, c * c * (3. - 2. * c), .12);
    c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
    float n = ign(gl_FragCoord.xy + fract(uTime * 7.13) * 61.) - .5;
    c += n * (uGrain * (1. - .6 * l) + 1. / 255.);
    o = vec4(c * uFade, 1.);
  }
`;

export class Camera35 {
  // everything between the 3-D scene and the screen
  constructor(renderer, opts) {
    this.r = renderer;
    this.size = new Vector2();
    this.opts = opts;
    const v = x => ({ value: x });
    this.prep = new Pass(PREP, {
      tScene: v(null),
      tDepth: v(null),
      uTexel: v(new Vector2()),
      uNear: v(1),
      uFar: v(1),
      uFocus: v(30),
      uAperture: v(40),
      uMax: v(14),
      uKeep: v(0.15),
    });
    this.bokeh = new Pass(
      BOKEH,
      { tHalf: v(null), uTexel: v(new Vector2()), uMax: v(14) },
      { defines: { TAPS: opts.taps } },
    );
    this.fill = new Pass(FILL, { tHalf: v(null), uTexel: v(new Vector2()) });
    this.down = new Pass(DOWN, { tIn: v(null), uTexel: v(new Vector2()), uFirst: v(0) });
    this.up = new Pass(UP, { tIn: v(null), tAdd: v(null), uTexel: v(new Vector2()), uMix: v(1) });
    this.final = new Pass(FINAL, {
      tScene: v(null),
      tBlur: v(null),
      tBloom: v(null),
      uTime: v(0),
      uExposure: v(1),
      uBloom: v(0.1),
      uDof: v(1),
      uFxaa: v(0),
      uGrain: v(0.028),
      uVignette: v(0.4),
      uFade: v(1),
      uRes: v(new Vector2()),
    });
    this.focus = 30;
    this.aperture = 1;
  }
  configure(opts) {
    Object.assign(this.opts, opts);
    this.bokeh.material.defines.TAPS = this.opts.taps;
    this.bokeh.material.needsUpdate = true;
    this.w = 0;
  }
  resize(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.dispose();
    const t = (a, b, x = {}) =>
      new WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), {
        type: HalfFloatType,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthBuffer: false,
        ...x,
      });
    const depth = new DepthTexture(w, h, UnsignedIntType);
    depth.minFilter = depth.magFilter = NearestFilter;
    this.scene = t(w, h, { samples: this.opts.samples, depthBuffer: true, depthTexture: depth });
    this.half = t(w / 2, h / 2);
    this.blur = t(w / 2, h / 2);
    this.spread = t(w / 2, h / 2);
    this.mips = [];
    this.ups = [];
    let a = w / 2,
      b = h / 2;
    for (let i = 0; i < 6 && Math.min(a, b) > 8; i++) {
      a /= 2;
      b /= 2;
      this.mips.push(t(a, b));
      this.ups.push(t(a, b));
    }
  }
  dispose() {
    for (const x of [this.scene, this.half, this.blur, this.spread, ...(this.mips || []), ...(this.ups || [])]) {
      x?.depthTexture?.dispose();
      x?.dispose();
    }
  }
  render(scene, camera, time) {
    const r = this.r,
      dof = this.opts.dof;
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    const P = this.prep.u;
    P.tScene.value = this.scene.texture;
    P.tDepth.value = this.scene.depthTexture;
    P.uTexel.value.set(1 / this.w, 1 / this.h);
    P.uNear.value = camera.near;
    P.uFar.value = camera.far;
    P.uFocus.value = this.focus;
    const max = Math.min(20, (this.h / 2) * 0.03);
    P.uMax.value = max;
    P.uAperture.value = max * 1.5 * this.aperture;
    this.prep.render(r, this.half);
    if (dof) {
      const B = this.bokeh.u;
      B.tHalf.value = this.half.texture;
      B.uTexel.value.set(1 / this.half.width, 1 / this.half.height);
      B.uMax.value = max;
      this.bokeh.render(r, this.spread);
      const G = this.fill.u;
      G.tHalf.value = this.spread.texture;
      G.uTexel.value = B.uTexel.value;
      this.fill.render(r, this.blur);
    }
    let src = dof ? this.blur : this.half;
    const D = this.down.u,
      U = this.up.u;
    this.mips.forEach((m, i) => {
      D.tIn.value = src.texture;
      D.uTexel.value.set(1 / src.width, 1 / src.height);
      D.uFirst.value = i === 0 ? 1 : 0;
      this.down.render(r, m);
      src = m;
    });
    let acc = this.mips.at(-1);
    for (let i = this.mips.length - 2; i >= 0; i--) {
      U.tIn.value = acc.texture;
      U.tAdd.value = this.mips[i].texture;
      U.uTexel.value.set(1 / acc.width, 1 / acc.height);
      U.uMix.value = 0.9;
      this.up.render(r, this.ups[i]);
      acc = this.ups[i];
    }
    const F = this.final.u;
    F.tScene.value = this.scene.texture;
    F.tBlur.value = this.blur.texture;
    F.tBloom.value = acc.texture;
    F.uTime.value = time;
    F.uDof.value = dof ? 1 : 0;
    F.uFxaa.value = this.opts.samples ? 0 : 1;
    F.uRes.value.set(this.w, this.h);
    r.setRenderTarget(null);
    this.final.render(r);
  }
}
