// The tide flat: beach terrain with wet sand and footprints, surf, sky, stones and light.
import {
  BackSide, BufferAttribute, BufferGeometry, Color, CustomBlending, CylinderGeometry, DirectionalLight,
  DoubleSide, Float32BufferAttribute, HalfFloatType, IcosahedronGeometry, InstancedMesh, MaxEquation, Mesh,
  MeshStandardMaterial, Object3D, OneFactor, OrthographicCamera, PlaneGeometry, PMREMGenerator, Scene,
  ShaderMaterial, SphereGeometry, SrcColorFactor, Vector2, Vector3, Vector4, WebGLRenderTarget, ZeroFactor,
} from 'three';
import { clamp, fbm3, noise3, rng, smooth } from './noise.js';

export const SUN = new Vector3(-0.48, 0.6, 0.64).normalize();
const HORIZON = [0.74, 0.56, 0.43]; // linear colour of the hazy horizon
const MAP_SIZE = 12; // world units covered by the footprint texture

/* ------------------------------------------------------------------ terrain */

function rawHeight(x, z) {
  const distance = Math.hypot(x, z);
  const slope = 0.045 * clamp(z, -24, 30);
  const swell = fbm3(x * 0.85, z * 0.85, 0.5, 3) * 0.055;
  const dunes = fbm3(x * 0.16, z * 0.16, 4.2, 3) * 0.95 * smooth(6, 15, distance) * smooth(-3, 6, z);
  const ripples = Math.sin(z * 8.6 + x * 0.7 + fbm3(x * 0.55, z * 0.55, 7.7, 3) * 7) * 0.011 * smooth(1.4, -1.4, z);
  return slope + swell + dunes + ripples;
}
const ORIGIN = rawHeight(0, 0);
export const groundHeight = (x, z) => rawHeight(x, z) - ORIGIN;

const waterLevel = t => -0.172 + 0.05 * Math.sin(t * 0.72) + 0.028 * Math.sin(t * 0.29 + 1.3);

