import * as THREE from 'three';
import { fbm, lerp, noise, seeded, smoothstep } from './math.js';
import { addGrain } from './materials.js';
import { groundHeight, WATER_LEVEL } from './terrain.js';

const SUN = new THREE.Vector3(-0.42, 0.74, 0.52).normalize();
const FOG = '#e4d3bd';

function makeSky() {
  return new THREE.Mesh(
    new THREE.SphereGeometry(140, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        sun: { value: SUN },
        horizon: { value: new THREE.Color(FOG) },
        zenith: { value: new THREE.Color('#4f8fc9') },
        ground: { value: new THREE.Color('#8d7152') },
      },
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 sun, horizon, zenith, ground;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 color = mix(horizon, zenith, pow(clamp(d.y, 0.0, 1.0), 0.55));
          color = mix(color, ground, smoothstep(0.0, 0.18, -d.y));
          float s = max(dot(d, sun), 0.0);
          color += vec3(1.0, 0.86, 0.62) * (pow(s, 900.0) * 9.0 + pow(s, 12.0) * 0.22);
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
}

/** Value noise that wraps every `period` cells, for seamless tiles. */
function tileNoise(x, y, period, salt) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const at = (i, j) => noise(((i % period) + period) % period + salt, ((j % period) + period) % period, salt * 3);
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(at(ix, iy), at(ix + 1, iy), u), lerp(at(ix, iy + 1), at(ix + 1, iy + 1), u), v);
}

function sandTextures(anisotropy) {
  const size = 512;
  const random = seeded(11);
  const height = new Float32Array(size * size);
  const color = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, i = y * size + x;
      const broad = tileNoise(u * 5, v * 5, 5, 1);
      const mid = tileNoise(u * 23, v * 23, 23, 2);
      const fine = tileNoise(u * 96, v * 96, 96, 3);
      const grain = random();
      const ripple = Math.sin(Math.PI * 2 * (v * 7 + u * 2 + 1.3 * tileNoise(u * 4, v * 4, 4, 4)));
      height[i] = ripple * 0.55 + mid * 1.1 + fine * 1.0 + grain * 0.55;
      let shade = 0.86 + broad * 0.12 + mid * 0.09 + fine * 0.08 + (grain - 0.5) * 0.2;
      const fleck = random();
      if (fleck < 0.012) shade *= 0.58;
      else if (fleck > 0.991) shade *= 1.24;
      color.set([214 * shade, 185 * shade, 139 * shade, 255], i * 4);
    }
  }
  const normals = new Uint8ClampedArray(size * size * 4);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  const n = new THREE.Vector3();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      n.set((at(x - 1, y) - at(x + 1, y)) * 0.85, (at(x, y + 1) - at(x, y - 1)) * 0.85, 1.6).normalize();
      normals.set([(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255, (n.z * 0.5 + 0.5) * 255, 255], (y * size + x) * 4);
    }
  }
  const texture = (data, srgb) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    canvas.getContext('2d').putImageData(new ImageData(data, size, size), 0, 0);
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(20, 20);
    t.anisotropy = anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: texture(color, true), normalMap: texture(normals, false) };
}

/** Colour multiplier for the sand at (x, z): damp near the tide line, patchy elsewhere. */
export function sandTint(x, z) {
  const wet = smoothstep(-3.7, -4.9, z + (noise(x * 0.9, 0, 2) - 0.5) * 0.9);
  const patch = 0.9 + 0.22 * fbm(x * 0.35, 7, z * 0.35, 3);
  return [patch * lerp(1, 0.45, wet), patch * lerp(1, 0.44, wet), patch * lerp(1, 0.43, wet)];
}

