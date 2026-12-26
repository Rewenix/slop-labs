// What the crab decides to do. Behaviours are little scripts that run a frame at a time
// and can be interrupted; the walker, arms, eyes and mouthparts do the actual moving.
import { Vector3 } from 'three';
import { STANCE } from './anatomy.js';
import { wrap } from './gait.js';
import { MOUTH } from './claws.js';

const rnd = (a, b) => a + Math.random() * (b - a),
  clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  damp = (x, y, k, dt) => x + (y - x) * (1 - Math.exp(-k * dt));
const v = new Vector3(),
  w = new Vector3();

export class Brain {
  constructor(crab, walker, arms, world) {
    Object.assign(this, { crab, walker, arms, world });
    this.rig = crab.rig;
    this.t = 0;
    this.name = 'idle';
    this.rank = 0;
    this.script = this.idle();
    this.dt = 0;
    this.pokes = [];
    this.pointer = null;
    this.interest = 0;
    this.quiet = 0;
    this.eye = [
      { a: 1, to: 1, sx: 0, sy: 0, tx: 0, ty: 0, next: 0 },
      { a: 1, to: 1, sx: 0, sy: 0, tx: 0, ty: 0, next: 0 },
    ];
    this.chew = 0;
    this.chewTo = 0;
    this.flick = [0, 0];
    this.nextFlick = [0.5, 0.9];
    this.gaze = new Vector3(0, 6, 30);
    this.sand = 0;
    this.sandTo = 0;
    this.wet = 0.85;
    this.buried = 0;
    this.on = {};
    this.autopilot = true;
    this.crusher = arms.find(a => a.claw.kind === 'crusher');
    this.cutter = arms.find(a => a.claw.kind === 'cutter');
  }
  // ---- plumbing
  run(name, script, rank = 1) {
    if (rank < this.rank) return false;
    this.release();
    this.name = name;
    this.rank = rank;
    this.script = script;
    this.on.state?.(name);
    return true;
  }
  release() {
    const W = this.walker;
    W.stop();
    W.face = null;
    W.roll = 0;
    if (this.buried < 0.5) {
      this.buried = 0;
      W.height = STANCE;
      W.pitch = 0;
      W.dig = W.sink = 0;
    }
    W.shake = 0;
    this.chewTo = 0;
    for (const e of this.eye) e.to = 1;
    if (this.world.food?.held) this.world.food.drop();
  }
  *wait(s) {
    while (s > 0) {
      s -= this.dt;
      yield;
    }
  }
  *until(f, max = 6) {
    while (!f() && max > 0) {
      max -= this.dt;
      yield;
    }
  }
  both(p, open, k) {
    for (const a of this.arms) a.pose(p, open, k);
  }
  yawTo(x, z) {
    return Math.atan2(x - this.walker.x, z - this.walker.z);
  }
  local(p, side, out = w) {
    out.copy(p).applyMatrix4(this.rig.inv);
    out.x *= side;
    return out;
  } // world point -> body frame of one flank
  near(p, r) {
    return p && Math.hypot(p.x - this.walker.x, p.z - this.walker.z) < r;
  }

