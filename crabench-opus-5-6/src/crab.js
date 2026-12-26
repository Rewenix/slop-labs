// Loads the sculpt and dresses the rig: shells, bristles, antennae, eyes.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  GLTFLoader,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshoptDecoder,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { Rig } from './rig.js';
import { BOX, eyeMaterial, pearlTexture, Pigment, shellMaterial } from './shell.js';
import { granuleMap } from './noise.js';

export async function loadParts(url, onProgress) {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url, onProgress),
    geo = {},
    hair = {};
  let granules = null;
  gltf.scene.updateMatrixWorld(true);
  const coarse = {};
  gltf.scene.traverse(o => {
    if (!o.geometry) return;
    // each part is stored twice over the same vertices: full detail, then a coarse index
    const part = o.parent?.isGroup && o.parent !== gltf.scene ? o.parent.name : o.name;
    if (part !== o.name && geo[part]) {
      coarse[part] = o.geometry.index;
      return;
    }
    // undo the size-saving quantisation so shaders can work in real centimetres
    const src = o.geometry.attributes.position,
      p = new Float32Array(src.count * 3),
      v = new Vector3();
    for (let i = 0; i < src.count; i++) {
      v.fromBufferAttribute(src, i).applyMatrix4(o.matrixWorld);
      v.toArray(p, i * 3);
    }
    if (o.name === 'granules') {
      const h = o.geometry.attributes._hair,
        n = src.count,
        P = {
          count: n,
          x: new Float32Array(n),
          z: new Float32Array(n),
          r: new Float32Array(n),
          h: new Float32Array(n),
          p: new Float32Array(n),
        };
      for (let i = 0; i < n; i++) {
        P.x[i] = p[i * 3];
        P.r[i] = p[i * 3 + 1] / 20;
        P.z[i] = p[i * 3 + 2];
        P.h[i] = h.getX(i);
        P.p[i] = h.getY(i) * 255;
      }
      granules = P;
      return;
    }
    if (o.name.startsWith('hair_')) {
      hair[o.name.slice(5)] = { p, d: o.geometry.attributes.normal, h: o.geometry.attributes._hair, n: src.count };
      return;
    }
    o.geometry.setAttribute('position', new BufferAttribute(p, 3));
    o.geometry.computeBoundingSphere();
    o.geometry.computeBoundingBox();
    geo[part] = o.geometry;
  });
  for (const k in geo) geo[k].userData.coarse = coarse[k];
  return { geo, hair, granules };
}

const KIND = { carapace: 0, limb: 1, claw: 2, under: 3, stalk: 4 };

export class Crab {
  constructor(parts, volumes, q, aniso) {
    const w = q.pearl,
      h = Math.round((w * (BOX[3] - BOX[1])) / (BOX[2] - BOX[0]));
    this.pigment = new Pigment(
      volumes,
      pearlTexture(
        granuleMap(
          parts.granules,
          w,
          h,
          BOX,
          class {
            constructor(d) {
              this.d = d;
            }
          },
        ).d,
        w,
        h,
        aniso,
      ),
    );
    const mats = {},
      get = k => (mats[k] ||= k === 'eye' ? eyeMaterial(this.pigment.u) : shellMaterial(KIND[k], this.pigment.u));
    this.materials = mats;
    this.meshes = [];
    const strand = new BufferGeometry(),
      n = 4,
      sp = [];
    for (let i = 0; i <= n; i++) sp.push(-1, i / n, 0, 1, i / n, 0);
    strand.setAttribute('position', new Float32BufferAttribute(sp, 3));
    const si = [];
    for (let i = 0; i < n; i++) si.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    strand.setIndex(si);
    const hairMat = this.hairMaterial(),
      hairGeo = {};
    this.rig = new Rig((name, kind) => {
      const g0 = parts.geo[name],
        fine = g0.index,
        lite = g0.userData.coarse || fine;
      if (q.coarse) g0.setIndex(lite);
      const m = new Mesh(g0, get(kind));
      m.name = name;
      // shadows are drawn from the coarse index
      if (!q.coarse && lite !== fine) {
        m.onBeforeShadow = () => {
          g0.index = lite;
        };
        m.onAfterShadow = () => {
          g0.index = fine;
        };
      }
      m.castShadow = m.receiveShadow = true;
      this.meshes.push(m);
      const H = parts.hair[name];
      if (H && q.hair) {
        const g = (hairGeo[name] ||= (() => {
          const x = new InstancedBufferGeometry();
          x.index = strand.index;
          x.attributes.position = strand.attributes.position;
          const d = new Float32Array(H.n * 3),
            l = new Float32Array(H.n * 2);
          for (let i = 0; i < H.n; i++) {
            d[i * 3] = H.d.getX(i);
            d[i * 3 + 1] = H.d.getY(i);
            d[i * 3 + 2] = H.d.getZ(i);
            l[i * 2] = H.h.getX(i) * 0.6;
            l[i * 2 + 1] = H.h.getY(i);
          }
          x.setAttribute('iPos', new InstancedBufferAttribute(H.p, 3));
          x.setAttribute('iDir', new InstancedBufferAttribute(d, 3));
          x.setAttribute('iLen', new InstancedBufferAttribute(l, 2));
          x.setAttribute('normal', strand.attributes.position);
          x.instanceCount = H.n;
          x.boundingSphere = parts.geo[name].boundingSphere.clone();
          x.boundingSphere.radius += 0.4;
          return x;
        })());
        const hm = new Mesh(g, hairMat);
        hm.receiveShadow = true;
        hm.name = 'setae';
        m.add(hm);
      }
      return m;
    });
    this.whips = [this.whip(2.7, 0.034, 1), this.whip(2.7, 0.034, -1)];
  }

