import * as T from '../vendor/three.module.min.js';
import { TAU, random } from './math.js';
import { contact } from './materials.js';

// Each falling leaf is a small folded sheet. Descent, sideways drift and
// flutter have separate periods, so distant leaves never move as a group.
function fallingLeaves(w, scene, m, tex, low) {
  const rng = random(w.map.seed + 291);
  const count = (low ? 1 : 2) * [125, 91, 245][w.map.id];
  const base = new T.PlaneGeometry(1, 1, 2, 2);
  const geo = new T.InstancedBufferGeometry();
  geo.index = base.index;
  for (const name of ['position', 'uv']) geo.setAttribute(name, base.getAttribute(name));
  geo.instanceCount = count;
  const origins = [],
    traits = [],
    tints = [];
  for (let i = 0; i < count; i++) {
    const a = TAU * rng(),
      d = Math.sqrt(rng()) * w.map.radius;
    const x = Math.sin(a) * d,
      z = Math.cos(a) * d;
    const tile = rng.pick(w.map.id === 2 ? [8, 8, 7, 9] : [7, 9, 11]);
    origins.push(x, Math.max(w.map.water, w.height(x, z)), z, rng());
    traits.push(tile, rng.r(0.082, 0.216), rng.r(0.64, 1.66), rng.r(11, 26));
    const c =
      w.map.id === 2
        ? [
            [2.6, 0.33, 0.06],
            [1.83, 0.77, 0.09],
            [2, 0.14, 0.05],
          ]
        : [
            [0.93, 0.77, 0.26],
            [0.44, 0.74, 0.39],
            [1.5, 0.87, 0.11],
          ];
    tints.push(...rng.pick(c));
  }
  for (const [key, data, size] of [
    ['origin', origins, 4],
    ['traits', traits, 4],
    ['tint', tints, 3],
  ])
    geo.setAttribute(key, new T.InstancedBufferAttribute(new Float32Array(data), size));
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { ...m.uniforms, leaves: { value: tex.plants } },
    vertexShader: `
      attribute vec4 origin;
      attribute vec4 traits;
      attribute vec3 tint;
      uniform float seconds;
      uniform vec3 lightDir;
      ${contact}
      varying vec3 vTint;
      varying vec2 vUV;
      void main(){
        float t=seconds*traits.z+origin.w*89.;
        float u=fract(origin.w-seconds*traits.z/traits.w);
        float a=t*2.7+.35*sin(t);
        vec3 axis=vec3(sin(a),.73*cos(t*3.13),cos(a));
        float b=t*1.14;
        vec3 across=normalize(cross(axis,vec3(cos(b),.71,sin(b))));
        vec3 n=normalize(cross(across,axis));
        vec3 p=origin.xyz+vec3(1.63*sin(t*.71)+.52*cos(2.1*t),traits.w*u+.19*cos(2.51*t),sin(t*1.34));
        float fade=smoothstep(.02,.07,u)*(1.-smoothstep(.85,1.,u));
        float d=distance(p,cameraPosition);
        if(d<1.4) p+=leafPush(awayFromBody(p),.74);
        float size=traits.y*fade*(1.-smoothstep(24.,38.,d));
        p+=size*(position.x*across+position.y*axis+n*abs(position.x)*.33);
        vTint=tint*(.62+1.23*abs(dot(n,lightDir)));
        vUV=vec2((mod(traits.x,4.)+uv.x)/4.,(2.-floor(traits.x/4.)+uv.y)/3.);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform sampler2D leaves;
      varying vec3 vTint;
      varying vec2 vUV;
      void main(){
        vec4 c=texture2D(leaves,vUV);
        if(c.a<.42)discard;
        gl_FragColor=vec4(c.rgb*vTint,1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'Falling leaves';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  scene.add(mesh);
}

// Wrap a sparse volume of sunlit dust around the camera. These are world
// coordinates: rushing through a sunbeam creates parallax during a glide.
export function breeze(w, scene, m, tex, low) {
  fallingLeaves(w, scene, m, tex, low);
  const model = new T.BufferGeometry(),
    rng = random(w.map.seed + 1813),
    points = [];
  for (let i = 0; i < (low ? 460 : 859); i++) points.push(rng() * 26, rng() * 26, rng() * 26);
  model.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  const scale = { value: 1 },
    boost = { value: 0 };
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    uniforms: { ...m.uniforms, scale, boost },
    vertexShader: `
      uniform float seconds;
      uniform vec3 lightDir;
      uniform float scale;
      uniform float boost;
      varying float glint;
      void main(){
        float t=seconds*.58+position.z;
        vec3 p=position+vec3(.39*seconds+.35*sin(t),.27*sin(t*1.7)+seconds*.065,cos(t*.83)*.32);
        vec3 v=mod(p-cameraPosition+13.,26.)-13.;
        float d=length(v);
        float facing=max(0.,dot(normalize(v),lightDir));
        float pulse=.62+.37*cos(t*5.13);
        glint=(.23+.72*facing*facing+.17*boost)*pulse;
        glint*=smoothstep(.17,1.66,d)*(1.-smoothstep(7.,13.,d));
        gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+v,1.);
        gl_PointSize=clamp(scale*(1.9+cos(position.x*11.)+13./max(.7,d)),1.,9.);
      }`,
    fragmentShader: `
      varying float glint;
      void main(){
        vec2 uv=gl_PointCoord*2.-1.;
        float falloff=max(0.,1.-dot(uv,uv));
        gl_FragColor=vec4(1.,.79,.34,falloff*falloff*glint);
        #include <colorspace_fragment>
      }`,
  });
  const dust = new T.Points(model, material);
  dust.name = 'Pollen';
  dust.frustumCulled = false;
  scene.add(dust);
  return (h, p, reduced) => {
    scale.value = h / 690;
    boost.value = p.glide;
    dust.visible = !reduced;
  };
}
