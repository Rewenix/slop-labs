// The setting: sky dome, wet rippled sand with footprints, pebbles, shells and light.

import {
  BackSide, BufferAttribute, BufferGeometry, Color, DirectionalLight, Group, IcosahedronGeometry,
  InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial,
  Object3D, OneFactor, AddEquation, ReverseSubtractEquation, CustomBlending, OrthographicCamera, PlaneGeometry, RepeatWrapping,
  RGBAFormat, Scene, ShaderMaterial, SphereGeometry, UnsignedByteType, Vector3, Vector4, WebGLRenderTarget,
} from '../vendor/three.js';
import { TAU, noise, random, smooth } from './math.js';

/** How far from the middle of the beach the crab may roam. */
export const ROAM = 4.2;
const PRINT_AREA = 13;
export const SEGMENTS = 20; // limb segments that shade the sand

/** Height of the sand. The mesh, the feet and the camera all read this one function. */
export function sandHeight(x, z) {
  const drift = noise(x * 0.32, z * 0.32, 2);
  const swell = 0.1 * noise(x * 0.16 + 5, z * 0.16, 1) + 0.035 * noise(x * 0.6, z * 0.6 + 3, 4);
  const phase = (x * 0.22 + z * 0.975) * 6.6 + 2.6 * drift + 0.8 * noise(x * 0.9, z * 0.9, 7);
  const strength = 0.5 + 0.5 * noise(x * 0.4 + 9, z * 0.4 - 4, 3);
  const ripple = Math.sin(phase + 0.45 * Math.sin(phase));
  return swell + 0.021 * (0.35 + 0.9 * strength) * ripple;
}

function sandMesh(cells) {
  const reach = 30;
  // Dense near the crab, sparse towards the horizon.
  const warp = t => reach * (0.16 * t + 0.84 * t ** 5);
  const n = cells + 1;
  const position = new Float32Array(n * n * 3), normal = new Float32Array(n * n * 3);
  const index = new Uint32Array(cells * cells * 6);
  let k = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, k += 3) {
    const x = warp((i / cells) * 2 - 1), z = warp((j / cells) * 2 - 1), e = 0.02;
    position.set([x, sandHeight(x, z), z], k);
    const nx = (sandHeight(x - e, z) - sandHeight(x + e, z)) / (2 * e);
    const nz = (sandHeight(x, z - e) - sandHeight(x, z + e)) / (2 * e);
    const l = Math.hypot(nx, 1, nz);
    normal.set([nx / l, 1 / l, nz / l], k);
  }
  k = 0;
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++, k += 6) {
    const a = j * n + i;
    index.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], k);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}

const FULLSCREEN = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const TILE_NOISE = /* glsl */`
  float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030) + 0.137); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13 + p.y); }
  float tiled(vec2 p, float n) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(mod(i, n)), hash(mod(i + vec2(1, 0), n)), f.x),
               mix(hash(mod(i + vec2(0, 1), n)), hash(mod(i + 1.0, n)), f.x), f.y);
  }
  float layers(vec2 uv, float n) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * tiled(uv * n, n); n *= 2.0; a *= 0.5; }
    return s;
  }
`;

