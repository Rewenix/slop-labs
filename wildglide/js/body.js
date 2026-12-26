import { conformBark } from './bark.js';
import { armContact, onLimb, stepHeight, nearestArc, branchFrame, lengthOf, around } from './wood.js';
import { Color, MathUtils, Matrix4, Mesh, Quaternion, Vector3 } from '../vendor/three.module.min.js';

export const bodyJoints = 26;
const { lerp, clamp, smoothstep } = MathUtils;
const { abs, sin, cos, max, min, PI } = Math;
const V = () => new Vector3();

// The first ring continues under the jaw. There is deliberately no closed
// end at the shoulders. The last few sections are the flattened brush.
//       along, out, half width, half depth, joint
const back = [
  [0.29, 0.385, 0.119, 0.089, 0],
  [0.21, 0.369, 0.17, 0.105, 0.55],
  [0.14, 0.357, 0.211, 0.116, 1],
  [0.065, 0.345, 0.224, 0.12, 1.51],
  [-0.018, 0.329, 0.227, 0.13, 2],
  [-0.093, 0.302, 0.229, 0.135, 2.5],
  [-0.17, 0.277, 0.231, 0.142, 3],
  [-0.24, 0.258, 0.228, 0.153, 3.3],
  [-0.32, 0.254, 0.23, 0.147, 3.66],
  [-0.4, 0.245, 0.228, 0.143, 4],
  [-0.467, 0.241, 0.194, 0.125, 4.27],
  [-0.525, 0.235, 0.125, 0.096, 4.6],
  [-0.571, 0.235, 0.074, 0.069, 4.9],
  [-0.62, 0.242, 0.053, 0.047, 5],
  [-0.69, 0.264, 0.091, 0.052, 5.15],
  [-0.79, 0.308, 0.143, 0.084, 5.36],
  [-0.94, 0.384, 0.18, 0.109, 5.7],
  [-1.09, 0.488, 0.196, 0.123, 6],
  [-1.22, 0.61, 0.202, 0.127, 6.26],
  [-1.36, 0.739, 0.174, 0.101, 6.51],
  [-1.48, 0.859, 0.125, 0.076, 6.74],
  [-1.56, 0.974, 0.069, 0.044, 6.92],
  [-1.59, 1.016, 0.004, 0.004, 7],
];
const bind = [
  [0.29, 0.385],
  [0.14, 0.357],
  [-0.018, 0.329],
  [-0.17, 0.277],
  [-0.4, 0.245],
  [-0.62, 0.242],
  [-1.09, 0.488],
  [-1.59, 1.016],
];
const tuckWeight = [0, 1, 0.958, 0.81, 0.525, 0.32, 0.1, 0.036];
// On a limb the squirrel flattens against the wood, curling its forequarters
// under the chin when it looks back or down over a shoulder.
const crouch = [
  [0.01, 0.285],
  [0.155, 0.227],
  [0.255, 0.227],
  [0.329, 0.315],
  [0.411, 0.518],
  [0.45, 0.65],
  [0.54, 0.79],
  [0.62, 1],
];
const skin = (k, p) =>
  k >= 16
    ? [k < 21 ? 14 : 15, k, smoothstep(p.y, -0.376, -0.302)]
    : [Math.floor(k), Math.ceil(k), k - Math.floor(k)];
const toeLayout = Array.from({ length: 5 }, (_, i) => {
  const f = i - 2;
  return { x: 0.027 + 0.022 * f, y: -0.312 - 0.007 * f * f - 0.005 * f, fan: 0.014 * f + 0.029 };
});

