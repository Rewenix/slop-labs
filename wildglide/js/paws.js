import * as THREE from '../vendor/three.module.min.js';

const { sin, cos, PI, max, min, abs } = Math;
const {
  Vector3,
  Matrix4,
  Color,
  MathUtils: { lerp, clamp, smoothstep },
} = THREE;
const tau = PI * 2;
const rad = PI / 180;
const approach = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));

function randomSource(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

// A tile of fine, combed underfur. Individual guard hairs break the silhouette.
function undercoat() {
  const size = 256;
  const bytes = new Uint8Array(size * size);
  const random = randomSource(7241);
  const grain = Float32Array.from({ length: 8192 }, () => random() - 0.5);
  // Cache a row in each octave so the 2-D noise is cheap on phones.
  const scales = [
    [8, 32],
    [32, 16],
    [256, 8],
    [128, 32],
    [32, 64],
  ];
  const rows = scales.map(([width]) => new Float32Array(width + 1));
  function sample(row, x) {
    const ix = Math.floor(x),
      j = ix & (row.length - 2);
    return row[j] + (row[j + 1] - row[j]) * (x - ix);
  }
  for (let y = 0; y < size; y++) {
    for (let layer = 0; layer < rows.length; layer++) {
      const row = rows[layer];
      const width = scales[layer][0],
        spacing = scales[layer][1];
      const start = Math.floor(y / spacing) * width;
      const end = (start + width) % ((size / spacing) * width);
      const t = (y % spacing) / spacing;
      for (let i = 0; i < width; i++) row[i] = grain[start + i] * (1 - t) + grain[end + i] * t;
      row[width] = row[0];
    }
    for (let x = 0; x < size; x++) {
      const flow = sample(rows[0], x / 32) * 5 + sample(rows[1], x / 8);
      const u = x + flow;
      const fleck =
        0.8 * sample(rows[2], u) +
        0.48 * sample(rows[3], u / 2) +
        0.23 * sample(rows[4], u / 8) +
        0.16 * (random() - 0.5);
      bytes[y * size + x] = clamp(127 + 250 * fleck, 0, 255);
    }
  }
  const map = new THREE.DataTexture(bytes, size, size, THREE.RedFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// One right forelimb, mirrored at render time. Wrist is the origin. Local +Y
// runs along the metacarpals, +Z is the back of the hand. Squirrels have four
// long functional fingers and a reduced thumb.
const fingers = [
  { x: -0.76, y: 1.01, z: -0.17, length: 1.24, width: 0.94, fan: 16, curl: 1.13 },
  { x: -0.27, y: 1.14, z: -0.1, length: 1.57, width: 1.04, fan: 5, curl: 0.94 },
  { x: 0.26, y: 1.15, z: -0.1, length: 1.65, width: 1.06, fan: -5, curl: 0.86 },
  { x: 0.75, y: 0.97, z: -0.19, length: 1.2, width: 0.95, fan: -19, curl: 1.18 },
];
const boneCount = 2 + fingers.length * 3;

function buffers(capacity, triangles) {
  const pos = new Float32Array(capacity * 3);
  const norm = new Float32Array(capacity * 3);
  const uv = new Float32Array(capacity * 2);
  const rgb = new Float32Array(capacity * 3);
  const joints = new Float32Array(capacity * 4);
  const strand = new Float32Array(capacity * 4);
  const index = new Uint16Array(triangles * 3);
  let count = 0,
    indices = 0;
  function vertex(point, normal, u, v, color, skin, type, tangent, width = 0) {
    const n = count++;
    point.toArray(pos, n * 3);
    normal.toArray(norm, n * 3);
    color.toArray(rgb, n * 3);
    uv[n * 2] = u;
    uv[n * 2 + 1] = v;
    joints[n * 4] = skin[0];
    joints[n * 4 + 1] = skin[1];
    joints[n * 4 + 2] = skin[2];
    joints[n * 4 + 3] = type;
    tangent.toArray(strand, n * 4);
    strand[n * 4 + 3] = width;
    return n;
  }
  function triangle(a, b, c) {
    index[indices++] = a;
    index[indices++] = b;
    index[indices++] = c;
  }
  function finish() {
    if (count > capacity || indices > index.length) throw new RangeError('Paw mesh exceeds capacity');
    const geom = new THREE.BufferGeometry();
    function attribute(name, array, size) {
      geom.setAttribute(name, new THREE.BufferAttribute(array.subarray(0, count * size), size));
    }
    attribute('position', pos, 3);
    attribute('normal', norm, 3);
    attribute('uv', uv, 2);
    attribute('color', rgb, 3);
    attribute('joints', joints, 4);
    attribute('strand', strand, 4);
    geom.setIndex(new THREE.BufferAttribute(index.subarray(0, indices), 1));
    return geom;
  }
  return { vertex, triangle, finish, indexCount: () => indices };
}

function forelimb(compact) {
  const mesh = compact ? buffers(26500, 12000) : buffers(56000, 22000);
  const lengths = Array.from({ length: 15 }, () => []);
  const random = randomSource(81319);
  const cream = new Color(0xffedcc);
  const cheek = new Color(0xc19872);
  const v = new Vector3(),
    cross = new Vector3(),
    dir = new Vector3();
  const point = new Vector3(),
    normal = new Vector3(),
    blend = new Vector3();
  const tint = new Color();

  // Sweep elliptical sections, calculating normals along the true taper.
  // Sections are [length, radii X/Z, center Z, guard hair length, tint, skin].
  function sweep(rows, count, skin, density, repeat, finger, claw) {
    const rings = [];
    const uOffset = random(),
      vOffset = random();
    for (let i = 0; i < rows.length; i++) {
      const [y, rx, rz, z, fur, hex, type = 0] = rows[i];
      const prev = rows[max(i - 1, 0)],
        next = rows[min(i + 1, rows.length - 1)];
      const bend = claw ? Math.atan2(next[3] - prev[3], next[0] - prev[0]) : 0;
      const center = new Vector3(finger?.x || 0, y + (finger?.y || 0), z + (finger?.z || 0));
      const ring = [];
      for (let j = 0; j <= count; j++) {
        const a = (tau * j) / count,
          s = sin(a),
          c = cos(a);
        const p = center.clone();
        p.x += s * rx;
        p.y -= c * rz * sin(bend);
        p.z += c * rz * cos(bend);
        const color = new Color(hex);
        if (!claw) {
          const underside = smoothstep(-c + 0.045 * sin(11 * a + y * 4), -0.21, 0.48);
          const edge = (1 - smoothstep(abs(c), 0.05, 0.82)) * (1 - type);
          color.lerp(cheek, edge * 0.82).lerp(cream, underside * (1 - type) * 0.98);
          if (!finger) {
            const stripe = 1 - smoothstep(abs(c - 0.61 + 0.055 * sin(y * 3 + a)), 0, 0.36);
            color.multiplyScalar(1 - stripe * 0.32 * (1 - smoothstep(y, -1, 1)));
          }
          // Deepen the fur under the knuckles and where fingers meet.
          if (finger) color.multiplyScalar(lerp(0.6, 1, smoothstep(y, 0, 0.65)));
          else color.multiplyScalar(1 - smoothstep(y, 1.32, 1.74) * 0.25);
        } else {
          color.multiplyScalar(lerp(0.5, 1.7, smoothstep(abs(c), 0.5, 0.95)));
        }
        ring.push({ p, color, fur, type, u: (j / count) * repeat + uOffset, v: y * 0.27 + vOffset, y, a });
      }
      rings.push(ring);
    }
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i];
      const next = rings[min(rings.length - 1, i + 1)],
        prev = rings[max(0, i - 1)];
      for (let j = 0; j <= count; j++) {
        const a = ring[j];
        const tangent = new Vector3().subVectors(next[j].p, prev[j].p).normalize();
        const n = new Vector3()
          .subVectors(ring[(j + 1) % count].p, ring[(j + count - 1) % count].p)
          .cross(tangent)
          .normalize();
        if (finger && !claw) {
          // Soften the transition from the metacarpals into the knuckles.
          blend.set(a.p.x * 0.5, 0.42, Math.sign(n.z)).normalize();
          n.lerp(blend, 0.8 * (1 - smoothstep(a.y, 0.12, 0.76))).normalize();
        }
        a.n = n;
        a.index = mesh.vertex(a.p, n, a.u, a.v, a.color, skin(a.y), a.type, tangent);
      }
    }
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < count; j++) {
        const a = rings[i][j],
          b = rings[i][j + 1];
        const d = rings[i + 1][j],
          c = rings[i + 1][j + 1];
        mesh.triangle(a.index, b.index, d.index);
        mesh.triangle(b.index, c.index, d.index);
        if (a.fur + d.fur === 0) continue;
        const area = cross.subVectors(b.p, a.p).cross(v.subVectors(d.p, a.p)).length();
        const focus = 0.29 + 0.71 * smoothstep((a.y + d.y) / 2, -11, -3);
        const strands = Math.floor(
          area * density * focus * (compact ? 0.42 : 1) * (0.07 + 0.93 * clamp(0.4 + 0.9 * a.n.z, 0, 1)) +
            random()
        );
        for (let h = 0; h < strands; h++) {
          const s = random(),
            t = random();
          const hair = lerp(a.fur, d.fur, t);
          if (hair < 0.02) continue;
          point.lerpVectors(a.p, b.p, s).lerp(v.lerpVectors(d.p, c.p, s), t);
          normal
            .lerpVectors(a.n, b.n, s)
            .lerp(v.lerpVectors(d.n, c.n, s), t)
            .normalize();
          dir
            .lerpVectors(d.p, c.p, s)
            .sub(v.lerpVectors(a.p, b.p, s))
            .normalize();
          cross.crossVectors(dir, normal);
          const guard = random() < 0.13;
          const len = hair * (0.55 + random() * 0.65) * (guard ? 1.32 : 1);
          const angle = lerp(a.a, b.a, s);
          const y = lerp(a.y, d.y, t);
          dir
            .addScaledVector(cross, 0.14 * sin(3 * angle + y) + 0.32 * (random() - 0.5))
            .addScaledVector(normal, 0.17 + 0.31 * random())
            .normalize();
          const u = lerp(a.u, b.u, s),
            f = lerp(a.v, d.v, t);
          const width = (0.006 + random() * 0.01) * (finger ? 0.76 : 1) * (compact ? 1.27 : 1);
          point.addScaledVector(normal, -0.007);
          const tone = random();
          // Keep single-pixel hairs close to the undercoat value. Large
          // contrast here shimmers as the viewing angle changes.
          const value = compact
            ? guard
              ? tone > 0.43
                ? 1.24
                : 0.7
              : 0.68 + tone * 0.55
            : guard
              ? tone > 0.43
                ? 1.32
                : 0.55
              : 0.54 + tone * 0.74;
          tint.lerpColors(a.color, d.color, t).multiplyScalar(value);
          if (guard && tone > 0.43) tint.lerp(cream, compact ? 0.05 : 0.085);
          const rootSkin = skin(y);
          const id = mesh.vertex(point, normal, u, f, tint, rootSkin, 0, dir, -width);
          mesh.vertex(point, normal, u, f, tint, rootSkin, 0, dir, width);
          point.addScaledVector(dir, len);
          tint.multiplyScalar(compact ? 1.14 : guard ? 1.27 : 1.19);
          mesh.vertex(point, normal, u, f + len * 0.27, tint, skin(y + len), 0, dir);
          lengths[max(0, Math.ceil(-y))].push(id);
        }
      }
    }
  }
  const wrist = (y) => [0, 1, smoothstep(y, -0.68, 0.64)];
  sweep(
    [
      [-20, 1.57, 1.42, -0.25, 0, 0x684d3e],
      [-13, 1.57, 1.42, -0.25, 0, 0x684d3e],
      [-10, 1.52, 1.37, -0.19, 0.33, 0x785a49],
      [-8, 1.48, 1.32, -0.14, 0.37, 0x785a49],
      [-6, 1.43, 1.24, -0.11, 0.38, 0x765442],
      [-4.6, 1.38, 1.14, -0.05, 0.45, 0x725244],
      [-3.6, 1.3, 1.08, -0.03, 0.47, 0x795647],
      [-2.7, 1.21, 1.01, 0.02, 0.42, 0x835b46],
      [-1.9, 1.07, 0.96, 0.06, 0.33, 0x8c6146],
      [-1.3, 1.0, 0.87, 0.04, 0.29, 0x926446],
      [-0.72, 0.89, 0.78, 0.04, 0.27, 0x9b6747],
      [-0.31, 0.87, 0.71, 0.02, 0.24, 0xa66b48],
      [0.03, 0.9, 0.66, 0, 0.24, 0x9f613d],
      [0.33, 0.98, 0.64, -0.02, 0.23, 0x9c5e3d],
      [0.72, 1.09, 0.61, -0.05, 0.23, 0x9f6647],
      [1.01, 1.13, 0.57, -0.08, 0.21, 0x996445],
      [1.28, 1.09, 0.52, -0.11, 0.26, 0xa36c4b],
      [1.45, 1.01, 0.46, -0.11, 0.2, 0xa87352],
      [1.56, 0.87, 0.37, -0.12, 0.17, 0xa7724c],
      [1.69, 0.65, 0.26, -0.12, 0.11, 0x996543],
      [1.73, 0.05, 0.03, -0.12, 0, 0x744f3d],
    ],
    compact ? 20 : 28,
    wrist,
    363,
    1.75
  );

  fingers.forEach((finger, i) => {
    const bone = 2 + i * 3;
    const { length: L, width: W } = finger;
    const skin = (y) =>
      y < L * 0.25
        ? [1, bone, smoothstep(y / L, -0.02, 0.21)]
        : y < L * 0.56
          ? [bone, bone + 1, smoothstep(y / L, 0.27, 0.54)]
          : [bone + 1, bone + 2, smoothstep(y / L, 0.6, 0.82)];
    const rows = [
      [-0.14, 0.24, 0.32, -0.03, 0.12, 0x8c4f2c],
      [0.09, 0.29, 0.35, 0.0, 0.18, 0xaa6843],
      [0.18, 0.306, 0.36, 0.04, 0.16, 0xae714a],
      [0.29, 0.29, 0.32, 0.04, 0.16, 0xb0754d],
      [0.39, 0.26, 0.28, 0.04, 0.12, 0xaf7650, 0.08],
      [0.47, 0.24, 0.26, 0.03, 0.11, 0xa97554, 0.18],
      [0.59, 0.226, 0.25, 0.02, 0.085, 0xaf7856, 0.45],
      [0.67, 0.21, 0.23, 0.02, 0.07, 0xa96d54, 0.6],
      [0.73, 0.2, 0.22, 0.01, 0.052, 0xa26854, 0.72],
      [0.78, 0.19, 0.21, 0.0, 0.04, 0x945444, 0.86],
      [0.84, 0.19, 0.21, -0.01, 0.028, 0xa86049, 0.95],
      [0.91, 0.18, 0.21, -0.02, 0.02, 0x905444, 1],
      [0.98, 0.15, 0.16, -0.05, 0, 0x835043, 1],
      [1.03, 0.07, 0.07, -0.08, 0, 0x8c5749, 1],
      [1.05, 0.01, 0.01, -0.08, 0, 0x693225, 1],
    ].map(([y, rx, rz, z, ...rest]) => [y * L, rx * W, rz * W, z, ...rest]);
    sweep(rows, compact ? 11 : 14, skin, 365, 0.34, finger);
    const claw = [
      [-0.11, 0.11, 0.12, 0.06, 0, 0x65443a, 2],
      [0.0, 0.126, 0.14, 0.076, 0, 0x6a4839, 2],
      [0.14, 0.119, 0.14, 0.085, 0, 0x664234, 2],
      [0.26, 0.108, 0.13, 0.061, 0, 0x6a4835, 2],
      [0.38, 0.083, 0.11, -0.008, 0, 0x73503b, 2],
      [0.49, 0.062, 0.09, -0.113, 0, 0x8a6245, 2],
      [0.58, 0.044, 0.06, -0.241, 0, 0xa37c5a, 2],
      [0.64, 0.021, 0.03, -0.394, 0, 0xc2986d, 2],
      [0.68, 0.003, 0.003, -0.53, 0, 0xe1bf8d, 2],
    ].map(([y, rx, rz, z, ...rest]) => [0.94 * L + y * W * 1.03, rx * W, rz * W, z * W * 0.92, ...rest]);
    sweep(claw, compact ? 8 : 11, skin, 0, 0.22, finger, true);
  });
  // Group strand indices from fingertips to elbow. The lower viewport
  // edge can hide most of the arm while running, so skip those strands.
  const cutoffs = lengths.map((ids) => {
    for (const id of ids) mesh.triangle(id, id + 1, id + 2);
    return mesh.indexCount();
  });
  const result = mesh.finish();
  result.userData.cutoffs = cutoffs;
  return result;
}

