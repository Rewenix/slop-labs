import * as T from '../vendor/three.module.min.js';
import { TAU, random } from './math.js';
import { V } from './mesh.js';
import { common } from './materials.js';
const { sin, cos, abs } = Math;

const skyCode = /* glsl */ `
uniform sampler2D clouds;
uniform vec3 skyHue;
vec3 skylight(vec3 d){
  vec3 lateral=normalize(vec3(lightDir.x,0.,lightDir.z));
  float a=atan(dot(cross(lateral,d),vec3(0.,1.,0.)),dot(lateral,d));
  float y=asin(clamp(d.y,-.999,.999));
  vec2 uv=vec2(.598-a/6.2831853,.5+max(y,.01)*.31831);
  vec3 photo=texture2D(clouds,uv).rgb;
  vec3 sky=mix(mist,photo*skyHue*1.11,smoothstep(.03,.38,d.y));
  float shine=max(dot(d,lightDir),0.);
  return sky+lightTint*(pow(shine,8.)*.36+pow(shine,64.)*.73+pow(shine,3020.)*3.);
}
`;
const skyFragment =
  common +
  skyCode +
  /* glsl */ `
void main(){
  gl_FragColor=vec4(skylight(normalize(pos)),1.);
  #include <colorspace_fragment>
}`;
const peaksFrag =
  common +
  /* glsl */ `
  uniform sampler2D rock;
  uniform vec3 peaks;
  void main() {
    vec3 n=normalize(N);
    vec3 v=texture2D(rock,tex).rgb;
    vec2 stria=vec2(tex.x+tex.y*.25,tex.y);
    float s=noise(stria*vec2(1.81,.69))+.46*noise(stria*vec2(6.43,2.1));
    float m=dot(v,vec3(.32,.54,.14));
    float snow=smoothstep(.48,.79,n.y+s*.53+.74*(m-.24));
    snow*=smoothstep(73.,101.,pos.y+s*17.);
    vec3 base=peaks*(.24+1.39*m)+vec3(.021,.036,.035)*s;
    vec3 shaded=mix(base,vec3(.83,.9,1.),snow)*(.47+.93*max(dot(n,lightDir),0.));
    float fog=clamp(.94-pos.y*.0063+.085*noise(pos.xz*.16),.30,1.);
    gl_FragColor=vec4(mix(shaded,mist,fog),1.);
    #include <colorspace_fragment>
  }`;