function makeSand(anisotropy) {
  const geometry = new THREE.PlaneGeometry(80, 80, 240, 240);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    position.setY(i, groundHeight(x, z));
    colors.set(sandTint(x, z), i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    ...sandTextures(anisotropy), vertexColors: true, roughness: 0.93, normalScale: new THREE.Vector2(0.8, 0.8),
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

function makeWater() {
  const geometry = new THREE.PlaneGeometry(160, 70, 220, 130);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -39.6);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      time: { value: 0 },
      level: { value: WATER_LEVEL },
      sun: { value: SUN },
      shallow: { value: new THREE.Color('#4fa79a') },
      deep: { value: new THREE.Color('#0f4a66') },
      sky: { value: new THREE.Color('#b9d3e6') },
      haze: { value: new THREE.Color(FOG) },
    },
    vertexShader: /* glsl */`
      uniform float time, level;
      varying vec3 vWorld;
      void main() {
        vec3 p = position;
        p.y = level + 0.018 * sin(p.x * 1.1 + time * 1.3) + 0.016 * sin(p.z * 1.9 + time * 1.7 + p.x * 0.4);
        vWorld = p;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float time;
      uniform vec3 sun, shallow, deep, sky, haze;
      varying vec3 vWorld;
      void main() {
        vec2 p = vWorld.xz;
        float wade = -4.5 - p.y;
        float bed = -0.16 * max(wade, 0.0) * smoothstep(0.0, 1.0, wade);
        float depth = vWorld.y - bed + 0.02 * sin(p.x * 2.3 + time) + 0.012 * sin(p.x * 5.1 - time * 1.7);
        if (depth < 0.0) discard;
        float dx = 0.05 * cos(p.x * 1.1 + time * 1.3) + 0.04 * cos(p.x * 3.7 + p.y * 1.9 + time * 2.1)
                 + 0.025 * cos(p.x * 8.0 - p.y * 5.0 + time * 3.0);
        float dz = 0.05 * cos(p.y * 1.9 + time * 1.7) + 0.035 * cos(p.y * 4.3 - p.x * 2.2 + time * 2.4)
                 + 0.025 * cos(p.y * 9.0 + p.x * 4.0 - time * 2.6);
        float dist = distance(cameraPosition, vWorld);
        float calm = 1.0 / (1.0 + dist * 0.06);
        vec3 n = normalize(vec3(-dx * calm, 1.0, -dz * calm));
        vec3 view = normalize(cameraPosition - vWorld);
        float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, view), 0.0), 5.0);
        vec3 color = mix(shallow, deep, smoothstep(0.02, 1.3, depth));
        color = mix(color, sky, fresnel);
        color += vec3(1.0, 0.9, 0.7) * pow(max(dot(reflect(-sun, n), view), 0.0), 220.0) * 2.5;
        float lace = 0.5 + 0.5 * sin(p.x * 9.0 + sin(p.y * 7.0 + time) * 2.0) * sin(p.x * 4.3 - time * 0.8);
        float foam = (1.0 - smoothstep(0.008, 0.055, depth)) * (0.55 + 0.45 * lace);
        foam += (1.0 - smoothstep(0.0, 0.016, abs(depth - 0.13 - 0.03 * sin(time * 0.9)))) * lace * 0.45;
        color = mix(color, vec3(0.93, 0.95, 0.92), clamp(foam, 0.0, 1.0));
        float alpha = clamp(smoothstep(0.0, 0.55, depth) * 0.82 + fresnel + foam, 0.0, 1.0);
        float fog = 1.0 - exp(-pow(dist * 0.016, 2.0));
        gl_FragColor = vec4(mix(color, haze, fog), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

/** Sphere pushed about by noise, coloured with mineral speckle and lichen. */
function rockGeometry(salt) {
  const geometry = new THREE.SphereGeometry(1, 72, 52);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const p = new THREE.Vector3();
  const stone = new THREE.Color('#5d564d'), pale = new THREE.Color('#948a7b'), lichen = new THREE.Color('#8b8a45');
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).normalize();
    const big = fbm(p.x * 1.4 + salt, p.y * 1.4, p.z * 1.4, 4);
    const crag = 1 - Math.abs(noise(p.x * 3.1, p.y * 3.1 + salt, p.z * 3.1) * 2 - 1);
    const fine = fbm(p.x * 9, p.y * 9, p.z * 9 + salt, 3);
    p.multiplyScalar(1 + (big - 0.5) * 0.75 - crag * 0.09 + (fine - 0.5) * 0.09);
    position.setXYZ(i, p.x, p.y, p.z);
    color.copy(stone).lerp(pale, smoothstep(0.42, 0.66, fbm(p.x * 4, p.y * 4 + salt, p.z * 4, 4)));
    color.lerp(lichen, smoothstep(0.55, 0.68, fbm(p.x * 3 + 9, p.y * 3, p.z * 3, 4)) * smoothstep(0.1, 0.6, p.y));
    color.multiplyScalar((0.72 + 0.56 * noise(p.x * 22, p.y * 22, p.z * 22)) * lerp(0.55, 1, smoothstep(-0.1, 0.45, p.y)));
    colors.set([color.r, color.g, color.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const normal = geometry.attributes.normal;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let row = 0; row <= 52; row++) {
    const first = row * 73, last = first + 72;
    a.fromBufferAttribute(normal, first).add(b.fromBufferAttribute(normal, last)).normalize();
    normal.setXYZ(first, a.x, a.y, a.z);
    normal.setXYZ(last, a.x, a.y, a.z);
  }
  return geometry;
}

const ROCKS = [
  // x, z, scale x, y, z
  [-3.9, -2.4, 1.05, 0.78, 0.9], [-4.7, -1.1, 0.48, 0.34, 0.54], [4.4, -3.1, 1.25, 0.95, 1.05],
  [3.3, -4.3, 0.55, 0.36, 0.48], [-2.1, -5.6, 0.9, 0.55, 0.8], [4.4, 2.3, 0.55, 0.4, 0.6],
  [-4.4, 3.1, 0.8, 0.46, 0.7], [7.6, -0.8, 1.5, 1.05, 1.4], [-8.2, -4.4, 1.9, 1.25, 1.5],
  [1.4, -7.4, 1.0, 0.85, 0.9], [9.5, -9, 2.4, 1.7, 2.0], [-7, 5.5, 1.1, 0.7, 1.2],
];

function addRocks(scene, random) {
  const material = addGrain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }),
    { key: 'rock', frequency: 10, bump: 0.018, contrast: 0.5 });
  const geometries = [rockGeometry(1.7), rockGeometry(5.2), rockGeometry(9.4)];
  const barnacle = new THREE.CylinderGeometry(0.45, 1, 0.8, 7, 1, true);
  const barnacles = new THREE.InstancedMesh(
    barnacle, new THREE.MeshStandardMaterial({ color: '#cfc6b3', roughness: 0.9, side: THREE.DoubleSide }), 420);
  const dummy = new THREE.Object3D();
  const point = new THREE.Vector3(), normal = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let count = 0;
  const obstacles = ROCKS.map(([x, z, sx, sy, sz], i) => {
    const rock = new THREE.Mesh(geometries[i % 3], material);
    rock.position.set(x, groundHeight(x, z) + sy * 0.28, z);
    rock.scale.set(sx, sy, sz);
    rock.rotation.y = random() * Math.PI * 2;
    rock.castShadow = rock.receiveShadow = true;
    scene.add(rock);
    rock.updateMatrixWorld();
    // Barnacles gather in clumps on the rock faces.
    const { position, normal: normals } = rock.geometry.attributes;
    for (let clump = 0; clump < 4; clump++) {
      let index = 0;
      for (let tries = 0; tries < 40; tries++) {
        index = Math.floor(random() * position.count);
        const ny = normals.getY(index);
        if (ny > 0.1 && ny < 0.75) break;
      }
      for (let k = 0; k < 9 && count < 420; k++) {
        const near = Math.min(position.count - 1, Math.max(0, index + Math.floor(random() * 5) - 2 + (Math.floor(random() * 5) - 2) * 73));
        point.fromBufferAttribute(position, near).applyMatrix4(rock.matrixWorld);
        normal.fromBufferAttribute(normals, near).divide(rock.scale).applyQuaternion(rock.quaternion).normalize();
        dummy.position.copy(point).addScaledVector(normal, 0.01);
        dummy.quaternion.setFromUnitVectors(up, normal);
        const size = 0.018 + random() * 0.026;
        dummy.scale.set(size, size, size);
        dummy.updateMatrix();
        barnacles.setMatrixAt(count++, dummy.matrix);
      }
    }
    return { x, z, radius: Math.max(sx, sz) };
  });
  barnacles.count = count;
  barnacles.receiveShadow = true;
  scene.add(barnacles);
  return obstacles;
}

function scatter(scene, geometry, material, count, random, { size, flat, tints, spread = 9, lift = 0.35 }) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt(random()) * spread, a = random() * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const s = size[0] + random() ** 3 * (size[1] - size[0]);
    dummy.position.set(x, groundHeight(x, z) + s * flat * lift, z);
    dummy.rotation.set((random() - 0.5) * 0.3, random() * 6.3, (random() - 0.5) * 0.3);
    dummy.scale.set(s, s * flat, s * (0.65 + random() * 0.6));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color.set(tints[Math.floor(random() * tints.length)]));
  }
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

function grid(columns, rows, point) {
  const positions = [], colors = [], indices = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const { p, c } = point(i / columns, j / rows);
      positions.push(p[0], p[1], p[2]);
      colors.push(c.r, c.g, c.b);
    }
  }
  const row = columns + 1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = j * row + i, b = a + row;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addShells(scene) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
  const cream = new THREE.Color('#e8d5bb'), rose = new THREE.Color('#b9705c'), brown = new THREE.Color('#7d5138');

  const scallop = grid(88, 14, (u, v) => {
    const a = (u - 0.5) * 2.5;
    const ribs = Math.cos(a * 25);
    const r = v * (1 + 0.04 * ribs);
    const c = cream.clone().lerp(rose, smoothstep(-0.2, 0.9, Math.sin(v * 17 + noise(a * 3) * 3)) * 0.75);
    c.multiplyScalar(0.9 + 0.1 * ribs);
    return { p: [r * Math.sin(a), 0.24 * Math.sin(v * 2.6) * Math.cos(a * 0.9) + 0.035 * v * ribs, r * Math.cos(a) - 0.5], c };
  });

  const whelk = grid(150, 16, (u, v) => {
    const turn = u * Math.PI * 8;
    const growth = Math.exp((u - 1) * 2.7);
    const around = v * Math.PI * 2;
    const tube = 0.42 * growth * (1 + 0.07 * Math.sin(around * 9));
    const radius = 0.55 * growth + Math.cos(around) * tube;
    const c = cream.clone().lerp(brown, smoothstep(0.1, 0.8, Math.sin(around * 5 + turn * 0.3)) * 0.8);
    return { p: [radius * Math.cos(turn), Math.sin(around) * tube + (1 - growth) * 1.15, radius * Math.sin(turn)], c };
  });

  const place = (geometry, x, z, size, ry, rx = 0, lift = 0.04) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, groundHeight(x, z) + size * lift, z);
    mesh.scale.setScalar(size);
    mesh.rotation.set(rx, ry, 0, 'YXZ');
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };
  place(scallop, -2.6, 1.7, 0.34, 0.6);
  place(scallop, 3.1, 0.4, 0.22, 2.4, 0.1);
  place(scallop, 0.8, -3.6, 0.27, 4.1);
  place(scallop, -3.3, -0.2, 0.18, 1.3, -0.12);
  place(whelk, 2.4, -2.6, 0.3, 0.9, 1.35, 0.3);
  place(whelk, -1.6, 3.3, 0.22, 3.7, 1.45, 0.3);
}

function addStarfish(scene) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  const body = new THREE.Color('#c2501f'), knob = new THREE.Color('#f0b06a'), dark = new THREE.Color('#7e2a14');
  const star = grid(160, 16, (u, v) => {
    const a = u * Math.PI * 2;
    const reach = 0.15 + 0.85 * Math.abs(Math.cos(a * 2.5)) ** 7;
    const r = v * reach;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const bumps = Math.max(0, noise(x * 24, 0, z * 24) - 0.55);
    const y = 0.17 * (1 - v ** 2) * (1 - 0.55 * r) + bumps * 0.09 * (1 - v ** 6);
    const c = body.clone().lerp(dark, fbm(x * 5, 0, z * 5)).lerp(knob, smoothstep(0.02, 0.2, bumps));
    return { p: [x, y, z], c };
  });
  for (const [x, z, size, turn] of [[2.9, 1.7, 0.5, 0.4], [-1.4, -4.1, 0.38, 2.1]]) {
    const mesh = new THREE.Mesh(star, material);
    mesh.position.set(x, groundHeight(x, z) + 0.006, z);
    mesh.scale.setScalar(size);
    mesh.rotation.y = turn;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

function addSeaweed(scene, random) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });
  const olive = new THREE.Color('#3f4a16'), amber = new THREE.Color('#7a6420');
  for (const [cx, cz] of [[-3.1, -3.9], [2.0, -4.6], [5.0, 0.6]]) {
    for (let strand = 0; strand < 6; strand++) {
      const heading = random() * 6.3, length = 0.7 + random() * 0.9, phase = random() * 6;
      const geometry = grid(4, 36, (u, v) => {
        const along = v * length;
        const bend = Math.sin(v * 5 + phase) * 0.14;
        const width = 0.075 * Math.sin(Math.PI * Math.min(0.97, v * 0.9 + 0.05)) * (1 + 0.3 * Math.sin(v * 30 + u * 3));
        const x = cx + Math.cos(heading) * along - Math.sin(heading) * (bend + (u - 0.5) * 2 * width);
        const z = cz + Math.sin(heading) * along + Math.cos(heading) * (bend + (u - 0.5) * 2 * width);
        const ruffle = Math.sin(v * 40 + u * 6) * 0.012 * Math.abs(u - 0.5) * 2;
        return { p: [x, groundHeight(x, z) + 0.014 + ruffle + strand * 0.002, z], c: olive.clone().lerp(amber, noise(v * 7, strand, u * 2)) };
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
}

export function createBeach(scene, renderer) {
  const random = seeded(23);
  const sky = makeSky();
  scene.add(sky);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(sky.clone());
  scene.environment = pmrem.fromScene(envScene, 0.02, 0.1, 200).texture;
  scene.environmentIntensity = 0.75;
  pmrem.dispose();
  scene.fog = new THREE.FogExp2(FOG, 0.016);

  const sun = new THREE.DirectionalLight('#ffefd6', 2.9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  // Wide enough for the whole walking area, so shadows never pop as the crab roams.
  Object.assign(sun.shadow.camera, { left: -7.5, right: 7.5, top: 7.5, bottom: -7.5, near: 1, far: 26 });
  sun.position.copy(SUN).multiplyScalar(12);
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.012;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight('#bfd9f2', '#a9824f', 0.55));

  const sand = makeSand(renderer.capabilities.getMaxAnisotropy());
  scene.add(sand);
  const water = makeWater();
  scene.add(water);

  const obstacles = addRocks(scene, random);
  const pebble = new THREE.SphereGeometry(1, 10, 7);
  scatter(scene, pebble, addGrain(new THREE.MeshStandardMaterial({ roughness: 0.72 }), { key: 'pebble', frequency: 5, contrast: 0.45 }), 650, random, {
    size: [0.014, 0.12], flat: 0.55, tints: ['#8b8275', '#6f675d', '#b5a48a', '#4f4a44', '#c9b697', '#9a7b62'],
  });
  const chip = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 1.5, 0, Math.PI * 0.32);
  chip.translate(0, -0.55, 0);
  scatter(scene, chip, new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide }), 140, random, {
    size: [0.03, 0.1], flat: 0.8, lift: 0.1, tints: ['#efe3cc', '#d9a894', '#c4b6a2', '#a9879a', '#e8d2a8'],
  });
  addShells(scene);
  addStarfish(scene);
  addSeaweed(scene, random);

  return {
    obstacles,
    sandMaterial: sand.material,
    update(time) {
      water.material.uniforms.time.value = time;
      water.material.uniforms.level.value = WATER_LEVEL + 0.03 * Math.sin(time * 0.55);
    },
  };
}
