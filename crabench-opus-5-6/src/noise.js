// Seeded randomness and the two small tiling noise volumes every surface in the scene shares.
import {
  Data3DTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  RepeatWrapping,
  UnsignedByteType,
} from 'three';

export function rng(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fade = t => t * t * t * (t * (t * 6 - 15) + 10);

// Periodic gradient noise on an f×f×f lattice
function lattice(f, rand) {
  const g = new Float32Array(f * f * f * 3);
  for (let i = 0; i < g.length; i += 3) {
    const u = rand() * 2 - 1,
      a = rand() * Math.PI * 2,
      r = Math.sqrt(1 - u * u);
    g[i] = r * Math.cos(a);
    g[i + 1] = r * Math.sin(a);
    g[i + 2] = u;
  }
  return (x, y, z) => {
    x *= f;
    y *= f;
    z *= f;
    const xi = Math.floor(x),
      yi = Math.floor(y),
      zi = Math.floor(z),
      fx = x - xi,
      fy = y - yi,
      fz = z - zi,
      u = fade(fx),
      v = fade(fy),
      w = fade(fz);
    const x0 = ((xi % f) + f) % f,
      x1 = (x0 + 1) % f,
      y0 = ((yi % f) + f) % f,
      y1 = (y0 + 1) % f,
      z0 = ((zi % f) + f) % f,
      z1 = (z0 + 1) % f;
    const d = (X, Y, Z, a, b, c) => {
      const k = ((Z * f + Y) * f + X) * 3;
      return g[k] * a + g[k + 1] * b + g[k + 2] * c;
    };
    const l = (a, b, t) => a + (b - a) * t;
    return l(
      l(
        l(d(x0, y0, z0, fx, fy, fz), d(x1, y0, z0, fx - 1, fy, fz), u),
        l(d(x0, y1, z0, fx, fy - 1, fz), d(x1, y1, z0, fx - 1, fy - 1, fz), u),
        v,
      ),
      l(
        l(d(x0, y0, z1, fx, fy, fz - 1), d(x1, y0, z1, fx - 1, fy, fz - 1), u),
        l(d(x0, y1, z1, fx, fy - 1, fz - 1), d(x1, y1, z1, fx - 1, fy - 1, fz - 1), u),
        v,
      ),
      w,
    );
  };
}
export function periodicFbm(base, octaves, seed, gain = 0.5) {
  const rand = rng(seed),
    o = [];
  let f = base,
    a = 1,
    sum = 0;
  for (let i = 0; i < octaves; i++) {
    o.push([lattice(f, rand), a]);
    sum += a;
    f *= 2;
    a *= gain;
  }
  return (x, y, z = 0.37) => {
    let r = 0;
    for (const [n, w] of o) r += n(x, y, z) * w;
    return r / sum;
  };
}

const volume = (data, n) => {
  const t = new Data3DTexture(data, n, n, n);
  t.format = RGBAFormat;
  t.type = UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
};
const byte = x => Math.max(0, Math.min(255, Math.round(x * 255)));

// Packed bumps: rgb = slope of the surface, a = height. One bump per jittered cell.
export function bumpVolume(n = 64, cells = 7, seed = 5) {
  const rand = rng(seed),
    pts = new Float32Array(cells ** 3 * 5);
  for (let i = 0; i < pts.length; i += 5) {
    pts[i] = 0.18 + 0.64 * rand();
    pts[i + 1] = 0.18 + 0.64 * rand();
    pts[i + 2] = 0.18 + 0.64 * rand();
    pts[i + 3] = 0.4 + 0.24 * rand();
    pts[i + 4] = 0.45 + 0.55 * rand();
  }
  const out = new Uint8Array(n ** 3 * 4),
    s = cells / n;
  let k = 0;
  for (let z = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++, k += 4) {
        const px = (x + 0.5) * s,
          py = (y + 0.5) * s,
          pz = (z + 0.5) * s,
          cx = Math.floor(px),
          cy = Math.floor(py),
          cz = Math.floor(pz);
        let h = 0,
          gx = 0,
          gy = 0,
          gz = 0;
        for (let dz = -1; dz <= 1; dz++)
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const ix = cx + dx,
                iy = cy + dy,
                iz = cz + dz,
                j = ((((iz + cells) % cells) * cells + ((iy + cells) % cells)) * cells + ((ix + cells) % cells)) * 5;
              const ex = px - ix - pts[j],
                ey = py - iy - pts[j + 1],
                ez = pz - iz - pts[j + 2],
                r2 = pts[j + 3] ** 2,
                q = 1 - (ex * ex + ey * ey + ez * ez) / r2;
              if (q > 0) {
                const v = q * q * pts[j + 4];
                if (v > h) {
                  h = v;
                  const m = ((-4 * q) / r2) * pts[j + 4];
                  gx = ex * m;
                  gy = ey * m;
                  gz = ez * m;
                }
              }
            }
        out[k] = byte(gx * 0.1 + 0.5);
        out[k + 1] = byte(gy * 0.1 + 0.5);
        out[k + 2] = byte(gz * 0.1 + 0.5);
        out[k + 3] = byte(h);
      }
  return volume(out, n);
}