  hairMaterial() {
    const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, side: DoubleSide }),
      u = this.pigment.u;
    m.onBeforeCompile = s => {
      s.uniforms.cA = u.cDorsal;
      s.uniforms.cB = u.cPale;
      s.uniforms.uSand = u.uSand;
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec3 iPos, iDir; attribute vec2 iLen; varying float vT;',
        )
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(iDir + vec3(0., .4, 0.));')
        .replace(
          '#include <begin_vertex>',
          `
            float t = position.y;
            vT = t;
            vec3 bend = vec3(iLen.y - .3, -.35, iLen.y * 2. - 1.) * .35;
            vec3 transformed = iPos + (iDir * t + bend * t * t) * iLen.x;
            vec3 tang = normalize(iDir + bend * 2. * t);
          `,
        )
        .replace(
          '#include <project_vertex>',
          `
            vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.);
            vec3 tv = normalize(mat3(modelViewMatrix) * tang);
            vec3 sd = normalize(cross(tv, normalize(mvPosition.xyz)));
            mvPosition.xyz += sd * position.x * .0085 * (1. - t * .88);
            gl_Position = projectionMatrix * mvPosition;
          `,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vT; uniform vec3 cA, cB; uniform float uSand;')
        .replace(
          '#include <color_fragment>',
          'diffuseColor.rgb = mix(mix(cA, cB, .15 + .75 * vT) * .9, vec3(.6, .45, .28), uSand * .6);',
        );
    };
    m.customProgramCacheKey = () => 'setae';
    return m;
  }

  // An antennal flagellum: a chain of points that trails the head and is skinned as a tapering tube.
  whip(length, radius, side) {
    const N = 14,
      R = 6,
      g = new BufferGeometry(),
      pos = new BufferAttribute(new Float32Array(N * R * 3), 3).setUsage(DynamicDrawUsage),
      nor = new BufferAttribute(new Float32Array(N * R * 3), 3).setUsage(DynamicDrawUsage),
      idx = [];
    for (let i = 0; i < N - 1; i++)
      for (let j = 0; j < R; j++) {
        const a = i * R + j,
          b = i * R + ((j + 1) % R);
        idx.push(a, b, a + R, b, b + R, a + R);
      }
    g.setAttribute('position', pos);
    g.setAttribute('normal', nor);
    g.setIndex(idx);
    const m = new Mesh(g, (this.whipMat ||= new MeshStandardMaterial({ roughness: 0.45, color: new Color(0x7a3a20) })));
    m.frustumCulled = false;
    m.castShadow = true;
    return {
      m,
      N,
      R,
      length,
      radius,
      side,
      pts: Array.from({ length: N }, () => new Vector3()),
      prev: Array.from({ length: N }, () => new Vector3()),
      fresh: true,
    };
  }
  updateWhips(dt, time) {
    const d = new Vector3(),
      r = new Vector3(),
      t = new Vector3(),
      a = new Vector3(),
      b = new Vector3(),
      want = new Vector3();
    this.whips.forEach((w, k) => {
      const j = this.rig.antennae[k].j;
      r.set(0.55, 0, 0).applyMatrix4(j.matrixWorld);
      d.set(1, 0, 0).transformDirection(j.matrixWorld);
      const s = w.length / (w.N - 1);
      if (w.fresh) {
        w.pts.forEach((p, i) => {
          p.copy(r).addScaledVector(d, i * s);
          w.prev[i].copy(p);
        });
        w.fresh = false;
      }
      const h = Math.min(dt, 1 / 30);
      w.pts[0].copy(r);
      for (let i = 1; i < w.N; i++) {
        const p = w.pts[i],
          q = w.prev[i],
          u = i / (w.N - 1);
        a.copy(p).sub(q).multiplyScalar(0.86);
        q.copy(p);
        want.copy(r).addScaledVector(d, i * s);
        want.y += Math.sin(u * 2.2) * 0.55 - u * u * 1.0; // natural droop
        want.x += Math.sin(time * 1.7 + k * 2 + u * 2) * 0.1 * u;
        want.y += Math.sin(time * 2.3 + k + u * 3) * 0.08 * u;
        p.add(a).lerp(want, 1 - Math.exp(-h * (26 - 18 * u)));
      }
      for (let it = 0; it < 3; it++)
        for (let i = 1; i < w.N; i++) {
          a.copy(w.pts[i]).sub(w.pts[i - 1]);
          const l = a.length() || 1;
          w.pts[i].copy(w.pts[i - 1]).addScaledVector(a, s / l);
        }
      const P = w.m.geometry.attributes.position,
        N = w.m.geometry.attributes.normal;
      for (let i = 0; i < w.N; i++) {
        t.copy(w.pts[Math.min(i + 1, w.N - 1)])
          .sub(w.pts[Math.max(i - 1, 0)])
          .normalize();
        a.set(0, 1, 0).cross(t).normalize();
        b.crossVectors(t, a);
        const rad = w.radius * (1 - (0.86 * i) / (w.N - 1));
        for (let q = 0; q < w.R; q++) {
          const an = (q / w.R) * 6.2832,
            c = Math.cos(an),
            e = Math.sin(an),
            o = i * w.R + q;
          N.setXYZ(o, a.x * c + b.x * e, a.y * c + b.y * e, a.z * c + b.z * e);
          P.setXYZ(
            o,
            w.pts[i].x + (a.x * c + b.x * e) * rad,
            w.pts[i].y + (a.y * c + b.y * e) * rad,
            w.pts[i].z + (a.z * c + b.z * e) * rad,
          );
        }
      }
      P.needsUpdate = N.needsUpdate = true;
    });
  }
  addTo(scene) {
    scene.add(this.rig.root, ...this.whips.map(w => w.m));
  }
}
