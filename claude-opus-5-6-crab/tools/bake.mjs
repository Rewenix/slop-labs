// Paints the crab's textures. Pigment, granules and wear are evaluated in 3D on the same
// surfaces the page meshes, so there are no seams and no stretching.
// Only needed after changing src/anatomy.js or the paint below:
//   npm i --no-save sharp && node tools/bake.mjs            (all sheets)
//   node tools/bake.mjs shell legs                          (some of them)

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  CLAW, GUTTER, LEG, PARTS, SHELL_MAP, backHeight, crust, grooveDepth, outline,
} from '../src/anatomy.js';
import { cells, clamp, fbm, lerp, noise, smooth } from '../src/math.js';

const sharp = createRequire(process.env.SHARP_FROM ?? import.meta.url)('sharp');
const OUT = fileURLToPath(new URL('../textures/', import.meta.url));

const hex = h => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const shade = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

const UMBER = hex(0x4a1c14), RUST = hex(0x86371e), BRICK = hex(0xae5630), CORAL = hex(0xc87849);
const TAN = hex(0xdca06c), CREAM = hex(0xecd6b4), BLUSH = hex(0xd9a07c), JET = hex(0x14100f), HORN = hex(0x3a221a);

/** Raised granules: a dome per cell, sized by the cell's random id. */
function granules(x, y, z, f, seed) {
  const [d, id] = cells(x * f + seed, y * f, z * f);
  const r = 0.34 + 0.28 * id;
  return Math.sqrt(Math.max(0, 1 - (d / r) ** 2));
}

function specks(x, y, z, f, seed, share) {
  const [d, id] = cells(x * f + seed, y * f, z * f);
  return id < share ? smooth(0.42, 0.16, d + 0.16 * noise(x * f * 3, y * f * 3, z * f * 3)) : 0;
}

// Each painter returns { h: fine relief, rgb, ao, rough }.

function paintShell(x, y, z) {
  const dz = z + 0.02, a = Math.atan2(Math.abs(x), dz);
  const s = Math.hypot(x, dz) / outline(a);
  const { notch, inside } = crust(a);
  const groove = grooveDepth(x, z);
  const edge = smooth(0.72, 1, s);
  // Broad pigment is mirror-symmetric, as on real crabs; fine mottling is not.
  const m = Math.abs(x);
  const broad = fbm(m * 2.6 + 4, 1, z * 2.6, 4) * 0.8 + fbm(x * 5, 2, z * 5 + 7, 4) * 0.45;
  const fine = fbm(x * 21, 5, z * 21, 4);

  const cover = clamp(0.55 + 0.5 * fbm(x * 4 + 11, 3, z * 4, 3) + 0.35 * edge - 0.5 * groove);
  const g1 = granules(x, y, z, 40, 3), g2 = granules(x, y, z, 88, 17);
  const pit = specks(x, y, z, 30, 31, 0.3);
  const lobe = edge * inside * (1 - notch);
  const h = 0.0031 * g1 * cover + 0.0011 * g2 - 0.0016 * pit * (1 - cover * 0.6)
    + 0.006 * fbm(x * 9, 8, z * 9, 3) + 0.0012 * fine;

  let c = mix(RUST, BRICK, clamp(0.55 + broad * 1.5));
  c = mix(c, UMBER, clamp(0.5 * smooth(0.02, 0.42, -broad - fine * 0.35) + 0.28 * smooth(0.6, 0.1, s)));
  c = mix(c, CORAL, 0.5 * smooth(0.1, 0.5, broad + fine * 0.5) + 0.32 * edge);
  c = mix(c, TAN, 0.45 * specks(x, y, z, 15, 5, 0.22) * (1 - groove) + 0.55 * lobe * smooth(0.9, 1.01, s));
  c = mix(c, UMBER, 0.42 * specks(x, y, z, 19, 41, 0.3) + 0.4 * edge * notch);
  c = mix(c, CORAL, 0.3 * g1 * cover);
  c = shade(c, 1 + 0.22 * fine - 0.12 * (1 - g1) * cover);
  c = mix(c, UMBER, 0.55 * groove);
  c = mix(c, TAN, 0.16 * smooth(0.35, 0.75, groove) * smooth(0.1, 0.4, fbm(x * 30, 9, z * 30, 2)));

  // Hollows read darker: compare the height here with its surroundings.
  let around = 0;
  for (let i = 0; i < 6; i++) around += backHeight(x + 0.035 * Math.cos(i * 1.047), z + 0.035 * Math.sin(i * 1.047));
  const hollow = clamp((around / 6 - y) * 28);
  const ao = clamp(1 - 0.75 * hollow - 0.18 * (1 - g1) * cover - 0.35 * edge * notch);
  const rough = 0.4 + 0.12 * fbm(x * 7, 4, z * 7, 3) + 0.16 * groove - 0.05 * g1 * cover + 0.06 * pit;
  return { h, rgb: c, ao, rough };
}

