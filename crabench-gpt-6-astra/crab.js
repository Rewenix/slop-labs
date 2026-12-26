import * as THREE from './three.module.min.js';

const TAU = Math.PI * 2;
const up = new THREE.Vector3(0, 1, 0);
const v = (p) => new THREE.Vector3(...p);
function randomSource(seed = 4419) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}
function makeShellTexture() {
  const size = 256, data = new Uint8Array(size * size * 4), random = randomSource();
  const grid = new Float32Array(64 * 64);
  for (let i = 0; i < grid.length; i++) grid[i] = random();
  function noise(x, y, scale) {
    x *= scale; y *= scale;
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const g = (a, b) => grid[((b + 64) % 64) * 64 + ((a + 64) % 64)];
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(g(ix, iy), g(ix + 1, iy), fx), THREE.MathUtils.lerp(g(ix, iy + 1), g(ix + 1, iy + 1), fx), fy);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, w = y / size;
    const n = .56 * noise(u, w, 9) + .27 * noise(u, w, 23) + .17 * noise(u, w, 61);
    const freckles = random() > .955 ? -.28 : 0;
    const fine = (random() - .5) * .10;
    const t = THREE.MathUtils.clamp(n + fine + freckles, 0, 1);
    const i = (y * size + x) * 4;
    data[i] = 77 + t * 143; data[i + 1] = 30 + t * 81; data[i + 2] = 15 + t * 48; data[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.needsUpdate = true;
  return texture;
}

function taperedTube(points, radii, material, segments = 28, radial = 12, darkMaterial = null) {
  const curve = new THREE.CatmullRomCurve3(points.map(v));
  const frames = curve.computeFrenetFrames(segments, false);
  const pos = [], uv = [], indices = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, p = curve.getPointAt(t), ri = t * (radii.length - 1);
    const radius = THREE.MathUtils.lerp(radii[Math.floor(ri)], radii[Math.min(radii.length - 1, Math.floor(ri) + 1)], ri % 1);
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * TAU;
      const q = p.clone().addScaledVector(frames.normals[i], Math.cos(a) * radius).addScaledVector(frames.binormals[i], Math.sin(a) * radius * .78);
      pos.push(q.x, q.y, q.z); uv.push(j / radial, t);
      if (i < segments && j < radial) {
        const k = i * (radial + 1) + j;
        indices.push(k, k + 1, k + radial + 1, k + 1, k + radial + 2, k + radial + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  if (darkMaterial) {
    const divide = Math.floor(segments * .53) * radial * 6;
    geometry.addGroup(0, divide, 0); geometry.addGroup(divide, indices.length - divide, 1);
  }
  const mesh = new THREE.Mesh(geometry, darkMaterial ? [material, darkMaterial] : material);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

export function createCrab() {
  const root = new THREE.Group(); root.name = 'Brown crab — Cancer pagurus';
  const random = randomSource(1831), texture = makeShellTexture();
  const shellMaterial = new THREE.MeshPhysicalMaterial({ map: texture, bumpMap: texture, bumpScale: .024, roughness: .48, metalness: .02, clearcoat: .20, clearcoatRoughness: .36 });
  const limbMaterial = shellMaterial.clone(); limbMaterial.color.set('#d6c3a0'); limbMaterial.roughness = .45;
  const undersideMaterial = new THREE.MeshStandardMaterial({ color: '#b3a17b', roughness: .85 });
  const jointMaterial = new THREE.MeshStandardMaterial({ color: '#6c4930', roughness: .7 });
  const darkMaterial = new THREE.MeshPhysicalMaterial({ color: '#24231e', roughness: .29, clearcoat: .35, clearcoatRoughness: .25 });
  const rimMaterial = shellMaterial.clone(); rimMaterial.color.set('#c8aa79');
  const grooveMaterial = new THREE.MeshStandardMaterial({ color: '#613e28', roughness: .8 });
  const eyeballMaterial = new THREE.MeshPhysicalMaterial({ color: '#171d16', roughness: .13, clearcoat: 1, clearcoatRoughness: .12 });
  const sphere = new THREE.SphereGeometry(1, 20, 12);
  function ellipsoid(parent, position, scale, material = shellMaterial) {
    const mesh = new THREE.Mesh(sphere, material); mesh.position.set(...position); mesh.scale.set(...scale);
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }
  function segment(parent, a, b, r1, r2, material = limbMaterial) {
    const start = v(a), end = v(b), length = start.distanceTo(end);
    const points = [new THREE.Vector2(r1 * .69, 0), new THREE.Vector2(r1, length * .13), new THREE.Vector2(r1 * 1.05, length * .4), new THREE.Vector2(r2, length * .86), new THREE.Vector2(r2 * .7, length)];
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(points, 12), material);
    mesh.position.copy(start); mesh.quaternion.setFromUnitVectors(up, end.sub(start).normalize());
    mesh.scale.z = .77; mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh);
    return mesh;
  }
  function shellHeight(x, z) {
    const r2 = (x / 1.25) ** 2 + (z / .9) ** 2;
    return .89 + .46 * Math.pow(Math.max(0, 1 - r2), .57);
  }
  // A broad, sculpted carapace with the brown crab's distinctive scalloped rim.
  const rings = 40, sectors = 144, pos = [], uv = [], index = [];
  for (let r = 0; r <= rings; r++) for (let j = 0; j <= sectors; j++) {
    const a = j / sectors * TAU, t = r / rings;
    const scallop = 1 + .026 * Math.cos(a * 18) * t ** 7;
    const x = 1.25 * t * Math.cos(a) * scallop;
    const z = .90 * t * Math.sin(a) * scallop;
    const y = .89 + .46 * Math.pow(Math.max(0, 1 - t * t), .57) + .007 * Math.sin(a * 7) * Math.sin(t * Math.PI);
    pos.push(x, y, z); uv.push(x / 2.6 + .5, z / 1.9 + .5);
    if (r < rings && j < sectors) { const k = r * (sectors + 1) + j; index.push(k, k + 1, k + sectors + 1, k + 1, k + sectors + 2, k + sectors + 1); }
  }
  const shellGeometry = new THREE.BufferGeometry(); shellGeometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shellGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); shellGeometry.setIndex(index); shellGeometry.computeVertexNormals();
  const carapace = new THREE.Mesh(shellGeometry, shellMaterial); carapace.castShadow = carapace.receiveShadow = true; carapace.name = 'Carapace'; root.add(carapace);
  ellipsoid(root, [0, .79, -.01], [1.19, .23, .86], undersideMaterial);
  const rimPoints = [];
  for (let j = 0; j < sectors; j++) { const a = j / sectors * TAU, s = 1 + .026 * Math.cos(a * 18); rimPoints.push(new THREE.Vector3(1.25 * Math.cos(a) * s, .885, .9 * Math.sin(a) * s)); }
  const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPoints, true), 180, .031, 7, true), rimMaterial); rim.castShadow = true; root.add(rim);

  const grooves = [
    [[-.52,-.30],[-.31,-.23],[-.26,-.04],[-.15,.05],[0,.08],[.15,.05],[.26,-.04],[.31,-.23],[.52,-.30]],
    [[-.32,-.17],[-.19,-.37],[0,-.43],[.19,-.37],[.32,-.17]],
    [[-.22,.09],[-.32,.25],[-.53,.39],[-.68,.54]],
    [[.22,.09],[.32,.25],[.53,.39],[.68,.54]],
    [[-.65,-.48],[-.75,-.24],[-.68,-.08]],
    [[.65,-.48],[.75,-.24],[.68,-.08]]
  ];
  for (const points of grooves) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x,z]) => new THREE.Vector3(x, shellHeight(x,z) + .002, z)));
    root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 28, .007, 5, false), grooveMaterial));
  }
  const bumps = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), shellMaterial, 190);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 190; i++) {
    const a = random() * TAU, r = Math.sqrt(random()) * .95, x = Math.cos(a) * r * 1.25, z = Math.sin(a) * r * .9;
    const s = .008 + random() * .015;
    dummy.position.set(x, shellHeight(x,z) - .002, z); dummy.scale.set(s, s * .55, s); dummy.updateMatrix(); bumps.setMatrixAt(i, dummy.matrix);
  }
  bumps.castShadow = true; root.add(bumps);

  const legs = [];
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    const leg = new THREE.Group(); const z = [.39,.07,-.29,-.58][i];
    leg.position.set(side * [1.01,1.13,1.10,.96][i], .79, z);
    const endZ = [.58,.04,-.42,-.80][i];
    const a = [0,0,0], b = [side * .46,-.09,endZ*.34], c = [side * [.94,1.05,1.05,.95][i],-.30,endZ*.72], d = [side * [1.27,1.42,1.43,1.30][i],-.745,endZ];
    ellipsoid(leg, a, [.13,.115,.14], jointMaterial);
    segment(leg, a, b, .15, .12); ellipsoid(leg,b,[.13,.11,.13],jointMaterial);
    segment(leg,b,c,.125,.064); ellipsoid(leg,c,[.073,.07,.07],jointMaterial);
    const tip = [d[0] + side * .06, -.77, d[2] + (i < 2 ? .05 : -.05)];
    leg.add(taperedTube([c,[(c[0]+d[0])*.5,-.51,(c[2]+d[2])*.5],d,tip],[.064,.043,.018,.002],limbMaterial,18,8));
    const hairs = [];
    for(let k=0;k<23;k++) {
      const t = random(), x = THREE.MathUtils.lerp(b[0],c[0],t), y=THREE.MathUtils.lerp(b[1],c[1],t), zz=THREE.MathUtils.lerp(b[2],c[2],t);
      hairs.push(x,y-.04,zz+.06,x+side*.025,y-.07-random()*.035,zz+.10);
    }
    const hg=new THREE.BufferGeometry();hg.setAttribute('position',new THREE.Float32BufferAttribute(hairs,3));
    leg.add(new THREE.LineSegments(hg,new THREE.LineBasicMaterial({color:'#9b8054',transparent:true,opacity:.6})));
    leg.userData.phase = i * .9 + (side < 0 ? Math.PI : 0); leg.userData.side = side;
    root.add(leg); legs.push(leg);
  }

  const claws = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group(); root.add(arm);
    const shoulder=[side*.87,.77,.57], elbow=[side*1.41,.63,1.02], wrist=[side*1.36,.78,1.42];
    segment(arm, shoulder,elbow,.24,.18); ellipsoid(arm, elbow,[.19,.17,.18],jointMaterial);
    segment(arm,elbow,wrist,.22,.21); ellipsoid(arm,wrist,[.20,.17,.18],limbMaterial);
    const claw = new THREE.Group(); claw.position.set(...wrist);claw.rotation.y=-side*.31;claw.scale.x=side;
    const palm = ellipsoid(claw,[0,.02,.23],[.32,.245,.47]); palm.rotation.x=-.07;
    ellipsoid(claw,[-.04,-.13,.25],[.245,.11,.35],rimMaterial);
    claw.add(taperedTube([[-.17,.02,.48],[-.23,.02,.68],[-.17,.015,.94],[-.035,.005,1.06]],[.17,.12,.064,.007],shellMaterial,30,12,darkMaterial));
    const moving = new THREE.Group();moving.position.set(.19,.035,.43);moving.rotation.y=.27;
    moving.add(taperedTube([[0,0,0],[.12,.005,.23],[.105,-.005,.43],[-.10,-.01,.63]],[.125,.095,.055,.005],shellMaterial,28,12,darkMaterial));
    for(let i=0;i<5;i++) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(.026-i*.002,.065-i*.005,6), i<2 ? rimMaterial : darkMaterial);
      tooth.rotation.z=-Math.PI/2;tooth.position.set(-.085,.013,.56+i*.075);claw.add(tooth);
      const other = tooth.clone();other.rotation.z=Math.PI/2;other.position.set(.045,-.012,.12+i*.073);moving.add(other);
    }
    claw.add(moving);arm.add(claw);claws.push({arm,claw,moving,side});
  }

  const eyes=[];
  for (const side of [-1,1]) {
    const eye = new THREE.Group(); eye.position.set(side*.43,.9,.80);
    segment(eye,[0,0,0],[side*.035,.16,.13],.056,.042,jointMaterial);
    const pupil=ellipsoid(eye,[side*.035,.173,.145],[.075,.075,.068],eyeballMaterial);
    pupil.name='Compound eye';root.add(eye);eyes.push(eye);
    const antenna=taperedTube([[side*.21,.86,.87],[side*.26,.91,1.05],[side*.37,.96,1.18]],[.017,.010,.001],jointMaterial,15,6);root.add(antenna);
    const plate=ellipsoid(root,[side*.105,.716,.875],[.14,.135,.075],undersideMaterial);plate.rotation.z=side*-.24;
    for(let i=0;i<4;i++) segment(root,[side*(.04+i*.028),.69,.92],[side*(.035+i*.034),.61,.98],.009,.003,jointMaterial);
  }
  root.userData.parts={carapace,legs,claws,eyes};
  const anchors = [
    { name:'Carapace', point:new THREE.Vector3(0,1.38,-.20), offset:[0,-30] },
    { name:'Compound eyes', point:new THREE.Vector3(.46,1.08,.94), offset:[20,-42] },
    { name:'Cheliped · claw', point:new THREE.Vector3(-1.38,.93,1.98), offset:[-12,-28] },
    { name:'Walking legs', point:new THREE.Vector3(2.04,.42,-.15), offset:[20,-25] },
  ];
  function animate(time, pinch = 0, active = true) {
    root.position.y = active ? Math.sin(time*1.4)*.009 : 0;
    for(const leg of legs) {leg.rotation.x=active ? Math.sin(time*1.1+leg.userData.phase)*.015:0;leg.rotation.y=active ? Math.sin(time*.7+leg.userData.phase)*.018:0;}
    for(const {arm,claw,moving,side} of claws) {
      moving.rotation.y=.24+(active ? Math.sin(time*.8+side)*.035:0)-pinch*.43;
      arm.rotation.x=-pinch*.075;claw.rotation.z=side*pinch*.035;
    }
    eyes.forEach((eye,i)=>eye.rotation.y=active?Math.sin(time*.6+i*.5)*.045:0);
  }
  return {root,animate,anchors,materials:{shellMaterial,limbMaterial},parts:{legs,claws,eyes}};
}
