import * as THREE from './three.module.min.js';

const TAU = Math.PI * 2;
let surfaceGrain, surfaceTint;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = hex => new THREE.Color(hex);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = t => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
const hash = (x, y) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + 17.13) * 43758.5453123;
  return n - Math.floor(n);
};
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  const a = smooth(x - i), b = smooth(y - j);
  return mix(mix(hash(i, j), hash(i + 1, j), a), mix(hash(i, j + 1), hash(i + 1, j + 1), a), b);
}
function fbm(x, y) {
  return noise(x, y) * .53 + noise(x * 2.07 + 8.3, y * 2.07 - 4.1) * .27
    + noise(x * 4.13 - 3.2, y * 4.13 + 5.6) * .13 + noise(x * 8.3, y * 8.3) * .07;
}
function randomGenerator(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function material(color, roughness = .65, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, ...extra });
}
function mesh(geometry, mat, parent, cast = true, receive = true) {
  const obj = new THREE.Mesh(geometry, mat);
  obj.castShadow = cast;
  obj.receiveShadow = receive;
  if (parent) parent.add(obj);
  return obj;
}
function coloredGeometry(positions, indices, colors, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (indices) g.setIndex(indices);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
function pushColor(arr, col) { arr.push(col.r, col.g, col.b); }
function tube(parent, points, radius, mat, segments = 22, sides = 7) {
  return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segments, radius, sides, false), mat, parent);
}
function oval(parent, pos, scale, mat, detail = 24) {
  const obj = mesh(new THREE.SphereGeometry(1, detail, Math.max(12, Math.floor(detail * .66))), mat, parent);
  obj.position.copy(pos);
  obj.scale.copy(scale);
  return obj;
}
function createGrainTexture() {
  const size = 256, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    // Periodic noise avoids seams where the texture repeats.
    const u = x / size * TAU, v = y / size * TAU;
    const wave = Math.sin(17 * u + 2 * Math.sin(9 * v)) * Math.cos(19 * v + Math.sin(7 * u));
    const fine = hash(x, y);
    const value = Math.round(clamp(.43 + wave * .16 + (fine - .5) * .42) * 255);
    const k = (y * size + x) * 4;
    data[k] = data[k + 1] = data[k + 2] = value;
    data[k + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipMapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
function createCuticleTint() {
  const size=512, cells=32, data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    const u=x/size*cells, v=y/size*cells, i=Math.floor(u), j=Math.floor(v);
    const fx=u-i, fy=v-j;
    const dx=fx-(.19+hash(i+8,j+12)*.62), dy=fy-(.19+hash(i+36,j+7)*.62);
    const radius=.07+hash(i+13,j+61)*.18;
    const fleck=1-smooth(clamp((Math.hypot(dx,dy*1.25)-radius*.64)/(radius*.5)));
    const fleckStrength=fleck*(.12+hash(i+71,j+3)*.25);
    const grain=(hash(x+83,y+49)-.5)*.045;
    const a=TAU*x/size,b=TAU*y/size;
    const wash=.94+.025*Math.sin(5*a+2*Math.sin(3*b))*Math.cos(6*b)+grain;
    const k=(y*size+x)*4;
    data[k]=Math.round(255*clamp(wash-fleckStrength*.72));
    data[k+1]=Math.round(255*clamp(wash-fleckStrength));
    data[k+2]=Math.round(255*clamp(wash-fleckStrength*1.12));data[k+3]=255;
  }
  const tex=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipMapLinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;return tex;
}
function gaussian(x, z, cx, cz, sx, sz) {
  return Math.exp(-((x - cx) ** 2 / sx + (z - cz) ** 2 / sz));
}
// The carapace is a single continuous sculpted surface with a scalloped edge.
function shellPoint(r, a) {
  const ca = Math.cos(a), sa = Math.sin(a);
  const scallop = 1 + .014 * Math.cos(30 * a) * Math.pow(Math.abs(ca), 2);
  const x = 1.54 * r * ca * (1 + .105 * sa) * scallop;
  const z = 1.035 * r * sa * scallop;
  const dome = Math.pow(Math.max(0, 1 - r * r), .57);
  const lobes = .075 * (gaussian(x, z, -.72, -.03, .15, .29) + gaussian(x, z, .72, -.03, .15, .29))
    + .048 * gaussian(x, z, 0, .35, .14, .25)
    - .030 * (gaussian(x, z, -.39, -.22, .025, .32) + gaussian(x, z, .39, -.22, .025, .32));
  const relief = (fbm(x * 12 + 15, z * 12 + 7) - .5) * .038;
  return V(x, 1.115 + .56 * dome + (lobes + relief) * Math.min(1, (1 - r) * 12), z);
}
function shellAt(x, z) {
  let a = Math.atan2(z / 1.035, x / (1.54 * (1 + .105 * z / 1.035)));
  let r = Math.hypot(z / 1.035, x / (1.54 * (1 + .105 * Math.sin(a))));
  const scallop = 1 + .014 * Math.cos(30 * a) * Math.pow(Math.abs(Math.cos(a)), 2);
  r = clamp(r / scallop, 0, .999);
  return shellPoint(r, a);
}
function shellColor(x, z, r) {
  const broad = fbm(x * 2.7 + 20, z * 3.4 + 30);
  const fleck = noise(x * 40 + 40, z * 40 + 20);
  let col = C(0x542418).lerp(C(0xa84625), clamp(.26 + broad * .84));
  col.lerp(C(0xcf783c), clamp((broad - .53) * 1.8 + (fleck - .55) * .25));
  col.lerp(C(0xd38f55), clamp((fleck - .79) * 1.45));
  col.multiplyScalar(.82 + .18 * (1 - r) + .08 * noise(x * 90, z * 90));
  return col;
}
function buildShell(parent, grain, rng) {
  const positions = [], indices = [], colors = [], uv = [];
  const rings = 68, sides = 180;
  for (let i = 0; i <= rings; i++) {
    const r = Math.max(.0001, i / rings);
    for (let j = 0; j < sides; j++) {
      const a = j / sides * TAU;
      const p = shellPoint(r, a);
      positions.push(p.x, p.y, p.z);
      pushColor(colors, shellColor(p.x, p.z, r));
      uv.push(p.x / 3.25 + .5, p.z / 2.2 + .5);
      if (i < rings) {
        const n = i * sides + j, next = i * sides + (j + 1) % sides;
        indices.push(n, next, n + sides, next, next + sides, n + sides);
      }
    }
  }
  const shellMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: .57, metalness: .025,
    clearcoat: .14, clearcoatRoughness: .48, map: surfaceTint, bumpMap: grain, bumpScale: .035
  });
  mesh(coloredGeometry(positions, indices, colors, uv), shellMat, parent);
  // Thick, folded outer lip and the ventral shell.
  const sp = [], si = [], sc = [], su = [];
  const lipColor = C(0x8e361b), underColor = C(0x73321e);
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    for (let j = 0; j < sides; j++) {
      const a = j / sides * TAU, p = shellPoint(1, a);
      const f = 1 + Math.sin(t * Math.PI) * .017 - t * .065;
      sp.push(p.x * f, 1.115 - t * .205, p.z * f);
      pushColor(sc, lipColor.clone().lerp(underColor, t));
      su.push(j / sides, t);
      if (i < 4) {
        const n = i * sides + j, nn = i * sides + (j + 1) % sides;
        si.push(n, nn, n + sides, nn, nn + sides, n + sides);
      }
    }
  }
  mesh(coloredGeometry(sp, si, sc, su), material(0xffffff, .62, { vertexColors: true, bumpMap: grain, bumpScale: .025 }), parent);
  oval(parent, V(0, .91, 0), V(1.43, .22, .96), material(0x9c4a28, .76));
  const edgeMat = material(0xb66030, .58, { bumpMap: grain, bumpScale: .02 });
  const border = [];
  for (let j = 0; j <= 180; j++) {
    const p = shellPoint(1, j / 180 * TAU);
    p.y = 1.105;
    border.push(p);
  }
  tube(parent, border, .036, edgeMat, 240, 8);
  // Anterolateral teeth, ten on either side.
  for (const sign of [-1, 1]) for (let k = 0; k < 10; k++) {
    const a = mix(-.86, .94, k / 9);
    const angle = sign === 1 ? a : Math.PI - a;
    const p = shellPoint(1, angle); p.y = 1.115;
    const outward = V(sign * .19, -.008, .015 + k / 9 * .028);
    const tip = p.clone().add(outward);
    const mid = p.clone().lerp(tip, .54); mid.y += .009;
    sweep(parent, [p, mid, tip], t => .078 * (1 - t) ** .85 + .002,
      t => .040 * (1 - t) ** .8 + .001, 0xb85a2c, 0x7d331e, 10, 7);
  }
  // Low relief dorsal crests follow the shell, with interrupted branches.
  const ridgeMat = material(0xa65329, .70, { bumpMap: grain, bumpScale: .018 });
  for (const sign of [-1, 1]) {
    const paths = [
      [[.20,.69],[.29,.49],[.36,.19],[.32,-.09],[.24,-.36]],
      [[.51,.58],[.72,.41],[.90,.12],[.99,-.18],[.88,-.47]],
      [[.74,.51],[1.00,.31],[1.17,.03],[1.24,-.24]],
      [[.43,-.30],[.56,-.52],[.75,-.66]],
      [[.21,-.57],[.36,-.72],[.58,-.80]]
    ];
    for (const path of paths) {
      const pts = path.map(([x, z]) => {
        const p = shellAt(sign * x, z); p.y += .009; return p;
      });
      tube(parent, pts, .009, ridgeMat, 28, 6);
    }
  }
  // Tiny irregular granules catch the light across the dorsal surface.
  const count = 1450;
  const grit = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), material(0xffffff, .77), count);
  const dummy = new THREE.Object3D();
  const palette = [0x8c3c23, 0xa84b29, 0xbd6634, 0xd88745, 0x6d2d1c];
  for (let i = 0; i < count; i++) {
    const r = .97 * Math.sqrt(rng()), a = rng() * TAU;
    const p = shellPoint(r, a);
    const s = .006 + rng() ** 2 * .015;
    dummy.position.copy(p); dummy.position.y += .001;
    dummy.scale.set(s * (.7 + rng() * .8), s * (.20 + rng() * .35), s * (.55 + rng() * .6));
    dummy.rotation.set(0, rng() * TAU, 0); dummy.updateMatrix();
    grit.setMatrixAt(i, dummy.matrix);
    grit.setColorAt(i, C(palette[Math.floor(rng() * palette.length)]));
  }
  grit.castShadow = false; grit.receiveShadow = true; parent.add(grit);
}
// Elliptical tapered sweep, used for hardened segments and pincers.
function sweep(parent, points, width, height, base, tip, steps = 24, sides = 12, tipStart = null) {
  const curve = new THREE.CatmullRomCurve3(points);
  const pos = [], idx = [], col = [], uv = [];
  const baseC = C(base), tipC = C(tip);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = curve.getPoint(t), tangent = curve.getTangent(t).normalize();
    let right = new THREE.Vector3().crossVectors(tangent, V(0, 1, 0));
    if (right.lengthSq() < .0001) right = new THREE.Vector3().crossVectors(tangent, V(0, 0, 1));
    right.normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
    const w = width(t), h = height(t);
    const blend = tipStart !== null ? smooth(clamp((t - tipStart) / (1 - tipStart)))
      : (tip === 0x382820 || tip === 0x39271e) ? smooth(clamp((t - .55) / .27))
      : smooth(clamp((t - .45) / .55));
    const mixC = baseC.clone().lerp(tipC, blend);
    for (let j = 0; j < sides; j++) {
      const a = j / sides * TAU;
      const q = p.clone().addScaledVector(right, Math.cos(a) * w).addScaledVector(up, Math.sin(a) * h);
      pos.push(q.x, q.y, q.z);
      const mottling = fbm(q.x * 17 + q.y * 11, q.z * 17 + 3);
      const c = mixC.clone().multiplyScalar(.71 + .22 * (Math.sin(a) * .5 + .5) + .18 * mottling);
      pushColor(col, c); uv.push(t, j / sides);
      if (i < steps) {
        const n = i * sides + j, nn = i * sides + (j + 1) % sides;
        idx.push(n, nn, n + sides, nn, nn + sides, n + sides);
      }
    }
  }
  return mesh(coloredGeometry(pos, idx, col, uv), material(0xffffff, .63, { vertexColors: true, map: surfaceTint, bumpMap: surfaceGrain, bumpScale: .014 }), parent);
}
function segment(parent, start, end, size, grain, color = 0xa94c25) {
  const mid = start.clone().lerp(end, .5); mid.y += size * .48;
  const shape = t => size * (.56 + .44 * Math.pow(Math.sin(Math.PI * t), .63)) * (1 - t * .13);
  sweep(parent, [start, mid, end], shape, t => shape(t) * .67, color, 0x8c391e, 19, 10);
  // A subtle carina on the upper surface of each hardened segment.
  const pts = [start.clone().lerp(end, .18), mid.clone(), start.clone().lerp(end, .82)];
  pts[0].y += size * .43; pts[1].y += size * .70; pts[2].y += size * .42;
  tube(parent, pts, size * .043, material(0xd17a3b, .65, { bumpMap: grain, bumpScale: .01 }), 14, 5);
}
function collar(parent, p, radius, dark, light) {
  oval(parent, p, V(radius, radius * .82, radius), dark, 18);
  const ring = mesh(new THREE.TorusGeometry(radius * .84, radius * .09, 6, 20), light, parent);
  ring.position.copy(p); ring.rotation.x = Math.PI / 2;
}
function buildLegs(parent, grain) {
  const dark = material(0x64301f, .78), light = material(0xb95e30, .6);
  const data = [
    {root:[1.15,.98,.58], knee:[2.02,.92,.78], ankle:[2.73,.63,1.15], tip:[3.02,-.035,1.56]},
    {root:[1.30,.96,.08], knee:[2.23,.90,.12], ankle:[3.03,.60,.19], tip:[3.48,-.035,.36]},
    {root:[1.26,.94,-.43], knee:[2.15,.86,-.68], ankle:[2.88,.55,-1.03], tip:[3.19,-.035,-1.39]},
    {root:[1.10,.91,-.80], knee:[1.87,.82,-1.22], ankle:[2.47,.50,-1.83], tip:[2.63,-.035,-2.28]}
  ];
  const rigs = [];
  for (const sign of [-1, 1]) for (let k = 0; k < data.length; k++) {
    const d = data[k], root = V(sign * d.root[0], d.root[1], d.root[2]);
    const g = new THREE.Group(); g.position.copy(root); parent.add(g);
    const local = a => V(sign * a[0], a[1], a[2]).sub(root);
    const knee = local(d.knee), ankle = local(d.ankle), tip = local(d.tip), zero = V(0,0,0);
    collar(g, zero, .17 - k * .008, dark, light);
    segment(g, zero, knee, .215 - k * .010, grain);
    collar(g, knee, .108 - k * .006, dark, light);
    segment(g, knee, ankle, .178 - k * .010, grain, 0xa94a24);
    collar(g, ankle, .085 - k * .005, dark, light);
    const bend = ankle.clone().lerp(tip, .55); bend.x += sign * .055; bend.y += .03;
    sweep(g, [ankle, bend, tip], t => .103 * (1 - t) ** .72 + .002,
      t => .095 * (1 - t) ** .75 + .002, 0xa24825, 0x41291c, 18, 9);
    // Small spines on the upper margins.
    for (let s = 0; s < 3; s++) {
      const p = knee.clone().lerp(ankle, .27 + s * .22);
      p.y += .105 - k * .005;
      const end = p.clone().add(V(sign * .055, .065 - s * .008, -.025));
      sweep(g, [p, p.clone().lerp(end, .5), end], t => .035 * (1 - t) + .001,
        t => .027 * (1 - t) + .001, 0xc36a31, 0x98502a, 6, 6);
    }
    rigs.push({ group: g, sign, phase: k * .92 + (sign > 0 ? 1 : 0) });
  }
  return rigs;
}
function buildClaws(parent, grain) {
  const dark = material(0x64301e, .72), light = material(0xb8602e, .58);
  const rigs = [];
  for (const sign of [-1, 1]) {
    // Mirror one articulated claw, including its opposable dactyl.
    const mirror = new THREE.Group(); mirror.scale.x = sign; parent.add(mirror);
    const arm = new THREE.Group(); mirror.add(arm);
    const root = V(.92, .99, .77), elbow = V(1.39, .87, 1.40), wrist = V(1.68, .87, 1.87);
    collar(arm, root, .21, dark, light);
    segment(arm, root, elbow, .245, grain, 0xa34522);
    collar(arm, elbow, .19, dark, light);
    segment(arm, elbow, wrist, .23, grain, 0xb3572a);
    collar(arm, wrist, .18, dark, light);
    // A continuous surface joins the palm to the fixed finger.
    function profile(values, t) {
      const u = clamp(t) * (values.length - 1), i = Math.min(values.length - 2, Math.floor(u)), f = u - i;
      const a = values[Math.max(0, i - 1)], b = values[i], c = values[i + 1], d = values[Math.min(values.length - 1, i + 2)];
      return Math.max(.002, .5 * ((2*b) + (-a+c)*f + (2*a-5*b+4*c-d)*f*f + (-a+3*b-3*c+d)*f*f*f));
    }
    sweep(arm, [V(1.67,.88,1.79), V(1.73,.86,2.03), V(1.80,.86,2.24),
      V(1.95,.85,2.48), V(1.84,.84,2.80), V(1.59,.83,3.13)],
      t => profile([.15,.31,.34,.19,.105,.002], t),
      t => profile([.13,.205,.22,.15,.085,.002], t), 0xa64c25, 0x382820, 50, 18, .64);
    const hinge = new THREE.Group(); hinge.position.set(1.53, .86, 2.17); arm.add(hinge);
    collar(arm, V(1.53,.86,2.17), .12, dark, light);
    sweep(hinge, [V(0,0,0), V(-.17,-.005,.35), V(-.13,-.015,.68), V(.04,-.025,.93)],
      t => .155 * (1 - t) ** .68 + .002,
      t => .135 * (1 - t) ** .76 + .002, 0xb75b2b, 0x39271e, 30, 13);
    // Low ridges and small teeth on the pincer edges.
    const ridge = material(0xd17b3d, .64);
    tube(arm, [V(1.82,1.05,1.93), V(1.91,1.075,2.17), V(1.97,.99,2.40)], .018, ridge, 20, 6);
    for (let i = 0; i < 4; i++) {
      const t = i / 4;
      const p = V(mix(1.89,1.69,t), .84, mix(2.51,2.91,t));
      const q = p.clone().add(V(-.06,.005,.03));
      sweep(arm, [p, p.clone().lerp(q,.5), q], t => .038*(1-t)+.001,
        t => .035*(1-t)+.001, 0xa86538, 0x4f3020, 6, 6);
    }
    rigs.push({ hinge, sign });
  }
  return rigs;
}
function buildFace(parent) {
  const shell = material(0xa65229, .60);
  const dark = material(0x42281b, .74);
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e211b, roughness: .19, metalness: .08, clearcoat: .95, clearcoatRoughness: .16
  });
  const stalks = [];
  for (const sign of [-1, 1]) {
    oval(parent, V(sign*.49,1.145,.94), V(.15,.10,.13), shell);
    const g = new THREE.Group(); g.position.set(sign*.47,1.17,.94); parent.add(g);
    const p = V(sign*.065,.13,.16);
    sweep(g, [V(0,0,0), V(sign*.035,.12,.08), p], t => .095*(1-t*.23),
      t => .085*(1-t*.18), 0x9a4825, 0xb46a32, 12, 10);
    const eye = oval(g, p, V(.083,.080,.091), eyeMat, 24);
    eye.rotation.y = sign * .2;
    stalks.push(g);
    // Short, fine antennules below the eyes.
    for (let n = 0; n < 2; n++) {
      const p0 = V(sign * (.12 + n*.08), 1.02, 1.00);
      const p1 = V(sign * (.19 + n*.13), 1.01, 1.22);
      const p2 = V(sign * (.21 + n*.18), .99, 1.37 + n*.035);
      sweep(parent, [p0,p1,p2], t => .017*(1-t)+.001, t => .017*(1-t)+.001, 0x9a592e, 0xd0a76a, 12, 6);
    }
    oval(parent, V(sign*.17,.98,1.006), V(.14,.11,.095), dark, 18);
  }
  return stalks;
}
export function buildCrab() {
  const rng = randomGenerator(201620), grain = createGrainTexture();
  surfaceGrain = grain; surfaceTint = createCuticleTint();
  const root = new THREE.Group(); root.name = 'Red rock crab';
  buildShell(root, grain, rng);
  const legs = buildLegs(root, grain);
  const claws = buildClaws(root, grain);
  const eyes = buildFace(root);
  return { root, legs, claws, eyes };
}