function paintLimb(x, y, z, t, up, len, { pale = 0.3, grain = 1, seed = 0 }) {
  const n1 = fbm(x * 6 + seed, y * 9, z * 9, 4), n2 = fbm(x * 24, y * 30 + seed, z * 30, 4);
  const streak = fbm(x * 5 + seed, y * 34, z * 34, 3);
  const g = granules(x + seed, y, z, 52, 7), g2 = granules(x + seed, y, z, 105, 9);
  let c = mix(RUST, BRICK, clamp(0.6 + n1 * 1.4 + streak * 0.5));
  c = mix(c, UMBER, clamp(0.55 * smooth(0.05, 0.4, -n1 - n2 * 0.4)));
  c = mix(c, CORAL, clamp(0.35 * smooth(0, 0.5, n1 + streak * 0.6) + 0.2 * g));
  c = mix(c, TAN, 0.45 * specks(x + seed, y, z, 24, 13, 0.24));
  c = mix(c, BLUSH, clamp(pale * smooth(0.2, -0.9, up + n2 * 0.5)));
  c = shade(c, 1 + 0.2 * n2);
  const h = grain * (0.0016 * g + 0.0007 * g2) + 0.004 * fbm(x * 12 + seed, y * 16, z * 16, 3) + 0.0012 * streak;
  let ao = 1 - 0.16 * (1 - g) * grain;
  // Soft membrane at the root of each joint; a pale worn lip and a dark socket at the far end.
  const root = smooth(0.06, 0.02, t * len), left = (1 - t) * len;
  const lip = smooth(0.05, 0.03, left) * smooth(0.008, 0.016, left), socket = smooth(0.013, 0.004, left);
  c = mix(c, mix(BLUSH, UMBER, 0.35), 0.75 * root);
  c = mix(c, TAN, 0.22 * lip);
  c = mix(c, mix(BLUSH, UMBER, 0.6), 0.85 * socket);
  ao *= (1 - 0.55 * smooth(0.06, 0.0, t * len)) * (1 - 0.55 * socket);
  const rough = 0.42 + 0.12 * n1 + 0.1 * n2 - 0.04 * g + 0.15 * root;
  return { h, rgb: c, ao, rough };
}

function paintLegs(name, x, y, z, v, n) {
  const len = LEG[{ legMerus: 'merus', legCarpus: 'carpus', legPropodus: 'propodus', legDactyl: 'dactyl' }[name]];
  const t = x / len;
  const p = paintLimb(x, y, z, t, n[1], len, { pale: 0.45, seed: len * 71 });
  // Long furrows hold silt and hair roots.
  const side = Math.exp(-(((n[1] - 0.05) / 0.3) ** 2)) * smooth(0.1, 0.3, t) * (1 - smooth(0.85, 0.97, t));
  p.rgb = mix(p.rgb, UMBER, 0.3 * side * (0.6 + noise(x * 40, y * 40, z * 40) * 0.4));
  p.ao *= 1 - 0.22 * side;
  if (name === 'legDactyl') {
    const w = t + 0.05 * noise(x * 20, y * 30, z * 30);
    p.rgb = mix(p.rgb, CORAL, 0.35 * smooth(0.1, 0.6, w));
    p.rgb = mix(p.rgb, HORN, smooth(0.7, 0.86, w));
    p.rgb = mix(p.rgb, JET, 0.6 * smooth(0.86, 0.97, w));
    p.rough = lerp(p.rough, 0.28, smooth(0.72, 0.88, w));
    p.h *= 1 - 0.8 * smooth(0.7, 0.85, w);
  }
  return p;
}

