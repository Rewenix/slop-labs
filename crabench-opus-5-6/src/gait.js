// Walking. Feet are planted in the world and stay put until it is their turn to step;
// the body is carried along above them. Crabs go sideways, so that is what the steering prefers.
import { Vector3 } from 'three';
import { COXA, STANCE } from './anatomy.js';

const TAU = Math.PI * 2,
  clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  ease = t => t * t * (3 - 2 * t);
export const wrap = a => {
  a = (a + Math.PI) % TAU;
  return a < 0 ? a + Math.PI : a - Math.PI;
};
const toward = (x, y, d) => x + clamp(y - x, -d, d);

export class Walker {
  constructor(rig, ground, obstacles, onPlant) {
    this.rig = rig;
    this.ground = ground;
    this.obstacles = obstacles;
    this.onPlant = onPlant;
    this.x = 0;
    this.z = 0;
    this.yaw = 0;
    this.vx = 0;
    this.vz = 0;
    this.spin = 0;
    this.phase = 0;
    this.speed = 0;
    this.goal = null;
    this.face = null;
    this.height = STANCE;
    this.pitch = 0;
    this.roll = 0;
    this.arena = 40;
    this.h = STANCE;
    this.hv = 0;
    this.p = 0;
    this.pv = 0;
    this.r = 0;
    this.rv = 0;
    this.y = ground.y(0, 0);
    this.dig = 0;
    this.digT = 0;
    this.shake = 0;
    this.t = 0;
    this.legs = rig.legs.map((leg, k) => ({
      leg,
      k,
      off: (((leg.i + (leg.side > 0 ? 0 : 1)) % 2) * 0.5 + leg.i * 0.075) % 1,
      up: false,
      t: 0,
      dur: 0.2,
      from: new Vector3(),
      pos: leg.foot,
      jx: 0,
      jz: 0,
      wait: 0,
    }));
    for (const l of this.legs) {
      this.home(l, this.x, this.z, this.yaw, l.pos);
      l.pos.y = this.floor(l.pos.x, l.pos.z) - 0.08;
    }
    this.place();
  }
  floor(x, z) {
    // ground height, or the top of a pebble if the foot comes down on one
    let y = this.ground.y(x, z);
    for (const o of this.obstacles) {
      const dx = x - o.x,
        dz = z - o.z,
        q = (dx * dx + dz * dz) / (o.r * o.r);
      if (q < 1) y = Math.max(y, o.y + o.h * Math.sqrt(1 - q));
    }
    return y;
  }
  home(l, x, z, yaw, out, reach = 1) {
    const L = l.leg.L,
      C = COXA[l.leg.i + 1].p,
      a = L.yaw,
      R = L.reach * reach,
      lx = l.leg.side * (C[0] + R * Math.cos(a)),
      lz = C[2] + R * Math.sin(a),
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    return out.set(x + lx * c + lz * s, 0, z - lx * s + lz * c);
  }

  // speed in cm/s; `face` fixes the final heading (radians), otherwise the crab keeps whatever is comfortable
  go(x, z, speed = 11, face = null) {
    const d = Math.hypot(x, z),
      k = d > this.arena ? this.arena / d : 1;
    x *= k;
    z *= k;
    for (const o of this.obstacles)
      if (o.h > 1.1) {
        // never aim for the inside of a stone
        let dx = x - o.x,
          dz = z - o.z,
          q = Math.hypot(dx, dz);
        const m = o.r + 4.6;
        if (q >= m) continue;
        if (q < 1) {
          dx = this.x - o.x;
          dz = this.z - o.z;
          q = Math.hypot(dx, dz) || 1;
        }
        x = o.x + (dx / q) * m;
        z = o.z + (dz / q) * m;
      }
    this.goal = { x, z, speed };
    this.face = face;
  }
  turn(yaw) {
    this.face = yaw;
  }
  stop() {
    this.goal = null;
  }
  get moving() {
    return !!this.goal || Math.hypot(this.vx, this.vz) > 0.6;
  }