function coatGeometry(mesh, low, random) {
  const buff = new Color(0xffedca),
    umber = new Color(0x482d21),
    silver = new Color(0xb1937b);
  const coat = new Color(0x95684a);
  const color = new Color(),
    blend = new Color(),
    pt = V(),
    other = V(),
    dir = V(),
    normal = V(),
    across = V();
  function loft(sections, count, shading, amount, repeat, kind = 0) {
    const rings = sections.map(([y, z, rx, rz, k, x = 0], i) =>
      Array.from({ length: count + 1 }, (_, j) => {
        const a = (2 * PI * j) / count;
        const p = new Vector3(x + rx * sin(a), y, z + rz * cos(a));
        const col = shading(a, p, i);
        return { p, col, k, u: (j * repeat) / count, v: -y * 5.4 };
      })
    );
    for (let i = 0; i < rings.length; i++)
      for (let j = 0; j <= count; j++) {
        const ring = rings[i],
          a = ring[j];
        dir.subVectors(rings[min(i + 1, rings.length - 1)][j].p, rings[max(i - 1, 0)][j].p).normalize();
        across.subVectors(ring[(j + 1) % count].p, ring[(j + count - 1) % count].p).normalize();
        normal.crossVectors(dir, across).normalize();
        a.n = normal.clone();
        a.id = mesh.vertex(a.p, normal, a.u, a.v, a.col, skin(a.k, a.p), kind, dir);
        if (!i || !j) continue;
        const b = rings[i - 1][j],
          c = ring[j - 1],
          d = rings[i - 1][j - 1];
        mesh.triangle(a.id, b.id, c.id);
        mesh.triangle(b.id, d.id, c.id);
        const haunch = a.k >= 8 && a.k < 14 && i <= 3;
        const hairs = Math.floor((amount + (haunch ? 3.4 : 0)) * (low ? 0.78 : 1) + random());
        for (let h = 0; h < hairs; h++) {
          const s = random(),
            t = random();
          pt.lerpVectors(b.p, d.p, s);
          other.lerpVectors(a.p, c.p, s);
          dir.subVectors(other, pt).normalize();
          pt.lerp(other, t);
          normal
            .lerpVectors(b.n, d.n, s)
            .lerp(other.lerpVectors(a.n, c.n, s), t)
            .normalize();
          const k = lerp(b.k, a.k, t);
          const brush = k < 7.01 ? smoothstep(k, 4.85, 5.7) : 0;
          if (haunch) dir.negate();
          dir
            .addScaledVector(normal, 0.16 + random() * 0.29)
            .addScaledVector(across, (random() - 0.5) * (haunch ? 0.76 : 0.37))
            .normalize();
          const width =
            (0.0004 + 0.00069 * random()) * (low ? 1.27 : 1) * (1 + brush * 2.08) * (haunch ? 1.45 : 1);
          const length = (haunch ? 0.039 : 0.031 + brush * 0.102) * (0.48 + random() * 0.76);
          const u = lerp(a.u, c.u, s),
            v = lerp(b.v, a.v, t);
          color
            .copy(b.col)
            .lerp(d.col, s)
            .lerp(blend.copy(a.col).lerp(c.col, s), t)
            .multiplyScalar(0.72 + 0.47 * random());
          if (random() < 0.12) color.lerp(buff, 0.085);
          const bone = skin(k),
            id = mesh.vertex(pt, normal, u, v, color, bone, 0, dir, -width);
          mesh.vertex(pt, normal, u, v, color, bone, 0, dir, width);
          pt.addScaledVector(dir, length);
          mesh.vertex(pt, normal, u, v + length * 5.4, color.multiplyScalar(1.16), bone, 0, dir);
          mesh.triangle(id, id + 1, id + 2);
        }
      }
  }
  const bib = (a, p) => {
    const brush = smoothstep(-p.y, 0.56, 0.78);
    const flank = cos(a) + 0.043 * sin(23 * p.y + 9 * a) + 0.016 * sin(51 * p.y + 13 * a);
    const fold = smoothstep(abs(sin(a)), 0.52, 1) * (1 - brush);
    const wing = (1 - brush) * smoothstep(0.15 - p.y, 0, 0.24) * smoothstep(p.y, -0.52, -0.274);
    const lip = wing * (1 - smoothstep(abs(flank + 0.51), 0.066, 0.38));
    p.z += (0.034 + 0.011 * sin(8 * a + p.y * 8)) * fold - 0.012 * lip;
    p.x *= 1 + 0.075 * fold + 0.33 * lip;
    const edge = 1 - smoothstep(abs(flank + 0.73), 0.035, 0.296);
    const c = coat.clone().lerp(silver, 0.6 * smoothstep(flank, 0.32, 1));
    c.lerp(umber, 0.9 * edge).lerp(buff, 0.87 * (1 - smoothstep(flank, -1, -0.76)));
    c.lerp(coat, 0.6 * lip).lerp(new Color(0xe4b77a), 0.4 * lip ** 2);
    c.lerp(umber, brush * (0.96 - 0.42 * smoothstep(-p.y, 1.26, 1.58)));
    c.lerp(silver, brush * (0.46 * smoothstep(abs(sin(a)), 0.52, 1) + 0.09 * (1 + sin(a * 23 + 1.6 * p.y))));
    // The tucked fur between a haunch and the flank catches less sky.
    const crease = 1 - smoothstep(abs(p.y + 0.314), 0.02, 0.213);
    const shadow = crease * smoothstep(abs(sin(a)), 0.12, 0.52);
    const shade = 0.85 + 0.11 * sin(6 * a + sin(8 * p.y)) - 0.27 * brush - 0.24 * smoothstep(p.y, -0.26, 0.2);
    return c.multiplyScalar(shade * (1 - 0.31 * fold) * (1 - 0.48 * shadow));
  };
  loft(back, low ? 18 : 26, bib, low ? 3.52 : 4.21, 5.6);
  for (const side of [-1, 1]) {
    const j = side < 0 ? 8 : 11;
    // Thigh, knee and hock. Each cross-section follows the flexed leg
    // instead of stretching the fur between the rump and a fixed foot.
    const leg = [
      [0, 0, 0.056, 0.049, j],
      [-0.059, 0.004, 0.105, 0.094, j + 0.185],
      [-0.14, 0.005, 0.102, 0.09, j + 0.49],
      [-0.203, 0, 0.075, 0.069, j + 0.76],
      [-0.261, 0, 0.058, 0.06, j + 1],
      [-0.344, 0, 0.051, 0.05, j + 1.33],
      [-0.443, 0, 0.041, 0.039, j + 1.68],
      [-0.51, 0, 0.043, 0.039, j + 1.92],
      [-0.535, 0, 0.04, 0.034, j + 2],
      [-0.565, 0, 0.01, 0.01, j + 2],
    ];
    loft(
      leg,
      low ? 8 : 12,
      (a, p) => {
        const root = 1 - smoothstep(-p.y, 0.09, 0.21);
        const crease = 1 - smoothstep(-p.y, 0.029, 0.127);
        const shade =
          0.48 +
          0.16 * side * sin(a) +
          0.15 * cos(a) +
          0.047 * sin(4 * a - 13 * p.y) +
          0.09 * root -
          0.13 * crease;
        return coat
          .clone()
          .lerp(buff, 0.34 * (1 - smoothstep(cos(a), -0.83, -0.33)))
          .lerp(buff, 0.79 * root * (1 - smoothstep(side * sin(a), -0.57, 0.55)))
          .lerp(umber, 0.91 * smoothstep(-p.y, 0.202, 0.305))
          .multiplyScalar(shade);
      },
      2.85,
      2.38
    );
    const sole = side < 0 ? 14 : 15;
    // A short ankle and five long spreading toes. The basis at the
    // hock puts the claw tips a few millimetres into the bark.
    const foot = (a, p) =>
      new Color(0x9b6249)
        .lerp(umber, 0.34 * (1 - cos(a)) + 0.28 * smoothstep(-p.y, 0.38, 0.54))
        .multiplyScalar(0.51 + 0.17 * cos(a));
    loft(
      [
        [-0.355, -0.013, 0.028, 0.017, sole, 0.029 * side],
        [-0.399, -0.011, 0.053, 0.028, sole, 0.023 * side],
        [-0.437, -0.006, 0.049, 0.032, sole, 0.017 * side],
        [-0.501, 0, 0.046, 0.039, sole],
        [-0.535, 0, 0.043, 0.039, sole],
        [-0.568, 0, 0.008, 0.008, sole],
      ],
      low ? 8 : 10,
      foot,
      1.3,
      1.2,
      1
    );
    for (let i = 0; i < 5; i++) {
      const toe = (side < 0 ? 16 : 21) + i,
        t = toeLayout[i];
      const x = t.x * side,
        y = t.y,
        fan = t.fan * side;
      loft(
        [
          [y, -0.02, 0.008, 0.009, toe, x + fan],
          [y - 0.022, -0.011, 0.013, 0.014, toe, x + fan * 0.82],
          [lerp(y, -0.4, 0.65), -0.009, 0.013, 0.014, toe, x + fan * 0.26],
          [-0.4, -0.014, 0.011, 0.013, toe, x],
        ],
        low ? 4 : 6,
        foot,
        0,
        1,
        1
      );
      loft(
        [
          [y - 0.005, -0.02, 0.009, 0.009, toe, x + fan],
          [y + 0.021, -0.025, 0.006, 0.007, toe, x + fan * 1.12],
          [y + 0.031, -0.052, 0.001, 0.001, toe, x + fan * 1.19],
        ],
        4,
        () => new Color(0x170e0b),
        0,
        1,
        2
      );
    }
  }
  return mesh.finish();
}

