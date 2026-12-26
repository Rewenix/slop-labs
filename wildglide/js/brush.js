import { Quaternion, Vector3 } from '../vendor/three.module.min.js';
import { clamp, smooth } from './math.js';

const v = () => new Vector3();
const axis = v(),
  separation = v(),
  hinge = v(),
  point = v();

// Find the closest pair of points on the shoot and the head-to-chest
// segment. Looking around in place should never push the leaves around.
export class Brush {
  constructor() {
    this.eye = v();
    this.body = v();
    this.span = v();
    this.tail = v();
    this.palms = [v(), v()];
    this.elbows = [v(), v()];
    this.clearPaws();
  }
  // Use the final posed wrists, including the moving hand in a transfer.
  clearPaws(root) {
    for (let i = 0; i < 2; i++) {
      const arm = root?.visible && root.userData.forearms?.[i];
      if (arm?.visible) {
        this.palms[i].copy(arm.palm);
        this.elbows[i].copy(arm.elbow);
      } else {
        this.palms[i].set(200, 200, 200);
        this.elbows[i].copy(this.palms[i]);
      }
    }
  }
  update(eye, dt, player, hip) {
    const body = this.body;
    this.eye.copy(eye);
    if (hip) body.copy(hip);
    else if (player?.mode === 'cling' && player.frame) {
      body.copy(eye).addScaledVector(player.frame.forward, -0.56).addScaledVector(player.frame.normal, -0.15);
    } else if (player?.mode === 'climb') {
      // From the crown of the head to the haunches, leaning in toward
      // the bark. Use the planted angle even while looking over a shoulder.
      const theta = player.theta ?? 0;
      body.set(eye.x - 0.21 * Math.sin(theta), eye.y - 0.97, eye.z + 0.21 * Math.cos(theta));
    } else {
      body.copy(eye);
      body.y -= 0.37;
    }
    this.span.subVectors(body, eye);
    if (this.dt === undefined || this.tail.distanceToSquared(body) > 4) this.tail.copy(body);
    this.dt = clamp(dt, 0, 0.2);
    this.tail.lerp(body, 1 - Math.exp(-13 * this.dt));
  }

  bend(shoot) {
    const { from, tip } = shoot;
    const previous = shoot.bend;
    axis.subVectors(tip, from);
    const a = axis.lengthSq();
    const len = Math.sqrt(a);
    if (a < 0.000001 || (!previous && this.eye.distanceToSquared(from) > (len + 1.8) ** 2)) return null;
    const b = axis.dot(this.span),
      c = this.span.lengthSq();
    separation.subVectors(this.eye, from);
    const d = axis.dot(separation),
      e = this.span.dot(separation);
    const u = clamp((c * d - b * e) / Math.max(1e-8, a * c - b * b), 0, 1);
    const t = clamp((b * u - e) / c, 0, 1);
    const s = clamp((d + b * t) / a, 0, 1);
    separation.addScaledVector(this.span, t).addScaledVector(axis, -s);
    const dist = separation.length();
    const reach = 0.76 + Math.min(0.31, len * 0.09);
    if (!previous && dist >= reach) return null;
    const bend =
      previous ||
      (shoot.bend = {
        away: v(),
        angle: 0,
        speed: 0,
        turn: new Quaternion(),
        curve: v(),
        shift: v(),
      });

    // Keep bending to the same side as the squirrel crosses the rest
    // position. A twig releases behind the shoulders, never through them.
    if (dist < reach) {
      const { away } = bend;
      // Let the shoot slip over the head or below the shoulders as the
      // body passes through its original position.
      const shoulder = Math.min(0.42, 0.26 / Math.sqrt(c));
      separation.addScaledVector(this.span, clamp((shoulder - t) * 1.8, -0.52, 0.52));
      separation.addScaledVector(axis, -axis.dot(separation) / a).negate();
      if (separation.lengthSq() < 0.00001) {
        if (previous) separation.copy(away);
        else separation.set(0, -1, 0).addScaledVector(axis, axis.y / a);
        if (separation.lengthSq() < 0.00001) separation.set(1, 0, 0);
      }
      separation.normalize();
      if (bend.angle < 0.015) away.copy(separation);
      else if (away.dot(separation) > 0) away.lerp(separation, 1 - Math.exp(-12 * this.dt)).normalize();
    }
    // An analytic damped spring stays stable through uneven mobile frames.
    const limit = Math.min(1.1, (shoot.travel ?? 1.56) / len);
    const target = smooth(reach, 0, dist) * Math.min(limit, 1.04 / (0.33 + s * len));
    const omega = target > bend.angle ? 47 : 14;
    const decay = Math.exp(-omega * this.dt);
    const dx = bend.angle - target,
      impulse = bend.speed + omega * dx;
    bend.angle = target + (dx + impulse * this.dt) * decay;
    bend.speed = (bend.speed - omega * impulse * this.dt) * decay;
    if (bend.angle > limit) {
      bend.angle = limit;
      bend.speed = 0;
    }
    if (!target && bend.angle < 0.0002) return (shoot.bend = null);
    hinge.crossVectors(axis, bend.away).normalize();
    bend.turn.setFromAxisAngle(hinge, bend.angle);
    // Quadratic curvature leaves the root anchored and the tip free.
    bend.shift.copy(axis).applyQuaternion(bend.turn).sub(axis);
    bend.curve.copy(bend.shift).multiplyScalar(-0.74);
    return bend;
  }
}

// One-off shoots live in large woodland batches. Retain the small ranges
// that can move and upload only those ranges while a shoot is disturbed.
export function flexible(batch, start, shoot) {
  (batch.flex ||= []).push({ shoot, start, end: batch.weight.length });
}

export function bindShoots(batch, mesh) {
  for (const { shoot, start, end } of batch.flex || []) {
    const { position: pos, normal } = mesh.geometry.attributes;
    const vertices = pos.array.slice(3 * start, 3 * end);
    const normals = normal.array.slice(3 * start, 3 * end);
    (shoot.parts ||= []).push({ pos, normal, start: 3 * start, vertices, normals });
  }
}

export function moveShoot(shoot, brush) {
  const active = !!shoot.bend;
  const bend = brush.bend(shoot);
  if (!active && !bend) return;
  const { from, tip } = shoot;
  axis.subVectors(tip, from);
  const len2 = axis.lengthSq();
  for (const { pos, normal, start, vertices, normals } of shoot.parts) {
    if (bend) {
      for (let i = 0; i < vertices.length; i += 3) {
        point.fromArray(vertices, i).sub(from);
        const s = clamp(point.dot(axis) / len2, 0, 1);
        point
          .applyQuaternion(bend.turn)
          .addScaledVector(bend.curve, s * (1 - s))
          .add(from);
        point.toArray(pos.array, start + i);
        point
          .fromArray(normals, i)
          .applyQuaternion(bend.turn)
          .toArray(normal.array, start + i);
      }
    } else {
      pos.array.set(vertices, start);
      normal.array.set(normals, start);
    }
    for (const attribute of [pos, normal]) {
      // Out of view, WebGL may not consume the pending range this frame.
      if (!attribute.updateRanges.some((r) => r.start === start))
        attribute.addUpdateRange(start, vertices.length);
      attribute.needsUpdate = true;
    }
  }
}
