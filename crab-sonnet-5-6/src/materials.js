import * as THREE from 'three';

/** Shell colourings, loosely based on three real crabs. */
export const PALETTES = {
  shore: {
    dorsal: '#33401f', mottle: '#6b5a26', limb: '#4c4a22', claw: '#55491f',
    speck: '#cdbb72', accent: '#c2702a', belly: '#e2c58a', tip: '#1e130b',
  },
  rock: {
    dorsal: '#76200f', mottle: '#b4461d', limb: '#8a2a14', claw: '#9e351a',
    speck: '#eeb071', accent: '#d8752b', belly: '#ecd2a6', tip: '#140e0b',
  },
  blue: {
    dorsal: '#3b4732', mottle: '#66684a', limb: '#2a6f93', claw: '#127fb8',
    speck: '#cfdcc0', accent: '#b9553c', belly: '#e9e4d3', tip: '#a42c1c',
  },
};

const uniformName = key => 'u' + key[0].toUpperCase() + key.slice(1);

export const shellUniforms = Object.fromEntries(
  Object.entries(PALETTES.shore).map(([key, hex]) => [uniformName(key), { value: new THREE.Color(hex) }]),
);

const targets = Object.fromEntries(
  Object.entries(PALETTES.shore).map(([key, hex]) => [uniformName(key), new THREE.Color(hex)]),
);

export function setPalette(name) {
  for (const [key, hex] of Object.entries(PALETTES[name])) targets[uniformName(key)].set(hex);
}

export function updatePalette(dt) {
  const t = 1 - Math.exp(-6 * dt);
  for (const [name, uniform] of Object.entries(shellUniforms)) uniform.value.lerp(targets[name], t);
}

export const NOISE_GLSL = /* glsl */`
float shHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float shNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(shHash(i), shHash(i + vec3(1,0,0)), f.x), mix(shHash(i + vec3(0,1,0)), shHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(shHash(i + vec3(0,0,1)), shHash(i + vec3(1,0,1)), f.x), mix(shHash(i + vec3(0,1,1)), shHash(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
`;

/**
 * The crab's exoskeleton. Colour and surface grain are computed from object-space
 * position, so there are no texture seams on any part.
 *   zone = (belly, dark tip, joint accent, part: 0 carapace / 1 leg / 2 claw)
 */
export function makeShellMaterial() {
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.5,
    metalness: 0,
    clearcoat: 0.55,
    clearcoatRoughness: 0.24,
    envMapIntensity: 0.9,
  });

  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, shellUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 zone;
