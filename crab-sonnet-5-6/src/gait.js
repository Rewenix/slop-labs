import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './math.js';
import { groundHeight } from './terrain.js';

/**
 * Procedural walking. Planted feet stay put in the world; when a foot falls too far
 * behind where it wants to be, its group of four swings forward while the other four hold.
 */
export class Gait {
  constructor(crab, onStep = () => {}) {
    this.crab = crab;
    this.onStep = onStep;
    this.lastGroup = 1;
    this.wasDangling = false;
    this.replant();
  }

  /** Where a leg's foot should rest if the crab stood at (position, heading). */
  home(leg, position, heading, out, tuck = 1) {
    const x = leg.hip.x + leg.direction.x * leg.reach * tuck;
    const z = leg.hip.z + leg.direction.y * leg.reach * tuck;
    const c = Math.cos(heading), s = Math.sin(heading);
    out.set(position.x + x * c + z * s, 0, position.z - x * s + z * c);
    out.y = groundHeight(out.x, out.z) + 0.004;
    return out;
  }

  replant() {
    const { root, legs } = this.crab;
    for (const leg of legs) {
      this.home(leg, root.position, root.rotation.y, leg.foot);
      leg.stepping = false;
    }
  }

  update(dt, { mode, velocity, omega, time, burrow }) {
    const { root, body, legs } = this.crab;
    const position = root.position, heading = root.rotation.y;
    const target = new THREE.Vector3();

    if (mode === 'dangle') {
      root.updateMatrixWorld(true);
      legs.forEach((leg, i) => {
        const wiggle = Math.sin(time * 9 + i * 1.9);
        target.set(
          leg.hip.x + leg.direction.x * (0.82 + wiggle * 0.08) * leg.size,
          leg.hip.y - 0.3 + Math.cos(time * 7.3 + i * 2.6) * 0.14,
          leg.hip.z + leg.direction.y * (0.82 + wiggle * 0.08) * leg.size + Math.sin(time * 6 + i) * 0.1,
        );
        body.localToWorld(target);
        // Follow tightly so legs never trail behind a fast drag.
        leg.foot.lerp(target, 1 - Math.exp(-28 * dt));
        leg.stepping = false;
      });
    } else if (burrow > 0.02) {
      legs.forEach((leg, i) => {
        this.home(leg, position, heading, target, lerp(1, 0.74, burrow));
        target.y -= 0.76 * burrow;
        const scrabble = burrow < 0.96 ? 0.09 : 0;
        target.y += Math.max(0, Math.sin(time * 17 + i * 2.2)) * scrabble;
        leg.foot.lerp(target, 1 - Math.exp(-14 * dt));
        leg.stepping = false;
      });
    } else {
      const speed = velocity.length() + Math.abs(omega) * 1.2;
      const duration = clamp(0.24 - speed * 0.055, 0.11, 0.24);
      const predicted = new THREE.Vector3();

      for (const leg of legs) {
        if (!leg.stepping) continue;
        leg.t += dt / duration;
        const t = clamp(leg.t, 0, 1);
        const ahead = (1 - t) * duration + duration * 0.5;
        predicted.copy(position).addScaledVector(velocity, ahead);
        this.home(leg, predicted, heading + omega * ahead, target);
        if (leg.t >= 1) {
          leg.foot.copy(target);
          leg.stepping = false;
          this.onStep(leg.foot);
        } else if (leg.t > 0) {
          leg.foot.lerpVectors(leg.from, target, smoothstep(0, 1, t));
          leg.foot.y += Math.sin(Math.PI * t) * (0.11 + Math.min(speed, 2.5) * 0.035);
        }
      }

      const errors = legs.map(leg => this.home(leg, position, heading, target).distanceTo(leg.foot));
      const threshold = speed > 0.08 ? 0.05 : 0.09;
      const start = leg => {
        leg.stepping = true;
        // A slight stagger keeps the four legs from moving like one machine.
        leg.t = -leg.index * 0.06;
        leg.from.copy(leg.foot);
      };

      if (!legs.some(leg => leg.stepping)) {
        const worst = [0, 1].map(g => Math.max(...errors.filter((_, i) => legs[i].group === g)));
        const next = 1 - this.lastGroup;
        const group = worst[next] > threshold ? next : worst[this.lastGroup] > threshold ? this.lastGroup : null;
        if (group !== null) {
          legs.forEach((leg, i) => { if (leg.group === group && errors[i] > threshold * 0.4) start(leg); });
          this.lastGroup = group;
        }
      } else {
        // Never let a planted foot get dragged out of reach.
        legs.forEach((leg, i) => { if (!leg.stepping && errors[i] > 0.55) start(leg); });
      }
    }

    root.updateMatrixWorld(true);
    const local = new THREE.Vector3();
    for (const leg of legs) this.crab.solveLeg(leg, body.worldToLocal(local.copy(leg.foot)));
  }
}