// A fan from the wrist's styliform cartilage toward the flank. The free edge
// rolls under; the wrinkles radiate back from the wrist as the wing opens.
function membrane(compact) {
  const length = compact ? 20 : 30,
    width = compact ? 14 : 23;
  const mesh = compact ? buffers(1600, 1000) : buffers(4000, 2500);
  const random = randomSource(18371);
  const points = [];
  for (let i = 0; i <= length; i++) {
    for (let j = 0; j <= width; j++) {
      let t = i / length,
        v = j / width;
      const bevel = (max(0, 1 - t / 0.16) * max(0, (v - 0.72) / 0.28)) ** 2;
      t += 0.04 * bevel;
      v -= 0.07 * bevel;
      const u = t * t;
      const x = 0.05 + v * (1.68 + 6.7 * t);
      const y = -10 * u + v * (1.12 + 0.22 * sin(PI * v) + 0.54 * u);
      const z =
        0.15 +
        (2.79 + 6 * u) * v +
        0.26 * sin(PI * v) +
        0.08 * cos(26 * v - 6 * u) * sin(PI * v) -
        0.08 * v ** 6;
      points.push(new Vector3(x, y, z));
    }
  }
  const stride = width + 1;
  for (let i = 0; i <= length; i++) {
    for (let j = 0; j <= width; j++) {
      const u = i / length,
        v = j / width,
        h = i * stride + j;
      const along = new Vector3()
        .subVectors(points[h + (i < length ? stride : 0)], points[h - (i > 0 ? stride : 0)])
        .normalize();
      const across = new Vector3().subVectors(points[h + (j < width ? 1 : 0)], points[h - (j > 0 ? 1 : 0)]);
      const normal = new Vector3().crossVectors(along, across).normalize();
      const color = new Color(0x76513b).lerp(new Color(0x965736), 1 - smoothstep(u, 0.09, 0.38));
      color.multiplyScalar(0.5 + 0.5 * smoothstep(v, 0.1, 0.53));
      mesh.vertex(points[h], normal, u, v, color, [0, 0, 0], 3, along);
      if (j < width && i < length) {
        mesh.triangle(h, h + stride, h + 1);
        mesh.triangle(h + 1, h + stride, h + stride + 1);
      }
    }
  }
  // Short down on the leading seam catches the sunlight.
  const fur = new Color(0xeac292);
  const p = new Vector3(),
    v = new Vector3(),
    d = new Vector3(),
    n = new Vector3();
  for (let i = 0; i < (compact ? 320 : 880); i++) {
    const t = 0.04 + 0.95 * random(),
      j = Math.floor(t * width);
    const f = t * width - j;
    p.lerpVectors(points[j], points[j + 1], f);
    v.subVectors(points[j + 1], points[j]).normalize();
    d.subVectors(points[j + stride], points[j]).normalize();
    n.crossVectors(d, v).normalize();
    d.multiplyScalar(-1)
      .addScaledVector(v, 0.8 * random())
      .addScaledVector(n, 0.55)
      .normalize();
    const id = mesh.vertex(p, n, 0.02, t, fur, [0, 0, 0], 3, d, 0.007);
    mesh.vertex(p, n, 0.02, t, fur, [0, 0, 0], 3, d, -0.007);
    p.addScaledVector(d, 0.035 + random() * 0.082);
    mesh.vertex(p, n, 0, t, fur, [0, 0, 0], 3, d);
    mesh.triangle(id, id + 1, id + 2);
  }
  return mesh.finish();
}

