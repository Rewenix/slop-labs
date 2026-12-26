// Sky, sun colour and image-based lighting, all computed from the sun's height.
import {
  BackSide,
  ClampToEdgeWrapping,
  Color,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LinearFilter,
  Mesh,
  PMREMGenerator,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderTarget,
  GLSL3,
} from 'three';
import { Pass } from './post.js';

const SKY = /* glsl */ `
  precision highp float;
  in vec2 vUv;
  out vec4 o;
  uniform vec3 uSun;
  uniform float uCloud, uNight;
  #define PI 3.14159265
  float h21(vec2 p){
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vn(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p){
    float a = .5, r = 0.;
    mat2 m = mat2(1.6,1.2,-1.2,1.6);
    for (int i = 0; i < 6; i++) {
      r += a * vn(p);
      p = m * p + 3.7;
      a *= .5;
    }
    return r;
  }
  vec2 rsi(vec3 r0, vec3 rd, float sr){
    float b = 2.*dot(rd, r0), c = dot(r0, r0) - sr*sr, d = b*b - 4.*c;
    if (d < 0.) return vec2(1e5, -1e5);
    d = sqrt(d);
    return vec2(-b - d, -b + d) * .5;
  }
  // Rayleigh + Mie single scattering with ozone absorption, distances in km
  vec3 scatter(vec3 r, vec3 s){
    const float R0 = 6371., R1 = 6471.;
    const vec3 kR = vec3(5.8e-3, 13.5e-3, 33.1e-3), kO = vec3(.65e-3, 1.88e-3, .085e-3);
    const float kM = 5.5e-3;
    vec3 o0 = vec3(0., R0 + .02, 0.);
    float t1 = rsi(o0, r, R1).y;
    vec2 g = rsi(o0, r, R0);
    if (g.x > 0. && g.x < g.y) t1 = min(t1, g.x);
    const int N = 24, M = 6;
    float dt = t1 / float(N), mu = dot(r, s), g1 = .76, oR = 0., oM = 0., oO = 0.;
    vec3 sR = vec3(0.), sM = vec3(0.);
    float pR = 3./(16.*PI) * (1. + mu*mu), pM = 3./(8.*PI) * ((1.-g1*g1)*(1.+mu*mu)) / ((2.+g1*g1) * pow(1. + g1*g1 - 2.*g1*mu, 1.5));
    for (int i = 0; i < N; i++) {
      vec3 p = o0 + r * (float(i) + .5) * dt;
      float h = max(length(p) - R0, 0.), hr = exp(-h/8.) * dt, hm = exp(-h/1.2) * dt;
      oR += hr;
      oM += hm;
      oO += max(0., 1. - abs(h-25.)/15.) * dt;
      float st = rsi(p, s, R1).y / float(M), aR = 0., aM = 0., aO = 0.;
      for (int j = 0; j < M; j++) {
        float hh = max(length(p + s*(float(j)+.5)*st) - R0, 0.);
        aR += exp(-hh/8.)*st;
        aM += exp(-hh/1.2)*st;
        aO += max(0., 1. - abs(hh-25.)/15.)*st;
      }
      vec3 a = exp(-(kR*(oR+aR) + kM*1.1*(oM+aM) + kO*(oO+aO)));
      sR += hr*a;
      sM += hm*a;
    }
    return 20. * (pR*kR*sR + pM*kM*sM);
  }
  void main(){
    float az = (vUv.x - .5) * 2.*PI, el = (vUv.y - .5) * PI;
    vec3 d = vec3(cos(el)*cos(az), sin(el), cos(el)*sin(az));
    vec3 up = normalize(vec3(d.x, max(d.y, .012), d.z));
    vec3 c = scatter(up, uSun);
    c = mix(vec3(dot(c, vec3(.3,.55,.15))), c, .92);
    {
      float l = dot(c, vec3(.3, .5, .2)), day = smoothstep(.10, .42, uSun.y);
      c = mix(c, l * mix(vec3(1.10, .97, .86), vec3(.76, .97, 1.20), day), smoothstep(.30, .0, d.y) * mix(.45, .82, day));
    } // haze: light scattered many times over loses its tint
    // thin high cloud and a low bank along the horizon
    vec2 q = d.xz / (max(d.y, 0.) + .16);
    float mu = dot(d, uSun);
    float ci = smoothstep(.46, .86, fbm(q * vec2(.55, 1.5) + 4.)) * smoothstep(.02, .22, d.y) * .55;
    float bank = smoothstep(.50, .74, fbm(vec2(az * 3.2, el * 15.) + 9.) + .16 - abs(el - .10) * 1.9) * smoothstep(.0, .035, d.y);
    vec3 sunL = scatter(normalize(uSun + vec3(0., .02, 0.)), uSun);
    vec3 cl = mix(c * 1.25 + .035, vec3(1.0, .95, .88) * (.42 + .55 * smoothstep(-.05, .5, uSun.y)), .55) * (1. + .9 * pow(max(mu, 0.), 8.));
    cl = mix(cl, cl * (vec3(1.0, .62, .42) * 1.1), smoothstep(.35, .0, uSun.y));
    c = mix(c, cl, clamp(ci + bank * .8, 0., 1.) * uCloud);
    c += vec3(1., .86, .62) * (pow(max(mu, 0.), 350.) * 2.2 + pow(max(mu, 0.), 24.) * .10) * smoothstep(-.08, .1, uSun.y);
    if (d.y < 0.) { // what the ground throws back up: wet sand on the land side, water on the other
      vec3 zen = scatter(normalize(vec3(.2, 1., .1)), uSun), hor = scatter(normalize(vec3(d.x, .06, d.z)), uSun);
      float e = max(uSun.y, 0.);
      vec3 sand = vec3(.44, .33, .22) * (zen * .9 + hor * .25 + vec3(1., .9, .75) * e * 1.15) ;
      vec3 sea = mix(hor * .75, vec3(.03, .10, .12) * (zen + .4), smoothstep(0., -.5, d.y));
      vec3 g = mix(sand, sea, smoothstep(.12, .42, -d.z) * smoothstep(-.75, -.25, d.y));
      c = mix(c, g, smoothstep(-.012, -.07, d.y));
    }
    c += vec3(.010, .016, .032) * uNight;
    o = vec4(max(c, 0.), 1.);
  }
`;

