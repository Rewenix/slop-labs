// Crab materials. The shell detail (granules, mottling, freckles, pits) is computed in the
// shader from each part's own coordinates, so it stays crisp at any zoom without textures.
import { MeshPhysicalMaterial, ShaderMaterial, Color } from 'three';

const SHELL_GLSL = /* glsl */`
float sHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
vec3 sHash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float sNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(sHash(i), sHash(i + vec3(1, 0, 0)), f.x),
        mix(sHash(i + vec3(0, 1, 0)), sHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(sHash(i + vec3(0, 0, 1)), sHash(i + vec3(1, 0, 1)), f.x),
        mix(sHash(i + vec3(0, 1, 1)), sHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
// Bumps need slopes. They are worked out from the noise itself, because screen-space
// derivatives are only known per 2x2 pixel block and turn the granules into squares.
uniform mat3 normalMatrix;

// Gradient of value noise (the value itself is sNoise).
vec3 sNoiseSlope(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  vec3 du = 6.0 * f * (1.0 - f);
  float a = sHash(i), b = sHash(i + vec3(1, 0, 0)), c = sHash(i + vec3(0, 1, 0)), d = sHash(i + vec3(1, 1, 0));
  float e = sHash(i + vec3(0, 0, 1)), g = sHash(i + vec3(1, 0, 1)), h = sHash(i + vec3(0, 1, 1)), k = sHash(i + vec3(1, 1, 1));
  float k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g;
  float k7 = -a + b + c - d + e - g - h + k;
  return du * vec3(
    b - a + k4 * u.y + k6 * u.z + k7 * u.y * u.z,
    c - a + k5 * u.z + k4 * u.x + k7 * u.z * u.x,
    e - a + k6 * u.x + k5 * u.y + k7 * u.x * u.y);
}
// Distance to the nearest jittered point in x (2x2x2 block around p), its gradient in yzw.
vec4 sCells(vec3 p) {
  vec3 base = floor(p - 0.5);
  float best = 4.0;
  vec3 to = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    vec3 g = base + vec3(float(i & 1), float((i >> 1) & 1), float((i >> 2) & 1));
    vec3 r = g + 0.5 + (sHash3(g) - 0.5) * 0.95 - p;
    float d2 = dot(r, r);
    if (d2 < best) {
      best = d2;
      to = r;
    }
  }
  float d = sqrt(best);
  return vec4(d, -to / max(d, 1e-4));
}
`;

export function createShellMaterial() {
  const material = new MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.46,
    metalness: 0,
    clearcoat: 0.55,
    clearcoatRoughness: 0.2,
    specularIntensity: 0.7,
  });

  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aPaint;
        attribute vec3 aMask;
        varying vec3 vPaint;
        varying vec3 vMask;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPaint = aPaint;
        vMask = aMask;`);

    // vMask.x = granule strength, vMask.y = speckle strength, vMask.z = roughness offset
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPaint;
        varying vec3 vMask;
        ${SHELL_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float sPixel = length(fwidth(vPaint));
        float lodBig = 1.0 - smoothstep(0.35, 0.95, sPixel * 34.0);
        float lodFine = 1.0 - smoothstep(0.35, 0.95, sPixel * 100.0);
        vec4 cell = sCells(vPaint * 34.0);
        float dome = clamp((cell.x - 0.12) / 0.44, 0.0, 1.0);
        float bump = 1.0 - dome * dome * (3.0 - 2.0 * dome);
        float patchy = smoothstep(0.22, 0.72, sNoise(vPaint * 9.0));
        // Slope of the raised granules (0.0075 high) plus a fine grain, in the part's own units.
        vec3 shellSlope = -6.0 * dome * (1.0 - dome) / 0.44 * cell.yzw * 34.0 * patchy * 0.0075 * lodBig;
        shellSlope += sNoiseSlope(vPaint * 105.0) * 105.0 * 0.0014 * lodFine;
        shellSlope *= vMask.x;
        bump *= patchy;
        float mottle = sNoise(vPaint * 4.5) * 0.65 + sNoise(vPaint * 13.0) * 0.35;
        diffuseColor.rgb *= 0.72 + 0.56 * mottle;
        float blotch = smoothstep(0.58, 0.8, sNoise(vPaint * 7.0 + 11.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.45, 0.3, 0.3), blotch * 0.7 * vMask.y);
        float freckle = (1.0 - smoothstep(0.17, 0.34, sCells(vPaint * 27.0 + 7.0).x))
          * smoothstep(0.42, 0.66, sNoise(vPaint * 11.0 + 5.0)) * lodBig;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.33, 0.17), freckle * 0.42 * vMask.y);
        float pits = smoothstep(0.7, 0.86, sNoise(vPaint * 72.0 + 2.0)) * lodFine;
        diffuseColor.rgb *= 1.0 - pits * 0.34 * vMask.y;
        diffuseColor.rgb *= 1.0 + bump * 0.32 * vMask.x * lodBig;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (sNoise(vPaint * 15.0) - 0.5) * 0.22 + vMask.z, 0.07, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 slope = normalMatrix * shellSlope;
        normal = normalize(normal - (slope - normal * dot(slope, normal)) * faceDirection);`)
      .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
        #ifdef USE_CLEARCOAT
          clearcoatNormal = normalize(mix(clearcoatNormal, normal, 0.55));
        #endif`);
  };
  material.customProgramCacheKey = () => 'crab-shell';
  return material;
}

export function createEyeMaterial() {
  return new MeshPhysicalMaterial({
    color: new Color(0x17100b),
    roughness: 0.12,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    specularIntensity: 1,
  });
}

export function createBubbleMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */`
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec3 n = normalize(vN), v = normalize(vV);
        float rim = pow(1.0 - abs(dot(n, v)), 1.6);
        float glint = pow(max(dot(n, normalize(vec3(-0.45, 0.7, 0.55))), 0.0), 40.0);
        vec3 col = mix(vec3(0.75, 0.78, 0.76), vec3(1.0), rim);
        gl_FragColor = vec4(col + glint, clamp(0.1 + rim * 0.75 + glint, 0.0, 0.95));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