const waterFrag =
  common +
  skyCode +
  /* glsl */ `
  uniform sampler2D ripples;
  uniform sampler2D reflection;
  uniform mat4 mirror;
  uniform float reflectionOn;
  float waterDepth(){
    vec2 p=pos.xz;
    float shore;
    if(season<1.5){
      shore=(length((p+12.)/vec2(19.,16.))-1.)*16.+.58*sin(p.x*.38)*sin(p.y*.34);
    }else{
      float river=-5.8+1.65*sin(p.y*.12)+.75*cos(.23*p.y);
      shore=abs(p.x-river)-3.2+sin(p.y*.9)*.13;
    }
    float bank=.12*sin(p.y*1.52+p.x*1.01)*cos(p.x*.64-p.y*.83);
    return max(0.,-.47*shore-bank);
  }
  void main(){
    float creek=step(1.5,season);
    vec2 flow=vec2(.01,-.39)*seconds*creek;
    vec2 p=(pos.xz+flow)*vec2(.135,.52)+vec2(.017,-.074)*seconds;
    vec2 q=(pos.zx+flow.yx)*vec2(.46,.19)+vec2(.057,.041)*seconds;
    vec2 wave=(texture2D(ripples,p).xy+texture2D(ripples,q).yx)-1.;
    wave+=.26*(vec2(noise(p*2.7),noise(q*1.6))-.5);
    wave.y+=.16*sin(p.y*9.+noise(q)*4.);
    vec3 n=normalize(vec3(wave.x*.152,1.,wave.y*.185));
    vec3 d=normalize(pos-cameraPosition);
    float fresnel=pow(1.-clamp(-dot(d,n),0.,1.),3.75);
    vec3 refl=reflect(d,n);
    float shade=canopy(pos);
    float depth=waterDepth();
    vec3 deep=mix(vec3(.009,.089,.133),vec3(.034,.079,.062),creek);
    vec3 shallow=mix(vec3(.025,.219,.226),vec3(.178,.174,.071),creek);
    vec3 bottom=mix(shallow,deep,smoothstep(.05,2.1,depth));
    vec3 sky=skylight(refl);
    vec4 clip=mirror*vec4(pos,1.);
    vec2 uv=clip.xy/max(.01,clip.w)*.5+.5+wave*vec2(.021,.055);
    float edge=max(abs(uv.x-.5),abs(uv.y-.5));
    float valid=reflectionOn*(1.-smoothstep(.465,.499,edge));
    vec3 reflected=mix(sky*.58,texture2D(reflection,clamp(uv,.002,.998)).rgb,valid);
    vec3 base=bottom*(.46+.76*shade);
    vec3 water=mix(base,reflected,.22+.71*fresnel);
    float sparkle=clamp(dot(refl,lightDir),0.,1.);
    water+=lightTint*(pow(sparkle,510.)*6.+.16*pow(sparkle,63.))*shade;
    float line=depth+.06*sin(seconds*1.56+pos.x*2.3)+wave.y*.085;
    float froth=1.-smoothstep(.0,.046+.05*creek,abs(line-.064));
    water+=froth*smoothstep(.45,.7,noise(p*6.9))*vec3(.23,.33,.31);
    float alpha=mix(.20,.993,smoothstep(.0,1.21-.63*creek,depth));
    gl_FragColor=vec4(air(water),mix(alpha,1.,fresnel));
    #include <colorspace_fragment>
  }`;
const worldVertex = /* glsl */ `
  varying vec2 tex;
  varying vec3 pos;
  varying vec3 N;
  void main(){
    tex=uv;pos=(modelMatrix*vec4(position,1.)).xyz;N=normal;
    gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
  }`;