// Find the lowest position the hips can occupy when a bough comes
// between the squirrel's hind feet. The movement capsule already
// reserves the room for a crouch just below the forepaws.
const compress = [0, 0.18, 0.38, 0.63, 1, 1, 1, 1];
function clearance(wood, g, base) {
  if (!wood) return 0;
  let rise = 0;
  for (const w of [0, -0.116, 0.116]) {
    base
      .copy(g.point)
      .addScaledVector(g.normal, w === 0 ? 0.46 : 0.349)
      .addScaledVector(g.right, w);
    const hit = wood.contact(base, {
      axis: g.forward,
      low: -0.46,
      high: w === 0 ? 0.145 : 0.016,
      radius: 0.154,
    });
    if (hit) rise = max(rise, stepHeight(base, hit.seg) - base.y + 0.66);
  }
  return min(rise, 0.59);
}

// Alternate diagonal pairs of paws. A footprint lives in the world
// until its own stride, including while free-looking or breathing.
function hindLeg(side) {
  const heel = V(),
    rot = new Quaternion(),
    start = V(),
    lifted = new Quaternion();
  const basis = new Matrix4(),
    landing = V(),
    landed = new Quaternion();
  const probe = V(),
    axis = V(),
    hip = V(),
    knee = V(),
    p = V(),
    x = V(),
    y = V(),
    z = V();
  const joint = V(),
    ray = V(),
    direction = V(),
    aim = V(),
    last = V();
  let tree = null,
    reaching = false;
  const k = side < 0 ? 8 : 11,
    sole = side < 0 ? 14 : 15;
  let rise = 0,
    support,
    a0,
    b0;
  const toeBase = side < 0 ? 16 : 21;
  const rolled = new Quaternion().setFromAxisAngle(V().set(1, 0, 0), -2.72);
  const solePose = new Quaternion();
  const pad = { point: V(), normal: V(), right: V(), forward: V(), radius: 0 };
  function contact(point) {
    pad.point.copy(point);
    pad.normal.copy(z);
    pad.right.copy(x);
    pad.forward.copy(y);
    pad.radius = support.radius;
    conformBark(support.id, pad);
    return pad.point.sub(point).dot(z);
  }
  const flex = Array.from({ length: 5 }, () => ({ start: 0, current: 0, end: 0 }));
  function setFoot(g, a = 0, b = 0) {
    support = g;
    a0 = a;
    b0 = b;
    const foot = g.sample(a, b),
      toes = g.sample(a + 0.197, b + side * 0.046);
    // Follow the slope of the wood over the full length of the foot.
    y.subVectors(toes.point, foot.point).normalize();
    z.copy(foot.normal).lerp(toes.normal, 0.5).projectOnPlane(y).normalize();
    x.crossVectors(y, z).normalize();
    y.addScaledVector(x, -0.232 * side).normalize();
    x.crossVectors(y, z).normalize();
    y.crossVectors(z, x).normalize();
    landed.setFromRotationMatrix(basis.makeBasis(x, y, z));
    landing.copy(foot.point).addScaledVector(z, 0.046);
    axis
      .copy(y)
      .addScaledVector(x, side * 0.232)
      .normalize();
  }
  function check(g, wood, owner) {
    if (!wood) return true;
    if (armContact(wood, g.id, owner, landing, axis, 0.195, 0.072)) return false;
    probe.subVectors(joint, landing);
    const length = probe.length();
    return !wood.contact(landing, {
      axis: probe.normalize(),
      low: 0,
      high: length,
      radius: 0.079,
      ignore: owner,
    });
  }
  function plant(g, wood, a, b) {
    setFoot(g, a, b);
    return check(g, wood, g.id);
  }
  function foothold(g, wood, a, b) {
    joint
      .copy(g.point)
      .addScaledVector(g.forward, -0.31 + rise)
      .addScaledVector(g.normal, 0.46)
      .addScaledVector(g.right, side * 0.08);
    if (plant(g, wood, a, b)) return;
    if (plant(g, wood, a, b * 0.63)) return;
    if (
      rise < 0.055 &&
      (plant(g, wood, a - 0.126, b * 0.45) ||
        plant(g, wood, a - 0.224, b * 0.28) ||
        plant(g, wood, a - 0.235, b))
    )
      return;

    // If a bough comes between the heel and its usual hold, brace on
    // its facing surface. Give each foot its own side of the junction.
    let best = Infinity,
      rest = null;
    aim
      .copy(g.normal)
      .multiplyScalar(-0.79)
      .addScaledVector(g.right, side * 0.39)
      .addScaledVector(g.forward, 0.48);
    for (const [w, n] of [
      [0.243, 0.437],
      [0.18, 0.315],
      [0.325, 0.288],
      [0.128, 0.515],
      [0.35, 0.512],
      [0.267, 0.183],
      [0.081, 0.295],
    ]) {
      ray
        .copy(g.point)
        .addScaledVector(g.normal, n)
        .addScaledVector(g.right, side * w);
      const hit = wood.contact(ray, { axis: g.forward, low: min(a, -0.52), high: 0.18, radius: 0.128 });
      if (!hit) continue;
      const limb = hit.limb;
      ray.y += min(0.14, max(-0.32 + rise, stepHeight(ray, hit.seg) - ray.y + 0.222));
      const along = nearestArc(limb, ray),
        base = branchFrame(limb, along);
      direction.subVectors(ray, base.center);
      const angle = around(base, direction.x, direction.y, direction.z);
      for (const dir of [-1, 1]) {
        if ((dir < 0 ? along : lengthOf(limb) - along) < 0.217) continue;
        const brace = onLimb(limb, along, angle, dir, aim);
        setFoot(brace);
        const across = side * probe.subVectors(landing, g.point).dot(g.right);
        const out = side * axis.dot(g.right);
        const advance = probe.dot(g.forward);
        const reach = landing.distanceTo(joint);
        const cost =
          abs(across - 0.181) +
          max(0, 0.135 - across) * 2.8 +
          max(0, 0.142 - across - 0.196 * out) * 3.2 +
          0.198 * abs(out - 0.23) +
          0.53 * abs(advance + 0.44 - rise) +
          0.34 * max(0, reach - 0.386);
        if (cost >= best || reach > 0.67 || !check(g, wood, limb)) continue;
        if (cost < 0.126) return;
        best = cost;
        rest = brace;
      }
    }
    if (rest && best < 0.53) return setFoot(rest);
    for (const [da, db] of [
      [0.095, -0.112],
      [0, -0.177],
      [-0.149, 0],
      [0.197, -0.112],
      [0.225, 0.06],
      [-0.073, 0.155],
      [-0.306, -0.153],
      [0.4, -0.17],
      [0.53, -0.17],
      [0.65, -0.17],
    ]) {
      if (plant(g, wood, min(0.12, a + da), side * max(0.087, side * b + db))) return;
    }
    if (rest) return setFoot(rest);
    // In the narrowest crooks there may be no straight path from a
    // landing to the hip. Leave room for the foot and flex the knee.
    for (const height of [-0.29, -0.15, 0.016, 0.105, -0.496, -0.67]) {
      for (const width of [0.136, 0.259, 0.356, 0.074]) {
        setFoot(g, height, side * width);
        if (!armContact(wood, g.id, g.id, landing, axis, 0.201, 0.079)) return;
      }
    }
    setFoot(g, a, b * 0.52);
    const blocker = armContact(wood, g.id, g.id, landing, axis, 0.201, 0.079);
    if (!blocker) return;
    const limb = blocker.limb,
      near = nearestArc(limb, joint);
    for (const delta of [0, 0.16, -0.16, 0.35, -0.35]) {
      const along = clamp(near + delta, 0.015, lengthOf(limb) - 0.015);
      const frame = branchFrame(limb, along);
      direction.subVectors(joint, frame.center);
      const angle = around(frame, direction.x, direction.y, direction.z);
      for (const turn of [0, 0.25, -0.25, 0.51, -0.51]) {
        for (const dir of [-1, 1]) {
          if ((dir < 0 ? along : lengthOf(limb) - along) < 0.217) continue;
          const brace = onLimb(limb, along, angle + turn, dir, aim);
          setFoot(brace);
          const hit = armContact(wood, g.id, limb, landing, axis, 0.197, 0.074);
          if (!hit) return;
          const cost = landing.distanceTo(joint) - 12 * hit.gap;
          if (cost < best) {
            best = cost;
            rest = brace;
          }
        }
      }
    }
    if (rest) setFoot(rest);
    else setFoot(g, a, b);
  }
  // Fit the five independent claw tips to the same bark triangles as the
  // forepaws. Keep their curl between strides, including during free look.
  function choose(g, wood, a, b) {
    foothold(g, wood, a, b);
    // On a thin or curving limb the bark can bulge up beneath the pads.
    if (support.kind === 'branch') {
      let height = 0;
      for (const [d, spread] of [
        [0.067, 0],
        [0.128, 0],
        [0.155, -0.028],
        [0.155, 0.028],
      ]) {
        probe.copy(landing).addScaledVector(axis, d).addScaledVector(x, spread).addScaledVector(z, -0.043);
        height = max(height, contact(probe));
      }
      landing.addScaledVector(z, min(0.046, height));
    }
    for (let i = 0; i < 5; i++) {
      const tip = toeLayout[i];
      const dx = (tip.x + tip.fan * 1.19) * side * 0.775,
        dy = (0.566 + tip.y) * 0.77;
      const f = support.sample(a0 + dy, b0 + dx);
      probe.copy(landing).addScaledVector(x, dx).addScaledVector(y, dy).addScaledVector(z, -0.052);
      const along = direction.subVectors(f.point, probe).dot(f.normal);
      const toe = flex[i];
      toe.start = toe.current;
      const offset = (along - 0.003) / max(0.55, z.dot(f.normal));
      probe.addScaledVector(z, offset);
      const exact = contact(probe);
      toe.end = clamp(offset + (abs(exact) > 1e-6 ? exact - 0.003 : 0), -0.065, 0.079);
    }
    support = null;
  }
  function update(s, g, stride, inv, bones, restart, clear, meshFrame) {
    rise = clear;
    const h = -0.492 + side * 0.081;
    const b = side * min(0.365, 0.71 * g.radius);
    if (restart || tree !== g.id || g.point.distanceToSquared(last) > 0.8 ** 2) {
      tree = g.id;
      choose(g, s.wood, h, b);
      heel.copy(landing);
      rot.copy(landed);
      reaching = false;
    }
    last.copy(g.point);
    if (stride?.side === -side) {
      const { phase, duration, speedA, speedB } = stride;
      if (!reaching) {
        reaching = true;
        start.copy(heel);
        lifted.copy(rot);
        const time = max(0, 1.55 * duration - 0.59 * s.dt);
        choose(
          g,
          s.wood,
          min(0.11, h + clamp(speedA * time, -0.58, 0.505)),
          b + clamp(speedB * time, -0.199, 0.199)
        );
      }
      const t = smoothstep(phase, 0, 1);
      rot.slerpQuaternions(lifted, landed, t);
      const lift = (s.reducedMotion ? 0.045 : 0.115) * sin(phase * PI) ** 2;
      heel.lerpVectors(start, landing, t).addScaledVector(g.normal, lift);
    } else if (reaching) {
      reaching = false;
      heel.copy(landing);
      rot.copy(landed);
    }
    hip.set(side * 0.122, -0.32, 0.259).applyMatrix4(bones[4]);
    p.copy(heel).applyMatrix4(inv);
    bones[sole].makeRotationFromQuaternion(rot).premultiply(inv);
    // On a rapid descent a bough can hold the foot back while the
    // forepaws take a long step. Release it before it passes the chest,
    // fold the digits under the haunch, then extend to the next hold.
    // At rest a high foothold on a crossing branch is intentional.
    // Anticipate the step only when moving down the trunk.
    const descent = smoothstep(-s.vy, 0.5, 3.8);
    const fold = max(
      smoothstep(p.y + 0.495 * descent, 0.285, 0.455),
      descent * smoothstep(-side * p.x, 0.016, 0.15)
    );
    if (fold > 0) {
      p.lerp(probe.set(side * 0.138, min(0.08, hip.y - 0.08), hip.z - 0.015), fold);
      solePose.setFromRotationMatrix(bones[sole]).slerp(rolled, fold);
      bones[sole].makeRotationFromQuaternion(solePose);
    }
    knee.lerpVectors(hip, p, 0.453);
    knee.y += 0.114 - 0.182 * rise;
    knee.x += side * 0.069;
    knee.z += 0.04;
    if (s.wood) {
      for (const center of [hip, knee])
        for (let i = 0; i < 4; i++) {
          probe.copy(center).applyMatrix4(meshFrame);
          const obstruction = s.wood.contact(probe, { low: 0, high: 0, radius: 0.085 });
          if (!obstruction) break;
          center.addScaledVector(
            axis.set(obstruction.nx, obstruction.ny, obstruction.nz).transformDirection(inv),
            0.003 - obstruction.gap
          );
        }
    }
    function link(bone, anchor, dir, along) {
      y.copy(dir).normalize();
      z.set(1, 0, 0).cross(y).normalize();
      x.crossVectors(y, z);
      const taper = 1 - 0.27 * rise;
      y.multiplyScalar(clamp(dir.length() / 0.27, 0.39, 1.32));
      bone.makeBasis(x.multiplyScalar(taper), y, z.multiplyScalar(taper));
      bone.setPosition(probe.copy(anchor).addScaledVector(y, along));
    }
    link(bones[k], hip, axis.subVectors(hip, knee), 0);
    link(bones[k + 1], knee, axis.subVectors(hip, p), 0.261);
    link(bones[k + 2], p, axis.subVectors(knee, p), 0.535);
    bones[sole].scale(axis.set(0.775, 0.77, 1));
    y.setFromMatrixColumn(bones[sole], 1);
    bones[sole].setPosition(p.addScaledVector(y, 0.535));
    for (let i = 0; i < 5; i++) {
      const t = flex[i];
      t.current = reaching ? lerp(t.start, t.end, smoothstep(stride.phase, 0, 1)) : t.end;
      bones[toeBase + i].multiplyMatrices(bones[sole], basis.makeTranslation(0, 0, t.current));
    }
  }
  return {
    update,
    reset() {
      tree = null;
    },
  };
}