export class Sky {
  constructor(renderer, scene, size = 1024) {
    this.renderer = renderer;
    this.scene = scene;
    this.sun = new Vector3();
    this.sunColor = new Color();
    this.fogColor = new Color();
    this.rt = new WebGLRenderTarget(size * 2, size, {
      type: HalfFloatType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    });
    this.rt.texture.mapping = EquirectangularReflectionMapping;
    this.rt.texture.wrapS = RepeatWrapping;
    this.rt.texture.wrapT = ClampToEdgeWrapping;
    this.pass = new Pass(SKY, { uSun: { value: this.sun }, uCloud: { value: 1 }, uNight: { value: 0 } });
    this.pmrem = new PMREMGenerator(renderer);
    this.env = null;
    this.dome = new Mesh(
      new SphereGeometry(1, 48, 24),
      new ShaderMaterial({
        glslVersion: GLSL3,
        side: BackSide,
        depthWrite: false,
        depthTest: true,
        uniforms: {
          tSky: { value: this.rt.texture },
          uSun: { value: this.sun },
          uDisc: { value: new Color() },
        },
        vertexShader: `
          out vec3 vD;
          void main(){
            vD = position;
            vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.);
            gl_Position = p.xyww;
          }
        `,
        fragmentShader: `
          precision highp float;
          in vec3 vD;
          out vec4 o;
          uniform sampler2D tSky;
          uniform vec3 uSun, uDisc;
          void main(){
            vec3 d = normalize(vD);
            vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + .5, asin(clamp(d.y, -1., 1.)) / 3.14159265 + .5);
            vec3 c = textureLod(tSky, uv, 0.).rgb;
            float m = dot(d, uSun);
            c += uDisc * smoothstep(.99985, .99995, m) * 60.;
            o = vec4(c, 1.);
          }
        `,
      }),
    );
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    scene.add(this.dome);
  }

  // elevation and azimuth in degrees; azimuth 0 looks out to sea (-z), positive swings to the right
  set(elevation, azimuth) {
    const e = (elevation * Math.PI) / 180,
      a = (azimuth * Math.PI) / 180;
    this.elevation = elevation;
    this.sun.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    // sunlight that survives the trip through the air
    const y = Math.max(this.sun.y, 0.0),
      mass = 1 / (y + 0.15 * Math.pow(Math.max(0.1, 93.885 - (90 - elevation)), -1.253));
    const air = Math.min(mass, 38);
    const kR = [0.0464, 0.108, 0.265],
      kM = 0.045;
    const t = kR.map(k => Math.exp(-(k + kM) * Math.min(air, 24)));
    const dim = Math.max(0, Math.min(1, (elevation + 1.5) / 5));
    this.sunColor.setRGB(t[0], t[1], t[2]).multiplyScalar(dim);
    this.pass.u.uNight.value = Math.max(0, Math.min(1, (3 - elevation) / 9));
    this.dome.material.uniforms.uDisc.value.copy(this.sunColor);
    this.pass.render(this.renderer, this.rt);
    this.env = this.pmrem.fromEquirectangular(this.rt.texture, this.env);
    this.scene.environment = this.env.texture;
  }
}
