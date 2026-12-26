import * as T from '../vendor/three.module.min.js';
import { TAU, random, clamp, flat, smooth, lerp, wrap, bearing } from './math.js';
import { Batch, V, tint, tube, bounds, Visibility } from './mesh.js';
import { attachment, poseAcorn, fitToSoil } from './acorns.js';
import { bindShoots, flexible, moveShoot } from './brush.js';
const { sin, cos } = Math;

function paint(size, draw, linear = false) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new T.CanvasTexture(c);
  if (!linear) t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}
function shell() {
  const rnd = random(17);
  return paint(512, (g, S) => {
    const gradient = g.createLinearGradient(0, 0, 0, 512);
    gradient.addColorStop(0, '#471e0a');
    gradient.addColorStop(0.26, '#763409');
    gradient.addColorStop(0.36, '#b2571e');
    gradient.addColorStop(0.62, '#d78636');
    gradient.addColorStop(0.94, '#efc271');
    gradient.addColorStop(1, '#995b28');
    g.fillStyle = gradient;
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 850; i++) {
      const x = rnd() * S,
        y = rnd() * S;
      g.lineWidth = rnd.r(0.45, 3);
      g.strokeStyle = rnd() > 0.5 ? '#65220229' : '#ffce7530';
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + sin(x * 4) * 2, y + 71, x + sin(x * 0.5), y + 138 * rnd() + 15);
      g.stroke();
    }
    for (let i = 0; i < 2200; i++) {
      g.fillStyle = rnd() > 0.5 ? '#ffa65034' : '#64190040';
      g.fillRect(rnd() * S, rnd() * S, rnd() * 2, 1 + rnd() * 3);
    }
  });
}
function cap() {
  const rnd = random(1637);
  return paint(512, (g, S) => {
    g.fillStyle = '#482000';
    g.fillRect(0, 0, S, S);
    for (let row = 21; row >= -1; row--) {
      for (let j = 0; j <= 16; j++) {
        const x = j * 32 - (row % 2 ? 0 : 16),
          y = row * 24 + rnd() * 4;
        const gradient = g.createLinearGradient(x, y - 16, x - 6, y + 24);
        gradient.addColorStop(0, '#221005');
        gradient.addColorStop(0.43, '#753e1b');
        gradient.addColorStop(0.78, rnd.pick(['#bd915e', '#935a2a', '#c08b4d']));
        gradient.addColorStop(1, '#dfb174');
        g.fillStyle = gradient;
        g.beginPath();
        g.moveTo(x - 17, y - 14);
        g.quadraticCurveTo(x - 17, y + 14, x, y + 22);
        g.quadraticCurveTo(x + 19, y + 10, x + 17, y - 14);
        g.closePath();
        g.fill();
        g.fillStyle = '#ffe2a751';
        g.fillRect(x - 1, y + 12, 1.5, 8);
      }
    }
  });
}
function radial(stops) {
  return paint(128, (g, S) => {
    const f = g.createRadialGradient(64, 64, 1, 64, 64, 64);
    for (const [a, b] of stops) f.addColorStop(a, b);
    g.fillStyle = f;
    g.fillRect(0, 0, S, S);
  });
}
function lathe(pts, sides = 16) {
  const g = new T.LatheGeometry(
    pts.map(([r, y]) => new T.Vector2(r, y)),
    sides
  );
  const { position, uv } = g.attributes;
  for (let i = 0; i < uv.count; i++) {
    const a = uv.getX(i) * TAU;
    const k = 1 + 0.016 * sin(7 * a + 0.9 * uv.getY(i)) + 0.006 * sin(13 * a);
    position.setX(i, position.getX(i) * k);
    position.setZ(i, position.getZ(i) * k);
    uv.setY(i, (position.getY(i) - pts[0][1]) / (pts.at(-1)[1] - pts[0][1]));
  }
  g.computeVertexNormals();
  // The lathe keeps separate UVs at u=0 and u=1. The shell's reflection
  // must still cross this join continuously when the player looks around.
  const normal = g.attributes.normal;
  for (let i = 0; i < pts.length; i++) {
    const end = i + sides * pts.length;
    const n = V().fromBufferAttribute(normal, i).add(V().fromBufferAttribute(normal, end)).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
    normal.setXYZ(end, n.x, n.y, n.z);
  }
  return g;
}