const vertexShader = `
  uniform mat4 bones[${boneCount}];
  uniform float spread;
  uniform float flank;
  uniform float flutter;
  attribute vec4 joints;
  attribute vec4 strand;
  attribute vec3 color;
  varying vec2 tex;
  varying vec3 albedo;
  varying vec3 n;
  varying vec3 t;
  varying vec3 view;
  varying float kind;

  void main() {
    mat4 skin = bones[int(joints.x)] * (1.0-joints.z) + bones[int(joints.y)] * joints.z;
    vec3 p = position;
    if (joints.w > 2.5) {
      p.z += uv.y * (.085*sin(flutter + uv.x*16.0 - uv.y*5.0)
         + .045*sin(flutter*1.52 - uv.y*9.0 + uv.x*8.0));
      p.xz *= spread;
    }
    vec4 eye = modelViewMatrix * skin * vec4(p,1.0);
    t = normalize(normalMatrix * mat3(skin) * strand.xyz);
    n = normalize(normalMatrix * mat3(skin) * normal);
    // Keep each tapered hair camera-facing without rotating its surface normal.
    view = -eye.xyz;
    eye.xyz += strand.w * normalize(cross(t,view) + vec3(1e-5));
    gl_Position = projectionMatrix * eye;
    tex = uv + (joints.w<1.5 ? vec2(.17,.43)*flank : vec2(.0));
    albedo = color;
    kind = joints.w;
  }
`;

