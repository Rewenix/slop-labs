import { Vector3, Matrix4, Quaternion } from '../vendor/three.module.min.js';
import { clamp, lerp, smooth } from './math.js';
import { trunkAt } from './forests.js';
import { conformBark } from './bark.js';

const { min, max, sqrt, cos, sin, atan2, hypot } = Math;
const axes = new WeakMap();
const up = new Vector3(0, 1, 0);
const basis = new Matrix4();
export const surfaceRotation = (f) =>
  new Quaternion().setFromRotationMatrix(basis.makeBasis(f.right, f.normal, f.forward.clone().negate()));

// Distances along the bent centerline are in meters. Adjacent segments share
// tangent frames, matching the cross sections used to draw the bark.
function spine(limb) {
  let data = axes.get(limb);
  if (data) return data;
  const pts = limb.points;
  let length = 0;
  const knots = pts.map((p, i) => {
    const a = pts[max(0, i - 1)],
      b = pts[min(pts.length - 1, i + 1)];
    length += hypot(p.x - a.x, p.y - a.y, p.z - a.z);
    const tangent = new Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
    return { p, tangent, d: length };
  });
  data = { length, knots };
  axes.set(limb, data);
  return data;
}

export const lengthOf = (limb) => spine(limb).length;
// The front claws, not the squirrel's centre of mass, reach the twig tip.
export const tipLimit = (limb) => lengthOf(limb) - min(0.503, lengthOf(limb) * 0.32);
export function arcAt(limb, u) {
  const { knots } = spine(limb);
  const a = clamp(u, 0, 1) * (knots.length - 1),
    i = min(knots.length - 2, Math.floor(a));
  return lerp(knots[i].d, knots[i + 1].d, a - i);
}

export function nearestArc(limb, p, flat = false) {
  const { knots } = spine(limb);
  let nearest = Infinity,
    along = 0;
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1].p,
      b = knots[i].p;
    const dx = b.x - a.x,
      dy = flat ? 0 : b.y - a.y,
      dz = b.z - a.z;
    const x = p.x - a.x,
      y = flat ? 0 : p.y - a.y,
      z = p.z - a.z;
    const k = clamp((x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1);
    const d = (x - k * dx) ** 2 + (y - k * dy) ** 2 + (z - k * dz) ** 2;
    if (d < nearest) {
      nearest = d;
      along = lerp(knots[i - 1].d, knots[i].d, k);
    }
  }
  return along;
}

export function branchFrame(limb, distance, orbit = 0, sign = 1) {
  const { knots, length } = spine(limb);
  const s = clamp(distance, 0, length);
  let j = 1;
  while (j + 1 < knots.length && knots[j].d < s) j++;
  const a = knots[j - 1],
    b = knots[j],
    f = (s - a.d) / (b.d - a.d);
  const center = new Vector3().lerpVectors(a.p, b.p, f);
  const forward = new Vector3().lerpVectors(a.tangent, b.tangent, f).normalize();
  const side = new Vector3().crossVectors(forward, up);
  if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
  else side.normalize();
  const normal = new Vector3()
    .crossVectors(side, forward)
    .multiplyScalar(cos(orbit))
    .addScaledVector(side, sin(orbit));
  forward.multiplyScalar(sign);
  const right = side.crossVectors(forward, normal).normalize();
  const radius = lerp(a.p.r, b.p.r, f);
  const point = center.clone().addScaledVector(normal, radius);
  return { center, point, normal, right, forward, radius };
}

export function around(frame, x, y, z) {
  const { normal: n, right: r } = frame;
  return atan2(r.x * x + r.y * y + r.z * z, n.x * x + n.y * y + n.z * z);
}

