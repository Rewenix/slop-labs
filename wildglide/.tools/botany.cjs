// Offline atlas generator. Run in wildglide/ with node .tools/botany.cjs <dir of Poly Haven 1k JPGs>
// It is not needed to play or to publish the game. Dependencies: @napi-rs/canvas, sharp.
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const sharp = require('sharp');
const fs = require('node:fs');
const src = process.argv[2];
let s = 654321;
const rand = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
const range = (a, b) => a + (b - a) * rand(),
  pick = (a) => a[Math.floor(rand() * a.length)],
  TAU = Math.PI * 2;
const canvas = (d) => createCanvas(d, d),
  ctx = (a) => a.getContext('2d');
const crop = (tex, [x, y, w, h, ang = 0]) => {
  const c = createCanvas((ang % 2 ? h : w) * 4, (ang % 2 ? w : h) * 4),
    g = ctx(c);
  g.translate(c.width / 2, c.height / 2);
  g.rotate((Math.PI * ang) / 2);
  g.drawImage(tex, 4 * x, 4 * y, 4 * w, 4 * h, -w * 2, -h * 2, 4 * w, 4 * h);
  return c;
};
async function botanical(name, rects) {
  const mat = canvas(1024),
    g = ctx(mat);
  const [col, alpha] = await Promise.all(
    ['diff', 'alpha'].map((k) => loadImage(src + '/' + name + '_' + k + '_1k.jpg'))
  );
  g.drawImage(col, 0, 0);
  const m = canvas(1024),
    b = ctx(m);
  b.drawImage(alpha, 0, 0);
  const data = g.getImageData(0, 0, 1024, 1024),
    a = b.getImageData(0, 0, 1024, 1024);
  for (let i = 0; i < data.data.length; i += 4)
    data.data[i + 3] = Math.min(255, Math.max(0, (a.data[i] - 38) * 1.45));
  g.putImageData(data, 0, 0);
  return rects.map((rect) => crop(mat, rect));
}
// Re-light different leaf orientations in each cluster. Retain the photographed veins and spots.
function light(tex, r, g, b) {
  const c = createCanvas(tex.width, tex.height),
    f = ctx(c);
  f.drawImage(tex, 0, 0);
  const d = f.getImageData(0, 0, c.width, c.height),
    p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    p[i] *= r;
    p[i + 1] *= g;
    p[i + 2] *= b;
  }
  f.putImageData(d, 0, 0);
  return c;
}
function makeSet(images, br = 1, ct = 1) {
  return images.map((t) =>
    Array.from({ length: 10 }, (_, i) => {
      const l = (0.71 + 0.128 * i) * br;
      return light(t, l * (0.93 + i * 0.012) * ct, l, l * 0.85);
    })
  );
}
function paint(g, tex, x, y, h, angle, w, stem = 1) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.drawImage(tex, -w * 0.5, -h * stem, w, h);
  g.restore();
}
function tip(x, y, l, a) {
  return [x + l * Math.sin(a), y - l * Math.cos(a)];
}
function line(g, x, y, x1, y1, w, col) {
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x1, y1);
  g.lineWidth = w;
  g.strokeStyle = col;
  g.stroke();
}
function stem(g, x, y, l, a, w, n = 5, col = '#4e3b25') {
  let pts = [[x, y]];
  for (let k = 0; k < n; k++) {
    let [nx, ny] = tip(x, y, l / n, a + range(-0.16, 0.16)),
      width = w * (1 - (0.82 * k) / n);
    line(g, x, y, nx, ny, width + 1, col);
    line(g, x + 0.35 * width, y, nx + 0.28 * width, ny, width * 0.28, '#b89b64');
    pts.push([nx, ny]);
    x = nx;
    y = ny;
  }
  return pts;
}
const at = (s, v) => pick(s)[Math.min(9, Math.max(0, Math.floor(v)))];
function makeBough(set, kind) {
  const tile = canvas(896),
    g = ctx(tile);
  g.lineCap = 'round';
  g.translate(448, 882);
  g.scale(0.962, 0.912);
  const pin = kind === 2;
  const trunk = stem(g, 0, 0, 734, range(-0.05, 0.05), pin ? 18 : 13, 17);
  let layer = [];
  const shoot = (x, y, l, a, light, k) => {
    const pts = stem(g, x, y, l, a, l / 54, 5);
    for (let j = 1; j <= 5; j++) {
      const sign = (j % 2 ? 1 : -1) * k;
      const base = pts[j];
      if (pin) {
        let t = at(set, light + range(-2, 3));
        const ang = a + sign * range(0.5, 1.3) * (j === 5 ? 0.1 : 1);
        layer.push([t, ...base, range(116, 173), ang, range(75, 143), 0.92]);
      } else {
        const dir = a + sign * range(0.67, 1.25);
        const size = range(38, 88) * (kind === 1 ? 0.83 : 1);
        const dex = tip(...base, size * 0.48, dir);
        line(g, ...base, ...dex, 1.5, '#786737');
        for (let i = -1; i < 2; i++) {
          const ang = dir + i * range(0.6, 1.48) + range(-0.36, 0.36);
          const tex = at(set, light + range(-2.2, 3.8));
          const size2 = size * range(0.63, 1.12);
          const v = kind === 3 ? 0.9 : 0.62;
          layer.push([tex, ...dex, size2, ang, size2 * range(0.38 * v, 1.24 * v), 0.96]);
        }
      }
    }
  };
  for (let i = 3; i < trunk.length - 1; i++) {
    let w = Math.sin(0.3 + (Math.PI * (i - 2)) / 18),
      k = i % 2 ? 1 : -1;
    let a = k * (1.3 - i * 0.036 + range(-0.21, 0.17));
    let l = (pin ? 300 : 268) * w * range(0.73, 1.04);
    let [x, y] = trunk[i],
      light = range(0.5, 5) + i * 0.115;
    const branch = stem(g, x, y, l, a, l / 42, 8);
    for (let j = 2; j <= 8; j += 2) {
      let dir = a + (j % 4 ? k : -k) * range(0.37, 1.29) * (j === 8 ? 0.18 : 1);
      shoot(...branch[j], range(69, 127) * (0.7 + 0.4 * w), dir, light + j * 0.28, k);
    }
    if (i > 6 && rand() < 0.48) shoot(x, y, l * 0.48, a * 0.41, light - 1, k);
  }
  shoot(...trunk[16], 99, 0, 6, 1);
  // Randomized branch order avoids regular rows of leaves along the branch.
  for (let n = 0; n < layer.length; n += 45) {
    const group = layer.slice(n, n + 45);
    for (let j = group.length - 1; j > 0; j--) {
      const k = Math.floor(rand() * (j + 1));
      [group[k], group[j]] = [group[j], group[k]];
    }
    for (const l of group) paint(g, ...l);
  }
  return tile;
}
function maple() {
  // Palmate five-lobed leaf with serrate margins and radiating veins.
  const c = canvas(256),
    g = ctx(c);
  const outline = [
    [0, -207],
    [15, -156],
    [29, -170],
    [30, -135],
    [43, -139],
    [37, -104],
    [74, -141],
    [74, -123],
    [111, -141],
    [95, -96],
    [115, -101],
    [77, -57],
    [112, -58],
    [106, -42],
    [126, -36],
    [83, -17],
    [88, -8],
    [25, -12],
    [4, 0],
  ];
  g.translate(128, 212);
  g.beginPath();
  const loop = [...outline, ...[...outline].reverse().map(([x, y]) => [-x, y])];
  for (let j = 0; j < loop.length; j++) {
    const [x, y] = loop[j],
      [x2, y2] = loop[(j + 1) % loop.length];
    g.lineTo(x, y);
    for (let t = 0; t < 1; t += 0.25)
      g.lineTo(x + (x2 - x) * t + range(-2, 2), y + (y2 - y) * t + range(-2, 2));
  }
  const grad = g.createLinearGradient(-90, -10, 50, -140);
  grad.addColorStop(0, '#2d4d1f');
  grad.addColorStop(0.6, '#4e6522');
  grad.addColorStop(1, '#697431');
  g.fillStyle = grad;
  g.fill();
  g.save();
  g.clip();
  for (let i = 0; i < 2300; i++) {
    g.fillStyle = rand() < 0.5 ? '#231c102d' : '#fff79d1d';
    g.fillRect(range(-125, 125), range(-200, 0), range(0.4, 4), range(0.4, 4));
  }
  for (let k of [-2, -1, 0, 1, 2]) {
    let a = k * 0.63,
      [x, y] = tip(0, 0, 213 - Math.abs(k) * 39, a);
    line(g, 0, 0, x, y, 3, '#bdb457');
    for (let j = 2; j < 10; j++) {
      for (let d of [-1, 1])
        line(
          g,
          (x * j) / 10,
          (y * j) / 10,
          ...tip((x * j) / 10, (y * j) / 10, 48, a + 0.79 * d),
          1.5,
          '#a8a751aa'
        );
    }
  }
  g.restore();
  line(g, 0, 0, 0, 42, 4, '#a68036');
  return c;
}
function makeGrass(dry = false) {
  const c = canvas(432),
    g = ctx(c);
  for (let i = 0; i < 206; i++) {
    const x = range(92, 340),
      y = range(396, 438),
      size = rand(),
      d = (x - 216) * 0.005 + range(-0.76, 0.76);
    const h = (0.13 + size * 0.87) * (1 - 0.32 * Math.abs(d)) * 409;
    const w = range(1.7, 6.6);
    const rise = range(0.45, 1.3),
      dx = h * d * 0.62;
    const gradient = g.createLinearGradient(x, y, x + dx, y - h);
    gradient.addColorStop(0, '#161f08');
    gradient.addColorStop(
      range(0.25, 0.68),
      pick(dry ? ['#957430', '#917e45', '#807532'] : ['#537628', '#43531a', '#617b31', '#727722'])
    );
    gradient.addColorStop(
      1,
      pick(dry ? ['#e8c878', '#b99245', '#ffd695'] : ['#9fba5b', '#a5ab47', '#718f2c', '#c3cb6b'])
    );
    g.fillStyle = gradient;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + 0.34 * dx, y - h * rise, x + dx, y - h);
    g.quadraticCurveTo(x + w + 0.34 * dx, y - h * rise, x + w, y);
    g.fill();
    if (rand() < 0.15)
      line(g, x + dx, y - h, ...tip(x + dx, y - h, range(8, 27), d), 2.1, dry ? '#c7af79' : '#bdad61');
  }
  return c;
}
function shrubs(set, count, flowers = 0) {
  const c = canvas(448),
    g = ctx(c);
  g.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const a = range(-0.76, 0.76),
      len = range(179, 369) * (1 - Math.abs(a) * 0.37),
      x = range(149, 299);
    const st = stem(g, x, 455, len, a, 4, 10, '#4f611e');
    for (let j = 1; j <= 10; j++) {
      const t = at(set, range(0, 5) + j * 0.34),
        h = range(53, 99) * (flowers ? 0.58 : 1);
      paint(g, t, ...st[j], h, a + (j % 2 ? 1 : -1) * range(0.68, 1.63), h * range(0.44, 0.9));
    }
    if (flowers) {
      const [x, y] = st[10];
      for (let j = 0; j < 6; j++) {
        g.save();
        g.translate(x, y);
        g.rotate((j * TAU) / 6);
        g.beginPath();
        g.ellipse(0, -11, 6, 12, 0, 0, TAU);
        g.fillStyle = pick(['#fff9da', '#ede6cf', '#faf4f5']);
        g.fill();
        g.restore();
      }
      g.beginPath();
      g.arc(x, y, 6, 0, TAU);
      g.fillStyle = '#ffae13';
      g.fill();
    }
  }
  return c;
}
function forestTree(tile, pine, k) {
  const c = canvas(640),
    g = ctx(c);
  let st = stem(g, 320, 640, 546, 0, 19, 23);
  for (let i = 4; i < st.length; i++) {
    for (let j = -1; j < 2; j += 2) {
      let a = j * range(0.8, 2.1),
        f = i / st.length;
      let w = range(0.72, 1.15) * (pine ? (1 - f) * 173 + 36 : 180 * Math.sin(f * 2.7) + 47);
      if (!pine && i < 10) continue;
      if (pine) a = j * range(1.47, 2.5);
      paint(g, tile, ...st[i], w, a, w * 0.96, 0.94);
    }
  }
  paint(g, tile, ...st.at(-1), 89, 0.12, 87);
  return c;
}
async function atlas(tiles, n, size, name) {
  const a = createCanvas(n * size, Math.ceil(tiles.length / n) * size),
    g = ctx(a);
  for (let i = 0; i < tiles.length; i++) {
    const h = size - 8,
      x = (i % n) * size + 4,
      y = Math.floor(i / n) * size + 4;
    g.drawImage(tiles[i], x, y, h, h);
  }
  const t = sharp(a.toBuffer('image/png')).webp({ quality: 85, alphaQuality: 85, effort: 5 });
  await t.toFile('art/' + name + '.webp');
}

