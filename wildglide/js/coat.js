import * as T from '../vendor/three.module.min.js';
import { common } from './materials.js';
import { random } from './math.js';

// Each ring interpolates between two moving cross-sections. Its guard hairs
// share the same bones and retain their surface normals as their tips turn.
const vertex = /* glsl */ `
  uniform mat4 bones[JOINT_COUNT];
  attribute vec4 joint;
  attribute vec4 strand;
  varying vec2 tex;
  varying vec3 pos;
  varying vec3 N;
  varying vec3 tint;
  varying vec3 comb;
  varying float mask;
  #ifdef HAIRS
    uniform float pixel;
    varying float alpha;
  #endif
  #ifdef PATAGIUM
    uniform float opening;
    uniform float seconds;
    // Interpolate the real shoulder, elbow and wrist through a quadratic
    // arc. The trailing edge uses the matching hip, knee and heel arc.
    void edge(vec3 ids,float u,out vec3 p,out vec3 tangent) {
      vec3 a=bones[int(ids.x)][3].xyz,b=bones[int(ids.y)][3].xyz,c=bones[int(ids.z)][3].xyz;
      vec3 bend=b-.5*(a+c);
      p=mix(a,c,u)+4.*u*(1.-u)*bend;
      tangent=c-a+4.*(1.-2.*u)*bend;
    }
    void wing(){
      float u=normal.x, v=normal.y, side=normal.z;
      vec3 a,b,duA,duB;
      edge(joint.xyz,u,a,duA);
      edge(position,u,b,duB);
      float wave=sin(seconds*17.+u*13.-v*5.);
      float arc=v*(1.-v)*4.;
      vec3 billow=vec3(-.15*side*u*u, .085*(1.-u*u)+.021*u*wave, .014*wave)*opening;
      vec3 du=mix(duA,duB,v)+arc*vec3(-.3*side*u,-.17*u+.037*wave,0.)*opening;
      vec3 dv=b-a+(4.-8.*v)*billow;
      vec3 p=mix(a,b,v)+arc*billow;
      // As the legs draw in, gather the membrane under the flanks.
      p.x=mix(side*(.139+.016*sin(19.*u)),p.x,smoothstep(.04,.77,opening));
      N=mat3(modelMatrix)*normalize(side*cross(dv,du)+vec3(0.,1.e-6,0.));
      pos=(modelMatrix*vec4(p+strand.xyz,1.)).xyz;
      comb=mat3(modelMatrix)*normalize(dv+side*du);
    }
  #endif
  void main() {
    tint=color;
    tex=uv;
    mask=joint.w;
    #ifdef PATAGIUM
    if(mask>5.5) {
      if(opening<.025){gl_Position=vec4(0.,0.,2.,1.);return;}
      wing();
    }else
    #endif
    {
      mat4 skin=bones[int(joint.x)];
      if(joint.z>0.)skin+=(bones[int(joint.y)]-skin)*joint.z;
      mat4 basis=modelMatrix*skin;
      N=mat3(basis)*normal;
      comb=mat3(basis)*strand.xyz;
      pos=(basis*vec4(position,1.)).xyz;
    }
    #ifdef HAIRS
      // Keep subpixel whiskers and flyaways continuous as the camera
      // moves. Conserve their coverage as their screen width increases.
      vec3 view=cameraPosition-pos;
      float halfWidth=abs(strand.w);
      float width=max(halfWidth,.82*pixel*length(view));
      pos+=sign(strand.w)*width*normalize(cross(comb,view)+vec3(1.e-6));
      alpha=halfWidth>0.?.84*sqrt(halfWidth/width):.09;
    #endif
    gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
  }
`;

const fragment =
  common +
  /* glsl */ `
  uniform sampler2D grain;
  varying vec3 comb;
  #ifdef HAIRS
    varying float alpha;
  #endif
  void main(){
    vec3 n=normalize(N);
    if(mask>5.5 && !gl_FrontFacing){
      n=-n;
    }
    vec3 v=normalize(cameraPosition-pos);
    vec3 h=normalize(v+lightDir);
    float light=dot(n,lightDir);
    float sky=n.y*.5+.5;
    float fresnel=pow(1.-min(1.,abs(dot(v,n))),3.);
    float back=max(0.,-dot(v,lightDir));
    float glint=max(0.,dot(n,h));
    #ifdef IN_FOREST
      float sun=canopy(pos+n*.018);
    #else
      float sun=.8;
    #endif
    vec3 direct=lightTint*sun;
    vec3 ambient=mix(vec3(.27,.204,.161),vec3(.46,.555,.68),sky);
    vec3 lightColor=ambient+direct*(1.34*max(0.,light)+.07);
    float fibre=texture2D(grain,tex).r-.5;
    vec3 c=tint*lightColor;
    if(mask<.5){
      // Tangential sheen, a soft sky reflection, and sunlight caught in
      // individual hairs. Retain the brown underfur in deep canopy shade.
      float along=dot(normalize(comb),h)-.14;
      float sheen=exp(-19.*along*along);
      float fleck=texture2D(grain,tex*vec2(.31,.48)).r-.5;
      c*=1.+1.14*fibre+.45*fleck;
      c+=direct*(.043*sheen+.022*pow(glint,18.))*max(.08,light+.16);
      c+=vec3(.98,.62,.34)*fresnel*(.08+sun*(.14+.92*back*back))*(1.+fibre);
    }else if(mask<2.5){
      c*=1.+.44*fibre;
      c+=direct*(.07*pow(glint,20.)+.21*step(1.5,mask)*pow(glint,92.));
      c+=vec3(.2,.055,.024)*back*(sun+.25)+vec3(.08,.063,.05)*fresnel;
    }else if(mask<3.5){
      // Reflect the sky across the curved cornea even in shade.
      vec3 r=reflect(-v,n);
      float cloud=smoothstep(.03,.46,r.y+.07*sin(8.*r.x));
      float gaps=smoothstep(.35,.68,noise(r.xz*6.7)+.09*sin(17.*r.y));
      c+=vec3(.36,.51,.68)*cloud*(.025+.085*sky+.048*fresnel)*(.56+.94*gaps);
      c+=vec3(.32,.23,.17)*fresnel+direct*pow(glint,196.)*3.;
    }else if(mask<4.5){
      c+=vec3(.065,.056,.055)*(fresnel+pow(max(.0,n.y),4.))+direct*.14*pow(glint,51.);
    }else if(mask<5.5){
      c=tint;
    }else{
      // Fine fur covers both sides of the very thin gliding membrane.
      vec3 web=gl_FrontFacing?tint:mix(tint,vec3(.98,.77,.47),.74);
      float fold=sin(tex.x*32.+1.3*sin(5.*tex.x+7.*tex.y));
      c=web*lightColor*(1.+.87*fibre+.054*fold);
      c+=web*direct*max(.0,-light)*.83+direct*vec3(.36,.19,.09)*back*back;
      c+=vec3(.19,.132,.063)*fresnel;
    }
    gl_FragColor=vec4(c,1.);
    #ifdef HAIRS
      gl_FragColor.a=alpha;
    #endif
    #include <colorspace_fragment>
  }
`;

