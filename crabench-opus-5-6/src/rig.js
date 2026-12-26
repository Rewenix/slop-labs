// The crab's skeleton: turns body pose, eight footholds and two claw poses into joint angles.
import { Group, Vector3, Matrix4 } from 'three';
import { COXA, LEGS, CLAW, HEAD, STANCE } from './anatomy.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const _v = new Vector3(),
  _m = new Matrix4();

const joint = (x = 0, y = 0, z = 0) => {
  const g = new Group();
  g.position.set(x, y, z);
  g.rotation.order = 'YZX';
  return g;
};

export class Rig {
  // `part(name, kind)` returns a mesh for a named piece of the sculpt
  constructor(part) {
    this.root = new Group();
    this.root.name = 'crab';
    this.body = joint(0, STANCE, 0);
    this.root.add(this.body);
    const put = (parent, name, kind, home = [0, 0, 0]) => {
      const m = part(name, kind);
      m.position.set(...home);
      parent.add(m);
      return m;
    };

    this.carapace = put(this.body, 'carapace', 'carapace');
    this.sternum = put(this.body, 'sternum', 'under');

    // one frame per side; the right one is a mirror image
    this.sides = [1, -1].map(s => {
      const g = new Group();
      g.scale.x = s;
      this.body.add(g);
      return g;
    });

    this.legs = [];
    this.claws = [];
    this.eyes = [];
    this.antennae = [];
    this.antennules = [];
    this.mouth = [];
    this.sides.forEach((frame, si) => {
      const side = si ? -1 : 1;
      LEGS.forEach((L, i) => {
        const [b, m, c, p] = L.len,
          n = `leg${L.id}_`;
        const j0 = joint(...COXA[i + 1].p),
          j1 = joint(b),
          j2 = joint(m),
          j3 = joint(c),
          j4 = joint(p);
        frame.add(j0);
        j0.add(j1);
        j1.add(j2);
        j2.add(j3);
        j3.add(j4);
        put(j0, n + 'base', 'limb');
        put(j1, n + 'merus', 'limb');
        put(j2, n + 'carpus', 'limb');
        put(j3, n + 'propodus', 'limb');
        put(j4, n + 'dactylus', 'limb');
        this.legs.push({
          side,
          i,
          L,
          j: [j0, j1, j2, j3, j4],
          foot: new Vector3(),
          Am: 0.5,
          th: 1.2,
          Ab: 0.2,
          stretch: 1,
        });
      });
      {
        // cheliped: crusher on the crab's right, cutter on its left
        const kind = side < 0 ? 'crusher' : 'cutter',
          K = CLAW[kind];
        const j0 = joint(...COXA[0].p),
          j1 = joint(CLAW.base),
          j2 = joint(CLAW.merus),
          j3 = joint(CLAW.carpus),
          j4 = joint(K.hinge[0], K.hinge[1], 0);
        frame.add(j0);
        j0.add(j1);
        j1.add(j2);
        j2.add(j3);
        j3.add(j4);
        put(j0, 'ch_base', 'limb');
        put(j1, 'ch_merus', 'limb');
        put(j2, 'ch_carpus', 'limb');
        put(j3, kind + '_palm', 'claw');
        put(j4, kind + '_dactyl', 'claw');
        const tip = new Group();
        tip.position.set(K.palm - 0.25, 0.05, 0.12);
        j3.add(tip);
        this.claws.push({ side, kind, K, j: [j0, j1, j2, j3, j4], tip, open: 0 });
      }
      const eye = joint(...HEAD.eye);
      frame.add(eye);
      put(eye, 'eyestalk', 'stalk');
      put(eye, 'cornea', 'eye');
      this.eyes.push({ side, j: eye });
      const ant = joint(...HEAD.antenna);
      frame.add(ant);
      put(ant, 'antbase', 'limb');
      this.antennae.push({ side, j: ant });
      const nul = joint(...HEAD.antennule);
      frame.add(nul);
      put(nul, 'antennule', 'limb');
      this.antennules.push({ side, j: nul });
      const mx = joint(...HEAD.maxilliped);
      frame.add(mx);
      put(mx, 'maxilliped', 'under');
      const pp = joint(...HEAD.palp);
      mx.add(pp);
      put(pp, 'palp', 'under');
      this.mouth.push({ side, j: mx, palp: pp });
    });
    this.inv = new Matrix4();
  }

  // Bend one leg so its tip lands on `foot` (world space).
  solveLeg(leg) {
    const [b, m, c, p, d] = leg.L.len,
      C = COXA[leg.i + 1].p;
    _v.copy(leg.foot).applyMatrix4(this.inv);
    const x = _v.x * leg.side - C[0],
      y = _v.y - C[1],
      z = _v.z - C[2];
    const yaw = Math.atan2(z, x),
      r = Math.hypot(x, z);
    // the last joint leans outwards as the leg stretches and stands upright when it is tucked in
    const Ad = lerp(-1.8, -0.92, clamp((r - 2.6) / 5.2, 0, 1));
    const jx = r - d * Math.cos(Ad),
      jy = y - d * Math.sin(Ad);
    let Ab = leg.Ab,
      Am = leg.Am,
      th = leg.th;
    const K = 0.52; // share of the knee's bend taken by the carpus
    for (let it = 0; it < 4; it++) {
      const ox = b * Math.cos(Ab),
        oy = b * Math.sin(Ab),
        dx = jx - ox,
        dy = jy - oy,
        want = Math.hypot(dx, dy);
      let lo = 0.12,
        hi = 2.75;
      for (let k = 0; k < 18; k++) {
        const t = (lo + hi) / 2,
          ex = m + c * Math.cos(K * t) + p * Math.cos(t),
          ey = -c * Math.sin(K * t) - p * Math.sin(t);
        if (Math.hypot(ex, ey) > want) lo = t;
        else hi = t;
      }
      th = (lo + hi) / 2;
      leg.stretch = want / (m + c + p);
      const ex = m + c * Math.cos(K * th) + p * Math.cos(th),
        ey = -c * Math.sin(K * th) - p * Math.sin(th);
      Am = Math.atan2(dy, dx) - Math.atan2(ey, ex);
      Ab = clamp(Am * 0.42 - 0.02, -0.35, 0.75);
    }
    leg.Ab = Ab;
    leg.Am = Am;
    leg.th = th;
    const j = leg.j;
    j[0].rotation.set(0, -yaw, Ab);
    j[1].rotation.z = Am - Ab;
    j[2].rotation.z = -K * th;
    j[3].rotation.z = -(1 - K) * th;
    j[4].rotation.z = Ad - (Am - th);
  }

  // Claw pose: [yaw, pitch, roll] for base, merus, carpus and palm. Positive yaw swings forwards.
  setClaw(claw, a, open) {
    for (let k = 0; k < 4; k++) claw.j[k].rotation.set(a[k * 3 + 2], -a[k * 3], a[k * 3 + 1]);
    claw.open = open;
    claw.j[4].rotation.z = claw.K.shut + open;
  }

  update() {
    this.root.updateMatrix();
    this.body.updateMatrix();
    _m.multiplyMatrices(this.root.matrix, this.body.matrix);
    this.inv.copy(_m).invert();
    for (const leg of this.legs) this.solveLeg(leg);
    this.root.updateMatrixWorld(true);
  }
}
