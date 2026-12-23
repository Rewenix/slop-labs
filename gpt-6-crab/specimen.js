import * as T from './vendor/three.module.min.js';

const { sin, cos, abs, exp, PI, pow } = Math;
const tau = 2 * PI;
const vec = (x, y, z) => new T.Vector3(x, y, z);
const clamp = t => Math.max(0, Math.min(1, t));
const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * clamp(t));
const shade = (a, f) => a.map((v, i) => i < 3 ? v * f : v);
const hill = (d, w) => exp(-((d / w) ** 2));
const step = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// Pigment in sRGB and surface granularity. Hard, black tips have finer pores.
const rust = [177, 64, 32, 1], brick = [137, 45, 28, 1], gold = [213, 106, 49, .85];
const ivory = [248, 219, 171, .48], amber = [192, 119, 68, .68], joint = [92, 48, 30, .67];
const horn = [30, 21, 21, .22], eye = [17, 12, 9, 0];
const up = vec(0, 1, 0), forward = vec(0, 0, 1);

// Each independently moving piece shares one indexed mesh. Rings wrap without
// a duplicated vertex so that the normal is continuous along the seam.
class Part {
  constructor(name, parent, pivot = vec(0, 0, 0)) {
    this.node = new T.Group();
    this.node.name = name;
    this.pivot = pivot;
    this.node.position.copy(pivot).sub(parent.pivot);
    parent.node.add(this.node);
    this.positions = [];
    this.colors = [];
    this.indices = [];
  }

  point(p, c) {
    this.positions.push(p.x, p.y, p.z);
    this.colors.push(...c);
  }

  surface(rows, sides, sample) {
    const start = this.positions.length / 3;
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j < sides; j++) {
        const [p, color] = sample(i / rows, j * tau / sides, i);
        this.point(p, color);
        if (i === rows) continue;
        const a = start + i * sides + j, b = start + i * sides + (j + 1) % sides;
        this.indices.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
  }

  oval(center, rx, ry, rz, color, sides = 18, rows = 12) {
    this.surface(rows, sides, (u, a) => {
      const t = .001 + u * (PI - .002);
      const p = vec(rx * sin(t) * sin(a), ry * cos(t), rz * sin(t) * cos(a));
      return [p.add(center), color];
    });
  }

  // Swept, asymmetric cross sections. Each control point supplies position,
  // height and breadth, with the local frame transported along the curve.
  sweep(points, paint, {sides = 18, rows = 22, axis = up, shape, fringe} = {}) {
    const spine = new T.CatmullRomCurve3(points.map(p => vec(...p)), false, 'catmullrom', .42);
    const radii = new T.CatmullRomCurve3(points.map(p => vec(p[3], p[4] ?? p[3], 0)), false, 'catmullrom', .32);
    let normal = axis.clone(), cross, r, center, tangent;
    this.surface(rows, sides, (u, a) => {
      if (a === 0) {
        tangent = spine.getTangent(u);
        cross = normal.clone().cross(tangent).normalize();
        normal = tangent.clone().cross(cross).normalize();
        r = radii.getPoint(u);
        center = spine.getPoint(u);
      }
      const f = shape ? shape(u, a) : 1;
      const p = center.clone().addScaledVector(normal, cos(a) * r.x * f)
        .addScaledVector(cross, sin(a) * r.y * f);
      if (fringe) fringe(p, p.clone().sub(center).normalize(), u, a, tangent);
      return [p, typeof paint === 'function' ? paint(u, a, p) : paint];
    });
  }

  finish(material) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('pigment', new T.Float32BufferAttribute(this.colors, 4));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    // Positions stay in rest space for continuous pigment across segments.
    const mesh = new T.Mesh(g, material);
    mesh.position.copy(this.pivot).negate();
    mesh.name = this.node.name;
    this.node.add(mesh);
    return mesh;
  }
}