// A curved lobed oak leaf in the same scale as the cupule. The midrib
// and its veins are baked into the texture once, not drawn as thin lines.
function leafTexture() {
  const rand = random(854);
  return paint(384, (g, s) => {
    const tint = g.createLinearGradient(0, s, 0, 0);
    tint.addColorStop(0, '#749039');
    tint.addColorStop(0.61, '#b0c85e');
    tint.addColorStop(1, '#e0de70');
    g.fillStyle = tint;
    g.beginPath();
    g.moveTo(192, 382);
    g.bezierCurveTo(141, 382, 98, 351, 113, 333);
    g.bezierCurveTo(134, 300, 63, 331, 51, 289);
    g.bezierCurveTo(37, 252, 117, 251, 79, 232);
    g.bezierCurveTo(58, 220, 12, 229, 14, 187);
    g.bezierCurveTo(18, 151, 117, 173, 88, 152);
    g.bezierCurveTo(49, 134, 25, 118, 52, 87);
    g.bezierCurveTo(87, 61, 144, 115, 133, 81);
    g.bezierCurveTo(124, 48, 107, 18, 180, 4);
    g.bezierCurveTo(259, -4, 269, 51, 239, 72);
    g.bezierCurveTo(216, 93, 298, 58, 324, 74);
    g.bezierCurveTo(359, 100, 331, 130, 291, 140);
    g.bezierCurveTo(263, 149, 280, 161, 311, 154);
    g.bezierCurveTo(376, 135, 407, 197, 311, 226);
    g.bezierCurveTo(245, 248, 354, 229, 351, 264);
    g.bezierCurveTo(352, 307, 275, 302, 274, 309);
    g.bezierCurveTo(268, 317, 288, 329, 275, 347);
    g.quadraticCurveTo(253, 378, 192, 382);
    g.closePath();
    g.fill();
    g.lineWidth = 7;
    g.strokeStyle = '#cebc549b';
    g.stroke();
    g.clip();
    for (let i = 0; i < 4600; i++) {
      const radius = rand.r(0.36, 3.8);
      g.fillStyle = rand.pick(['#4d582e16', '#ffa65b1c', '#fbf7d525', '#242a1018']);
      g.beginPath();
      g.arc(rand() * s, rand() * s, radius, 0, TAU);
      g.fill();
    }
    function vein(x, y, tx, ty, width) {
      g.strokeStyle = '#f6e49086';
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(lerp(x, tx, 0.54), lerp(y, ty, 0.34), tx, ty);
      g.stroke();
    }
    for (const [from, x, y] of [
      [349, 118, 336],
      [320, 41, 270],
      [292, 21, 173],
      [206, 55, 89],
      [172, 142, 36],
      [361, 281, 334],
      [320, 348, 260],
      [272, 378, 172],
      [195, 330, 81],
      [150, 239, 40],
    ]) {
      vein(192, from, x, y, 4.6);
      for (let j = 1; j <= 7; j++) {
        const f = j / 8;
        const vx = lerp(192, x, f),
          vy = lerp(from, y, f * 0.83);
        vein(vx, vy, vx + (x - 192) * 0.15, vy + (j % 2 ? 34 : -43), 1.5);
      }
    }
    vein(192, s, 191, 0, 7);
  });
}

