// Simplify the raw sculpt, bake occlusion/paint on the result, and pack it all into one compact GLB.
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { MeshoptSimplifier as S, MeshoptEncoder as E } from 'meshoptimizer';
import { Document, NodeIO, Primitive } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
await S.ready;
await E.ready;
const [dir, out] = process.argv.slice(2),
  bin = `${dir}/crab`;
// allowed surface deviation in cm, and how strongly shading (normals) is protected
const ERR = {
  carapace: [0.0013, 0.8],
  sternum: [0.0045, 0.4],
  base: [0.0035, 0.4],
  merus: [0.0022, 0.5],
  carpus: [0.0022, 0.5],
  propodus: [0.002, 0.5],
  dactylus: [0.0014, 0.45],
  palm: [0.0016, 0.7],
  dactyl: [0.0014, 0.6],
  eyestalk: [0.002, 0.4],
  cornea: [0.0007, 0.8],
  maxilliped: [0.0022, 0.4],
  palp: [0.002, 0.3],
  antbase: [0.0015, 0.3],
  antennule: [0.0015, 0.3],
};
const names = readdirSync(dir)
  .filter(f => f.endsWith('.raw'))
  .map(f => f.slice(0, -4));
let tv = 0,
  tt = 0;
for (const n of names) {
  const b = readFileSync(`${dir}/${n}.raw`),
    ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length),
    [nv, ni] = new Uint32Array(ab, 0, 2);
  const p = new Float32Array(ab, 8, nv * 3),
    nn = new Float32Array(ab, 8 + nv * 12, nv * 3),
    idx = new Uint32Array(ab, 8 + nv * 24, ni);
  const key = Object.keys(ERR).find(k => n.endsWith(k)),
    [err, w] = ERR[key];
  const [si] = S.simplifyWithAttributes(idx, p, 3, nn, 3, [w, w, w], null, 300, err, ['ErrorAbsolute', 'LockBorder']);
  const oi = new Uint32Array(si);
  const [remap, cnt] = E.reorderMesh(oi, true, true);
  const P = new Float32Array(cnt * 3),
    N = new Float32Array(cnt * 3);
  for (let i = 0; i < nv; i++) {
    const r = remap[i];
    if (r === 0xffffffff) continue;
    for (let k = 0; k < 3; k++) {
      P[r * 3 + k] = p[i * 3 + k];
      N[r * 3 + k] = nn[i * 3 + k];
    }
  }
  const o = Buffer.alloc(8 + cnt * 24 + oi.length * 4);
  o.writeUInt32LE(cnt, 0);
  o.writeUInt32LE(oi.length, 4);
  Buffer.from(P.buffer).copy(o, 8);
  Buffer.from(N.buffer).copy(o, 8 + cnt * 12);
  Buffer.from(oi.buffer, 0, oi.length * 4).copy(o, 8 + cnt * 24);
  writeFileSync(`${dir}/${n}.lod`, o);
  tv += cnt;
  tt += oi.length / 3;
  console.log(
    `${n.padEnd(16)} ${String(nv).padStart(7)} -> ${String(cnt).padStart(6)} verts ${String(oi.length / 3).padStart(7)} tris`,
  );
}
console.log('total', tv, 'verts', tt, 'tris');
execFileSync(bin, ['bake', dir], { stdio: ['ignore', 'inherit', 'inherit'] });
let coarse = 0;
const doc = new Document(),
  buf = doc.createBuffer(),
  scene = doc.createScene('crab');
