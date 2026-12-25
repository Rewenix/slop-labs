import * as THREE from '../vendor/three.module.min.js';

// The caller owns world position and orientation (+Z forward). update takes
// seconds, speed in m/s, camera distance in meters, normalized alert and
// strike intensity, and signed turn. Pose the skin before each visible frame.
// Dispose an instance after removing its group from the scene.

const PI = Math.PI,
  TAU = 2 * PI;
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
const ease = (lo, hi, x) => {
  const t = clamp((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
const colors = new Map();
function pigment(hex) {
  if (typeof hex !== 'number') return hex;
  if (!colors.has(hex)) colors.set(hex, new THREE.Color(hex));
  return colors.get(hex);
}
const tint = (a, b, t) => pigment(a).clone().lerp(pigment(b), clamp(t));
const shade = (a, t) => pigment(a).clone().multiplyScalar(t);
const delta = (a, b) => v().subVectors(a, b);
const cross = (a, b) => v().crossVectors(a, b).normalize();
const up = v(0, 1, 0),
  right = v(1, 0, 0),
  front = v(0, 0, 1);
const white = [0.98, 0.975];
const furUV = (u, t) => [0.005 + 0.99 * u, 0.005 + 0.736 * t];

// Smooth a sequence of anatomical sections, including varying radius and depth.
function sample(rows, t) {
  const end = rows.length - 1,
    i = Math.min(end - 1, Math.floor(clamp(t) * end));
  const k = clamp(t) * end - i;
  const a = rows[Math.max(0, i - 1)],
    b = rows[i],
    c = rows[i + 1],
    d = rows[Math.min(end, i + 2)];
  return b.map((val, j) => {
    const m = (c[j] - a[j]) * 0.5;
    const n = (d[j] - val) * 0.5;
    const gap = c[j] - val;
    return val + k * (m + k * (3 * gap - 2 * m - n + k * (m + n - 2 * gap)));
  });
}

function skin(a, b, t) {
  return t <= 0 ? a : t >= 1 ? b : [a, b, t];
}

// Living instances share geometry and atlas but have independent skeletons.
const animalAssets = new Map();

// Assemble a single skinned draw for the entire animal. All coordinates in the
// builders are in the animal's rest pose (+Z forward, Y up), including joints.
class Animal {
  constructor(name) {
    this.name = name;
    this.shared = animalAssets.get(name);
    this.object = new THREE.Group();
    this.object.name = name;
    this.joints = [];
    this.vertices = { position: [], normal: [], uv: [], color: [], skinIndex: [], skinWeight: [] };
    this.indices = [[], [], []];
    this.seed = 932811;
  }

  random() {
    this.seed = (1664525 * this.seed + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  joint(parent, name, x, y, z) {
    const b = new THREE.Bone();
    b.name = name;
    b.pivot = v(x, y, z);
    b.slot = this.joints.length;
    this.joints.push(b);
    b.position.copy(b.pivot);
    if (parent) {
      b.position.sub(parent.pivot);
      parent.add(b);
    }
    return b;
  }

  vertex([p, color, bind, uv = white], n) {
    const data = this.vertices;
    const c = pigment(color);
    data.position.push(p.x, p.y, p.z);
    data.normal.push(n.x, n.y, n.z);
    data.uv.push(uv[0], uv[1]);
    data.color.push(c.r, c.g, c.b);
    if (Array.isArray(bind)) {
      data.skinIndex.push(bind[0].slot, bind[1].slot, 0, 0);
      data.skinWeight.push(1 - bind[2], bind[2], 0, 0);
    } else {
      data.skinIndex.push(bind.slot, 0, 0, 0);
      data.skinWeight.push(1, 0, 0, 0);
    }
    return data.position.length / 3 - 1;
  }

  quad(detail, a, b, c, d, flip = false) {
    if (flip) this.indices[detail].push(a, c, b, b, c, d);
    else this.indices[detail].push(a, b, c, b, d, c);
  }

  // Each patch returns a position, pigment, bone weights and atlas coordinates.
  // Compute smooth normals on the generating surface, across UV seams.
  patch(w, h, fn, { loop = false, flip = false, tufts = 0, coat, levels = 3 } = {}) {
    if (this.shared) return;
    const cols = w + 1,
      grid = [],
      normals = [];
    const first = this.vertices.position.length / 3;
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) grid.push(fn(i / w, j / h));
    }
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        const k = j * cols + i;
        const lo = i === 0 ? (loop ? k + w - 1 : k) : k - 1;
        const hi = i === w ? (loop ? k - w + 1 : k) : k + 1;
        const du = delta(grid[hi][0], grid[lo][0]);
        const dv = delta(grid[j < h ? k + cols : k][0], grid[j ? k - cols : k][0]);
        const n = cross(du, dv);
        if (flip) n.negate();
        normals.push(n);
        this.vertex(grid[k], n);
      }
    }
    // A single set of vertex attributes serves all distances. Resample the
    // grid indices, always retaining patch boundaries so seams stay closed.
    for (let detail = 0; detail < levels; detail++) {
      const step = 1 << detail;
      const rows = Math.min(h, Math.max(2, Math.ceil(h / step)));
      const columns = Math.min(w, Math.max(loop ? 5 : 2, Math.ceil(w / step)));
      for (let j = 0; j < rows; j++) {
        const a = first + Math.round((j * h) / rows) * cols;
        const b = first + Math.round(((j + 1) * h) / rows) * cols;
        for (let i = 0; i < columns; i++) {
          const left = Math.round((i * w) / columns),
            right = Math.round(((i + 1) * w) / columns);
          this.quad(detail, a + left, a + right, b + left, b + right, flip);
        }
      }
    }

    // Shingle fur onto the skin in the local growth direction. Darker roots,
    // individually cut tips and shared normals keep the outline soft in motion.
    for (let i = 0; i < tufts; i++) {
      const u = this.random(),
        t = this.random();
      const p = Math.min(w - 1, Math.floor(w * u)),
        q = Math.min(h - 1, Math.floor(h * t));
      const k = q * cols + p;
      const a = grid[k],
        b = grid[k + 1],
        c = grid[k + cols],
        d = grid[k + cols + 1];
      const s = w * u - p,
        f = h * t - q;
      const interpolate = (i0, i1, i2, i3) => i0.clone().lerp(i1, s).lerp(i2.clone().lerp(i3, s), f);
      const root = interpolate(a[0], b[0], c[0], d[0]);
      const n = interpolate(normals[k], normals[k + 1], normals[k + cols], normals[k + cols + 1]).normalize();
      const size = coat(u, t, root, n);
      if (!size) continue;
      const [length, width, lift, curl = 0] = size;
      const across = delta(b[0], a[0]).normalize();
      const along = delta(c[0], a[0])
        .normalize()
        .addScaledVector(across, curl + 0.38 * (this.random() - 0.5));
      along.addScaledVector(n, -n.dot(along)).normalize();
      const end = root
        .clone()
        .addScaledVector(along, length * (0.7 + 0.6 * this.random()))
        .addScaledVector(n, lift * (0.32 + 0.62 * this.random()));
      root.addScaledVector(n, -lift * 0.185);
      const half = cross(n, along).multiplyScalar(width * 0.5);
      const bind = grid[k + (s > 0.5 ? 1 : 0) + (f > 0.5 ? cols : 0)][2];
      const col = interpolate(pigment(a[1]), pigment(b[1]), pigment(c[1]), pigment(d[1])).multiplyScalar(
        0.9 + 0.35 * this.random()
      );
      const base = shade(col, 0.94);
      const l = (Math.floor(this.random() * 4) * 240) / 1024,
        r = l + 240 / 1024;
      const i0 = this.vertex([root.clone().add(half), base, bind, [l, 0.758]], n);
      this.vertex([root.clone().sub(half), base, bind, [r, 0.758]], n);
      this.vertex([end.clone().add(half), col, bind, [l, 0.992]], n);
      this.vertex([end.clone().sub(half), col, bind, [r, 0.992]], n);
      this.quad(0, i0, i0 + 1, i0 + 2, i0 + 3);
      if (i % 5 === 0) this.quad(1, i0, i0 + 1, i0 + 2, i0 + 3);
    }
  }

  oval(center, radius, color, bind, face = front, vertical = up, w = 12, h = 8) {
    const r = cross(vertical, face),
      top = cross(face, r);
    this.patch(
      w,
      h,
      (u, t) => {
        const a = TAU * (u - 0.5),
          b = PI * (t - 0.5) * 0.9999;
        const x = Math.sin(a) * Math.cos(b),
          y = Math.sin(b),
          z = Math.cos(a) * Math.cos(b);
        const p = center
          .clone()
          .addScaledVector(r, x * radius[0])
          .addScaledVector(top, y * radius[1])
          .addScaledVector(face, z * radius[2]);
        return [p, typeof color === 'function' ? color(x, y, z) : color, bind];
      },
      { loop: true, levels: radius[0] < 0.005 ? 1 : radius[0] < 0.015 ? 2 : 3 }
    );
  }

  tube(points, bind, sides = 6) {
    const axis = delta(points.at(-1)[0], points[0][0]).normalize();
    const ref = Math.abs(axis.x) < 0.8 ? right : up;
    this.patch(
      sides,
      points.length - 1,
      (u, t) => {
        const i = Math.round(t * (points.length - 1));
        const [p, radius, color] = points[i];
        const tangent = delta(
          points[Math.min(i + 1, points.length - 1)][0],
          points[Math.max(0, i - 1)][0]
        ).normalize();
        const a = cross(ref, tangent),
          b = cross(tangent, a);
        return [
          p
            .clone()
            .addScaledVector(a, Math.cos(TAU * u) * radius)
            .addScaledVector(b, Math.sin(TAU * u) * radius),
          color,
          bind,
        ];
      },
      { loop: true, levels: sides < 5 ? 1 : sides < 7 ? 2 : 3 }
    );
  }

  buildAssets() {
    const geometries = this.indices.map((indices) => new THREE.BufferGeometry().setIndex(indices));
    for (const [key, values] of Object.entries(this.vertices)) {
      const Attribute = key === 'skinIndex' ? THREE.Uint16BufferAttribute : THREE.Float32BufferAttribute;
      const attribute = new Attribute(values, key === 'uv' ? 2 : key.startsWith('skin') ? 4 : 3);
      for (const geometry of geometries) geometry.setAttribute(key, attribute);
    }
    this.vertices = this.indices = null;
    const texture = new THREE.TextureLoader().load(
      new URL('../art/predator-' + this.name + '.webp', import.meta.url).href
    );
    texture.flipY = false;
    texture.anisotropy = 4;
    const material = new THREE.MeshLambertMaterial({
      vertexColors: true,
      map: texture,
      side: this.name === 'hawk' ? THREE.FrontSide : THREE.DoubleSide,
      alphaTest: this.name === 'fox' ? 0.48 : 0.4,
    });
    const assets = { geometries, material, users: 0 };
    animalAssets.set(this.name, assets);
    return assets;
  }

  finish(radius) {
    const assets = this.shared || this.buildAssets();
    assets.users++;
    let disposed = false;
    const mesh = new THREE.SkinnedMesh(assets.geometries[0], assets.material);
    const near = this.name === 'fox' ? 7.5 : 9;
    let detail = 0;
    this.adapt = (distance = 0) => {
      const tier =
        distance > near * (detail === 2 ? 2.15 : 2.45) ? 2 : distance > near * (detail ? 0.88 : 1) ? 1 : 0;
      if (detail === tier) return;
      detail = tier;
      mesh.geometry = assets.geometries[tier];
    };
    mesh.name = this.name + ' coat';
    mesh.receiveShadow = true;
    mesh.add(this.joints[0]);
    mesh.bind(new THREE.Skeleton(this.joints));
    // Cover the full stride/wingbeat without recalculating skinned bounds.
    mesh.boundingSphere = new THREE.Sphere(v(0, 0, 0), radius);
    this.object.add(mesh);
    return {
      object: this.object,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        mesh.skeleton.dispose();
        if (--assets.users === 0) {
          for (const geometry of assets.geometries) geometry.dispose();
          assets.material.map.dispose();
          assets.material.dispose();
          animalAssets.delete(this.name);
        }
        for (const child of this.object.children) {
          if (!child.isInstancedMesh) continue;
          child.geometry.dispose();
          child.material.map.dispose();
          child.material.dispose();
          child.dispose();
        }
      },
    };
  }
}

