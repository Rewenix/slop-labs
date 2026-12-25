import * as T from '../vendor/three.module.min.js';

const vertex = /* glsl */ `
  varying vec2 uv0;
  void main(){ uv0=uv; gl_Position=vec4(position.xy,0.,1.); }
`;
const scatter = /* glsl */ `
  #include <packing>
  varying vec2 uv0;
  uniform sampler2D shadows;
  uniform mat4 shadowBasis;
  uniform mat4 viewToWorld;
  uniform mat4 projInverse;
  uniform sampler2D zBuffer;
  uniform sampler2D colorBuffer;
  uniform vec2 texel;
  uniform vec3 lightDir;
  uniform vec3 origin;
  float dither(vec2 p) {
    return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));
  }
  void main(){
    float z=texture2D(zBuffer,uv0).r;
    vec4 projected=projInverse*vec4(uv0*2.-1.,z*2.-1.,1.);
    vec3 ray=mat3(viewToWorld)*projected.xyz/projected.w;
    float dist=length(ray);
    vec3 dir=ray/dist;
    float depth=min(54.,dist);
    vec3 base=(shadowBasis*vec4(origin,1.)).xyz;
    vec3 stepDir=mat3(shadowBasis)*dir;
    float bright=0.;
    const int count=18;
    float dt=depth/float(count);
    float t=dither(gl_FragCoord.xy)*dt;
    for(int i=0;i<count;i++){
      vec3 pt=base+stepDir*t;
      float shadowZ=unpackRGBAToDepth(texture2D(shadows,pt.xy));
      bright+=step(pt.z,shadowZ)*exp(-t*.052);
      t+=dt;
    }
    float align=max(0.,dot(dir,lightDir));
    float integral=bright*dt*.05;
    float scatter=integral*(.16+.86*pow(align,3.)+1.5*pow(align,24.));
    vec3 color=vec3(0.);
    for(int i=0;i<5;i++){
      float a=float(i)*2.399;
      vec3 s=texture2D(colorBuffer,uv0+texel*vec2(cos(a),sin(a))*float(i)).rgb;
      float brightness=max(s.r,max(s.g,s.b));
      color+=s*smoothstep(.71,1.58,brightness);
    }
    gl_FragColor=vec4(min(color*.16,vec3(1.)),scatter);
  }
`;
const output = /* glsl */ `
  varying vec2 uv0;
  uniform sampler2D colorBuffer;
  uniform sampler2D zBuffer;
  uniform sampler2D sunRays;
  uniform vec3 beamColor;
  uniform vec2 texel;
  uniform float hit;
  uniform float quality;
  float lum(vec3 c){return dot(c,vec3(.29,.587,.114));}
  float hash(vec2 p){
    return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));
  }
  vec3 antialias(vec2 uv,vec2 px) {
    vec3 c=texture2D(colorBuffer,uv).rgb;
    vec3 a=texture2D(colorBuffer,uv+vec2(-.68,-.68)*px).rgb;
    vec3 b=texture2D(colorBuffer,uv+vec2(.68,-.68)*px).rgb;
    vec3 d=texture2D(colorBuffer,uv+vec2(-.68,.68)*px).rgb;
    vec3 e=texture2D(colorBuffer,uv+vec2(.68,.68)*px).rgb;
    vec4 l=vec4(lum(a),lum(b),lum(d),lum(e));
    float top=max(lum(c),max(max(l.x,l.y),max(l.z,l.w)));
    float bot=min(lum(c),min(min(l.x,l.y),min(l.z,l.w)));
    if(top-bot < max(.02,.23*top))return c;
    vec2 v=vec2(-l.x-l.y+l.z+l.w,l.x-l.y+l.z-l.w);
    vec2 blend=clamp(v/(min(abs(v.x),abs(v.y))+.03125*dot(l,vec4(1.))+.006),-4.,4.)*px*.32;
    vec3 filtered=.5*(texture2D(colorBuffer,uv-blend).rgb+texture2D(colorBuffer,uv+blend).rgb);
    if(lum(filtered)<bot||lum(filtered)>top)filtered=.25*(a+b+d+e);
    return mix(c,filtered,.54);
  }
  float depthAt(vec2 uv){return .028/max(.0001,1.0001-texture2D(zBuffer,uv).r);}
  float contact(vec2 p){
    float z=depthAt(p),shade=0.;
    float radius=clamp(23./max(.3,z),1.25,8.);
    for(int k=0;k<4;k++){
      float a=.7854*float(k);
      vec2 s=texel*vec2(cos(a),sin(a))*radius;
      float h=(depthAt(p+s)+depthAt(p-s))*.5;
      float delta=(z-h)/(.032*z+.06);
      shade+=smoothstep(.046,.81,delta)*(1.-smoothstep(.84,2.4,delta));
    }
    return 1.-shade*.058;
  }
  void main(){
    vec2 uv=uv0;
    vec3 c=antialias(uv,texel);
    if(quality>.5){
      vec4 beam=texture2D(sunRays,uv)*.29;
      for(int k=0;k<7;k++){
        float a=float(k)*2.4;
        beam+=texture2D(sunRays,uv+texel*vec2(cos(a),sin(a))*(2.5+float(k)))*.1014;
      }
      c*=contact(uv);
      c+=beamColor*beam.a*.35+beam.rgb*.162;
    }
    // A soft shoulder preserves the sky and sunlit foliage. Apply grading
    // in the display's perceptual range, after the light has been integrated.
    c=max(c,vec3(0.));
    c=(c*(2.20*c+.165))/(c*(2.02*c+.90)+.165);
    c=pow(c,vec3(.4545));
    float l=lum(c);
    c=mix(vec3(l),c,1.13);
    c=(c-.43)*1.13+.397;
    float shadow=1.-smoothstep(.05,.46,l);
    c+=shadow*vec3(-.004,.012,.030);
    vec2 delta=(uv-.5)*vec2(1.,.88);
    float edge=dot(delta,delta);
    c*=1.-edge*.36;
    c+=vec3(.49,-.17,-.13)*hit*edge*3.;
    c+=.007*(hash(gl_FragCoord.xy)-.5);
    gl_FragColor=vec4(clamp(c,0.,1.),1.);
  }`;