/** A grid that is fine around the crab and coarse toward the horizon. */
function warpedGrid(columns, rows, mapX, mapZ, height) {
  const positions = new Float32Array((columns + 1) * (rows + 1) * 3);
  const index = [];
  let k = 0;
  for (let j = 0; j <= rows; j++) {
    const z = mapZ(j / rows);
    for (let i = 0; i <= columns; i++) {
      const x = mapX(i / columns);
      positions[k++] = x;
      positions[k++] = height(x, z);
      positions[k++] = z;
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = j * (columns + 1) + i;
      const b = a + columns + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

const spread = (reach, fine) => u => {
  const t = u * 2 - 1;
  return Math.sign(t) * (fine * Math.abs(t) + (1 - fine) * Math.abs(t) ** 3) * reach;
};

/* ------------------------------------------------------------------ shaders */

const SKY_GLSL = /* glsl */`
uniform vec3 uSun;
float skyHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float skyNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(skyHash(i), skyHash(i + vec2(1, 0)), f.x), mix(skyHash(i + vec2(0, 1)), skyHash(i + vec2(1, 1)), f.x), f.y);
}
vec3 skyColor(vec3 d) {
  float y = d.y;
  vec3 col = mix(vec3(${HORIZON}), vec3(0.38, 0.5, 0.64), smoothstep(0.0, 0.2, y));
  col = mix(col, vec3(0.09, 0.21, 0.47), smoothstep(0.14, 0.75, y));
  float s = max(dot(d, uSun), 0.0);
  col += vec3(0.85, 0.52, 0.28) * pow(s, 7.0) * 0.28;
  if (y > 0.0) {
    vec2 p = d.xz / (y + 0.13);
    float c = skyNoise(p * vec2(0.7, 1.5)) * 0.55 + skyNoise(p * vec2(1.9, 3.6) + 3.1) * 0.3 + skyNoise(p * 7.0) * 0.15;
    float cloud = smoothstep(0.5, 0.82, c) * smoothstep(0.015, 0.16, y);
    col = mix(col, vec3(0.95, 0.77, 0.64), cloud * 0.62);
  }
  col += vec3(9.0, 6.6, 4.2) * smoothstep(0.9990, 0.9996, s);
  return col;
}
`;

const domeVertex = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}`;

function makeSky(below) {
  const mesh = new Mesh(new SphereGeometry(10, 48, 24), new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { uSun: { value: SUN }, uBelow: { value: below ? 1 : 0 } },
    vertexShader: domeVertex,
    fragmentShader: /* glsl */`
      uniform float uBelow;
      varying vec3 vDir;
      ${SKY_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = skyColor(d);
        // Only the reflection map needs the warm bounce light from the sand.
        col = mix(col, vec3(0.3, 0.2, 0.11), smoothstep(0.02, -0.18, d.y) * uBelow);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

function makeGroundMaterial(uniforms) {
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vGround;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGround = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uImprint;
        uniform float uWet;
        uniform vec4 uCrab; // x, z, cos(heading), sin(heading)
        uniform vec3 uHaze;
        varying vec3 vGround;
        float gHash(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }
        float gNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), f.x), f.y);
        }
        // Round flecks scattered one per grid cell; "amount" is the share of cells that hold one.
        float gFleck(vec2 p, float amount, float seed) {
          vec2 cell = floor(p) + seed;
          vec2 jitter = vec2(gHash(cell + 3.1), gHash(cell + 7.7)) - 0.5;
          float radius = 0.12 + 0.3 * gHash(cell + 1.3);
          float d = length(fract(p) - 0.5 - jitter * 0.4);
          return step(1.0 - amount, gHash(cell)) * (1.0 - smoothstep(radius - 0.1, radius + 0.06, d));
        }
        vec3 gPerturb(vec3 surfPos, vec3 n, vec2 dH, float faceDir) {
          vec3 sigmaX = dFdx(surfPos), sigmaY = dFdy(surfPos);
          vec3 r1 = cross(sigmaY, n), r2 = cross(n, sigmaX);
          float det = dot(sigmaX, r1) * faceDir;
          vec3 grad = sign(det) * (dH.x * r1 + dH.y * r2);
          return normalize(abs(det) * n - grad);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 gp = vGround.xz;
        float gPixel = length(fwidth(gp));
        float gNear = 1.0 - smoothstep(0.006, 0.028, gPixel);
        float mottle = gNoise(gp * 1.1) * 0.55 + gNoise(gp * 3.7) * 0.3 + gNoise(gp * 13.0) * 0.15;
        float edge = uWet + (gNoise(gp * 1.7) - 0.5) * 0.06 + (gNoise(gp * 6.3) - 0.5) * 0.018;
        float wet = 1.0 - smoothstep(edge - 0.008, edge + 0.085, vGround.y);
        vec3 sand = mix(vec3(0.47, 0.32, 0.18), vec3(0.145, 0.094, 0.052), wet);
        sand *= 0.72 + 0.56 * mottle;
        sand *= 1.0 + ((gNoise(gp * 46.0) - 0.5) * 0.5 + (gNoise(gp * 97.0) - 0.5) * 0.35) * gNear;
        sand = mix(sand, sand * 0.4, gFleck(gp * 61.0, 0.11, 0.0) * gNear * 0.85);
        sand = mix(sand, vec3(0.7, 0.58, 0.43), gFleck(gp * 39.0, 0.045, 17.0) * gNear * 0.7);
        sand = mix(sand, vec3(0.4, 0.17, 0.09), gFleck(gp * 23.0, 0.03, 41.0) * gNear * 0.6);
        float imprint = 0.0;
        vec2 mapUv = gp / ${MAP_SIZE.toFixed(1)} + 0.5;
        if (mapUv.x > 0.0 && mapUv.x < 1.0 && mapUv.y > 0.0 && mapUv.y < 1.0) {
          imprint = clamp(texture2D(uImprint, mapUv).r, 0.0, 1.0);
        }
        sand *= 1.0 - imprint * 0.38;
        // Soft contact shading where the body hangs low over the sand.
        vec2 offset = gp - uCrab.xy;
        offset = vec2(uCrab.z * offset.x - uCrab.w * offset.y, uCrab.w * offset.x + uCrab.z * offset.y);
        vec2 oval = offset / vec2(1.15, 0.8);
        sand *= 1.0 - exp(-dot(oval, oval) * 1.5) * 0.46;
        diffuseColor.rgb *= sand;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.96, 0.36 + gNoise(gp * 4.0) * 0.14, wet);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float relief = (gNoise(gp * 21.0) * 0.008 + gNoise(gp * 55.0) * 0.0032) * gNear
          + gNoise(gp * 6.0) * 0.012 * (1.0 - wet * 0.75) - imprint * 0.026;
        normal = gPerturb(-vViewPosition, normal, vec2(dFdx(relief), dFdy(relief)), faceDirection);`)
      .replace('#include <opaque_fragment>', `
        outgoingLight = mix(outgoingLight, uHaze, smoothstep(12.0, 42.0, length(vViewPosition)));
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'beach-sand';
  return material;
}