// Red fox ------------------------------------------------------------------

const foxRed = 0xf5863c,
  russet = 0xb95127,
  buff = 0xe9a76e;
const ivory = 0xfff3d9,
  cream = 0xe7d2b1,
  soot = 0x2a211e,
  ink = 0x120e0f;

// Longitudinal loft. Rows contain z, center y, half-width, back and belly depth.
function barrel(rows, u, t) {
  const [z, y, rx, ry, belly] = sample(rows, t);
  const a = TAU * (u - 0.5),
    k = Math.cos(a);
  return [v(Math.sin(a) * rx, y + k * (k > 0 ? ry : belly), z), k];
}

function foxBody(rig, body, head) {
  const rows = [
    [0.647, 0.744, 0.05, 0.04, 0.074],
    [0.592, 0.745, 0.108, 0.085, 0.143],
    [0.515, 0.734, 0.155, 0.141, 0.19],
    [0.442, 0.696, 0.176, 0.158, 0.23],
    [0.364, 0.646, 0.175, 0.194, 0.24],
    [0.251, 0.603, 0.18, 0.217, 0.227],
    [0.125, 0.586, 0.179, 0.216, 0.211],
    [-0.015, 0.581, 0.166, 0.213, 0.182],
    [-0.147, 0.597, 0.147, 0.203, 0.156],
    [-0.276, 0.603, 0.147, 0.21, 0.151],
    [-0.396, 0.606, 0.157, 0.209, 0.168],
    [-0.494, 0.606, 0.143, 0.188, 0.159],
    [-0.58, 0.618, 0.105, 0.122, 0.131],
    [-0.627, 0.615, 0.021, 0.038, 0.046],
  ];
  rig.patch(
    32,
    35,
    (u, t) => {
      const [p, k] = barrel(rows, u, t);
      const chest = ease(0.26, 0.57, p.z),
        back = ease(0.23, 0.95, k);
      let coat = tint(buff, foxRed, ease(-0.72, 0.16, k));
      coat.lerp(pigment(russet), back * (0.18 + 0.16 * Math.cos(p.z * 11)));
      coat.lerp(pigment(0x653824), ease(0.64, 1, k) * 0.32);
      coat.lerp(pigment(0x954724), ease(-0.25, -0.65, k) * 0.45);
      coat.lerp(pigment(cream), ease(-0.46, -0.93, k));
      coat.lerp(pigment(ivory), chest * ease(0.33, -0.27, k));
      coat.lerp(
        pigment(0x613d2d),
        ease(0.163, 0.03, Math.abs(p.z - 0.276 + 0.14 * k)) * ease(-0.27, 0.73, k) * 0.36
      );
      const joint = skin(body, head, ease(0.316, 0.607, p.z) * ease(0.53, 0.82, p.y));
      return [p, coat, joint, furUV(u - 0.115 * Math.sin(TAU * (u - 0.5)) * (t - 0.5), t)];
    },
    {
      loop: true,
      tufts: 2200,
      coat: (u, t, p) => {
        const ruff = ease(0.22, 0.53, p.z);
        return [
          0.059 + 0.035 * ruff,
          0.026 + 0.008 * ruff,
          0.016 + 0.017 * ruff,
          Math.sin(TAU * (u - 0.5)) * 1.5,
        ];
      },
    }
  );
}

function foxTail(rig, body) {
  const rows = [
    [-0.479, 0.647, 0.058, 0.067, 0.055],
    [-0.606, 0.638, 0.082, 0.083, 0.09],
    [-0.742, 0.56, 0.105, 0.117, 0.123],
    [-0.884, 0.459, 0.123, 0.135, 0.139],
    [-1.025, 0.374, 0.143, 0.149, 0.16],
    [-1.162, 0.317, 0.158, 0.166, 0.165],
    [-1.292, 0.281, 0.163, 0.166, 0.162],
    [-1.413, 0.265, 0.148, 0.146, 0.152],
    [-1.52, 0.27, 0.115, 0.121, 0.119],
    [-1.607, 0.289, 0.065, 0.067, 0.069],
    [-1.682, 0.324, 0.006, 0.009, 0.008],
  ];
  const joints = [];
  for (let i = 0; i < 6; i++) {
    const [z, y] = sample(rows, i / 6);
    joints.push(rig.joint(joints.at(-1) || body, 'Brush ' + i, 0, y, z));
  }
  rig.patch(
    25,
    36,
    (u, t) => {
      const [p, k] = barrel(rows, u, t);
      const q = t * 6 + 0.5,
        i = Math.min(5, Math.floor(q));
      const weight = skin(joints[Math.max(0, i - 1)], joints[i], q - i);
      const tip = t + 0.022 * Math.sin(u * TAU * 7) + 0.05 * Math.max(0, -k);
      const coat = tint(buff, 0xed6c25, ease(-0.95, 0.25, k));
      coat.lerp(pigment(0x643a2a), ease(0.55, 1, k) * ease(0.13, 0.25, t) * ease(0.72, 0.38, t) * 0.67);
      coat.lerp(pigment(0x402c28), ease(0.35, 0.76, t) * 0.7);
      coat.lerp(pigment(ivory), ease(0.68, 0.756, tip));
      return [p, coat, weight, furUV(u, t)];
    },
    {
      loop: true,
      tufts: 1750,
      coat: (u, t) =>
        t < 0.04 ? null : [0.115, 0.043, 0.033 * ease(1, 0.7, t) + 0.013, Math.sin(TAU * (u - 0.5)) * 0.34],
    }
  );
  return joints;
}

