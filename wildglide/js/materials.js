import * as T from '../vendor/three.module.min.js';

const vertex = /* glsl */ `
  attribute float weight;
  uniform float seconds;
  varying vec2 tex;
  varying vec3 pos;
  varying vec3 N;
  varying vec3 tint;
  varying float mask;
  void main() {
    pos=position;
    N=normal;
    tint=color;
    #ifdef SPRIG
      pos=(instanceMatrix*vec4(position,1.)).xyz;
      N=normalize(mat3(instanceMatrix)*normal);
      tint*=instanceColor;
    #endif
    #ifdef WIND
      float breeze=.60*sin(pos.x*.29+pos.z*.24+seconds*1.65)
                 +.25*sin(pos.z*.78-pos.y*.91+seconds*3.1)
                 +.15*cos(pos.x*1.34+pos.y*1.7+seconds*4.5);
      pos+=vec3(.12,.046,.039)*weight*breeze;
    #endif
    tex=uv;
    mask=weight;
    gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
  }`;

export const common = /* glsl */ `
  #include <packing>
  uniform vec3 lightDir;
  uniform vec3 lightTint;
  uniform vec3 mist;
  uniform float density;
  uniform mat4 shadowBasis;
  uniform sampler2D shadows;
  uniform float shadowSize;
  uniform float seconds;
  uniform float season;
  uniform float climbing;
  varying vec2 tex;
  varying vec3 pos;
  varying vec3 N;
  varying vec3 tint;
  varying float mask;
  float hash(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*.1031);
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
  }
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
               mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
  }
  float shadowTest(vec2 uv, float z){
    float readDepth=unpackRGBAToDepth(texture2D(shadows,uv));
    return smoothstep(-.0001,.00014,readDepth-z);
  }
  float canopy(vec3 point){
    vec3 proj=(shadowBasis*vec4(point,1.)).xyz;
    if(min(proj.x,proj.y)<.001 || max(proj.x,proj.y)>.999)return .58;
    #ifdef ECONOMY
      return shadowTest(proj.xy,proj.z-.000235);
    #endif
    vec2 xy=proj.xy*shadowSize-.5;
    float z=proj.z-.000235;
    vec2 f=fract(xy),uv=(floor(xy)+.5)/shadowSize;
    float x=1./shadowSize;
    float a=shadowTest(uv,z),b=shadowTest(uv+vec2(x,0.),z),
          c=shadowTest(uv+vec2(0.,x),z),d=shadowTest(uv+x,z);
    return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
  }
  vec3 air(vec3 radiance){
    vec3 ray=pos-cameraPosition;
    float dist=length(ray);
    float forward=max(0.,dot(ray/max(.001,dist),lightDir));
    float glow=pow(forward,5.);
    float k=density*max(0.,dist-3.);
    float amount=1.-exp(-k*k*.83-k*.047);
    vec3 haze=mix(mist,lightTint*1.19,glow*.62);
    return mix(radiance,haze,amount)+lightTint*pow(forward,44.)*min(.12,dist*.003);
  }
  vec3 mapped(vec3 n,vec2 uv,vec3 norm){
    vec3 q0=dFdx(pos), q1=dFdy(pos);
    vec2 s0=dFdx(uv),s1=dFdy(uv);
    vec3 t=cross(q1,n),b=cross(n,q0);
    vec3 T=t*s0.x+b*s1.x;
    vec3 B=t*s0.y+b*s1.y;
    float scale=inversesqrt(max(1.e-14,max(dot(T,T),dot(B,B))));
    return normalize(n*norm.z+scale*(T*norm.x+B*norm.y));
  }
  vec3 lit(vec3 albedo,vec3 normal,float occlusion,float shadow,float shine){
    vec3 viewDir=normalize(cameraPosition-pos);
    float vertical=clamp(normal.y*.5+.5,0.,1.);
    float d=max(0.,dot(normal,lightDir));
    vec3 hemi=mix(vec3(.136,.117,.086),vec3(.375,.455,.493),vertical)*.91;
    vec3 direct=lightTint*(1.46*d+.043);
    float spec=pow(max(0.,dot(normalize(lightDir+viewDir),normal)),24.)*shine;
    return albedo*(hemi*occlusion+shadow*direct)+shadow*lightTint*spec;
  }
`;
const out = /* glsl */ `
    gl_FragColor=vec4(air(result),1.);
    #include <colorspace_fragment>
  }`;