function makeWater() {
  const geometry = warpedGrid(150, 180, spread(70, 0.2), v => -1 - v ** 1.85 * 75, () => 0);
  const position = geometry.attributes.position;
  const ground = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) ground[i] = groundHeight(position.getX(i), position.getZ(i));
  geometry.setAttribute('aGround', new BufferAttribute(ground, 1));
  // warpedGrid runs +z first here, so flip the winding to face upward.
  const index = geometry.index.array;
  for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];

  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: { uSun: { value: SUN }, uTime: { value: 0 }, uLevel: { value: -0.17 } },
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform float uLevel;
      attribute float aGround;
      varying vec3 vWorld;
      varying float vGround;
      void main() {
        vec3 p = position;
        float open = smoothstep(-4.0, -13.0, p.z);
        float wave = sin(p.z * 1.55 + uTime * 1.35 + sin(p.x * 0.37) * 1.4) * 0.03 + sin(p.x * 1.9 - p.z * 0.8 + uTime * 1.8) * 0.011;
        p.y = uLevel + wave * mix(0.35, 2.1, open);
        vGround = aGround;
        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform float uLevel;
      varying vec3 vWorld;
      varying float vGround;
      ${SKY_GLSL}
      float ripple(vec2 p) {
        return skyNoise(p * 1.6 + vec2(uTime * 0.35, uTime * 0.5)) * 0.045 + skyNoise(p * 4.3 - vec2(uTime * 0.6, -uTime * 0.3)) * 0.016;
      }
      void main() {
        float depth = vWorld.y - vGround + (skyNoise(vWorld.xz * 2.3 + uTime * 0.25) - 0.5) * 0.028;
        if (depth <= 0.0) discard;
        float distanceToEye = length(cameraPosition - vWorld);
        float flatten = 1.0 / (1.0 + distanceToEye * 0.06);
        float h = ripple(vWorld.xz);
        float e = 0.06;
        vec3 n = normalize(vec3((h - ripple(vWorld.xz + vec2(e, 0.0))) / e * flatten, 1.0, (h - ripple(vWorld.xz + vec2(0.0, e))) / e * flatten));
        vec3 v = normalize(cameraPosition - vWorld);
        float fresnel = 0.025 + 0.975 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 r = reflect(-v, n);
        r.y = abs(r.y);
        vec3 body = mix(vec3(0.2, 0.22, 0.13), vec3(0.012, 0.085, 0.11), smoothstep(0.0, 0.5, depth));
        vec3 col = mix(body, skyColor(r), clamp(fresnel * 1.15 + 0.04, 0.0, 1.0));
        float alpha = clamp(mix(0.16, 0.93, smoothstep(0.0, 0.38, depth)) + fresnel * 0.55, 0.0, 1.0);
        // Lacy foam at the edge of the swash.
        float lace = skyNoise(vWorld.xz * 6.5 + vec2(0.0, uTime * 0.6)) * 0.6 + skyNoise(vWorld.xz * 19.0 - uTime * 0.45) * 0.4;
        float holes = smoothstep(0.4, 0.68, lace);
        float foam = (1.0 - smoothstep(0.004, 0.038, depth)) * (0.35 + holes * 0.65)
          + (1.0 - smoothstep(0.035, 0.15, depth)) * smoothstep(0.55, 0.75, lace) * 0.42;
        foam = clamp(foam * (1.0 - smoothstep(14.0, 34.0, distanceToEye)), 0.0, 1.0);
        col = mix(col, vec3(0.84, 0.79, 0.71), foam);
        alpha = mix(alpha, 0.9, foam);
        float haze = smoothstep(14.0, 52.0, distanceToEye);
        col = mix(col, vec3(${HORIZON}), haze);
        gl_FragColor = vec4(col, mix(alpha, 1.0, haze));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

/* ------------------------------------------------------------------ footprints */

class Imprints {
  constructor(renderer) {
    this.renderer = renderer;
    this.target = new WebGLRenderTarget(1024, 1024, { type: HalfFloatType, depthBuffer: false });
    this.camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.queue = [];
    this.timer = 0;

    this.stamp = new ShaderMaterial({
      uniforms: { uAt: { value: new Vector2() }, uSize: { value: new Vector2(0.05, 0.05) }, uAngle: { value: 0 }, uStrength: { value: 1 } },
      vertexShader: /* glsl */`
        uniform vec2 uAt;
        uniform vec2 uSize;
        uniform float uAngle;
        varying vec2 vLocal;
        void main() {
          vLocal = position.xy;
          vec2 p = position.xy * uSize;
          float c = cos(uAngle), s = sin(uAngle);
          vec2 world = uAt + vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
          gl_Position = vec4(world / ${(MAP_SIZE / 2).toFixed(1)}, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform float uStrength;
        varying vec2 vLocal;
        void main() {
          gl_FragColor = vec4(vec3(smoothstep(1.0, 0.3, length(vLocal)) * uStrength), 1.0);
        }`,
      blending: CustomBlending,
      blendEquation: MaxEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      side: DoubleSide,
      depthTest: false,
      depthWrite: false,
    });

    // Multiplies what is already there, to let old tracks soften and waves wipe them.
    this.fade = new ShaderMaterial({
      uniforms: { uFrom: { value: -1 }, uTo: { value: 1 }, uKeep: { value: 0.98 } },
      vertexShader: /* glsl */`
        uniform float uFrom;
        uniform float uTo;
        void main() {
          gl_Position = vec4(position.x, mix(uFrom, uTo, position.y * 0.5 + 0.5) / ${(MAP_SIZE / 2).toFixed(1)}, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform float uKeep;
        void main() { gl_FragColor = vec4(uKeep); }`,
      blending: CustomBlending,
      blendSrc: ZeroFactor,
      blendDst: SrcColorFactor,
      side: DoubleSide,
      depthTest: false,
      depthWrite: false,
    });

    this.quad = new Mesh(new PlaneGeometry(2, 2), this.stamp);
    this.quad.frustumCulled = false;
    this.scene = new Scene();
    this.scene.add(this.quad);
    this.clear();
  }

  draw(callback) {
    const renderer = this.renderer;
    const previous = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.target);
    callback();
    renderer.setRenderTarget(previous);
    renderer.autoClear = autoClear;
  }

  clear() {
    const color = this.renderer.getClearColor(new Color());
    const alpha = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0x000000, 0);
    this.draw(() => this.renderer.clear());
    this.renderer.setClearColor(color, alpha);
  }

  add(x, z, angle, width, length, strength) {
    this.queue.push({ x, z, angle, width, length, strength });
  }

  update(dt, shoreZ) {
    this.timer += dt;
    const fade = this.timer > 0.25;
    if (!fade && !this.queue.length) return;
    this.draw(() => {
      if (fade) {
        this.timer = 0;
        this.quad.material = this.fade;
        const pass = (from, to, keep) => {
          this.fade.uniforms.uFrom.value = from;
          this.fade.uniforms.uTo.value = to;
          this.fade.uniforms.uKeep.value = keep;
          this.renderer.render(this.scene, this.camera);
        };
        pass(-MAP_SIZE / 2, MAP_SIZE / 2, 0.985);
        if (shoreZ > -MAP_SIZE / 2) pass(-MAP_SIZE / 2, shoreZ, 0.55);
      }
      this.quad.material = this.stamp;
      for (const s of this.queue) {
        const u = this.stamp.uniforms;
        u.uAt.value.set(s.x, s.z);
        u.uSize.value.set(s.width, s.length);
        u.uAngle.value = s.angle;
        u.uStrength.value = s.strength;
        this.renderer.render(this.scene, this.camera);
      }
      this.queue.length = 0;
    });
  }
}