function foxLeg(rig, body, side, hind) {
  const x = side * (hind ? 0.107 : 0.113);
  const root = rig.joint(body, hind ? 'Hip' : 'Shoulder', x, hind ? 0.621 : 0.626, hind ? -0.393 : 0.322);
  const bend = rig.joint(root, hind ? 'Knee' : 'Elbow', x, hind ? 0.392 : 0.403, hind ? -0.292 : 0.213);
  const heel = rig.joint(bend, hind ? 'Hock' : 'Carpus', x, hind ? 0.195 : 0.135, hind ? -0.502 : 0.313);
  const foot = rig.joint(heel, 'Paw', x, 0.065, hind ? -0.47 : 0.345);
  const rows = hind
    ? [
        [0.758, -0.393, 0.043, 0.08, -0.056],
        [0.69, -0.401, 0.086, 0.134, -0.017],
        [0.583, -0.393, 0.099, 0.155, -0.002],
        [0.478, -0.354, 0.085, 0.139, 0.009],
        [0.398, -0.326, 0.069, 0.103, 0.009],
        [0.335, -0.356, 0.058, 0.091, 0.009],
        [0.278, -0.42, 0.046, 0.078, 0.004],
        [0.216, -0.487, 0.037, 0.058, 0],
        [0.185, -0.507, 0.033, 0.037, 0],
        [0.132, -0.49, 0.029, 0.028, 0],
        [0.068, -0.472, 0.032, 0.034, 0],
        [0.038, -0.463, 0.029, 0.024, 0],
      ]
    : [
        [0.742, 0.293, 0.05, 0.083, -0.059],
        [0.652, 0.31, 0.078, 0.119, -0.027],
        [0.566, 0.3, 0.083, 0.11, -0.009],
        [0.473, 0.258, 0.069, 0.095, 0.002],
        [0.408, 0.235, 0.053, 0.071, 0.003],
        [0.353, 0.252, 0.044, 0.057, 0.004],
        [0.291, 0.281, 0.036, 0.04, 0.002],
        [0.205, 0.304, 0.03, 0.034, 0],
        [0.137, 0.313, 0.031, 0.035, 0],
        [0.1, 0.327, 0.028, 0.031, 0],
        [0.058, 0.345, 0.031, 0.034, 0],
        [0.037, 0.357, 0.025, 0.021, 0],
      ];
  rig.patch(
    14,
    21,
    (u, t) => {
      const [y, z, width, depth, shift] = sample(rows, t);
      const a = TAU * (u - 0.5),
        fore = Math.cos(a);
      const p = v(x + shift * side + width * Math.sin(a), y, z + depth * fore);
      let coat = tint(russet, foxRed, ease(-1, 0.7, fore));
      if (hind) coat.lerp(pigment(cream), ease(-0.11, -0.94, fore) * ease(0.31, 0.56, y));
      coat.lerp(pigment(0x522d22), ease(0.46, 0.22, y));
      coat.lerp(pigment(soot), ease((hind ? 0.26 : 0.35) - 0.047 * fore, 0.165, y));
      let weight;
      if (y > 0.575) weight = skin(body, root, ease(0.747, 0.577, y));
      else if (y > 0.277) weight = skin(root, bend, ease(0.477, 0.317, y));
      else if (y > 0.098) weight = skin(bend, heel, ease(heel.pivot.y + 0.049, heel.pivot.y - 0.044, y));
      else weight = skin(heel, foot, ease(0.1, 0.042, y));
      return [p, coat, weight, furUV(0.43 * u, t)];
    },
    {
      loop: true,
      flip: true,
      tufts: 263,
      coat: (u, t) => (t > 0.91 ? null : [0.045, 0.023, 0.009, Math.sin(TAU * (u - 0.5)) * 0.57]),
    }
  );
  const z = foot.pivot.z;
  rig.oval(v(x, 0.044, z + 0.019), [0.045, 0.04, 0.06], soot, foot, front, up, 11, 6);
  for (let i = 0; i < 4; i++) {
    const dx = (i - 1.5) * 0.021,
      dz = Math.abs(i - 1.5) * 0.016;
    const toe = v(x + dx, 0.026, z + 0.082 - dz);
    rig.oval(toe, [0.0145, 0.024, 0.031], 0x332824, foot, front, up, 7, 5);
    rig.tube(
      [
        [toe, 0.007, soot],
        [toe.clone().add(v(0, -0.006, 0.029)), 0.006, 0x604c3e],
        [toe.clone().add(v(0, -0.014, 0.042)), 0.0007, ink],
      ],
      foot,
      4
    );
  }
  const upper = delta(bend.pivot, root.pivot),
    lower = delta(heel.pivot, bend.pivot);
  return {
    side,
    hind,
    root,
    bend,
    heel,
    foot,
    shadow: new THREE.Matrix4(),
    a: upper.length(),
    b: lower.length(),
    angleA: Math.atan2(upper.z, -upper.y),
    angleB: Math.atan2(lower.z, -lower.y),
  };
}

function foxEar(rig, head, side) {
  const ear = rig.joint(head, 'Ear', side * 0.11, 0.892, 0.604);
  const rows = [
    [0.859, 0.095, 0.608, 0.069, 0.046],
    [0.9, 0.106, 0.605, 0.089, 0.045],
    [0.95, 0.121, 0.594, 0.082, 0.04],
    [1.004, 0.138, 0.594, 0.064, 0.034],
    [1.055, 0.153, 0.591, 0.043, 0.024],
    [1.096, 0.163, 0.581, 0.019, 0.012],
    [1.11, 0.164, 0.574, 0.003, 0.002],
  ];
  rig.patch(
    24,
    16,
    (u, t) => {
      const [y, x, z, width, depth] = sample(rows, t);
      const a = TAU * (u - 0.5),
        k = Math.cos(a),
        lateral = Math.sin(a);
      const d = depth * k * (k > 0 ? 0.08 + 2.45 * lateral * lateral : 1);
      const p = v(side * (x + 0.89 * width * lateral + 0.49 * d), y, z - 0.49 * width * lateral + 0.89 * d);
      const coat = tint(foxRed, 0x251d1c, ease(0.04, 0.39, t));
      const rim = ease(0.4, 0.72, k) * ease(0.98, 0.51, t);
      coat.lerp(pigment(0xe4c598), rim);
      coat.lerp(pigment(0x714338), ease(0.76, 0.97, k) * ease(0.16, 0.43, t));
      coat.lerp(pigment(0x211c1d), ease(0.68, 0.87, t));
      return [p, coat, skin(head, ear, ease(0.04, 0.3, t)), furUV(0.29 * u, 0.4 * t)];
    },
    {
      loop: true,
      flip: side < 0,
      tufts: 235,
      coat: (u, t) => (t > 0.84 ? null : [0.032, 0.016, 0.008, Math.sin(TAU * (u - 0.5)) * -1.6]),
    }
  );
  return ear;
}

function foxEye(rig, head, side) {
  const eye = v(side * 0.093, 0.844, 0.752);
  const normal = v(side * 0.633, 0.136, 0.769).normalize();
  const top = v(-side * 0.285, 1, -0.127).normalize();
  const lid = rig.joint(head, 'Lid', eye.x, eye.y, eye.z);
  const at = (out, y = 0, x = 0) =>
    eye
      .clone()
      .addScaledVector(normal, out)
      .addScaledVector(top, y)
      .addScaledVector(cross(top, normal), side * x);
  rig.oval(eye, [0.036, 0.02, 0.012], 0x231610, lid, normal, top);
  rig.oval(at(0.004), [0.028, 0.017, 0.013], ink, lid, normal, top);
  rig.oval(
    at(0.013, 0.001, -0.003),
    [0.014, 0.012, 0.006],
    (x, y) => tint(0xe49736, 0x6a2a12, ease(-0.9, 0.7, y)),
    lid,
    normal,
    top
  );
  rig.oval(at(0.018, 0.001, -0.004), [0.0072, 0.012, 0.0023], 0x070507, lid, normal, top, 9, 7);
  rig.oval(at(0.02, 0.006, -0.008), [0.0034, 0.0027, 0.0011], shade(0xffffff, 1.64), lid, normal, top, 7, 5);
  rig.tube(
    [
      [at(0.001, -0.004, -0.037), 0.004, ink],
      [at(0.009, 0.009, -0.019), 0.004, ink],
      [at(0.014, 0.014, 0), 0.0045, ink],
      [at(0.012, 0.012, 0.022), 0.004, ink],
      [at(-0.008, 0.01, 0.049), 0.001, russet],
    ],
    head
  );
  return lid;
}