const solid =
  common +
  /* glsl */ `
  uniform sampler2D baseTex;
  uniform sampler2D normalTex;
  uniform sampler2D undergrowth;
  void main() {
    vec3 detail=texture2D(baseTex,tex).rgb;
    vec3 bump=texture2D(normalTex,tex).xyz*2.-1.;
    vec3 n=normalize(N);
    vec3 diffuse=detail*tint;
    #ifdef WOOD
      bump.xy*=.87;
      float mossWeight=mask;
      if(mask<-.5){
        bool twig=mask< -2.;
        if(twig){
          float distanceFromEye=length(pos-cameraPosition);
          float clearance=mix(.38,.82,climbing);
          float fade=smoothstep(clearance,clearance+.45,distanceFromEye);
          if(fade<1.&&fade<hash(gl_FragCoord.xy))discard;
        }
        mossWeight=twig?0.:-mask-1.;
      }
      if(mossWeight>.005){
        float moss=smoothstep(.35,.76,noise(pos.xz*1.62+pos.y*.91)+.17*noise(pos.xy*6.2));
        moss*=mossWeight*smoothstep(-.6,.38,n.y+.31);
        vec3 lichen=texture2D(undergrowth,tex*1.29).rgb;
        diffuse=mix(diffuse,lichen*vec3(.43,.88,.25),moss*.87);
      }
    #else
      bump.xy*=.72;
    #endif
    vec3 surface=mapped(n,tex,bump);
    float visibility=canopy(pos+n*.034);
    vec3 result=lit(diffuse,surface,.9,visibility,.015);
` +
  out;
const foliage =
  common +
  /* glsl */ `
  uniform sampler2D baseTex;
  void main() {
    vec4 leaf=texture2D(baseTex,tex);
    float alpha=leaf.a;
    vec3 view=cameraPosition-pos;
    float d=length(view);
    #if defined(BOUGH) || defined(SPRIG)
      // Keep a narrow sightline through the nearest foliage. A leaf
      // brushing the edge of the player's vision can still pass close by.
      float ahead=smoothstep(.819,.998,(mat3(viewMatrix)*view).z/max(d,.01));
    #endif
    #ifdef BOUGH
      // An opening in the canopy around the eyes keeps the flight path readable.
      vec3 plane=normalize(cross(dFdx(pos),dFdy(pos)));
      float edge=abs(dot(plane,view/d));
      alpha*=smoothstep(3.21,6.65,d-.96*ahead);
      alpha*=mix(smoothstep(.04,.31,edge),1.,smoothstep(4.,8.,d));
    #endif
    #ifdef GROUND_COVER
      // Soft leaves can bend out of the way of the squirrel's face and
      // forearms without making the supporting limb disappear.
      if(d<1.38)alpha*=smoothstep(.21+.49*climbing,.74+.64*climbing,d);
    #endif
    #ifdef SPRIG
      alpha*=smoothstep(.75,2.13,d-2.37*ahead)*(1.-smoothstep(5.89,7.44,d));
    #endif
    if(alpha<.366)discard;
    vec3 n=normalize(N);
    float back=pow(max(0.,dot(-view/d,lightDir)),4.);
    #ifdef IMPOSTOR
      vec3 result=leaf.rgb*tint*.85;
    #else
      float w;
      #ifdef ECONOMY
        w=d>28. ? .56 : canopy(pos+lightDir*.13);
      #else
        w=d>50. ? .56 : canopy(pos+lightDir*.13);
      #endif
      float side=dot(n,lightDir);
      vec3 base=leaf.rgb;
      #if defined(BOUGH) || defined(SPRIG)
        float gray=dot(base,vec3(.29,.64,.07));
        base=mix(base,gray*vec3(.89,1.,.51),.31);
        float diffuse=.57+max(0.,side)*.54;
        vec3 ambient=vec3(.25,.36,.33);
        vec3 transmission=lightTint*(diffuse+back*.81);
      #else
        vec3 ambient=vec3(.39,.47,.49);
        float diffuse=.65+.26*side;
        vec3 transmission=lightTint*(diffuse+back*.53);
      #endif
      vec3 result=base*tint*(ambient+w*transmission);
    #endif
` +
  out;
const terrain =
  common +
  /* glsl */ `
  uniform sampler2D floorA;
  uniform sampler2D floorB;
  uniform sampler2D floorC;
  uniform sampler2D nA;
  uniform sampler2D nB;
  uniform sampler2D nC;
  void main() {
    vec2 uv=pos.xz*.285;
    float patchiness=noise(pos.xz*.42);
    float path=1.-smoothstep(.35,2.25,tint.r+.93*(patchiness-.5));
    float leafy=smoothstep(.25,.68,.18+.66*noise(pos.xz*.25)+.14*patchiness+.14*season);
    vec2 u2=mat2(.8,.6,-.6,.8)*uv*.91;
    vec3 a=texture2D(floorA,uv).rgb*vec3(.59,.87,.45);
    vec3 b=texture2D(floorB,u2).rgb*vec3(.99,.88,.58);
    vec3 c=texture2D(floorC,uv*.84).rgb*vec3(1.,.89,.8);
    vec3 diffuse=mix(mix(a,b,leafy),c,path);
    vec3 bumpA=texture2D(nA,uv).rgb;
    vec3 bumpB=texture2D(nB,u2).rgb;
    vec3 bumpC=texture2D(nC,uv*.84).rgb;
    vec3 bump=mix(mix(bumpA,bumpB,leafy),bumpC,path)*2.-1.;
    bump.xy*=.77;
    vec3 n=normalize(N);
    vec3 normal=mapped(n,uv,bump);
    diffuse*=tint.b*(.85+.22*patchiness);
    float shade=canopy(pos+.044*n);
    vec3 result=lit(diffuse,normal,tint.g,shade,.018);
` +
  out;