/* ------------------------------------------------------------------ stones, shells, kelp */

/** Average the normals of vertices that share a position. */
function smoothNormals(geometry) {
  geometry.computeVertexNormals();
  const { position, normal } = geometry.attributes;
  const sums = new Map();
  const keys = [];
  for (let i = 0; i < position.count; i++) {
    const key = `${position.getX(i).toFixed(4)},${position.getY(i).toFixed(4)},${position.getZ(i).toFixed(4)}`;
    keys.push(key);
    if (!sums.has(key)) sums.set(key, new Vector3());
    sums.get(key).add(new Vector3(normal.getX(i), normal.getY(i), normal.getZ(i)));
  }
  keys.forEach((key, i) => {
    const n = sums.get(key).clone().normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  });
  return geometry;
}

function stoneGeometry(seed, detail, roughness, craggy = 0) {
  const geometry = new IcosahedronGeometry(1, detail);
  const position = geometry.attributes.position;
  const v = new Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    let radius = 1 + fbm3(v.x * 1.4 + seed, v.y * 1.4, v.z * 1.4, 4) * roughness;
    if (craggy) { // sharp creases and ledges for the big rocks
      radius -= (1 - Math.abs(noise3(v.x * 2.6 + seed, v.y * 4.2, v.z * 2.6))) ** 4 * craggy;
      radius += fbm3(v.x * 8, v.y * 8 + seed, v.z * 8, 2) * craggy * 0.35;
    }
    v.multiplyScalar(radius);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  return smoothNormals(geometry);
}