export function createBody(low, builder, random, rig) {
  const geometry = coatGeometry(builder, low, random);
  const mesh = new Mesh(geometry, rig.material);
  mesh.name = 'Flying squirrel body';
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  const u = rig.uniforms,
    bones = u.bones.value;
  const inv = new Matrix4(),
    chin = V(),
    eye = V(),
    up = V(),
    gaze = V(),
    target = V(),
    delta = V(),
    temp = V();
  const bend = new Matrix4(),
    right = V(),
    toward = V(),
    down = V();
  function crouchBone(bone, y, z, i, t, drop, offset) {
    const [distance, low] = crouch[i];
    bend.makeBasis(right, toward, down);
    delta.set(0, y, z).applyMatrix4(bend);
    target
      .copy(eye)
      .addScaledVector(right, offset)
      .addScaledVector(up, -low - drop)
      .addScaledVector(gaze, distance)
      .sub(delta);
    bend.setPosition(target);
    for (let j = 0; j < 16; j++) bone.elements[j] = lerp(bone.elements[j], bend.elements[j], t);
  }
  const legs = [hindLeg(-1), hindLeg(1)];
  function update(s, g, stride, restart) {
    mesh.visible = !!(s.camera && g);
    if (!mesh.visible) {
      for (const leg of legs) leg.reset();
      return;
    }
    const { camera } = s;
    // The head swings past the leading paw first. Tuck both legs
    // before the torso pivots through the fork, keeping their last
    // purchase on the trunk until it disappears below the chest.
    const branch = g.transfer ? smoothstep(g.branchWeight, 0, 0.28) : +(g.kind === 'branch');
    mesh.matrix.makeBasis(g.right, g.forward, g.normal).setPosition(g.point);
    mesh.matrixWorldNeedsUpdate = true;
    inv.copy(mesh.matrix).invert();
    eye.copy(camera.position).applyMatrix4(inv);
    up.setFromMatrixColumn(camera.matrixWorld, 1).transformDirection(inv);
    gaze.setFromMatrixColumn(camera.matrixWorld, 2).negate().transformDirection(inv);
    chin.copy(eye).addScaledVector(up, -0.29).addScaledVector(gaze, 0.025);
    const move = s.reducedMotion ? 0 : 1;
    const breath = 0.004 * sin(s.time * 3.1) * move;
    const balance = clamp(s.strafe, -1, 1) * 0.12 * move;
    const rise = branch < 1 ? clearance(s.wood, g.from || g, temp) : 0;
    const gather = smoothstep(rise, 0, 0.62);
    for (let i = 0; i < bind.length; i++) {
      const [y, z] = bind[i];
      const brush = smoothstep(i, 4, 7);
      const fold = i > 4 ? gather : 0;
      const width = (0.8 + 0.24 * brush - 0.12 * gather) * (1 - 0.76 * fold);
      const depth = (0.82 - 0.21 * gather) * (1 - 0.72 * fold);
      const length = 1 - 0.77 * fold;
      target.set(brush * (0.85 + balance + 0.087 * move * sin(s.time * 2.7 - i * 0.59)), y, z + breath);
      target.y += rise * compress[i];
      target.z += 0.117 * gather;
      if (i === 0) target.copy(chin);
      else {
        if (i === 1) target.lerp(chin, 0.21);
        else if (i === 2) target.lerp(chin, 0.09);
        const fromEye = temp.subVectors(target, eye);
        const gap = fromEye.dot(up) + fromEye.dot(gaze) * 0.246 + 0.171;
        const tuck = max(0, gap) * lerp(tuckWeight[i], 1, gather);
        target.addScaledVector(up, -tuck);
        // When braced high above a fork, roll the brush back behind
        // the haunches. Its long guard hairs must clear the eye too.
        if (fold > 0) target.lerp(temp.copy(chin).addScaledVector(up, -0.18 - (i - 5) * 0.084), fold);
      }
      bones[i].makeScale(width, length, depth);
      bones[i].setPosition(target.x, target.y - y * length, target.z - z * depth);
    }
    for (const leg of legs) {
      if (branch < 1) leg.update(s, g.from || g, stride, inv, bones, restart, rise, mesh.matrix);
      else leg.reset();
    }
    if (branch > 0) {
      const drop =
        0.145 * (1 - smoothstep(-gaze.z, 0.37, 0.98)) * (1 - smoothstep(-gaze.y, 0.4, 1) * 0.66) + breath;
      const offset = -gaze.x * 0.13;
      right.crossVectors(gaze, up).multiplyScalar(0.71);
      toward.copy(gaze).multiplyScalar(-0.66);
      down.copy(up).multiplyScalar(-0.61);
      for (let i = 0; i < bind.length; i++)
        crouchBone(bones[i], bind[i][0], bind[i][1], i, branch, drop, offset);
      for (let i = 8; i < bodyJoints; i++) {
        // Fold the knees first. Let the heels push off one at a time.
        const joint = i >= 14 ? 2 : (i - 8) % 3;
        const pushOff =
          joint === 0
            ? branch
            : smoothstep(
                branch,
                joint === 1 ? 0.07 : i === 10 || i === 14 || (i >= 16 && i < 21) ? 0.23 : 0.32,
                1
              );
        crouchBone(bones[i], -0.4, 0.2, 6, pushOff, drop, offset);
      }
    }
    u.skyUp.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
    if (s.sun) u.sunlight.value.copy(s.sun);
    if (s.sunDirection) u.lightDir.value.copy(s.sunDirection);
    u.exposure.value = s.light;
  }
  return { mesh, update };
}