// Upper envelope of a tapered segment expanded by an upright paw pad.
// On a steep branch the point bearing the squirrel's weight is uphill
// of the vertical projection onto its centre line. Maximise y + sqrt(q),
// with q the remaining squared radius at the player's horizontal position.
export function stepHeight(p, seg) {
  const { a, dx, dy, dz } = seg,
    x = p.x - a.x,
    z = p.z - a.z;
  const r = seg.r0 * 1.04 + 0.154,
    dr = seg.dr * 1.04;
  const c = dx * dx + dz * dz - dr * dr;
  const b = x * dx + z * dz + r * dr;
  const base = r * r - x * x - z * z;
  let u = dy > 0 ? 1 : 0;
  if (c > 0.000001) {
    const height = base + (b * b) / c;
    if (height < 0) return -Infinity;
    u = clamp(b / c + dy * sqrt(height / (c * (c + dy * dy))), 0, 1);
  }
  const q = base + u * (2 * b - c * u);
  if (q < 0) return -Infinity;
  return a.y + u * dy + sqrt(q) - 0.213;
}

export function onLimb(b, along, orbit, direction, aim) {
  const base = branchFrame(b, along, orbit, direction);
  // When bracing on a broad crossing branch, the fingers can still aim
  // upwards. Wrap the hand lengthwise around a slender branch instead.
  const turn = aim
    ? smooth(0.13, 0.26, base.radius) * clamp(atan2(aim.dot(base.right), aim.dot(base.forward)), -1.49, 1.49)
    : 0;
  const c = cos(turn),
    t = sin(turn);
  const sample = (a = 0, w = 0) => {
    const s = clamp(along + (a * c - w * t) * direction, 0, lengthOf(b));
    const angle = orbit + direction * clamp((w * c + a * t) / max(0.061, base.radius), -1.22, 1.22);
    const f = conformBark(b, branchFrame(b, s, angle, direction));
    if (turn) {
      f.forward.multiplyScalar(c).addScaledVector(f.right, t);
      f.right.crossVectors(f.forward, f.normal);
    }
    return f;
  };
  return { ...base, kind: 'branch', id: b, ahead: direction > 0 ? lengthOf(b) - along : along, sample };
}

function nearestHold(limb, body, direction) {
  const along = nearestArc(limb, body);
  const frame = branchFrame(limb, along),
    c = frame.center;
  const orbit = around(frame, body.x - c.x, body.y - c.y, body.z - c.z);
  return onLimb(limb, along, orbit, direction);
}

// Wrist placement can span two faces of a crooked bough or an irregular
// hollow. Check the final, transformed tip against its own radial sample.
export function clawGap(surface, tip) {
  const b = surface.id;
  if (!(b?.points || b?.cache)) return -1;
  let probe;
  if (b.points) probe = nearestHold(b, tip, 1);
  else {
    const h = tip.y - b.y,
      c = trunkAt(b, h);
    if (Math.abs(h - b.cache.h) > 1.65) return -1;
    probe = gripSurface({ mode: 'climb', tree: b, h, theta: atan2(tip.x - c.x, c.z - tip.z) });
  }
  const point = probe.sample().point;
  return (
    (tip.x - point.x) * probe.normal.x +
    (tip.y - point.y) * probe.normal.y +
    (tip.z - point.z) * probe.normal.z
  );
}

function onTrunk(t, h, theta) {
  const trunk = trunkAt(t, h);
  function frame(a, w) {
    const tr = trunkAt(t, h + a);
    // Positive lateral along the right paw goes toward decreasing theta.
    const angle = theta - w / max(0.12, tr.r);
    const normal = new Vector3(sin(angle), 0, -cos(angle));
    const point = new Vector3(tr.x, tr.y, tr.z).addScaledVector(normal, tr.r);
    const forward = up.clone();
    const right = new Vector3().crossVectors(forward, normal);
    return { point, normal, forward, right, radius: tr.r };
  }
  const sample = (a = 0, w = 0) => conformBark(t, frame(a, w));
  return { ...frame(0, 0), radius: trunk.r, kind: 'trunk', id: t, sample };
}

function between(a, b, t) {
  const q = surfaceRotation(a).slerp(surfaceRotation(b), t);
  return {
    point: new Vector3().lerpVectors(a.point, b.point, t),
    normal: new Vector3(0, 1, 0).applyQuaternion(q),
    forward: new Vector3(0, 0, -1).applyQuaternion(q),
    right: new Vector3(1, 0, 0).applyQuaternion(q),
    radius: lerp(a.radius, b.radius, t),
  };
}

