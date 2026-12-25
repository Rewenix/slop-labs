import { clamp } from './math.js';

const { abs, sign, hypot, min, max } = Math;
// Search only the small patch around an obstructed grip. The axes are
// distance along the wood and angle around it. Each segment must fit the
// squirrel, including halfway through a diagonal move between two boughs.
function path(s, a, along, side, radius, lo, hi, clear, skew = 0) {
  const ds = 0.08,
    da = clamp(0.082 / radius, 0.062, 0.121);
  const axial = !!along,
    d = axial ? along : side,
    turn = side || 1;
  const end = axial ? min(1.05, along < 0 ? s - lo : hi - s) : 0.87;
  const cells = new Set([0]);
  const queue = [{ x: 0, y: 0, s, a }];
  const neighbors = [
    [1, 0],
    [1, 1],
    [1, -1],
    [0, 1],
    [0, -1],
    [-1, 1],
    [-1, -1],
    [-1, 0],
  ];
  for (let i = 0; i < queue.length; i++) {
    const prev = queue[i];
    if ((axial ? prev.s - s : prev.a - a) * d >= end - 0.001) {
      const result = [];
      for (let p = prev; p.prev; p = p.prev) result.unshift(p);
      return result;
    }
    for (const [f, l] of neighbors) {
      const x = prev.x + (axial ? f * d : l),
        y = prev.y + (axial ? l * turn : f * d);
      if (abs(x) > 27 || abs(y) > 50) continue;
      const index = x * 102 + y;
      if (cells.has(index)) continue;
      const h = clamp(s + x * ds, lo, hi),
        b = a + (y + x * skew) * da;
      if (h === prev.s && x !== prev.x) continue;
      if (!clear(h, b)) {
        cells.add(index);
        continue;
      }
      if (!clear((h + prev.s) * 0.5, (b + prev.a) * 0.5)) continue;
      cells.add(index);
      queue.push({ x, y, s: h, a: b, prev });
    }
  }
  // A wedge between two boughs can be narrower than the angle between
  // the first two steps. Aim a finer first step down the open seam.
  if (!skew && queue.length < 6) {
    for (const lean of [0.33, -0.33, 0.66, -0.66]) {
      if (!clear(s - d * ds * 0.5, a - d * lean * da * 0.5)) continue;
      const route = path(s, a, along, side, radius, lo, hi, clear, lean);
      if (route.length) return route;
    }
  }
  return [];
}

// Normal contact sliding handles a single branch. Only a sustained input
// with no progress triggers a route around an inside corner of two branches.
// Releasing or reversing the stick always cancels it immediately.
export class Detour {
  step(dt, id, s, a, forward, right, radius, lo, hi, clear) {
    const along = abs(forward) > 0.28 ? sign(forward) : 0;
    const side = abs(right) > 0.27 ? sign(right) : 0;
    const limit = along > 0 ? hi : lo;
    if ((!along && !side) || (along && abs(limit - s) < 0.017)) {
      this.goal = null;
      return null;
    }
    let m = this.goal;
    if (!m || m.id !== id || m.along !== along || m.side !== side) {
      this.goal = { id, s, a, along, side, time: 0 };
      return null;
    }
    const effort = min(1, hypot(right, forward));
    if (!m.moves) {
      if ((m.time += dt * effort) < 0.21) return null;
      m.time = 0;
      const progress = along ? (s - m.s) * along : (a - m.a) * side;
      m.s = s;
      m.a = a;
      if (progress > 0.11) return null;
      m.moves = path(s, a, along, side, radius, lo, hi, clear);
    }
    while (m.moves.length && abs(m.moves[0].s - s) + abs(m.moves[0].a - a) < 0.00001) m.moves.shift();
    const next = m.moves[0];
    if (!next) {
      this.goal = null;
      return null;
    }
    const ds = next.s - s,
      da = next.a - a;
    const u = min(1, (dt * effort) / max(0.0001, abs(ds) / 5.5, abs(da) / 3.18));
    const h = s + ds * u,
      angle = a + da * u;
    if (!clear(h, angle)) {
      this.goal = null;
      return null;
    }
    return { s: h, a: angle };
  }
}