/** One repeating tile of sand: grain slopes in rg, grain tint in b, low lumps in a. */
function grainTexture(renderer, size) {
  const target = new WebGLRenderTarget(size, size, {
    format: RGBAFormat, type: UnsignedByteType, wrapS: RepeatWrapping, wrapT: RepeatWrapping,
    minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, depthBuffer: false,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  const material = new ShaderMaterial({
    vertexShader: FULLSCREEN,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      ${TILE_NOISE}
      vec2 grain(vec2 uv, float n) { // dome height, id
        vec2 p = uv * n, c = floor(p); float best = 9.0, id = 0.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 q = c + vec2(i, j), w = mod(q, n);
          vec2 o = vec2(hash(w), hash(w + 57.0)) * 0.8 + 0.1;
          float d = length(q + o - p);
          if (d < best) { best = d; id = hash(w + 131.0); }
        }
        return vec2(sqrt(max(0.0, 1.0 - best * best * 1.9)), id);
      }
      float height(vec2 uv) {
        vec2 a = grain(uv, 200.0), b = grain(uv, 74.0);
        return a.x * 0.0036 * (0.5 + a.y) + step(0.86, b.y) * b.x * 0.0075 + layers(uv, 7.0) * 0.05;
      }
      void main() {
        float e = 1.0 / ${size}.0;
        vec2 slope = vec2(height(vUv + vec2(e, 0)) - height(vUv - vec2(e, 0)), height(vUv + vec2(0, e)) - height(vUv - vec2(0, e))) / (2.0 * e * 1.5);
        vec2 a = grain(vUv, 200.0), b = grain(vUv, 74.0);
        float tint = 0.5 + (a.y - 0.5) * 0.5 + (layers(vUv + 0.31, 9.0) - 0.5) * 0.25;
        float big = step(0.86, b.y) * smoothstep(0.1, 0.5, b.x);
        tint = mix(tint, fract(b.y * 91.0), big * 0.85);
        gl_FragColor = vec4(clamp(slope * 0.5 + 0.5, 0.0, 1.0), clamp(tint, 0.0, 1.0), layers(vUv, 7.0));
      }`,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  const scene = new Scene();
  scene.add(quad);
  renderer.setRenderTarget(target);
  renderer.render(scene, new OrthographicCamera());
  renderer.setRenderTarget(null);
  material.dispose();
  quad.geometry.dispose();
  return target.texture;
}

/** Footprints: r holds the dent, g the pushed-up rim. Everything slowly settles back. */
class Footprints {
  constructor(renderer, size) {
    this.renderer = renderer;
    this.target = new WebGLRenderTarget(size, size, {
      format: RGBAFormat, type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false,
    });
    const half = PRINT_AREA / 2;
    this.camera = new OrthographicCamera(-half, half, half, -half, -1, 1);
    this.scene = new Scene();
    this.stamp = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
      uniforms: { strength: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vUv; uniform float strength;
        void main() {
          float d = length(vUv * vec2(1.0, 1.0 + 0.3 * vUv.x));
          float dent = smoothstep(0.62, 0.12, d);
          float rim = smoothstep(0.42, 0.62, d) * smoothstep(1.0, 0.66, d) * (0.65 + 0.5 * vUv.x);
          gl_FragColor = vec4(dent, max(0.0, rim), 0.0, 1.0) * strength;
        }`,
      transparent: true, depthTest: false, depthWrite: false,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor,
    }));
    this.fade = new Mesh(new PlaneGeometry(PRINT_AREA, PRINT_AREA), new ShaderMaterial({
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'void main() { gl_FragColor = vec4(1.01 / 255.0); }',
      transparent: true, depthTest: false, depthWrite: false,
      blending: CustomBlending, blendEquation: ReverseSubtractEquation, blendSrc: OneFactor, blendDst: OneFactor,
    }));
    this.scene.add(this.stamp, this.fade);
    this.queue = [];
    this.clock = 0;
    this.#draw(() => renderer.clear());
  }

  #draw(fn) {
    const { renderer } = this;
    const old = renderer.getRenderTarget(), auto = renderer.autoClear, color = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = false;
    renderer.setRenderTarget(this.target);
    fn();
    renderer.setRenderTarget(old);
    renderer.autoClear = auto;
    renderer.setClearColor(color, alpha);
  }

  /** Queue one print; angle is the direction the foot pushed. */
  add(x, z, angle, size = 0.12, strength = 0.85) { this.queue.push([x, z, angle, size, strength]); }

  update(dt) {
    this.clock += dt;
    const settle = this.clock > 0.22;
    if (!settle && !this.queue.length) return;
    this.#draw(() => {
      this.fade.visible = false;
      this.stamp.visible = true;
      for (const [x, z, angle, size, strength] of this.queue) {
        this.stamp.position.set(x, -z, 0);
        this.stamp.rotation.z = angle;
        this.stamp.scale.set(size * 1.35, size, 1);
        this.stamp.material.uniforms.strength.value = strength;
        this.renderer.render(this.scene, this.camera);
      }
      if (settle) {
        this.fade.visible = true;
        this.stamp.visible = false;
        this.renderer.render(this.scene, this.camera);
      }
    });
    this.queue.length = 0;
    if (settle) this.clock = 0;
  }
}

/** Soft shade cast by the crab's own bulk: an ellipsoid for the body, capsules for the limbs. */
export const OCCLUSION = /* glsl */`
  uniform mat4 uBodyInverse;
  float bodyShade(vec3 p, vec3 n) {
    const vec3 radii = vec3(0.98, 0.34, 0.62);
    vec3 q = (uBodyInverse * vec4(p, 1.0)).xyz / radii;
    vec3 m = normalize((uBodyInverse * vec4(n, 0.0)).xyz * radii);
    float l = max(length(q), 1.0);
    return clamp(dot(m, -q / l) * 0.85 + 0.15, 0.0, 1.0) / (l * l);
  }
`;