// Each hand crosses the junction separately. Only the reaching hand
// interpolates in space. The other hand samples the real bark throughout.
function handover(m, from, to, body) {
  const t = m.fraction;
  const first = m.lead || 1;
  const weight = (u) => lerp(from.kind === 'branch' ? 1 : 0, to.kind === 'branch' ? 1 : 0, u);
  const progress = (side, hind) => {
    if (hind) return side === first ? smooth(0.35, 0.69, t) : smooth(0.66, 0.99, t);
    return side === first ? smooth(0.055, 0.48, t) : smooth(0.52, 0.945, t);
  };
  const hand = (side, hind) => {
    const u = progress(side, hind);
    if (u === 0) return from;
    if (u === 1) return to;
    return {
      ...between(from, to, u),
      from,
      to,
      progress: u,
      branchWeight: weight(u),
      kind: u > 0.5 ? to.kind : from.kind,
      ahead: to.ahead,
      sample: (a, w) => between(from.sample(a, w), to.sample(a, w), u),
    };
  };
  return {
    ...body,
    transfer: true,
    from,
    to,
    branchWeight: weight(t),
    kind: t > 0.5 ? to.kind : from.kind,
    id: m,
    hand,
    sample: (a = 0, w = 0) => hand(w > 0 ? 1 : -1).sample(a, w),
    lift(side, hind) {
      const u = progress(side, hind);
      return 4 * u * (1 - u);
    },
  };
}

// Grip locations are expressed in the body's frame, never in the player's
// view frame. Sample the actual triangles so the claws follow knots and ridges.
export function gripSurface(p, fullBody = false) {
  const m = p.mount;
  if (m?.fork) {
    const from = onLimb(m.source, m.sourceAlong, m.sourceOrbit, m.sourceDir);
    const to = onLimb(m.limb, m.along, m.angle, m.dir);
    return handover(m, from, to, p.frame);
  }
  if (p.mode === 'cling') return onLimb(p.branch, p.along, p.orbit, p.direction);
  if (p.mode !== 'climb' || !p.tree) return null;
  const { tree: t, h, theta } = p;
  // The upright shortcut still needs a continuous turn for the spine
  // and tail. The first-person hands use the nearest hold on that route.
  if (m && (m.cling || fullBody)) {
    // The torso is travelling along the path. Keep both sets of holds
    // fixed in bark coordinates until each wrist actually lets go.
    const from = onTrunk(t, m.startH, m.startTheta);
    const to = onLimb(m.limb, m.along, m.angle, 1);
    const body = between(from, to, m.fraction);
    if (fullBody && m.path) {
      // The shortest line from one hold to the next may run through a
      // branch. Follow the collision-tested path around it. In transit,
      // roll about the middle of the upright movement capsule, then
      // settle onto the new surface as the last paw finds purchase.
      const u = m.fraction;
      const middle = new Vector3().copy(p).addScaledVector(up, 0.31).addScaledVector(body.normal, -0.25);
      body.point
        .copy(p)
        .addScaledVector(from.point.clone().sub(m.path[0].point), 1 - u)
        .addScaledVector(to.point.clone().sub(m.path.at(-1).point), u)
        .lerp(middle, smooth(0, 0.33, u) * smooth(1, 0.67, u));
    }
    return handover(m, from, to, body);
  }
  // Keep the rear paws above ground when resting at the flared roots.
  const height = fullBody && !m ? max(h, p.ground - t.y + 0.435) : h;
  const from = onTrunk(t, height, theta);
  if (!m) return from;
  const hold = nearestHold(m.limb, { x: p.x, y: p.y + 0.31, z: p.z }, 1);
  const trunk = trunkAt(t, h);
  const gap = hypot(p.x - trunk.x, p.z - trunk.z) - trunk.r;
  return gap > 0.63 || (hold.point.distanceTo(p) < gap + 0.08 && m.elapsed > 0.22 * m.duration) ? hold : from;
}