function paintClaws(name, x, y, z, v, n) {
  const len = CLAW[{ clawMerus: 'merus', clawCarpus: 'carpus', clawHand: 'propodus', clawFinger: 'dactyl' }[name]];
  const t = x / len;
  const outer = clamp(0.5 - n[2] * 0.55 + n[1] * 0.45); // the face turned to the world
  const p = paintLimb(x, y, z, t, 1, len, { pale: 0, grain: 0.75 + 0.9 * outer, seed: 3.7 + len * 13 });
  const patch = fbm(x * 4.2, y * 6, z * 6 + 5, 4);
  // Creamy underneath and inside, brick red on top, meeting in ragged marbling.
  const belly = smooth(0.62, 0.12, outer + patch * 0.55);
  p.rgb = mix(p.rgb, mix(CREAM, BLUSH, clamp(0.45 + patch)), 0.85 * belly);
  p.rgb = mix(p.rgb, CORAL, 0.35 * smooth(0.05, 0.4, patch) * (1 - belly));
  p.rgb = mix(p.rgb, TAN, 0.4 * specks(x, y, z, 13, 77, 0.3) * (1 - belly));
  if (name === 'clawHand' || name === 'clawFinger') {
    const start = name === 'clawHand' ? 0.665 + 0.06 * n[1] : 0.4 - 0.07 * n[1];
    const w = t - start + 0.03 * fbm(x * 9, y * 14, z * 14, 3) + 0.012 * noise(x * 50, y * 50, z * 50);
    const halo = smooth(-0.12, 0, w), black = smooth(-0.012, 0.022, w);
    p.rgb = mix(p.rgb, RUST, 0.55 * halo);
    p.rgb = mix(p.rgb, HORN, 0.7 * smooth(-0.045, 0, w));
    p.rgb = mix(p.rgb, JET, black);
    // Biting edges and tips are worn brown.
    p.rgb = mix(p.rgb, HORN, black * 0.7 * smooth(0.88, 1, t + 0.05 * patch));
    p.rough = lerp(p.rough, 0.24 + 0.1 * (0.5 + patch), black);
    p.ao = lerp(p.ao, 1, black * 0.8);
    p.h = lerp(p.h, 0.0025 * fbm(x * 10, y * 20, z * 20, 3) + 0.0006 * noise(x * 60, y * 60, z * 60), black);
  }
  return p;
}

function paintUnder(name, x, y, z, v) {
  if (name === 'mouthDoor') {
    const p = paintLimb(x, y, z, x / 0.235, 1, 0.235, { pale: 0, grain: 0.5, seed: 21 });
    p.rgb = mix(p.rgb, CREAM, 0.3);
    p.rgb = shade(p.rgb, 1 - 0.3 * Math.exp(-(((x / 0.235 - 0.68) / 0.03) ** 2)));
    return p;
  }
  const m = fbm(x * 5, y * 7, z * 5, 4), f = fbm(x * 24, y * 24, z * 24, 3);
  const g = granules(x, y, z, 46, 23);
  const red = smooth(0.42, 0.08, v + m * 0.35);
  let c = mix(CREAM, BLUSH, clamp(0.45 + m));
  c = mix(c, mix(BRICK, CORAL, 0.5 + f), 0.8 * red);
  c = mix(c, TAN, 0.4 * specks(x, y, z, 18, 3, 0.3));
  c = shade(c, 0.94 + 0.2 * f + 0.06 * g);
  const rim = smooth(0.1, 0.0, v);
  // Shadowed channel around the mouth frame.
  const mouth = z > 0.25 ? smooth(0.08, 0.2, v) * (1 - smooth(0.66, 0.76, v)) : 0;
  const channel = mouth * (Math.exp(-(((Math.abs(x) - 0.175) / 0.01) ** 2)) + smooth(0.14, 0.12, Math.abs(x)));
  c = mix(c, UMBER, 0.55 * channel);
  c = mix(c, BRICK, 0.35 * mouth * smooth(0.5, 0.1, Math.abs(x)) * smooth(-0.1, 0.3, m));
  const seam = Math.exp(-(((Math.cos(z * 34) + 1) / 0.16) ** 2)) * smooth(0.65, 0.8, v);
  return {
    h: 0.0016 * g * (0.4 + 0.6 * red) + 0.003 * fbm(x * 10, y * 10, z * 10, 3),
    rgb: shade(c, 1 - 0.35 * rim - 0.25 * seam),
    ao: (1 - 0.5 * channel) * (1 - 0.6 * rim) * (1 - 0.12 * (1 - g)) * (1 - 0.4 * seam),
    rough: 0.48 + 0.12 * m,
  };
}

const SHEETS = {
  shell: { width: 2048, height: 1280 },
  claws: { width: 2048, height: 1024, paint: paintClaws },
  legs: { width: 1536, height: 1024, paint: paintLegs },
  under: { width: 2048, height: 512, paint: paintUnder },
};

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