function foxFace(rig, head) {
  const rows = [
    [0.942, 0.756, 0.018, 0.019, 0.012],
    [0.924, 0.765, 0.044, 0.032, 0.027],
    [0.879, 0.778, 0.057, 0.045, 0.031],
    [0.834, 0.789, 0.069, 0.053, 0.044],
    [0.806, 0.796, 0.082, 0.061, 0.055],
    [0.778, 0.806, 0.103, 0.077, 0.068],
    [0.749, 0.811, 0.123, 0.096, 0.087],
    [0.706, 0.814, 0.147, 0.116, 0.11],
    [0.656, 0.81, 0.168, 0.133, 0.127],
    [0.6, 0.804, 0.177, 0.143, 0.143],
    [0.544, 0.795, 0.168, 0.132, 0.134],
    [0.491, 0.774, 0.139, 0.12, 0.121],
    [0.439, 0.759, 0.091, 0.07, 0.091],
    [0.4, 0.727, 0.024, 0.031, 0.031],
  ];
  rig.patch(
    50,
    37,
    (u, t) => {
      const [p, k] = barrel(rows, u, t);
      const bridge = ease(0.735, 0.916, p.z),
        cheek = ease(0.81, 0.66, p.z);
      const tear = 0.057 * Math.sin((p.z - 0.76) * 32);
      let coat = tint(0xf89642, foxRed, ease(-0.15, 0.81, k));
      coat.lerp(pigment(russet), ease(0.94, 1, k) * 0.19);
      coat.lerp(pigment(cream), ease(0.81, 0.14, k) * bridge);
      coat.lerp(pigment(ivory), ease(0.24 + tear, -0.038 + tear, k) * cheek);
      coat.lerp(
        pigment(0x462117),
        ease(0.721, 0.793, p.z) * ease(0.91, 0.825, p.z) * ease(0.34, 0.071, Math.abs(k - 0.124 - tear))
      );
      const shadow = Math.hypot((p.z - 0.767) / 0.041, (p.y - 0.85) / 0.029);
      const socket = ease(1.0, 0.28, shadow) * ease(0.05, 0.081, Math.abs(p.x));
      p.x *= 1 - socket * 0.105;
      coat.lerp(pigment(ink), ease(1.44, 0.59, shadow) * ease(0.05, 0.081, Math.abs(p.x)));
      const brow = Math.hypot((p.z - 0.733) / 0.066, (p.y - 0.879) / 0.021);
      p.x *= 1 + ease(1.13, 0.57, brow) * 0.113;
      coat.lerp(pigment(0xebaf77), ease(1.17, 0.35, brow) * ease(0.07, 0.091, Math.abs(p.x)));
      coat.lerp(pigment(ink), ease(-0.21, -0.87, k) * ease(0.749, 0.882, p.z));
      return [p, coat, head, furUV(0.9 * u - 0.109 * Math.sin(TAU * (u - 0.5)) * (t - 0.5), 0.79 * t)];
    },
    {
      loop: true,
      tufts: 1480,
      coat: (u, t, p) => {
        if (p.z > 0.745) return null;
        const ruff = ease(0.75, 0.61, p.z) * ease(0.923, 0.812, p.y);
        return [
          0.02 + ruff * 0.028,
          0.016 + ruff * 0.012,
          0.0045 + ruff * 0.01,
          0.96 * Math.sin(TAU * (u - 0.5)),
        ];
      },
    }
  );

  const jaw = rig.joint(head, 'Jaw', 0, 0.731, 0.69);
  const chin = [
    [0.921, 0.733, 0.0001, 0.0001, 0.0001],
    [0.916, 0.733, 0.014, 0.007, 0.011],
    [0.9, 0.732, 0.036, 0.012, 0.019],
    [0.85, 0.729, 0.046, 0.016, 0.025],
    [0.797, 0.726, 0.059, 0.019, 0.031],
    [0.742, 0.719, 0.074, 0.022, 0.035],
    [0.674, 0.713, 0.094, 0.04, 0.041],
    [0.598, 0.712, 0.099, 0.047, 0.035],
    [0.54, 0.698, 0.016, 0.022, 0.017],
  ];
  rig.patch(
    21,
    17,
    (u, t) => {
      const [p, k] = barrel(chin, u, t);
      p.y += 0.005;
      const c = tint(ivory, 0x211412, ease(-0.08, 0.28, k));
      return [p, c, skin(jaw, head, ease(0.77, 0.98, t)), furUV(0.4 * u, 0.28 * t)];
    },
    { loop: true }
  );
  rig.oval(v(0, 0.741, 0.82), [0.046, 0.011, 0.084], 0x351517, head);
  rig.oval(
    v(0, 0.75, 0.821),
    [0.032, 0.01, 0.069],
    (x, y, z) => tint(0x521f1e, 0xab5750, ease(-0.95, 0.47, z)),
    jaw
  );
  const nose = [
    [0.967, 0.773, 0.0001, 0.0001, 0.0001],
    [0.966, 0.773, 0.008, 0.004, 0.006],
    [0.961, 0.775, 0.027, 0.013, 0.02],
    [0.949, 0.775, 0.041, 0.023, 0.029],
    [0.933, 0.776, 0.044, 0.024, 0.031],
    [0.91, 0.776, 0.032, 0.016, 0.018],
  ];
  rig.patch(
    24,
    10,
    (u, t) => {
      const [p, k] = barrel(nose, u, t);
      p.x *= 0.93 + k * 0.18;
      const c = tint(ink, 0x60534d, ease(0.22, 1, k) * 0.78);
      return [p, c, head, furUV(0.23 * u, 0.13 * t)];
    },
    { loop: true }
  );

  const lids = [],
    ears = [],
    fangs = rig.joint(head, 'Canines', 0, 0.75, 0.89);
  for (const s of [-1, 1]) {
    const forward = v(0.41 * s, 0.05, 0.91).normalize();
    rig.oval(
      v(0.017 * s, 0.777, 0.9645),
      [0.012, 0.008, 0.0025],
      0x090708,
      head,
      forward,
      v(-0.24 * s, 0.96, 0.05),
      10,
      7
    );
    rig.tube(
      [
        [v(0.009 * s, 0.779, 0.967), 0.001, 0x53433e],
        [v(0.016 * s, 0.785, 0.965), 0.0018, 0x42332d],
        [v(0.023 * s, 0.785, 0.962), 0.0014, 0x392b27],
        [v(0.03 * s, 0.78, 0.956), 0.0008, ink],
      ],
      head
    );
    rig.tube(
      [
        [v(0.025 * s, 0.75, 0.891), 0.01, 0xe9d8b8],
        [v(0.027 * s, 0.732, 0.891), 0.007, ivory],
        [v(0.028 * s, 0.714, 0.881), 0.0008, 0xfff9df],
      ],
      fangs
    );
    for (let i = 0; i < 3; i++) {
      const z = 0.867 - 0.021 * i;
      rig.tube(
        [
          [v((0.032 + 0.006 * i) * s, 0.751, z), 0.008, 0xcbbfa6],
          [v((0.036 + 0.006 * i) * s, 0.73 + 0.003 * i, z - 0.005), 0.001, ivory],
        ],
        fangs
      );
    }
    const lip = [
      [v(0.017 * s, 0.747, 0.924), 0.004, ink],
      [v(0.043 * s, 0.745, 0.883), 0.005, ink],
      [v(0.059 * s, 0.748, 0.82), 0.006, ink],
      [v(0.079 * s, 0.753, 0.76), 0.004, ink],
      [v(0.11 * s, 0.758, 0.714), 0.002, 0x4e2f24],
    ];
    rig.tube(lip, head);
    for (let i = 0; i < 5; i++) {
      const x = 0.054 + i * 0.0049,
        y = 0.775 + 0.012 * Math.sin(i * 2.75),
        z = 0.883 - 0.016 * i;
      const o = v(s * x, y, z);
      rig.oval(o, [0.0028, 0.002, 0.003], 0x452619, head, front, up, 5, 4);
      const whisker = [];
      for (let j = 0; j < 6; j++) {
        const f = j / 5;
        const arc = v(
          s * (x + 0.151 * f),
          y + 0.011 * f - (0.031 + i * 0.008) * f * f,
          z + 0.049 * f - (0.032 + i * 0.016) * f * f
        );
        whisker.push([arc, mix(0.00074, 0.00015, f), tint(0x442f22, 0xb19a84, f)]);
      }
      rig.tube(whisker, head, 3);
    }
    lids.push(foxEye(rig, head, s));
    ears.push(foxEar(rig, head, s));
  }
  return { jaw, lids, ears, fangs };
}

function shadowDisc() {
  const size = 64,
    pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = ((x + 0.5) / size) * 2 - 1,
        dy = ((y + 0.5) / size) * 2 - 1;
      const i = 4 * (y * size + x);
      pixels[i + 3] = 255 * Math.pow(clamp(1 - dx * dx - dy * dy), 2.4);
    }
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.needsUpdate = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  const mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.53 }),
    5
  );
  mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(1.17, 1, 2.5).setPosition(0, 0.015, -0.015));
  mesh.boundingSphere = new THREE.Sphere(v(), 1.53);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

