import * as THREE from 'three';
import { sandTint } from './beach.js';
import { noise } from './math.js';
import { groundHeight } from './terrain.js';

/** Sand grains thrown up by landing, digging and scuttling. */
function makeSpray(scene, max = 500) {
  const position = new Float32Array(max * 3), alpha = new Float32Array(max), size = new Float32Array(max);
  const velocity = new Float32Array(max * 3), life = new Float32Array(max);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  geometry.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { scale: { value: 600 } },
    vertexShader: /* glsl */`
      uniform float scale;
      attribute float alpha, size;
      varying float vAlpha;
      void main() {
        vAlpha = alpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * scale / max(0.1, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5 || vAlpha <= 0.0) discard;
        gl_FragColor = vec4(vec3(0.62, 0.47, 0.29), vAlpha * smoothstep(0.5, 0.25, d));
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
  let next = 0;

  return {
    material,
    burst(at, count, spread, power) {
      for (let n = 0; n < count; n++) {
        const i = next++ % max;
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
        position.set([at.x + Math.cos(a) * r, groundHeight(at.x, at.z) + 0.02, at.z + Math.sin(a) * r], i * 3);
        const out = (0.2 + Math.random() * 0.8) * power;
        velocity.set([Math.cos(a) * out * 0.7, (0.4 + Math.random()) * power, Math.sin(a) * out * 0.7], i * 3);
        life[i] = 0.5 + Math.random() * 0.6;
        size[i] = 0.018 + Math.random() * 0.03;
      }
    },
    update(dt) {
      for (let i = 0; i < max; i++) {
        if (life[i] <= 0) { alpha[i] = 0; continue; }
        life[i] -= dt;
        velocity[i * 3 + 1] -= 7 * dt;
        for (let k = 0; k < 3; k++) position[i * 3 + k] += velocity[i * 3 + k] * dt;
        if (position[i * 3 + 1] < groundHeight(position[i * 3], position[i * 3 + 2])) life[i] = 0;
        alpha[i] = Math.max(0, Math.min(1, life[i] * 3));
      }
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.alpha.needsUpdate = true;
      geometry.attributes.size.needsUpdate = true;
    },
  };
}

/** Little pin-pricks left in the sand by each leg tip; they fade over a few seconds. */
function makeTracks(scene, max = 320) {
  const geometry = new THREE.PlaneGeometry(0.13, 0.13);
  geometry.rotateX(-Math.PI / 2);
  const born = new THREE.InstancedBufferAttribute(new Float32Array(max).fill(-100), 1);
  geometry.setAttribute('born', born);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    uniforms: { time: { value: 0 } },
    vertexShader: /* glsl */`
      attribute float born;
      uniform float time;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        vUv = uv;
        vFade = 1.0 - smoothstep(2.0, 11.0, time - born);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      varying float vFade;
      void main() {
        float d = length((vUv - 0.5) * vec2(2.0, 2.6));
        float a = (1.0 - smoothstep(0.25, 1.0, d)) * vFade * 0.42;
        if (a < 0.005) discard;
        gl_FragColor = vec4(0.09, 0.055, 0.025, a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, max);
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < max; i++) mesh.setMatrixAt(i, dummy.matrix);
  scene.add(mesh);
  let next = 0, now = 0;
  return {
    add(at, heading) {
      const i = next++ % max;
      dummy.position.set(at.x, groundHeight(at.x, at.z) + 0.006, at.z);
      dummy.rotation.y = heading;
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      born.setX(i, now);
      mesh.instanceMatrix.needsUpdate = true;
      born.needsUpdate = true;
    },
    update(time) {
      now = time;
      material.uniforms.time.value = time;
    },
  };
}

function makeBubbles(scene, max = 40) {
  const geometry = new THREE.SphereGeometry(1, 14, 10);
  const material = new THREE.MeshStandardMaterial({
    color: '#eef8ff', metalness: 0.6, roughness: 0.04, transparent: true, opacity: 0.45,
    depthWrite: false, envMapIntensity: 1.6,
  });
  const pool = Array.from({ length: max }, () => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, age: 0, life: 0, size: 0, phase: 0 };
  });
  let next = 0;
  return {
    emit(at) {
      const bubble = pool[next++ % max];
      bubble.mesh.position.copy(at);
      bubble.mesh.position.x += (Math.random() - 0.5) * 0.09;
      bubble.age = 0;
      bubble.life = 0.9 + Math.random() * 1.6;
      bubble.size = 0.012 + Math.random() * 0.024;
      bubble.phase = Math.random() * 6;
      bubble.mesh.visible = true;
    },
    update(dt) {
      for (const bubble of pool) {
        if (!bubble.mesh.visible) continue;
        bubble.age += dt;
        if (bubble.age > bubble.life) { bubble.mesh.visible = false; continue; }
        // Foam clings and swells at the mouth before drifting up.
        bubble.mesh.position.y += dt * Math.min(0.28, bubble.age * 0.22);
        bubble.mesh.position.x += Math.sin(bubble.age * 5 + bubble.phase) * dt * 0.035;
        bubble.mesh.scale.setScalar(bubble.size * Math.min(1, bubble.age * 4));
      }
    },
  };
}