function carapace(body) {
  // Polar angle runs from the rostrum towards the back. Nine lobes form
  // each anterolateral margin. Smaller median teeth sit between the orbits.
  function shell(r, angle, y, top) {
    const a = Math.acos(Math.min(1, cos(angle)));
    const s = sin(angle), c = cos(angle);
    const rim = step(.826, 1, r);
    const side = step(.198, .27, a) * step(1.86, 1.7, a);
    const phase = ((a - .212) / 1.609 * 9 + .13 * sin(3.9 * a)) * tau;
    const seam = pow(.5 + .5 * cos(phase), 7) * side;
    const notch = hill(a - .195, .064);
    const teeth = step(.165, .11, a) * cos(65 * a);
    const relief = .016 * side - .026 * seam + .015 * teeth - .081 * notch;
    const radius = r * (1 + rim * relief + .003 * sin(14 * angle) * sin(5 * angle));
    let x = 1.96 * radius * s * (1 + .063 * c);
    let z = 1.42 * radius * c * (1 + .16 * s * s) - .085;
    const X = abs(x);
    // Paired branchial lobes, gastric region and grooves behind the eyes.
    const line = .32 + .26 * (z + .34) ** 2 + .12 * sin(z * 6 + .2);
    const grooves = hill(X - line, .061) * hill(z + .08, .74)
      + .8 * hill(X - (.35 - .36 * z), .055) * hill(z - .88, .42)
      + .68 * hill(z + .58 - .48 * X, .047) * hill(X - .26, .245)
      + .58 * hill(X - .18, .04) * hill(z + .87, .3);
    const bump = .055 * hill(X - .94, .42) * hill(z - .04, .56)
      + .063 * hill(X, .42) * hill(z, .56) - .041 * grooves
      + .008 * sin(15 * x + 3 * z) * cos(z * 13) + .005 * sin(30 * x - z * 8) * sin(21 * z) + .0025 * cos(63*x + 17*z) * sin(51*z - 21*x);
    y += bump * top + rim * (.017 * side - .054 * seam + .019 * teeth - .048 * notch)
      - .083 * radius * c * c + .027 * sin(3 * angle) * r;
    let color = blend(brick, rust, .5 + .4 * cos(x * 4 + z) + .15 * sin(z * 7 - x));
    color = blend(color, gold, .105 + .32 * rim + .135 * cos(z * 3 - x * 2));
    color = shade(color, 1 - top * grooves * .18 - .17 * seam * rim);
    return [vec(x, y, z), color];
  }
  body.surface(84, 384, (u, a) => {
    const t = .0002 + u * (PI / 2 - .0002);
    const r = sin(t);
    const [p, c] = shell(r, a, 1.1 + .631 * pow(cos(t), .81), 1);
    const border = step(.912, 1, u);
    return [p, blend(c, gold, border * .55)];
  });
  body.surface(34, 384, (u, a) => {
    const t = u * 1.57;
    const r = (1 - .078 * sin(4 * t) * (1 - u)) * cos(t);
    const [p, c] = shell(r, a, 1.1 - .678 * sin(t), step(.22, 0, u));
    const base = blend(gold, ivory, step(0, .35, u));
    return [p, blend(blend(c, gold, .55), base, step(.0, .14, u))];
  });
}