// Two-link sagittal IK. The fore- and hindlegs fold opposite ways. Contacting
// paws travel back at running speed; during swing the wrists and toes tuck.
function stride(leg, body, phase, speed, frequency, attack) {
  const { root, bend, heel, foot, a, b, side, hind, angleA, angleB } = leg;
  const active = ease(0, 0.87, speed),
    gallop = ease(3.2, 6, speed);
  const lag = hind ? 0.5 - 0.14 * ease(2.4, 0.4, speed) : 0;
  const offset = side > 0 ? mix(0.5, 0.15, gallop) : 0;
  const step = (phase + lag + offset) % 1;
  const contact = mix(0.62, 0.28, ease(0.8, 8, speed));
  const reach = Math.min(0.61, (speed / frequency) * contact);
  const swing = clamp((step - contact) / (1 - contact));
  const fold = Math.sin(swing * PI) * active;
  const pass = swing * (swing - 1) * (2 * swing - 1);
  const shift =
    (step <= contact ? 0.5 - step / contact : ease(0, 1, swing) - 0.5) * reach -
    (pass * speed * (1 - contact)) / frequency +
    gallop * ((hind ? -0.046 : 0.061) - 0.105 * Math.sin(TAU * swing));
  const tuck =
    fold * (hind ? 0.42 : 0.48 + 0.72 * Math.cos(PI * swing)) * ease(0, 0.27, swing) * (1 - attack);
  const reachDown =
    (heel.pivot.y - foot.pivot.y) * Math.cos(tuck) +
    (foot.pivot.z - heel.pivot.z) * Math.sin(tuck) +
    foot.pivot.y * Math.cos(tuck * 1.37) +
    0.07 * Math.sin(tuck * 1.37);
  const arc = (0.102 + (hind ? 0.068 : 0.098) * gallop) * fold * fold;
  const lift = arc + Math.max(0, reachDown - heel.pivot.y - 0.7 * arc);
  root.position.z = root.pivot.z - body.pivot.z + 0.16 * shift * gallop;
  const pitch = body.rotation.x,
    c = Math.cos(pitch),
    s = Math.sin(pitch);
  const y = body.position.y + c * root.position.y - s * root.position.z;
  const z = body.position.z + s * root.position.y + c * root.position.z;
  const dy = y - heel.pivot.y - lift - (hind ? 0.02 : 0.14) * attack;
  const dz = heel.pivot.z - z + mix(shift, hind ? -0.28 : 0.38, attack);
  const length = Math.hypot(dy, dz);
  const d = clamp(length, Math.abs(a - b) + 0.002, a + b - 0.001);
  const axis = Math.atan2(dz, dy),
    sign = hind ? 1 : -1;
  const upper = angleA - axis - sign * Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  const lower = angleB - axis + sign * Math.acos(clamp((b * b + d * d - a * a) / (2 * b * d), -1, 1));
  root.rotation.x = upper - pitch;
  bend.rotation.x = lower - upper;
  heel.rotation.x = tuck - lower - (hind ? 0 : attack * 0.59);
  foot.rotation.x = tuck * 0.37;
  const contactScale = 1 - ease(0.007, 0.17, lift + 0.16 * attack + Math.max(0, length - d));
  leg.shadow
    .makeScale(0.26 * contactScale, 1, 0.41 * contactScale)
    .setPosition(foot.pivot.x, 0.013, foot.pivot.z + 0.043 + shift);
}

export function createFox() {
  const rig = new Animal('fox');
  const body = rig.joint(null, 'Spine', 0, 0.598, 0);
  const head = rig.joint(body, 'Neck', 0, 0.764, 0.475);
  foxBody(rig, body, head);
  const tail = foxTail(rig, body),
    legs = [];
  for (const s of [-1, 1]) {
    legs.push(foxLeg(rig, body, s, false), foxLeg(rig, body, s, true));
  }
  const { jaw, lids, ears, fangs } = foxFace(rig, head);
  const fox = rig.finish(2.2);
  const shadow = shadowDisc();
  fox.object.add(shadow);
  let phase = 0;
  fox.update = ({ dt, time: t, speed, alert, attack, turn, grounded = true, distance }) => {
    rig.adapt(distance);
    const run = ease(0.15, 5, speed),
      gallop = ease(3.2, 6, speed);
    const frequency = 1.13 + 0.59 * Math.min(speed, 2.5) + 0.274 * Math.max(speed - 2.5, 0);
    phase = (phase + dt * frequency * ease(0, 0.65, speed)) % 1;
    const strideAngle = TAU * phase;
    const bob = mix(
      -Math.sin(2 * strideAngle),
      -0.46 * Math.sin(2 * strideAngle) - 0.54 * Math.sin(strideAngle),
      gallop
    );
    body.position.y =
      body.pivot.y +
      Math.sin(t * 3.2) * 0.006 -
      0.052 * run +
      bob * (0.018 + 0.026 * gallop) * ease(0, 0.92, speed) +
      0.156 * attack;
    body.rotation.x =
      0.023 * Math.sin(t * 2.05) * (1 - run) + 0.104 * Math.sin(strideAngle + 0.63) * gallop - 0.082 * attack;
    body.rotation.z = -turn * 0.105 + 0.018 * Math.sin(strideAngle) * run;
    for (let i = 0; i < legs.length; i++) {
      stride(legs[i], body, phase, speed, frequency, attack);
      shadow.setMatrixAt(i + 1, legs[i].shadow);
    }
    shadow.instanceMatrix.needsUpdate = true;
    const sniff = Math.pow(Math.max(Math.sin(t * 1.2), 0), 3) * (1 - alert) * (1 - run);
    head.rotation.x =
      -0.7 * body.rotation.x +
      0.26 * sniff +
      0.019 * Math.sin(t * 13.2) * (1 - run) +
      0.185 * run +
      0.19 * attack;
    head.rotation.y = 0.26 * Math.sin(0.93 * t) * (1 - alert) + 0.29 * turn;
    head.rotation.z = 0.04 * Math.sin(t * 1.7) * (1 - alert) - body.rotation.z * 0.72;
    jaw.rotation.x = -0.03 + run * (0.2 + 0.036 * Math.sin(t * 12)) + attack * 0.28;
    fangs.scale.setScalar(0.05 + 0.95 * ease(0.008, 0.136, jaw.rotation.x));
    for (let i = 0; i < ears.length; i++) {
      const s = i * 2 - 1;
      const twitch = Math.pow(Math.max(Math.cos(t * 2.7 + i * 2.12), 0), 22);
      ears[i].rotation.x = -0.28 * run - 0.36 * attack + 0.13 * alert - 0.22 * twitch;
      ears[i].rotation.z = -s * (0.18 * twitch + 0.11 * run);
      ears[i].rotation.y = s * (0.48 * twitch - 0.12 * alert);
      lids[i].scale.y = 1 - 0.93 * Math.pow(Math.max(Math.sin(t * 1.65), 0), 240) * (1 - attack);
    }
    for (let i = 0; i < tail.length; i++) {
      const lag = i * 0.58;
      tail[i].rotation.x =
        (i === 0 ? 0.11 + 0.29 * run - body.rotation.x : 0) +
        0.046 * Math.sin(t * 2.6 - lag) +
        0.026 * run * Math.cos(strideAngle - lag);
      tail[i].rotation.y = (0.097 - run * 0.064) * Math.sin(t * 1.95 - lag) - turn * 0.147;
    }
    shadow.visible = grounded;
    shadow.material.opacity = 0.54 - 0.18 * attack;
  };
  return fox;
}

// Red-tailed hawk -----------------------------------------------------------

const umber = 0x72503a,
  saddle = 0x936b47,
  cocoa = 0x473225,
  straw = 0xf1dfbd;
const downUV = (u, t) => [0.006 + u * 0.988, 0.515 + t * 0.422];
const featherUV = (type, u, t) => {
  const x = type < 4 ? 156 * type : 624 + 200 * (type % 2);
  const y = type >= 6 ? 260 : 0;
  return [(x + 3 + u * (type < 4 ? 150 : 194)) / 1024, (y + 3 + t * (type < 4 ? 514 : 254)) / 1024];
};

// The leading edge is a continuous airfoil. Individual flight feathers and
// overlapping rows of coverts follow the same camber and bone weights.
function wingShape(x) {
  const sweep = ease(0.18, 0.9, x);
  const tip = ease(0.74, 1.262, x);
  const z = 0.039 + 0.064 * sweep;
  const radius = 0.188 - 0.01 * sweep - 0.177 * tip;
  const depth = (0.074 - x * 0.047) * (1 - 0.93 * tip);
  return [z, radius, depth];
}

function wingLevel(x, z) {
  return (
    0.044 +
    0.062 * Math.sin(x * 1.72) -
    0.039 * ease(0.87, 1.36, x) +
    0.059 * ease(1.28, 1.64, x) -
    0.067 * clamp((0.134 - z) / 0.56) ** 1.65
  );
}