function scatterPebbles(scene) {
  const random = rng(77);
  const palette = [0x8a8178, 0x5d5650, 0xb5a794, 0x6f5440, 0xd8ccb8, 0x45464a, 0x9a6b4c];
  const material = new MeshStandardMaterial({ roughness: 0.62, metalness: 0 });
  const dummy = new Object3D();
  const color = new Color();
  for (let variant = 0; variant < 3; variant++) {
    const count = 150;
    const mesh = new InstancedMesh(stoneGeometry(variant * 9 + 1, 1, 0.55), material, count);
    for (let i = 0; i < count; i++) {
      let x, z;
      if (i < count * 0.4) { // the strand line, where the waves leave things
        x = (random() - 0.5) * 20;
        z = -2.6 - random() * 2.6;
      } else {
        x = (random() - 0.5) * 20;
        z = -3 + random() * 12;
      }
      let size = 0.012 + random() ** 3 * 0.085;
      if (Math.hypot(x, z) < 3) size = Math.min(size, 0.034);
      dummy.position.set(x, groundHeight(x, z) + size * 0.12, z);
      dummy.rotation.set(random() * 0.5, random() * Math.PI * 2, random() * 0.5);
      dummy.scale.set(size * (0.8 + random() * 0.6), size * (0.35 + random() * 0.35), size * (0.8 + random() * 0.6));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.set(palette[Math.floor(random() * palette.length)]));
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

function addRocks(scene) {
  const random = rng(5);
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.74 });
  const barnacle = new CylinderGeometry(0.022, 0.05, 0.045, 7);
  const barnacles = new InstancedMesh(barnacle, new MeshStandardMaterial({ color: 0xcfc6b4, roughness: 0.85 }), 260);
  const dummy = new Object3D();
  const dark = new Color(0x2c2620);
  const stone = new Color(0x6b6158);
  const weed = new Color(0x4b4a22);
  let used = 0;
  const spots = [[-7.4, -3.5, 1.15, 0.75], [-8.2, -2.3, 0.55, 0.4], [5.7, -0.9, 0.9, 0.62], [5.2, -5.6, 1.3, 0.8], [-4.2, -7.5, 1.6, 0.9], [7.6, 3.4, 1.0, 0.6], [-7.4, 3.0, 1.3, 0.8]];
  spots.forEach(([x, z, width, height], k) => {
    const geometry = stoneGeometry(k * 13 + 3, 18, 0.7, 0.2);
    const { position, normal } = geometry.attributes;
    const colors = [];
    const c = new Color();
    for (let i = 0; i < position.count; i++) {
      const px = position.getX(i), py = position.getY(i), pz = position.getZ(i);
      c.copy(dark).lerp(stone, smooth(-0.4, 0.5, py + fbm3(px * 4, py * 4, pz * 4, 3)));
      const n = fbm3(px * 3 + 9, py * 3, pz * 3, 3);
      if (n > 0.08 && py > -0.1) c.lerp(weed, clamp((n - 0.08) * 3, 0, 0.8));
      c.multiplyScalar(1 + fbm3(px * 14, py * 14, pz * 14, 2) * 0.9);
      colors.push(c.r, c.g, c.b);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const rock = new Mesh(geometry, material);
    rock.scale.set(width, height, width * (0.75 + random() * 0.4));
    rock.position.set(x, groundHeight(x, z) + height * 0.22, z);
    rock.rotation.y = random() * Math.PI * 2;
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
    rock.updateMatrixWorld();

    // Barnacle clusters on the upward faces.
    const at = new Vector3();
    const up = new Vector3();
    for (let cluster = 0; cluster < 5 && used < barnacles.count; cluster++) {
      let seed = -1;
      for (let attempt = 0; attempt < 40 && seed < 0; attempt++) {
        const i = Math.floor(random() * position.count);
        if (normal.getY(i) > 0.45) seed = i;
      }
      if (seed < 0) continue;
      let placed = 0;
      for (let i = 0; i < position.count && placed < 8 && used < barnacles.count; i++) {
        const dist = Math.hypot(position.getX(i) - position.getX(seed), position.getY(i) - position.getY(seed), position.getZ(i) - position.getZ(seed));
        if (dist > 0.17 || random() > 0.4) continue;
        at.fromBufferAttribute(position, i).applyMatrix4(rock.matrixWorld);
        up.fromBufferAttribute(normal, i).transformDirection(rock.matrixWorld);
        dummy.position.copy(at);
        dummy.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), up);
        dummy.scale.setScalar(0.5 + random() * 0.8);
        dummy.updateMatrix();
        barnacles.setMatrixAt(used++, dummy.matrix);
        placed++;
      }
    }
  });
  barnacles.count = used;
  barnacles.castShadow = true;
  scene.add(barnacles);
}