// Project the actual game mesh along its local Y axis. Preserve the plant
// texture, orientation, tint and attachment point of every individual leaf.
function projectShoot(g, image, { leaves, lines }, profile, kind, low, size) {
  const scale = profile.spread(low);
  const width = profile.width(kind);
  // Match the inset UVs of card() in mesh.js.
  const x = (u) => size * (0.5 + (0.992 * u) / width);
  const y = (t) => size * (0.996 - (0.992 * t) / profile.height);
  g.save();
  g.translate((kind % 2) * size, Math.floor(kind / 2) * size);
  g.beginPath();
  g.rect(0, 0, size, size);
  g.clip();
  const { position: stem, weight } = lines.attributes;
  g.strokeStyle = '#4b3521';
  g.lineCap = 'round';
  for (let j = 0; j < lines.index.count; j += 6) {
    const i = lines.index.getX(j);
    g.lineWidth = (Math.max(0.005, 2 * weight.getX(i + 1)) * size) / profile.height;
    g.beginPath();
    g.moveTo(x(stem.getX(i)), y(stem.getZ(i)));
    g.lineTo(x(stem.getX(i + 2)), y(stem.getZ(i + 2)));
    g.stroke();
  }
  const { position, petiole, knot, uv, color } = leaves.attributes;
  function project(i, axis) {
    const mix = petiole.getW(i);
    const base = knot.getComponent(i, axis) * (1 - mix) + petiole.getComponent(i, axis) * mix;
    return base + (position.getComponent(i, axis) - base) * scale;
  }
  const stride = low ? 4 : 6;
  const order = Array.from({ length: position.count / stride }, (_, i) => i * stride);
  order.sort((a, b) => project(a, 1) - project(b, 1));
  const point = (i) => [x(project(i, 0)), y(project(i, 2))];
  for (const i of order) {
    // The texture may be mirrored on the stem. Locate its bottom left,
    // bottom right and top left corners to recover the affine transform.
    const left = i + (uv.getX(i) > uv.getX(i + 1) ? 1 : 0);
    const right = i + (left === i ? 1 : 0);
    const tip = left + stride - 2;
    const [x0, y0] = point(left),
      [x1, y1] = point(right),
      [x2, y2] = point(tip);
    const sx = uv.getX(left) * image.width,
      sy = (1 - uv.getY(tip)) * image.height;
    const sw = (uv.getX(right) - uv.getX(left)) * image.width,
      sh = (uv.getY(tip) - uv.getY(left)) * image.height;
    const n = 144;
    const blade = canvas(n),
      c = ctx(blade);
    c.drawImage(image, sx, sy, sw, sh, 0, 0, n, n);
    const tex = c.getImageData(0, 0, n, n),
      px = tex.data;
    const top = color.getX(tip),
      base = color.getX(left);
    for (let row = 0; row < n; row++) {
      const tone = (top + ((base - top) * row) / (n - 1)) ** 0.45;
      for (let j = row * n * 4; j < (row + 1) * n * 4; j += 4) {
        px[j] *= tone;
        px[j + 1] *= tone;
        px[j + 2] *= tone;
        px[j + 3] *= 1.14;
      }
    }
    c.putImageData(tex, 0, 0);
    g.save();
    g.transform((x1 - x0) / n, (y1 - y0) / n, (x0 - x2) / n, (y0 - y2) / n, x2, y2);
    g.drawImage(blade, 0, 0);
    g.restore();
  }
  g.restore();
}

