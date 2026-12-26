// How the crab's exoskeleton looks: pigment, granules, wet film, thin-shell glow, clinging sand.
import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MeshPhysicalMaterial,
  SRGBColorSpace,
} from 'three';

// Shore crabs are green after a moult and redden as the shell ages in the light.
const MORPHS = [
  // freshly moulted, mid-cycle, long past its moult
  {
    deep: '#26230f',
    mid: '#635c28',
    pale: '#d2c998',
    belly: '#b9a85c',
    joint: '#cf8748',
    finger: '#4d4650',
    tip: '#efe3d0',
    dorsal: '#474320',
  },
  {
    deep: '#33200f',
    mid: '#a05a1c',
    pale: '#ecca8c',
    belly: '#dd9440',
    joint: '#ec8a45',
    finger: '#6d4637',
    tip: '#f3dcc0',
    dorsal: '#74431a',
  },
  {
    deep: '#3a100b',
    mid: '#a62d14',
    pale: '#f0b795',
    belly: '#d95a2a',
    joint: '#f07b40',
    finger: '#5f2430',
    tip: '#f6dccb',
    dorsal: '#6f1c10',
  },
].map(m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, new Color().setStyle(v, SRGBColorSpace)])));

export const BOX = [-4.6, -3.4, 4.6, 3.4]; // the part of the back covered by the granule map (x0, z0, x1, z1)