export class LightPass {
  constructor(renderer) {
    const hdr = !!renderer.extensions.has('EXT_color_buffer_float');
    this.full = new T.WebGLRenderTarget(1, 1, {
      depthTexture: new T.DepthTexture(1, 1),
      type: hdr ? T.HalfFloatType : T.UnsignedByteType,
      colorSpace: hdr ? T.LinearSRGBColorSpace : T.SRGBColorSpace,
    });
    this.haze = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.texel = new T.Vector2(1, 1);
    this.warmth = new T.Color(0xffe6bb);
    const uniforms = {
      colorBuffer: { value: this.full.texture },
      zBuffer: { value: this.full.depthTexture },
      texel: { value: this.texel },
      sunRays: { value: this.haze.texture },
      quality: { value: 1 },
      beamColor: { value: new T.Color() },
      hit: { value: 0 },
    };
    this.final = new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: output,
      depthTest: false,
      depthWrite: false,
      uniforms,
    });
    this.volumetric = new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: scatter,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        ...uniforms,
        shadows: { value: null },
        shadowBasis: { value: null },
        viewToWorld: { value: null },
        origin: { value: null },
        projInverse: { value: null },
        lightDir: { value: null },
      },
    });
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.final);
    this.quad.frustumCulled = false;
    this.cam = new T.Camera();
  }
  start(r) {
    const { width: w, height: h } = r.domElement;
    this.texel.set(1 / w, 1 / h);
    this.full.setSize(w, h);
    this.haze.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    r.setRenderTarget(this.full);
    r.clear();
  }
  finish(view) {
    const { renderer: r, cam, m, settings, run } = view;
    const u = this.volumetric.uniforms;
    u.quality.value = settings.quality === 'low' || (settings.quality === 'auto' && view.auto < 0.72) ? 0 : 1;
    u.hit.value = Math.max(0, run.invincible - 4.25) * 1.33;
    if (u.quality.value) {
      u.shadows.value = m.uniforms.shadows.value;
      u.origin.value = cam.position;
      u.lightDir.value = m.uniforms.lightDir.value;
      u.shadowBasis.value = m.uniforms.shadowBasis.value;
      u.viewToWorld.value = cam.matrixWorld;
      u.projInverse.value = cam.projectionMatrixInverse;
      u.beamColor.value.copy(m.uniforms.lightTint.value).multiply(this.warmth);
      r.setRenderTarget(this.haze);
      r.clear();
      this.quad.material = this.volumetric;
      r.render(this.quad, this.cam);
    }
    r.setRenderTarget(null);
    r.clear();
    this.quad.material = this.final;
    r.render(this.quad, this.cam);
  }
  dispose() {
    this.full.dispose();
    this.haze.dispose();
    this.quad.geometry.dispose();
    this.final.dispose();
    this.volumetric.dispose();
  }
}
