import * as THREE from '../vendor/three.module.min.js';

// The builders work in local meters. Parts sharing a material and pivot are
// packed into one indexed buffer, including all the joinery and foliage.
const PI = Math.PI,
  TAU = 2 * PI,
  { sin, cos, hypot, abs, min, max } = Math;
const both = [-1, 1];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const lerp = (a, b, k) => add(a, mul(sub(b, a), k));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => hypot(...a);
const unit = (a) => mul(a, 1 / (len(a) || 1));
const Y = [0, 1, 0],
  Z = [0, 0, 1];
const white = [1, 1, 1],
  oak = [1.32, 0.88, 0.55],
  cedar = [1.83, 1.08, 0.57];
const ash = [1.83, 1.72, 1.45],
  walnut = [0.57, 0.39, 0.27],
  pine = [0.19, 0.44, 0.34];
const stone = [0.8, 0.96, 1.18],
  iron = [0.16, 0.2, 0.24],
  brass = [2.4, 1.7, 0.58];
const grain = [0.79, 0.59, 0.35],
  cream = [3.7, 3.8, 3.37],
  red = [1.25, 0.18, 0.075];
const leaf = [0.16, 0.29, 0.042];

function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}

function endGrain() {
  const size = 128,
    bytes = new Uint8Array(size * size * 4),
    rand = random(73);
  for (let y = 0, i = 0; y < size; ++y) {
    for (let x = 0; x < size; ++x) {
      const px = x - 61,
        py = y - 67,
        a = Math.atan2(py, px);
      const r = hypot(px, py) * (0.981 + 0.012 * sin(3 * a) + 0.008 * cos(11 * a));
      const cracks = abs(cos(a * 3 + sin(r) * 0.025));
      const ring = sin(r * 1.1 + 0.6 * sin(r * 0.45) + cos(a * 5) * 0.11 + 0.2 * rand());
      let v = 167 + 28 * rand() - 61 * Math.pow(abs(ring), 8) + 6 * cos(122 * a);
      if (cracks < 0.03 && r > 20 + 14 * cos(4 * a)) v *= 0.45;
      if (hypot(x - 64, y - 64) > 60 + sin(7 * a)) v *= 0.4;
      bytes[i++] = v;
      bytes[i++] = v * 0.94;
      bytes[i++] = v * 0.86;
      bytes[i++] = 255;
    }
  }
  const map = new THREE.DataTexture(bytes, size, size);
  map.generateMipmaps = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

// A small panorama gives the many panes a moving sky and treeline reflection
// without rendering a reflection pass for each window.
function forestReflection() {
  const w = 1024,
    h = 256,
    data = new Uint8Array(w * h * 4);
  const rand = random(32);
  for (let y = 0; y < h; ++y) {
    for (let x = 0; x < w; ++x) {
      const i = (y * w + x) * 4;
      const f = y > 121 ? 1 - (y - 121) * 0.0053 : 0.28 + rand() * 0.13;
      data[i] = f * 151;
      data[i + 1] = f * 193;
      data[i + 2] = f * 219;
      data[i + 3] = 255;
    }
  }
  for (let i = 0; i < 181; ++i) {
    const x = Math.floor(rand() * w),
      peak = 145 + Math.floor(rand() * 69);
    const hue = 1 - i / 255;
    for (let y = peak; y > 89; --y) {
      const width = (peak - y) * (0.16 + 0.064 * cos(y * 0.71) + 0.05 * rand());
      for (let off = -Math.floor(width); off <= width; ++off) {
        const index = (y * w + ((x + off + w) % w)) * 4;
        const f = hue * (0.69 + 0.45 * rand());
        data[index] = f * 81;
        data[index + 1] = f * 113;
        data[index + 2] = f * 114;
      }
    }
  }
  const map = new THREE.DataTexture(data, w, h);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

function ivyMap() {
  const n = 128,
    pixels = new Uint8Array(n * n * 4),
    rand = random(759);
  for (let y = 0, i = 0; y < n; ++y) {
    const t = y / n;
    const width =
      min(1, Math.sqrt(t * 5.2)) *
      (1 - t ** 1.34) *
      (0.87 + 0.11 * cos(t * 18 + 1.5) + 0.086 * cos(7 * t - 1.6));
    for (let x = 0; x < n; ++x) {
      const u = abs((x * 2) / n - 1);
      const vein = u < 0.019 * (1 - t) || abs(sin(19 * t - 6.7 * u - 0.74)) < 0.051;
      const visible = width + 0.032 * (rand() - 0.5) > u;
      const v = 179 + 23 * rand() + 19 * sin(t * 16 - u * 7) + 17 * (1 - u) + (vein ? 31 : 0);
      pixels[i++] = min(255, v * 0.98);
      pixels[i++] = min(255, v);
      pixels[i++] = min(255, v * 0.82);
      pixels[i++] = visible ? 255 : 0;
    }
  }
  const map = new THREE.DataTexture(pixels, n, n);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

function materials() {
  const pending = [],
    cache = new Map(),
    textures = new Map();
  function load(name, normal) {
    if (typeof document === 'undefined') return null;
    const key = name + (normal ? '-n' : '');
    if (textures.has(key)) return textures.get(key);
    const url = new URL('../art/landmark-' + key + '.webp', import.meta.url);
    let resolve;
    pending.push(
      new Promise((done) => {
        resolve = done;
      })
    );
    const tex = new THREE.TextureLoader().load(
      url.href,
      () => resolve(),
      undefined,
      () => resolve()
    );
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    if (!normal) tex.colorSpace = THREE.SRGBColorSpace;
    textures.set(key, tex);
    return tex;
  }

  function get(name) {
    if (cache.has(name)) return cache.get(name);
    let material;
    const props = { vertexColors: true };
    if (name === 'pane') {
      props.map = forestReflection();
      textures.set(name, props.map);
      material = new THREE.MeshBasicMaterial(props);
      material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying vec3 vRay;\n' +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            `#include <project_vertex>
          vec3 n = normalize(mat3(modelMatrix) * normal);
          vRay = reflect((modelMatrix * vec4(position,1.)).xyz-cameraPosition,n);`
          );
        shader.fragmentShader =
          'varying vec3 vRay;\n' +
          shader.fragmentShader.replace(
            '#include <map_fragment>',
            `vec3 r = normalize(vRay);
          vec3 refl = texture2D(map,vec2(atan(r.x,r.z)*0.159155,r.y*.5+.5)).rgb;
          vec2 b = vMapUv*(1.0-vMapUv);
          float border = smoothstep(0.0,0.12,min(b.x,b.y));
          diffuseColor.rgb *= refl*.44 + vec3(.04,.032,.02) * (1.1-border*.87);`
          );
      };
    } else if (name === 'light' || name === 'spray') {
      if (name === 'spray') Object.assign(props, { transparent: true, opacity: 0.66, depthWrite: false });
      material = new THREE.MeshBasicMaterial(props);
    } else {
      if (name === 'end') {
        props.map = endGrain();
        textures.set(name, props.map);
      } else if (name === 'ivy' || name === 'leaf') {
        if (name === 'ivy') {
          props.map = ivyMap();
          props.alphaTest = 0.38;
          textures.set(name, props.map);
        }
        props.side = THREE.DoubleSide;
        props.emissive = 0x141607;
      } else if (name !== 'plain') {
        const image = name === 'metal' ? 'grit' : name;
        props.map = load(image, false);
        if (image !== 'grit') {
          props.normalMap = load(image, true);
          const strength = image === 'timber' ? 1.15 : 0.74;
          props.normalScale = new THREE.Vector2(strength, strength);
        }
      }
      material =
        name === 'metal'
          ? new THREE.MeshPhongMaterial({ ...props, shininess: 27, specular: 0x404039 })
          : new THREE.MeshLambertMaterial(props);
    }
    cache.set(name, material);
    return material;
  }
  function dispose() {
    cache.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    cache.clear();
    textures.clear();
  }
  return { get, dispose, pending };
}

class Batch {
  pos = [];
  uv = [];
  rgb = [];
  normal = [];
  indices = [];

  face(points, color, uv, shades, normals) {
    const i = this.pos.length / 3,
      a = points[0];
    const n = normals ? null : unit(cross(sub(points[1], a), sub(points[2], a)));
    for (let j = 0; j < points.length; ++j) {
      this.pos.push(...points[j]);
      this.uv.push(...uv[j]);
      this.rgb.push(...(shades ? mul(color, shades[j]) : color));
      this.normal.push(...(normals ? normals[j] : n));
      if (j >= 2) this.indices.push(i, i + j - 1, i + j);
    }
  }

  finish(material) {
    const g = new THREE.BufferGeometry();
    for (const [k, v, n] of [
      ['position', this.pos, 3],
      ['uv', this.uv, 2],
      ['normal', this.normal, 3],
      ['color', this.rgb, 3],
    ]) {
      g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
    }
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = !material.isMeshBasicMaterial;
    mesh.receiveShadow = !material.isMeshBasicMaterial;
    return mesh;
  }
}

const uvRect = (w, h, u = 0, v = 0) => [
  [u, v],
  [u + w, v],
  [u + w, v + h],
  [u, v + h],
];
const one = uvRect(1, 1);

class Builder {
  object = new THREE.Group();
  center = [0, 0, 0];
  angle = 0;
  parts = new Map();
  colliders = [];

  constructor(kind, seed) {
    this.object.name = kind;
    this.pivot = this.object;
    this.rand = random(seed);
  }

  vary(c, r = 0.17) {
    return mul(c, 1 + (this.rand() * 2 - 1) * r);
  }
  range(a, b) {
    return a + (b - a) * this.rand();
  }
  hit(x, z, w, d, bottom, top, slope = 0) {
    // Physics steps across level boxes. A paw can rest partway across
    // one, so keep the visible surface's rise along the local X axis.
    this.colliders.push({ x, z, w, d, bottom, top, slope });
  }

  rotate([x, y, z]) {
    const a = this.angle;
    return [cos(a) * x + sin(a) * z, y, cos(a) * z - sin(a) * x];
  }

  at(p, a, fn) {
    const old = this.center,
      before = this.angle;
    this.center = add(old, this.rotate(p));
    this.angle = before + a;
    fn();
    this.center = old;
    this.angle = before;
  }

  moving(name, p, fn) {
    const group = new THREE.Group();
    group.name = name;
    group.position.set(...p);
    this.object.add(group);
    this.pivot = group;
    fn();
    this.pivot = this.object;
    return group;
  }

  face(m, p, c, uv = one, shade, normals) {
    let batches = this.parts.get(this.pivot);
    if (!batches) this.parts.set(this.pivot, (batches = new Map()));
    let batch = batches.get(m);
    if (!batch) batches.set(m, (batch = new Batch()));
    const pts = p.map((v) => add(this.center, this.rotate(v)));
    batch.face(pts, c, uv, shade, normals && normals.map((n) => this.rotate(n)));
  }

  // Extrude a polygon around a centerline. Grain runs along the beam and
  // cut ends of logs get their own end-grain UVs.
  shaft(a, b, profile, c, m, opts = {}) {
    const delta = sub(b, a),
      length = len(delta),
      y = unit(delta);
    const x = opts.x || unit(cross(y, abs(y[2]) < 0.9 ? Z : [0, -Math.sign(y[2]), 0]));
    const z = cross(x, y);
    const span = opts.taper || 1,
      n = profile.length;
    const vec = profile.map(([px, pz]) => add(mul(x, px), mul(z, pz)));
    const bot = vec.map((v) => add(a, v)),
      top = vec.map((v) => add(b, mul(v, span)));
    const scale = opts.scale || (m === 'timber' ? 1.45 : 0.68);
    const u = this.rand(),
      v = this.rand();
    let perimeter = 0;
    const norm = opts.round && vec.map(unit);
    for (let i = 0; i < n; ++i) {
      const j = (i + 1) % n,
        edge = len(sub(vec[i], vec[j]));
      const uv = uvRect((edge / scale) * 1.35, length / scale, u + perimeter, v);
      perimeter += (edge / scale) * 1.35;
      this.face(
        m,
        [bot[i], bot[j], top[j], top[i]],
        c,
        uv,
        opts.shade,
        norm && [norm[i], norm[j], norm[j], norm[i]]
      );
    }
    if (!opts.open) {
      const radius = opts.end ? max(...vec.map(len)) * 2 : scale;
      const uv = profile.map(([x, z]) => [0.5 + x / radius, 0.5 + z / radius]);
      this.face(opts.end ? 'end' : m, top, opts.end || c, uv);
      this.face(opts.end ? 'end' : m, bot.reverse(), opts.end || c, uv.reverse());
    }
  }

  beam(a, b, w, d, c = oak, bevel = 0, m = 'timber', opts = {}) {
    const x = w / 2,
      z = d / 2,
      e = min(x * 0.7, z * 0.7, bevel);
    const profile = e
      ? [
          [-x + e, z],
          [x - e, z],
          [x, z - e],
          [x, -z + e],
          [x - e, -z],
          [-x + e, -z],
          [-x, -z + e],
          [-x, z - e],
        ]
      : [
          [-x, z],
          [x, z],
          [x, -z],
          [-x, -z],
        ];
    this.shaft(a, b, profile, c, m, opts);
  }

  log(a, b, r, c = oak, n = 10, m = 'timber', opts = {}) {
    const p = [];
    for (let i = 0; i < n; ++i) {
      const a = (i * TAU) / n;
      const radius = r * (opts.rough ? this.range(0.935, 1.045) : 1);
      p.push([sin(a) * radius, cos(a) * radius]);
    }
    this.shaft(a, b, p, c, m, { round: true, ...opts });
  }

  // Horizontal boards, posts and beams are specified by their extents.
  box(x, y, z, w, h, d, c = oak, m = 'timber', bevel = 0) {
    if (w >= h && w >= d) this.beam([x - w / 2, y, z], [x + w / 2, y, z], h, d, c, bevel, m);
    else if (d >= w && d >= h) this.beam([x, y, z - d / 2], [x, y, z + d / 2], w, h, c, bevel, m);
    else this.beam([x, y - h / 2, z], [x, y + h / 2, z], w, d, c, bevel, m);
  }

  wall(x, y, z, w, h, d, c = stone, m = 'stone', sz = 2.6, shade = [0.72, 0.72, 0.84, 0.84]) {
    const u = this.rand(),
      v = this.rand();
    const x0 = x - w / 2,
      x1 = x + w / 2,
      y0 = y - h / 2,
      y1 = y + h / 2,
      z0 = z - d / 2,
      z1 = z + d / 2;
    const p = [
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y0, z0],
      [x0, y0, z0],
    ];
    const q = p.map(([x, , z]) => [x, y1, z]);
    for (let i = 0; i < 4; ++i) {
      const j = (i + 1) % 4;
      this.face(m, [p[i], p[j], q[j], q[i]], c, uvRect((i % 2 ? d : w) / sz, h / sz, u, v), shade);
    }
    this.face(m, q, c, uvRect(w / sz, d / sz, u, v));
    this.face(m, p.reverse(), mul(c, 0.64), uvRect(w / sz, d / sz, u, v));
  }

  finish(update) {
    const { object, colliders } = this,
      mat = materials();
    // At a solid facade, the upper wall has to reject a glide before the
    // floor beneath it can be considered a landing surface.
    colliders.sort((a, b) => b.top - a.top);
    for (const [pivot, batches] of this.parts) {
      for (const [name, batch] of batches) {
        const mesh = batch.finish(mat.get(name));
        mesh.name = pivot.name + ' ' + name;
        pivot.add(mesh);
      }
    }
    this.parts.clear();
    const ready = Promise.all(mat.pending);
    function dispose() {
      object.removeFromParent();
      object.traverse((m) => m.geometry?.dispose());
      object.clear();
      mat.dispose();
    }
    return { object, colliders, ready, update, dispose };
  }
}

// Foliage is folded around the midrib. Vines stay on the local +Z surface.
function blade(b, base, tip, width, hue, roll = 0) {
  const d = unit(sub(tip, base));
  const across = abs(d[2]) > 0.92 ? unit(cross(d, Y)) : unit(cross(d, Z));
  const up = unit(cross(across, d));
  const side = mul(add(mul(across, cos(roll)), mul(up, sin(roll))), width * 0.5);
  const out = mul(up, width * 0.128);
  for (const sign of both) {
    const edge = sub(mul(side, sign), out);
    const a = sign > 0 ? base : tip,
      btm = sign > 0 ? tip : base;
    const uv = sign > 0 ? uvRect(0.5, 1, 0.5, 0) : uvRect(-0.5, -1, 0.5, 1);
    b.face(
      'ivy',
      [a, add(a, edge), add(btm, edge), btm],
      mul(hue, 1.46),
      uv,
      sign > 0 ? [0.61, 0.64, 1.23, 1] : [1, 1.23, 0.64, 0.61]
    );
  }
}

function vine(b, x, y, z, length, hue = leaf) {
  let a = [x, y, z];
  const count = Math.ceil(length / 0.088);
  for (let i = 0; i < count; ++i) {
    const u = (i + 1) / count;
    const c = [
      x + 0.13 * sin(i * 0.27) * u + b.range(-0.025, 0.025),
      y - length * u,
      z + b.range(-0.01, 0.04),
    ];
    const edge = [0.008, 0, 0];
    b.face('leaf', [a, add(a, edge), add(c, edge), c], mul(leaf, 0.32));
    const s = i % 2 ? 1 : -1;
    const r = (1 - u * 0.58) * b.range(0.7, 1.15);
    blade(
      b,
      a,
      add(a, [s * r * 0.143, -0.115 * r, 0.059 * r]),
      0.142 * r,
      b.vary(hue, 0.43),
      b.range(-0.34, 0.7)
    );
    if (b.rand() > 0.3)
      blade(b, c, add(c, [-s * r * 0.092, -0.088 * r, 0.096 * r]), 0.097 * r, b.vary(hue, 0.45), -0.3);
    a = c;
  }
}

function flowers(b, x, y, z, w, count) {
  const petal = [
    [0.99, 0.53, 0.086],
    [0.84, 0.12, 0.052],
    [1, 0.96, 0.78],
    [0.71, 0.075, 0.025],
  ];
  for (let i = 0; i < count; ++i) {
    const root = [x + w * b.range(-0.49, 0.49), y, z + b.range(-0.041, 0.041)];
    const flower = add(root, [b.range(-0.065, 0.065), b.range(0.16, 0.33), b.range(-0.06, 0.08)]);
    b.log(root, flower, 0.004, mul(leaf, 0.72), 3, 'plain', { open: true });
    for (let j = 0; j < 5; ++j) {
      const t = b.rand() * TAU;
      const a = lerp(root, flower, j * 0.12);
      blade(
        b,
        a,
        add(a, [cos(t) * 0.12, b.range(0.013, 0.18), sin(t) * 0.13]),
        b.range(0.05, 0.095),
        b.vary(leaf, 0.55),
        j * 0.34
      );
    }
    const hue = petal[Math.floor(b.rand() * petal.length)];
    const r = b.range(0.033, 0.066);
    for (let j = 0; j < 7; ++j) {
      const a = (j * TAU) / 7;
      const tip = [cos(a) * r, sin(a) * r * 0.77, -sin(a) * r * 0.57];
      const side = [-sin(a) * r * 0.4, cos(a) * r * 0.31, -cos(a) * r * 0.23];
      const center = add(flower, mul(tip, 0.74));
      b.face(
        'leaf',
        [flower, sub(center, side), add(flower, tip), add(center, side)],
        hue,
        one,
        [0.48, 0.93, 1.36, 1]
      );
    }
    b.log(flower, add(flower, [0, 0.012, 0.014]), r * 0.31, [0.97, 0.47, 0.035], 5, 'plain');
  }
}

function planter(b, x, y, z, w) {
  for (const s of both) {
    b.box(x + s * (w / 2 - 0.022), y, z, 0.047, 0.21, 0.33, b.vary(cedar), 'timber', 0.007);
    b.box(x + s * w * 0.31, y - 0.119, z, 0.059, 0.053, 0.4, iron, 'metal');
    b.beam(
      [x + s * w * 0.31, y - 0.295, z - 0.19],
      [x + s * w * 0.31, y - 0.116, z + 0.13],
      0.033,
      0.046,
      iron,
      0,
      'metal'
    );
  }
  for (let i = 0; i < 2; ++i)
    b.box(x, y - 0.05 + i * 0.1, z + 0.165, w, 0.098, 0.042, b.vary(cedar), 'timber', 0.007);
  b.box(x, y + 0.045, z, w - 0.058, 0.052, 0.31, [0.15, 0.12, 0.087], 'grit');
  flowers(b, x, y + 0.066, z, w, 15);
  for (let i = 0; i < 3; ++i) vine(b, x + b.range(-0.45, 0.45) * w, y + 0.12, z + 0.21, b.range(0.25, 0.55));
}

function lantern(b, x, y, z) {
  b.box(x, y, z, 0.096, 0.37, 0.09, iron, 'metal');
  b.box(x, y + 0.235, z + 0.14, 0.042, 0.044, 0.39, iron, 'metal');
  b.log([x, y + 0.24, z + 0.25], [x, y + 0.13, z + 0.25], 0.016, iron, 8, 'metal');
  b.log([x, y + 0.119, z + 0.25], [x, y + 0.193, z + 0.25], 0.161, iron, 6, 'metal', {
    taper: 0.33,
    round: false,
  });
  b.log([x, y - 0.137, z + 0.25], [x, y + 0.125, z + 0.25], 0.115, [1.27, 0.64, 0.18], 6, 'light', {
    round: false,
  });
  for (let i = 0; i < 6; ++i) {
    const dx = 0.117 * sin((i * PI) / 3),
      dz = 0.117 * cos((i * PI) / 3);
    b.box(x + dx, y, z + 0.25 + dz, 0.013, 0.284, 0.013, iron, 'metal');
  }
  b.log([x, y - 0.171, z + 0.25], [x, y - 0.132, z + 0.25], 0.134, iron, 6, 'metal', { round: false });
}

function glass(b, x, y, z, w, h, cols, rows, trim, tint = white) {
  const left = x - w / 2,
    bottom = y - h / 2,
    right = x + w / 2;
  for (let i = 0; i < cols; ++i) {
    const l = left + (w * i) / cols,
      r = left + (w * (i + 1)) / cols;
    for (let j = 0; j < rows; ++j) {
      const low = bottom + (h * j) / rows,
        high = bottom + (h * (j + 1)) / rows;
      b.face(
        'pane',
        [
          [l, low, z],
          [r, low, z],
          [r, high, z],
          [l, high, z],
        ],
        b.vary(tint, 0.21),
        one,
        [0.87, 0.87, 1, 1]
      );
    }
    const border = i === 0 ? 0.076 : 0.036;
    b.box(l, y, z + 0.013, border, h + 0.058, 0.062, trim);
  }
  b.box(right, y, z + 0.013, 0.076, h + 0.058, 0.062, trim);
  for (let i = 0; i <= rows; ++i) {
    b.box(x, bottom + (h * i) / rows, z + 0.014, w + 0.03, i === 0 || i === rows ? 0.07 : 0.035, 0.064, trim);
  }
}

function windowFrame(
  b,
  x,
  y,
  z,
  w,
  h,
  { shutters = false, tint = white, box = false, trim = cream, frame = walnut } = {}
) {
  b.box(x, y, z, w + 0.27, h + 0.24, 0.08, mul(walnut, 0.33));
  glass(b, x, y, z + 0.05, w, h, w > 1.17 ? 3 : 2, h > 1.2 ? 3 : 2, trim, tint);
  b.box(x, y + h / 2 + 0.116, z + 0.088, w + 0.49, 0.116, 0.24, frame, 'timber', 0.014);
  b.box(x, y + h / 2 + 0.186, z + 0.114, w + 0.56, 0.049, 0.305, mul(frame, 1.45), 'timber', 0.009);
  b.box(x, y - h / 2 - 0.095, z + 0.104, w + 0.435, 0.125, 0.32, frame, 'timber', 0.013);
  for (const s of both) {
    b.box(x + s * (w / 2 + 0.092), y, z + 0.081, 0.121, h + 0.108, 0.127, frame, 'timber', 0.01);
    if (!shutters) continue;
    const cx = x + s * (w * 0.73 + 0.19);
    const width = w * 0.422;
    b.box(cx, y, z + 0.01, width, h + 0.091, 0.055, mul(shutters, 0.32));
    for (let j = 0; j < 4; ++j) {
      b.box(
        cx + ((j - 1.5) * width) / 4,
        y,
        z + 0.061,
        width / 4 - 0.006,
        h + 0.065,
        0.066,
        b.vary(shutters)
      );
    }
    for (const sign of both) {
      b.box(cx, y + sign * h * 0.31, z + 0.104, width + 0.015, 0.086, 0.036, mul(shutters, 1.11));
      b.box(cx - s * width * 0.33, y + sign * h * 0.31, z + 0.13, width * 0.39, 0.047, 0.024, iron, 'metal');
    }
  }
  if (box) planter(b, x, y - h / 2 - 0.167, z + 0.327, w + 0.24);
}

function door(b, x, y, z, w, h, paint, glazed = false) {
  b.box(x, y + h / 2, z, w + 0.29, h + 0.21, 0.121, mul(walnut, 0.3));
  for (let i = 0; i < 7; ++i) {
    b.box(
      x + ((i - 3) * w) / 7,
      y + h / 2,
      z + 0.076,
      w / 7 - 0.005,
      h,
      0.071,
      b.vary(paint, 0.11),
      'timber',
      0.005
    );
  }
  if (glazed) glass(b, x, y + h * 0.68, z + 0.12, w * 0.66, h * 0.364, 2, 2, ash);
  for (const s of both) {
    b.box(
      x + s * (w / 2 + 0.079),
      y + h / 2,
      z + 0.099,
      0.155,
      h + 0.132,
      0.197,
      mul(oak, 0.83),
      'timber',
      0.014
    );
    b.box(
      x + s * w * 0.434,
      y + h / 2,
      z + 0.134,
      w * 0.112,
      h - 0.04,
      0.055,
      mul(paint, 0.91),
      'timber',
      0.006
    );
    const level = y + h * (s > 0 ? 0.9 : 0.1);
    b.box(x, level, z + 0.137, w - 0.091, 0.119, 0.052, mul(paint, 0.98));
    b.box(x - w * 0.305, level, z + 0.176, w * 0.446, 0.054, 0.027, iron, 'metal');
    b.log(
      [x - w / 2, level - 0.057, z + 0.179],
      [x - w / 2, level + 0.057, z + 0.179],
      0.025,
      iron,
      7,
      'metal'
    );
  }
  b.box(x, y + h + 0.083, z + 0.113, w + 0.495, 0.193, 0.24, mul(oak, 0.86), 'timber', 0.018);
  b.box(x, y + 0.022, z + 0.08, w + 0.07, 0.054, 0.263, ash);
  b.box(x + w * 0.388, y + h * 0.443, z + 0.17, 0.075, 0.221, 0.025, iron, 'metal');
  b.log(
    [x + w * 0.388, y + h * 0.443, z + 0.189],
    [x + w * 0.388, y + h * 0.443, z + 0.27],
    0.039,
    brass,
    9,
    'metal'
  );
}

function barrel(b, x, y, z, h = 0.99, r = 0.36) {
  const profile = [
    [0, 0.88],
    [0.22, 0.96],
    [0.51, 1],
    [0.79, 0.96],
    [1, 0.88],
  ];
  const n = 18;
  for (let i = 0; i < n; ++i) {
    const a = (TAU * (i + 0.014)) / n,
      d = (TAU * (i + 0.986)) / n;
    const p = (angle, j) => [
      x + r * profile[j][1] * sin(angle),
      y + h * profile[j][0],
      z + r * profile[j][1] * cos(angle),
    ];
    const color = b.vary(oak, 0.24);
    for (let j = 1; j < profile.length; ++j) {
      b.face(
        'timber',
        [p(a, j - 1), p(d, j - 1), p(d, j), p(a, j)],
        color,
        uvRect(0.119, profile[j][0] - profile[j - 1][0], i * 0.129, profile[j - 1][0])
      );
    }
  }
  b.log([x, y, z], [x, y + h - 0.032, z], r * 0.871, mul(oak, 0.51), n);
  for (const t of [0.042, 0.245, 0.759, 0.95]) {
    const rr = t < 0.1 || t > 0.9 ? 0.91 : 0.98;
    b.log([x, y + h * (t - 0.024), z], [x, y + h * (t + 0.024), z], r * rr, iron, n, 'metal', { open: true });
  }
  for (let i = -3; i <= 3; ++i) {
    b.box(
      x,
      y + h - 0.025,
      z + i * r * 0.24,
      1.68 * r * Math.sqrt(1 - (i * 0.292) ** 2),
      0.027,
      0.235 * r,
      b.vary(oak)
    );
  }
  b.log([x + r * 0.41, y + h - 0.018, z], [x + r * 0.41, y + h + 0.003, z], r * 0.1, walnut, 8);
}

// Local +X is down the roof slope. The large terracotta tiles have actual
// steps. Narrow slate courses use mipmapped relief to avoid subpixel stripes
// when seen from ground level without multisampling.
function pitchRoof(b, span, drop, depth, m, c, fascia) {
  const materialWidth = m === 'slate' ? 3.45 : 2.68;
  const courses = m === 'slate' ? 25 : 8;
  const n = Math.ceil((hypot(span, drop) * courses) / materialWidth);
  const z = depth / 2;
  const p = (t, d, off = 0) => [span * t, -drop * t + off, d];
  if (m === 'slate') {
    b.face(m, [p(1, z), p(1, -z), p(0, -z), p(0, z)], c, uvRect(depth / materialWidth, n / courses));
  } else {
    for (let j = 0; j < n; ++j) {
      const u = j / n,
        v = (j + 1) / n,
        lip = 0.031;
      b.face(
        m,
        [p(v, z, lip), p(v, -z, lip), p(u, -z), p(u, z)],
        b.vary(c, 0.064),
        uvRect(depth / materialWidth, 1 / courses, 0, -(j + 1) / courses)
      );
      b.face(
        m,
        [p(v, z), p(v, -z), p(v, -z, lip), p(v, z, lip)],
        mul(c, 0.671),
        uvRect(depth / materialWidth, 0.013, 0, -(j + 1) / courses)
      );
    }
  }
  b.face(
    'timber',
    [p(0, z, -0.052), p(0, -z, -0.052), p(1, -z, -0.052), p(1, z, -0.052)],
    mul(fascia, 0.35),
    uvRect(depth * 0.65, span * 0.68)
  );
  b.box(span - 0.038, -drop - 0.054, 0, 0.117, 0.186, depth + 0.193, fascia, 'timber', 0.014);
  for (const s of both) {
    b.beam(p(0, s * z, -0.071), p(1.015, s * z, -0.071), 0.19, 0.136, fascia, 0.013);
    b.beam(p(0, s * z, 0.041), p(1.016, s * z, 0.041), 0.045, 0.17, mul(fascia, 1.3), 0.007);
  }
  for (let i = 0; i <= Math.floor(depth / 0.62); ++i) {
    const d = (i / Math.floor(depth / 0.62) - 0.5) * (depth - 0.58);
    b.beam(p(0.73, d, -0.132), p(0.99, d, -0.132), 0.151, 0.109, mul(fascia, 0.75));
  }
}

function gableRoof(b, peak, half, drop, depth, m, c, trim) {
  for (const a of [0, PI]) b.at([0, peak, 0], a, () => pitchRoof(b, half, drop, depth, m, c, trim));
  b.log(
    [0, peak, -depth / 2 - 0.077],
    [0, peak, depth / 2 + 0.077],
    0.114,
    m === 'slate' ? [0.68, 0.73, 0.81] : white,
    10,
    m
  );
  const n = Math.floor(depth / 0.37);
  for (let i = 0; i <= n; ++i) {
    const z = depth * (i / n - 0.5);
    b.log([0, peak, z - 0.018], [0, peak, z + 0.018], 0.126, mul(c, 0.7), 10, m, { open: true });
  }
}

function chimney(b, x, z, base, top, w) {
  b.wall(x, (base + top) / 2, z, w, top - base, w * 0.86, stone, 'stone', 2.24, [0.71, 0.71, 1, 1]);
  b.wall(x, top - 0.24, z, w + 0.12, 0.153, w * 0.86 + 0.13, mul(stone, 0.84), 'grit', 0.84);
  b.wall(x, top - 0.092, z, w + 0.213, 0.115, w * 0.86 + 0.214, mul(stone, 1.12), 'grit', 0.92);
  b.log([x, top - 0.11, z], [x, top + 0.176, z], w * 0.278, [0.83, 0.41, 0.19], 14, 'grit', { taper: 0.81 });
  b.log([x, top + 0.169, z], [x, top + 0.191, z], w * 0.194, [0.012, 0.011, 0.01], 14, 'plain');
}

function roofHits(b, half, depth, peak, drop, wallDepth) {
  const count = Math.ceil(drop / 0.17);
  for (const s of both)
    for (let i = 0; i < count; ++i) {
      const t = (i + 0.5) / count;
      const top = peak - drop * t + 0.082;
      b.hit(s * half * t, 0, half / count, depth, top - 0.31, top, (-s * drop) / half);
    }
  b.hit(0, 0, 0.24, depth + 0.13, peak - 0.22, peak + 0.116);
  // Fill the gable independently so a glide into the facade cannot
  // strand the player inside the attic. Leave the eaves open underneath.
  for (let i = 9; i >= 0; --i) {
    const t = 0.84 - i * 0.082;
    b.hit(0, 0, 2 * half * t, wallDepth, peak - drop * 0.89, peak - drop * t);
  }
}

function cabinGable(b, z) {
  b.box(0, 3.671, z, 7.08, 0.237, 0.256, oak, 'timber', 0.014);
  for (let i = -16; i <= 16; ++i) {
    const x = i * 0.226,
      height = 2.5 - abs(x) * 0.68;
    b.box(x, 3.718 + height / 2, z, 0.225, height, 0.121, b.vary(cedar, 0.23), 'timber', 0.005);
  }
  b.box(0, 4.987, z + 0.092, 0.215, 2.434, 0.15, oak, 'timber', 0.019);
  for (const s of both) {
    b.beam([s * 3.71, 3.62, z + 0.121], [0, 6.122, z + 0.121], 0.198, 0.25, oak, 0.016);
    b.beam([s * 0.87, 3.811, z + 0.113], [s * 2.013, 4.847, z + 0.113], 0.142, 0.133, mul(oak, 0.83), 0.012);
  }
  windowFrame(b, 0, 4.653, z + 0.208, 1.091, 1.076, {
    trim: ash,
    frame: mul(oak, 0.85),
    tint: [1.53, 1.3, 1.16],
  });
}

function woodpile(b) {
  b.box(0, 0.177, 0.253, 3.58, 0.193, 0.633, mul(oak, 0.61));
  for (const x of [-1.563, 0, 1.563]) b.box(x, 0.007, 0.277, 0.216, 0.247, 0.628, walnut, 'timber', 0.014);
  for (const s of both) {
    b.box(1.717 * s, 0.704, 0.24, 0.093, 1.13, 0.588, oak);
    b.beam([1.895 * s, -0.14, 0.443], [1.723 * s, 0.904, 0.443], 0.083, 0.095, oak);
  }
  for (let row = 0; row < 6; ++row) {
    for (let i = 0; i < 16 - (row % 2); ++i) {
      if (row === 5 && b.rand() < 0.35) continue;
      const x = (i - 7.5 + 0.5 * (row % 2)) * 0.205;
      const y = 0.38 + row * 0.175 + b.range(-0.008, 0.008);
      b.log(
        [x, y, 0.001],
        [x, y, b.range(0.49, 0.646)],
        b.range(0.084, 0.111),
        b.vary(walnut, 0.47),
        7,
        'timber',
        { rough: true, round: false, end: b.vary(grain, 0.48) }
      );
    }
  }
}

function porch(b) {
  b.wall(0, -0.116, 4.166, 7.41, 1.03, 1.98, mul(stone, 0.71), 'stone', 2.4);
  for (let i = 0; i < 10; ++i) {
    b.box(0, 0.457, 3.255 + i * 0.204, 7.51, 0.123, 0.201, b.vary(oak), 'timber', 0.006);
  }
  b.box(0, 0.381, 5.189, 7.47, 0.226, 0.143, mul(oak, 0.71), 'timber', 0.012);
  b.box(0, 0.027, 5.493, 2.139, 0.311, 0.817, mul(oak, 0.514), 'timber', 0.008);
  for (const [y, z] of [
    [0.173, 5.74],
    [0.346, 5.392],
  ]) {
    b.box(0, y - 0.09, z, 2.169, 0.175, 0.369, b.vary(oak), 'timber', 0.014);
    b.hit(0, z, 2.17, 0.359, 0, y);
  }
  b.hit(0, 4.191, 7.49, 2.054, 0, 0.518);

  b.at([0, 3.631, 3.036], -PI / 2, () =>
    pitchRoof(b, 2.469, 0.527, 7.516, 'slate', [0.49, 0.53, 0.56], walnut)
  );
  b.box(0, 3.041, 5.011, 7.45, 0.213, 0.231, oak, 'timber', 0.021);
  for (let i = 0; i < 4; ++i) {
    b.hit(0, 3.344 + i * 0.617, 7.516, 0.617, 2.965, 3.574 - i * 0.132);
  }
  for (const s of both) {
    for (const x of [1.207, 3.515]) {
      const px = x * s;
      b.box(px, 1.752, 5.018, 0.226, 2.517, 0.236, b.vary(oak), 'timber', 0.021);
      b.box(px, 0.655, 5.018, 0.27, 0.273, 0.284, mul(iron, 1.27), 'metal');
      b.box(px, 2.893, 5.018, 0.347, 0.16, 0.286, walnut, 'timber', 0.013);
      b.beam([px, 2.422, 5], [px + 0.651 * s * (x > 3 ? -1 : 1), 3.037, 5], 0.139, 0.14, oak, 0.01);
      b.beam([px, 2.393, 5], [px, 3.292, 4.231], 0.129, 0.151, oak, 0.01);
      b.hit(px, 5.02, 0.246, 0.246, 0.52, 3.018);
    }
    for (const h of [0.73, 1.379]) {
      b.box(s * 2.38, h, 5.015, 2.161, 0.111, 0.139, oak, 'timber', 0.014);
      b.box(s * 3.517, h, 4.096, 0.137, 0.111, 1.787, oak, 'timber', 0.014);
    }
    for (let i = 0; i < 8; ++i) {
      b.box(s * (1.46 + i * 0.259), 1.054, 5.016, 0.062, 0.589, 0.063, b.vary(oak));
      b.box(s * 3.516, 1.054, 3.356 + i * 0.211, 0.062, 0.589, 0.063, b.vary(oak));
    }
    b.hit(s * 2.391, 5.02, 2.252, 0.132, 0.52, 1.438);
    b.hit(s * 3.517, 4.096, 0.14, 1.788, 0.52, 1.438);
    planter(b, s * 2.37, 1.278, 5.239, 1.582);
  }
  barrel(b, -2.962, 0.518, 3.949, 0.884, 0.318);
  b.hit(-2.962, 3.949, 0.636, 0.636, 0.518, 1.402);
}

function cabin(b) {
  b.wall(0, -0.235, 0, 7.641, 1.487, 6.392, stone);
  b.box(0, 2.056, 0, 7.357, 3.091, 6.13, mul(oak, 0.176));
  for (let i = 0; i < 11; ++i) {
    const y = 0.677 + i * 0.281;
    for (const s of both) {
      const a = (i === 10 ? 3.62 : 3.917) + b.range(0, 0.176);
      const d = 3.336 + b.range(0, 0.13);
      const logTint = i === 10 || i === 0 ? mul(cedar, 0.6) : b.vary(cedar, 0.246);
      b.log([-a, y, s * 3.036], [a, y, s * 3.036], 0.17, logTint, 10, 'timber', {
        end: b.vary(grain),
        taper: b.range(0.945, 1.04),
      });
      b.log([s * 3.631, y + 0.07, -d], [s * 3.631, y + 0.07, d], 0.17, logTint, 10, 'timber', {
        end: b.vary(grain),
        taper: b.range(0.965, 1.05),
      });
    }
  }
  b.hit(0, 0, 7.595, 6.386, 0, 3.81);
  for (const a of [0, PI]) {
    b.at([0, 0, 0], a, () => {
      cabinGable(b, 3.039);
      for (const s of both) {
        windowFrame(b, s * 2.17, 2.075, 3.182, 1.11, 1.299, {
          shutters: pine,
          trim: cream,
          frame: mul(oak, 0.88),
        });
      }
    });
  }
  for (const s of both) {
    b.at([s * 3.787, 0, 0], (s * PI) / 2, () => {
      for (const sx of both)
        windowFrame(b, sx * 1.436, 2.167, 0, 1.25, 1.313, { shutters: pine, box: s < 0 });
      if (s > 0) woodpile(b);
    });
  }
  b.hit(4.095, 0, 0.621, 3.547, 0, 1.317);
  door(b, 0, 0.522, 3.174, 1.147, 2.211, red, true);
  for (const s of both) lantern(b, s * 0.967, 2.211, 3.211);
  gableRoof(b, 6.3, 4.35, 2.97, 7.492, 'slate', [0.557, 0.614, 0.65], walnut);
  roofHits(b, 4.35, 7.513, 6.3, 2.97, 6.413);
  chimney(b, -2.968, -1.34, 3.851, 6.874, 0.856);
  b.hit(-2.968, -1.34, 0.957, 0.842, 3.91, 7.055);
  porch(b);
  b.at([-3.803, 0, -2.824], -PI / 2, () => {
    b.log([0.018, 3.249, 0.14], [0.018, 0.681, 0.14], 0.067, mul(iron, 1.72), 10, 'metal');
    b.log([0.018, 0.734, 0.14], [0.018, 0.59, 0.312], 0.067, mul(iron, 1.72), 10, 'metal');
    barrel(b, 0.018, 0, 0.481, 0.589, 0.333);
  });
  for (const [x, z] of [
    [4.076, 1.923],
    [3.933, -1.947],
    [-3.974, 1.663],
    [-3.849, -2.11],
    [-1.237, 5.39],
    [2.65, 5.21],
  ]) {
    ferns(b, x, -0.036, z, 6);
  }
  return b.finish();
}

function birdhouse(b) {
  b.box(0, 0, 0, 0.363, 0.421, 0.38, cedar, 'timber', 0.021);
  b.face(
    'timber',
    [
      [-0.179, 0.205, 0.188],
      [0.179, 0.205, 0.188],
      [0, 0.417, 0.188],
    ],
    oak
  );
  b.face(
    'timber',
    [
      [0.179, 0.205, -0.188],
      [-0.179, 0.205, -0.188],
      [0, 0.417, -0.188],
    ],
    oak
  );
  for (const s of both) b.beam([0, 0.409, 0], [s * 0.251, 0.143, 0], 0.066, 0.524, red, 0.01);
  b.box(0, -0.198, 0.041, 0.44, 0.062, 0.5, oak);
  b.log([0, 0.072, 0.191], [0, 0.072, 0.2], 0.067, [0.013, 0.009, 0.006], 14, 'plain');
  b.log([0, -0.061, 0.161], [0, -0.061, 0.334], 0.015, ash, 7);
}

function fence(b) {
  const posts = [];
  for (let i = 0; i <= 6; ++i) {
    const x = (i - 3) * 2.11,
      z = i % 2 ? 0.391 : -0.391,
      top = b.range(1.106, 1.286);
    const post = [
      [x, 0, z],
      [x + b.range(-0.059, 0.059), top, z + b.range(-0.078, 0.078)],
    ];
    posts.push(post);
    b.beam([x, -0.593, z], post[1], 0.181, 0.217, b.vary(ash, 0.31), 0.019, 'timber', {
      taper: 0.78,
      shade: [0.28, 0.28, 1, 1],
    });
    b.hit(x, z, 0.202, 0.24, 0, top);
    if (i === 1) {
      b.log([x, 0.66, z - 0.138], [x, 1.88, z - 0.138], 0.073, oak, 8, 'timber', { rough: true });
      b.at([x, 1.954, z - 0.138], -0.37, () => birdhouse(b));
    }
  }
  for (let i = 0; i < 6; ++i) {
    for (let j = 0; j < 3; ++j) {
      const h = 0.29 + j * 0.329;
      const rail = (index, step) => {
        const [p, q] = posts[index];
        return add(lerp(p, q, h / q[1]), [step, b.range(-0.036, 0.036), i % 2 ? 0.149 : -0.149]);
      };
      const a = rail(i, -0.147),
        c = rail(i + 1, 0.176);
      b.beam(a, c, b.range(0.115, 0.157), 0.096, b.vary(ash, 0.32), b.range(0.016, 0.039), 'timber', {
        taper: b.range(0.8, 1.18),
      });
      for (const index of [i, i + 1]) {
        const p = lerp(a, c, index === i ? 0.071 : 0.93),
          dz = i % 2 ? 0.049 : -0.049;
        b.log(p, add(p, [0, 0, dz * 1.14]), 0.014, iron, 6, 'metal');
      }
    }
    const p = posts[i][0],
      q = posts[i + 1][0];
    for (let k = 0; k < 3; ++k) {
      const mid = lerp(p, q, (k + 0.5) / 3);
      b.hit(mid[0], mid[2] + (i % 2 ? 0.15 : -0.15), 0.701, 0.352, 0.136, 1.019);
    }
    if (i !== 2 && i !== 4) {
      const a = Math.atan2(p[2] - q[2], q[0] - p[0]);
      b.at(p, a, () => {
        for (let j = 0; j < 4; ++j)
          vine(b, b.range(0.234, 0.835), 1.025, i % 2 ? 0.21 : -0.094, b.range(0.207, 0.864));
      });
    }
  }
  return b.finish();
}

// Fire tower: the stairs and the opening in the catwalk share the same
// dimensions and heights as their colliders. Entry is on the west side.
const lookoutHeight = 11.25,
  stairRun = 3.36,
  landing = 1.06;

function towerFrame(b) {
  const size = (y) => 2.934 - y * 0.019;
  for (const sx of both)
    for (const sz of both) {
      const x = sx * size(0),
        z = sz * size(0);
      b.wall(x, -0.21, z, 0.629, 1.121, 0.629, mul(stone, 1.17), 'grit', 0.73, [0.36, 0.36, 1, 1]);
      b.wall(x, 0.35, z, 0.586, 0.104, 0.586, mul(stone, 0.91), 'grit', 0.71);
      b.beam(
        [x, 0.351, z],
        [sx * size(11), 11.161, sz * size(11)],
        0.357,
        0.357,
        b.vary(oak),
        0.022,
        'timber',
        { shade: [0.61, 0.61, 1, 1] }
      );
      b.box(x, 0.512, z, 0.417, 0.289, 0.416, iron, 'metal', 0.019);
      b.hit(sx * 2.821, sz * 2.821, 0.531, 0.531, 0, lookoutHeight);
    }
  for (let side = 0; side < 4; ++side) {
    b.at([0, 0, 0], (side * PI) / 2, () => {
      for (let level = 0; level < 3; ++level) {
        const lo = 0.57 + level * 3.455,
          hi = lo + 3.455;
        const radius = size(hi);
        b.box(0, hi, radius, radius * 2 + 0.617, 0.259, 0.226, oak, 'timber', 0.014);
        for (const s of both) {
          const offset = 0.255 + s * 0.066;
          b.beam(
            [s * size(lo), lo, size(lo) + offset],
            [-s * radius, hi, radius + offset],
            0.214,
            0.107,
            b.vary(cedar, 0.28),
            0.012
          );
          b.box(s * radius, hi, radius + 0.394, 0.341, 0.329, 0.037, mul(iron, 1.34), 'metal');
          for (const a of both)
            for (const v of both) {
              const x = s * radius + a * 0.114,
                y = hi + v * 0.112;
              b.log([x, y, radius + 0.404], [x, y, radius + 0.437], 0.027, mul(iron, 1.94), 6, 'metal', {
                round: false,
              });
            }
        }
        b.log([0, lo + 1.728, radius + 0.211], [0, lo + 1.728, radius + 0.421], 0.054, iron, 8, 'metal');
      }
    });
  }
}

function stairs(b) {
  const rise = lookoutHeight / 64,
    step = stairRun / 16;
  const rail = [0.746, 0.427, 0.214];
  for (let i = 0; i < 4; ++i) {
    const sign = i % 2 ? -1 : 1;
    const z = i % 2 ? 2.214 : 0.821;
    const y0 = (i * lookoutHeight) / 4,
      y1 = ((i + 1) * lookoutHeight) / 4;
    for (let j = 0; j < 16; ++j) {
      const x = sign * step * (j - 7.5),
        y = y0 + rise * (j + 1);
      b.box(x, y - 0.047, z, 0.233, 0.094, 1.329, b.vary(ash), 'timber', 0.007);
      b.hit(x, z, step, 1.331, y - 0.138, y);
      if (j % 4 === 0) {
        for (const s of both) {
          const rz = z + s * 0.635;
          b.box(x, y + 0.352, rz, 0.076, 1.143, 0.078, mul(oak, 0.78));
          b.log([x, y - 0.071, rz - 0.053], [x, y - 0.071, rz + 0.053], 0.023, iron, 6, 'metal');
        }
      }
    }
    const a = (sign * stairRun) / 2;
    for (const s of both) {
      const rz = z + s * 0.636;
      b.beam([-a, y0 - 0.153, rz], [a, y1 - 0.153, rz], 0.256, 0.112, b.vary(oak), 0.013);
      b.beam([-a, y0 + 0.865, rz], [a, y1 + 0.865, rz], 0.081, 0.089, rail, 0.014);
      b.beam([-a, y0 + 0.356, rz], [a, y1 + 0.356, rz], 0.061, 0.052, rail);
      b.box(a, y1 + 0.369, rz, 0.087, 1.105, 0.075, oak);
    }
    if (i === 3) continue;
    const centerX = a + sign * landing * 0.5,
      outer = a + sign * landing;
    for (let j = 0; j < 6; ++j) {
      b.box(
        a + (sign * landing * (j + 0.5)) / 6,
        y1 - 0.065,
        1.516,
        landing / 6 - 0.004,
        0.121,
        2.724,
        b.vary(ash)
      );
    }
    b.hit(centerX, 1.516, landing, 2.729, y1 - 0.213, y1);
    for (const rz of [0.178, 2.855]) {
      b.box(centerX, y1 - 0.184, rz, landing + 0.271, 0.154, 0.133, oak);
      b.box(centerX, y1 + 0.864, rz, landing, 0.083, 0.086, rail);
      b.box(outer, y1 + 0.336, rz, 0.116, 1.246, 0.112, oak);
      b.beam([outer, y1 - 0.211, rz], [outer, y1 - 0.872, rz - 0.721], 0.124, 0.126, oak);
    }
    b.box(outer, y1 - 0.141, 1.494, 0.136, 0.207, 2.953, oak);
    for (const h of [0.367, 0.866]) b.box(outer, y1 + h, 1.51, 0.086, 0.084, 2.713, rail);
  }
  // The outside stringers rest on four full-height wooden uprights.
  for (const side of both)
    for (const z of [0.163, 2.85]) {
      const x = 2.633 * side;
      b.box(x, 5.432, z, 0.17, 11.331, 0.169, mul(oak, 0.82), 'timber', 0.008);
      if (z < 1) b.hit(x, z, 0.173, 0.172, 0, 11.25);
    }
}

function catwalk(b) {
  const y = lookoutHeight;
  const half = stairRun * 0.5;
  const planks = (z0, z1, count, x0 = -3.3, x1 = 3.3) => {
    const depth = (z1 - z0) / count;
    for (let i = 0; i < count; ++i) {
      b.box(
        (x0 + x1) / 2,
        y - 0.057,
        z0 + depth * (i + 0.5),
        x1 - x0,
        0.114,
        depth - 0.006,
        b.vary(ash, 0.23),
        'timber',
        0.005
      );
    }
    b.hit((x1 + x0) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, y - 0.239, y);
  };
  planks(-3.3, 1.527, 25);
  planks(2.905, 3.3, 2);
  planks(1.527, 2.905, 7, -3.3, -half);
  planks(1.527, 2.905, 7, half, 3.3);
  for (let i = -3; i <= 3; ++i) {
    const x = i * 0.951;
    const mid = abs(i) < 2;
    b.box(x, y - 0.218, mid ? -0.864 : 0, 0.169, 0.217, mid ? 4.803 : 6.622, oak);
  }
  for (let i = 0; i < 4; ++i) {
    b.at([0, y, 0], (i * PI) / 2, () => {
      b.box(0, -0.213, 3.284, 6.65, 0.317, 0.146, oak, 'timber', 0.015);
      b.box(0, 0.067, 3.238, 6.554, 0.121, 0.092, red);
      b.box(0, 0.541, 3.238, 6.553, 0.072, 0.076, oak);
      b.box(0, 1.01, 3.238, 6.604, 0.096, 0.131, ash, 'timber', 0.013);
      for (let j = 0; j < 8; ++j) {
        b.box((j - 4) * 0.8095, 0.434, 3.238, 0.101, 1.159, 0.111, oak, 'timber', 0.008);
        b.box((j - 4) * 0.8095, 0.136, 3.238, 0.113, 0.163, 0.119, iron, 'metal');
      }
    });
  }
  for (const s of both) {
    b.hit(0, s * 3.24, 6.486, 0.103, y, y + 1.063);
    b.hit(s * 3.24, 0, 0.103, 6.486, y, y + 1.063);
  }
}

function hipRoof(b) {
  const green = [0.284, 0.561, 0.544];
  const base = 14.345,
    peak = 15.937;
  for (let side = 0; side < 4; ++side) {
    const w = side % 2 ? 2.301 : 2.626,
      d = side % 2 ? 2.626 : 2.301;
    b.at([0, 0, -0.45], (side * PI) / 2, () => {
      const left = [-w, base, d],
        right = [w, base, d],
        high = [0, peak, 0];
      b.face('grit', [left, right, high], green, [
        [0, 0],
        [3.3, 0],
        [1.65, 1.7],
      ]);
      b.face('timber', [left, high, right], walnut, [
        [0, 0],
        [1.65, 1.7],
        [3.3, 0],
      ]);
      b.box(0, base - 0.077, d, w * 2 + 0.084, 0.198, 0.136, pine, 'timber', 0.013);
      b.beam(left, high, 0.107, 0.102, mul(green, 1.24), 0.012, 'metal');
      for (let j = -5; j <= 5; ++j) {
        const f = j / 6;
        b.beam(
          [f * w, base, d],
          [f * w, base + (peak - base) * (1 - abs(f)), d * abs(f)],
          0.044,
          0.045,
          mul(green, 1.14),
          0,
          'metal'
        );
      }
    });
  }
  for (let i = 0; i < 9; ++i) {
    const t = i / 9;
    b.hit(0, -0.45, 5.264 * (1 - t), 4.604 * (1 - t), base - 0.205, base + (peak - base) * (t + 0.06));
  }
  b.log([0, peak - 0.03, -0.45], [0, peak + 1.275, -0.45], 0.036, iron, 8, 'metal');
  b.log([0, peak, -0.45], [0, peak + 0.156, -0.45], 0.148, iron, 10, 'metal', { taper: 0.417 });
  b.log([0, peak + 1.227, -0.45], [0, peak + 1.346, -0.45], 0.069, brass, 8, 'metal');
  const flag = b.moving('pennant', [0, peak + 1.1, -0.45], () => {
    for (let i = 0; i < 14; ++i) {
      const p = (u, v) => [
        1.826 * u,
        0.083 * sin(7.7 * u) - 0.114 * u - (1 - u) * 0.617 * v,
        0.16 * sin(8.82 * u),
      ];
      const l = i / 14,
        r = (i + 1) / 14;
      const pts = [p(l, 1), p(r, 1), p(r, 0), p(l, 0)];
      if (i === 13) pts.splice(1, 1);
      b.face('leaf', pts, i === 3 ? [0.91, 0.73, 0.47] : [0.78, 0.066, 0.017]);
    }
  });
  let rest;
  return (time) => {
    flag.rotation.y = 0.27 + 0.18 * sin(time * 1.76) + 0.058 * sin(time * 3.19);
    flag.rotation.z = 0.057 * sin(time * 2.854) - 0.025;
    const geometry = flag.children[0].geometry,
      attr = geometry.getAttribute('position');
    rest ??= attr.array.slice();
    for (let i = 0; i < attr.count; ++i) {
      const u = rest[i * 3] / 1.826;
      attr.setZ(i, u * 0.25 * sin(8.82 * u - 5.4 * time));
      attr.setY(i, rest[i * 3 + 1] + 0.077 * u * cos(7 * u - 4.9 * time));
    }
    attr.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}

function tower(b) {
  towerFrame(b);
  stairs(b);
  catwalk(b);
  const c = [2.6, 0.956, 0.236];
  const y = lookoutHeight;
  b.box(0, y + 1.522, -0.45, 3.741, 3.022, 3.044, mul(walnut, 0.48));
  for (let i = 0; i < 4; ++i) {
    const w = i % 2 ? 3.199 : 3.899;
    const z = i % 2 ? 1.935 : 1.591;
    b.at([0, y, -0.45], (i * PI) / 2, () => {
      for (let j = 0; j < 5; ++j) {
        b.box(0, 0.124 + j * 0.189, z, w, 0.193, 0.112, b.vary(c, 0.189), 'timber', 0.008);
      }
      b.box(0, 1.067, z, w + 0.077, 0.174, 0.213, pine, 'timber', 0.009);
      b.box(0, 2.861, z, w + 0.12, 0.287, 0.172, pine, 'timber', 0.01);
      b.box(0, 3.026, z, w + 0.33, 0.155, 0.38, cedar);
      const width = i === 3 ? w - 1.561 : w - 0.359;
      glass(
        b,
        i === 3 ? -0.568 : 0,
        1.91,
        z + 0.019,
        width,
        1.549,
        i === 3 ? 3 : 6,
        2,
        ash,
        [1.34, 1.45, 1.53]
      );
      for (const s of both) {
        b.box(s * (w / 2 - 0.066), 1.466, z, 0.188, 2.912, 0.179, pine, 'timber', 0.012);
        b.beam(
          [s * (w / 2 - 0.087), 2.284, z + 0.056],
          [s * (w / 2 - 0.087), 3.081, z + 0.607],
          0.118,
          0.116,
          oak
        );
      }
      if (i === 3) {
        door(b, 0.817, 0, z + 0.061, 0.927, 2.509, pine, true);
        lantern(b, 0.139, 2.039, z + 0.023);
      }
      if (i === 0) lantern(b, -1.842, 2.146, z + 0.078);
    });
  }
  b.hit(0, -0.45, 3.972, 3.312, y, 14.392);
  const update = hipRoof(b);
  return b.finish(update);
}

// Boat landing. The interior boards are above the water plane, while the
// keel and the piles continue below it.
const ropeColor = [2.19, 1.966, 1.44];

function rope(b, fn, count = 15, r = 0.017, c = ropeColor) {
  let prev = fn(0);
  for (let i = 1; i <= count; ++i) {
    const next = fn(i / count);
    b.log(lerp(prev, next, -0.057), lerp(prev, next, 1.057), r, b.vary(c, 0.1), 6, 'timber', { open: true });
    prev = next;
  }
}

function paddle(b) {
  const grip = mul(cedar, 1.653);
  b.log([0, 0, -0.851], [0, 0, 0.512], 0.026, grip, 10);
  b.log([-0.081, 0, -0.849], [0.081, 0, -0.849], 0.034, grip, 9);
  const blade = [
    [-0.026, 0, 0.318],
    [-0.089, 0, 0.493],
    [-0.107, 0, 0.83],
    [-0.064, 0, 0.876],
    [0.064, 0, 0.876],
    [0.107, 0, 0.83],
    [0.089, 0, 0.493],
    [0.026, 0, 0.318],
  ];
  const uv = blade.map(([x, , z]) => [0.5 + x, z]);
  const top = blade.map((p) => add(p, [0, 0.019, 0]));
  b.face('timber', top, grip, uv);
  b.face('timber', blade.slice().reverse(), grip, uv.slice().reverse());
  for (let i = 0; i < 8; ++i) {
    const j = (i + 1) % 8;
    b.face('timber', [blade[i], blade[j], top[j], top[i]], grip);
  }
  b.box(0, 0.021, 0.622, 0.019, 0.004, 0.431, walnut);
}

function canoe(b) {
  const varnish = [2.8, 1.57, 0.707];
  const ribs = [
    [0, 0.061],
    [0.42, 0.066],
    [0.715, 0.091],
    [0.881, 0.151],
    [0.946, 0.231],
    [0.939, 0.316],
  ];
  const hull = [
    [0, -0.137],
    [0.435, -0.119],
    [0.77, -0.064],
    [0.911, 0.011],
    [0.994, 0.169],
    [1, 0.227],
    [1, 0.253],
    [0.986, 0.322],
  ];
  const point = ([r, y], t, sign) => {
    const bow = abs(t) ** 5;
    const width = 0.473 * (1 - abs(t) ** 1.833) ** 0.942;
    return [sign * r * width, y + bow * 0.243 + t * t * 0.061, t * (2.344 - (0.317 - y) * bow * 0.363)];
  };
  const n = 40;
  for (const sign of both) {
    for (let i = 0; i < n; ++i) {
      const t0 = (i / n) * 2 - 1,
        t1 = ((i + 1) / n) * 2 - 1;
      for (let j = 1; j < hull.length; ++j) {
        const p = (t) => [point(hull[j - 1], t, sign), point(hull[j], t, sign)];
        const pts = [...p(t0), ...p(t1).reverse()];
        const c = j === 6 ? [3.92, 4.32, 4.054] : j < 4 ? [1.429, 0.088, 0.054] : [3.216, 0.247, 0.111];
        b.face('metal', sign > 0 ? pts : pts.reverse(), c, uvRect(0.16, 0.29, j * 0.16, i * 0.29));
      }
      for (let j = 1; j < ribs.length; ++j) {
        const p = (t) => [point(ribs[j - 1], t, sign), point(ribs[j], t, sign)];
        const pts = [...p(t0), ...p(t1).reverse()];
        const c = mul(varnish, 0.46 + j * 0.094);
        b.face('timber', sign < 0 ? pts : pts.reverse(), c, uvRect(0.084, 0.092, j * 0.084, i * 0.092));
      }
      const g0 = point([0.962, 0.326], t0, sign),
        g1 = point([0.962, 0.326], t1, sign);
      b.beam(lerp(g0, g1, -0.027), lerp(g0, g1, 1.027), 0.065, 0.044, oak, 0.009);
    }
    for (let i = -7; i <= 7; ++i) {
      const t = i * 0.101;
      for (let j = 1; j < ribs.length; ++j) {
        const a = point(ribs[j - 1], t, sign),
          c = point(ribs[j], t, sign);
        a[0] *= 0.979;
        c[0] *= 0.979;
        b.beam(a, c, 0.024, 0.044, mul(varnish, 1.13));
      }
    }
    for (const t of [0.38, 0.5]) {
      b.box(0, 0.279, sign * t * 2.344, 0.785, 0.042, 0.044, oak, 'timber', 0.007);
    }
    for (let j = 0; j < 10; ++j) {
      b.box((j - 4.5) * 0.064, 0.314, sign * 1.028, 0.051, 0.023, 0.302, b.vary(ash), 'timber', 0.004);
    }
    const cap = [
      point([0.931, 0.341], sign * 0.807, -1),
      point([0.931, 0.341], sign * 0.807, 1),
      point([0, 0.323], sign, 1),
    ];
    b.face('timber', sign < 0 ? cap : cap.reverse(), mul(varnish, 0.88), [
      [0, 0],
      [0.337, 0],
      [0.165, 0.636],
    ]);
    const [x, y, z] = point([0, 0.332], sign * 0.886, 1);
    b.log([x, y, z], [x, y + 0.063, z], 0.029, brass, 9, 'metal');
  }
  b.box(0, 0.295, 0, 0.876, 0.041, 0.087, oak, 'timber', 0.006);
  b.at([0, 0.372, 0.378], 0.756, paddle.bind(null, b));
}

function dock(b) {
  const top = 0.34,
    count = 43;
  for (let i = 0; i < count; ++i) {
    const z = ((i + 0.5) * 8) / count - 1;
    const y = top + b.range(-0.005, 0.005);
    b.at([0, y, z], b.range(-0.0017, 0.0017), () => {
      b.box(0, -0.06, 0, b.range(2.361, 2.428), 0.12, 8 / count - 0.009, b.vary(ash, 0.245), 'timber', 0.009);
      for (const s of both)
        for (const off of both) {
          const x = s * b.range(0.843, 0.867);
          b.log([x, -0.013, off * 0.048], [x, 0.003, off * 0.048], 0.0116, iron, 6, 'metal', {
            round: false,
          });
        }
    });
  }
  b.box(0, 0.085, -1.189, 2.363, 0.171, 0.39, b.vary(ash), 'timber', 0.013);
  b.hit(0, -1.189, 2.362, 0.39, 0, 0.171);
  b.hit(0, 3, 2.395, 8, -0.165, top);
  for (const s of both) {
    b.box(s * 0.859, 0.089, 3, 0.18, 0.283, 8.025, mul(oak, 0.76), 'timber', 0.018);
    b.box(s * 1.162, 0.126, 3, 0.095, 0.191, 8.044, b.vary(oak), 'timber', 0.017);
    for (const z of [-0.526, 1.889, 4.239, 6.712]) {
      const x = s * 1.087,
        h = b.range(0.573, 0.833),
        r = b.range(0.105, 0.129);
      b.log([x, -3.22, z], [x, h, z], r, b.vary(ash, 0.235), 12, 'timber', {
        end: b.vary(grain, 0.12),
        rough: true,
        shade: [0.163, 0.163, 1, 1],
      });
      b.log([x, -0.361, z], [x, -0.103, z], r * 1.055, [0.271, 0.288, 0.106], 12, 'timber', { open: true });
      b.log([x, h - 0.114, z], [x, h - 0.053, z], r * 1.057, mul(iron, 1.59), 12, 'metal');
      b.hit(x, z, r * 1.91, r * 1.91, -0.17, h);
      if (s > 0 && (z === 1.889 || z === 6.712)) {
        rope(
          b,
          (t) => [x + sin(t * 5 * PI) * (r + 0.009), h - 0.15 - 0.078 * t, z + cos(t * 5 * PI) * (r + 0.009)],
          33,
          0.014
        );
        const end = [2.062, 0.338, z < 3 ? 2.035 : 6.19];
        rope(b, (t) => add(lerp([x, h - 0.204, z], end, t), [0, -0.221 * sin(t * PI), 0]), 14, 0.014);
      }
    }
  }
  for (let i = 0; i < 6; ++i) {
    const z = -0.573 + i * 1.419;
    b.box(0, 0.021, z, 2.317, 0.165, 0.161, b.vary(oak, 0.29));
    for (const s of both) b.beam([s * 0.863, 0.111, z], [s * 0.574, -0.39, z], 0.095, 0.088, walnut);
  }
  b.log([-1.083, 0.615, 6.705], [-1.083, 1.979, 6.705], 0.064, oak, 10);
  b.at([-1.083, 1.675, 6.705], PI, () => lantern(b, 0, 0, 0.044));
  b.hit(-1.083, 6.705, 0.151, 0.149, 0.38, 1.974);
  rope(
    b,
    (t) => [
      0.783 + (0.218 - 0.126 * t) * cos(8 * PI * t),
      0.355 + 0.005 * sin(4 * PI * t),
      4.835 + (0.276 - 0.131 * t) * sin(8 * PI * t),
    ],
    77,
    0.019
  );
  const boat = b.moving('canoe', [2.062, -0.2, 4.112], () => canoe(b));
  b.hit(2.062, 4.112, 0.891, 3.713, -0.4, 0.15);
  for (const s of both) b.hit(2.062, 4.112 + s * 2.109, 0.247, 0.482, -0.17, 0.302);
  return b.finish((time) => {
    boat.rotation.z = 0.028 * sin(time * 0.95) + 0.011 * sin(time * 1.76);
    boat.rotation.x = 0.006 * sin(time * 1.879);
    boat.position.y = -0.2 + 0.013 * sin(time * 1.47);
  });
}

// Masonry details on the mill and the bridge project from the wall instead
// of being painted on. The supplied profile runs counterclockwise in XY.
function facedStone(b, profile, z, depth, c, back = false) {
  const rim = profile.map(([x, y]) => [x, y, z + depth]);
  const inset = profile.map(([x, y]) => [x, y, z]);
  const uv = profile.map(([x, y]) => [x * 1.13, y * 1.13]);
  b.face('grit', rim, c, uv);
  for (let i = 0; i < rim.length; ++i) {
    const j = (i + 1) % rim.length;
    b.face(
      'grit',
      [inset[i], inset[j], rim[j], rim[i]],
      c,
      uvRect(len(sub(rim[j], rim[i])), depth),
      [0.55, 0.55, 1, 1]
    );
  }
  if (back) b.face('grit', inset.reverse(), c, uv.reverse());
}

function archDoor(b) {
  const top = (x) => 1.946 + Math.sqrt(max(0, 1 - (x / 1.073) ** 2)) * 0.656;
  for (let i = 0; i < 14; ++i) {
    const l = (i - 7) * 0.154,
      r = l + 0.15;
    b.face(
      'timber',
      [
        [l, 0.1, 0.036],
        [r, 0.1, 0.036],
        [r, top(r), 0.036],
        [l, top(l), 0.036],
      ],
      b.vary(pine, 0.31),
      uvRect(0.143, 1.52, i * 0.146, 0.13),
      [0.44, 0.44, 1, 1]
    );
  }
  for (let i = 0; i < 13; ++i) {
    const a = (PI * (i + 0.022)) / 13,
      d = (PI * (i + 0.978)) / 13;
    const ring = (angle, r) => [(1.058 + r) * cos(angle), 1.946 + (0.637 + r) * sin(angle)];
    const thick = i === 6 ? 0.351 : b.range(0.222, 0.275);
    facedStone(
      b,
      [ring(a, 0), ring(a, thick), ring(d, thick), ring(d, 0)],
      -0.015,
      i === 6 ? 0.306 : b.range(0.178, 0.232),
      b.vary(mul(stone, 1.486), 0.239)
    );
  }
  b.wall(0, 0.067, 0.265, 2.523, 0.161, 0.744, mul(stone, 1.14), 'grit', 0.856);
  for (const s of both) {
    for (let i = 0; i < 7; ++i) {
      b.wall(
        s * 1.184,
        (i + 0.5) * 0.277,
        0.083,
        b.range(0.236, 0.317),
        0.269,
        b.range(0.191, 0.297),
        b.vary(mul(stone, 1.353), 0.192),
        'grit',
        0.913
      );
    }
    b.box(s * 0.062, 1.34, 0.067, 0.103, 2.517, 0.072, mul(pine, 1.24), 'timber', 0.007);
    b.box(s * 0.564, 1.117, 0.064, 0.985, 0.164, 0.073, mul(pine, 1.27), 'timber', 0.009);
    for (const y of [0.489, 1.781]) {
      b.box(s * 0.689, y, 0.097, 0.823, 0.076, 0.085, iron, 'metal', 0.007);
      b.log([s * 1.031, y - 0.127, 0.128], [s * 1.031, y + 0.128, 0.128], 0.052, iron, 9, 'metal');
      for (let i = 0; i < 4; ++i) {
        const x = s * (0.332 + i * 0.201);
        b.log([x, y, 0.131], [x, y, 0.156], 0.025, brass, 6, 'metal');
      }
    }
    b.box(s * 0.205, 1.167, 0.137, 0.114, 0.217, 0.045, iron, 'metal');
    const p = (t) => [s * 0.205 + 0.069 * sin(t), 1.102 + 0.1 * cos(t), 0.203];
    for (let i = 0; i < 10; ++i) b.log(p((TAU * i) / 10), p((TAU * (i + 1)) / 10), 0.014, iron, 6, 'metal');
    b.log([s * 0.205, 1.206, 0.134], [s * 0.205, 1.206, 0.213], 0.024, brass, 6, 'metal');
  }
}

function millstone(b, x, z) {
  const n = 48;
  const p = (a, r, d) => [x + cos(a) * r, 0.641 + sin(a) * r, z + d - sin(a) * r * 0.225];
  const uv = (a, r) => [r * cos(a) * 0.987, r * sin(a) * 0.987];
  const stoneColor = mul(stone, 1.624);
  for (let i = 0; i < n; ++i) {
    const a = (TAU * i) / n,
      d = (TAU * (i + 1)) / n;
    for (const depth of [0, 0.208]) {
      const corners = [p(a, 0.112, depth), p(a, 0.646, depth), p(d, 0.646, depth), p(d, 0.112, depth)];
      const coords = [uv(a, 0.112), uv(a, 0.646), uv(d, 0.646), uv(d, 0.112)];
      b.face('grit', depth === 0 ? corners.reverse() : corners, stoneColor, coords);
    }
    b.face(
      'grit',
      [p(a, 0.646, 0), p(d, 0.646, 0), p(d, 0.646, 0.208), p(a, 0.646, 0.208)],
      mul(stoneColor, 0.83),
      uvRect(0.081, 0.21, i * 0.081, 0)
    );
    b.face(
      'grit',
      [p(d, 0.112, 0), p(a, 0.112, 0), p(a, 0.112, 0.208), p(d, 0.112, 0.208)],
      mul(stoneColor, 0.57),
      uvRect(0.026, 0.21, i * 0.026, 0)
    );
    if (i % 2 === 0) {
      const r = i % 6 === 0 ? 0.146 : 0.312;
      b.face(
        'grit',
        [p(a + 0.394, r, 0.211), p(a, 0.601, 0.211), p(a + 0.029, 0.601, 0.211), p(a + 0.427, r, 0.211)],
        mul(stoneColor, 0.328)
      );
    }
  }
}

function hoist(b) {
  b.box(0, 5.959, 0.453, 0.184, 0.198, 1.489, oak, 'timber', 0.013);
  b.beam([0, 5.233, 0.063], [0, 5.951, 0.839], 0.134, 0.148, oak, 0.016);
  for (const s of both) {
    b.box(s * 0.102, 5.736, 1.047, 0.042, 0.402, 0.144, iron, 'metal');
    b.log([s * 0.116, 5.588, 1.047], [s * 0.152, 5.588, 1.047], 0.036, brass, 8, 'metal');
  }
  b.log([-0.097, 5.588, 1.047], [0.097, 5.588, 1.047], 0.135, oak, 14);
  b.log([0, 5.588, 0.91], [0, 3.542, 1.042], 0.017, ropeColor, 8);
  b.log([0, 5.588, 1.179], [0, 3.542, 1.042], 0.017, ropeColor, 8);
  b.log([0, 3.582, 1.042], [0, 3.419, 1.042], 0.047, iron, 8, 'metal');
  const p = (t) => [0.101 * cos(t), 3.372 + 0.103 * sin(t), 1.042];
  for (let i = 0; i < 11; ++i)
    b.log(p(PI / 2 + i * 0.466), p(PI / 2 + (i + 1) * 0.466), 0.023, iron, 6, 'metal');
}

function millGable(b, front) {
  const creamWall = [2.5, 2.84, 2.81];
  b.face(
    'grit',
    [
      [-3.577, 5.192, 0],
      [3.577, 5.192, 0],
      [0, 7.743, 0],
    ],
    creamWall,
    [
      [0, 0],
      [4.32, 0],
      [2.16, 1.63],
    ],
    [0.78, 0.78, 0.42]
  );
  b.box(0, 6.418, 0.043, 0.181, 2.398, 0.157, walnut, 'timber', 0.012);
  b.box(0, 6.549, 0.054, 3.201, 0.142, 0.169, walnut);
  for (const s of both) {
    b.beam([s * 3.599, 5.204, 0.041], [0, 7.629, 0.041], 0.194, 0.189, walnut, 0.016);
    b.beam([s * 1.627, 5.194, 0.041], [s * 0.479, 6.549, 0.041], 0.141, 0.163, walnut, 0.009);
    b.box(s * 1.561, 5.858, 0.058, 0.132, 1.294, 0.145, walnut);
  }
  if (!front) windowFrame(b, 0, 5.934, 0.16, 1.096, 0.852, { trim: ash });
  else {
    for (let i = 0; i < 9; ++i) {
      b.box((i - 4) * 0.173, 4.217, 0.053, 0.171, 1.738, 0.077, b.vary(oak, 0.27), 'timber', 0.006);
    }
    for (const s of both) {
      b.box(s * 0.83, 4.209, 0.057, 0.161, 1.755, 0.119, walnut);
      b.box(0, 4.183 + s * 0.592, 0.103, 1.562, 0.143, 0.089, b.vary(walnut));
    }
    b.beam([-0.676, 3.587, 0.112], [0.687, 4.784, 0.112], 0.154, 0.102, mul(oak, 0.72));
    b.box(0, 4.152, 0.167, 0.246, 0.069, 0.033, iron, 'metal');
    b.box(0, 3.279, 0.207, 2.009, 0.12, 0.534, oak, 'timber', 0.016);
    hoist(b);
  }
}

function millWalls(b) {
  b.wall(0, 0.95, 0, 7.204, 4.383, 6.607, mul(stone, 1.127), 'stone', 2.716, [0.434, 0.434, 0.996, 0.996]);
  b.wall(0, 4.143, 0, 7.16, 2.132, 6.56, [2.338, 2.601, 2.74], 'grit', 1.714, [0.923, 0.923, 0.731, 0.731]);
  b.hit(0, 0, 7.211, 6.612, 0, 5.241);
  for (let i = 0; i < 4; ++i) {
    const wide = i % 2 === 0,
      w = wide ? 7.22 : 6.62;
    b.at([0, 0, 0], (i * PI) / 2, () =>
      b.at([0, 0, wide ? 3.286 : 3.586], 0, () => {
        b.box(0, 3.201, 0.033, w + 0.173, 0.247, 0.233, walnut, 'timber', 0.014);
        b.box(0, 5.168, 0.041, w + 0.216, 0.251, 0.236, walnut, 'timber', 0.009);
        for (const s of both) {
          for (const x of [1.207, w / 2 - 0.078]) {
            b.box(s * x, 4.193, 0.046, 0.179, 1.967, 0.189, walnut, 'timber', 0.012);
          }
          b.beam(
            [s * (w / 2 - 0.065), 3.225, 0.035],
            [s * (w / 2 - 0.832), 4.029, 0.035],
            0.147,
            0.169,
            walnut,
            0.009
          );
          b.beam(
            [s * (w / 2 - 0.075), 5.113, 0.037],
            [s * (w / 2 - 0.806), 4.498, 0.037],
            0.143,
            0.161,
            walnut,
            0.009
          );
          const x = wide ? 2.287 : 2.182;
          windowFrame(b, s * x, 4.185, 0.071, wide ? 1.119 : 0.863, 1.034, { trim: ash, box: i === 0 });
        }
        if (wide) millGable(b, i === 0);
        if (i !== 0) {
          for (const s of both) b.beam([0, 3.27, 0.064], [s * 1.209, 5.101, 0.064], 0.149, 0.173, walnut);
        }
        if (i === 0) {
          archDoor(b);
          for (const s of both) {
            windowFrame(b, s * 2.444, 1.824, 0.036, 0.912, 1.347, { trim: ash, shutters: mul(pine, 1.59) });
            lantern(b, s * 1.451, 2.297, 0.113);
          }
        } else if (i !== 1) {
          for (const s of both)
            windowFrame(b, s * 1.883, 1.697, 0.036, 1.128, 1.452, { shutters: pine, trim: ash });
          if (i === 2) door(b, 0, 0.03, 0.021, 1.135, 2.371, mul(pine, 1.458));
        }
        for (const s of both) {
          const x = s * (w / 2 - 0.103);
          for (let j = 0; j < 11; ++j) {
            b.wall(
              x - s * (j % 2) * 0.092,
              0.131 + j * 0.271,
              0.046,
              j % 2 ? 0.446 : 0.261,
              0.26,
              0.115,
              b.vary(mul(stone, 1.23)),
              'grit',
              0.86
            );
          }
          for (let j = 0; j < 7; ++j) {
            vine(
              b,
              x - s * b.range(0.021, 0.481),
              3.288,
              0.177,
              b.range(0.416, 2.971),
              b.vary([0.162, 0.237, 0.047], 0.346)
            );
          }
        }
      })
    );
  }
  b.hit(0, 3.533, 2.527, 0.776, 0, 0.148);
  barrel(b, 2.452, 0, 3.853, 0.936, 0.382);
  barrel(b, 3.074, 0, 3.727, 0.714, 0.252);
  b.hit(2.475, 3.853, 0.764, 0.764, 0, 0.938);
  b.hit(3.074, 3.727, 0.49, 0.5, 0, 0.712);
  millstone(b, -2.62, 3.56);
  b.hit(-2.62, 3.674, 1.253, 0.392, 0, 1.279);
  gableRoof(b, 7.8, 4.24, 2.884, 7.705, 'clay', [1.1, 0.953, 0.844], walnut);
  roofHits(b, 4.24, 7.705, 7.8, 2.884, 6.598);
  chimney(b, -2.236, -1.431, 5.31, 7.566, 0.8);
  b.hit(-2.236, -1.431, 0.841, 0.775, 5.391, 7.747);
}

function waterwheel(b) {
  const count = 28;
  const wet = [0.727, 0.489, 0.244];
  const p = (x, r, t) => [x, r * cos(t), r * sin(t)];
  const radial = (t) => [0, cos(t), sin(t)];
  const side = (x, r, a, c, width, thick, hue, mat = 'timber') => {
    b.beam(p(x, r, a), p(x, r, c), width, thick, hue, 0.008, mat, { x: radial((a + c) / 2) });
  };
  b.log([-1.116, 0, 0], [0.858, 0, 0], 0.236, mul(iron, 1.12), 22, 'metal');
  b.log([-0.731, 0, 0], [0.733, 0, 0], 0.413, wet, 18, 'timber', { end: mul(grain, 0.67) });
  b.log([0.801, 0, 0], [0.901, 0, 0], 0.181, mul(iron, 1.829), 16, 'metal');
  for (const s of both) {
    b.log([s * 0.608, 0, 0], [s * 0.741, 0, 0], 0.446, iron, 24, 'metal', { open: true });
    for (let i = 0; i < 14; ++i) {
      const a = (i / 14) * TAU;
      b.beam(p(s * 0.551, 0.263, a), p(s * 0.551, 2.18, a), 0.182, 0.159, b.vary(wet), 0.014, 'timber', {
        x: radial(a + PI / 2),
      });
      b.log(p(s * 0.604, 0.527, a), p(s * 0.662, 0.527, a), 0.039, iron, 7, 'metal');
    }
    for (let i = 0; i < count; ++i) {
      const a = (i / count) * TAU,
        end = ((i + 1) / count) * TAU;
      side(s * 0.576, 2.126, a - 0.003, end + 0.003, 0.314, 0.161, b.vary(oak, 0.267));
      side(s * 0.668, 2.204, a - 0.004, end + 0.004, 0.078, 0.036, iron, 'metal');
      b.log(p(s * 0.647, 2.135, a), p(s * 0.717, 2.135, a), 0.041, mul(iron, 1.26), 7, 'metal');
      if (i % 2) b.log(p(s * 0.65, 2.018, a), p(s * 0.719, 2.018, a), 0.037, mul(iron, 1.351), 7, 'metal');
    }
  }
  for (let i = 0; i < count; ++i) {
    const a = (i / count) * TAU,
      end = ((i + 1) / count) * TAU;
    b.beam(p(-0.674, 2.292, a), p(0.674, 2.292, a), 0.391, 0.067, b.vary(oak, 0.261), 0.011, 'timber', {
      x: radial(a - 0.244),
    });
    b.beam(p(-0.672, 2.475, a - 0.02), p(0.672, 2.475, a - 0.02), 0.044, 0.086, wet, 0.006, 'timber', {
      x: radial(a - 0.244),
    });
    side(0, 2.056, a, end, 0.074, 1.104, b.vary(wet));
  }
}

function spray(b) {
  const drops = [];
  const mist = b.moving('mill spray', [4.55, -0.204, 0], () => {
    for (let i = 0; i < 73; ++i) {
      const side = i % 3 === 0 ? 1 : -1;
      const x = b.range(-0.68, 0.74),
        z = b.range(0.935, 1.192) * side;
      const r = b.range(0.004, 0.016);
      const shape = [
        [x - r, 0, z],
        [x, 0, z + r],
        [x + r, 0, z],
        [x, 0, z - r],
        [x, r * 1.17, z],
        [x, -r * 0.94, z],
      ];
      drops.push({
        life: b.range(0.33, 0.627),
        offset: b.rand(),
        dx: b.range(-0.18, 0.18),
        height: b.range(0.026, 0.219),
      });
      const color = mul([0.68, 0.893, 0.976], b.range(0.46, 0.996));
      for (let j = 0; j < 4; ++j) {
        b.face('spray', [shape[j], shape[(j + 1) % 4], shape[4]], color);
        b.face('spray', [shape[(j + 1) % 4], shape[j], shape[5]], mul(color, 0.56));
      }
    }
  });
  let rest;
  return (time) => {
    const mesh = mist.children[0],
      attr = mesh.geometry.attributes.position;
    rest ??= attr.array.slice();
    for (let i = 0; i < drops.length; ++i) {
      const d = drops[i],
        t = (time / d.life + d.offset) % 1;
      const height = 4 * t * (1 - t) * d.height;
      for (let j = i * 24; j < i * 24 + 24; ++j) {
        attr.setXYZ(j, rest[j * 3] + t * d.dx, height + rest[j * 3 + 1], rest[j * 3 + 2] + t * 0.266);
      }
    }
    attr.needsUpdate = true;
  };
}

function mill(b) {
  millWalls(b);
  const wheel = b.moving('waterwheel', [4.55, 2.05, 0], () => waterwheel(b));
  const drops = spray(b);
  for (let i = 0; i < 21; ++i) {
    const z = ((i - 10) * 5) / 21,
      d = Math.sqrt(2.5 ** 2 - z * z);
    b.hit(4.55, z, 1.431, 5 / 21, 2.05 - d, 2.05 + d);
  }
  return b.finish((time) => {
    wheel.rotation.x = -time * 0.308;
    drops(time);
  });
}

// A shallow segmental arch keeps both approaches runnable. The crown is
// almost level so the three nuts sit on the paving, including the outer two.
const deckY = (x) => 1.139 - 1.11 * max(0, (abs(x) - 1.51) / 3.49) ** 1.17;
const archY = (x) => max(-1.262, 0.622 - 0.141 * x * x);
const pathHalf = 1.566;

function bridgeDeck(b) {
  const count = 32;
  for (let i = 0; i < count; ++i) {
    const l = (10 * i) / count - 5,
      r = (10 * (i + 1)) / count - 5,
      x = (l + r) / 2;
    const left = deckY(l),
      right = deckY(r),
      low = archY(l),
      high = archY(r);
    const v = pathHalf,
      scale = 2.448;
    const across = [v, 0.884, -0.884, -v],
      ao = [0.388, 0.986, 0.986, 0.388];
    for (let j = 0; j < 3; ++j) {
      const z = across[j],
        next = across[j + 1];
      b.face(
        'cobble',
        [
          [l, left, z],
          [r, right, z],
          [r, right, next],
          [l, left, next],
        ],
        mul(white, 1.132),
        uvRect((r - l) / scale, (z - next) / scale, l / scale, (v - z) / scale),
        [ao[j], ao[j], ao[j + 1], ao[j + 1]]
      );
    }
    b.face(
      'stone',
      [
        [l, low, -v],
        [r, high, -v],
        [r, high, v],
        [l, low, v],
      ],
      mul(stone, 0.463),
      uvRect((r - l) / scale, (2 * v) / scale, l / scale, 0)
    );
    for (const s of both) {
      const wall = [
        [l, low, s * v],
        [r, high, s * v],
        [r, right, s * v],
        [l, left, s * v],
      ];
      if (s < 0) wall.reverse();
      const uv = wall.map(([x, y]) => [x / scale, y / scale]);
      b.face(
        'stone',
        wall,
        stone,
        uv,
        wall.map(([, y]) => min(1, max(0.33, 0.63 + y * 0.53)))
      );
    }
    b.hit(x, 0, r - l, 2 * v, archY(x), deckY(x), (right - left) / (r - l));
  }
  for (const s of both) {
    const x = 5 * s;
    b.wall(x, deckY(x) - 0.54, 0, 0.097, 1.075, 3.126, mul(stone, 0.82));
  }
}

function ferns(b, x, y, z, n) {
  for (let i = 0; i < n; ++i) {
    const a = TAU * (i / n) + b.range(-0.123, 0.133);
    const h = b.range(0.133, 0.342),
      w = b.range(0.168, 0.437);
    const p = (t) => [x + w * cos(a) * t, y + h * (2.45 * t - 1.71 * t * t), z + w * sin(a) * t];
    for (let j = 0; j < 8; ++j) {
      const v = j / 8,
        start = p(v),
        end = p(v + 0.13),
        spread = 0.089 * (1 - 0.754 * v);
      b.face('leaf', [start, add(start, [0.006, 0, 0]), add(end, [0.006, 0, 0]), end], mul(leaf, 0.71));
      for (const s of both) {
        const tip = add(end, [-sin(a) * spread * s, 0.012, cos(a) * spread * s]);
        blade(b, start, tip, spread * 0.46, b.vary([0.226, 0.346, 0.042]), s * 0.21);
      }
    }
  }
}

function bridgeSide(b) {
  const count = 31;
  const outside = pathHalf + 0.019,
    inside = pathHalf - 0.343;
  for (let i = 0; i < count; ++i) {
    const l = (i * 10) / count - 5,
      r = ((i + 1) * 10) / count - 5;
    const lo = deckY(l),
      hi = deckY(r),
      z = pathHalf - 0.165;
    const wall = (offset) => [
      [l, lo - 0.092, offset],
      [r, hi - 0.092, offset],
      [r, hi + 0.462, offset],
      [l, lo + 0.462, offset],
    ];
    const outer = wall(outside),
      inner = wall(inside);
    const uv = outer.map(([x, y]) => [x / 2.448, y / 2.448]);
    b.face('stone', outer, stone, uv, [1, 1, 0.741, 0.741]);
    b.face('stone', inner.reverse(), stone, uv.reverse(), [0.84, 0.84, 0.714, 0.714]);
    b.beam([l, lo + 0.498, z], [r, hi + 0.498, z], 0.121, 0.427, mul(stone, 0.525), 0, 'grit', {
      open: true,
    });
    b.beam(
      [l + 0.003, lo + 0.51, z],
      [r - 0.003, hi + 0.51, z],
      0.163,
      0.463,
      b.vary(mul(stone, 1.58), 0.234),
      0.027,
      'grit'
    );
  }
  for (const x of [-4.974, 4.974]) {
    b.wall(x, deckY(x) + 0.211, 1.399, 0.055, 0.461, 0.376, stone);
  }

  for (let i = -9; i <= 9; ++i) {
    const l = (i - 0.477) * 0.379,
      r = (i + 0.477) * 0.379;
    const thickness = i === 0 ? 0.493 : b.range(0.278, 0.367);
    const inner = (x) => [x, archY(x) - 0.024];
    const outer = (x) => [x * (1 + thickness * 0.166), archY(x) + thickness];
    const c = b.vary(mul(stone, 1.611), 0.17);
    facedStone(
      b,
      [inner(l), inner(r), outer(r), outer(l)],
      pathHalf - 0.026,
      i === 0 ? 0.194 : b.range(0.127, 0.151),
      c,
      true
    );
  }
  for (const x of [-4.554, 0, 4.554]) {
    const top = deckY(x);
    b.wall(x, top + 0.192, 1.419, 0.546, 1.161, 0.492, mul(stone, 1.256));
    b.box(x, top + 0.782, 1.419, 0.636, 0.146, 0.576, mul(stone, 1.647), 'grit', 0.036);
    b.box(x, top + 0.614, 1.419, 0.584, 0.081, 0.529, mul(stone, 1.056), 'grit', 0.018);
    if (x < 0) {
      b.box(x, top + 1.106, 1.412, 0.123, 0.719, 0.139, iron, 'metal', 0.019);
      b.at([x, top + 1.185, 1.412], PI, () => lantern(b, 0, 0, 0.036));
    }
  }
  for (const x of [-3.592, -2.712, 0.168, 3.223]) {
    for (let j = 0; j < 5; ++j) {
      const px = x + b.range(-0.234, 0.324);
      vine(b, px, deckY(px) + 0.519, 1.673, b.range(0.467, 1.791), b.vary([0.161, 0.221, 0.053], 0.271));
    }
  }
  for (const x of [-3.53, 3.132]) ferns(b, x, deckY(x) + 0.554, 1.553, 8);
}

function bridge(b) {
  bridgeDeck(b);
  for (const s of both) {
    b.at([0, 0, 0], s === 1 ? 0 : PI, () => bridgeSide(b));
    for (let i = 0; i < 24; ++i) {
      const x = ((i + 0.5) * 10) / 24 - 5;
      const y = deckY(x);
      b.hit(x, s * 1.41, 10 / 24, 0.419, y - 0.092, y + 0.591);
    }
    for (const x of [-4.554, 0, 4.554]) {
      b.hit(x * s, 1.419 * s, 0.596, 0.526, deckY(x) - 0.163, deckY(x) + (x < 0 ? 1.447 : 0.848));
    }
  }
  return b.finish();
}

// Each landmark owns its geometry, procedural materials and local collision
// boxes. Wait for ready before drawing the static forest shadow map.
export function createLandmark(kind) {
  const b = new Builder(kind, 71953 + kind.charCodeAt(0));
  switch (kind) {
    case 'cabin':
      return cabin(b);
    case 'fence':
      return fence(b);
    case 'tower':
      return tower(b);
    case 'dock':
      return dock(b);
    case 'mill':
      return mill(b);
    case 'bridge':
      return bridge(b);
    default:
      throw new Error('Unknown landmark: ' + kind);
  }
}