function addShells(scene) {
  const random = rng(19);
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: DoubleSide });
  const rows = 12, columns = 60;
  const positions = [], colors = [], index = [];
  const pale = new Color(0xe9dcc4), pink = new Color(0xc08a6c), c = new Color();
  for (let i = 0; i <= rows; i++) {
    const r = i / rows;
    for (let j = 0; j <= columns; j++) {
      const a = (j / columns - 0.5) * 2.1;
      const rib = Math.cos(a * 24);
      const reach = r * (1 + rib * 0.035 * r) * (1 - 0.12 * a * a);
      positions.push(Math.sin(a) * reach, Math.sin(r * Math.PI * 0.62) * 0.27 * (1 - a * a * 0.5) + rib * 0.028 * r, Math.cos(a) * reach);
      c.copy(pale).lerp(pink, smooth(0.2, 0.8, Math.sin(r * 17) * 0.5 + 0.5) * 0.7 + (rib < 0 ? 0.2 : 0));
      colors.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < columns; j++) {
      const a = i * (columns + 1) + j;
      const b = a + columns + 1;
      index.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  for (const [x, z, size] of [[2.9, 1.8, 0.24], [-3.3, -1.6, 0.3], [-2.4, 2.9, 0.17], [4.1, -2.9, 0.2], [0.9, -3.9, 0.22]]) {
    const shell = new Mesh(geometry, material);
    shell.position.set(x, groundHeight(x, z) + 0.008, z);
    shell.scale.setScalar(size);
    shell.rotation.set((random() - 0.5) * 0.25, random() * Math.PI * 2, (random() - 0.5) * 0.25);
    shell.castShadow = true;
    shell.receiveShadow = true;
    scene.add(shell);
  }
}

/** Stranded kelp: a few ruffled blades fanning out from each clump, lying on the sand. */
function addKelp(scene) {
  const random = rng(31);
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.3, side: DoubleSide });
  const midrib = new Color(0x1f1805), olive = new Color(0x4d3f10), gold = new Color(0x7c5a18), c = new Color();
  const across = [-1, -0.6, -0.15, 0, 0.15, 0.6, 1];
  const segments = 80;

  for (const [sx, sz, heading] of [[-4.0, -2.7, 0.3], [3.0, -3.6, 2.6], [1.6, -4.4, 0.9], [-1.9, -4.6, -2.2]]) {
    for (let blade = 0; blade < 3; blade++) {
      const positions = [], colors = [], index = [];
      const step = (0.8 + random() * 0.9) / segments;
      const curl = (random() - 0.5) * 2.4;
      const phase = random() * 6.3;
      const half = 0.04 + random() * 0.04;
      let x = sx, z = sz;
      let a = heading + (blade - 1) * 0.75 + (random() - 0.5) * 0.4;
      for (let i = 0; i <= segments; i++) {
        const u = i / segments;
        // Narrow at the stalk, broad in the middle, rounded at the end.
        const width = 0.007 + half * Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.02)) ** 0.8 * smooth(0.04, 0.3, u);
        const nx = -Math.sin(a), nz = Math.cos(a);
        for (const side of across) {
          const edge = Math.abs(side);
          const px = x + nx * side * width, pz = z + nz * side * width;
          const ruffle = Math.sin(u * 46 + phase + (side > 0 ? 2.1 : 0)) * 0.011 * edge ** 2 * smooth(0.1, 0.35, u);
          const ridge = edge < 0.1 ? 0.006 : 0;
          positions.push(px, groundHeight(px, pz) + 0.016 + ruffle + ridge + blade * 0.004, pz);
          c.copy(olive).lerp(gold, clamp(edge * 0.7 + fbm3(px * 9, pz * 9, 2.5, 3), 0, 1));
          if (edge < 0.1) c.lerp(midrib, 0.75);
          colors.push(c.r, c.g, c.b);
        }
        a += curl / segments + Math.sin(u * 8 + phase) * 0.028;
        x += Math.cos(a) * step;
        z += Math.sin(a) * step;
      }
      const stride = across.length;
      for (let i = 0; i < segments; i++) {
        for (let k = 0; k < stride - 1; k++) {
          const q = i * stride + k;
          index.push(q, q + 1, q + stride, q + 1, q + stride + 1, q + stride);
        }
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      const mesh = new Mesh(geometry, material);
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
}

