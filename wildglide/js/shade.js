import * as T from '../vendor/three.module.min.js';

// The forest's sun map is baked. Project just the moving animal onto the
// existing bark, stones and ground with one extra draw of the solid hide.
export class SquirrelShadow {
  constructor(squirrel, uniforms, low) {
    this.uniforms = uniforms;
    const size = low ? 128 : 256;
    this.target = new T.WebGLRenderTarget(size, size);
    uniforms.animalMap.value = this.target.texture;
    const { material, geometry } = squirrel.object;
    const shadow = new T.ShaderMaterial({
      vertexShader: material.vertexShader,
      defines: material.defines,
      uniforms: material.uniforms,
      side: T.DoubleSide,
      vertexColors: true,
      fragmentShader: `void main(){gl_FragColor=vec4(1.-gl_FragCoord.z,1.,0.,1.);}`,
    });
    this.model = new T.Mesh(geometry, shadow);
    this.scene = new T.Scene();
    this.scene.background = new T.Color(0);
    this.scene.add(this.model);
    this.camera = new T.OrthographicCamera(-1.85, 1.85, 1.85, -1.85, 0.01, 8);
    this.camera.position.copy(uniforms.lightDir.value);
    this.camera.lookAt(0, 0, 0);
  }
  render(renderer, squirrel) {
    const { model, camera, uniforms: u } = this;
    model.position.copy(squirrel.object.position);
    model.quaternion.copy(squirrel.object.quaternion);
    camera.position.copy(squirrel.focus).addScaledVector(u.lightDir.value, 2);
    camera.updateMatrixWorld();
    u.animalBasis.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    for (let i = 0; i < 4; i++) u.feet.value[i].copy(squirrel.legs[i].palm);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, camera);
  }
  dispose() {
    this.target.dispose();
    this.model.material.dispose();
  }
}

export const shade = /* glsl */ `
  uniform sampler2D animalMap;
  uniform mat4 animalBasis;
  uniform vec3 feet[4];
  uniform vec3 brushEye,brushBody;
  uniform float follow;
  float shadowAt(vec3 p){
    vec2 texel=texture2D(animalMap,p.xy).rg;
    // Depth is premultiplied by coverage, so thin toes have soft edges.
    float gap=p.z+texel.x/max(.001,texel.y)-1.;
    return texel.y*smoothstep(.0008,.008,gap);
  }
  vec2 squirrelLight(vec3 pos) {
    vec3 offset=pos-brushBody;
    float d2=dot(offset,offset);
    if(follow<.5||d2>31.)return vec2(1.);
    float contact=1.,light=1.;
    if(d2<1.73){
      vec3 back=brushEye-brushBody;
      vec3 delta=offset-back*clamp(dot(offset,back)/max(.001,dot(back,back)),0.,1.);
      contact=.51+.49*smoothstep(.15,.55,length(delta));
      float dist=1.;
      for(int i=0;i<4;i++){
        vec3 p=pos-feet[i];
        dist=min(dist,dot(p,p));
      }
      contact*=.36+.64*smoothstep(.024,.146,sqrt(dist));
    }
    vec3 p=(animalBasis*vec4(pos,1.)).xyz*.5+.5;
    if(min(p.x,p.y)>.0&&max(p.x,p.y)<1.&&p.z>.0&&p.z<1.){
      float a=.0025+.006*p.z;
      vec3 s=vec3(a,a*.47,0.);
      vec3 t=vec3(-s.y,s.x,.0);
      float depth=.25*(shadowAt(p+s)+shadowAt(p-s)+shadowAt(p+t)+shadowAt(p-t));
      light-=depth*.91*(1.-smoothstep(13.,31.,d2));
    }
    return vec2(contact,light);
  }
`;

// Keep the same contact patch when the squirrel steps from soil onto
// a dock, stone bridge or roof. These use Three's standard lighting.
export function shadeLandmark(root, uniforms) {
  const { animalMap, animalBasis, feet, brushBody, brushEye, follow } = uniforms;
  const varying = 'varying vec3 vSurfacePoint;\n';
  const compile = (shader) => {
    Object.assign(shader.uniforms, { animalMap, animalBasis, feet, brushBody, brushEye, follow });
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      vSurfacePoint = (modelMatrix * vec4(transformed, 1.)).xyz;`
      );
    shader.fragmentShader =
      varying +
      shade +
      shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
      vec2 cover = squirrelLight(vSurfacePoint);
      reflectedLight.directDiffuse *= cover.x * cover.y;
      reflectedLight.directSpecular *= cover.y;
      reflectedLight.indirectDiffuse *= cover.x;`
      );
  };
  root.traverse(({ material }) => {
    if (material?.isMeshLambertMaterial || material?.isMeshPhongMaterial) material.onBeforeCompile = compile;
  });
}