const fragmentShader = `
  uniform sampler2D grain;
  uniform vec3 sunlight;
  uniform vec3 lightDir;
  uniform float exposure;
  varying vec2 tex;
  varying vec3 albedo;
  varying vec3 n;
  varying vec3 t;
  varying vec3 view;
  varying float kind;
  void main() {
    vec3 N = normalize(n);
    vec3 T = normalize(t);
    vec3 V = normalize(view);
    vec3 H = normalize(lightDir + V);
    float lit = dot(N,lightDir);
    float rim = pow(1.0-clamp(dot(N,V),0.0,1.0), 3.0);
    float backlit = max(0.0, -dot(V,lightDir));
    float fibre = texture2D(grain,tex).r - .50;
    float brightness = .99 + fibre * 1.05;
    vec3 ambient = mix(vec3(.21,.17,.15), vec3(.47,.56,.67), N.y*.5+.5);
    vec3 diffuse = ambient + sunlight * (max(lit,0.0)*.89 + .09);
    float shine = pow(max(dot(H,N),0.0),22.0);
    vec3 spec = vec3(.0);
    if (kind > 2.5) {
      float across = tex.y - .23*tex.x + .028*sin(8.0*tex.x + tex.y*4.2);
      vec2 uv = vec2(across*1.97, tex.x*2.7 + tex.y*.7);
      float shortFur = texture2D(grain,uv).r - .5;
      float folds = sin(across*43.0 + .84*sin(across*29.0+tex.x*4.0));
      float hem = min(tex.x, (1.0-tex.y)*.45 + .22*tex.x) + shortFur*.02;
      float white = 1.0-smoothstep(.018,.056,hem);
      float stripe = smoothstep(.032,.054,hem)*(1.0-smoothstep(.065,.14,hem));
      brightness = (1.0 + .89*shortFur + .13*folds)*(1.0-.54*stripe);
      diffuse += vec3(.38,.23,.14)*(.5+abs(lit))*(.4+tex.y);
      spec += vec3(.11,.075,.05)*rim + vec3(.47,.37,.25)*white*(1.0+shortFur);
    } else if (kind > 1.5) {
      // Layered translucent keratin with a tighter reflection on the ridge.
      brightness = 1.0 + fibre*.37;
      spec = sunlight*(.15*shine + .35*pow(shine,4.0))
        + vec3(.14,.105,.065)*rim + vec3(.12,.125,.13)*pow(max(N.y,.0),14.0)
        + vec3(.38,.19,.075)*backlit*(.20+rim);
    } else {
      float scatter = .17 + .39*smoothstep(-.8,.7,lit) + 1.12*backlit;
      float along = dot(T,H)-.14;
      float silk = exp(-12.0*along*along);
      brightness -= kind * (.53*fibre + .08*sin(tex.y*580.0+fibre));
      spec = sunlight*((.028*silk+.029*shine)*(1.0-kind*.46) + .07*kind*shine)
        + vec3(.46,.31,.18)*rim*scatter*(1.0-kind*.65)
        + vec3(.18,.05,.024)*backlit*kind;
    }
    gl_FragColor = vec4((albedo * brightness * diffuse + spec) * exposure, 1.0);
    #include <colorspace_fragment>
  }
`;