// The front claws can reach past the body capsule. Include the trunk at
// the root of a limb and exclude only the bark the paw actually grips.
export function armContact(wood, tree, support, point, axis, high, radius) {
  const hit = wood.contact(point, { axis, low: 0, high, radius, ignore: support });
  if (hit || !tree || tree === support) return hit;
  for (const height of [0, high * 0.5, high]) {
    const h = point.y + axis.y * height - tree.y;
    if (h > tree.h) continue;
    const c = trunkAt(tree, h);
    const x = point.x + axis.x * height - c.x,
      z = point.z + axis.z * height - c.z;
    const r = c.r * 1.04 + radius;
    if (x * x + z * z >= r * r) continue;
    const d = max(0.0001, hypot(x, z));
    return { tree, height, gap: d - r, r: c.r, nx: x / d, ny: 0, nz: z / d };
  }
  return null;
}

const inwardHolds = [
  [0.85, 1],
  [1, 0.65],
  [0.72, 0.69],
  [1, 0.32],
  [0.55, 0.5],
  [0.45, 1],
  [0.35, 0.76],
  [0.32, 0.39],
  [0.25, 0.25],
  [0.1, 1],
  [0.07, 0.42],
];

// Account for the mirrored turn at the wrist. The outer claw splays
// farther sideways on a broad bough than on a twig.
const palmAxis = new Vector3();
export function palmContact(wood, tree, support, side, wrist, surface) {
  const turn = side * (support.kind === 'trunk' ? 0.19 : 0.61 * smooth(0.18, 0.295, support.radius));
  palmAxis.copy(surface.forward).multiplyScalar(cos(turn)).addScaledVector(surface.right, -sin(turn));
  return armContact(wood, tree, support.id, wrist, palmAxis, 0.13, 0.086);
}

