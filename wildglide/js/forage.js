import * as T from '../vendor/three.module.min.js';
import { TAU, random, clamp, flat, smooth, lerp, wrap, bearing } from './math.js';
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
    gradient.addColorStop(0, '#5e2712');
    gradient.addColorStop(0.21, '#bb5d19');
    gradient.addColorStop(0.65, '#d7893d');
    gradient.addColorStop(0.89, '#efb960');
    gradient.addColorStop(1, '#b06021');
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
        gradient.addColorStop(0.43, '#54260c');
        gradient.addColorStop(0.78, rnd.pick(['#a56a39', '#915124', '#c28242']));
        gradient.addColorStop(1, '#ffb25d');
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
  }
  g.computeVertexNormals();
  return g;
}

// A broad sky reflection, narrow glint and warm transmitted edge on the shell.
// The cap uses the same lighting with a much rougher response.
function lacquer(tex, cap) {
  return new T.ShaderMaterial({
    uniforms: { albedo: { value: tex }, scales: { value: cap ? 1 : 0 } },
    vertexShader: `
      varying vec3 vN;
      varying vec3 vEye;
      varying vec2 vUV;
      void main(){
        vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.);
        vN=normalMatrix*mat3(instanceMatrix)*normal;
        vEye=-mv.xyz;
        vUV=uv;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `
      uniform sampler2D albedo;
      uniform float scales;
      varying vec3 vN;
      varying vec3 vEye;
      varying vec2 vUV;
      void main(){
        vec3 n=normalize(vN),eye=normalize(vEye);
        vec3 key=normalize(vec3(-.78,.65,.38));
        float s=max(0.,dot(n,key));
        float h=max(0.,dot(normalize(key+eye),n));
        float rim=pow(1.-clamp(dot(n,eye),0.,1.),2.7);
        vec3 base=texture2D(albedo,vUV).rgb;
        float ao=mix(1.-.72*smoothstep(.35,.68,vUV.y),.56+.48*smoothstep(.0,.51,vUV.y),scales);
        float shade=.56+1.05*s+.16*n.y;
        vec3 spec=vec3(1.,.79,.52)*(pow(h,34.)*.52+pow(h,7.)*.14);
        vec3 c=ao*(base*shade+spec*mix(1.,.14,scales));
        c+=rim*vec3(.91,.42,.065)*(.91+.42*n.y)*mix(1.,.32,scales);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
}
export function forage(w, scene, paws) {
  const dummy = new T.Object3D();
  const shellMap = shell(),
    capMap = cap();
  const glowMap = radial([
    [0, '#ffffca'],
    [0.11, '#ffd9659a'],
    [0.41, '#ffa6294a'],
    [1, '#ff890000'],
  ]);
  const darkMap = radial([
    [0, '#180b00ee'],
    [0.56, '#1c1300a0'],
    [1, '#1c110000'],
  ]);
  const varnish = lacquer(shellMap, false),
    hat = lacquer(capMap, true);
  const stem = new T.MeshLambertMaterial({ color: 0x8c5729 });
  const glow = new T.MeshBasicMaterial({
    map: glowMap,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    opacity: 0.56,
  });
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
  function instances(geo, mat, n = w.nuts.length) {
    const obj = new T.InstancedMesh(geo, mat, n);
    obj.frustumCulled = false;
    obj.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(obj);
    return obj;
  }
  const sq = new T.PlaneGeometry(1, 1);
  const amount = w.nuts.length + w.caches.length * 3;
  const body = instances(
    lathe(
      [
        [0.0002, -0.164],
        [0.031, -0.132],
        [0.084, -0.088],
        [0.111, -0.03],
        [0.118, 0.038],
        [0.112, 0.096],
        [0.08, 0.12],
        [0, 0.128],
      ],
      21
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
      21
    ),
    hat,
    amount
  );
  const twig = instances(
    new T.CylinderGeometry(0.009, 0.017, 0.091, 6).rotateZ(-0.35).translate(0.014, 0.205, 0),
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
  const farCap = instances(
    lathe(
      [
        [0.126, 0.04],
        [0.146, 0.089],
        [0.078, 0.155],
        [0, 0.178],
      ],
      8
    ),
    hat
  );
  const test = new T.Frustum(),
    matrix = new T.Matrix4(),
    sphere = new T.Sphere(new T.Vector3(), 1);
  const glows = instances(sq, glow),
    shadows = instances(sq, dark);
  const nutParts = [body, crown, twig];
  // The held acorn shares the world meshes, but follows the independent
  // forepaw projection. It stays between the claws as the camera looks around.
  const stalk = new T.MeshBasicMaterial({ color: 0x79502e });
  const held = nutParts.map((part, i) => {
    const o = new T.InstancedMesh(part.geometry, i === 2 ? stalk : part.material, 1);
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
  const dots = new Float32Array(w.nuts.length * 3);
  const sparks = new T.BufferGeometry();
  sparks.setAttribute('position', new T.BufferAttribute(dots, 3));
  const flecks = new T.Points(
    sparks,
    new T.PointsMaterial({
      color: 0xffe399,
      size: 0.087,
      map: glowMap,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    })
  );
  flecks.frustumCulled = false;
  group.add(flecks);
  return {
    pose,
    update(run, cam, t) {
      let j = 0,
        k = 0,
        num = 0;
      offer(run, cam);
      test.setFromProjectionMatrix(matrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      for (const n of w.nuts) {
        sphere.center.set(n.x, n.y + 0.16, n.z);
        const distance = sphere.center.distanceToSquared(cam.position);
        if (n.taken || distance > 676 || !test.intersectsSphere(sphere)) continue;
        if (distance < 64) {
          part(body, n.x, n.y + 0.164, n.z, 0, n.id * 14, 0.26 * cos(7 * n.id), 1, 1, 1, j);
          crown.setMatrixAt(j, dummy.matrix);
          twig.setMatrixAt(j, dummy.matrix);
          j++;
        } else {
          part(farBody, n.x, n.y + 0.164, n.z, 0, n.id * 14, 0.26 * cos(7 * n.id), 1, 1, 1, k);
          farCap.setMatrixAt(k++, dummy.matrix);
        }
        part(shadows, n.x, n.y + 0.019, n.z, -Math.PI / 2, 0, 0, 0.49, 0.43, 1, num);
        dummy.position.set(n.x, n.y + 0.173, n.z);
        dummy.quaternion.copy(cam.quaternion);
        const d = cam.position.distanceTo(dummy.position);
        dummy.position.lerp(cam.position, -0.145 / Math.max(0.25, d));
        dummy.scale.setScalar((0.75 + 0.12 * sin(t * 3.1 + n.id)) * clamp(0.11 * d, 0.89, 2.0));
        dummy.updateMatrix();
        glows.setMatrixAt(num, dummy.matrix);
        dots[num * 3] = n.x + 0.19 * cos(t * 2 + n.id);
        dots[num * 3 + 1] = n.y + 0.31 + ((t * 0.79 + n.id * 0.641) % 1) * 0.52;
        dots[num * 3 + 2] = n.z + 0.1 * sin(t * 1.6 + n.id);
        num++;
      }
      sparks.setDrawRange(0, num);
      sparks.attributes.position.needsUpdate = true;
      for (const obj of [glows, shadows]) {
        obj.count = num;
        obj.instanceMatrix.needsUpdate = true;
      }
      for (const obj of [farBody, farCap]) {
        obj.count = k;
        obj.instanceMatrix.needsUpdate = true;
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
          j++;
        }
      }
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
      for (const t of [stalk, shellMap, capMap, glowMap, darkMap]) t.dispose();
    },
  };
}