// r, g: soft mottling at two scales   b: speckle strength per cell   a: fine tooth
export function cloudVolume(n = 64, seed = 11) {
  const A = periodicFbm(4, 4, seed),
    B = periodicFbm(3, 4, seed + 1, 0.55),
    D = periodicFbm(16, 2, seed + 2, 0.6),
    cells = 9,
    rand = rng(seed + 3),
    pts = new Float32Array(cells ** 3 * 4);
  for (let i = 0; i < pts.length; i += 4) {
    pts[i] = 0.2 + 0.6 * rand();
    pts[i + 1] = 0.2 + 0.6 * rand();
    pts[i + 2] = 0.2 + 0.6 * rand();
    const q = rand();
    pts[i + 3] = q < 0.42 ? 0 : 0.18 + (0.36 * (q - 0.42)) / 0.58;
  }
  const out = new Uint8Array(n ** 3 * 4),
    s = cells / n;
  let k = 0;
  for (let z = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++, k += 4) {
        const u = (x + 0.5) / n,
          v = (y + 0.5) / n,
          w = (z + 0.5) / n,
          px = (x + 0.5) * s,
          py = (y + 0.5) * s,
          pz = (z + 0.5) * s,
          cx = Math.floor(px),
          cy = Math.floor(py),
          cz = Math.floor(pz);
        let sp = 0;
        for (let dz = -1; dz <= 1; dz++)
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const ix = cx + dx,
                iy = cy + dy,
                iz = cz + dz,
                j = ((((iz + cells) % cells) * cells + ((iy + cells) % cells)) * cells + ((ix + cells) % cells)) * 4,
                r = pts[j + 3];
              if (!r) continue;
              const d = Math.hypot(px - ix - pts[j], py - iy - pts[j + 1], pz - iz - pts[j + 2]);
              sp = Math.max(sp, 1 - (d / r) * 0.72);
            }
        out[k] = byte(A(u, v, w) * 1.05 + 0.5);
        out[k + 1] = byte(B(u, v, w) * 1.05 + 0.5);
        out[k + 2] = byte(Math.max(0, sp));
        out[k + 3] = byte(D(u, v, w) * 0.95 + 0.5);
      }
  return volume(out, n);
}

// The carapace is studded with ~7,000 pearly granules. Their positions come from the sculpt;
// here they are drawn into a slope/height/colour map seen from straight above.
export function granuleMap(points, W, H, box, Texture) {
  const h = new Float32Array(W * H),
    pale = new Uint8Array(W * H),
    sx = W / (box[2] - box[0]),
    sz = H / (box[3] - box[1]);
  for (let i = 0; i < points.count; i++) {
    const cx = (points.x[i] - box[0]) * sx,
      cy = (points.z[i] - box[1]) * sz,
      r = points.r[i] * sx,
      hh = points.h[i],
      pl = points.p[i];
    const R = r * 1.25,
      x0 = Math.max(0, Math.floor(cx - R)),
      x1 = Math.min(W - 1, Math.ceil(cx + R)),
      y0 = Math.max(0, Math.floor(cy - R)),
      y1 = Math.min(H - 1, Math.ceil(cy + R));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const q = ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) / (r * r);
        if (q >= 1.5) continue;
        const k = y * W + x,
          v = q < 1 ? Math.sqrt(1 - q * 0.96) * hh : 0;
        if (v > h[k]) h[k] = v;
        const m = pl * Math.max(0, 1 - q * q * 0.75);
        if (m > pale[k]) pale[k] = m;
      }
  }
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const k = y * W + x,
        xm = x ? k - 1 : k,
        xp = x < W - 1 ? k + 1 : k,
        ym = y ? k - W : k,
        yp = y < H - 1 ? k + W : k,
        o = k * 4;
      out[o] = byte((h[xp] - h[xm]) * 0.42 + 0.5);
      out[o + 1] = byte((h[yp] - h[ym]) * 0.42 + 0.5);
      out[o + 2] = byte(h[k]);
      out[o + 3] = pale[k];
    }
  return new Texture(out, W, H);
}