function mouth(body, s, part) {
  const q = (x, y, z) => vec(x * s, y, z);
  const pts = rows => rows.map(([x, ...rest]) => [s * x, ...rest]);
  const socket = q(.364, 1.034, 1.187);
  body.oval(socket, .172, .122, .138, joint);
  body.oval(q(.37, 1.023, 1.23), .157, .125, .123, shade(ivory, .88));
  const stalk = part('eye', body, q(.361, 1.04, 1.23));
  stalk.sweep(pts([[.352,1.015,1.202,.078],[.37,1.079,1.31,.1],[.407,1.178,1.37,.078],
    [.421,1.206,1.38,.034]]), (u, a) => blend(amber, brick, .55 + .32 * cos(a + u * 3)));
  stalk.oval(q(.42, 1.207, 1.383), .099, .107, .094, eye, 28, 18);
  body.oval(q(.16, .86, 1.24), .18, .225, .105, joint);
  body.oval(q(.144, .826, 1.311), .129, .182, .061, amber);
  body.sweep(pts([[.095,.612,1.194,.024],[.146,.687,1.31,.087],[.168,.836,1.357,.106],
    [.091,.917,1.366,.078],[.023,.967,1.36,.018]]), (u, a) => blend(ivory, amber, .25 + .4 * cos(a * 2)), {axis:forward});
  body.sweep(pts([[.307,.724,1.219,.032],[.318,.847,1.289,.051],[.259,.94,1.323,.04],[.196,.971,1.334,.012]]), gold, {axis:forward});
  const antenna = part('antenna', body, q(.195, 1.02, 1.31));
  antenna.sweep(pts([[.168,1.019,1.298,.052],[.176,1.02,1.405,.043],[.119,1.051,1.49,.03],
    [.18,1.106,1.545,.014],[.29,1.179,1.621,.008],[.363,1.237,1.707,.001]]),
    (u, a) => shade(blend(amber, joint, u), 1 + .22 * sin(85 * u)), {sides:10,rows:42});
  antenna.sweep(pts([[.254,1.041,1.282,.036],[.294,1.001,1.41,.03],[.341,1.016,1.538,.011],
    [.517,1.063,1.765,.005],[.697,1.135,1.862,.001]]), amber, {sides:8});
  return {stalk:stalk.node, antenna:antenna.node};
}

function underside(body) {
  // Flattened sternites surround a tapered, folded abdominal flap.
  const rounded = t => Math.sign(t) * pow(abs(t), .53);
  for (const s of [-1, 1]) {
    for (let j=0; j<5; j++) {
      body.surface(16, 24, (u,a) => {
        const t = .001 + u*(PI-.002);
        const along = -.83+j*.38+.21*rounded(sin(t))*rounded(cos(a));
        const x = s*(.6-.15*along*along) + .395*rounded(sin(a))*rounded(sin(t));
        const depth = .093*rounded(cos(t));
        const y = .49 + depth + .195*(along+.08)**2 + .082*x*x;
        return [vec(x,y,along),blend(ivory, amber, .15+.14*cos(a*3+u))];
      });
    }
  }
  const spans = [.48,.483,.473,.44,.363,.287,.211,.024];
  for (let j=0; j<7; ++j) {
    body.surface(18,36,(u,a)=>{
      const t = .001+u*(PI-.002);
      const h = rounded(sin(t));
      const v = h * rounded(cos(a));
      const w = spans[j] + (spans[j+1]-spans[j])*(v+1)*.5;
      const x = w * h * rounded(sin(a));
      const z = -1.02+j*.278 + .152*v - .28*x*x;
      const y = .422 + .177*(z+.05)**2 + .085*rounded(cos(t)) + .171*x*x;
      const edge = step(.87,1,abs(v));
      return [vec(x,y,z),blend(ivory,amber,.12 + .45*edge + .078*sin(15*x+j))];
    });
  }
}