const PEBBLE_COLORS = [0x6b625b, 0x8d8176, 0x4b4644, 0xa79a89, 0x7d6a5a, 0xb7aca0, 0x5a4a42];
const SHELL_COLORS = [0xe9dcc8, 0xd9b9a0, 0xcfc4b8, 0xe6c9b4, 0xb9a79a];

function cockleShell() {
  const nu = 72, nv = 18, position = [], index = [], color = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const v = j / nv, a = ((i / nu) - 0.5) * TAU;
    const rib = Math.cos(a * 30) * smooth(0.1, 0.6, v) * smooth(3.1, 2, Math.abs(a));
    const r = v * (1 + 0.012 * rib) * (0.66 + 0.4 * Math.cos(a) + 0.07 * Math.cos(2 * a));
    const y = 0.5 * Math.sqrt(Math.max(0, 1 - (v * 0.99) ** 2.3)) + 0.018 * rib * (1 - 0.4 * v);
    position.push(Math.sin(a) * r * 1.22, y, Math.cos(a) * r - 0.4);
    const c = 0.82 + 0.12 * Math.sin(v * 26) * smooth(0.2, 0.9, v) + 0.1 * rib;
    color.push(c, c * 0.985, c * 0.96);
    if (j < nv && i < nu) {
      const q = j * (nu + 1) + i;
      index.push(q, q + nu + 1, q + 1, q + 1, q + nu + 1, q + nu + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function pebble(seed) {
  const g = new IcosahedronGeometry(1, 3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = 1 + 0.2 * noise(x * 1.1 + seed, y * 1.1, z * 1.1) + 0.05 * noise(x * 3 + seed, y * 3, z * 3);
    p.setXYZ(i, x * r, y * r * 0.62, z * r * 0.82);
  }
  g.computeVertexNormals();
  // The sphere mesh has split triangles; the smooth normal of a lumpy sphere is close to its position.
  const n = g.attributes.normal, v = new Vector3(), w = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i) / 0.42, p.getZ(i) / 0.72).normalize();
    w.set(n.getX(i), n.getY(i), n.getZ(i)).multiplyScalar(0.25).add(v).normalize();
    n.setXYZ(i, w.x, w.y, w.z);
  }
  return g;
}