  // ---- things it does when nothing is going on
  *idle() {
    this.both('rest', 0.1, 34);
    for (;;) {
      const c = Math.random();
      if (this.interest > 0.55 && this.pointer) {
        yield* this.watch();
        continue;
      }
      if (c < 0.3) yield* this.wait(rnd(0.8, 2.4));
      else if (c < 0.55) {
        const a = Math.random() < 0.6 ? this.cutter : this.crusher;
        yield* this.graze(a);
      } else if (c < 0.68) {
        this.both('guard', 0.22, 30);
        yield* this.wait(rnd(0.5, 1.1));
        this.both('rest', 0.1, 26);
        yield* this.wait(0.8);
      } else if (c < 0.8) {
        for (const a of this.arms) {
          a.openTo = 0.45;
          yield* this.wait(0.16);
          a.openTo = 0.08;
          yield* this.wait(rnd(0.1, 0.4));
        }
      } else if (c < 0.9) {
        this.walker.turn(this.walker.yaw + rnd(-0.5, 0.5));
        yield* this.wait(1.4);
      } else if (this.autopilot && this.quiet > 9) {
        const a = this.walker.yaw + (Math.random() < 0.5 ? 0 : Math.PI) + rnd(-0.4, 0.4),
          d = rnd(5, 13);
        this.both('carry', 0.08, 40);
        let x = this.walker.x + Math.cos(a) * d,
          z = this.walker.z - Math.sin(a) * d;
        if (Math.hypot(x, z) > 26) {
          x *= 0.2;
          z *= 0.2;
        }
        this.walker.go(x, z, rnd(7, 12));
        yield* this.until(() => !this.walker.goal, 5);
        this.both('rest', 0.1, 34);
        yield* this.wait(0.6);
        this.walker.turn(this.world.cameraYaw() + rnd(-0.5, 0.5));
        yield* this.wait(1.2);
      } else yield* this.wait(rnd(0.5, 1.2));
    }
  }
  *graze(arm) {
    // pinch up some sand and pass it to the mouth
    const s = arm.claw.side;
    v.set(rnd(0.2, 1.6), 0, rnd(5.6, 6.7));
    const x = v.x,
      z = v.z;
    const spot = () => {
      w.set(x * s, 0, z).applyMatrix4(this.rig.body.matrixWorld);
      w.y = this.walker.floor(w.x, w.z) + 0.12;
      return this.local(w, s);
    };
    for (let q = 0, n = Math.random() < 0.5 ? 2 : 1; q < n; q++) {
      for (let t = 0; t < 0.42; t += this.dt) {
        arm.reachFor(spot(), 'drop', 0.38, 70);
        yield;
      }
      arm.openTo = 0.06;
      this.world.pick?.(x * s, z);
      yield* this.wait(0.14);
      for (let t = 0; t < 0.55; t += this.dt) {
        arm.reachFor(MOUTH, 'mouth', 0.06, 55);
        yield;
      }
      this.chewTo = 1;
      yield* this.wait(0.35);
    }
    arm.pose('rest', 0.1, 30);
    yield* this.wait(0.7);
    this.chewTo = 0;
  }
  *watch() {
    // something is hovering close by: square up to it, claws ready
    const p = this.pointer;
    if (!p) return;
    const e = wrap(this.yawTo(p.x, p.z) - this.walker.yaw);
    if (Math.abs(e) > 0.55) this.walker.turn(this.walker.yaw + e * 0.85);
    const d = Math.hypot(p.x - this.walker.x, p.z - this.walker.z),
      n = d < 11;
    this.both(n ? 'guard' : 'rest', n ? 0.34 : 0.16, n ? 60 : 34);
    this.walker.height = STANCE + (n ? 0.18 : 0.05);
    this.walker.pitch = n ? -0.07 : 0;
    yield* this.wait(0.35);
    if (!(this.interest > 0.55)) {
      this.walker.height = STANCE;
      this.walker.pitch = 0;
      this.both('rest', 0.1, 30);
    }
  }

  // ---- things you can make it do
  walk(x, z, speed) {
    this.quiet = 0;
    this.run('walk', this.travel(x, z, speed), 1);
  }
  *travel(x, z, speed = null) {
    const d = Math.hypot(x - this.walker.x, z - this.walker.z),
      s = speed || clamp(9 + d * 0.75, 10, 30);
    this.both('carry', s > 18 ? 0.16 : 0.08, 70);
    if (d > 14) yield* this.wait(0.06);
    this.walker.go(x, z, s);
    yield* this.until(() => !this.walker.goal, 9);
    this.both('rest', 0.1, 40);
    yield* this.wait(0.45);
    this.walker.turn(this.world.cameraYaw() + rnd(-0.35, 0.35));
    yield* this.wait(1.1);
    this.done();
  }
  done() {
    this.rank = 0;
    const f = this.world.food;
    if (f?.active && f.landed && !f.held && this.name !== 'eat') {
      this.run('eat', this.eat(f), 1);
      return;
    }
    this.run('idle', this.idle(), 0);
  }