// Find purchase for the wrist, palm and curled fingertips as a single
// capsule. The approach from the chest must clear the same wood. All
// samples are independent of view direction so a head turn cannot move a paw.
export function pawHold(wood, g, side, reach, width) {
  const branch = g.kind === 'branch';
  const tree = branch ? g.id.tree : g.id;
  const wrist = new Vector3(),
    axis = new Vector3(),
    palm = new Vector3();
  const chest = g.point
    .clone()
    .addScaledVector(g.normal, branch ? 0.26 : 0.42)
    .addScaledVector(g.forward, branch ? 0 : 0.31)
    .addScaledVector(g.right, side * 0.045);
  const eye = g.point
    .clone()
    .addScaledVector(g.normal, branch ? 0.365 : 0.46)
    .addScaledVector(g.forward, branch ? 0 : 0.52);
  let goal,
    choice,
    blocked,
    best = Infinity;
  const attempt = (support, a, b) => {
    const f = support.sample(a, b);
    wrist.copy(f.point).addScaledVector(f.normal, 0.035);
    if (!goal) goal = wrist.clone();
    axis.subVectors(wrist, chest);
    const length = axis.length();
    const extension = max(0, length - 0.44);
    let cost = wrist.distanceTo(goal) + 0.5 * extension;
    if (cost >= best) return;
    const hit = palmContact(wood, tree, support, side, wrist, f);
    if (hit) {
      if (hit.limb && !choice) (blocked ??= new Set()).add(hit.limb);
      return hit;
    }
    const behind = axis.dot(f.normal);
    const forearm = armContact(wood, tree, support.id, chest, axis.normalize(), length, 0.071);
    // At a tight crotch the elbow can bend around a lip that the straight
    // line from shoulder to wrist would clip. Prefer an unobstructed reach.
    if (forearm) cost += 0.49 - 2 * forearm.gap;
    cost += 2.4 * max(0, 0.045 + behind);
    palm.copy(wrist).addScaledVector(f.forward, 0.13);
    const separation = min(wrist.distanceTo(eye), palm.distanceTo(eye));
    const lateral = axis.subVectors(wrist, g.point).dot(g.right) * side;
    cost += 0.9 * max(0, 0.085 - lateral) + 1.6 * max(0, 0.22 - separation);
    if (support !== g) {
      cost += 0.055 + 0.064 * (1 - f.forward.dot(g.forward));
      // When straddling a fork, leave space for the elbow by turning
      // the palm onto the near face instead of reaching around the lip.
      if (branch) cost += 0.55 * extension + 0.75 * max(0, 0.16 + behind);
    }
    if (cost < best) {
      best = cost;
      choice = { support, a, b };
    }
    return forearm;
  };
  const obstruction = attempt(g, reach, width);
  if (!obstruction) return choice;
  for (const [a, b] of inwardHolds) attempt(g, a * reach, b * width);
  if (best < 0.19) return choice;

  // The fork itself can serve as a foothold. Probe its facing side, then
  // either flank. Keep enough bark beyond the wrist for all four digits.
  function brace(limb, angles) {
    const s = nearestArc(limb, chest),
      end = nearestArc(limb, goal),
      length = lengthOf(limb);
    for (const d of [end, s, 0.5 * (s + end), s + 0.19, s - 0.19, s + 0.36, s - 0.36]) {
      const along = clamp(d, 0.007, length - 0.007);
      const f = branchFrame(limb, along);
      axis.subVectors(chest, f.center);
      const angle = around(f, axis.x, axis.y, axis.z);
      for (const da of angles) {
        for (const direction of [1, -1]) {
          if ((direction > 0 ? length - along : along) < 0.15) continue;
          attempt(onLimb(limb, along, angle + da, direction, g.forward), 0, 0);
        }
      }
    }
  }
  const limb = obstruction.limb;
  const faces = [0, 0.38, -0.38, 0.79, -0.79];
  if (limb) brace(limb, faces);
  else {
    for (const dy of [0, 0.15, -0.15, 0.32, -0.32]) {
      const h = goal.y - tree.y - 0.05 + dy;
      const c = trunkAt(tree, h);
      const support = onTrunk(tree, h, atan2(chest.x - c.x, c.z - chest.z));
      for (const w of [0, 0.09, -0.09, 0.19, -0.19]) attempt(support, 0, w);
    }
  }
  if (best > 0.39) {
    for (const a of [reach, reach * 0.5, 0, -0.15, -0.3, reach + 0.21, reach + 0.35, -0.45]) {
      if (a > g.ahead - 0.15) continue;
      for (const shift of [0, 0.12, -0.12, 0.24, -0.24, 0.38, -0.38]) attempt(g, a, width + side * shift);
    }
  }
  // In a crowded crown the nearest fork can force a long reach between
  // two other boughs. Compare the facing bark of the intervening limbs
  // before committing the paw to a distant hold.
  if (blocked && best > 0.27) {
    for (const other of [...blocked]) {
      if (choice && (other === limb || other === g.id)) continue;
      brace(other, other === limb ? [0.19, -0.19, 0.58, -0.58, 1.08, -1.08] : faces);
      if (best <= 0.27) break;
    }
  }
  return choice;
}

// Each rigid segment occupies the cells touched by its radius, with space
// for the squirrel's whole body. This keeps collision cost local even when
// the surrounding forest contains thousands of side branches.
const size = 3.5;
const cell = (x) => Math.floor(x / size);
const key = (x, y, z) => x + 128 * z + 16384 * y;
const empty = [];
const indexes = new WeakMap();

export function woodIndex(world) {
  const trees = world.trees;
  if (!indexes.has(trees)) indexes.set(trees, new WoodIndex(trees));
  return indexes.get(trees);
}

class WoodIndex {
  constructor(trees) {
    this.trees = trees;
    this.grid = new Map();
    for (const tree of trees) {
      for (const limb of tree.wood || tree.branches) {
        const { knots } = spine(limb);
        for (let i = 1; i < knots.length; i++) {
          const a = knots[i - 1].p,
            b = knots[i].p;
          const dx = b.x - a.x,
            dy = b.y - a.y,
            dz = b.z - a.z;
          const length = knots[i].d - knots[i - 1].d;
          const seg = {
            a,
            dx,
            dy,
            dz,
            limb,
            length,
            r0: a.r,
            dr: b.r - a.r,
            d: knots[i - 1].d,
            len2: length * length,
          };
          const span = max(a.r, b.r) * 1.06 + 0.85;
          for (let y = cell(min(a.y, b.y) - span); y <= cell(max(a.y, b.y) + span); y++) {
            for (let x = cell(min(a.x, b.x) - span); x <= cell(max(a.x, b.x) + span); x++) {
              for (let z = cell(min(a.z, b.z) - span); z <= cell(max(a.z, b.z) + span); z++) {
                const k = key(x, y, z);
                let list = this.grid.get(k);
                if (!list) this.grid.set(k, (list = []));
                list.push(seg);
              }
            }
          }
        }
      }
    }
  }