// Shoots remain after harvesting. Small woody pieces bend out from a real
// point inside the branch, split at nodes and end in the fruit's stalk.
function shoots(group, w, low) {
  const leaf = leafTexture();
  const leafMat = new T.MeshLambertMaterial({
    map: leaf,
    vertexColors: true,
    side: T.DoubleSide,
    alphaTest: 0.47,
  });
  const wood = paint(256, (g, s) => {
    const rnd = random(13);
    g.fillStyle = '#beac97';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 1650; i++) {
      g.fillStyle = rnd.pick(['#eaddbe90', '#795a412d', '#52361c4d']);
      g.fillRect(rnd() * s, rnd() * s, rnd.r(0.5, 4), rnd.r(1, 47));
    }
    for (let i = 0; i < 66; i++) {
      g.fillStyle = '#f6dcb07c';
      g.fillRect(rnd() * s, rnd() * s, rnd.r(1, 11), rnd.r(0.5, 2));
    }
  });
  const bark = new T.MeshLambertMaterial({ vertexColors: true, map: wood });
  const branch = new Batch(),
    foliage = new Batch(),
    visibility = new Visibility();
  const brown = [0.38, 0.225, 0.105];
  const spurs = [];
  for (const n of w.nuts) {
    if (!n.stem) continue;
    const rng = random(n.id * 313 + 31);
    const { from, tip, out, ahead } = n.stem;
    // Fruiting spurs are stiffer. Limit the stalk's travel so the acorn
    // stays clear of the supporting limb and close to its pickup point.
    const spur = { from, tip, travel: 0.14 };
    spurs[n.id] = spur;
    const start = branch.weight.length,
      firstLeaf = foliage.weight.length;
    const node = (t, h, r, d, z) => {
      const p = from.clone().lerp(tip, t).addScaledVector(out, d).addScaledVector(ahead, z);
      p.y += h;
      return { ...p, r };
    };
    const lift = rng.r(0.03, 0.17),
      reach = rng.r(0.14, 0.31);
    const joints = [
      { ...from, r: 0.051 },
      node(0.19, rng.r(-0.02, 0.061), 0.038, 0.14, 0.095),
      node(0.53, lift * 0.56, 0.028, reach, 0.163),
      node(0.77, lift, 0.022, reach * 0.85, 0.125),
      node(0.95, lift * 0.8, 0.016, reach * 0.45, 0.043),
      node(0.99, 0.057, 0.013, 0.029, 0.009),
      { ...tip, r: 0.01 },
    ];
    const curve = new T.CatmullRomCurve3(joints.map((p) => V().copy(p)));
    const points = [];
    for (let i = 0; i < joints.length - 1; i++) {
      points.push(joints[i]);
      const mid = curve.getPoint((i + 0.5) / (joints.length - 1));
      points.push({ ...mid, r: lerp(joints[i].r, joints[i + 1].r, 0.5) });
    }
    points.push(joints.at(-1));
    tube(branch, points, low ? 5 : 7, { color: brown, rough: 0.112, meters: 0.43 });
    const season = w.map.id;
    const hue =
      season === 2
        ? rng.pick([
            [1.33, 0.29, 0.12],
            [1.52, 0.53, 0.23],
            [1.21, 0.72, 0.55],
          ])
        : season === 1
          ? [0.29, 0.81, 0.63]
          : [0.61, 1.05, 0.46];
    for (const [k, s, f, h] of [
      [2, 0.68, -0.26, -0.18],
      [3, 0.32, 0.52, 0.36],
      [4, -0.27, 0.58, 0.61],
      [4, 0.57, -0.52, 0.52],
    ]) {
      if (k === 2 && rng() < 0.29) continue;
      const size = rng.r(0.34, 0.63);
      const dir = out
        .clone()
        .multiplyScalar(s)
        .addScaledVector(ahead, f)
        .addScaledVector(V(0, 1, 0), h)
        .normalize();
      dir.applyAxisAngle(V(0, 1, 0), rng.r(-0.22, 0.22));
      const p = V().copy(joints[k]).addScaledVector(dir, 0.079);
      const cross = V()
        .crossVectors(dir, V(0, 1, 0))
        .normalize()
        .applyAxisAngle(dir, rng.r(-1.09, 1.09));
      tube(
        branch,
        [
          { ...joints[k], r: 0.009 },
          { ...p, r: 0.0045 },
        ],
        4,
        { color: brown }
      );
      const normal = V().crossVectors(cross, dir).normalize();
      const tinting = tint(hue, rng.r(0.82, 1.17));
      const rows = low ? 3 : 6;
      for (let j = 0; j <= rows; j++) {
        const v = j / rows;
        const roll = cross.clone().applyAxisAngle(dir, v * 0.46);
        const mid = p
          .clone()
          .addScaledVector(dir, v * size)
          .addScaledVector(normal, size * 0.128 * sin(v * Math.PI));
        mid.y -= size * v * v * 0.29;
        const face = normal
          .clone()
          .addScaledVector(dir, 0.63 * v - 0.18)
          .normalize();
        for (let l = -1; l <= 1; l++) {
          const pt = mid
            .clone()
            .addScaledVector(roll, l * size * 0.26)
            .addScaledVector(face, Math.abs(l) * size * 0.065);
          const vertex = foliage.vertex(
            pt,
            face
              .clone()
              .addScaledVector(roll, -l * 0.31)
              .normalize(),
            0.5 * l + 0.5,
            v,
            tint(tinting, 0.56 + 0.53 * v + 0.15 * Math.abs(l))
          );
          if (j && l !== -1) foliage.quad(vertex - 4, vertex - 3, vertex, vertex - 1);
        }
      }
    }
    const box = bounds(tip, 1.5);
    flexible(branch, start, spur);
    flexible(foliage, firstLeaf, spur);
    branch.part(box, 46);
    foliage.part(box, 46);
  }
  bindShoots(branch, branch.mesh(group, bark, false, true, visibility));
  bindShoots(foliage, foliage.mesh(group, leafMat, false, true, visibility));
  return { visibility, leaf, wood, spurs };
}