async function canopy() {
  const { makeShoot, shootProjection } = await import('../js/canopy.js');
  const image = await loadImage('art/plants.webp');
  for (const low of [false, true]) {
    const size = low ? 768 : 1024;
    const sheet = canvas(size * 2);
    for (let kind = 0; kind < 4; kind++) {
      projectShoot(ctx(sheet), image, makeShoot(kind, low), shootProjection, kind, low, size);
    }
    await sharp(sheet.toBuffer('image/png'))
      .resize(size, size)
      .webp({ quality: 90, alphaQuality: 96, effort: 5 })
      .toFile(low ? 'art/boughs-low.webp' : 'art/boughs.webp');
  }
}

(async () => {
  if (src === '--canopy') return canopy();
  const oak = makeSet(
    await botanical('island_tree_01_leaves', [
      [1, 2, 37, 110],
      [40, 1, 49, 103],
      [90, 1, 34, 94],
      [128, 2, 41, 95],
      [172, 1, 41, 108],
    ]),
    1.22
  );
  const ash = makeSet(
    await botanical('nettle_plant', [
      [4, 14, 46, 51, 1],
      [4, 143, 54, 44, 1],
      [94, 158, 56, 60],
      [8, 76, 53, 45, 1],
    ]),
    1.28
  );
  const pine = makeSet(
    await botanical('fir_tree_01_twig', [
      [46, 10, 63, 69],
      [166, 7, 77, 89],
      [78, 101, 83, 100],
      [162, 112, 63, 103],
    ]),
    1.45,
    0.9
  );
  const fern = makeSet(
    await botanical('fern_02', [
      [17, 27, 51, 221],
      [77, 4, 45, 195],
      [177, 22, 44, 210],
    ]),
    1.17
  );
  const mapleSet = makeSet([maple()], 1.02);
  const branches = [makeBough(oak, 0), makeBough(ash, 1), makeBough(pine, 2), makeBough(mapleSet, 3)];
  await atlas(
    [
      makeGrass(),
      makeGrass(true),
      at(fern, 6),
      at(fern, 7),
      shrubs(ash, 13),
      shrubs(oak, 9),
      shrubs(oak, 9, 1),
      at(oak, 7),
      at(mapleSet, 6),
      at(ash, 7),
      at(pine, 8),
      at(oak, 4),
    ],
    4,
    384,
    'plants'
  );
  await canopy();
  await atlas(
    branches.map((b, k) => forestTree(b, k === 2, k)),
    2,
    512,
    'woodline'
  );
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