export class Beach {
  constructor(renderer, sky, { cells = 260, grain = 2048, prints = 1024, shadow = 2048 } = {}) {
    this.group = new Group();
    this.prints = new Footprints(renderer, prints);
    this.uniforms = {
      uGrain: { value: grainTexture(renderer, grain) },
      uPrints: { value: this.prints.target.texture },
      uPrintStep: { value: 1 / prints },
      uBodyInverse: { value: new Matrix4() },
      uFrom: { value: Array.from({ length: SEGMENTS }, () => new Vector4(0, -9, 0, 0.05)) },
      uTo: { value: Array.from({ length: SEGMENTS }, () => new Vector3(0, -9, 0)) },
    };

    const dome = new Mesh(new SphereGeometry(1, 48, 32), new ShaderMaterial({
      uniforms: { sky: { value: sky } },
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vDir; uniform sampler2D sky;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        vec3 look(vec2 uv) { // smooth cubic upsampling of the soft-focus sky
          vec2 size = vec2(textureSize(sky, 0)), p = uv * size - 0.5, f = fract(p), i = floor(p) + 0.5;
          vec2 w0 = f * f * (3.0 - 2.0 * f), g0 = 1.0 - w0;
          vec3 c = vec3(0.0);
          vec4 wx = vec4((1.0 - f.x) * (1.0 - f.x) * (1.0 - f.x), 4.0 - 6.0 * f.x * f.x + 3.0 * f.x * f.x * f.x,
            1.0 + 3.0 * f.x + 3.0 * f.x * f.x - 3.0 * f.x * f.x * f.x, f.x * f.x * f.x) / 6.0;
          vec4 wy = vec4((1.0 - f.y) * (1.0 - f.y) * (1.0 - f.y), 4.0 - 6.0 * f.y * f.y + 3.0 * f.y * f.y * f.y,
            1.0 + 3.0 * f.y + 3.0 * f.y * f.y - 3.0 * f.y * f.y * f.y, f.y * f.y * f.y) / 6.0;
          for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
            vec2 q = (i + vec2(x - 1, y - 1)) / size;
            c += textureLod(sky, vec2(fract(q.x), clamp(q.y, 0.002, 0.998)), 0.0).rgb * wx[x] * wy[y];
          }
          return c;
        }
        void main() {
          vec3 d = normalize(vDir);
          vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
          // Lift the photographed beach to the brightness of the sand it meets.
          gl_FragColor = vec4(look(uv) * mix(vec3(1.0), vec3(1.62, 1.5, 1.36), smoothstep(0.004, -0.05, d.y)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
        }`,
      side: BackSide, depthWrite: false, depthTest: false,
    }));
    dome.frustumCulled = false;
    dome.renderOrder = -2;
    this.group.add(dome);

    this.sand = new Mesh(sandMesh(cells), this.#sandMaterial());
    this.sand.receiveShadow = true;
    this.sand.renderOrder = -1;
    this.group.add(this.sand);

    this.#scatter();

    this.sun = new DirectionalLight(0xffc68a, 3.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(shadow);
    Object.assign(this.sun.shadow.camera, { left: -3.1, right: 3.1, top: 3.1, bottom: -3.1, near: 1, far: 18 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.012;
    this.sun.shadow.radius = 2.5;
    this.sunward = new Vector3(0.86, 0.5, -0.3).normalize();
    this.group.add(this.sun, this.sun.target);
  }

  #sandMaterial() {
    const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, transparent: true });
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSand; varying vec3 vSandNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSand = position; vSandNormal = normal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', /* glsl */`#include <common>
          varying vec3 vSand; varying vec3 vSandNormal;
          uniform sampler2D uGrain, uPrints; uniform float uPrintStep;
          uniform vec4 uFrom[${SEGMENTS}]; uniform vec3 uTo[${SEGMENTS}];
          ${OCCLUSION}
          float dent(vec2 uv) { vec2 t = texture2D(uPrints, uv).rg; return t.g * 0.016 - t.r * 0.038; }
          vec3 sandN; float sandWet; float sandFilm; float sandDent;
        `)
        .replace('#include <map_fragment>', /* glsl */`
          vec2 g1uv = vSand.xz / 1.5;
          vec2 g2uv = mat2(0.8, 0.6, -0.6, 0.8) * vSand.xz / 2.35 + 0.37;
          vec4 g1 = texture2D(uGrain, g1uv), g2 = texture2D(uGrain, g2uv);
          float lumps = texture2D(uGrain, vSand.xz / 7.3 + 0.11).a, patchy = texture2D(uGrain, vSand.zx / 19.0 + 0.53).a;
          float range = length(vSand.xz);

          vec2 puv = vSand.xz / ${PRINT_AREA.toFixed(1)}; puv = vec2(puv.x + 0.5, 0.5 - puv.y);
          vec2 inside = smoothstep(0.5, 0.48, abs(puv - 0.5)); float on = inside.x * inside.y;
          float s = uPrintStep, w = ${PRINT_AREA.toFixed(1)} * uPrintStep * 2.0;
          vec2 pslope = vec2(dent(puv + vec2(s, 0.0)) - dent(puv - vec2(s, 0.0)), dent(puv - vec2(0.0, s)) - dent(puv + vec2(0.0, s))) / w * on;
          sandDent = texture2D(uPrints, puv).r * on;

          // Water lingers in the troughs of the ripples, and in broad damp patches.
          float low = clamp(0.5 - (vSand.y + 0.012) * 9.0, 0.0, 1.0);
          sandWet = smoothstep(0.34, 0.62, patchy * 0.72 + low * 0.36 + (lumps - 0.5) * 0.35);
          sandWet = max(sandWet, sandDent * 0.55);
          sandFilm = smoothstep(0.62, 0.94, patchy * 0.55 + low * 0.62 + (lumps - 0.5) * 0.3) * (1.0 - smoothstep(0.1, 0.6, sandDent) * 0.5);

          vec2 slope = (g1.xy - 0.5) * 2.0 + mat2(0.8, -0.6, 0.6, 0.8) * (g2.xy - 0.5) * 1.1;
          slope *= mix(mix(0.62, 0.42, sandWet), 0.05, sandFilm);
          slope += pslope;
          sandN = normalize(normalize(vSandNormal) + vec3(-slope.x, 0.0, -slope.y));

          float tint = mix(g1.b, g2.b, 0.35);
          vec3 dry = mix(vec3(0.41, 0.345, 0.245), vec3(0.63, 0.565, 0.445), smoothstep(0.2, 0.8, tint));
          dry = mix(dry, vec3(0.16, 0.12, 0.1), smoothstep(0.2, 0.1, tint) * 0.7);
          dry *= 0.86 + 0.28 * lumps;
          vec3 wet = dry * dry * vec3(0.79, 0.77, 0.74) + vec3(0.02, 0.016, 0.014);
          diffuseColor.rgb = mix(dry, wet, sandWet * 0.92);
          diffuseColor.rgb *= 1.0 - 0.3 * sandDent;
          // Melt into the soft-focus beach behind.
          diffuseColor.a = (1.0 - smoothstep(15.0, 31.0, distance(vSand, cameraPosition))) * (1.0 - smoothstep(21.0, 29.0, range));
        `)
        .replace('#include <roughnessmap_fragment>', /* glsl */`
          float roughnessFactor = mix(mix(0.92, 0.46, sandWet), 0.07, sandFilm);
        `)
        .replace('#include <normal_fragment_maps>', /* glsl */`
          normal = normalize((viewMatrix * vec4(sandN, 0.0)).xyz);
        `)
        .replace('#include <aomap_fragment>', /* glsl */`
          float shade = 1.0 - 0.94 * bodyShade(vSand, vec3(0.0, 1.0, 0.0));
          if (range < 9.0) for (int i = 0; i < ${SEGMENTS}; i++) {
            vec3 a = uFrom[i].xyz - vSand, ab = uTo[i] - uFrom[i].xyz;
            vec3 d = a + ab * clamp(-dot(a, ab) / max(dot(ab, ab), 1e-5), 0.0, 1.0);
            float l = length(d), r = uFrom[i].w;
            shade *= 1.0 - 0.8 * clamp(0.25 + 0.75 * d.y / max(l, 1e-4), 0.0, 1.0) * clamp(r * r / (l * l + r * r * 0.35), 0.0, 1.0);
          }
          shade *= 1.0 - 0.35 * sandDent;
          reflectedLight.indirectDiffuse *= shade;
          reflectedLight.indirectSpecular *= mix(shade, 1.0, 0.15);
        `);
    };
    return material;
  }

  #scatter() {
    const rnd = random(77), o = new Object3D(), c = new Color();
    const place = (geometry, material, count, build) => {
      const mesh = new InstancedMesh(geometry, material, count);
      for (let i = 0; i < count; i++) {
        build(i);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
        mesh.setColorAt(i, c);
      }
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    };
    const spot = (near, far) => {
      const a = rnd() * TAU, r = near + (far - near) * rnd() ** 1.4;
      return [Math.cos(a) * r, Math.sin(a) * r];
    };
    const stone = new MeshStandardMaterial({ roughness: 0.42 });
    for (const seed of [2, 14, 31]) {
      place(pebble(seed), stone, 34, () => {
        const [x, z] = spot(1.1, 10), size = 0.018 + 0.075 * rnd() ** 4;
        o.position.set(x, sandHeight(x, z) + size * 0.16, z);
        o.rotation.set(rnd() * 0.5, rnd() * TAU, rnd() * 0.5);
        o.scale.setScalar(size);
        c.set(PEBBLE_COLORS[Math.floor(rnd() * PEBBLE_COLORS.length)]).multiplyScalar(0.75 + rnd() * 0.5);
      });
    }
    const shell = new MeshStandardMaterial({ roughness: 0.5, vertexColors: true, side: 2 });
    place(cockleShell(), shell, 16, i => {
      const [x, z] = i < 3 ? [[2.7, 1.75], [-2.95, 0.4], [1.0, -2.5]][i] : spot(3.2, 10);
      const size = 0.09 + 0.12 * rnd();
      o.position.set(x, sandHeight(x, z) - size * 0.08, z);
      o.rotation.set((rnd() - 0.5) * 0.4, rnd() * TAU, (rnd() - 0.5) * 0.4);
      o.scale.set(size, size, size * 1.02);
      c.set(SHELL_COLORS[Math.floor(rnd() * SHELL_COLORS.length)]);
    });
  }

  /** Keep the light and shade centred on the crab. */
  follow(x, z, bodyMatrix) {
    this.uniforms.uBodyInverse.value.copy(bodyMatrix).invert();
    this.sun.target.position.set(x, 0.2, z);
    this.sun.position.copy(this.sunward).multiplyScalar(9).add(this.sun.target.position);
  }
}
