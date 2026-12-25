import { clinging } from './motion.js';
import { clamp, damp, flat, lerp, random, sat, smooth, wrap, TAU } from './math.js';
import { trunkAt } from './forests.js';
const { hypot, abs, sin, cos, atan2, max, round } = Math;

// Fox paths use a shared clearance map. A chase recomputes the downhill direction
// to the player's cell twice per second. Sliding handles the last few centimeters.
class Trails {
  constructor(w) {
    this.w = w;
    const r = (this.r = Math.ceil(w.map.radius + 1));
    const n = (this.n = 2 * r + 1);
    this.pass = new Uint8Array(n * n);
    this.cost = new Uint16Array(n * n);
    this.queue = new Uint16Array(n * n);
    this.clock = 0;
    for (let i = 0; i < n * n; i++) {
      const x = (i % n) - r,
        z = Math.floor(i / n) - r;
      this.pass[i] = +(hypot(x, z) < r - 1 && this.clear(x, z));
    }
  }
  clear(x, z) {
    if (this.w.shore(x, z) < 0.06) return false;
    for (const t of this.w.trees) {
      if ((x - t.x) ** 2 + (z - t.z) ** 2 < (t.r * 1.12 + 0.34) ** 2) return false;
    }
    for (const a of this.w.rocks) {
      if (a.r * a.k > 0.48 && (x - a.x) ** 2 + (z - a.z) ** 2 < (a.r + 0.12) ** 2) return false;
    }
    for (const l of this.w.landmarks) {
      if (l.dist(x, z) > 0.8) continue;
      const s = sin(l.angle),
        c = cos(l.angle),
        u = (x - l.x) * c - (z - l.z) * s,
        v = (x - l.x) * s + (z - l.z) * c;
      if (
        l.colliders?.some(
          (b) =>
            b.bottom < 1.23 && b.top > 0.3 && abs(b.x - u) < b.w / 2 + 0.24 && abs(b.z - v) < b.d / 2 + 0.24
        )
      )
        return false;
    }
    return true;
  }
  index(x, z) {
    return this.r + round(x) + (this.r + round(z)) * this.n;
  }
  nearest(x, z) {
    let idx = this.index(x, z);
    if (this.pass[idx]) return idx;
    for (let radius = 1; radius <= 19; radius++) {
      for (let j = 0; j < 20; j++) {
        idx = this.index(x + radius * sin((j * TAU) / 20), z + radius * cos((j * TAU) / 20));
        if (this.pass[idx]) return idx;
      }
    }
    return -1;
  }
  guide(p, dt) {
    this.clock -= dt;
    if (this.clock > 0) return;
    const dest = this.nearest(p.x, p.z);
    const { queue, pass, cost, n } = this;
    this.clock = 0.39;
    cost.fill(65535);
    if (dest < 0) return;
    cost[dest] = 0;
    queue[0] = dest;
    let tail = 1;
    for (let head = 0; head < tail; head++) {
      const ix = queue[head],
        next = cost[ix] + 1;
      for (let j = 0; j < 4; j++) {
        const k = ix + (j === 0 ? -1 : j === 1 ? 1 : j === 2 ? -n : n);
        if (pass[k] && next < cost[k]) {
          cost[k] = next;
          queue[tail++] = k;
        }
      }
    }
  }
  pursue(f, p) {
    const ang = atan2(p.x - f.x, p.z - f.z);
    if (flat(f, p) < 2.52) return ang;
    let target = ang,
      best = Infinity;
    for (let j = 0; j < 16; j++) {
      const a = ang + (j * TAU) / 16,
        dx = sin(a),
        dz = cos(a);
      const ix = this.index(f.x + dx * 2.15, f.z + dz * 2.15);
      if (!this.pass[ix] || !this.pass[this.index(f.x + dx, f.z + dz)]) continue;
      const score = this.cost[ix] - 1.86 * cos(ang - a) - cos(a - f.yaw) * 0.57;
      if (score < best) {
        best = score;
        target = a;
      }
    }
    return target;
  }
}
function foxAt(trails, x, z, side) {
  const idx = trails.nearest(x, z);
  x = (idx % trails.n) - trails.r;
  z = Math.floor(idx / trails.n) - trails.r;
  return {
    x,
    z,
    y: trails.w.height(x, z),
    yaw: Math.PI,
    speed: 0,
    turn: 0,
    alert: 0,
    attack: 0,
    side,
    cooldown: 1,
    mode: 'wander',
    goal: null,
    time: 0,
    stuck: 0,
    kind: 'fox',
    pitch: 0,
    roll: 0,
    phase: 0,
    warning: false,
  };
}
export class Hunt {
  constructor(w, practice) {
    this.w = w;
    this.rnd = random(w.map.seed + 123);
    this.practice = practice;
    this.trails = new Trails(w);
    this.foxes = [foxAt(this.trails, 12, 3, 1)];
    if (w.map.id > 0) this.foxes.push(foxAt(this.trails, -19, 18, -1));
    this.grace = 4;
    this.hawk = {
      x: -19,
      y: 27,
      z: -8,
      speed: 0,
      yaw: 0,
      roll: 0,
      pitch: 0,
      angle: 4.15,
      turn: 0,
      attack: 0,
      alert: 0,
      timer: 17 - w.map.id * 3,
      mode: 'circle',
      kind: 'hawk',
      warning: false,
    };
    this.threat = null;
  }
  step(dt, game) {
    this.threat = null;
    this.grace -= dt;
    this.trails.guide(game.p, dt);
    for (const f of this.foxes) this.fox(dt, f, game);
    this.bird(dt, this.hawk, game);
  }
  fox(dt, f, g) {
    const p = g.p,
      cfg = this.w.map,
      t = this.trails;
    const d = flat(p, f),
      nearGround = p.y - p.ground < 1.55 && !clinging(p);
    const hunting =
      !this.practice &&
      this.grace <= 0 &&
      g.invincible <= 0.15 &&
      nearGround &&
      !p.water &&
      (d < (f.mode === 'wander' ? 19 : 31) + cfg.id * 4 || g.time > 30);
    f.time += dt;
    f.cooldown -= dt;
    let direction = f.yaw,
      rate = 1.42;
    if (f.mode === 'pounce') {
      f.attack = sin(Math.PI * sat(f.time / 0.53));
      rate = 9.35;
      if (d < 1.28 && abs(f.y + 0.63 - p.y) < 1.07 && nearGround) g.hit(f);
      if (f.time > 0.53 || !hunting) {
        f.mode = 'rest';
        f.time = 0;
        f.cooldown = 3.6;
      }
    } else if (f.mode === 'rest') {
      f.attack = 0;
      rate = 0;
      if (f.time > 1.18) f.mode = 'wander';
    } else if (hunting) {
      if (f.mode !== 'chase') {
        f.mode = 'chase';
        f.time = 0;
      }
      direction = t.pursue(f, p);
      rate = (5.23 + cfg.id * 0.6) * smooth(-0.36, 0.74, f.time);
      if (
        f.cooldown <= 0 &&
        d <= 3.45 &&
        abs(f.y - p.y) < 1.59 &&
        f.time > 1.35 &&
        abs(wrap(direction - f.yaw)) < 0.4
      ) {
        f.mode = 'pounce';
        f.time = 0;
      }
    } else {
      if (f.mode === 'chase') {
        f.mode = 'wander';
        f.time = 0;
        f.goal = null;
      }
      if (!f.goal || flat(f, f.goal) < 2 || f.time > 6) {
        const dist = this.rnd.r(10, 25),
          a = this.rnd() * TAU;
        f.goal = { x: sin(a) * dist + p.x * 0.39, z: cos(a) * dist + p.z * 0.39 };
        f.time = 0;
      }
      direction = atan2(f.goal.x - f.x, f.goal.z - f.z);
    }
    const warning = !this.practice && (f.mode === 'chase' || f.mode === 'pounce') && d < 17;
    if (warning && !f.warning) g.emit('bark', { predator: f });
    f.warning = warning;
    if (f.warning && (!this.threat || d < flat(this.threat, p))) this.threat = f;
    f.alert = damp(f.alert, hunting ? 1 : 0, 5, dt);
    f.speed = damp(f.speed, rate, 9, dt);
    f.turn = clamp(wrap(direction - f.yaw) * 1.5, -1, 1);
    f.yaw += clamp(wrap(direction - f.yaw), -5.3 * dt, 5.3 * dt);
    const delta = f.speed * dt;
    let moved = false;
    for (const off of [0, 0.49, -0.49, 1.08, -1.08, 1.53, -1.53, 2.5, -2.5, Math.PI]) {
      const x = f.x + sin(f.yaw + off) * delta,
        z = f.z + cos(f.yaw + off) * delta;
      if (t.clear(x, z) && hypot(x, z) < cfg.radius - 0.35) {
        f.x = x;
        f.z = z;
        moved = true;
        if (off) f.yaw += off * dt * 6.2;
        break;
      }
    }
    if (!moved || abs(f.turn) > 0.9) f.stuck += dt;
    else f.stuck = max(0, f.stuck - 2 * dt);
    if (f.stuck > 0.89) {
      f.goal = null;
      f.stuck = 0;
    }
    // Give way when a sprint crosses the fox's wind-up. A committed
    // pounce keeps its line and uses the hit test above.
    if (nearGround && f.mode !== 'pounce' && abs(f.y - p.y) < 0.8) {
      const gap = flat(f, p);
      if (gap < 0.88) {
        const x = p.x + ((f.x - p.x) * 0.88) / max(0.001, gap),
          z = p.z + ((f.z - p.z) * 0.88) / max(0.001, gap);
        if (t.clear(x, z) && hypot(x, z) < cfg.radius - 0.35) {
          f.x = x;
          f.z = z;
        }
      }
    }
    const h = this.w.height;
    const dy =
      h(f.x + sin(f.yaw) * 0.58, f.z + cos(f.yaw) * 0.58) -
      h(f.x - sin(f.yaw) * 0.58, f.z - cos(f.yaw) * 0.58);
    f.y = h(f.x, f.z) + 0.018;
    f.pitch = damp(f.pitch, clamp(-dy * 0.74, -0.55, 0.55), 10, dt);
  }
  safe(p) {
    if (clinging(p) || p.y - p.ground < 1.56) return true;
    const w = this.w;
    for (const l of w.landmarks)
      if (l.kind === 'tower' && l.dist(p.x, p.z) < 1 && p.y - l.y < 13.2) return true;
    for (const t of w.trees) {
      if (abs(t.x - p.x) > 5 || abs(t.z - p.z) > 5 || p.y > t.y + t.maxH) continue;
      const trunk = trunkAt(t, p.y - t.y);
      if (flat(trunk, p) < trunk.r + 1.47) return true;
    }
    return false;
  }
  bird(dt, b, g) {
    const p = g.p,
      cfg = this.w.map;
    const prev = { x: b.x, y: b.y, z: b.z };
    const safe = this.safe(p) || g.invincible > 0;
    b.timer -= dt;
    if (b.mode === 'circle') {
      b.angle += 0.48 * dt;
      const x = sin(b.angle) * 18 + 0.68 * p.x,
        z = cos(b.angle) * 18 + 0.68 * p.z;
      b.x = damp(b.x, x, 1.6, dt);
      b.z = damp(b.z, z, 1.6, dt);
      b.y = damp(b.y, max(26, p.y + 12) + sin(b.angle * 3) * 2.1, 1, dt);
      b.attack = 0;
      if (!this.practice && b.timer <= 0 && !safe && this.grace < 0) {
        b.mode = 'mark';
        b.timer = 1.75;
        b.warning = true;
        g.emit('screech', { predator: b });
      }
    } else if (b.mode === 'mark') {
      b.x = damp(b.x, p.x, 0.37, dt);
      b.z = damp(b.z, p.z, 0.37, dt);
      b.y = damp(b.y, p.y + 13, 1.68, dt);
      if (safe) {
        b.mode = 'leave';
        b.timer = 1.7;
        b.yaw = atan2(p.x - b.x, p.z - b.z);
      } else if (b.timer <= 0) {
        b.mode = 'dive';
        b.timer = 0.92;
        b.origin = { x: b.x, z: b.z, y: b.y };
        // Commit once. Continuing in a straight line is risky, but banking
        // after the warning always lets the player break the intercept.
        const lead = 0.85 + 0.02 * cfg.id;
        b.end = {
          x: p.x + p.vx * lead,
          z: p.z + p.vz * lead,
          y: max(p.ground + 1.14, p.y + 0.53 + p.vy * (0.75 + 0.04 * cfg.id)),
        };
      }
    } else if (b.mode === 'dive') {
      const u = sat(1 - b.timer / 0.92),
        t = u * (0.62 + 0.38 * u);
      b.x = lerp(b.origin.x, b.end.x, t);
      b.z = lerp(b.origin.z, b.end.z, t);
      b.y = max(this.w.height(b.x, b.z) + 1.2, lerp(b.origin.y, b.end.y, t * t * (2 - t)));
      b.attack = smooth(0.3, 1, u);
      if (!safe && flat(b, p) < 1.57 && abs(b.y - p.y - 0.72) < 1.52) {
        g.hit(b);
        b.timer = 0;
      }
      if (b.timer <= 0 || safe) {
        b.mode = 'leave';
        b.timer = 1.84;
      }
    } else {
      b.attack = damp(b.attack, 0, 6, dt);
      b.x += sin(b.yaw) * 10 * dt;
      b.z += cos(b.yaw) * 10 * dt;
      b.y = max(this.w.height(b.x, b.z) + 1.2, b.y + 11.5 * dt);
      if (b.timer <= 0) {
        b.angle = atan2(b.x - 0.68 * p.x, b.z - 0.68 * p.z);
        b.mode = 'circle';
        b.timer = this.rnd.r(11, 17) - cfg.id * 2.0;
      }
    }
    b.warning = b.mode === 'mark' || b.mode === 'dive';
    if (b.warning) this.threat = b;
    b.alert = damp(b.alert, b.warning ? 1 : 0, 4, dt);
    const dx = b.x - prev.x,
      dz = b.z - prev.z,
      dy = b.y - prev.y;
    let targetYaw = b.mode === 'mark' ? atan2(p.x - b.x, p.z - b.z) : atan2(dx, dz);
    const turn = wrap(targetYaw - b.yaw);
    b.turn = damp(b.turn, clamp(turn * 2, -1, 1), 6, dt);
    b.yaw += turn * (1 - Math.exp(-dt * 12.7));
    b.roll = damp(b.roll, -b.turn * 0.62, 8, dt);
    b.pitch = damp(b.pitch, clamp(-atan2(dy, hypot(dx, dz)), -0.84, 1.22), 8, dt);
    b.speed = hypot(dx, dy, dz) / dt;
  }
}