function wingWeight(rig, x) {
  const { body, arm, elbow, wrist, tip } = rig;
  if (x < 0.27) return skin(body, arm, ease(0.052, 0.182, x));
  if (x < 0.69) return skin(arm, elbow, ease(0.338, 0.591, x));
  if (x < 1.14) return skin(elbow, wrist, ease(0.777, 1.065, x));
  return skin(wrist, tip, ease(1.16, 1.46, x));
}

// A lightly cupped, tapered vane with a curved shaft. Dorsal and ventral
// colors and patterns differ, particularly the barred undersides of primaries.
function flightFeather(
  rig,
  wing,
  root,
  end,
  width,
  { top = saddle, bottom = ivory, topMap = 1, bottomMap = 0, finger = 0, layer = 0, tail = null } = {}
) {
  const dx = end[0] - root[0],
    dz = end[1] - root[1],
    length = Math.hypot(dx, dz);
  const curve = rig.random() * 0.012 + 0.008;
  const variation = 0.85 + rig.random() * 0.26;
  for (const sign of [1, -1]) {
    const dorsal = sign === 1;
    const feather = dorsal ? topMap : bottomMap;
    const color = dorsal ? top : bottom;
    const side = tail ? 1 : wing.side;
    rig.patch(
      4,
      layer ? 5 : 8,
      (u, t) => {
        const q = u * 2 - 1;
        const taper = (1 - 0.23 * t ** 8) * (1 - finger * 0.51 * ease(0.56, 0.994, t));
        const vane = width * 0.5 * (0.36 + 0.64 * ease(0, 0.35, t)) * taper;
        const offset = q * vane + Math.sin(PI * t) * (tail ? 0 : curve);
        const k = t - (vane / length) * 0.47 * q * q * t ** 5;
        const x = root[0] + dx * k - (offset * dz) / length;
        const z = root[1] + dz * k + (offset * dx) / length;
        const dihedral = (0.003 * (1 - q * q) + 0.005 * q) * taper;
        let y;
        if (tail) {
          y = -0.009 - 0.071 * t + 0.025 * Math.sin(PI * t) - 0.036 * Math.abs(x) + dihedral;
        } else {
          y = wingLevel(x, z) + dihedral * (layer ? 0.48 : 1);
          if (layer) {
            const [mid, chord, depth] = wingShape(x);
            const surface = Math.sqrt(Math.max(0, 1 - ((z - mid) / chord) ** 2)) * depth;
            y +=
              sign *
              (surface * (0.78 + 0.22 * ease(0, 0.46, t)) +
                0.0014 * layer * ease(0, 0.37, t) +
                0.0045 * Math.sin(PI * t));
          }
        }
        y += sign * 0.0014 * (1 - 0.94 * Math.abs(q));
        const bind = tail || wingWeight(wing, x);
        const c = shade(color, variation * (0.71 + 0.33 * ease(0, 0.5, t)) * (1 - 0.065 * q));
        if (finger > 0) c.lerp(pigment(0x302722), finger * ease(0.55, 0.91, t) * (dorsal ? 0.49 : 0.76));
        if (tail) c.lerp(pigment(cream), 0.63 * ease(0.929, 1, t));
        return [v(x * side, y, z), c, bind, featherUV(feather, u, t)];
      },
      { flip: side * sign < 0, levels: layer ? 2 : 3 }
    );
  }
}

function hawkWing(rig, body, side) {
  const arm = rig.joint(body, 'Shoulder', side * 0.107, 0.052, 0.059);
  const elbow = rig.joint(arm, 'Elbow', side * 0.485, 0.078, -0.02);
  const wrist = rig.joint(elbow, 'Wrist', side * 0.91, 0.095, 0.142);
  const tip = rig.joint(wrist, 'Primaries', side * 1.276, 0.07, 0.091);
  const wing = { side, body, arm, elbow, wrist, tip };
  rig.patch(
    16,
    27,
    (u, t) => {
      const x = mix(0.042, 1.262, t);
      const [center, chord, depth] = wingShape(x);
      const a = TAU * (u - 0.5),
        k = Math.cos(a);
      const z = center + Math.sin(a) * chord;
      const y = wingLevel(x, z) + k * depth;
      const patagium = ease(0.43, 0.81, Math.sin(a)) * ease(0.063, 0.183, x) * ease(0.86, 0.6, x);
      const color = tint(straw, umber, ease(-0.45, 0.2, k));
      color.lerp(pigment(cocoa), patagium * 0.95 + 0.045);
      color.lerp(pigment(0x392c28), ease(0.725, 0.931, x) * 0.75);
      return [v(side * x, y, z), color, wingWeight(wing, x), downUV(t, u)];
    },
    { loop: true, flip: side < 0 }
  );

  // Secondaries form the broad, almost straight trailing edge.
  for (let i = 0; i < 13; i++) {
    const t = i / 12;
    const root = [0.114 + 0.059 * i, 0.099 + 0.036 * t];
    const end = [0.051 + 0.074 * i, -0.382 + 0.07 * t * t + 0.005 * Math.cos(i * 1.5)];
    flightFeather(rig, wing, root, end, 0.123, { top: tint(0xa9825c, 0x917151, t) });
  }
  // The ten outer primaries spread into the slots characteristic of a soaring buteo.
  const primaries = [
    [0.842, 0.089, 1.016, -0.299, 0.131],
    [0.875, 0.077, 1.1, -0.284, 0.134],
    [0.925, 0.08, 1.195, -0.26, 0.132],
    [0.957, 0.081, 1.29, -0.238, 0.131],
    [0.982, 0.094, 1.388, -0.212, 0.124],
    [1.029, 0.11, 1.49, -0.164, 0.121],
    [1.032, 0.137, 1.585, -0.086, 0.118],
    [1.045, 0.154, 1.641, 0.006, 0.107],
    [1.041, 0.175, 1.622, 0.102, 0.101],
    [1.029, 0.193, 1.552, 0.179, 0.088],
  ];
  primaries.forEach(([x, z, endX, endZ, width], i) => {
    flightFeather(rig, wing, [x, z - 0.039], [endX, endZ], width, {
      top: tint(0x88664f, 0x574339, i / 9),
      bottom: tint(ivory, 0x8e7560, i / 10),
      finger: ease(1, 7, i),
      bottomMap: i < 6 ? 0 : 1,
    });
  });
  // Greater, median and lesser coverts. Dark wrist patches are visible from below.
  for (let row = 0; row < 3; row++) {
    const count = [17, 16, 14][row];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const x = 0.117 + t * [0.864, 0.818, 0.781][row],
        outer = ease(0.59, 1, t);
      const root = [x, 0.105 + 0.038 * row];
      const end = [
        0.107 + t * [1.17, 1.01, 0.966][row] + (rig.random() - 0.5) * 0.016,
        [-0.243, -0.105, 0.012][row] + [0.29, 0.191, 0.107][row] * t ** 2.71 + 0.022 * rig.random(),
      ];
      flightFeather(rig, wing, root, end, [0.117, 0.109, 0.106][row], {
        top: tint([0xa27047, 0xb77f4b, 0x916340][row], cocoa, outer * 0.81),
        bottom: tint(straw, 0x624939, ease(0.67, 0.86, x) * 0.89),
        layer: row + 1,
        topMap: row === 0 ? 3 : 7,
        bottomMap: row === 0 ? 4 : 5,
      });
    }
  }
  return wing;
}

function hawkTail(rig, body) {
  const tail = rig.joint(body, 'Rudder', 0, -0.002, -0.172);
  for (let i = 0; i < 12; i++) {
    const q = (2 * i) / 11 - 1;
    flightFeather(rig, null, [q * 0.058, -0.146], [q * 0.255, -0.657 + 0.081 * q * q], 0.085, {
      top: 0xeb692d,
      bottom: 0xffb16f,
      topMap: 2,
      bottomMap: 2,
      tail,
    });
  }
  return tail;
}

