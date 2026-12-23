// The snack: a peeled shrimp tail, curled, with banded pink flesh and a tail fan.

import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshPhysicalMaterial, DoubleSide } from '../vendor/three.js';
import { TAU, lerp, noise, smooth } from './math.js';

function shrimpGeometry() {
  const nu = 28, nv = 72, position = [], color = [], index = [];
  const pale = new Color(0xf0c3a4), pink = new Color(0xdd6b43), c = new Color();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const t = j / nv, a = (i / nu) * TAU;
    const bend = lerp(-1.2, 1.75, t), R = 0.105;
    const cap = Math.sqrt(Math.max(0, 1 - Math.max(0, (0.1 - t) / 0.1, (t - 0.96) / 0.04) ** 2)); // rounded ends
    const ring = Math.abs(Math.sin(t * Math.PI * 6)) ** 0.35;
    const r = lerp(0.058, 0.02, t ** 1.4) * cap * (0.93 + 0.07 * ring);
    const out = R + Math.cos(a) * r * 1.12;
    position.push(Math.sin(bend) * out, Math.cos(bend) * out - 0.04, Math.sin(a) * r * 0.92);
    const stripe = smooth(0.55, 0.05, ring) * 0.6 + 0.45 * smooth(0.1, 1, Math.cos(a) + 0.5 * noise(t * 30, a * 2, 3));
    c.copy(pale).lerp(pink, Math.min(1, stripe + 0.3 * smooth(0.8, 1, t)));
    color.push(c.r, c.g, c.b);
    if (j < nv && i < nu) {
      const q = j * (nu + 1) + i;
      index.push(q, q + nu + 1, q + 1, q + 1, q + nu + 1, q + nu + 2);
    }
  }
  // Tail fan: five separate rounded blades, darker towards their fringed ends.
  const tip = [Math.sin(1.72) * 0.105, Math.cos(1.72) * 0.105 - 0.04, 0];
  const deep = new Color(0x9c3a24);
  for (let b = -2; b <= 2; b++) {
    const base = position.length / 3, spread = b * 0.34, reach = b ? 0.092 : 0.075;
    for (let j = 0; j <= 10; j++) for (let i = 0; i <= 4; i++) {
      const f = j / 10, k = i / 2 - 1;
      const w = (b ? 0.0175 : 0.012) * (f < 0.62 ? lerp(0.32, 1, smooth(0, 0.62, f)) : Math.sqrt(1 - ((f - 0.62) / 0.385) ** 2)) * k;
      const len = reach * f;
      const along = Math.cos(spread) * len - Math.sin(spread) * w, side = Math.sin(spread) * len + Math.cos(spread) * w;
      position.push(tip[0] - along * 0.5, tip[1] - along * 0.86 + 0.006 * (1 - k * k) + 0.012 * f * f + Math.abs(b) * 0.002, side);
      c.copy(pale).lerp(pink, 0.35 + 0.5 * f).lerp(deep, 0.75 * smooth(0.55, 1, f) + 0.2 * (1 - Math.abs(k)));
      color.push(c.r, c.g, c.b);
      if (j < 10 && i < 4) {
        const q = base + j * 5 + i;
        index.push(q, q + 5, q + 1, q + 1, q + 5, q + 6);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

let shared;

export function makeSnack() {
  shared ??= {
    geometry: shrimpGeometry(),
    material: new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.2, side: DoubleSide }),
  };
  const mesh = new Mesh(shared.geometry, shared.material);
  mesh.castShadow = mesh.receiveShadow = true;
  const group = new Group();
  group.add(mesh);
  mesh.scale.setScalar(1.35);
  mesh.rotation.x = Math.PI / 2; // lies on its side
  return group;
}
