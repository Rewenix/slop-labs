// The arms: named poses, spring motion, and inverse kinematics for picking things up.
import { Vector3 } from 'three';
import { CLAW, COXA, HEAD } from './anatomy.js';

// [yaw, pitch, roll] for ischium, merus, carpus, palm. Positive yaw swings the arm forwards and in.
export const POSE = {
  rest: [0.86, -0.05, 0, -0.45, -0.02, 0, 0.95, -0.04, 0, 1.32, -0.1, 0],
  carry: [0.81, 0.03, 0, -0.46, 0.04, 0, 1.02, 0.02, 0, 1.4, -0.08, 0],
  guard: [0.74, 0.16, 0, -0.42, 0.26, 0, 0.92, 0.12, 0, 1.02, 0.02, -0.1],
  threat: [0.35, 0.25, 0, -0.5, 0.45, 0, 0.5, 0.25, 0, 0.6, 0.05, 0],
  threatHigh: [0.3, 0.32, 0, -0.52, 0.58, 0, 0.42, 0.26, 0, 0.5, 0.1, 0],
  tuck: [0.67, -0.11, 0, -0.56, -0.06, 0, 1.25, -0.07, 0, 1.54, -0.07, 0],
  mouth: [0.98, 0.12, 0, -0.52, 0.3, 0, 1.3, 0.18, 0.1, 1.62, 0.06, 0.25],
  drop: [0.79, -0.08, 0, -0.45, -0.08, 0, 1.04, -0.11, 0, 1.29, -0.21, 0],
};
const LIMIT = [
  [0.1, 1.3],
  [-0.6, 0.8],
  [-0.4, 0.4],
  [-0.9, 0.3],
  [-0.5, 0.95],
  [-0.4, 0.4],
  [0.1, 1.75],
  [-0.4, 0.55],
  [-0.4, 0.4],
  [-0.2, 1.95],
  [-0.65, 0.6],
  [-0.7, 0.7],
];
const FREE = [0, 1, 3, 4, 6, 7, 9, 10],
  clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Tip position in the body frame (left-hand side convention) for a set of joint angles.
export function tipOf(a, K, out) {
  let x = K.palm - 0.3,
    y = 0.02,
    z = 0.1;
  const L = [0, CLAW.base, CLAW.merus, CLAW.carpus];
  for (let k = 3; k >= 0; k--) {
    // rotate by roll, pitch, yaw, then move to the joint
    const r = a[k * 3 + 2],
      p = a[k * 3 + 1],
      w = -a[k * 3];
    let c = Math.cos(r),
      s = Math.sin(r),
      t = c * y - s * z;
    z = s * y + c * z;
    y = t;
    c = Math.cos(p);
    s = Math.sin(p);
    t = c * x - s * y;
    y = s * x + c * y;
    x = t;
    c = Math.cos(w);
    s = Math.sin(w);
    t = c * x + s * z;
    z = -s * x + c * z;
    x = t;
    x += L[k];
  }
  return out.set(x + COXA[0].p[0], y + COXA[0].p[1], z + COXA[0].p[2]);
}

const n = FREE.length,
  J = Array.from({ length: 3 }, () => new Float64Array(n)),
  A = Array.from({ length: n }, () => new Float64Array(n + 1)),
  t0 = new Vector3(),
  t1 = new Vector3();
// Damped least squares, gently pulled towards a natural-looking pose.
export function reach(a, K, target, natural, iterations = 5) {
  for (let it = 0; it < iterations; it++) {
    tipOf(a, K, t0);
    const e = [target.x - t0.x, target.y - t0.y, target.z - t0.z],
      m = Math.hypot(...e),
      k = m > 1.6 ? 1.6 / m : 1;
    for (let i = 0; i < 3; i++) e[i] *= k;
    FREE.forEach((q, c) => {
      const o = a[q];
      a[q] = o + 1e-3;
      tipOf(a, K, t1);
      a[q] = o;
      J[0][c] = (t1.x - t0.x) * 1e3;
      J[1][c] = (t1.y - t0.y) * 1e3;
      J[2][c] = (t1.z - t0.z) * 1e3;
    });
    const mu = 0.1;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++)
        A[r][c] = J[0][r] * J[0][c] + J[1][r] * J[1][c] + J[2][r] * J[2][c] + (r === c ? 0.05 + mu : 0);
      A[r][n] = J[0][r] * e[0] + J[1][r] * e[1] + J[2][r] * e[2] + mu * (natural[FREE[r]] - a[FREE[r]]);
    }
    for (let p = 0; p < n; p++) {
      const d = A[p][p];
      for (let c = p; c <= n; c++) A[p][c] /= d;
      for (let r = 0; r < n; r++)
        if (r !== p) {
          const f = A[r][p];
          if (f) for (let c = p; c <= n; c++) A[r][c] -= f * A[p][c];
        }
    }
    FREE.forEach((q, r) => {
      a[q] = clamp(a[q] + clamp(A[r][n], -0.35, 0.35), ...LIMIT[q]);
    });
  }
  return a;
}

export class Arm {
  constructor(claw) {
    this.claw = claw;
    this.a = [...POSE.rest];
    this.v = new Array(12).fill(0);
    this.goal = [...POSE.rest];
    this.open = 0.1;
    this.openTo = 0.1;
    this.ov = 0;
    this.k = 60;
    this.target = null;
    this.seed = claw.side * 1.7;
    this.solve = [...POSE.rest];
    this.natural = POSE.rest;
    this.life = 1;
  }
  pose(p, open = 0.1, k = 60) {
    this.goal = Array.isArray(p) ? p : POSE[p];
    this.openTo = open;
    this.k = k;
    this.target = null;
  }
  // follow a point given in the body frame, already mirrored to the left side
  reachFor(v, natural, open, k = 90) {
    if (!this.target) this.solve = [...this.a];
    this.target = (this.target || new Vector3()).copy(v);
    this.natural = POSE[natural];
    this.openTo = open;
    this.k = k;
  }
  update(dt, t) {
    let g = this.goal;
    if (this.target) g = reach(this.solve, this.claw.K, this.target, this.natural);
    const c = 2 * Math.sqrt(this.k) * 0.86,
      m = Math.max(1, Math.ceil(dt * 120)),
      h = dt / m;
    for (let q = 0; q < 12; q++) {
      const w = this.target ? 0 : this.life * 0.022 * Math.sin(t * (0.7 + q * 0.13) + q * 2.1 + this.seed);
      for (let i = 0; i < m; i++) {
        this.v[q] += (this.k * (g[q] + w - this.a[q]) - c * this.v[q]) * h;
        this.a[q] += this.v[q] * h;
      }
    }
    const ko = this.ko || 260,
      co = 2 * Math.sqrt(ko) * 0.8;
    for (let i = 0; i < m; i++) {
      this.ov += (ko * (this.openTo - this.open) - co * this.ov) * h;
      this.open += this.ov * h;
    }
    if (this.open < 0) {
      this.open = 0;
      this.ov = Math.abs(this.ov) * 0.15;
    }
  }
}
export const MOUTH = new Vector3(HEAD.mouth[0] + 0.12, HEAD.mouth[1], HEAD.mouth[2] + 0.15);
