import { clamp, sat, lerp, damp, smooth, wrap } from './math.js';
import { Traverse } from './traverse.js';
import { nearestFork } from './forks.js';
import { branchFrame, nearestArc, stepHeight, tipLimit } from './wood.js';
import { trunkAt, branchAt } from './forests.js';

const { hypot, cos, sin, abs, min, max, sqrt, atan2 } = Math;
const BODY = 0.155,
  EYE = 0.52;
export const STEP_HEIGHT = 0.255;
const groundModes = ['ground', 'branch'];
const toward = (from, to, change) => from + clamp(to - from, -change, change);
export const isSolid = (p) => groundModes.includes(p.mode);
export const clinging = (p) => p.mode === 'climb' || p.mode === 'cling';
export const gripping = (p) => isSolid(p) || clinging(p);

function newPlayer(world) {
  return {
    ...world.spawn,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: -0.158,
    mode: 'branch',
    support: world.opening,
    smoothY: world.spawn.y + EYE,
    ground: world.height(world.spawn.x, world.spawn.z),
    water: false,
    tree: null,
    branch: null,
    frame: null,
    along: 0,
    alongSpeed: 0,
    orbit: 0,
    direction: 1,
    lookYaw: 0,
    lookPitch: 0,
    roll: 0,
    returning: false,
    branchLock: 0,
    ignoreBranch: null,
    theta: 0,
    h: 0,
    mount: null,
    grabCooldown: 0,
    ignore: null,
    buffer: 0,
    coyote: 0.12,
    flight: 0,
    speed: 0,
    bank: 0,
    bob: 0,
    lean: 0,
    step: 0,
    bounce: 0,
    reach: 0,
    impact: 0,
    up: 0,
    assist: 0,
    climbSpeed: 0,
    orbitSpeed: 0,
    turn: 0,
    glide: 0,
    glideDistance: 0,
    stagger: 0,
    dragTurn: 0,
    stepTravel: 0,
    feet: 0,
    launchTime: 0,
    wallTimer: 0,
    treeTime: 0,
    pushTime: 0,
  };
}