function terrainHeight(x, z) {
  const outer = clamp((Math.hypot(x, z) - 4.3) / 5);
  return -.045 + (fbm(x * 1.1 + 20, z * 1.1 + 20) - .5) * .046
    + outer * (fbm(x * .46 + 18, z * .46 + 4) - .5) * .31;
}
function makeSandTint() {
  const n=256, data=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++){
    const i=(y*n+x)*4, v=Math.round(255*(.72+.28*hash(x+151,y+47)));
    data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;
  }
  const tex=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(32,32);
  tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipMapLinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;return tex;
}
function createCaustics() {
  const n = 256, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n * TAU, v = y / n * TAU;
    const a = Math.sin(3*u + 1.3*Math.sin(2*v)) + Math.sin(4*v + 1.1*Math.sin(3*u));
    const b = Math.sin(5*u - 3*v + .7*Math.sin(2*u + v));
    const ridge = Math.pow(clamp(1 - Math.abs(a + .28*b) * 1.75), 3);
    const k = (y*n+x)*4;
    data[k]=171; data[k+1]=222; data[k+2]=185; data[k+3]=Math.round(ridge*210);
  }
  const tex = new THREE.DataTexture(data,n,n,THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8,8);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipMapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}
function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.getAttribute('position'), cols = [];
  const dark = C(0x344c47), light = C(0x798273), warm = C(0x918572);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = fbm(x * 3.6 + seed, z * 3.6 + y * 2.1 + seed);
    const s = .83 + n * .31;
    p.setXYZ(i, x*s, y*s, z*s);
    const c = dark.clone().lerp(light, clamp(n * .86 + y * .13)).lerp(warm, clamp((n - .60)*1.3));
    pushColor(cols,c);
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
  const normal=g.getAttribute('normal');
  for(let i=0;i<p.count;i++){
    const n=V(p.getX(i),p.getY(i),p.getZ(i)).normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  return g;
}
function kelpFrond(parent, base, height, angle, rng) {
  const pos = [], idx = [], cols = [];
  const leafDark = C(0x304c30), leafLight = C(0x85924e);
  const n = 26, bend = .24 + rng() * .42, phase = rng() * TAU;
  for (let i=0;i<=n;i++) {
    const t=i/n;
    const cx=base.x+Math.cos(angle)*bend*t*t+Math.sin(t*7+phase)*.07*t;
    const cz=base.z+Math.sin(angle)*bend*t*t;
    const cy=base.y+height*t;
    const w=(.008+.105*Math.sin(Math.PI*t)**.72) * (1-.42*t) * (1+.16*Math.sin(t*31+phase));
    const dx=Math.cos(angle+Math.PI/2)*w, dz=Math.sin(angle+Math.PI/2)*w;
    const ripple=.023*Math.sin(t*22+phase)*Math.sin(Math.PI*t);
    pos.push(cx-dx,cy+ripple,cz-dz, cx+Math.cos(angle)*w*.24,cy,cz+Math.sin(angle)*w*.24,
      cx+dx,cy-ripple,cz+dz);
    const c=leafDark.clone().lerp(leafLight,t*.64);
    pushColor(cols,c);pushColor(cols,c.clone().multiplyScalar(1.13));pushColor(cols,c);
    if(i<n){const k=i*3;idx.push(k,k+1,k+3,k+1,k+4,k+3,k+1,k+2,k+4,k+2,k+5,k+4);}
  }
  mesh(coloredGeometry(pos,idx,cols),material(0xffffff,.82,{vertexColors:true,side:THREE.DoubleSide}),parent,false,true);
}
function fanShell(parent, x, z, radius, rotation) {
  const pos=[], idx=[], cols=[];
  const low=C(0x987653), high=C(0xcbb992);
  const rings=16, sides=56;
  for(let i=0;i<=rings;i++) for(let j=0;j<=sides;j++){
    const t=Math.max(.0001,i/rings), a=mix(-1.16,1.16,j/sides);
    const rib=Math.cos(a*26), r=t*radius*(1+.035*rib*t*t);
    const h=radius*(.21*Math.sin(Math.PI*t)**.75+.035*rib*t);
    pos.push(Math.sin(a)*r,h,Math.cos(a)*r-radius*.46);
    pushColor(cols,low.clone().lerp(high,clamp(.42+t*.32+rib*.15)));
    if(i<rings && j<sides){
      const k=i*(sides+1)+j;
      idx.push(k,k+sides+1,k+1,k+1,k+sides+1,k+sides+2);
    }
  }
  const shell=mesh(coloredGeometry(pos,idx,cols),material(0xffffff,.84,{vertexColors:true,side:THREE.DoubleSide}),parent);
  shell.position.set(x,terrainHeight(x,z)+.005,z);shell.rotation.y=rotation;
}
export function buildHabitat() {
  const group = new THREE.Group(); group.name = 'Coastal habitat';
  const rng = randomGenerator(4921), grain = createGrainTexture();
  const g = new THREE.PlaneGeometry(44,44,176,176); g.rotateX(-Math.PI/2);
  const p = g.getAttribute('position'), colors = [];
  const sandDark=C(0x42605a), sandMid=C(0x758176), sandLight=C(0x9b9279);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i), z=p.getZ(i);
    p.setY(i,terrainHeight(x,z));
    const n=fbm(x*1.1+4,z*1.1+8);
    const c=sandDark.clone().lerp(sandMid,clamp(n*1.35)).lerp(sandLight,clamp((n-.53)*1.5));
    pushColor(colors,c);
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3)); g.computeVertexNormals();
  const sandGrain=grain.clone(); sandGrain.repeat.set(32,32); sandGrain.needsUpdate=true;
  const sandTint=makeSandTint();
  const sandMat=material(0xffffff,.92,{vertexColors:true,map:sandTint,bumpMap:sandGrain,bumpScale:.038});
  mesh(g,sandMat,group,false,true);
  const causticTex=createCaustics(), causticGeo=g.clone();
  const cp=causticGeo.getAttribute('position');
  for(let i=0;i<cp.count;i++)cp.setY(i,cp.getY(i)+.016);
  const causticMat=new THREE.MeshBasicMaterial({map:causticTex,transparent:true,opacity:.23,
    blending:THREE.AdditiveBlending,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  mesh(causticGeo,causticMat,group,false,false);
  // Flat, irregular coastal stones around the viewing area.
  const stoneMat=material(0xffffff,.94,{vertexColors:true,bumpMap:grain,bumpScale:.08});
  const rocks=[0,1,2,3].map(i=>rockGeometry(i*7+5));
  const clusters=[[-5.8,-2.4],[-4.5,-5.3],[-1.3,-6.7],[2.5,-6.2],[5.9,-3.3],[6.9,.7],[-7.6,1.5],[-5.7,4.7],[6.3,5.4]];
  for(const [cx,cz] of clusters) for(let j=0;j<5;j++){
    const x=cx+(rng()-.5)*2.1,z=cz+(rng()-.5)*1.8;
    const s=j===0?.73+rng()*.43:.16+rng()*.48;
    const rock=mesh(rocks[Math.floor(rng()*rocks.length)],stoneMat,group);
    rock.position.set(x,terrainHeight(x,z)+s*.08,z);
    rock.scale.set(s*(1.15+rng()*.65),s*(.22+rng()*.38),s*(.75+rng()*.55));
    rock.rotation.y=rng()*TAU;
  }
  // Small scattered shell grit and pebbles.
  const pebbleCount=530;
  const pebbles=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),material(0xffffff,.91),pebbleCount);
  const dummy=new THREE.Object3D(), pebbleColors=[0x747767,0x93907b,0x5d7065,0xb6a485,0x63746a];
  for(let i=0;i<pebbleCount;i++){
    const a=rng()*TAU,r=1.8+Math.sqrt(rng())*12,x=Math.cos(a)*r,z=Math.sin(a)*r;
    const s=.017+rng()**2*.075;
    dummy.position.set(x,terrainHeight(x,z)+.007,z);
    dummy.rotation.set(rng()*.5,rng()*TAU,rng()*.4);
    dummy.scale.set(s*(1+rng()*.8),s*.36,s*(.7+rng()*.6));dummy.updateMatrix();
    pebbles.setMatrixAt(i,dummy.matrix);
    pebbles.setColorAt(i,C(pebbleColors[Math.floor(rng()*pebbleColors.length)]));
  }
  pebbles.receiveShadow=true;group.add(pebbles);
  const shells=[[-2.7,2.4],[3.9,1.1],[-3.9,-1.7],[.9,-3.3],[-1.4,3.7],[2.5,3.6],[-4.5,.1]];
  for(const [x,z] of shells)fanShell(group,x,z,.15+rng()*.16,rng()*TAU);
  for(const [cx,cz] of clusters) for(let j=0;j<3;j++){
    const x=cx+(rng()-.5)*2,z=cz+(rng()-.5)*1.7;
    // Keep vegetation away from the animal's immediate foreground.
    if(z>1 && x>0)continue;
    for(let k=0;k<6;k++){
      const bx=x+(rng()-.5)*.24,bz=z+(rng()-.5)*.24;
      kelpFrond(group,V(bx,terrainHeight(bx,bz),bz),.42+rng()*.94,rng()*TAU,rng);
    }
  }
  return { group, causticTex };
}
export function buildStudio() {
  const group = new THREE.Group(); group.name='Studio display';
  const floor=mesh(new THREE.PlaneGeometry(70,70),material(0x203337,.93),group,false,true);
  floor.rotation.x=-Math.PI/2; floor.position.y=-.23;
  const base=mesh(new THREE.CylinderGeometry(4.62,4.68,.22,112),material(0x3e5551,.65),group,true,true);
  base.position.y=-.13;
  const top=mesh(new THREE.CylinderGeometry(4.58,4.58,.025,112),material(0x536964,.9),group,false,true);
  top.position.y=-.008;
  const trimMat=material(0xa9a080,.52,{metalness:.25});
  for(const radius of [4.51,4.64]){
    const trim=mesh(new THREE.TorusGeometry(radius,.012,6,128),trimMat,group);
    trim.rotation.x=Math.PI/2;trim.position.y=radius<4.6?.009:-.08;
  }
  const lineMat=new THREE.LineBasicMaterial({color:0xb6c4ac,transparent:true,opacity:.19});
  const pts=[];
  for(let k=0;k<120;k++){
    const a=k/120*TAU,r=k%5===0?4.30:4.39;
    pts.push(Math.cos(a)*r,.014,Math.sin(a)*r,Math.cos(a)*4.48,.014,Math.sin(a)*4.48);
  }
  for(const r of [2,3,4]){
    for(let j=0;j<128;j++){
      const a=j/128*TAU,b=(j+1)/128*TAU;
      pts.push(Math.cos(a)*r,.013,Math.sin(a)*r,Math.cos(b)*r,.013,Math.sin(b)*r);
    }
  }
  const lg=new THREE.BufferGeometry();lg.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));
  group.add(new THREE.LineSegments(lg,lineMat));
  return group;
}