  poke(point, part, side) {
    this.quiet = 0;
    this.pokes = this.pokes.filter(t => this.t - t < 9);
    this.pokes.push(this.t);
    const n = this.pokes.length;
    if (this.buried > 0.5 || this.name === 'bury') {
      if (this.buried > 0.5) this.run('emerge', this.emerge(point), 5);
      return;
    }
    if (part === 'eye') {
      for (const e of this.eye) e.a = Math.min(e.a, 0.3);
    }
    if (n >= 5 && this.rank < 4) {
      this.pokes = [];
      this.run('flee', this.flee(point), 4);
      return;
    }
    if (part === 'claw' && n < 4) {
      this.run('snap', this.snap(point, side), 3);
      return;
    }
    this.run('threat', this.threat(point, n), 3);
  }
  *flinch() {
    for (const e of this.eye) e.to = 0;
    this.walker.height = 1.72;
    this.walker.shake = 0.18;
    this.both('tuck', 0.02, 260);
    this.world.click?.(0.5);
    yield* this.wait(0.26);
  }
  *threat(point, n = 1) {
    const at = point?.clone();
    yield* this.flinch();
    const aim = () => (at ? this.yawTo(at.x, at.z) : this.world.cameraYaw());
    const cam = this.world.cameraYaw();
    this.walker.turn(Math.abs(wrap(aim() - cam)) > 1.2 ? cam : aim() * 0.35 + cam * 0.65);
    for (const e of this.eye) e.to = 1;
    this.walker.height = 2.92;
    this.walker.pitch = -0.23;
    this.both('threat', 0.85, 150);
    yield* this.wait(0.42);
    for (let i = 0, m = 3 + Math.min(n, 3); i < m; i++) {
      const a = this.arms[i % 2];
      this.walker.roll = (i % 2 ? 1 : -1) * 0.09;
      {
        const s = (i % 2 ? 1 : -1) * 1.5,
          W = this.walker;
        W.go(W.x + Math.cos(W.yaw) * s, W.z - Math.sin(W.yaw) * s, 9, W.yaw);
      }
      a.pose(i % 3 === 2 ? 'threat' : 'threatHigh', 0.92, 120);
      this.arms[1 - (i % 2)].pose('threat', 0.8, 90);
      yield* this.wait(0.26);
      if (Math.random() < 0.65) {
        a.openTo = 0;
        yield* this.wait(0.09);
        this.world.click?.(1);
        a.openTo = 0.88;
      }
      yield* this.wait(rnd(0.16, 0.36));
    }
    this.walker.roll = 0;
    this.walker.pitch = -0.08;
    this.walker.height = STANCE + 0.2;
    this.both('guard', 0.4, 40);
    yield* this.wait(1.1);
    this.done();
  }
  *snap(point, side) {
    // lunge and pinch
    const arm = this.arms.find(a => a.claw.side === side) || this.crusher,
      p = point.clone();
    this.walker.pitch = -0.1;
    this.walker.height = STANCE + 0.25;
    arm.pose('guard', 0.95, 200);
    for (const a of this.arms) if (a !== arm) a.pose('guard', 0.5, 90);
    yield* this.wait(0.15);
    for (let t = 0; t < 0.17; t += this.dt) {
      const q = this.local(p, side);
      q.x = clamp(q.x, -0.5, 7);
      q.y = clamp(q.y, -1.8, 5);
      q.z = clamp(q.z + 0.5, 3.4, 8.2);
      arm.reachFor(q, 'guard', 0.95, 420);
      yield;
    }
    arm.ko = 900;
    arm.openTo = 0;
    yield* this.wait(0.07);
    this.world.click?.(1.4);
    this.walker.shake = 0.12;
    yield* this.wait(0.22);
    arm.ko = 260;
    this.pokes.length < 3 ? yield* this.threat(point, 1) : this.done();
  }
  *flee(point) {
    yield* this.flinch();
    for (const e of this.eye) e.to = 0.8;
    const p = point || this.world.camera.position,
      a0 = Math.atan2(this.walker.x - p.x, this.walker.z - p.z),
      W = this.walker;
    let best = null,
      bs = -1e9;
    for (let i = 0; i < 14; i++) {
      const a = a0 + rnd(-1.5, 1.5),
        d = rnd(20, 32),
        x = W.x + Math.sin(a) * d,
        z = W.z + Math.cos(a) * d,
        m = Math.hypot(x, z),
        s =
          -Math.max(0, m - 30) * 3 +
          Math.abs(Math.cos(wrap(Math.atan2(-Math.cos(a), Math.sin(a)) - W.yaw))) * 9 +
          rnd(0, 3);
      if (s > bs) {
        bs = s;
        best = [x, z];
      }
    }
    this.both('carry', 0.3, 160);
    W.go(best[0], best[1], 36);
    yield* this.until(() => !W.goal, 4);
    yield* this.wait(0.25);
    W.turn(this.world.cameraYaw());
    this.both('guard', 0.35, 50);
    yield* this.wait(1.3);
    this.rank = 0;
    this.run('bury', this.bury(5), 3);
  }

