// The sea and the thin sheet of water that slides up the sand. One mesh covers both.
import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  Mesh,
  MeshPhysicalMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Vector4,
} from 'three';
import { SEA_Y, SWASH_GL, WATERLINE, FIELD } from './beach.js';

export class Water {
  constructor(sand, bump, q, sky) {
    const nx = q.waterGrid,
      nz = Math.round(nx * 1.2),
      p = new Float32Array((nx + 1) * (nz + 1) * 3),
      nor = new Float32Array(p.length),
      idx = new Uint32Array(nx * nz * 6);
    let k = 0;
    for (let j = 0; j <= nz; j++) {
      const v = j / nz,
        d = 150 * v + 26000 * Math.pow(v, 8);
      for (let i = 0; i <= nx; i++) {
        const u = (i / nx) * 2 - 1;
        nor[k + 1] = 1;
        p[k++] = u * (60 + d * 0.6) + u * u * u * (560 + d * 1.2);
        p[k++] = 0;
        p[k++] = 46 - d;
      }
    }
    k = 0;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i;
        idx.set([a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1], k);
        k += 6;
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(p, 3));
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    g.setIndex(new BufferAttribute(idx, 1));
    const m = (this.material = new MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.06,
      transparent: true,
      depthWrite: false,
      ior: 1.33,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
    }));
    this.u = {
      ...sand.u,
      tBump: { value: bump },
      tSky: { value: sky },
      uFeet: { value: Array.from({ length: 8 }, () => new Vector4()) },
    };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.u);
      const COMMON = `
        uniform float uT;
        uniform vec4 uW0, uW1;
        varying vec3 vWPos;
        varying float vDepth, vBreak;
        ${SWASH_GL}
      `;
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `
            #include <common>\n${COMMON}\n uniform sampler2D tGround;
            float profile(float z){
              float d = max(0., 20. - z), u = max(0., z - 70.);
              return -.0012 * pow(d, 1.8) + .0011 * pow(u, 1.5);
            }
            float lay(vec2 p){
              vec2 g = p / ${(2 * FIELD).toFixed(1)} + .5;
              float h = max(abs(g.x - .5), abs(g.y - .5)) < .499 ? textureLod(tGround, g, 0.).r : 0.;
              return profile(p.y) + h;
            }
            // low swell that steepens and breaks as the water shoals
            vec2 swell(vec2 p){
              float off = ${WATERLINE.toFixed(1)} - p.y;
              if (off < 0.) return vec2(0.);
              float a = smoothstep(0., 60., off) * (1.4 + 3.4 * exp(-pow((off - 105.) / 60., 2.))) + smoothstep(200., 1500., off) * 2.6;
              float w = swNoise(p.x * .5) * 1.6;
              float ph = p.y * mix(.062, .021, smoothstep(150., 900., off)) + w * .05 - uT * 1.15;
              float c = pow(.5 + .5 * sin(ph), 3.);
              float n = .22 * sin(p.x * .11 + p.y * .23 - uT * 2.3) * smoothstep(0., 40., off);
              return vec2(a * c + n, c * exp(-pow((off - 78.) / 52., 2.)));
            }
          `,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `
            vec2 wp = position.xz;
            vec2 s0 = swell(wp), s1 = swell(wp + vec2(0., 1.5)), s2 = swell(wp + vec2(1.5, 0.));
            vec3 objectNormal = normalize(vec3(s0.x - s2.x, 1.5, s0.x - s1.x));
          `,
        )
        .replace(
          '#include <begin_vertex>',
          `
            float gy = lay(wp), th = sheet(wp, uT), sea = ${SEA_Y.toFixed(4)} + s0.x;
            float wy = max(sea, gy + max(th, .05));
            vec3 transformed = vec3(wp.x, wy, wp.y); // past the front the surface hugs the sand; those fragments are discarded
            vWPos = transformed;
            vDepth = wy - gy;
            vBreak = s0.y;
          `,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `            #include <common>\n${COMMON}\n uniform highp sampler3D tCloud, tBump; uniform vec4 uFeet[8]; uniform sampler2D tSky; float gFoam, gA; vec3 gN;
          `,
        )
        .replace(
          '#include <color_fragment>',
          `
            {
              vec2 w = vWPos.xz;
              float f = front(w.x, uT), d = f - w.y, camD = length(vViewPosition);
              if (d < 0.) discard;
              float off = ${WATERLINE.toFixed(1)} - w.y;
              float th = off > 0. ? max(vDepth, .02) : sheet(w, uT);
              vec2 q = vec2(w.x, w.y - f * .7);
              vec4 a = texture(tBump, vec3(q * .040, uT * .012)), b = texture(tBump, vec3(q * .115 + .3, uT * .02)), n = texture(tCloud, vec3(q * .021, uT * .02));
              vec4 b2 = texture(tBump, vec3(q * .27 + .6, uT * .03));
              float cells = max(a.a, max(b.a * .8, b2.a * .55)), web = (1. - smoothstep(.0, .16, cells)) * smoothstep(.30, .62, n.g), fine = smoothstep(.72, .1, max(b.a, b2.a * .8));
              float edge = smoothstep(3.2 + 2.2 * n.g, .0, d) * smoothstep(.25, .8, fine + .5 * smoothstep(1.1, 0., d));
              float trail = web * smoothstep(30., 3., d) * smoothstep(.44, .66, n.r) * .75;
              float surf = smoothstep(.42, .86, vBreak * 1.15 + (n.r - .5) * 1.1) * (.55 + .45 * fine) + web * smoothstep(90., 6., off) * step(0., off) * .7;
              gFoam = clamp(max(max(edge, trail) * step(off, 4.), surf * step(0., off)), 0., 1.);
              // ripples: two drifting layers, calmer in the thin sheet
              float sc = off > 0. ? 1. : .55;
              vec4 r1 = texture(tCloud, vec3(w * .030 + vec2(.0, -uT * .045), uT * .05)), r2 = texture(tCloud, vec3(w * .115 + vec2(.02, -uT * .11), uT * .07)), r3 = texture(tCloud, vec3(w * .0045 + vec2(.0, -uT * .008), uT * .02));
              vec2 s = (r1.rg - .5) * .34 + (r2.rg - .5) * .30 * smoothstep(500., 60., camD) + (r3.rg - .5) * .16 * smoothstep(20., 200., off);
              s *= sc * mix(1., .34, smoothstep(250., 2600., camD));
              if (off < 0.) s += vec2(0., .10) * smoothstep(2.5, .3, d);
              for (int i = 0; i < 8; i++) {
                vec2 e = w - uFeet[i].xy;
                float l = length(e) + 1e-3, k = uFeet[i].z * exp(-l * 1.15);
                s += e / l * sin(l * 6.5 - uT * 8. + uFeet[i].w) * k * .42;
                gFoam = max(gFoam, uFeet[i].z * smoothstep(.62, .22, l + b.a * .25) * .75);
              }
              vec3 up = transformDirectionByInverseViewMatrix(normalize(vNormal), viewMatrix);
              gN = normalize((viewMatrix * vec4(normalize(up + vec3(-s.x, 0., -s.y)), 0.)).xyz);
              float path = th / max(.18, abs(dot(normalize(vViewPosition), gN)));
              gA = 1. - exp(-path * .028);
              diffuseColor.rgb = mix(vec3(.060, .165, .180), vec3(.014, .060, .088), smoothstep(8., 90., th));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .88, .87), gFoam);
              gA = max(gA, gFoam * .92);
            }
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor = mix(mix(.055, .16, smoothstep(100., 900., length(vViewPosition))), .85, gFoam);',
        )
        .replace('#include <normal_fragment_maps>', 'normal = gN;')
        .replace(
          '#include <opaque_fragment>',
          `
            float Fw = (1. - gFoam) * (.02 + .98 * pow(1. - saturate(dot(normal, geometryViewDir)), 5.));
            float fade = smoothstep(0., .55, front(vWPos.x, uT) - vWPos.z);
            gl_FragColor = vec4((totalDiffuse * gA + totalSpecular) * fade, (1. - (1. - gA) * (1. - Fw)) * fade);
            {
              vec3 vd = normalize(vWPos - cameraPosition);
              float hz = 1. - exp(-max(length(vViewPosition) - 300., 0.) / 7000.);
              vec3 h = textureLod(tSky, vec2(atan(vd.z, vd.x) / 6.2831853 + .5, .5 + .006), 0.).rgb;
              gl_FragColor.rgb = mix(gl_FragColor.rgb, h, hz * gl_FragColor.a);
            }
          `,
        )
        .replace('#include <premultiplied_alpha_fragment>', '');
    };
    m.customProgramCacheKey = () => 'water';
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 2;
  }
}