const stride = 19;

export class Coat {
  constructor() {
    this.bones = [];
    this.random = random(977309);
    this.data = new Float32Array(stride * 16384);
    this.indices = [];
    this.count = 0;
  }
  joint() {
    return this.bones.push(new T.Matrix4()) - 1;
  }
  vertex(point, normal, color, bone, u = 0, v = 0, tangent = null, width = 0, kind = 0) {
    const i = this.count++;
    const offset = i * stride;
    if (offset >= this.data.length) {
      const buffer = new Float32Array(this.data.length * 2);
      buffer.set(this.data);
      this.data = buffer;
    }
    const data = this.data;
    point.toArray(data, offset);
    normal.toArray(data, offset + 3);
    color.toArray(data, offset + 6);
    data[offset + 9] = u;
    data[offset + 10] = v;
    if (typeof bone === 'number') {
      data[offset + 11] = data[offset + 12] = bone;
    } else data.set(bone, offset + 11);
    data[offset + 14] = kind;
    if (tangent) tangent.toArray(data, offset + 15);
    else data[offset + 17] = 1;
    data[offset + 18] = width;
    return i;
  }
  tri(a, b, c) {
    this.indices.push(a, b, c);
  }
  finish(texture, forest) {
    const buffer = new T.InterleavedBuffer(this.data.slice(0, this.count * stride), stride);
    const geometry = new T.BufferGeometry();
    const attr = (name, size, offset) =>
      geometry.setAttribute(name, new T.InterleavedBufferAttribute(buffer, size, offset));
    attr('position', 3, 0);
    attr('normal', 3, 3);
    attr('color', 3, 6);
    attr('uv', 2, 9);
    attr('joint', 4, 11);
    attr('strand', 4, 15);
    // Opaque underfur supplies depth. A second draw of the same skinned
    // vertices blends only the fine fibres that project beyond the coat.
    const hide = [],
      hairs = [];
    for (let i = 0; i < this.indices.length; i += 3) {
      const a = this.indices[i],
        b = this.indices[i + 1],
        c = this.indices[i + 2];
      (this.data[a * stride + 18] ? hairs : hide).push(a, b, c);
    }
    geometry.setIndex(hide);
    geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 0.31, 0.3), 1.85);
    this.data = this.indices = null;
    const material = new T.ShaderMaterial({
      uniforms: {
        opening: { value: 0 },
        seconds: { value: 0 },
        lightDir: { value: new T.Vector3(-0.41, 0.7, -0.58).normalize() },
        lightTint: { value: new T.Color(0xffe6c6) },
        ...forest,
        grain: { value: texture },
        bones: { value: this.bones },
      },
      defines: {
        JOINT_COUNT: this.bones.length,
        ...(forest ? { IN_FOREST: 1 } : {}),
        ...(this.web ? { PATAGIUM: 1 } : {}),
      },
      vertexShader: vertex,
      fragmentShader: fragment,
      vertexColors: true,
      side: T.DoubleSide,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false;
    const fuzz = new T.BufferGeometry();
    for (const [name, attr] of Object.entries(geometry.attributes)) fuzz.setAttribute(name, attr);
    fuzz.setIndex(hairs);
    fuzz.boundingSphere = geometry.boundingSphere;
    const fine = new T.ShaderMaterial({
      uniforms: { ...material.uniforms, pixel: { value: 0.0016 } },
      defines: { ...material.defines, HAIRS: 1 },
      vertexShader: vertex,
      fragmentShader: fragment,
      vertexColors: true,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
    });
    const guard = new T.Mesh(fuzz, fine);
    guard.name = 'Guard hairs and whiskers';
    guard.frustumCulled = false;
    guard.onBeforeRender = (renderer, scene, camera) => {
      fine.uniforms.pixel.value = 2 / (camera.projectionMatrix.elements[5] * renderer.domElement.height);
    };
    mesh.add(guard);
    return mesh;
  }
}