function distantPeaks(scene, w, m, tex) {
  const alpine = w.map.id === 1;
  const columns = alpine ? 512 : 192;
  const geo = new T.PlaneGeometry(1, 1, columns, alpine ? 17 : 8);
  const pos = geo.attributes.position;
  const rand = random(7201);
  for (let i = 0; i < pos.count; i++) {
    const a = pos.getX(i) * TAU,
      u = pos.getY(i) + 0.5;
    if ((i + 1) % (columns + 1) === 0) {
      pos.copyAt(i, pos, i - columns);
      geo.attributes.uv.setXY(i, 32 * a, geo.attributes.uv.getY(i - columns));
      continue;
    }
    // Long ribs run from the crest to the valley floor. Finer crags
    // break up the skyline independently from the larger peaks.
    const gully = abs(sin(a * 21 + 1.54 * cos(9 * a) + u * 1.72));
    const r = 90 + u * (alpine ? 43 : 61) + 5 * cos(a * 8) + 4 * cos(a * 28 + u * 4) + 7 * gully;
    const rise = 15 + 11 * sin(a * 7) + 9 * cos(5 * a + 0.6) + 5 * sin(15 * a - 0.91) + 3 * cos(32 * a);
    const spine = 1 - abs(sin(a * 3 + 1.53 + 0.22 * sin(8 * a)));
    const ridge = alpine
      ? 61 + 0.82 * rise + 41 * spine + 6 * gully + 3.1 * cos(a * 67) + 1.2 * sin(a * 124)
      : 27 + rise;
    const h = ridge * u + 4.8 * sin(u * 8 + a * 13) + rand.r(-1.41, 1.41);
    pos.setXYZ(i, r * sin(a), h * (alpine ? 1 : 0.64) - 3, -r * cos(a));
    geo.attributes.uv.setXY(i, 32 * a, h / 3.5);
  }
  geo.computeVertexNormals();
  const mat = new T.ShaderMaterial({
    vertexShader: worldVertex,
    fragmentShader: peaksFrag,
    side: T.DoubleSide,
    uniforms: { ...m.uniforms, rock: { value: tex.stone }, peaks: { value: new T.Color(w.map.silhouette) } },
  });
  const mountains = new T.Mesh(geo, mat);
  mountains.renderOrder = 5;
  scene.add(mountains);
}
export function weather(scene, w, m, tex, low) {
  const uniforms = { ...m.uniforms, clouds: { value: tex.sky }, skyHue: { value: V(...w.map.skyHue) } };
  const sky = new T.Mesh(
    new T.SphereGeometry(244, 48, 22),
    new T.ShaderMaterial({
      depthWrite: false,
      side: T.BackSide,
      uniforms,
      vertexShader: `
    varying vec3 pos;
    void main(){
      pos=position;
      gl_Position=projectionMatrix*viewMatrix*vec4(pos+cameraPosition,1.);
      gl_Position.z=gl_Position.w*.9999999;
    }`,
      fragmentShader: skyFragment,
    })
  );
  sky.frustumCulled = false;
  sky.renderOrder = 6;
  scene.add(sky);
  distantPeaks(scene, w, m, tex);
  const at = w.map.water;
  if (!w.map.id) return null;
  const mirrorCamera = new T.PerspectiveCamera();
  const mirror = new T.Matrix4(),
    on = { value: 0 };
  const rt = new T.WebGLRenderTarget(low ? 256 : 512, low ? 128 : 256);
  const water = new T.Mesh(
    new T.PlaneGeometry(w.map.id === 1 ? 54 : 24, w.map.id === 1 ? 44 : 160).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      vertexShader: worldVertex,
      fragmentShader: waterFrag,
      transparent: true,
      side: T.DoubleSide,
      uniforms: {
        ...uniforms,
        ripples: { value: tex['moss-n'] },
        mirror: { value: mirror },
        reflection: { value: rt.texture },
        reflectionOn: on,
      },
    })
  );
  water.material.forceSinglePass = true;
  water.position.set(w.map.id === 1 ? -12 : -5.8, at, w.map.id === 1 ? -12 : 0);
  scene.add(water);
  const center = V(),
    frustum = new T.Frustum(),
    proj = new T.Matrix4(),
    bounds = new T.Box3().setFromObject(water);
  const plane = new T.Plane(),
    clip = new T.Vector4(),
    q = new T.Vector4(),
    normal = V(0, 1, 0);
  let frame = 0;
  return {
    render(renderer, cam, quality) {
      if (quality === 'low' || (quality === 'auto' && low) || cam.position.y < at + 0.01) {
        on.value = 0;
        return;
      }
      if (frame++ % 3 && on.value === 1) return;
      frustum.setFromProjectionMatrix(proj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      if (!frustum.intersectsBox(bounds)) return;
      mirrorCamera.copy(cam);
      mirrorCamera.layers.disable(1);
      mirrorCamera.position.y = 2 * at - cam.position.y;
      mirrorCamera.rotation.x = -cam.rotation.x;
      mirrorCamera.rotation.z = -cam.rotation.z;
      mirrorCamera.updateMatrixWorld();
      mirror.multiplyMatrices(mirrorCamera.projectionMatrix, mirrorCamera.matrixWorldInverse);
      // Replace the reflected camera's near plane with the surface of the lake.
      plane
        .setFromNormalAndCoplanarPoint(normal, center.set(0, at, 0))
        .applyMatrix4(mirrorCamera.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const e = mirrorCamera.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      e[2] = clip.x;
      e[6] = clip.y;
      e[10] = clip.z + 1;
      e[14] = clip.w;
      water.visible = false;
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, mirrorCamera);
      water.visible = true;
      on.value = 1;
    },
    dispose() {
      rt.dispose();
    },
  };
}