// A few soft contact spots on the bark. Only the patch of trunk in view
// receives them, and they sit behind all the actual forepaw geometry.
function contactSpots() {
  const shape = [],
    centers = [],
    radii = [],
    triangles = [];
  function spot(x, y, z, bone, radius, strength) {
    const start = shape.length / 3;
    for (let i = 0; i < 4; i++) {
      shape.push(i & 1 ? 1 : -1, i & 2 ? 1 : -1, 0);
      centers.push(x, y, z, bone);
      radii.push(radius, strength);
    }
    triangles.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
  }
  spot(0, 0.84, 0, 1, 1.96, 0.29);
  fingers.forEach((f, i) => {
    const tip = 4 + 3 * i;
    spot(f.x, f.y + 0.6 * f.length, f.z, tip - 1, 0.88, 0.34);
    spot(f.x, f.y + 0.95 * f.length, f.z, tip, 0.65, 0.47);
    spot(f.x, f.y + f.length + 0.49, f.z - 0.28, tip, 0.43, 0.65);
  });
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.Float32BufferAttribute(shape, 3));
  result.setAttribute('centerBone', new THREE.Float32BufferAttribute(centers, 4));
  result.setAttribute('radiusAlpha', new THREE.Float32BufferAttribute(radii, 2));
  result.setIndex(triangles);
  return result;
}

