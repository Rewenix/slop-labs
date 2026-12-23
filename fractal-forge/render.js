// Chaos game: each step maps the last point using a randomly chosen affine rule.
onmessage = ({ data: { rules, colors, width, height, zoom, panX, panY } }) => {
  let seed = 19387924;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  let sum = 0;
  const transforms = rules.map(([a, b, tx, c, d, ty, weight], i) => {
    sum += weight;
    const hex = parseInt(colors[i % colors.length], 16);
    return { a, b, tx, c, d, ty, threshold: sum, r: hex >> 16, g: (hex >> 8) & 255, bColor: hex & 255 };
  });
  let x = 0, y = 0, r = 0, g = 0, b = 0;
  function advance() {
    const target = random() * sum;
    let i = 0;
    while (target >= transforms[i].threshold) i++;
    const t = transforms[i];
    const nextX = t.a * x + t.b * y + t.tx;
    y = t.c * x + t.d * y + t.ty;
    x = nextX;
    r += 0.55 * (t.r - r);
    g += 0.55 * (t.g - g);
    b += 0.55 * (t.bColor - b);
  }

  // Warm up and measure bounds before rendering to fit arbitrary user formulas.
  for (let i = 0; i < 128; i++) advance();
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  for (let i = 0; i < 30000; i++) {
    advance();
    left = Math.min(left, x); right = Math.max(right, x);
    bottom = Math.min(bottom, y); top = Math.max(top, y);
  }
  const span = Math.max(right - left, top - bottom);
  if (!Number.isFinite(span) || span > 1e6 || span < 1e-10) {
    postMessage({error: 'No visible shape. Try smaller scales or vary the offsets.'});
    return;
  }
  const scale = 0.9 * zoom * Math.min(width / (right - left), height / (top - bottom));
  const ox = width * (0.5 + panX) - (left + right) * 0.5 * scale;
  const oy = height * (0.5 + panY) + (top + bottom) * 0.5 * scale;
  const area = width * height;
  const values = new Float32Array(area * 4);
  const target = Math.round(area * Math.min(6, 2 * zoom));
  let hits = 0;
  for (let i = 0; i < target; i++) {
    advance();
    const u = Math.floor(x * scale + ox);
    const v = Math.floor(oy - y * scale);
    if (u >= 0 && u < width && v >= 0 && v < height) {
      const j = (v * width + u) * 4;
      values[j] += r;
      values[j + 1] += g;
      values[j + 2] += b;
      values[j + 3]++;
      hits++;
    }
  }

  // Logarithmic tone mapping brings out sparse filaments alongside dense cores.
  const pixels = new Uint8ClampedArray(area * 4);
  for (let j = 0; j < pixels.length; j += 4) {
    const count = values[j + 3];
    if (count) {
      const brightness = (0.12 + 0.39 * Math.log1p(count)) / count;
      pixels[j] = 18 + brightness * values[j];
      pixels[j + 1] = 9 + brightness * values[j + 1];
      pixels[j + 2] = 39 + brightness * values[j + 2];
    } else {
      pixels[j] = 18; pixels[j + 1] = 9; pixels[j + 2] = 39;
    }
    pixels[j + 3] = 255;
  }
  postMessage({pixels, hits}, [pixels.buffer]);
};