function hawkBody(rig, body, head) {
  const rows = [
    [0.381, 0.051, 0.001, 0.002, 0.002],
    [0.356, 0.052, 0.047, 0.057, 0.059],
    [0.311, 0.034, 0.084, 0.083, 0.115],
    [0.24, 0.012, 0.118, 0.096, 0.148],
    [0.146, 0.0, 0.143, 0.121, 0.16],
    [0.037, 0.0, 0.153, 0.133, 0.152],
    [-0.067, 0.001, 0.142, 0.121, 0.136],
    [-0.172, 0.002, 0.114, 0.098, 0.099],
    [-0.25, -0.011, 0.079, 0.066, 0.059],
    [-0.317, -0.024, 0.023, 0.017, 0.02],
  ];
  const neck = (z) => skin(body, head, ease(0.121, 0.328, z));
  rig.patch(
    27,
    24,
    (u, t) => {
      const [p, k] = barrel(rows, u, t);
      const coat = tint(ivory, umber, ease(-0.45, 0.05, k));
      coat.lerp(pigment(0x51331f), ease(0.17, 0.013, Math.abs(p.z + 0.023)) * ease(-0.1, -0.62, k) * 0.63);
      return [p, coat, neck(p.z), downUV(u, t)];
    },
    { loop: true }
  );

  // Contour feathers overlap like shingles along the breast and mantle.
  for (let row = 0; row < 6; row++) {
    const count = 19;
    for (let i = 0; i < count; i++) {
      const start = 0.083 + row * 0.124 + 0.018 * rig.random();
      const length = 0.207 + 0.042 * rig.random();
      const angle = (i + (row % 2) * 0.5) / count;
      const back = Math.cos(TAU * (angle - 0.5));
      const belly = row === 3 || row === 4;
      if (row === 0 && back < -0.23) continue;
      const brown = back > -0.27;
      const color = tint(ivory, 0xac7546, ease(-0.48, 0.15, back));
      color.lerp(pigment(brown ? saddle : straw), 0.47 * rig.random());
      if (belly && back < -0.3) color.lerp(pigment(0x664630), 0.16 + 0.28 * Math.sin(i * 3.42) ** 2);
      const mark = brown ? 7 : belly ? 6 : row === 1 || row === 2 ? 4 : 5;
      rig.patch(
        4,
        3,
        (u, t) => {
          const a = angle + (u - 0.5) * 0.084 * (1 - 0.29 * t ** 5);
          const [p, k] = barrel(rows, a, start + t * length - (u - 0.5) ** 2 * t ** 3 * 0.091);
          const rise = -0.001 + 0.0085 * Math.sin(t * PI * 0.51) * (1 - 0.37 * Math.abs(u - 0.5));
          p.y += rise * k;
          p.x += rise * Math.sin(TAU * (a - 0.5));
          return [p, color, neck(p.z), featherUV(mark, u, t)];
        },
        { levels: 2 }
      );
    }
  }
}

function hawkBill(rig, head, jaw) {
  const hook = [
    [0.346, 0.084, 0.052, 0.041, 0.0],
    [0.384, 0.086, 0.051, 0.042, 0.01],
    [0.418, 0.089, 0.04, 0.038, 0.09],
    [0.447, 0.087, 0.03, 0.032, 0.31],
    [0.468, 0.074, 0.021, 0.023, 0.76],
    [0.479, 0.052, 0.014, 0.014, 1.31],
    [0.479, 0.03, 0.008, 0.009, 1.68],
    [0.471, 0.01, 0.001, 0.001, 2.12],
  ];
  rig.patch(
    17,
    18,
    (u, t) => {
      const [z, y, width, depth, bend] = sample(hook, t);
      const a = TAU * (u - 0.5),
        k = Math.cos(a);
      const p = v(Math.sin(a) * width, y + depth * k * Math.cos(bend), z + depth * k * Math.sin(bend));
      const cere = tint(0xff9a20, 0xffd741, ease(-0.67, 0.93, k));
      const horn = tint(ink, 0x746e66, ease(0.54, 1, k) * ease(0.98, 0.36, t));
      const color = cere.lerp(horn, ease(0.235, 0.334, t - 0.069 * k));
      return [p, color, head];
    },
    { loop: true, flip: true }
  );
  const bill = [
    [0.462, 0.053, 0.001, 0.001, 0.001],
    [0.448, 0.05, 0.016, 0.008, 0.007],
    [0.416, 0.045, 0.031, 0.01, 0.013],
    [0.381, 0.043, 0.04, 0.013, 0.018],
    [0.348, 0.043, 0.032, 0.012, 0.009],
  ];
  rig.patch(
    12,
    8,
    (u, t) => {
      const [p, k] = barrel(bill, u, t);
      const c = tint(0x30292b, 0x75624e, ease(0.34, -0.62, k));
      c.lerp(pigment(0xf39f26), ease(0.48, 0.89, t) * ease(-0.8, 0.03, k));
      return [p, c, jaw];
    },
    { loop: true }
  );
  for (const s of [-1, 1]) {
    const normal = v(0.78 * s, 0.42, 0.459).normalize();
    rig.oval(v(0.042 * s, 0.1, 0.405), [0.011, 0.005, 0.0034], 0x341e11, head, normal, up, 9, 6);
    rig.tube(
      [
        [v(0.08 * s, 0.058, 0.335), 0.002, 0xa36c24],
        [v(0.072 * s, 0.053, 0.354), 0.005, 0xe9a12a],
        [v(0.046 * s, 0.051, 0.388), 0.006, 0xefab2b],
        [v(0.026 * s, 0.054, 0.423), 0.002, 0x965214],
      ],
      head
    );
    const gape = [
      [0.343, 0.055, 0.061, 0.044],
      [0.376, 0.045, 0.059, 0.043],
      [0.399, 0.033, 0.058, 0.046],
      [0.419, 0.021, 0.056, 0.05],
      [0.442, 0.002, 0.055, 0.053],
    ];
    rig.patch(
      6,
      2,
      (u, t) => {
        const [z, x, top, lower] = sample(gape, u);
        return [v(x * s, mix(top, lower, t), z), tint(0x2a1815, 0x572a22, t), skin(head, jaw, t)];
      },
      { flip: s < 0 }
    );
  }
}

function hawkFace(rig, head) {
  const rows = [
    [0.418, 0.081, 0.026, 0.035, 0.031],
    [0.395, 0.087, 0.05, 0.055, 0.061],
    [0.366, 0.091, 0.079, 0.079, 0.081],
    [0.331, 0.092, 0.102, 0.093, 0.099],
    [0.281, 0.087, 0.109, 0.105, 0.112],
    [0.233, 0.078, 0.103, 0.097, 0.099],
    [0.194, 0.064, 0.095, 0.081, 0.085],
    [0.154, 0.051, 0.045, 0.049, 0.051],
  ];
  rig.patch(
    48,
    30,
    (u, t) => {
      const [p, k] = barrel(rows, u, t);
      const cheek = Math.hypot((p.z - 0.298) / 0.064, (p.y - 0.062) / 0.052);
      const coat = tint(ivory, 0x976f48, ease(-0.7, -0.38, k));
      coat.lerp(pigment(0x482c1a), ease(1.38, 0.52, cheek));
      coat.lerp(pigment(0x473225), ease(-0.32, 0.03, k));
      coat.lerp(pigment(0x8e5e37), 0.58 * ease(0.16, 0.86, k));
      const brow = Math.hypot((p.z - 0.361) / 0.068, (p.y - 0.129 + 0.11 * (p.z - 0.363)) / 0.02);
      const socket = Math.hypot((p.z - 0.369) / 0.054, (p.y - 0.108) / 0.031);
      const mask = ease(0.044, 0.079, Math.abs(p.x));
      p.x *= 1 + 0.21 * ease(1.17, 0.37, brow) * mask - 0.095 * ease(0.95, 0.19, socket) * mask;
      p.z += 0.009 * ease(1.21, 0.35, brow) * mask;
      coat.lerp(pigment(0x251912), ease(1.28, 0.53, socket) * mask);
      coat.lerp(pigment(0xc49356), ease(1.21, 0.39, brow) * mask);
      const malar = ease(0.04, 0.011, Math.abs(p.z - 0.329 - 0.48 * (p.y - 0.07)));
      coat.lerp(pigment(0x33231c), malar * ease(0.004, 0.062, p.y) * ease(0.115, 0.072, p.y));
      coat.lerp(
        pigment(straw),
        0.59 * ease(0.041, 0.018, Math.abs(p.y - 0.053 - 0.25 * (p.z - 0.34))) * ease(0.307, 0.374, p.z)
      );
      return [p, coat, head, downUV(0.91 * u, t * 0.91)];
    },
    { loop: true }
  );
  // Short tawny hackles break up the seam as the head tracks a target.
  for (let i = 0; i < 28; i++) {
    const start = 0.469 + 0.044 * Math.cos(i * 3.71);
    const angle = 0.082 + i * 0.031;
    const back = Math.cos(TAU * (angle - 0.5));
    const color = tint(straw, 0x79543b, ease(-0.78, -0.3, back));
    rig.patch(
      4,
      4,
      (u, t) => {
        const a = angle + (u - 0.5) * 0.049 * (1 - 0.39 * t ** 4);
        const [p, k] = barrel(rows, a, start + t * 0.249 - 0.058 * (u - 0.5) ** 2 * t);
        const rise = -0.0032 + 0.0071 * t;
        p.x += rise * Math.sin(TAU * (a - 0.5));
        p.y += rise * k;
        return [p, color, head, featherUV(back > -0.43 ? 3 : 5, u, t)];
      },
      { levels: 2 }
    );
  }
  const jaw = rig.joint(head, 'Lower bill', 0, 0.051, 0.34);
  hawkBill(rig, head, jaw);
  const lids = [];
  for (const s of [-1, 1]) {
    const center = v(0.068 * s, 0.105, 0.358),
      normal = v(0.767 * s, 0.025, 0.641).normalize();
    const top = v(-0.21 * s, 0.96, 0.14).normalize();
    const lid = rig.joint(head, 'Lid', center.x, center.y, center.z);
    const at = (out, x, y) =>
      center
        .clone()
        .addScaledVector(normal, out)
        .addScaledVector(top, y)
        .addScaledVector(cross(top, normal), s * x);
    rig.oval(center, [0.029, 0.02, 0.011], 0x2a1c12, lid, normal, top);
    rig.oval(at(0.006, 0, 0), [0.02, 0.018, 0.009], ink, lid, normal, top);
    rig.oval(
      at(0.013, -0.001, 0),
      [0.014, 0.014, 0.0045],
      (x, y) => tint(0xd68624, 0x8e4413, ease(-0.81, 0.78, y)),
      lid,
      normal,
      top
    );
    rig.oval(at(0.016, -0.003, 0.001), [0.0097, 0.0097, 0.0028], 0x0d0a08, lid, normal, top);
    rig.oval(
      at(0.0185, -0.008, 0.004),
      [0.0028, 0.0028, 0.001],
      shade(0xffffff, 1.64),
      lid,
      normal,
      top,
      7,
      5
    );
    lids.push(lid);
  }
  return { jaw, lids };
}