const shadowVertex = `
  uniform mat4 bones[${boneCount}];
  attribute vec4 centerBone;
  attribute vec2 radiusAlpha;
  varying vec4 spot;
  void main() {
    vec4 eye = modelViewMatrix * bones[int(centerBone.w)] * vec4(centerBone.xyz,1.0);
    eye.xy += position.xy * radiusAlpha.x;
    eye.y -= .07;
    gl_Position = projectionMatrix * eye;
    gl_Position.z = gl_Position.w * .99999;
    spot = vec4(position.xy, radiusAlpha.y, gl_Position.x / gl_Position.w);
  }
`;
const shadowFragment = `
  uniform vec2 bark;
  uniform float pressure;
  varying vec4 spot;
  void main() {
    float fade = smoothstep(bark.x,bark.x+.06,spot.w) * (1.-smoothstep(bark.y-.06,bark.y,spot.w));
    float a = max(0.,1.0-dot(spot.xy,spot.xy));
    gl_FragColor = vec4(.008,.003,.001,a*a*fade*spot.z*pressure);
    #include <colorspace_fragment>
  }
`;

function limb(side, geometry, wing, spots, texture, scene) {
  const bones = Array.from({ length: boneCount }, () => new Matrix4());
  const uniforms = {
    grain: { value: texture },
    bones: { value: bones },
    flank: { value: side },
    sunlight: { value: new Color(0xffe6c6) },
    lightDir: { value: new Vector3(-0.5, 0.78, 0.37).normalize() },
    exposure: { value: 1 },
    spread: { value: 0 },
    flutter: { value: 0 },
    bark: { value: new THREE.Vector2(-1, 1) },
    pressure: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const hand = new THREE.Mesh(geometry, material);
  const sail = new THREE.Mesh(wing, material);
  const shadow = new THREE.Mesh(
    spots,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: shadowVertex,
      fragmentShader: shadowFragment,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    })
  );
  const name = side > 0 ? 'Right' : 'Left';
  hand.name = name + ' forepaw';
  sail.name = name + ' patagium';
  shadow.name = name + ' grip shadow';
  for (const mesh of [hand, sail, shadow]) {
    mesh.frustumCulled = false;
    mesh.scale.x = side;
    scene.add(mesh);
  }
  const angles = new THREE.Euler(0, 0, 0, 'ZXY');
  const bend = new Matrix4();
  const pivot = new Vector3();
  // Rotate a joint around its bind-pose center before applying its parent.
  function joint(index, parent, x, y, z, pitch, roll, fan) {
    bend.makeRotationFromEuler(angles.set(pitch, roll, fan));
    pivot.set(x, y, z).applyMatrix4(bend);
    bend.setPosition(x - pivot.x, y - pivot.y, z - pivot.z);
    bones[index].multiplyMatrices(bones[parent], bend);
  }
  function pose(x, y, z, armAngle, armTilt, wristAngle, wristTilt, twist, grip, splay) {
    bones[0].makeRotationFromEuler(angles.set(armTilt * rad, 0, armAngle * rad)).setPosition(x, y, z);
    bones[1]
      .makeRotationFromEuler(angles.set(wristTilt * rad, twist * rad, wristAngle * rad))
      .setPosition(x, y, z);
    fingers.forEach((f, i) => {
      const j = 2 + 3 * i;
      const curl = grip * f.curl;
      const fan = f.fan * rad;
      joint(j, 1, f.x, f.y, f.z, rad * (16 - 18 * curl), fan * 0.82, fan * splay);
      joint(
        j + 1,
        j,
        f.x,
        f.y + f.length * 0.4,
        f.z,
        rad * (-18 - 22 * curl),
        rad * -7 + fan * 0.17,
        -fan * 0.21 * curl
      );
      joint(j + 2, j + 1, f.x, f.y + f.length * 0.72, f.z, rad * (-10 - 24 * curl), 0, -fan * 0.28 * curl);
    });
  }
  return { side, pose, hand, sail, shadow, uniforms, material };
}