/* ------------------------------------------------------------------ assembly */

export function createWorld(renderer, scene) {
  const envScene = new Scene();
  envScene.add(makeSky(true));
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.015, 0.1, 100).texture;
  scene.environmentIntensity = 0.85;
  pmrem.dispose();
  scene.add(makeSky(false));

  const sun = new DirectionalLight(0xffdfb4, 3.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 1, far: 18 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.018;
  sun.shadow.radius = 3.2;
  scene.add(sun, sun.target);

  const imprints = new Imprints(renderer);
  const uniforms = {
    uImprint: { value: imprints.target.texture },
    uWet: { value: -0.1 },
    uCrab: { value: new Vector4(0, 0, 1, 0) },
    uHaze: { value: new Color().setRGB(...HORIZON) },
  };
  const ground = new Mesh(warpedGrid(260, 260, spread(48, 0.17), spread(48, 0.17), groundHeight), makeGroundMaterial(uniforms));
  ground.receiveShadow = true;
  scene.add(ground);

  const water = makeWater();
  scene.add(water);
  scatterPebbles(scene);
  addRocks(scene);
  addShells(scene);
  addKelp(scene);

  let time = 0;
  let wet = -0.1;
  const march = new Vector3();

  return {
    height: groundHeight,

    /** Where a ray meets the sand, or null. */
    intersect(ray, target) {
      let previous = 0;
      for (let t = 0.05; t < 60; previous = t, t += 0.04 + t * 0.012) {
        ray.at(t, march);
        if (march.y > groundHeight(march.x, march.z)) continue;
        let low = previous, high = t;
        for (let i = 0; i < 14; i++) {
          const mid = (low + high) / 2;
          ray.at(mid, march);
          if (march.y > groundHeight(march.x, march.z)) low = mid;
          else high = mid;
        }
        return ray.at(high, target);
      }
      return null;
    },

    footprint(x, z, angle) {
      imprints.add(x, z, angle, 0.036, 0.085, 0.95);
    },

    scuff(x, z, angle, width, length, strength) {
      imprints.add(x, z, angle, width, length, strength);
    },

    update(dt, crab) {
      time += dt;
      const level = waterLevel(time);
      water.material.uniforms.uTime.value = time;
      water.material.uniforms.uLevel.value = level;
      wet = Math.max(level + 0.012, wet - dt * 0.011);
      uniforms.uWet.value = wet;
      uniforms.uCrab.value.set(crab.pos.x, crab.pos.y, Math.cos(crab.heading), Math.sin(crab.heading));
      // The beach slopes evenly, so the waterline is close to a line of constant z.
      imprints.update(dt, (level + ORIGIN) / 0.045);

      sun.target.position.set(crab.pos.x, groundHeight(crab.pos.x, crab.pos.y), crab.pos.y);
      sun.position.copy(sun.target.position).addScaledVector(SUN, 9);
    },
  };
}