attribute float shade;
attribute vec3 seed;
varying vec4 vZone;
varying float vShade;
varying vec3 vShellPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vZone = zone;
vShade = shade;
vShellPos = position + seed;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uDorsal, uMottle, uLimb, uClaw, uSpeck, uAccent, uBelly, uTip;
varying vec4 vZone;
varying float vShade;
varying vec3 vShellPos;
${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 shP = vShellPos;
float shFoot = length(fwidth(shP));
float shFine = 1.0 - smoothstep(0.007, 0.026, shFoot);
float shCoarse = 1.0 - smoothstep(0.022, 0.07, shFoot);
float shMid = shNoise(shP * 11.0);
{
  float isCarapace = 1.0 - step(0.5, vZone.w);
  float isLeg = 1.0 - clamp(abs(vZone.w - 1.0), 0.0, 1.0);
  float isClaw = clamp(vZone.w - 1.0, 0.0, 1.0);
  // Markings on the carapace are mirrored left to right, as on a real crab.
  vec3 mp = mix(shP, vec3(abs(shP.x), shP.y, shP.z), isCarapace);
  float big = shNoise(mp * 4.1) * 0.65 + shNoise(mp * 9.3) * 0.35;
  vec3 base = uDorsal;
  base = mix(base, uLimb, isLeg);
  base = mix(base, uClaw, isClaw);
  base = mix(base, uMottle, smoothstep(0.42, 0.66, big + (shMid - 0.5) * 0.3));
  base *= 0.76 + 0.5 * shNoise(mp * 2.3 + 5.0);
  float speck = smoothstep(0.7, 0.86, shNoise(shP * 29.0)) * mix(0.25, 1.0, shCoarse);
  base = mix(base, uSpeck, speck * 0.5 * smoothstep(0.3, 0.7, shNoise(mp * 3.0 + 9.0)));
  float pit = smoothstep(0.7, 0.88, shNoise(shP * 46.0 + 7.3)) * shFine;
  base = mix(base, base * 0.3, pit * 0.65);
  // Pale freckles along the leg bands.
  float band = smoothstep(0.62, 0.8, shNoise(vec3(shP.x * 9.0, shP.y * 3.0, shP.z * 3.0)));
  base = mix(base, uSpeck, band * 0.28 * isLeg);
  base = mix(base, uAccent, clamp(vZone.z * (0.55 + 0.9 * shMid), 0.0, 1.0));
  vec3 belly = uBelly * (0.82 + 0.3 * big);
  belly = mix(belly, uAccent, smoothstep(0.55, 0.8, shMid) * 0.3);
  float under = clamp(vZone.x + (big - 0.5) * 2.0 * vZone.x * (1.0 - vZone.x), 0.0, 1.0);
  base = mix(base, belly, under);
  base = mix(base, uTip, clamp(vZone.y + (shMid - 0.5) * 0.5 * vZone.y, 0.0, 1.0));
  diffuseColor.rgb = base * vShade;
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor *= 0.72 + 0.56 * shNoise(vShellPos * 7.0 + 3.0);
roughnessFactor *= 1.0 - 0.3 * vZone.y;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float granule = shNoise(shP * 23.0);
  float height = granule * granule * granule * 0.012 * shCoarse + shNoise(shP * 57.0) * 0.0035 * shFine;
  height *= 1.0 - 0.75 * vZone.y;
  vec3 sigmaX = dFdx(-vViewPosition);
  vec3 sigmaY = dFdy(-vViewPosition);
  vec3 r1 = cross(sigmaY, normal);
  vec3 r2 = cross(normal, sigmaX);
  float det = dot(sigmaX, r1) * faceDirection;
  vec3 grad = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
  normal = normalize(abs(det) * normal - grad);
}`)
      .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
#ifdef USE_CLEARCOAT
  clearcoatNormal = normalize(mix(clearcoatNormal, normal, 0.55));
#endif`);
  };
  material.customProgramCacheKey = () => 'crab-shell';
  return material;
}

/** Adds procedural speckle, and optionally bumps, to a standard material. */
export function addGrain(material, { key, frequency, bump = 0, contrast = 0.5 }) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrainPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrainPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGrainPos;\n${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 grainP = vGrainPos * ${frequency.toFixed(1)};
float grainFade = 1.0 - smoothstep(0.25, 0.9, length(fwidth(grainP)));
float grain = shNoise(grainP) * 0.65 + shNoise(grainP * 2.7) * 0.35 * grainFade;
diffuseColor.rgb *= 1.0 + (grain - 0.5) * ${contrast.toFixed(2)} * 2.0;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float height = grain * ${bump.toFixed(4)} * grainFade;
  vec3 sigmaX = dFdx(-vViewPosition);
  vec3 sigmaY = dFdy(-vViewPosition);
  vec3 r1 = cross(sigmaY, normal);
  vec3 r2 = cross(normal, sigmaX);
  float det = dot(sigmaX, r1) * faceDirection;
  normal = normalize(abs(det) * normal - sign(det) * (dFdx(height) * r1 + dFdy(height) * r2));
}`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

export const eyeMaterial = addGrain(new THREE.MeshPhysicalMaterial({
  color: '#2a1d0f', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6,
}), { key: 'crab-eye', frequency: 90, contrast: 0.95 });

export const hairMaterial = new THREE.MeshStandardMaterial({
  color: '#a58a58', roughness: 0.75, side: THREE.DoubleSide,
});