export function forage(w, scene, paws, low = false) {
  fitToSoil(w, low);
  const dummy = new T.Object3D();
  const shellMap = shell(),
    capMap = cap();
  const darkMap = radial([
    [0, '#180b00ee'],
    [0.56, '#1c1300a0'],
    [1, '#1c110000'],
  ]);
  const varnish = new T.MeshStandardMaterial({
    map: shellMap,
    roughness: 0.45,
    bumpMap: shellMap,
    bumpScale: 0.00034,
  });
  // A small reflection of the sky on the waxy shell, including in
  // leaf shade. The glint tracks the normal in world space.
  varnish.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 skyRay = inverseTransformDirection(reflect(normalize(-vViewPosition), normal), viewMatrix);
      float reflection = max(0.,dot(skyRay,normalize(vec3(-.69,.078,.49))));
      float light = .029*smoothstep(-.4,.94,skyRay.y) + .038*pow(reflection,4.) + .117*pow(reflection,33.);
      outgoingLight+=vec3(.96,.95,.89)*light;
      #include <opaque_fragment>
    `
    );
  };
  const hat = new T.MeshStandardMaterial({
    map: capMap,
    roughness: 0.87,
    bumpMap: capMap,
    bumpScale: 0.013,
  });
  const stem = new T.MeshLambertMaterial({ color: 0x80552f });
  const dark = new T.MeshBasicMaterial({
    map: darkMap,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const group = new T.Group();
  group.name = 'Acorns';
  scene.add(group);
  const { visibility, leaf, wood, spurs } = shoots(group, w, low);
  function instances(geo, mat, n = w.nuts.length) {
    const obj = new T.InstancedMesh(geo, mat, n);
    obj.frustumCulled = false;
    obj.receiveShadow = mat !== dark;
    obj.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(obj);
    return obj;
  }
  const sq = new T.PlaneGeometry(1, 1);
  const amount = w.nuts.length + w.caches.length * 3;
  const body = instances(
    lathe(
      [
        [0.0002, -0.165],
        [0.015, -0.15],
        [0.022, -0.135],
        [0.053, -0.122],
        [0.092, -0.087],
        [0.111, -0.039],
        [0.118, 0.038],
        [0.112, 0.096],
        [0.08, 0.12],
        [0, 0.128],
      ],
      low ? 18 : 32
    ),
    varnish,
    amount
  );
  const crown = instances(
    lathe(
      [
        [0.107, 0.046],
        [0.131, 0.05],
        [0.144, 0.063],
        [0.139, 0.094],
        [0.123, 0.125],
        [0.079, 0.16],
        [0.029, 0.176],
        [0, 0.179],
      ],
      low ? 18 : 32
    ),
    hat,
    amount
  );
  const twig = instances(
    new T.CylinderGeometry(0.01, 0.017, attachment - 0.155, 7).translate(0, (0.155 + attachment) * 0.5, 0),
    stem,
    amount
  );
  const farBody = instances(
    lathe(
      [
        [0, -0.164],
        [0.104, -0.055],
        [0.118, 0.045],
        [0.104, 0.097],
      ],
      8
    ),
    varnish
  );
  // Keep the stalk connected at a distance by including it in the
  // simplified cap. Otherwise it disappears a few steps up the branch.
  const farCap = instances(
    lathe(
      [
        [0.126, 0.04],
        [0.146, 0.089],
        [0.078, 0.155],
        [0.015, 0.178],
        [0.01, attachment],
        [0, attachment],
      ],
      8
    ),
    hat
  );
  const test = new T.Frustum(),
    matrix = new T.Matrix4(),
    sphere = new T.Sphere(new T.Vector3(), 1);
  const shadows = instances(sq, dark);
  const nutParts = [body, crown, twig];
  // The held acorn shares the world meshes, but follows the independent
  // forepaw projection. It stays between the claws as the camera looks around.
  const sky = new T.HemisphereLight(w.map.sky, w.map.ground, 1.96);
  const key = new T.DirectionalLight(w.map.sunlight, 2.2);
  key.position.set(-1, 1, 1);
  paws.add(sky, key);
  const held = nutParts.map((part) => {
    const o = new T.InstancedMesh(part.geometry, part.material, 1);
    o.frustumCulled = false;
    o.visible = false;
    paws.add(o);
    return o;
  });
  const pose = { x: 0, lift: 0, push: 0 };
  function offer(run, cam) {
    const progress = run.dig;
    const lift = smooth(0.17, 0.43, progress);
    const push = smooth(0.36, 0.79, progress);
    const amount = 1 - smooth(0.61, 0.79, progress);
    pose.lift = lift;
    pose.push = push;
    if (progress && run.cache) {
      const { p, cache } = run;
      const angle = wrap((p.tree === cache.tree ? p.theta + Math.PI : bearing(p, cache)) - p.yaw);
      const aim = clamp(angle, -1.32, 1.32);
      const edge = clamp(Math.tan(aim) / (0.76 * cam.aspect), -0.79, 0.79);
      pose.x = edge * lerp(0.17, 1, push);
    } else pose.x = 0;
    for (const part of held) part.visible = progress > 0.17 && progress < 0.79;
    if (!held[0].visible) return;
    const y = lerp(-12.28, -3.98, lift) + 2.71 * push;
    const depth = 16.2 + 5.62 * push;
    const size = 9.9 * amount;
    part(
      held[0],
      pose.x * depth * 0.57735 * cam.aspect + 0.09,
      y,
      -depth,
      -0.18,
      0.56 + push * 0.91,
      0.38 - 0.51 * push,
      size,
      size,
      size
    );
    for (const o of held) {
      o.setMatrixAt(0, dummy.matrix);
      o.instanceMatrix.needsUpdate = true;
    }
  }
  const part = (o, x, y, z, rx, ry, rz, a, b, c, k = 0) => {
    dummy.position.set(x, y, z);
    dummy.scale.set(a, b, c);
    dummy.rotation.set(rx, ry, rz, 'YXZ');
    dummy.updateMatrix();
    o.setMatrixAt(k, dummy.matrix);
  };
  const z = V(0, 0, 1);
  const white = new T.Color();
  const carried = new T.Quaternion().setFromEuler(new T.Euler(-0.27, 0.1, -1.18, 'YXZ'));
  const betweenPaws = V();
  const tones = [0xffedcd, 0xfffcf4, 0xe4c29f, 0xf6eacf, 0xffecd4].map((hex) => new T.Color(hex));
  for (const obj of [body, crown, farBody, farCap]) obj.setColorAt(0, white);
  return {
    pose,
    update(run, cam, t, brush, squirrel) {
      let j = 0,
        k = 0,
        num = 0;
      offer(run, cam);
      test.setFromProjectionMatrix(matrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      visibility.update(cam);
      for (const n of w.nuts) {
        const spur = spurs[n.id];
        if (brush && spur) moveShoot(spur, brush);
        sphere.center.copy(n.fruit);
        const distance = sphere.center.distanceToSquared(cam.position);
        if (n.taken || distance > 1600 || !test.intersectsSphere(sphere)) continue;
        poseAcorn(dummy, n, t);
        if (spur?.bend) {
          dummy.position.add(spur.bend.shift);
          dummy.updateMatrix();
        }
        const tone = tones[n.id % tones.length];
        if (distance < 100) {
          for (const o of nutParts) o.setMatrixAt(j, dummy.matrix);
          body.setColorAt(j, tone);
          crown.setColorAt(j, tones[(n.id + 1) % tones.length]);
          j++;
        } else {
          farBody.setMatrixAt(k, dummy.matrix);
          farBody.setColorAt(k, tone);
          farCap.setColorAt(k, tones[(n.id + 1) % tones.length]);
          farCap.setMatrixAt(k++, dummy.matrix);
        }
        if (!n.stem && distance < 225) {
          dummy.position.set(n.x, n.floor + 0.006, n.z);
          dummy.scale.set(0.46 * n.size, 0.44 * n.size, 1);
          dummy.quaternion.setFromUnitVectors(z, n.normal);
          dummy.updateMatrix();
          shadows.setMatrixAt(num++, dummy.matrix);
        }
      }
      shadows.count = num;
      shadows.instanceMatrix.needsUpdate = true;
      for (const obj of [farBody, farCap]) {
        obj.count = k;
        obj.instanceMatrix.needsUpdate = true;
      }
      if (squirrel && run.carried && run.dig < 0.81) {
        // Keep one acorn between the incisors. The forepaws take it as
        // the animal lowers its chin to push the food into a hollow.
        const [left, right] = squirrel.object.userData.forearms;
        betweenPaws.lerpVectors(left.palm, right.palm, 0.5);
        dummy.position.copy(squirrel.mouth).lerp(betweenPaws, smooth(0.29, 0.64, run.dig));
        dummy.quaternion
          .setFromRotationMatrix(squirrel.cranium)
          .premultiply(squirrel.object.quaternion)
          .multiply(carried);
        const take = run.carried === 1 ? smooth(1, 0.79, run.p.reach) : 1;
        dummy.scale.setScalar(0.52 * take * smooth(0.81, 0.55, run.dig));
        dummy.updateMatrix();
        for (const o of nutParts) o.setMatrixAt(j, dummy.matrix);
        body.setColorAt(j, white);
        crown.setColorAt(j, white);
        j++;
      }
      for (const c of w.caches) {
        if (!c.count || flat(c, cam.position) > 24) continue;
        for (let i = 0; i < c.count; i++) {
          const side = i === 0 ? -0.1 : i === 1 ? 0.108 : 0.02;
          part(
            body,
            c.x + 0.033 * sin(c.a) + side * cos(c.a),
            c.y + (i === 2 ? 0.059 : -0.137),
            c.z - 0.033 * cos(c.a) + side * sin(c.a),
            0.52,
            Math.PI - c.a,
            0.61 * sin(i * 3 + 0.4),
            0.79,
            0.77,
            0.79,
            j
          );
          crown.setMatrixAt(j, dummy.matrix);
          twig.setMatrixAt(j, dummy.matrix);
          body.setColorAt(j, white);
          crown.setColorAt(j, white);
          j++;
        }
      }
      for (const obj of [body, crown, farBody, farCap]) obj.instanceColor.needsUpdate = true;
      for (const obj of nutParts) {
        obj.count = j;
        obj.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const o of held) {
        o.removeFromParent();
        o.dispose();
      }
      sky.removeFromParent();
      key.removeFromParent();
      for (const t of [shellMap, capMap, darkMap, leaf, wood]) t.dispose();
    },
  };
}