function cheliped(body, s, part) {
  const scale = s > 0 ? 1 : .947;
  const q = (x, y, z) => vec(x * s, y, z);
  const pts = rows => rows.map(([x, y, z, h, w = h]) => [s * x, y, z, h * scale, w * scale]);
  const arm = part('arm', body, q(1.165, .826, .562));
  const underside = (u, a) => blend(rust, ivory, step(-.11, -.84, cos(a) + .13 * sin(7 * u)));
  const shape = (u, a) => 1 + .044 * cos(3 * a) + .023 * sin(5 * a + u * 4);
  arm.sweep(pts([[.93,.77,.396,.13],[1.32,.788,.563,.26,.34],[1.88,.82,.795,.305,.352],
    [2.223,.922,1.015,.348,.331],[2.329,.935,1.068,.217],[2.362,.96,1.075,.012]]), underside, {shape, sides:26});
  arm.oval(q(2.274, .972, 1.1), .252, .219, .215, ivory);
  arm.sweep(pts([[2.31,.92,.905,.036],[2.361,.974,1.004,.252,.24],[2.396,1.04,1.284,.37,.354],
    [2.29,1.032,1.53,.32,.373],[2.164,.986,1.704,.242,.307],[2.125,.95,1.756,.035]]),
    (u, a) => blend(underside(u, a), gold, .32 + .3 * cos(a * 2)), {shape, sides:34, rows:30});
  arm.oval(q(2.185, .972, 1.658), .283, .282, .238, shade(ivory, .88));
  const hand = part('chela', arm, q(2.19, .964, 1.659));
  // The lower fixed finger is a continuation of the palm.
  hand.sweep(pts([[2.323,.976,1.602,.054],[2.269,.936,1.72,.321,.285],[2.127,.918,1.916,.446,.379],
    [1.907,.87,2.1,.513,.433],[1.633,.835,2.266,.501,.412],[1.432,.769,2.381,.39,.351],
    [1.315,.621,2.426,.245,.266],[1.164,.547,2.489,.186,.214],[.898,.503,2.554,.144,.158],
    [.65,.519,2.56,.092,.102],[.488,.58,2.527,.044,.052],[.428,.646,2.494,.005]]),
    (u, a, p) => {
      const t = u + .018 * sin(a * 3) + .026 * sin(4 * a + 1);
      const red = blend(rust, gold, .32 + .22 * sin(6 * u + 2 * a));
      const cream = step(-.18, -.82, cos(a) + .08 * sin(a * 6 + 4 * u) - .34 * u);
      const base = blend(red, ivory, cream + step(.36, .66, t) * .52);
      return blend(base, horn, step(.525, .655, t + .04 * (p.y - .54)));
    }, {shape:(u,a) => shape(u,a) + .009 * sin(13*a - 4*u), rows:66, sides:50});
  hand.oval(q(1.439, 1.074, 2.331), .246, .197, .245, shade(amber,.84), 22);
  const jaw = part('dactyl', hand, q(1.462, 1.102, 2.325));
  jaw.sweep(pts([[1.622,1.071,2.289,.018],[1.515,1.122,2.373,.181,.196],[1.391,1.173,2.439,.236,.251],
    [1.187,1.268,2.497,.222,.217],[.986,1.328,2.563,.184,.174],[.741,1.372,2.603,.147,.125],
    [.517,1.346,2.637,.092,.082],[.372,1.285,2.642,.046,.048],[.296,1.209,2.625,.004]]),
    (u, a) => {
      const t = u + .024 * sin(5 * a) + .038 * sin(2 * a);
      const shell = blend(gold, rust, .5 + .4 * cos(a));
      const base = blend(shell, ivory, step(-.28, -.9, cos(a)) * .72);
      return blend(base, horn, step(.215, .415, t));
    }, {shape, rows:52, sides:36});
  for (let i = 0; i < 7; i++) {
    const t = i / 6, w = [.084,.063,.078,.049,.044,.04,.027][i];
    const tooth = blend(horn, amber, .32 + .35 * sin(i * 15));
    hand.oval(q(1.206 - t * .617, .714 - .11 * t - .044 * sin(PI * t), 2.502 + .055 * t),
      w, w * .94, w * 1.14, tooth, 12, 8);
    jaw.oval(q(1.208 - t * .671, 1.06 + .173 * t, 2.506 + .128 * t),
      w, 1.09 * w, w, tooth, 12, 8);
  }
  return {s, arm:arm.node, hand:hand.node, jaw:jaw.node};
}

// Walking leg stations, from coxa to dactyl. The fourth pair is shorter
// and angles back. The two sides are posed independently at the distal joints.
const legs = [
  [[1.03,.79,.126],[1.69,.783,.147],[2.923,1.322,.412],[3.345,1.02,.743],[3.81,.387,1.119],[3.655,.012,1.671]],
  [[1.01,.76,-.22],[1.57,.79,-.261],[2.793,1.38,-.434],[3.346,1.121,-.322],[3.931,.46,-.14],[4.074,.012,.311]],
  [[.928,.74,-.581],[1.497,.79,-.637],[2.455,1.277,-1.161],[3.018,1.059,-1.435],[3.569,.536,-1.566],[3.978,.012,-1.185]],
  [[.803,.747,-.837],[1.233,.736,-1.013],[1.816,1.073,-1.701],[2.374,.878,-2.116],[2.93,.44,-2.44],[3.39,.012,-2.334]]
];