async function bake(name) {
  const { width: W, height: H, paint } = SHEETS[name];
  const color = new Uint8Array(W * H * 3), normal = new Uint8Array(W * H * 3), surface = new Uint8Array(W * H * 3);
  const relief = new Float32Array(W * H);
  const frame = new Float32Array(W * H); // scale that turns slopes into normals
  const slices = Object.entries(PARTS).filter(([, p]) => p.sheet === name && p.slice);
  const which = i => slices.findIndex(([, p]) => i / W >= p.slice[0] && i / W < p.slice[1]);

  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, tu = (i + 0.5) / W, tv = 1 - (j + 0.5) / H;
    let P, Pu, Pv, out;
    if (name === 'shell') {
      const x = (tu - 0.5) * SHELL_MAP.width, z = SHELL_MAP.z - (tv - 0.5) * SHELL_MAP.depth, e = 2e-3;
      const y = backHeight(x, z);
      Pu = [SHELL_MAP.width, ((backHeight(x + e, z) - backHeight(x - e, z)) / (2 * e)) * SHELL_MAP.width, 0];
      Pv = [0, -((backHeight(x, z + e) - backHeight(x, z - e)) / (2 * e)) * SHELL_MAP.depth, -SHELL_MAP.depth];
      out = paintShell(x, y, z);
    } else {
      const [part, { surface: fn, slice }] = slices[which(i)];
      const span = (slice[1] - slice[0]) * (1 - 2 * GUTTER);
      const u = ((tu - slice[0]) / (slice[1] - slice[0]) - GUTTER) / (1 - 2 * GUTTER);
      const v = clamp(tv, 0.004, 0.996), e = 2e-3;
      P = fn(u, v);
      const a = fn(u - e, v), b = fn(u + e, v), c = fn(u, v - e), d = fn(u, v + e);
      Pu = [0, 1, 2].map(q => (b[q] - a[q]) / (2 * e) / span);
      Pv = [0, 1, 2].map(q => (d[q] - c[q]) / (2 * e));
      const n = cross(Pv, Pu), l = Math.hypot(...n) || 1;
      out = paint(part, P[0], P[1], P[2], v, n.map(q => q / l));
    }
    relief[k] = out.h;
    // three.js scales both tangent directions by the longer one; match that exactly.
    const E = dot(Pu, Pu), F = dot(Pu, Pv), G = dot(Pv, Pv), det = Math.max(1e-9, E * G - F * F);
    const lenU = Math.sqrt(G / det), lenV = Math.sqrt(E / det);
    frame[k] = Math.min(60, Math.max(lenU, lenV));
    for (let q = 0; q < 3; q++) color[k * 3 + q] = clamp(Math.round(out.rgb[q]), 0, 255);
    surface[k * 3] = clamp(out.ao, 0.05, 1) * 255;
    surface[k * 3 + 1] = clamp(out.rough, 0.12, 1) * 255;
  }

  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    const same = o => i + o >= 0 && i + o < W && (name === 'shell' || which(i + o) === which(i));
    const l = same(-1) ? -1 : 0, r = same(1) ? 1 : 0, u = j > 0 ? 1 : 0, d = j < H - 1 ? 1 : 0;
    const hu = ((relief[k + r] - relief[k + l]) / (r - l)) * W;
    const hv = ((relief[k - u * W] - relief[k + d * W]) / (u + d)) * H;
    const nx = clamp(-hu * frame[k], -2, 2), ny = clamp(-hv * frame[k], -2, 2), len = Math.hypot(nx, ny, 1);
    normal[k * 3] = Math.round((nx / len) * 127.5 + 127.5);
    normal[k * 3 + 1] = Math.round((ny / len) * 127.5 + 127.5);
    normal[k * 3 + 2] = Math.round(127.5 / len + 127.5);
  }

  const save = (data, kind, options) => sharp(data, { raw: { width: W, height: H, channels: 3 } })
    .webp({ effort: 6, smartSubsample: true, ...options }).toFile(`${OUT}${name}-${kind}.webp`);
  const files = await Promise.all([
    save(color, 'color', { quality: 86 }), save(normal, 'normal', { quality: 88 }), save(surface, 'surface', { quality: 80 }),
  ]);
  console.log(name, `${W}x${H}`, files.map(f => `${Math.round(f.size / 1024)} KB`).join(', '));
}

const wanted = process.argv.slice(2);
for (const name of wanted.length ? wanted : Object.keys(SHEETS)) await bake(name);