for (const n of readdirSync(dir)
  .filter(f => f.endsWith('.lod'))
  .map(f => f.slice(0, -4))) {
  const b = readFileSync(`${dir}/${n}.lod`),
    ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length),
    [nv, ni] = new Uint32Array(ab, 0, 2),
    pt = new Uint8Array(readFileSync(`${dir}/${n}.paint`));
  const A = new Uint8Array(nv * 4),
    B = new Uint8Array(nv * 4);
  for (let i = 0; i < nv; i++)
    for (let k = 0; k < 4; k++) {
      A[i * 4 + k] = pt[i * 8 + k];
      B[i * 4 + k] = pt[i * 8 + 4 + k];
    }
  const acc = (t, a, norm = false) => doc.createAccessor().setType(t).setArray(a).setNormalized(norm).setBuffer(buf);
  const pr = doc
    .createPrimitive()
    .setAttribute('POSITION', acc('VEC3', new Float32Array(ab.slice(8, 8 + nv * 12))))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array(ab.slice(8 + nv * 12, 8 + nv * 24))))
    .setAttribute('_PAINT', acc('VEC4', A, true))
    .setAttribute('_TONE', acc('VEC4', B, true))
    .setIndices(
      acc(
        'SCALAR',
        nv < 65535 ? new Uint16Array(new Uint32Array(ab, 8 + nv * 24, ni)) : new Uint32Array(ab, 8 + nv * 24, ni),
      ),
    );
  const mesh = doc.createMesh(n).addPrimitive(pr);
  scene.addChild(doc.createNode(n).setMesh(mesh));
  {
    const full = new Uint32Array(ab, 8 + nv * 24, ni),
      P3 = new Float32Array(ab.slice(8, 8 + nv * 12)),
      N3 = new Float32Array(ab.slice(8 + nv * 12, 8 + nv * 24)),
      want = Math.max(180, Math.round((ni * 0.2) / 3) * 3);
    const [lo] = S.simplifyWithAttributes(full, P3, 3, N3, 3, [0.12, 0.12, 0.12], null, want, 0.03, ['ErrorAbsolute']);
    const li = new Uint32Array(lo);
    coarse += li.length / 3;
    const p2 = doc.createPrimitive();
    for (const k of pr.listSemantics()) p2.setAttribute(k, pr.getAttribute(k));
    p2.setIndices(acc('SCALAR', nv < 65535 ? new Uint16Array(li) : li));
    mesh.addPrimitive(p2);
  }
  if (existsSync(`${dir}/${n}.hair`) && statSync(`${dir}/${n}.hair`).size) {
    const h = readFileSync(`${dir}/${n}.hair`),
      f = new Float32Array(h.buffer.slice(h.byteOffset, h.byteOffset + h.length)),
      c = f.length / 8,
      hp = new Float32Array(c * 3),
      hd = new Float32Array(c * 3),
      hx = new Uint8Array(c * 4);
    for (let i = 0; i < c; i++) {
      hp.set(f.subarray(i * 8, i * 8 + 3), i * 3);
      hd.set(f.subarray(i * 8 + 3, i * 8 + 6), i * 3);
      hx[i * 4] = Math.min(255, (f[i * 8 + 6] / 0.6) * 255);
      hx[i * 4 + 1] = f[i * 8 + 7] * 255;
    }
    scene.addChild(
      doc.createNode('hair_' + n).setMesh(
        doc.createMesh('hair_' + n).addPrimitive(
          doc
            .createPrimitive()
            .setMode(Primitive.Mode.POINTS)
            .setAttribute('POSITION', acc('VEC3', hp))
            .setAttribute('NORMAL', acc('VEC3', hd))
            .setAttribute('_HAIR', acc('VEC4', hx, true)),
        ),
      ),
    );
  }
}
{
  // carapace granules travel as points: (x, radius·20, z) plus height and paleness
  const h = readFileSync(`${dir}/granules.bin`),
    f = new Float32Array(h.buffer.slice(h.byteOffset, h.byteOffset + h.length)),
    c = f.length / 5,
    gp = new Float32Array(c * 3),
    gx = new Uint8Array(c * 4);
  for (let i = 0; i < c; i++) {
    gp.set([f[i * 5], f[i * 5 + 2] * 20, f[i * 5 + 1]], i * 3);
    gx[i * 4] = f[i * 5 + 3] * 255;
    gx[i * 4 + 1] = f[i * 5 + 4] * 255;
  }
  const acc = (t, a, norm = false) => doc.createAccessor().setType(t).setArray(a).setNormalized(norm).setBuffer(buf);
  scene.addChild(
    doc.createNode('granules').setMesh(
      doc.createMesh('granules').addPrimitive(
        doc
          .createPrimitive()
          .setMode(Primitive.Mode.POINTS)
          .setAttribute('POSITION', acc('VEC3', gp))
          .setAttribute('_HAIR', acc('VEC4', gx, true)),
      ),
    ),
  );
}
await doc.transform(
  quantize({
    quantizePosition: 14,
    quantizeNormal: 12,
    quantizeGeneric: 8,
    pattern: /^(POSITION|NORMAL)$/,
    quantizationVolume: 'mesh',
  }),
);
doc
  .createExtension(EXTMeshoptCompression)
  .setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': E });
console.log('coarse tris', coarse);
const glb = await io.writeBinary(doc);
writeFileSync(out, glb);
console.log('wrote', out, (glb.length / 1024).toFixed(0) + ' KB');