function walker(body, s, index, random, hairs) {
  const nodes = legs[index].map(([x,y,z], j) => vec(s * x, y, z + (j > 1 ? .13 * sin(index * 17 + j + s) : 0)));
  const width = [1, .95, .879, .77][index];
  nodes.forEach((start, i) => {
    if (i === 5) return;
    const end = nodes[i + 1];
    const direction = end.clone().sub(start).normalize();
    const thick = [.202, .218, .187, .157, .109][i] * width;
    const frame = abs(direction.y) > .89 ? forward : up;
    const at = (u, r) => {
      const v = start.clone().lerp(end, u);
      v.y += sin(u * PI) * [.008,.046,.052,.022,.035][i];
      if (i === 4) v.z += sin(u * PI) * .039;
      return [v.x, v.y, v.z, r * thick, r * thick * [.94, .72, .89, .78, .65][i]];
    };
    const knuckle = shade(ivory, i < 3 ? .77 : .64);
    body.oval(start, thick * .81, thick * .86, thick * .82, knuckle, 14, 9);
    const profile = i === 4
      ? [[-.036,.19],[.068,.832],[.214,.939],[.6,.591],[.792,.423],[1,.018]]
      : [[-.092,.047],[-.045,.65],[.072,.866],[.34,1.044],[.723,.951],[.89,.831],[.942,.872],[.984,.685],[1.01,.324],[1.017,.041]];
    const paint = (u, a) => {
      const d = cos(a) + .132 * sin(7 * a + 8 * u) + .09 * cos(25 * u + 4 * a);
      const mottled = blend(brick, gold, .33 + .33 * sin(9 * u + index) + .26 * sin(2 * a - u * 13));
      const base = blend(mottled, ivory, step(-.25, -.78, d));
      if (i === 4) return blend(base, horn, step(.511, .969, u));
      return blend(base, amber, step(.81, 1, u) * .57 + step(.23, 0, u) * .51);
    };
    body.sweep(profile.map(([u,r]) => at(u,r)), paint, {
      axis:frame, sides:20, rows:22,
      shape:(u, a) => 1 + .085 * cos(3 * a + 1.8 * u) + .043 * sin(6 * a + u * 2) + .023 * sin(31*u + 3*a) + .06 * hill(u - .743, .048),
      fringe:(p, n, u, a, tangent) => {
        if (i === 0 || u < .18 || u > .85 || random() > .31) return;
        const root = p.clone().addScaledVector(n, -.007);
        const length = (.011 + random() ** 2 * .069) * (i === 4 ? .71 : 1);
        const tip = root.clone().addScaledVector(n, length).addScaledVector(tangent, .034 + random() * .025);
        const v = n.clone().cross(tangent).multiplyScalar(.0017 + random() * .0034);
        const c = blend(amber, ivory, random() * .72);
        const j = hairs.positions.length / 3;
        hairs.point(root.clone().sub(v), shade(c,.62));
        hairs.point(root.add(v), c);
        hairs.point(tip, c);
        hairs.indices.push(j, j+1, j+2);
      }
    });
  });
}

export function buildCrab(material, occlusion) {
  const root = {node:new T.Group(), pivot:vec(0,0,0)};
  const parts = [];
  function part(...args) {
    const piece = new Part(...args);
    parts.push(piece);
    return piece;
  }
  const body = part('carapace', root);
  const hairs = part('setae', body);
  carapace(body);
  underside(body);
  let seed = 19347;
  const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  const sides = [-1, 1].map(s => {
    legs.forEach((_, i) => walker(body, s, i, random, hairs));
    return {...mouth(body, s, part), ...cheliped(body, s, part)};
  });
  let offset = 0;
  const meshes = parts.map(p => {
    const mesh = p.finish(material);
    const n = mesh.geometry.attributes.position.count;
    const data = occlusion ? occlusion.subarray(offset, offset+n) : new Uint8Array(n).fill(255);
    if (data.length !== n) throw Error('Incomplete shading data');
    mesh.geometry.setAttribute('ao', new T.Uint8BufferAttribute(data, 1, true));
    offset += n;
    return mesh;
  });
  return {root:root.node, sides, meshes};
}