export function pearlTexture(data, w, h, aniso) {
  const t = new DataTexture(data, w, h);
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

const PARS = /* glsl */ `
  varying vec3 vObj, vObjN, vWPos;
  varying vec4 vPaintI, vToneI;
  varying mat3 vToView;
  vec4 vPaint, vTone;
  uniform highp sampler3D tBump, tCloud;
  uniform sampler2D tPearl, tGrain, tGrainN;
  uniform float uWet, uSand, uShade;
  uniform vec4 uBox;
  uniform mat4 uBody;
  uniform vec3 cDeep, cMid, cPale, cBelly, cJoint, cFinger, cTip, cDorsal;
  float gAO, gCav, gThin, gCoat, gCoatR, gRough;
  vec3 gN, gNc;
  // slope is an object-space gradient; push the normal downhill
  vec3 tilt(vec3 n, vec3 slope){
    return normalize(n - (slope - n * dot(slope, n)));
  }
`;

const SKIN = /* glsl */ `
  {
    vPaint = clamp(vPaintI, 0., 1.);
    vTone = clamp(vToneI, 0., 1.); // interpolants overshoot at multisampled edges
    vec3 P = vObj, N = normalize(vObjN);
    float up = N.y;
    vec4 A = texture(tCloud, P * .105 + .31), B = texture(tCloud, P * .37 + .73), C = texture(tCloud, P * 1.35);
    float mott = A.r * .62 + B.g * .38, fine = C.a;
    vec3 slope = vec3(0.);
    float cav = 0., pearl = 0.;
    vec3 col;
    gRough = .46;
    gCoat = 1.;
    gThin = vPaint.y;
  #if KIND == 0 // carapace, seen from above through the granule map
    vec3 Q = vec3(abs(P.x) + (A.g - .5) * .9, P.y, P.z);
    vec4 S = texture(tCloud, Q * .16 + .11);
    vec2 uv = (P.xz - uBox.xy) / (uBox.zw - uBox.xy);
    vec4 g = texture(tPearl, uv);
    float topw = smoothstep(.12, .45, up);
    vec4 fb = texture(tBump, P * 1.02);
    slope += vec3(g.r - .5, 0., g.g - .5) * 4.6 * topw + (fb.rgb - .5) * 1.1 * (1. - topw) * smoothstep(-.9, .0, up);
    pearl = g.a * topw;
    cav = mix(fb.a * .7, g.b, topw);
    float groove = vTone.z, lobe = vTone.y;
    float dark = smoothstep(.40, .66, S.g * .55 + mott * .45 + groove * .20 - lobe * .10 + .05 * smoothstep(1., -2., P.z));
    col = mix(cMid, cDeep, dark * .86);
    col = mix(col, cBelly, smoothstep(.52, .74, S.r) * .50 * (1. - groove)); // tawny blotches
    col = mix(col, cDeep * .75, smoothstep(.55, .95, B.b) * .55 * smoothstep(.2, -1.4, P.z)); // dark freckles towards the rear
    col = mix(col, cMid * 1.18 + .012, lobe * .22);
    col = mix(col, mix(cPale, cBelly, .38), pearl * (.34 + .46 * smoothstep(.35, .7, S.g))); // granule tips are pale
    col *= mix(1., .62, (1. - smoothstep(0., .35, cav)) * topw * .8);
    col = mix(col, mix(cPale, cJoint, .30), vPaint.z * (.55 + .4 * fine) * smoothstep(-.6, .1, up));
    vec4 fg = texture(tBump, P * 2.1);
    vec3 under = mix(cBelly * .92, cMid, smoothstep(.38, .62, mott + .22 * smoothstep(-.9, .35, P.y) + .10 * (B.r - .5)) * .85); // the face darkens towards the brow
    under = mix(under, cDeep, smoothstep(.55, .80, B.g + .12 * P.y) * .50);
    under = mix(under, cPale, smoothstep(.45, .95, B.b) * .30 + fg.a * .14);
    under *= mix(.80, 1.06, fg.a);
    slope += (fg.rgb - .5) * 1.5 * vPaint.w;
    cav = mix(cav, .35 + .65 * fg.a, vPaint.w * .8);
    col = mix(col, under, vPaint.w * .92);
    gRough = mix(.50, .40, cav);
  #elif KIND == 1 // walking legs and arms
    vec4 fb = texture(tBump, P * 1.18), f2 = texture(tBump, P * 2.9 + .4);
    float rough = smoothstep(-.2, .9, up);
    slope += (fb.rgb - .5) * mix(.55, 1.7, rough) + (f2.rgb - .5) * .55;
    cav = mix(.55, fb.a, .8 * rough + .2) ;
    float streak = texture(tCloud, vec3(P.x * .09, P.y * .55, P.z * .55) + .17).r; // pigment runs along the limb
    float d = up * .55 + (mott - .5) * 1.5 + (streak - .5) * 1.3;
    col = mix(cBelly, cMid, smoothstep(-.52, .12, d));
    col = mix(col, cDorsal, smoothstep(.10, .62, d) * .85);
    col = mix(col, cDeep, smoothstep(.60, .82, B.g + .16 * up) * .55);
    col = mix(col, cPale, smoothstep(.30, .8, fb.a) * rough * .22 + smoothstep(.45, .9, B.b) * .42 * smoothstep(-.3, .4, up));
    col = mix(col, cJoint, vPaint.z * .88);
    col = mix(col, cPale, smoothstep(.75, 1., vPaint.z) * .35);
    col = mix(col, mix(cTip, cDeep, .72), vPaint.w * .92);
    gRough = mix(.44, .30, vPaint.w);
  #elif KIND == 2 // claws: smooth, richly coloured, dusky fingers with ivory tips and teeth
    vec4 fb = texture(tBump, P * .92), f2 = texture(tBump, P * 3.1 + .2);
    float ridge = smoothstep(.45, .95, up);
    slope += (fb.rgb - .5) * mix(.32, 1.5, ridge) + (f2.rgb - .5) * .42;
    cav = mix(.75, fb.a, ridge * .8);
    float d = up * .50 + (mott - .5) * 1.7;
    col = mix(cBelly, cMid, smoothstep(-.60, .10, d));
    col = mix(col, cDorsal, smoothstep(.22, .85, d) * .70);
    col = mix(col, cDeep, smoothstep(.62, .84, B.g + .12 * up) * .40);
    col = mix(col, cPale, smoothstep(.62, .98, B.b) * .26 + ridge * smoothstep(.3, .8, fb.a) * .22);
    {
      vec4 po = texture(tCloud, P * .83 + .5), pq = texture(tCloud, P * 2.1);
      col *= 1. - .34 * smoothstep(.55, .95, po.b) - .16 * smoothstep(.6, .95, pq.b);
      col *= .90 + .24 * smoothstep(.35, .65, pq.r);
      slope += vec3(pq.r - .5, pq.g - .5, po.r - .5) * .55;
    }
    col = mix(col, mix(cFinger, cMid, .16 + .5 * smoothstep(.40, .70, A.g)), vPaint.w * .84);
    col = mix(col, mix(cTip, cJoint, .22) * mix(.62, .92, fine), smoothstep(.30, .95, vPaint.z) * .92);
    gRough = mix(.40, .32, vPaint.z);
  #elif KIND == 3 // belly plates and mouthparts
    vec4 fb = texture(tBump, P * 1.5);
    slope += (fb.rgb - .5) * .8;
    cav = .5 + .5 * fb.a;
    col = mix(cBelly, cPale, .16 + .3 * (mott - .5));
    col = mix(col, cMid, smoothstep(.40, .68, B.g * .6 + mott * .4) * .70);
    col = mix(col, cPale, vPaint.z * .22 + smoothstep(.5, .95, B.b) * .25);
    col *= .86;
    gRough = .5;
    gThin *= .35;
  #else // eyestalks
    vec4 fb = texture(tBump, P * 3.);
    slope += (fb.rgb - .5) * .8;
    cav = fb.a;
    col = mix(cBelly, cDorsal, smoothstep(-.3, .6, up + (B.r - .5) * 2.));
    col = mix(col, cPale, smoothstep(.5, .9, B.b) * .5);
  #endif
    slope += (vec3(C.a, texture(tCloud, P * 1.35 + .37).a, texture(tCloud, P.zxy * 1.35 + .11).a) - .5) * .34;
    col *= .86 + .28 * fine; // slight unevenness everywhere
    gCoat = uWet * mix(.55, 1., smoothstep(.35, .62, A.g + .10 * up));
    gCoatR = mix(.34, .11, uWet) + .10 * (1. - smoothstep(.3, .6, B.r));
    // sand that has stuck to the wet shell: lies on flat tops, packs into hollows. It is the beach's own grain
    // tile, laid on from above and from the side, so it always matches the ground.
    float flat_ = smoothstep(.35, .65, abs(N.y));
    vec4 ga = mix(texture(tGrain, P.xy / 6.), texture(tGrain, P.xz / 6.), flat_), gn = mix(texture(tGrainN, P.xy / 6.), texture(tGrainN, P.xz / 6.), flat_);
    float lie = smoothstep(-.1, .8, up) * .45 + (1. - cav) * .25 + A.r * .55 + B.r * .30 + vTone.z * .25;
    float sm = smoothstep(1.22 - uSand, 1.27 - uSand, lie + (C.a - .5) * .35 + (ga.a - .5) * .30) * step(.001, uSand);
    vec3 sand = ga.rgb * vec3(1.24, 1.15, 1.);
    sand = mix(sand, pow(sand, vec3(1.18)) * vec3(.76, .69, .62), .45); // slightly damp
    vec2 gq = gn.xy * 2. - 1.;
    col = mix(col, sand, sm);
    slope = mix(slope, -mix(vec3(gq, 0.), vec3(gq.x, 0., gq.y), flat_) * 1.1, sm);
    gRough = mix(gRough, .95, sm);
    gCoat *= 1. - sm;
    cav = mix(cav, .35 + .65 * gn.b, sm);
    gThin *= 1. - sm;
    diffuseColor.rgb = col;
    gCav = cav;
    gN = normalize(vToView * tilt(N, slope));
    gNc = normalize(vToView * tilt(N, slope * .55));
    // the body blocks the sky for whatever sits beneath it
    gAO = vPaint.x * mix(.62, 1., smoothstep(0., .5, cav));
  #if KIND == 1 || KIND == 2
    {
      vec3 q = (uBody * vec4(vWPos, 1.)).xyz / vec3(4.0, 1.5, 3.1);
      float l = max(length(q), 1.);
      vec3 wn = normalize((uBody * vec4(transformDirectionByInverseViewMatrix(gN, viewMatrix), 0.)).xyz);
      float oc = max(0., dot(wn, -q / l) * .75 + .25) / (l * l * l);
      gAO *= 1. - .72 * clamp(oc, 0., 1.) * uShade;
    }
  #endif
  }
`;

export function shellMaterial(kind, shared) {
  const m = new MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.45,
    clearcoat: 1,
    clearcoatRoughness: 0.15,
    ior: 1.52,
  });
  m.defines = { ...m.defines, KIND: kind };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `
          #include <common>
          attribute vec4 _paint, _tone;
          varying vec3 vObj, vObjN, vWPos;
          varying vec4 vPaintI, vToneI;
          varying mat3 vToView;
        `,
      )
      .replace(
        '#include <project_vertex>',
        `
          #include <project_vertex>
          vObj = position;
          vObjN = normal;
          vPaintI = _paint;
          vToneI = _tone;
          vWPos = (modelMatrix * vec4(transformed, 1.)).xyz;
          vToView = normalMatrix;
        `,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <color_fragment>', SKIN)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = gN;')
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = gNc;')
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        material.clearcoat = gCoat; material.clearcoatRoughness = clamp(gCoatR + geometryRoughness, .05, 1.);`,
      )
      .replace(
        '#include <aomap_fragment>',
        `
          {
            float dNV = saturate(dot(geometryNormal, geometryViewDir));
            reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion(gAO, material.diffuseContribution);
            reflectedLight.indirectSpecular *= computeSpecularOcclusion(dNV, gAO, material.roughness);
            clearcoatSpecularIndirect *= computeSpecularOcclusion(saturate(dot(gNc, geometryViewDir)), gAO * .9, material.clearcoatRoughness);
            reflectedLight.directDiffuse *= mix(.55, 1., smoothstep(.0, .45, gCav)) * mix(.7, 1., vPaint.x);
            // light leaking through thin shell when it is lit from behind
          #if NUM_DIR_LIGHTS > 0
            vec3 L = directionalLights[0].direction;
            float back = pow(saturate(dot(geometryViewDir, -normalize(L + geometryNormal * .35))), 3.);
            vec3 glow = diffuseColor.rgb * mix(vec3(1.), vec3(1.6, .62, .30), .6);
            totalEmissiveRadiance += directionalLights[0].color * glow * (back * .55 + .10 * saturate(dot(-geometryNormal, L))) * gThin * gThin * vPaint.x * RECIPROCAL_PI * 1.6;
          #endif
          }
        `,
      );
  };
  m.customProgramCacheKey = () => 'shell' + kind;
  return m;
}

export class Pigment {
  // blends the three colour morphs into the shared uniforms
  constructor(vol, pearl) {
    const v = x => ({ value: x });
    this.u = {
      tBump: v(vol.bump),
      tCloud: v(vol.cloud),
      tPearl: v(pearl),
      tGrain: v(vol.tile.color),
      tGrainN: v(vol.tile.normal),
      uWet: v(0.85),
      uSand: v(0),
      uShade: v(1),
      uBox: v({ x: BOX[0], y: BOX[1], z: BOX[2], w: BOX[3] }),
      uBody: v(new Matrix4()),
    };
    for (const [k, n] of [
      ['deep', 'cDeep'],
      ['mid', 'cMid'],
      ['pale', 'cPale'],
      ['belly', 'cBelly'],
      ['joint', 'cJoint'],
      ['finger', 'cFinger'],
      ['tip', 'cTip'],
      ['dorsal', 'cDorsal'],
    ])
      this.u[n] = v(MORPHS[2][k].clone());
    this.set(0.8);
  }
  set(t) {
    // 0 = fresh green, 1 = old red
    this.age = t;
    const i = t < 0.5 ? 0 : 1,
      f = (t - i * 0.5) * 2,
      a = MORPHS[i],
      b = MORPHS[i + 1];
    for (const [k, n] of [
      ['deep', 'cDeep'],
      ['mid', 'cMid'],
      ['pale', 'cPale'],
      ['belly', 'cBelly'],
      ['joint', 'cJoint'],
      ['finger', 'cFinger'],
      ['tip', 'cTip'],
      ['dorsal', 'cDorsal'],
    ])
      this.u[n].value.lerpColors(a[k], b[k], f);
  }
}

export function eyeMaterial(shared) {
  const m = new MeshPhysicalMaterial({
    color: 0x120c08,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    ior: 1.45,
  });
  m.onBeforeCompile = s => {
    s.uniforms.cEye = shared.cJoint;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjV;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvObj = position - vec3(.60, 0., 0.); vObjV = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz - position;',
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjV; uniform vec3 cEye;')
      .replace(
        '#include <color_fragment>',
        `
          { // compound eye: a dark false pupil always faces whoever is looking, over faint amber bands
            vec3 n = normalize(vObj), v = normalize(vObjV);
            float m = dot(n, v);
            float bands = .5 + .5 * sin(n.y * 17. + sin(n.z * 3.) * .8);
            vec3 amber = mix(vec3(.050, .026, .012), cEye * .30, .45 * bands * smoothstep(-.4, .5, n.x));
            float el = length(vec2(n.y - v.y, (n.z - v.z) * .62 + (n.x - v.x) * .3));
            diffuseColor.rgb = mix(amber, vec3(.004), max(smoothstep(.52, .12, el), smoothstep(.15, -.25, n.x) * .6));
            vec2 h = vec2(atan(n.z, n.y) * 26., acos(clamp(n.x, -1., 1.)) * 30.);
            diffuseColor.rgb *= .82 + .18 * sin(h.x) * sin(h.y + step(0., sin(h.x)) * 1.57);
          }
        `,
      );
  };
  m.customProgramCacheKey = () => 'eye';
  return m;
}