  wave() {
    if (this.buried > 0.5) return;
    this.run('brace', this.brace(), 2);
  }
  *brace() {
    this.both('tuck', 0.04, 70);
    this.walker.height = 1.78;
    for (const e of this.eye) e.to = 0.55;
    yield* this.wait(0.4);
    const T = this.world.tide;
    yield* this.until(() => {
      const f = T.front(this.walker.x) - this.walker.z;
      this.walker.roll = Math.sin(this.t * 1.9) * 0.03;
      return f < -4 && T.t > T.w0.x;
    }, 11);
    for (const e of this.eye) e.to = 1;
    this.walker.shake = 0.5;
    this.walker.height = STANCE;
    this.both('carry', 0.12, 40);
    yield* this.wait(0.7);
    this.done();
  }

  dig() {
    this.quiet = 0;
    if (this.buried > 0.5) return this.run('emerge', this.emerge(), 5);
    if (this.name === 'bury' || this.name === 'emerge') return false;
    return this.run('bury', this.bury(16), 3);
  }
  *bury(stay) {
    const W = this.walker;
    this.both('tuck', 0.03, 90);
    yield* this.wait(0.3);
    W.dig = 1;
    W.digT = 0;
    let t = 0;
    const T = 2.9;
    this.world.digging?.(true);
    while (t < T) {
      t += this.dt;
      const u = Math.min(1, t / T),
        e = u * u * (3 - 2 * u);
      this.buried = e;
      W.sink = e;
      W.dig = u > 0.8 ? ((1 - u) / 0.2) * 0.9 + 0.1 : 1;
      W.height = STANCE + (-0.92 - STANCE) * e;
      W.pitch = -0.27 * e;
      this.sandTo = 0.92 * e;
      for (const x of this.eye) x.to = u < 0.85 ? 0.35 : 1;
      this.world.burrow?.(W.x, W.z, W.yaw, this.dt / T, u);
      yield;
    }
    W.dig = 0.02;
    this.buried = 1;
    this.world.digging?.(false);
    this.rank = 1;
    this.on.state?.('buried');
    this.name = 'buried';
    let left = stay;
    while (left > 0) {
      left -= this.dt * (this.interest > 0.5 ? 0.3 : 1);
      if (Math.random() < this.dt * 0.5) {
        const x = this.eye[(Math.random() * 2) | 0];
        x.to = 0.2;
        yield* this.wait(0.18);
        x.to = 1;
      }
      yield;
    }
    yield* this.emerge();
  }
  *emerge(startled) {
    const W = this.walker;
    this.name = 'emerge';
    this.rank = 5;
    this.on.state?.('emerge');
    W.dig = 0.6;
    this.world.digging?.(true);
    let t = 0;
    const T = startled ? 0.55 : 1.25,
      h0 = W.height;
    while (t < T) {
      t += this.dt;
      const u = Math.min(1, t / T),
        e = u * u * (3 - 2 * u);
      this.buried = 1 - e;
      W.sink = 1 - e;
      W.height = h0 + (STANCE + 0.35 - h0) * e;
      W.pitch = -0.27 * (1 - e);
      this.sandTo = 0.92 - 0.3 * e;
      this.world.unburrow?.(W.x, W.z, W.yaw, this.dt / T);
      yield;
    }
    W.dig = 0;
    W.sink = 0;
    this.buried = 0;
    W.shake = 0.85;
    this.sandTo = 0.34;
    this.world.digging?.(false);
    this.world.shakeOff?.();
    this.both('guard', 0.3, 60);
    yield* this.wait(0.4);
    this.world.shakeOff?.();
    this.sandTo = 0.15;
    yield* this.wait(0.5);
    W.height = STANCE;
    this.rank = 3;
    startled ? yield* this.threat(startled, 2) : (yield* this.wait(0.3), this.done());
  }