  update(dt) {
    this.t += dt;
    this.splay = clamp(1 - (this.h - STANCE) * 0.11, 0.86, 1.03);
    let wx = 0,
      wz = 0,
      want = this.face;
    if (this.goal) {
      const g = this.goal,
        dx = g.x - this.x,
        dz = g.z - this.z,
        d = Math.hypot(dx, dz);
      if (d < 0.35) {
        this.goal = null;
      } else {
        const ux = dx / d,
          uz = dz / d; // either flank can lead; take the smaller turn
        const a = Math.atan2(-uz, ux),
          b = a + Math.PI,
          side = Math.abs(wrap(a - this.yaw)) < Math.abs(wrap(b - this.yaw)) ? a : b;
        if (want === null || d > 7) want = side;
        const err = Math.abs(wrap(side - this.yaw)),
          along = this.face !== null && d <= 7 ? 0.55 : 0.3 + 0.7 * Math.pow(Math.cos(Math.min(err, 1.57)), 2);
        const surge = 0.86 + 0.14 * Math.sin(this.t * 5.1) + (g.speed > 20 ? 0.12 * Math.sin(this.t * 2.3 + 1) : 0);
        const v = Math.min(g.speed * along * surge, Math.sqrt(2 * 46 * d));
        wx = ux * v;
        wz = uz * v;
      }
    }
    const acc = (this.goal ? 95 : 130) * dt;
    this.vx = toward(this.vx, wx, acc);
    this.vz = toward(this.vz, wz, acc);
    const e = want === null ? 0 : wrap(want - this.yaw),
      fast = this.goal && this.goal.speed > 20 ? 3.8 : 2.1;
    this.spin = toward(this.spin, Math.abs(e) < 0.02 ? 0 : clamp(e * 5, -fast, fast), 16 * dt);
    if (want !== null && !this.goal && Math.abs(e) < 0.03) this.face = null;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.yaw = wrap(this.yaw + this.spin * dt);
    for (const o of this.obstacles)
      if (o.h > 1.1) {
        const dx = this.x - o.x,
          dz = this.z - o.z,
          d = Math.hypot(dx, dz),
          m = o.r + 4.2;
        if (d < m && d > 1e-3) {
          // slide round it, on whichever side is shorter
          this.x = o.x + (dx / d) * m;
          this.z = o.z + (dz / d) * m;
          if (this.goal) {
            const tx = -dz / d,
              tz = dx / d,
              s = tx * (this.goal.x - this.x) + tz * (this.goal.z - this.z) < 0 ? -1 : 1,
              v = this.goal.speed * 0.7 * dt;
            this.x += tx * s * v;
            this.z += tz * s * v;
          }
        }
      }
    this.speed = Math.hypot(this.vx, this.vz);
    const s = this.speed + Math.abs(this.spin) * 4.5;
    this.steps(dt, s);
    // body springs: weight, bounce and lean
    const run = Math.min(1, s / 22),
      ph = this.phase * TAU,
      cy = Math.cos(this.yaw),
      sy = Math.sin(this.yaw),
      side = (this.vx * cy - this.vz * sy) / 30,
      fwd = (this.vx * sy + this.vz * cy) / 30;
    let H = this.height + Math.sin(ph * 2) * 0.075 * run + Math.sin(this.t * 1.35) * 0.022,
      P = this.pitch + fwd * 0.1 + Math.sin(this.t * 0.9) * 0.006,
      R = this.roll - side * 0.13 + Math.sin(ph) * 0.028 * run;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const k = Math.min(1, this.shake * 4);
      R += Math.sin(this.t * 58) * 0.045 * k;
      P += Math.cos(this.t * 51) * 0.03 * k;
    }
    if (this.dig > 0) {
      this.digT += dt;
      R += Math.sin(this.digT * 11) * 0.11 * this.dig;
      P += Math.sin(this.digT * 7.3 + 1) * 0.05 * this.dig;
      H += Math.sin(this.digT * 22) * 0.05 * this.dig;
    }
    const spring = (x, v, to, k, c) => {
      const n = Math.max(1, Math.ceil(dt * 120)),
        h = dt / n;
      for (let i = 0; i < n; i++) {
        v += (k * (to - x) - c * v) * h;
        x += v * h;
      }
      return [x, v];
    };
    [this.h, this.hv] = spring(this.h, this.hv, H, 150, 19);
    [this.p, this.pv] = spring(this.p, this.pv, P, 120, 17);
    [this.r, this.rv] = spring(this.r, this.rv, R, 140, 18);
    this.place(dt);
  }

  steps(dt, s) {
    const going = s > 0.9 && !this.dig,
      f = clamp(1.1 + s * 0.118, 1.1, 5),
      swing = 0.42 + 0.06 * Math.min(1, s / 25);
    if (going) this.phase = (this.phase + f * dt) % 1;
    let air = 0;
    for (const l of this.legs) if (l.up) air++;
    for (const l of this.legs) {
      const p = (this.phase + l.off) % 1,
        stance = (1 - swing) / f;
      if (!l.up) {
        l.wait -= dt;
        this.home(l, this.x, this.z, this.yaw, _h, this.splay || 1);
        const off = Math.hypot(_h.x - l.pos.x, _h.z - l.pos.z);
        const due = going && p < swing * 0.6 && off > 0.25,
          stray = !going && !this.dig && off > 0.75 && air < 2 && l.wait < 0,
          tooFar = (off > 2.9 || l.leg.stretch > 0.97) && air < 5;
        if (due || stray || tooFar) {
          l.up = true;
          l.t = 0;
          l.from.copy(l.pos);
          l.dur = going ? clamp(swing / f, 0.1, 0.3) : 0.26;
          l.jx = (Math.random() - 0.5) * 0.35;
          l.jz = (Math.random() - 0.5) * 0.35;
          l.lift = going ? 0.75 + 0.5 * Math.min(1, s / 25) + Math.random() * 0.25 : 0.65;
          air++;
        }
      }
      if (l.up) {
        l.t = Math.min(1, l.t + dt / l.dur);
        const left = (1 - l.t) * l.dur,
          ahead = left + (going ? stance * 0.5 : 0); // aim for where the hip will be half-way through the next stance
        this.home(
          l,
          this.x + this.vx * ahead,
          this.z + this.vz * ahead,
          this.yaw + this.spin * ahead,
          _h,
          this.splay || 1,
        );
        _h.x += l.jx;
        _h.z += l.jz;
        _h.y = this.floor(_h.x, _h.z) - 0.08;
        const u = ease(l.t),
          arc = Math.pow(Math.sin(Math.PI * Math.pow(l.t, 0.92)), 1.3),
          tuck = 0.055 * arc;
        l.pos.lerpVectors(l.from, _h, u);
        l.pos.x += (this.x - l.pos.x) * tuck;
        l.pos.z += (this.z - l.pos.z) * tuck;
        l.pos.y += l.lift * arc;
        if (l.t >= 1) {
          l.up = false;
          l.wait = 0.12 + Math.random() * 0.2;
          l.pos.copy(_h);
          this.onPlant?.(l, Math.min(1, 0.35 + s / 30));
        }
      }
    }
    if (this.dig > 0)
      for (const l of this.legs) {
        // shuffling down into the sand: legs reach out flat and paddle under the surface
        this.home(l, this.x, this.z, this.yaw, _h, 1.1 - 0.22 * this.sink);
        const w = Math.sin(this.digT * 11 + l.k * 1.7) * 0.55 * this.dig;
        _h.x += Math.cos(this.yaw + l.k) * w;
        _h.z += Math.sin(this.yaw + l.k) * w;
        _h.y = this.floor(_h.x, _h.z) - 0.08 - 6.2 * this.sink;
        l.up = false;
        l.pos.lerp(_h, 1 - Math.exp(-dt * 7));
      }
  }
  sink = 0;

  place(dt = 0) {
    const g = this.ground,
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw),
      y = (g.y(this.x + 3, this.z) + g.y(this.x - 3, this.z) + g.y(this.x, this.z + 3) + g.y(this.x, this.z - 3)) / 4;
    this.y += (y - this.y) * (dt ? 1 - Math.exp(-dt * 9) : 1);
    const sx = (g.y(this.x + 4 * c, this.z - 4 * s) - g.y(this.x - 4 * c, this.z + 4 * s)) / 8,
      sz = (g.y(this.x + 4 * s, this.z + 4 * c) - g.y(this.x - 4 * s, this.z - 4 * c)) / 8;
    this.rig.root.position.set(this.x, this.y, this.z);
    this.rig.root.rotation.y = this.yaw;
    this.rig.body.position.y = this.h;
    this.rig.body.rotation.set(this.p - sz * 0.7, 0, this.r + sx * 0.7);
  }
}
const _h = new Vector3();