const talonGold = 0xf0ac2a;
function hawkLeg(rig, body, side) {
  const x = 0.079 * side;
  const hip = rig.joint(body, 'Thigh', x, -0.053, 0.042);
  const ankle = rig.joint(hip, 'Ankle', x, -0.196, 0.044);
  const foot = rig.joint(ankle, 'Foot', x, -0.267, 0.135);
  const rows = [
    [-0.04, 0.044, 0.052, 0.074],
    [-0.088, 0.052, 0.069, 0.103],
    [-0.131, 0.053, 0.065, 0.087],
    [-0.174, 0.042, 0.053, 0.063],
    [-0.2, 0.038, 0.038, 0.048],
    [-0.221, 0.059, 0.02, 0.033],
    [-0.228, 0.065, 0.009, 0.011],
  ];
  rig.patch(
    13,
    14,
    (u, t) => {
      const [y, z, width, depth] = sample(rows, t);
      const a = TAU * (u - 0.5);
      const c = tint(0xe4c49b, cocoa, 0.69 * (1 - ease(0.0, 0.23, Math.abs(Math.sin(t * 14 + u)))));
      return [
        v(x + Math.sin(a) * width, y, z + Math.cos(a) * depth),
        c,
        t < 0.45 ? skin(body, hip, ease(0.01, 0.44, t)) : skin(hip, ankle, ease(0.52, 1, t)),
        downUV(0.5 * u, 0.52 * t),
      ];
    },
    { loop: true, flip: true }
  );
  const tarsus = [[v(x, -0.19, 0.038), 0.02, 0x88451b]];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    tarsus.push([
      v(x, -0.213 - t * 0.056, 0.064 + t * 0.07),
      (i % 2 ? 0.016 : 0.0175) + 0.003 * t,
      i % 2 ? 0xc37921 : 0xe9a332,
    ]);
  }
  rig.tube(tarsus, ankle, 8);
  rig.oval(foot.pivot, [0.032, 0.018, 0.037], talonGold, foot, front, up, 9, 6);

  for (let i = 0; i < 4; i++) {
    const back = i === 3;
    const a = back ? -2.95 : (i - 1) * 0.62;
    const len = back ? 0.066 : i === 1 ? 0.113 : 0.092;
    const point = (r, h) => v(x + side * r * Math.sin(a), -0.267 + h, 0.135 + r * Math.cos(a));
    const toe = [[point(0.01, 0), 0.015, talonGold]];
    for (let j = 0; j < 11; j++) {
      const t = 0.25 + 0.064 * j;
      toe.push([
        point(len * t, 0.005 + Math.sin(t * 3 * PI) * 0.003),
        0.0125 - 0.002 * t + 0.0012 * (j % 2),
        j % 2 ? 0xf7b02f : 0xc57920,
      ]);
    }
    toe.push(
      [point(len - 0.004, 0.005), 0.012, 0xd98820],
      [point(len + 0.002, 0.005), 0.011, 0x63442a],
      [point(len + 0.009, 0.003), 0.01, 0x382820],
      [point(len + 0.017, -0.002), 0.009, 0x231c1a],
      [point(len + 0.022, -0.01), 0.008, ink],
      [point(len + 0.025, -0.02), 0.006, ink],
      [point(len + 0.024, -0.029), 0.005, ink],
      [point(len + 0.018, -0.043), 0.003, 0x473325],
      [point(len + 0.006, -0.054), 0.0005, 0x54402d]
    );
    rig.tube(toe, foot, 8);
    rig.oval(
      point(len * 0.76, -0.003),
      [0.011, 0.009, 0.018],
      0xc98025,
      foot,
      v(side * Math.sin(a), 0, Math.cos(a)),
      up,
      8,
      5
    );
  }
  return { hip, ankle, foot, side };
}

export function createHawk() {
  const rig = new Animal('hawk');
  const body = rig.joint(null, 'Body', 0, 0, 0);
  const head = rig.joint(body, 'Neck', 0, 0.068, 0.224);
  hawkBody(rig, body, head);
  const { jaw, lids } = hawkFace(rig, head);
  const tail = hawkTail(rig, body);
  const wings = [],
    legs = [];
  for (const side of [-1, 1]) {
    wings.push(hawkWing(rig, body, side));
    legs.push(hawkLeg(rig, body, side));
  }
  const hawk = rig.finish(2);
  let phase = 0;
  hawk.update = ({ dt, time: t, speed, alert, attack, turn, distance }) => {
    rig.adapt(distance);
    phase = (phase + dt * TAU * (2.12 + 0.037 * speed)) % TAU;
    const dive = ease(11, 23, speed);
    const effort = (1 - 0.89 * dive) * (1 - 0.76 * attack) * ease(-0.29, 0.13, Math.sin(t * 1.22 - 0.41));
    const wave = Math.sin(phase);
    body.position.y = -0.048 * effort * wave + 0.018 * Math.sin(t * 2.4);
    body.rotation.x = 0.035 * effort * Math.sin(phase - 1.34) - 0.105 * attack;
    body.rotation.z = -0.04 * turn;
    head.rotation.x = 0.17 + 0.25 * alert - 0.18 * attack + 0.052 * Math.sin(1.7 * t);
    head.rotation.y = Math.sin(1.45 * t) * (1 - alert) * 0.48 + 0.22 * turn;
    head.rotation.z = 0.43 * turn;
    jaw.rotation.x = -0.019 + attack * 0.173;
    for (const lid of lids) lid.scale.y = 1 - 0.9 * Math.max(0, Math.sin(1.28 * t)) ** 360;
    tail.rotation.x = 0.05 * Math.sin(t * 2.32) - 0.115 * effort * wave - 0.27 * attack;
    tail.rotation.z = turn * 0.35;
    tail.scale.x = 1 - 0.38 * dive + 0.27 * attack;

    // Shoulder drives the stroke. The elbow, carpals and flexible outer
    // primaries follow with increasing delay, then fan out for a strike.
    for (const { side, arm, elbow, wrist, tip } of wings) {
      const dihedral = 0.069 + 0.032 * Math.sin(2.1 * t + side * 0.56) + turn * side * 0.13;
      const armAngle = dihedral + 0.54 * effort * wave + 0.46 * attack;
      const foreAngle = dihedral * 0.41 + 0.7 * effort * Math.sin(phase - 0.68) + 0.32 * attack;
      const fingerAngle = -0.018 + 0.95 * effort * Math.sin(phase - 1.27) + 0.16 * attack;
      arm.rotation.z = side * armAngle;
      elbow.rotation.z = side * (foreAngle - armAngle);
      wrist.rotation.z = side * (fingerAngle - foreAngle);
      tip.rotation.z = side * (0.046 * Math.sin(t * 3.6) - 0.31 * effort * Math.cos(phase - 0.93));
      arm.rotation.y = side * (0.113 * dive + 0.08 * attack);
      elbow.rotation.y = side * (0.11 * effort * wave + 0.09 * dive);
      wrist.rotation.y = side * (0.2 * dive + 0.25 * effort * Math.max(0, Math.cos(phase)));
      wrist.rotation.x = -0.13 * effort * Math.cos(phase);
    }
    const reach = ease(0.08, 0.93, attack);
    for (const { side, hip, ankle, foot } of legs) {
      hip.rotation.x = mix(1.46, -0.44, reach);
      hip.rotation.z = side * reach * 0.28;
      ankle.rotation.x = mix(0.61, -0.285, reach);
      foot.rotation.x = mix(1.31, 0.51, reach);
      foot.scale.z = mix(0.64, 1, reach);
      foot.rotation.y = side * 0.18 * reach;
    }
  };
  return hawk;
}