  feed(food) {
    this.quiet = 0;
    if (this.buried > 0.5) {
      this.run('emerge', this.emergeThenEat(food), 5);
      return;
    }
    this.run('eat', this.eat(food), 3);
  }
  *emergeThenEat(food) {
    const g = this.emerge();
    for (;;) {
      const r = g.next();
      if (r.done || this.walker.dig === 0) break;
      yield;
    }
    this.name = 'eat';
    this.rank = 3;
    this.on.state?.('eat');
    yield* this.eat(food);
  }
  *eat(food) {
    const W = this.walker,
      A = this.crusher,
      B = this.cutter;
    this.walker.height = STANCE + 0.12;
    for (const e of this.eye) e.to = 1;
    yield* this.until(() => food.landed, 3);
    yield* this.wait(0.2);
    const spot = () => {
      const f = food.target,
        d = Math.hypot(W.x - f.x, W.z - f.z) || 1,
        ux = (W.x - f.x) / d,
        uz = (W.z - f.z) / d,
        yaw = Math.atan2(-ux, -uz),
        side = -0.75;
      return { x: f.x + ux * 5.9 - Math.cos(yaw) * side, z: f.z + uz * 5.9 + Math.sin(yaw) * side, yaw };
    };
    this.both('carry', 0.22, 70);
    const s = spot();
    W.go(s.x, s.z, 20, s.yaw);
    yield* this.until(() => !W.goal, 6);
    W.turn(s.yaw);
    yield* this.until(() => W.face === null, 2);
    // take hold, squeeze until the shell gives
    const T = food.target;
    this.both('guard', 0.3, 60);
    for (let t = 0; t < 0.6; t += this.dt) {
      v.copy(T);
      v.y += 0.35;
      A.reachFor(this.local(v, A.claw.side), 'drop', 0.85, 80);
      yield;
    }
    for (let t = 0; t < 0.35; t += this.dt) {
      v.copy(T);
      v.y += 0.3;
      A.reachFor(this.local(v, A.claw.side), 'drop', 0.4, 120);
      yield;
    }
    this.world.click?.(0.7);
    if (!food.cracked) {
      for (let t = 0; t < 0.85; t += this.dt) {
        W.shake = 0.1;
        v.copy(T);
        v.y += 0.3 + Math.sin(this.t * 60) * 0.02;
        A.reachFor(this.local(v, A.claw.side), 'drop', 0.4 - t * 0.1, 140);
        yield;
      }
      food.crack();
      this.world.crunch?.(1.5);
      W.shake = 0.15;
      A.openTo = 0.22;
      yield* this.wait(0.25);
    }
    food.hold(A.claw);
    for (let t = 0; t < 0.7; t += this.dt) {
      A.reachFor(MOUTH, 'mouth', 0.2, 60);
      yield;
    }
    this.chewTo = 1;
    const bites = 6;
    for (let i = 0; i < bites; i++) {
      // the slim claw tears off shreds
      for (let t = 0; t < 0.34; t += this.dt) {
        A.reachFor(v.copy(MOUTH).add(w.set(0.46, -0.18 + Math.sin(this.t * 3) * 0.08, 0.75)), 'mouth', 0.2, 60);
        B.reachFor(v.set(0.24, -0.78, 3.75), 'mouth', 0.5, 110);
        yield;
      }
      B.openTo = 0.08;
      yield* this.wait(0.12);
      food.bite((i + 1) / bites);
      this.world.crunch?.(0.35);
      this.world.crumb?.();
      for (let t = 0; t < 0.3; t += this.dt) {
        B.reachFor(MOUTH, 'mouth', 0.08, 90);
        A.reachFor(v.copy(MOUTH).add(w.set(0.85, -0.5, 1.15)), 'mouth', 0.2, 60);
        yield;
      }
      B.openTo = 0.3;
      yield* this.wait(0.1);
    }
    food.finish();
    this.on.ate?.();
    for (let i = 0; i < 2; i++)
      for (const a of [A, B]) {
        for (let t = 0; t < 0.26; t += this.dt) {
          a.reachFor(MOUTH, 'mouth', 0.1, 80);
          yield;
        }
        a.pose('carry', 0.2, 60);
        yield* this.wait(0.12);
      }
    this.chewTo = 0;
    this.both('rest', 0.1, 34);
    yield* this.wait(0.5);
    W.turn(this.world.cameraYaw());
    yield* this.wait(1);
    this.done();
  }