export async function makeTextures(renderer, low) {
  const loader = new T.TextureLoader();
  const maxA = Math.min(low ? 2 : 6, renderer.capabilities.getMaxAnisotropy());
  const textures = {};
  const mats = ['oak', 'pine', 'ash', 'maple', 'stone', 'moss', 'leaves', 'path'];
  await Promise.all(
    [...mats, ...mats.map((k) => k + '-n'), 'sky', 'boughs', 'plants', 'woodline'].map(async (key) => {
      const t = await loader.loadAsync(new URL('../art/' + key + '.webp', import.meta.url).href);
      if (low) {
        // Most mobile views are fill-limited. Bound resident texture memory
        // while reserving the highest density for the bark under the paws.
        const limit =
          key === 'sky'
            ? 1536
            : key === 'plants' || key === 'boughs'
              ? 1024
              : ['oak', 'pine', 'ash', 'maple'].includes(key)
                ? 768
                : 512;
        const { width: w, height: h } = t.image;
        const scale = limit / Math.max(w, h);
        if (scale < 1) {
          const c = document.createElement('canvas');
          c.width = Math.round(w * scale);
          c.height = Math.round(h * scale);
          const ctx = c.getContext('2d');
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(t.image, 0, 0, c.width, c.height);
          t.image = c;
        }
      }
      if (!key.endsWith('-n')) t.colorSpace = T.SRGBColorSpace;
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.anisotropy =
        key === 'sky' || key === 'woodline' || (low && ['boughs', 'plants'].includes(key))
          ? 1
          : key === 'boughs' || key === 'plants'
            ? Math.min(2, maxA)
            : maxA;
      textures[key] = t;
    })
  );
  return textures;
}

export function woodlandMaterials(map, textures, sun, low) {
  const lightDir = sun.position.clone().normalize();
  const uniforms = {
    seconds: { value: 0 },
    shadowBasis: { value: sun.shadow.matrix },
    shadowSize: { value: sun.shadow.mapSize.x },
    shadows: { value: null },
    season: { value: map.id },
    climbing: { value: 0 },
    lightDir: { value: lightDir },
    lightTint: { value: sun.color },
    mist: { value: new T.Color(map.fog) },
    density: { value: map.fogDensity },
  };
  function make(shader, defines, extra, side = T.FrontSide) {
    return new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: shader,
      side,
      defines: low ? { ...defines, ECONOMY: 1 } : defines,
      vertexColors: true,
      uniforms: { ...uniforms, ...extra },
    });
  }
  function wood(key) {
    return make(solid, key === 'stone' ? {} : { WOOD: 1 }, {
      baseTex: { value: textures[key] },
      normalTex: { value: textures[key + '-n'] },
      undergrowth: { value: textures.moss },
    });
  }
  function green(key, flag) {
    const m = make(
      foliage,
      flag === 'IMPOSTOR' ? { IMPOSTOR: 1 } : { WIND: 1, [flag]: 1 },
      { baseTex: { value: textures[key] } },
      T.DoubleSide
    );
    // The automatic static depth pass uses this same atlas silhouette.
    m.map = textures[key];
    m.alphaTest = 0.78;
    m.shadowSide = T.DoubleSide;
    return m;
  }
  return {
    uniforms,
    tree: ['oak', 'ash', 'pine', 'maple'].map(wood),
    rock: wood('stone'),
    leaves: green('boughs', 'BOUGH'),
    plants: green('plants', 'GROUND_COVER'),
    details: green('plants', 'SPRIG'),
    distant: green('woodline', 'IMPOSTOR'),
    floor: make(
      terrain,
      {},
      {
        floorA: { value: textures.moss },
        floorB: { value: textures.leaves },
        floorC: { value: textures.path },
        nA: { value: textures['moss-n'] },
        nB: { value: textures['leaves-n'] },
        nC: { value: textures['path-n'] },
      }
    ),
  };
}