// One integration step is <=1/90s. Horizontal and vertical acceleration are
// independent, so the glide conserves speed as it trades height for distance.
export class Movement {
  constructor(world, emit = () => {}) {
    this.w = world;
    this.emit = emit;
    this.p = newPlayer(world);
    this.bark = new Traverse(this);
    this.maxGlide = 0;
    this.totalGlide = 0;
    this.maxHeight = 0;
    this.catches = 0;
  }
  look(dx, dy) {
    const p = this.p;
    if (p.mode === 'cling' || p.mount?.cling) this.bark.look(dx, dy);
    else {
      p.yaw += dx;
      p.pitch = clamp(p.pitch + dy, -1.47, 1.51);
    }
    p.dragTurn += dx;
    if (abs(dx) + abs(dy) > 0.0005) {
      p.assist = 0;
      p.pushTime = 0;
      if (p.mount) p.mount.autoLook = false;
    }
  }
  step(dt, input, nearHollow = false) {
    const p = this.p,
      world = this.w;
    const wasMode = p.mode,
      oldX = p.x,
      oldZ = p.z;
    p.impact = max(0, p.impact - dt * 3.1);
    p.bounce = damp(p.bounce, 0, 9, dt);
    p.stagger = max(0, p.stagger - dt);
    p.grabCooldown = max(0, p.grabCooldown - dt);
    p.branchLock = max(0, p.branchLock - dt);
    if (!p.branchLock) p.ignoreBranch = null;
    p.launchTime = max(0, p.launchTime - dt);
    p.reach = max(0, p.reach - dt * 2.7);
    p.coyote = isSolid(p) ? 0.112 : max(0, p.coyote - dt);
    p.buffer = input.pressed ? 0.125 : max(0, p.buffer - dt);
    const horizontal = clamp(input.right || 0, -1, 1);
    const forward = clamp(input.forward || 0, -1, 1);
    const turn = input.turn || 0;
    if (turn || input.tilt) this.look(turn * 2.52 * dt, (input.tilt || 0) * 1.76 * dt);
    p.turn = damp(p.turn, clamp((0.24 * p.dragTurn) / dt, -1, 1), 10, dt);
    p.dragTurn = 0;
    if (input.grip && !p.buffer && !p.stagger) this.bark.toggle(input.reach, input.atCache);
    if (p.buffer > 0 && (p.coyote > 0 || clinging(p)) && !p.stagger) this.jump(horizontal, forward);
    if (p.mount) this.bark.stepOntoBranch(dt);
    else if (p.mode === 'cling') this.bark.crawl(dt, horizontal, forward);
    else if (p.mode === 'climb') this.climb(dt, horizontal, forward, nearHollow);
    else {
      if (p.pushTime > 0) {
        // Ease the view into a push-off. Movement already follows the launch
        // vector, and even a small look input immediately returns full control.
        const k = smooth(0, 0.086, p.pushDuration - p.pushTime) * min(1, (dt * 2) / p.pushTime);
        p.yaw += wrap(p.pushYaw - p.yaw) * k;
        p.pitch = lerp(p.pitch, p.pushPitch, k);
        p.pushTime = max(0, p.pushTime - dt);
      }
      if (!isSolid(p)) {
        p.flight += dt;
        if (input.jump && p.flight >= 0.155 && p.vy < 3.12 && !p.stagger) {
          if (p.mode !== 'glide') {
            p.mode = 'glide';
            p.glide = 1;
            this.emit('open');
          }
        } else if (p.mode === 'glide') {
          p.mode = 'air';
          this.emit('fold');
        }
      }
      if (p.mode === 'glide') this.fly(dt, horizontal, forward);
      else this.walk(dt, horizontal, forward, input.sprint);
      const before = { x: p.x, y: p.y, z: p.z },
        oldY = p.y;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.y += p.vy * dt;
      // The playable perimeter follows the treeline, rather than a square wall.
      const d = hypot(p.x, p.z);
      const boundary = max(world.map.radius, hypot(before.x, before.z));
      if (d > boundary) {
        const scale = boundary / d;
        p.x *= scale;
        p.z *= scale;
        if (p.wallTimer <= 0) {
          p.wallTimer = 3.5;
          this.emit('edge');
        }
      }
      this.solids(oldY);
      this.bark.intercept(before);
      if (!clinging(p)) this.contactTree(forward, horizontal);
      if (!clinging(p)) this.landing(oldY);
    }
    if (p.mode !== 'cling' && !p.mount?.cling) p.roll = 0;
    p.wallTimer -= dt;
    p.ground = world.height(p.x, p.z);
    const travel = hypot(p.x - oldX, p.z - oldZ);
    p.speed =
      p.mode === 'cling'
        ? hypot(p.climbSpeed, p.orbitSpeed * (p.frame.radius + 0.23))
        : p.mode === 'climb'
          ? hypot(p.vy, p.orbitSpeed)
          : hypot(p.vx, p.vz);
    p.lean = damp(p.lean, horizontal, 10, dt);
    const isGlide = p.mode === 'glide';
    if (isGlide) {
      p.glideDistance += travel;
      this.maxGlide = max(p.glideDistance, this.maxGlide);
      this.totalGlide += travel;
    }
    this.maxHeight = max(this.maxHeight, p.y - p.ground);
    if (gripping(p)) {
      p.feet += dt;
      const length = clinging(p) ? p.speed * dt : travel;
      p.stepTravel += length;
      p.step += length * 5.7;
      if (p.stepTravel > (clinging(p) ? 0.86 : 1.04)) {
        p.stepTravel = 0;
        this.emit('step', { mode: p.water ? 'water' : p.mode, speed: p.speed });
      }
    } else p.feet = 0;
    if (wasMode === 'glide' && gripping(p)) this.emit('fold');
    if (!isGlide) p.glide = damp(p.glide, 0, 7, dt);
    p.bob = damp(p.bob, gripping(p) ? min(p.speed / 5, 1) : 0, 13, dt);
    const desiredY = p.y + EYE - (p.water ? 0.09 : 0);
    if (isSolid(p)) {
      p.smoothY = damp(p.smoothY, desiredY, 23, dt);
      p.smoothY = clamp(p.smoothY, desiredY - 0.19, desiredY + 0.18);
    } else p.smoothY = desiredY;
  }
  jump(right, fwd) {
    const p = this.p;
    p.mount = null;
    p.buffer = 0;
    p.coyote = 0;
    p.launchTime = 0.31;
    if (p.mode === 'cling') this.bark.launch();
    else if (p.mode === 'climb') {
      // If the player aims into bark, push off along the nearest tangent.
      // Looking out from the tree always launches along the reticle.
      const relative = wrap(p.yaw - p.theta);
      const out = p.theta + clamp(relative, -1.31, 1.31);
      p.pushYaw = out;
      p.pushPitch = clamp(p.pitch, -0.86, 0.51);
      p.pushTime = p.pushDuration = 0.24 + abs(wrap(out - p.yaw)) * 0.153;
      p.vx = sin(out) * 8.55;
      p.vz = -cos(out) * 8.55;
      p.vy = 6.24 + max(0, p.climbSpeed) * 0.26;
      p.ignore = p.tree;
      p.tree = null;
      p.grabCooldown = 0.41;
      p.treeTime = p.assist = 0;
    } else {
      p.vy = p.water ? 6.6 : 6.95;
      if (p.mode === 'branch' || p.support || fwd > 0) {
        const impulse = max(0, (p.mode === 'branch' ? 6.25 : 5.62) - (sin(p.yaw) * p.vx - cos(p.yaw) * p.vz));
        if (fwd >= 0 && abs(right) < 0.72) {
          p.vx += sin(p.yaw) * impulse;
          p.vz -= cos(p.yaw) * impulse;
        }
      }
    }
    p.flight = 0;
    p.water = false;
    p.mode = 'air';
    p.support = null;
    p.glideDistance = 0;
    this.emit('leap');
  }
  // Reach around a fork without having to line up a tiny jump. The tangent
  // is computed on the same curved limb used for collision and nut placement.
  nearbyLimb(previous = null) {
    const p = this.p,
      t = p.tree;
    if (p.mode === 'cling') return nearestFork(p, previous);
    if (!t || p.mount) return null;
    const tr = trunkAt(t, p.h);
    const chest = { x: p.x, y: p.y + 0.31, z: p.z };
    let best = null,
      score = Infinity;
    for (const limb of t.wood || t.branches) {
      if (limb.parent) continue;
      if (abs(limb.h - p.h) > (limb.leader ? 8 : 4.5)) continue;
      // Measure from the chest to the near face of the wood. The top of
      // a thick limb can be well above our eyes when we're right under it.
      const offered = previous?.limb === limb;
      // The centreline starts inside the trunk. Only offer the exposed
      // bark, with room for a shoulder where a steep leader runs alongside.
      const exposed = limb.leader ? tr.r + 0.52 : max(0, tr.r - limb.points[0].r);
      const along = min(tipLimit(limb), max(exposed, nearestArc(limb, chest)));
      const f = branchFrame(limb, along);
      const gap = f.center.distanceTo(chest) - f.radius;
      if (gap > (offered ? 2.34 : 1.49)) continue;
      const u = clamp((tr.r + 0.88) / limb.l, 0.25, limb.crown ? 0.82 : 0.49);
      const end = branchAt(limb, u);
      const delta = abs(wrap(atan2(end.x - tr.x, tr.z - end.z) - p.theta));
      if (delta > (offered ? 1.76 : 1.52) && (along < tr.r || gap > 0.66)) continue;
      // Looking along a fork selects it at crowded junctions. Keep the
      // selection stable as a thumb leaves the stick and the climb eases out.
      const aim = max(0, cos(atan2(f.forward.x, -f.forward.z) - p.yaw));
      const s = gap + min(1.3, delta) * 0.22 - 0.61 * aim ** 4 - (offered ? 0.19 : 0);
      if (s >= score) continue;
      best = { end, limb, u, trunk: true, fork: true };
      score = s;
    }
    return best;
  }
  fork(reach) {
    const moved = reach.trunk ? this.bark.mount(reach, true) : this.bark.takeFork(reach.limb);
    if (!moved) this.emit('blocked');
    return moved;
  }
  walk(dt, right, fwd, sprint) {
    const p = this.p;
    const m = max(1, hypot(right, fwd));
    const rate = p.water ? 3.5 : sprint ? 9.8 : p.mode === 'branch' ? 6.8 : 7.45;
    const yaw = p.pushTime > 0 ? p.pushYaw : p.yaw;
    const vx = ((cos(yaw) * right + sin(yaw) * fwd) * rate) / m;
    const vz = ((sin(yaw) * right - cos(yaw) * fwd) * rate) / m;
    if (!p.stagger) {
      if (isSolid(p)) {
        const k = m === 1 && !right && !fwd ? 21 : 15;
        p.vx = damp(p.vx, vx, k, dt);
        p.vz = damp(p.vz, vz, k, dt);
      } else {
        const control = right || fwd ? (p.launchTime > 0 ? 2.45 : 3.64) : 0.165;
        p.vx = damp(p.vx, vx, control, dt);
        p.vz = damp(p.vz, vz, control, dt);
      }
    }
    if (!isSolid(p)) p.vy = max(-23, p.vy - 16.5 * dt);
    p.bank = damp(p.bank, -0.024 * right - 0.013 * p.turn, 9, dt);
  }
  fly(dt, right, fwd) {
    const p = this.p;
    const turn = right * 1.84;
    p.yaw += turn * dt;
    let v = hypot(p.vx, p.vz);
    let hdg = v > 0.05 ? atan2(p.vx, -p.vz) : p.yaw;
    if (p.pushTime > 0) p.pushYaw += turn * dt;
    const turnError = wrap((p.pushTime > 0 ? p.pushYaw : p.yaw) - hdg);
    hdg += clamp(turnError * (1 - Math.exp(-7.6 * dt)), -dt * 3.25, dt * 3.25);
    const dive = clamp(-p.pitch * 0.91 + 0.29 * fwd, -1, 1);
    const brake = sat(-dive);
    const target = 12.4 + 7.7 * dive - min(2.3, abs(turnError) * 1.6);
    v = damp(v, target, 1.52, dt);
    const stall = max(0, 8.35 - v);
    let sink = 3.12 + max(0, dive) * 6.26 - 2.85 * brake + 1.5 * stall + 0.36 * abs(turnError);
    // Flaring requires airspeed. Stalling cannot produce altitude or hovering.
    sink = max(1.05, sink);
    p.vy = toward(p.vy, -sink, (p.vy > 0 ? 11.8 : 17.2) * dt);
    p.vx = sin(hdg) * v;
    p.vz = -cos(hdg) * v;
    p.bank = damp(p.bank, -clamp(turnError * 0.35 + 0.09 * right + 0.066 * p.turn, -0.225, 0.225), 5, dt);
  }
  contactTree(fwd, right) {
    const p = this.p;
    for (const tree of this.w.trees) {
      if (abs(tree.x - p.x) > 5 || abs(tree.z - p.z) > 5 || p.y - tree.y > tree.h - 0.46) continue;
      const h = clamp(p.y - tree.y, 0, tree.h - 0.64);
      const trunk = trunkAt(tree, h);
      const dx = p.x - trunk.x,
        dz = p.z - trunk.z;
      const gap = hypot(dx, dz) || 0.001,
        nx = dx / gap,
        nz = dz / gap;
      const normal = p.vx * nx + p.vz * nz;
      const impulse = fwd * (nx * sin(p.yaw) - nz * cos(p.yaw)) + right * (nx * cos(p.yaw) + nz * sin(p.yaw));
      const flight = !isSolid(p);
      const assist = flight ? (p.mode === 'glide' ? 0.5 : 0.23) : 0.084;
      if (gap > trunk.r + BODY + assist) continue;
      const cooldown = p.ignore === tree && p.grabCooldown > 0;
      const wanted = flight
        ? normal < -0.12 || gap < trunk.r + BODY
        : (impulse < -0.21 || normal < -0.85) && fwd > -0.25;
      if (
        !cooldown &&
        wanted &&
        p.stagger <= 0 &&
        p.y - tree.y < h + 0.4 &&
        !this.bark.wood.contact(this.bark.trunkPose(tree, h, atan2(nx, -nz)))
      ) {
        const impact = clamp((-normal + abs(p.vy)) * 0.05, 0.2, 1);
        p.tree = tree;
        p.h = h;
        p.theta = atan2(nx, -nz);
        p.mode = 'climb';
        p.support = null;
        p.water = false;
        p.coyote = 0;
        p.orbitSpeed = 0;
        p.climbSpeed = clamp(max(p.vy, -normal * 0.48), 0, 6.6);
        p.vx = 0;
        p.vz = 0;
        p.vy = p.climbSpeed;
        p.x = trunk.x + nx * (trunk.r + 0.46);
        p.z = trunk.z + nz * (trunk.r + 0.46);
        p.y = tree.y + h;
        p.impact = impact;
        p.bounce = impact * 0.067;
        p.treeTime = p.pushTime = 0;
        p.flightCatch = flight;
        let delta = wrap(p.yaw - p.theta);
        const side = abs(abs(delta) - Math.PI) < 0.18 ? (right > 0 ? 1 : -1) : Math.sign(delta);
        p.assist = abs(delta) > 1.77 ? 0.63 : 0;
        p.peek = p.theta + side * (Math.PI - 0.77);
        if (flight) this.catches++;
        this.emit('climb', { caught: flight, tree });
        return;
      }
      if (gap < trunk.r + BODY) {
        p.x = trunk.x + nx * (trunk.r + BODY);
        p.z = trunk.z + nz * (trunk.r + BODY);
        if (normal < 0) {
          p.vx -= nx * normal;
          p.vz -= nz * normal;
        }
      }
    }
  }
  climb(dt, right, fwd, nearHollow) {
    const p = this.p,
      t = p.tree;
    p.treeTime += dt;
    const base = trunkAt(t, p.h);
    // Let claws settle on a hollow after a glide. Holding forward still
    // climbs through it, and circling or leaping always responds immediately.
    const brace = nearHollow && p.flightCatch && fwd >= 0 ? 1 - smooth(0.22, 0.42, p.treeTime) : 0;
    const rate = fwd > 0 ? 6.65 : 7.75;
    p.climbSpeed = damp(p.climbSpeed, fwd * rate * (1 - brace), (fwd ? 10.4 : 15) + 13 * brace, dt);
    // A squirrel reaching a fork curves around its shoulder. Predict the
    // intersection at eye level only while moving vertically. Manual circling
    // always overrides the sidestep.
    let sidestep = 0;
    if (abs(right) < 0.08 && abs(fwd) > 0.28 && p.treeTime > 0.3) {
      for (const b of t.branches) {
        if (abs(b.h - p.h) > 2.85) continue;
        const at = branchAt(b, (base.r + 0.43) / b.l);
        const ahead = (at.y - p.y - EYE) * Math.sign(fwd);
        if (ahead < -0.18 || ahead > 1.82) continue;
        const delta = wrap(p.theta - atan2(at.x - base.x, base.z - at.z));
        const clearance = (at.r + 0.245) / (base.r + 0.46) - abs(delta);
        if (clearance > 0) {
          const reach = smooth(1.86, 0.56, ahead) * smooth(-0.2, 0.26, ahead);
          sidestep += Math.sign(delta || 1) * min(4.7, clearance * 21) * reach * abs(fwd);
        }
      }
    }
    p.orbitSpeed = damp(
      p.orbitSpeed,
      right * min(4.2, 3.15 * (base.r + 0.45)) + sidestep,
      sidestep ? 23 : 12,
      dt
    );
    const dtheta = (p.orbitSpeed * dt) / (base.r + 0.46);
    const last = p.h;
    this.bark.trunkStep(dt, right, fwd, p.climbSpeed * dt, dtheta);
    if (p.assist > 0) {
      const k = smooth(0, 0.15, p.treeTime) * smooth(0, 0.13, p.assist) * 9.7;
      p.yaw += wrap(p.peek - p.yaw) * (1 - Math.exp(-k * dt));
      p.pitch = damp(p.pitch, p.climbSpeed > 1 ? 0.275 : 0.017, 5.25, dt);
      p.assist -= dt;
    }
    if (p.h >= t.maxH) {
      if (last < t.maxH) this.emit('crown');
      p.climbSpeed = min(p.climbSpeed, 0);
    }
    const nx = sin(p.theta),
      nz = -cos(p.theta);
    const floor = this.w.height(p.x, p.z);
    p.y = max(floor, t.y + p.h);
    p.bank = damp(p.bank, -0.036 * right - 0.017 * p.turn, 8, dt);
    if (fwd < -0.05 && (p.y <= floor + 0.01 || p.h <= 0)) {
      p.grabCooldown = 0.55;
      p.ignore = t;
      p.tree = null;
      p.mode = 'air';
      p.flight = 0;
      p.vy = 0;
      p.vx = nx * 4;
      p.vz = nz * 4;
      p.glideDistance = 0;
      p.x += nx * 0.27;
      p.z += nz * 0.27;
      p.assist = 0;
      this.emit('detach');
    }
  }
  solids(oldY) {
    const p = this.p;
    let surface = -Infinity;
    for (const l of this.w.landmarks) {
      if (abs(p.x - l.x) > 11 || abs(p.z - l.z) > 11) continue;
      const s = sin(l.angle),
        c = cos(l.angle);
      let x = (p.x - l.x) * c - (p.z - l.z) * s,
        z = (p.x - l.x) * s + (p.z - l.z) * c;
      for (const b of l.colliders || []) {
        const dx = x - b.x,
          dz = z - b.z;
        const xGap = b.w * 0.5 + BODY - abs(dx),
          zGap = b.d * 0.5 + BODY - abs(dz);
        if (xGap <= 0 || zGap <= 0) continue;
        const top = b.top + l.y,
          bottom = b.bottom + l.y;
        if (oldY >= top - (isSolid(p) ? STEP_HEIGHT : 0.08)) {
          surface = max(surface, top);
          continue;
        }
        if (p.y + EYE + 0.036 <= bottom) continue;
        if (oldY + EYE + 0.03 <= bottom && p.vy > 0) {
          p.y = bottom - EYE - 0.04;
          p.vy = 0;
        } else if (xGap < zGap) {
          x += xGap * (dx >= 0 ? 1 : -1);
        } else z += zGap * (dz >= 0 ? 1 : -1);
      }
      p.x = l.x + x * c + z * s;
      p.z = l.z - x * s + z * c;
    }
    p.structY = surface;
  }
  landing(oldY) {
    const p = this.p,
      w = this.w;
    let best = w.height(p.x, p.z),
      support = null,
      branch = false;
    const water = w.map.water - 0.2;
    best = max(water, best);
    if (p.structY > best) {
      best = p.structY;
      support = true;
    }
    for (const rock of w.rocks) {
      if (abs(rock.x - p.x) > rock.r + 0.2 || abs(rock.z - p.z) > rock.r + 0.2) continue;
      const q = ((rock.x - p.x) ** 2 + (rock.z - p.z) ** 2) / (rock.r + 0.16) ** 2;
      if (q > 1) continue;
      const ry = rock.y + rock.r * rock.k * sqrt(1 - q);
      if (ry > best) {
        best = ry;
        support = rock;
      }
    }
    const solid = isSolid(p);
    for (const seg of this.bark.wood.segments(p)) {
      const { limb: b, a, dx, dy, dz } = seg;
      const close = p.support === b;
      if (p.branchLock > 0 && p.ignoreBranch === b && p.y < a.y) continue;
      const len2 = dx * dx + dz * dz;
      if (!len2) continue;
      const frac = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / len2, 0, 1);
      const d2 = (p.x - a.x - dx * frac) ** 2 + (p.z - a.z - dz * frac) ** 2;
      const r = seg.r0 + seg.dr * frac;
      if (d2 > (r + (close ? 0.24 : p.mode === 'glide' ? 0.39 : 0.18)) ** 2) continue;
      const surface = a.y + dy * frac + r * 0.93 - min(0.14, (d2 * 0.15) / r);
      const y = max(stepHeight(p, seg), len2 < 0.35 * dy * dy ? -Infinity : surface);
      if (y > best && y <= oldY + (close ? 0.26 : solid ? 0.19 : 0.075)) {
        support = b;
        best = y;
        branch = true;
      }
    }
    if (p.y <= best + (solid ? 0.33 : 0) && (solid || p.vy <= 0 || p.y < best - 0.02)) {
      const wasWater = p.water;
      p.water = best === water;
      if (!solid) {
        p.impact = min(1, max(0.17, -p.vy * 0.066));
        p.bounce = p.impact * 0.117;
        this.emit('land', { impact: p.impact, water: p.water, branch });
      } else if (!wasWater && p.water) this.emit('splash');
      p.y = best;
      p.vy = 0;
      p.mode = branch ? 'branch' : 'ground';
      p.support = support;
      p.flight = 0;
    } else if (solid) {
      p.mode = 'air';
      p.flight = 0.13;
      p.support = null;
      p.water = false;
      p.glideDistance = 0;
    }
  }
}