  // ---- every frame
  update(dt) {
    this.dt = dt;
    this.t += dt;
    this.quiet += dt;
    const p = this.pointer,
      near = p ? clamp(1.35 - Math.hypot(p.x - this.walker.x, p.z - this.walker.z) / 20, 0, 1) : 0;
    this.interest = damp(this.interest, near, 2.2, dt);
    const r = this.script.next();
    if (r.done) this.done();
    // eyes: stalks sway towards what they watch, drop into their sockets when startled
    this.gaze.lerp(p || this.world.camera.position, 1 - Math.exp(-dt * 5));
    this.eye.forEach((e, i) => {
      const s = i ? -1 : 1,
        q = this.local(this.gaze, s),
        gy = clamp(Math.atan2(q.z, q.x) - 1.1, -0.9, 0.9) * 0.26,
        gp = clamp((q.y - 0.5) / (Math.hypot(q.x, q.z) + 2), -0.5, 0.9) * 0.22;
      if ((e.next -= dt) < 0) {
        e.next = rnd(0.4, 2.6);
        e.tx = rnd(-0.1, 0.1);
        e.ty = rnd(-0.08, 0.08);
      }
      e.sx = damp(e.sx, gy + e.tx, 9, dt);
      e.sy = damp(e.sy, gp + e.ty, 9, dt);
      e.a = damp(e.a, e.to, e.to < e.a ? 26 : 5, dt);
      const a = e.a;
      this.rig.eyes[i].j.rotation.set(0, -(0.02 + (0.56 + e.sx) * a), 0.02 + (0.9 + e.sy) * a);
    });
    this.rig.antennules.forEach((n, i) => {
      if ((this.nextFlick[i] -= dt) < 0) {
        this.nextFlick[i] = Math.random() < 0.55 ? rnd(0.1, 0.22) : rnd(0.5, 1.8);
        this.flick[i] = 1;
      }
      this.flick[i] = damp(this.flick[i], 0, 14, dt);
      n.j.rotation.set(0, -1.2 + 0.1 * Math.sin(this.t * 1.3 + i), 0.42 - this.flick[i] * 0.75);
    });
    const a = 1 - this.buried;
    this.rig.antennae.forEach((n, i) =>
      n.j.rotation.set(
        0,
        -(0.95 + 0.1 * Math.sin(this.t * 0.8 + i * 2)),
        0.42 + 0.12 * Math.sin(this.t * 1.1 + i * 1.7) + 0.5 * this.buried,
      ),
    );
    this.chew = damp(this.chew, this.chewTo, 8, dt);
    this.rig.mouth.forEach((m, i) => {
      const c = this.chew,
        o = Math.sin(this.t * 13 + i * Math.PI) * 0.5 + 0.5,
        idle = Math.max(0, Math.sin(this.t * 0.7 + 2)) * 0.04 * a;
      m.j.rotation.set(0.69 - 0.1 * c * o - idle, (0.1 + 0.3 * o) * c + idle, 0);
      m.palp.rotation.set(0.12 * c * o - 0.05, 0, 0.1 + 0.55 * c * (1 - o) + idle);
    });
    this.sand = damp(this.sand, this.sandTo, this.sandTo > this.sand ? 3 : 2.6, dt);
    if (this.buried < 0.1 && this.sandTo > 0)
      this.sandTo = Math.max(0, this.sandTo - dt * (this.walker.speed > 3 ? 0.03 : 0.004));
    const f = this.world.tide.front(this.walker.x) - this.walker.z;
    if (f > 0) {
      this.wet = 1;
      if (this.buried < 0.5) this.sandTo = Math.min(this.sandTo, 0.02);
    } else this.wet = Math.max(0.62, this.wet - dt * 0.004);
    const u = this.crab.pigment.u;
    u.uSand.value = this.sand;
    u.uWet.value = damp(u.uWet.value, this.wet * (1 - 0.55 * this.buried), 2, dt);
  }
}