// Separate projection keeps the squirrel's scale independent of sprint FOV,
// wall distance and near clipping. Draw after the world with depth cleared.
export function createPaws({ lowDetail = globalThis.matchMedia?.('(pointer: coarse)').matches } = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 65);
  const coat = undercoat();
  const geometry = forelimb(lowDetail),
    wing = membrane(lowDetail),
    spots = contactSpots();
  const arms = [-1, 1].map((side) => limb(side, geometry, wing, spots, coat, scene));
  let climb = 0,
    glide = 0,
    air = 0,
    perch = 0,
    run = 0,
    scramble = 0;
  let stride = 0.7,
    pawPhase = 0.3,
    bank = 0,
    look = 0,
    lateral = 0,
    contact = 0;
  let clock = 0,
    flutter = 0,
    exposure = 1,
    yaw = 0,
    radius = 0.8,
    lastTime = Infinity;

  function update(s) {
    const { mode, aspect, speed, vy, dt } = s;
    if (s.time < lastTime) {
      // A new run can reuse the renderer, even across a map change.
      climb = +(mode === 'climb');
      glide = +(mode === 'glide');
      perch = +(mode === 'branch');
      air = +(mode === 'air');
      run = scramble = bank = lateral = contact = clock = flutter = 0;
      stride = 0.7;
      pawPhase = 0.3;
      look = s.pitch;
      exposure = s.light;
    }
    lastTime = s.time;
    if (camera.aspect !== aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    const ease = (value, target, rate = 13) => approach(value, target, rate, dt);
    const motion = s.reducedMotion ? 0.24 : 1;
    climb = ease(climb, +(mode === 'climb'));
    glide = ease(glide, +(mode === 'glide'), 9);
    air = ease(air, +(mode === 'air'));
    perch = ease(perch, +(mode === 'branch'));
    run = ease(run, mode === 'ground' || mode === 'branch' ? smoothstep(speed, 0.15, 6) : 0);
    scramble = ease(scramble, mode === 'climb' ? smoothstep(max(speed, abs(vy)), 0.05, 3) : 0);
    bank = ease(bank, s.turn, 8);
    look = ease(look, s.pitch, 10);
    lateral = ease(lateral, s.strafe, 10);
    contact = max(s.impact, contact * Math.exp(-dt * 12));
    exposure = ease(exposure, s.light, 9);
    clock += dt;
    flutter += dt * (7 + min(speed, 21)) * motion;
    // A complete gait cycle spans two footfalls. Keep the stroke tied
    // to distance, including when the player reverses on the trunk.
    stride += (dt * PI * min(speed, 9.8)) / 1.07;
    pawPhase += ((dt * min(max(speed, abs(vy)), 7.75)) / 1.78) * (vy < -0.15 ? -1 : 1) * scramble;
    const wide = clamp(aspect - 16 / 9, -0.8, 0.65);
    const bury = sin(PI * s.dig);
    const breath = sin(clock * 2.87);
    // Flaring lifts and cups the wrists. During a dive the paws flatten
    // and trail back a little, maintaining an open view along the flight path.
    const flare = clamp(look * 0.82 - (speed - 12) * 0.043, -1, 1) * glide * motion;
    // Estimate both edges of the cylindrical trunk in the world camera.
    // The paw nearest the visible edge stays planted as the player looks
    // around. Over the shoulder both arms are below the field of view.
    if (mode === 'climb') {
      yaw = s.barkAngle ?? 0;
      radius = s.barkRadius ?? 0.8;
    }
    const halfBark = Math.asin(radius / (radius + 0.46));
    const halfFov = Math.tan(37.5 * rad) * aspect;
    const lens = clamp(cos(look) + 0.24 * sin(look), 0.64, 1.04) / halfFov;
    const project = (angle) => Math.tan(clamp(angle, -1.47, 1.47)) * lens;
    const left = project(yaw - halfBark),
      right = project(yaw + halfBark);
    const facing = 1 - smoothstep(abs(yaw), 1.58, 2.14);
    const gripWeight = climb * facing;
    const sideView = smoothstep(abs(yaw), 0.12, 1.59);
    const narrow = max(0, -wide);
    let visibleLength = 0;
    for (const { side, pose, hand, sail, shadow, uniforms } of arms) {
      const near = side * yaw < 0 ? sideView : 0;
      const edge = lerp((0.47 + 0.18 * smoothstep(radius, 0.18, 0.65)) * halfBark, halfBark - 0.077, near);
      const at = project(yaw + side * edge);
      const stretch = max(0, abs(at) - 0.89);
      const target = Math.sign(at) * (min(abs(at), 0.89) + stretch / (1 + stretch * 1.9));
      const margin = 0.012 + 0.073 * smoothstep(abs(at), 0.77, 1.1);
      const wrist = side * target + ((0.09 + margin * near) * 1.78) / aspect;
      const step = sin(stride) * side * run * motion;
      const pump = cos(stride) * side * run * motion;
      // A quick open-paw recovery followed by a longer loaded stroke.
      // Both paws cling during the brief handover. Reverse this for descent.
      const cycle = THREE.MathUtils.euclideanModulo(pawPhase + side * 0.25, 1);
      const pull = cycle < 0.39 ? -cos((PI * cycle) / 0.39) : cos((PI * (cycle - 0.39)) / 0.61);
      const preferred = lerp(side > 0 ? 1 : 0.14, near > 0 ? 1 : 0.14, sideView * climb);
      const reach = s.reach * preferred * (1 - glide);
      const paw = (pull * (0.36 + 0.64 * scramble) * motion + side * 0.05) * gripWeight;
      const lift = sin(PI * min(1, cycle / 0.39)) * scramble * gripWeight * motion;
      const scoop = sin(s.dig * tau * 2.15) * side * bury * motion;
      const flap = sin(clock * 5.4 + side * 0.4) * glide * motion;
      const roll = clamp(0.76 * bank + 0.32 * lateral, -1, 1) * motion;
      const weight = glide * side * roll;

      let nx =
        lerp(0.59, wrist, climb * smoothstep(facing, 0, 0.18)) +
        air * 0.055 +
        glide * (0.074 + 0.04 * wide) -
        perch * 0.025;
      let ny = -0.93 + climb * 0.22 + air * 0.11 + glide * (0.47 - 0.075 * narrow) + perch * 0.065;
      ny -= climb * (1 - facing) * 1.03 + gripWeight * 0.115 * (1 - smoothstep(abs(at), 0.1, 0.33));
      ny -= 0.85 * near * climb * (1 - climb);
      let depth = 15.95 - climb * 0.65 + glide * (0.83 - wide * 0.74);
      nx += -0.035 * step - 0.028 * paw + 0.034 * lift - side * roll * (0.024 - gripWeight * 0.018);
      nx -= (reach * 0.272 + bury * 0.16 + scoop * 0.042) * (1 - 0.91 * climb * near);
      nx += 0.022 * flare;
      ny += 0.094 * step + 0.19 * paw + 0.043 * lift - 0.078 * weight + 0.012 * flap;
      ny += (0.34 - 0.13 * climb) * reach + 0.104 * bury + 0.087 * scoop + 0.033 * flare;
      ny +=
        motion *
        (0.012 * breath + 0.08 * contact - 0.045 * clamp(look, -1, 1) + 0.01 * side * cos(clock * 2.2));
      depth += 1.22 * step + 0.61 * paw - 1.06 * lift + 3.3 * reach + 0.76 * scoop + 0.5 * flare;
      const armAngle =
        42 -
        climb * 10 -
        air * 17 -
        glide * (104 + wide * 15 - narrow * 11) -
        6 * step +
        6 * reach +
        1.4 * weight;
      const armTilt = -36 + climb * (6 + near * 14) - air * 4 + glide * 13 - 5 * pump - 3 * flare;
      const wristAngle =
        39 -
        climb * (21 - near * 29) -
        air * 22 -
        glide * 76 +
        7 * pump -
        5 * paw +
        3 * reach -
        6 * flare +
        4 * weight +
        1.2 * flap;
      const wristTilt =
        -21 +
        climb * (19 + near * 5) +
        air * 10 +
        glide * 24 -
        8 * step +
        8 * lift -
        14 * scoop +
        11 * flare +
        4 * weight;
      const twist = 23 - climb * (16 - near * 62) - air * 9 - glide * 76 - 4 * lift + 7 * weight + 4 * flare;
      const grip =
        0.64 +
        climb * (0.27 - 0.32 * near) -
        lift * (0.7 - 0.28 * near) -
        air * 0.37 -
        glide * 0.34 -
        0.22 * pump -
        0.42 * reach +
        bury * 0.15 +
        0.35 * scoop +
        contact * 0.19 +
        0.038 * breath * motion -
        0.08 * flare;
      const splay =
        0.57 +
        0.11 * climb * near +
        0.13 * pump +
        air * 0.41 +
        glide * 0.21 +
        lift * 0.52 +
        0.28 * reach +
        0.12 * flare;
      const height = depth * 0.57735;
      const cup = smoothstep(s.dig, 0, 0.235) * (1 - smoothstep(s.dig, 0.7, 1));
      const { x: off, lift: raise, push } = s.stashPose || { x: 0, lift: 1, push: 0 };
      const reachDepth = 15.29 + push * 4.22;
      const horizontal = off * side * reachDepth * 0.57735 * aspect;
      const level = lerp(-14.18, -5.62, raise) + push * 2.24;
      pose(
        lerp(nx * height * aspect, 2.38 + 0.09 * side + horizontal, cup),
        lerp(ny * height, level, cup),
        -lerp(depth, reachDepth, cup),
        lerp(armAngle, 33 - off * side * 41, cup),
        lerp(armTilt, -44, cup),
        lerp(wristAngle, 25 - push * 5, cup),
        lerp(wristTilt, -4 - push * 16, cup),
        lerp(twist, 63, cup),
        lerp(clamp(grip, 0, 1.3), 1.01 - 0.68 * push, cup),
        lerp(splay, 0.45, cup)
      );

      hand.visible = cup > 0.04 || (ny > -1.6 && nx < 1.43);
      sail.visible = glide > 0.07;
      // Project the arm axis onto the bottom clip plane, with clearance
      // for the radius of the forearm and stray fur tips.
      if (hand.visible) {
        const a = uniforms.bones.value[0].elements;
        const slope = a[5] - a[6] * 0.57735;
        visibleLength = max(visibleLength, (a[13] - a[14] * 0.57735 + 2.47) / max(0.01, slope));
      }
      uniforms.bark.value.set(left, right);
      uniforms.pressure.value = gripWeight * (1 - 0.94 * lift) * (1 - reach) * (1 - cup);
      shadow.visible = hand.visible && uniforms.pressure.value > 0.015 && left < 1 && right > -1;
      uniforms.spread.value = smoothstep(glide, 0.08, 0.92) * (1 + 0.035 * weight);
      uniforms.flutter.value = flutter + side;
      uniforms.exposure.value = exposure;
      if (s.sun) uniforms.sunlight.value.copy(s.sun);
      if (s.sunDirection) uniforms.lightDir.value.copy(s.sunDirection);
    }
    const cutoffs = geometry.userData.cutoffs;
    geometry.setDrawRange(0, cutoffs[min(cutoffs.length - 1, Math.ceil(visibleLength))]);
  }

  function dispose() {
    geometry.dispose();
    wing.dispose();
    coat.dispose();
    spots.dispose();
    arms.forEach((arm) => {
      arm.material.dispose();
      arm.shadow.material.dispose();
    });
    scene.clear();
  }
  return { scene, camera, update, dispose };
}