  segments(p) {
    return this.grid.get(key(cell(p.x), cell(p.y), cell(p.z))) || empty;
  }

  clearPath(from, to) {
    const steps = Math.ceil(from.distanceTo(to) / 0.085),
      probe = new Vector3();
    for (let i = 1; i < steps; i++) {
      probe.lerpVectors(from, to, i / steps);
      if (this.contact(probe, { low: 0, high: 0, radius: 0.085 })) return false;
    }
    return true;
  }

  // The head is above the paws on a leaning trunk. Check the actual eye
  // height, including during the short follow-through of a catch.
  clearEye(p) {
    for (let i = 0; i < 5; i++) {
      let moved = false;
      for (const t of this.trees) {
        if (Math.abs(p.x - t.x) > 4.8 || Math.abs(p.z - t.z) > 4.8 || p.y > t.h + t.y || p.y < t.y - 0.86)
          continue;
        const c = trunkAt(t, p.y - t.y),
          x = p.x - c.x,
          z = p.z - c.z;
        const d = hypot(x, z),
          limit = c.r * 1.065 + 0.106;
        if (d > limit) continue;
        const k = limit / max(0.00001, d);
        p.x = c.x + x * k;
        p.z = c.z + z * k;
        moved = true;
      }
      const hit = this.contact(p, { low: 0, high: 0, radius: 0.095 });
      if (hit) {
        const push = -hit.gap + 0.002;
        p.x += hit.nx * push;
        p.y += hit.ny * push;
        p.z += hit.nz * push;
      } else if (!moved) return;
    }
  }

  // Capsule-to-tapered-tube distance. Search the segment interiors as well
  // as both clamped ends. Low and high follow the body normal on a limb.
  contact(
    p,
    { axis = up, low = 0.145, high = 0.508, radius = 0.154, ignore = null, exclude = null, range = 0 } = {}
  ) {
    let best = null,
      limit = range;
    const ux = axis.x,
      uy = axis.y,
      uz = axis.z;
    for (const seg of this.segments(p)) {
      const { limb, a, dx, dy, dz, len2 } = seg;
      if (limb === ignore || limb === exclude) continue;
      const x = p.x - a.x,
        y = p.y - a.y,
        z = p.z - a.z;
      const v = x * dx + y * dy + z * dz;
      const along = x * ux + y * uy + z * uz;
      const k = ux * dx + uy * dy + uz * dz;
      // Minimize squared separation minus squared linearly changing radius.
      // Clamping one parameter changes the nearest point of the other line.
      const base = radius + seg.r0 * 1.04,
        dr = seg.dr * 1.04;
      const den = len2 - dr * dr;
      let s = clamp((v - along * k + base * dr) / max(1e-8, den - k * k), 0, 1);
      const h = clamp(s * k - along, low, high);
      s = clamp((v + h * k + base * dr) / den, 0, 1);
      const q = clamp(s * k - along, low, high);
      const nx = x + q * ux - s * dx,
        ny = y + q * uy - s * dy,
        nz = z + q * uz - s * dz;
      const r = base + dr * s;
      const ds = nx * nx + ny * ny + nz * nz;
      if (ds >= (r + limit) ** 2 || r + limit <= 0) continue;
      const d = sqrt(ds);
      limit = d - r;
      const scale = 1 / max(0.00001, d);
      best = {
        limb,
        seg,
        along: seg.d + s * seg.length,
        gap: limit,
        nx: nx * scale,
        ny: ny * scale,
        nz: nz * scale,
        x: a.x + s * dx,
        y: a.y + s * dy,
        z: a.z + s * dz,
        r: seg.r0 + s * seg.dr,
        height: q,
      };
    }
    return best;
  }
}
