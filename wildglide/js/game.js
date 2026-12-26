import { Movement, gripping, clinging } from './motion.js';
import { Hunt } from './hunt.js';
import { arcAt } from './wood.js';
import { flat, dist, bearing, wrap } from './math.js';

export const CAPACITY = 3,
  CACHE_SIZE = 3;
const { sin, cos, max, abs } = Math;
const blank = { right: 0, forward: 0 };

export class Run {
  constructor(world, practice = false, emit = () => {}) {
    this.world = world;
    this.practice = practice;
    this.emit = emit;
    this.move = new Movement(world, emit);
    this.p = this.move.p;
    for (const n of world.nuts) n.taken = false;
    for (const c of world.caches) c.count = 0;
    this.hunt = new Hunt(world, practice);
    this.start = false;
    this.time = 0;
    this.result = null;
    this.goal = world.map.goal;
    this.extended = false;
    this.hearts = 3;
    this.invincible = 0;
    this.pouch = [];
    this.found = 0;
    this.stored = 0;
    this.stashes = 0;
    this.dig = 0;
    this.cache = null;
    this.limb = null;
    this.scan = 0;
    this.cooldown = 0;
    this.pulse = 0;
    this.jumps = 0;
    this.active = 0;
    this.pickupDelay = 0;
  }
  get carried() {
    return this.pouch.length;
  }
  get stashCount() {
    return this.cache ? Math.min(this.carried, CACHE_SIZE - this.cache.count, this.goal - this.stored) : 0;
  }
  extend() {
    if (this.result !== 'won' || this.extended) return false;
    this.extended = true;
    this.result = null;
    this.goal = this.world.caches.length * CACHE_SIZE;
    this.invincible = max(2.5, this.invincible);
    this.scan = 5;
    return true;
  }
  update(dt, input) {
    if (this.result) return;
    const p = this.p;
    this.active += dt;
    this.cooldown = max(0, this.cooldown - dt);
    this.scan = max(0, this.scan - dt);
    this.pulse = max(0, this.pulse - dt * 1.6);
    this.pickupDelay = max(0, this.pickupDelay - dt);
    if (input.scan) {
      this.scan = 5;
      this.emit('scan');
    }
    if (!this.start && (input.forward || input.right || input.pressed || input.grip)) this.start = true;
    if (!this.start) {
      if (input.turn || input.tilt)
        this.move.look((input.turn || 0) * 2.52 * dt, (input.tilt || 0) * 1.76 * dt);
      return;
    }
    this.time += dt;
    this.invincible = max(0, this.invincible - dt);
    if (input.pressed && this.dig) this.dig = 0;
    if (input.pressed && gripping(p)) this.jumps++;
    // Honor the prompt the player actually saw. A few centimetres of
    // residual climbing velocity must not cancel an in-range button press.
    const action = input.hide && !input.grip && !input.pressed && !p.mount && !this.dig;
    const atCache = !!(this.cache && this.carried && gripping(p));
    const offered = !!this.limb;
    if (action && atCache) {
      if (!this.cooldown) this.beginHide();
    } else if (action && this.limb) this.move.fork(this.limb);
    this.move.step(
      dt,
      this.dig ? blank : input.grip ? { ...input, reach: this.limb, atCache } : input,
      this.carried > 0 && this.cache?.tree === p.tree
    );
    this.gather();
    this.cache = this.inReach();
    this.limb = this.move.nearbyLimb(this.limb);
    if (action && !offered && !atCache && !this.dig && !p.mount) {
      if (this.cache && this.carried && gripping(p) && !this.cooldown) this.beginHide();
      else if (this.limb) this.move.fork(this.limb);
      else {
        this.emit('unavailable', { why: this.carried === 0 ? 'empty' : this.cache ? 'land' : 'far' });
        this.scan = 3.5;
      }
    }
    if (this.dig) {
      if (!this.cache || !gripping(p)) this.dig = 0;
      else if ((this.dig += dt / 0.69) >= 1) this.store();
    }
    if (!this.result) this.hunt.step(dt, this);
  }
  beginHide() {
    this.dig = 0.001;
    const p = this.p;
    p.vx = p.vz = p.vy = p.climbSpeed = p.orbitSpeed = p.alongSpeed = 0;
    p.returning = false;
  }
  gather() {
    const p = this.p;
    if (this.pickupDelay || this.carried >= CAPACITY) return;
    for (const n of this.world.nuts) {
      if (n.taken || abs(n.x - p.x) > 2 || abs(n.z - p.z) > 2) continue;
      // A hanging acorn can be reached from its stem or the fruit itself.
      // On the underside follow the curved limb, not the height of its top.
      const onLimb = p.mode === 'cling' && n.branch === p.branch;
      const reachable = onLimb
        ? abs(p.along - arcAt(n.branch, n.u)) < 0.96
        : Math.hypot(n.x - p.x, n.z - p.z, (n.y - p.y) * 0.87) < 0.99;
      if (reachable || (n.branch && dist(n.fruit, p) < 0.76)) {
        n.taken = true;
        this.pouch.push(n);
        this.found++;
        p.reach = 1;
        this.pulse = 1;
        this.emit('pickup', { nut: n, carried: this.carried });
        this.pickupDelay = 0.1;
        break;
      }
    }
  }
  inReach() {
    const p = this.p;
    for (const c of this.world.caches) {
      if (c.count >= CACHE_SIZE) continue;
      // Allow the last fraction of a stride after releasing the stick.
      // Otherwise the same touch button can change from Fork to Walk
      // while the player is reaching for it next to a hollow.
      const reach = this.carried && c === this.cache ? 2.14 : 1.86;
      if (p.tree === c.tree && abs(c.y - p.y - 0.42) < reach) return c;
      if (flat(p, c) < 1.95 && abs(c.y - p.y - 0.4) < 1.65) return c;
    }
    return null;
  }
  store() {
    const c = this.cache;
    const count = this.stashCount;
    c.count += count;
    this.stored += count;
    this.pouch.splice(0, count);
    this.stashes++;
    this.dig = 0;
    this.cooldown = 0.25;
    this.pulse = 1;
    this.emit('stash', { count, c });
    this.cache = this.inReach();
    if (this.stored >= this.goal) {
      this.result = 'won';
      this.emit('finish', { win: true });
    }
  }
  // Favor the nearest visible candidate in the player's direction of travel.
  // Candidates behind the camera are retained for the edge arrow.
  nearest(isCache) {
    const p = this.p;
    if (isCache && this.cache) return this.cache;
    let best = null,
      score = Infinity;
    for (const item of isCache ? this.world.caches : this.world.nuts) {
      if (isCache ? item.count >= CACHE_SIZE : item.taken) continue;
      const target = item.fruit || item;
      const d = dist(target, p);
      const dir = cos(wrap(bearing(p, target) - p.yaw));
      let cost = d * (1.15 - 0.32 * dir) + max(0, target.y - p.y - 1.6) * 0.64;
      if (isCache && p.tree === item.tree) cost *= 0.15;
      if (this.stored === 0 && isCache && p.mode !== 'climb' && p.y > 4.5 && p.z >= 4 && item.id === 0)
        cost *= 0.27;
      if (cost < score) {
        score = cost;
        best = item;
      }
    }
    return best;
  }
  hit(enemy) {
    const p = this.p;
    if (this.invincible || this.result || this.practice || clinging(p)) return;
    this.hearts--;
    this.invincible = 5;
    this.dig = 0;
    const a = bearing(enemy, p);
    p.vx = sin(a) * 6;
    p.vz = -cos(a) * 6;
    p.vy = 5.1;
    p.stagger = 0.21;
    p.bounce = 0.14;
    p.mode = 'air';
    p.flight = 0;
    p.support = null;
    p.glideDistance = 0;
    p.coyote = 0;
    const lost = this.carried > 0;
    if (lost) {
      this.pouch.pop().taken = false;
      this.pickupDelay = 1;
    }
    this.emit('hit', { enemy, lost });
    if (this.hearts === 0) {
      this.result = 'lost';
      this.emit('finish', { win: false });
    }
  }
}
