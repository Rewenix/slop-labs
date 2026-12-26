import { clamp, damp, lerp, sat, smooth, TAU } from './math.js';

const { cos, sin, min, max, PI } = Math;

// The ground stride grows with speed. Integrate the distance of each
// frame separately so a change of pace never retimes earlier footfalls.
export class GroundGait {
  update(distance, dt, first, alignment) {
    this.first = first;
    const speed = dt > 0 ? min(11, distance / dt) : 0;
    const follow = (a, b, k) => (first ? b : damp(a, b, k, dt));
    const pace = (this.pace = follow(this.pace, speed, 18));
    this.braking = pace - speed > 0.48;
    this.length = 0.14 + pace * (0.406 - 0.015 * pace);
    this.weight = follow(this.weight, smooth(0.03, 0.62, speed), 19);
    this.bound = follow(this.bound, smooth(1.95, 5.3, speed), 11);
    this.trail = follow(this.trail, smooth(0.06, 3.8, speed), 7);
    this.pivot = follow(this.pivot, smooth(0.95, 0.36, alignment) * this.weight, 27);
    const advance = min(4.2 * dt, distance / this.length);
    // At a sudden stop the stagger can change faster than the feet
    // advance. Limit that change so each leg keeps moving forward
    // through its cycle and can't repeat its last footfall.
    const adjust = 1.5 * advance;
    this.timing = first ? this.bound : clamp(this.bound, this.timing - adjust, this.timing + adjust);
    this.phase = first ? 0 : (this.phase + advance) % 1;
  }

  // Load the forequarters, gather the haunches, then push off into
  // the long, extended part of the bound. The neck absorbs the dip.
  pose(leap, reduced) {
    const angle = this.phase * TAU;
    const strength = this.weight * (1 - leap) * (reduced ? 0.42 : 1);
    const run = strength * this.bound;
    const walk = strength - run;
    this.chest = -0.024 * run * sin(angle + 0.36) + 0.006 * walk * cos(2 * angle);
    this.hip = -0.026 * run * sin(angle - 0.77) - 0.006 * walk * cos(2 * angle);
    this.chest += this.pivot * strength * 0.034;
    this.hip += this.pivot * strength * 0.018;
    this.flex = -0.025 * run * sin(angle - 0.06);
    this.sway = (0.013 * walk + 0.003 * run) * sin(angle);
    this.tail = 0.038 * walk + 0.057 * run;
  }

  // Four staggered plants at a walk. At speed the front pair catches
  // first and the back feet swing forward outside them, slightly apart
  // in time. Keep paw speed continuous at both ends of the planted arc.
  step(limb) {
    const { hind, side } = limb;
    const { weight, length, phase, bound, timing } = this;
    const start = hind
      ? lerp(side < 0 ? 0.5 : 0, 0.314 + side * 0.016, timing)
      : side * lerp(0.25, 0.024, timing);
    const t = (1 + phase - start) % 1;
    const stroke = min(0.62 * length, (hind ? 0.398 : 0.36) + (hind ? 0.086 : 0.062) * bound);
    const duty = stroke / length;
    const swing = sat((t - duty) / (1 - duty));
    const sweep = sin(PI * swing);
    const lift = sweep * sweep * (1.7 - 0.7 * sweep * sweep);
    const roll = swing * (1 - swing) * (swing ** 3 - (1 - swing) ** 3);
    const offset =
      t < duty ? stroke * 0.5 - t * length : stroke * (smooth(0, 1, swing) - 0.5) + (length - stroke) * roll;
    limb.swing = swing;
    // Gather the paws for a short push-off if the animal changes
    // direction faster than the torso can turn.
    const pivot = smooth(0.03, 0.96, this.pivot);
    limb.stroke = weight * offset * (1 - 0.71 * pivot);
    limb.lift = weight * (0.072 + (hind ? 0.074 : 0.063) * bound) * lift;
    limb.curl = -weight * (0.34 + 0.35 * bound) * lift * (0.67 + 0.64 * cos(PI * swing));
    limb.lift += pivot * ((hind ? 0.074 : 0.092) - 0.55 * limb.lift);
    limb.curl = lerp(limb.curl, -0.48, pivot);
    limb.width = weight * bound * (hind ? 0.051 + 0.012 * lift : -0.075);
  }

  // The straight part of the stroke already cancels forward motion.
  // While steering, also hold the pad at its last world contact. Carry
  // that correction through toe-off and release it as the foot rises.
  plant(limb, target, dt) {
    const { wrist, shift, swing, side } = limb;
    const stance = swing === 0 && this.pivot < 0.09;
    if (this.first || this.pivot >= 0.09) limb.replant = 0;
    if (this.first || (stance && !limb.stance && !limb.replant)) shift.set(0, 0, 0);
    else if (stance && !limb.replant) {
      const x = side * clamp(target.x * side, 0.068, 0.3);
      const limit = 0.184 - 0.054 * this.bound;
      shift.set(x - wrist.x, 0, target.z - wrist.z);
      if (this.braking && shift.lengthSq() > limit * limit) limb.replant = 1;
      shift.clampLength(0, limit);
    }
    const contact = 1 - smooth(0, 0.42, swing);
    limb.stance = swing < 0.025 && this.pivot < 0.09;
    // A hard stop can leave a foot trailing past its reach. Pick it
    // up once and set it back below the body.
    if (limb.replant) {
      limb.replant = max(0, limb.replant - 7.7 * dt);
      wrist.addScaledVector(shift, contact * smooth(0, 1, limb.replant));
      if (!limb.replant) shift.set(0, 0, 0);
      return 0.046 * contact * sin(PI * limb.replant);
    }
    wrist.addScaledVector(shift, contact * (1 - smooth(0.06, 0.72, this.pivot)));
    return 0;
  }
}