function makeMarker(scene) {
  const material = new THREE.MeshBasicMaterial({ color: '#fff6df', transparent: true, depthWrite: false, opacity: 0 });
  const geometry = new THREE.RingGeometry(0.82, 1, 48);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false;
  scene.add(mesh);
  let age = 1;
  return {
    show(at) {
      mesh.position.set(at.x, groundHeight(at.x, at.z) + 0.035, at.z);
      age = 0;
    },
    update(dt) {
      age += dt / 0.8;
      mesh.visible = age < 1;
      mesh.scale.setScalar(0.12 + age * 0.28);
      material.opacity = Math.max(0, 0.85 * (1 - age));
    },
  };
}

/**
 * A collar of loose sand that heaps up around a digging crab. It shares the beach's
 * material and texture coordinates, so only its shape and damp colour set it apart.
 */
function makeMound(scene, sandMaterial) {
  const geometry = new THREE.RingGeometry(0.7, 1.9, 140, 18);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position, uv = geometry.attributes.uv;
  const local = Float32Array.from(position.array);
  const color = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  geometry.setAttribute('color', color);
  const heights = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const x = local[i * 3], z = local[i * 3 + 2];
    const ridge = Math.sin(Math.PI * Math.min(1, Math.max(0, (Math.hypot(x, z) - 0.7) / 1.2))) ** 1.5;
    const clumps = Math.max(0, noise(x * 8, 3, z * 8) - 0.45);
    heights[i] = ridge * (0.05 + 0.22 * noise(x * 2.7, 0, z * 2.7) + 0.2 * clumps);
  }
  const mesh = new THREE.Mesh(geometry, sandMaterial);
  mesh.receiveShadow = mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);
  let shaped = '';
  return {
    set(at, amount) {
      mesh.visible = amount > 0.02;
      const key = `${at.x.toFixed(3)} ${at.z.toFixed(3)} ${amount.toFixed(3)}`;
      if (!mesh.visible || key === shaped) return;
      shaped = key;
      for (let i = 0; i < position.count; i++) {
        const x = at.x + local[i * 3], z = at.z + local[i * 3 + 2];
        position.setXYZ(i, x, groundHeight(x, z) + heights[i] * amount - 0.006, z);
        // Same mapping as the 80 x 80 beach plane.
        uv.setXY(i, (x + 40) / 80, (40 - z) / 80);
        const damp = 1 - Math.min(0.2, heights[i] * amount * 1.1);
        const [r, g, b] = sandTint(x, z);
        color.setXYZ(i, r * damp, g * damp, b * damp);
      }
      position.needsUpdate = uv.needsUpdate = color.needsUpdate = true;
      geometry.computeVertexNormals();
    },
  };
}

const morselGeometry = (() => {
  const geometry = new THREE.SphereGeometry(1, 28, 20);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const flesh = new THREE.Color('#e0795a'), fat = new THREE.Color('#f3d3bb'), color = new THREE.Color();
  const p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const lumps = 0.75 + 0.55 * noise(p.x * 2.4, p.y * 2.4, p.z * 2.4);
    position.setXYZ(i, p.x * lumps * 1.25, p.y * lumps * 0.75, p.z * lumps);
    color.copy(flesh).lerp(fat, Math.max(0, Math.sin(p.x * 9 + noise(p.y * 3, p.z * 3) * 3)) ** 3);
    colors.set([color.r, color.g, color.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
})();
const morselMaterial = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.35, clearcoat: 0.6 });

export const MORSEL_SIZE = 0.095;

export function makeMorsel(scene) {
  const mesh = new THREE.Mesh(morselGeometry, morselMaterial);
  mesh.scale.setScalar(MORSEL_SIZE);
  mesh.rotation.y = Math.random() * 6.3;
  mesh.castShadow = true;
  scene.add(mesh);
  return mesh;
}

export function createEffects(scene, sandMaterial) {
  const spray = makeSpray(scene);
  const tracks = makeTracks(scene);
  const bubbles = makeBubbles(scene);
  const marker = makeMarker(scene);
  const mound = makeMound(scene, sandMaterial);
  return {
    spray, tracks, bubbles, marker, mound,
    update(dt, time) {
      spray.update(dt);
      tracks.update(time);
      bubbles.update(dt);
      marker.update(dt);
    },
  };
}
