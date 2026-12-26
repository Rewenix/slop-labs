import * as T from './three.module.min.js';

export function randomSource(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

function texture(data, size) {
  const map = new T.DataTexture(data, size, size);
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Periodic pigment, mineral bloom, chitin relief and freckles. Triplanar
// sampling keeps the markings continuous across the shell and leg seams.
function chitinTexture() {
  const rnd = randomSource(112374);
  const size = 512, count = size * size;
  const pixels = new Uint8Array(count * 4);
  const field = new Float32Array(count);
  const fade = a => a * a * (3 - 2 * a);
  function layer(n, amplitude) {
    const grid = Float32Array.from({ length:n*n }, () => rnd() * 2 - 1);
    for (let j = 0; j < size; j++) {
      const t = j * n / size, iy = t | 0, fy = fade(t - iy);
      const a = iy*n, b = ((iy+1)%n)*n;
      for (let i = 0; i < size; i++) {
        const s = i * n / size, x = s | 0, fx = fade(s - x), next = (x+1)%n;
        const row1 = grid[a+x] * (1-fx) + grid[a+next]*fx;
        const row2 = grid[b+x] * (1-fx) + grid[b+next]*fx;
        field[j*size+i] += (row1*(1-fy)+row2*fy)*amplitude;
      }
    }
  }
  const specs = [
    [[3,.49],[7,.34],[14,.29],[28,.2],[67,.14],[143,.09],[320,.06]],
    [[9,.36],[18,.41],[39,.32],[84,.27],[164,.18],[340,.12]],
    [[21,.14],[66,.29],[138,.34],[275,.31],[512,.32]]
  ];
  specs.forEach((octaves, k) => {
    field.fill(0);
    for (const [n, amplitude] of octaves) layer(n, amplitude);
    for (let i = 0; i < count; i++) pixels[4*i+k] = Math.max(0, Math.min(255, 128+130*field[i]));
  });
  for (let j = 0; j < 3400; j++) {
    const x = rnd()*size, y = rnd()*size, r = .55 + Math.pow(rnd(), 3)*3.1;
    const strength = (.26 + .74*rnd())*255;
    for (let a = Math.floor(y-r); a <= y+r; a++) for (let b = Math.floor(x-r); b <= x+r; b++) {
      const d = Math.sqrt((x-b)**2 + (y-a)**2)/r;
      const i = (((a & 511)*size+(b & 511))<<2)+3;
      pixels[i] = Math.max(pixels[i], Math.min(1, (1-d)*2.1)*strength);
    }
  }
  const map = texture(pixels,size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return map;
}

export const vertexShader = `
precision highp float;
attribute vec4 coat;
varying vec3 surface;
varying vec3 localPos;
varying vec3 localNormal;
varying vec3 worldNormal;
varying vec4 tint;
void main(){
  vec4 p = modelMatrix * vec4(position,1.0);
  surface = p.xyz;
  localPos = position;
  localNormal = normal;
  worldNormal = mat3(modelMatrix)*normal;
  tint = coat;
  gl_Position = projectionMatrix * viewMatrix * p;
}
`;

export const fragmentShader = `
precision highp float;
uniform sampler2D grain;
varying vec3 surface;
varying vec3 localPos;
varying vec3 localNormal;
varying vec3 worldNormal;
varying vec4 tint;
vec4 pattern(vec3 p, vec3 w){
  return texture2D(grain, p.yz)*w.x + texture2D(grain,p.zx)*w.y + texture2D(grain,p.xy)*w.z;
}
float panel(vec3 r, vec3 center, vec2 size, float softness){
  vec3 v = normalize(center);
  vec3 x = normalize(cross(v,vec3(0.,1.,0.)));
  vec3 y = cross(v,x);
  float z = dot(r,v);
  vec2 q = abs(vec2(dot(r,x),dot(r,y))) / size;
  return smoothstep(.18,.84,z)*(1.-smoothstep(.75-softness,1.+softness,pow(pow(q.x,4.)+pow(q.y,4.),.25)));
}
void main(){
  vec3 w = abs(normalize(localNormal));
  w = w*w*w*w;
  w /= max(dot(w,vec3(1.)),.0001);
  vec4 bark = pattern(localPos*.54,w);
  vec4 fleck = pattern(localPos*1.17+vec3(.11,.47,.54),w);
  vec3 V = normalize(cameraPosition - surface);
  vec3 N = normalize(worldNormal);
  float eye = smoothstep(1.25,1.84,tint.z);
  float black = smoothstep(.05,.93,tint.z+(bark.y-.5)*.24);
  float ivory = smoothstep(.02,1.0,tint.y+(bark.r-.5)*.23+(bark.g-.5)*.17);
  float relief = .0067*(bark.b+.35*bark.g+.35*bark.a+.44*fleck.b+.12*fleck.a);
  vec3 dx = dFdx(surface), dy = dFdy(surface);
  vec3 hx = cross(dy,N), hy = cross(N,dx);
  float det = dot(dx,hx);
  vec3 grad = (dFdx(relief)*hx + dFdy(relief)*hy)*sign(det);
  float rough = (1.-.84*eye)*(1.-.36*black)*(.96-.3*ivory);
  N = normalize(N-grad*rough/max(abs(det),.0000001));

  float m = .72*bark.r+.28*bark.g;
  vec3 shell = mix(vec3(.433,.063,.029),vec3(.925,.274,.096),smoothstep(.08,.99,m));
  shell += vec3(.155,.094,.062)*(bark.g-.5) + .08*(fleck.b-.5);
  shell *= 1.-.43*smoothstep(.71,.96,bark.a);
  shell = mix(shell,vec3(1.,.657,.344),.61*smoothstep(.666,.887,bark.g)*smoothstep(.364,.66,bark.r));
  shell = mix(shell,vec3(1.,.775,.509),.58*smoothstep(.35,.91,fleck.a));
  vec3 enamel = mix(vec3(.885,.485,.26),vec3(1.,.939,.804),clamp(.24+.78*bark.r+.18*fleck.g,0.,1.));
  vec3 dark = mix(vec3(.065,.036,.034),vec3(.215,.098,.064),bark.r*fleck.g);
  vec3 base = mix(mix(shell,enamel,ivory),mix(dark,vec3(.045,.024,.021),eye),black);
  base *= tint.x;

  vec3 key = normalize(vec3(-.57,.98,.63));
  vec3 rim = normalize(vec3(.6,.64,-.83));
  vec3 fill = normalize(vec3(.75,.31,.52));
  float facing = clamp(dot(N,V),0.,1.);
  float ao = clamp(tint.w,0.,1.);
  vec3 light = vec3(.36,.285,.245) + vec3(.12,.19,.22)*N.y;
  light += vec3(.88,.884,.838)*max(0.,(dot(N,key)+.15)/1.15);
  light += vec3(.40,.442,.46)*max(0.,dot(N,rim));
  light += vec3(.24,.205,.185)*max(0.,dot(N,fill));
  light += vec3(.15,.128,.116)*max(0.,-N.y);
  vec3 color = pow(max(base,vec3(.001)), vec3(2.2))*light*ao;
  vec3 R = reflect(-V,N);
  float spec = .911+.19*black+.52*eye;
  float fresnel = .041+.58*pow(1.-facing,4.2);
  float polish = mix(.59,.06,eye);
  float shine = panel(R,vec3(-.68,1.,.51),vec2(.435,.205),polish);
  shine += .83*panel(R,vec3(.53,.73,-.84),vec2(.56,.13),polish);
  shine += .3*panel(R,vec3(.87,.41,.59),vec2(.16,.32),polish);
  shine += .28*pow(max(dot(N,normalize(key+V)),0.),12.);
  vec3 reflection = vec3(.022+.065*max(0.,R.y)+shine*2.35);
  color += reflection*spec*fresnel*pow(ao,.66);
  color += eye*.55*pow(max(dot(N,normalize(key+V)),0.),96.);
  vec3 srgb = pow(max(color,vec3(.0)),vec3(1./2.2));
  gl_FragColor = vec4(srgb,1.);
}
`;

export function shellMaterial() {
  return new T.ShaderMaterial({
    uniforms:{ grain:{value:chitinTexture()} },
    vertexShader, fragmentShader, extensions:{derivatives:true}
  });
}

// Rasterize a light-space depth buffer on the CPU. Ambient visibility is
// baked onto the articulated parts once, so it remains stable when orbiting.
function raster(xy, index, buffer, size) {
  for (let k=0; k<index.length; k+=3) {
    const a=3*index[k], b=3*index[k+1], c=3*index[k+2];
    const ax=xy[a], ay=xy[a+1], az=xy[a+2];
    const bx=xy[b], by=xy[b+1], cx=xy[c], cy=xy[c+1];
    const u=bx-ax,v=by-ay,s=cx-ax,t=cy-ay;
    const den=u*t-s*v;
    if (Math.abs(den)<.002) continue;
    const i0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),i1=Math.min(size-1,Math.floor(Math.max(ax,bx,cx)));
    const j0=Math.max(0,Math.ceil(Math.min(ay,by,cy))),j1=Math.min(size-1,Math.floor(Math.max(ay,by,cy)));
    const db=xy[b+2]-az, dc=xy[c+2]-az;
    for (let y=j0;y<=j1;y++) for (let x=i0;x<=i1;x++) {
      const tx=x-ax,ty=y-ay;
      const h=(tx*t-ty*s)/den, l=(ty*u-tx*v)/den;
      if (h<0 || l<0 || h+l>1) continue;
      const i=y*size+x;
      buffer[i]=Math.max(buffer[i],az+h*db+l*dc);
    }
  }
}

function visibility(parts, size=384, samples=26) {
  const dist=size/10.25;
  const buffer=new Float32Array(size*size);
  const dir=new T.Vector3(), right=new T.Vector3(), up=new T.Vector3();
  for (let i=0;i<samples;i++) {
    const h=(i+.5)*2/samples-1,a=i*2.39996323,r=Math.sqrt(1-h*h);
    dir.set(r*Math.cos(a),h,r*Math.sin(a));
    right.set(-dir.z,0,dir.x).normalize();
    up.crossVectors(dir,right);
    buffer.fill(-100);
    for (const {xyz,proj,index} of parts) {
      for (let p=0;p<xyz.length;p+=3) {
        const x=xyz[p], y=xyz[p+1]-.92, z=xyz[p+2];
        proj[p]=(x*right.x+z*right.z)*dist+size/2;
        proj[p+1]=(x*up.x+y*up.y+z*up.z)*dist+size/2;
        proj[p+2]=x*dir.x+y*dir.y+z*dir.z;
      }
      raster(proj,index,buffer,size);
    }
    for (const {proj,normal,shade,total} of parts) {
      for (let p=0,j=0;p<proj.length;p+=3,j++) {
        const alignment=normal[p]*dir.x+normal[p+1]*dir.y+normal[p+2]*dir.z;
        if(alignment<=.02) continue;
        total[j]+=alignment;
        const at=Math.round(proj[p])+size*Math.round(proj[p+1]);
        const d=buffer[at]-proj[p+2];
        if(d>.018/Math.max(.24,alignment)) shade[j]+=alignment/(1+.35*d*d);
      }
    }
  }
  for(const {shade,total,index,coat,xyz} of parts) {
    const tmp=new Float32Array(shade.length), n=new Uint16Array(shade.length);
    for(let i=0;i<index.length;i++) n[index[i]]+=2;
    for(let i=0;i<shade.length;i++) shade[i]=shade[i]/(total[i]||1);
    for(let iter=0;iter<2;iter++) {
      tmp.fill(0);
      for(let i=0;i<index.length;i+=3) {
        const a=index[i],b=index[i+1],c=index[i+2];
        tmp[a]+=shade[b]+shade[c];
        tmp[b]+=shade[c]+shade[a];
        tmp[c]+=shade[a]+shade[b];
      }
      for(let i=0;i<shade.length;i++) shade[i]=shade[i]*.32+.68*tmp[i]/(n[i]||1);
    }
    for(let i=0;i<shade.length;i++) {
      const ground=.75+.25*Math.min(xyz[i*3+1]/.72,1);
      coat[i*4+3]=(.11+.89*Math.pow(1-Math.min(.99,shade[i]),1.68))*ground;
    }
  }
}

function blur(data,size,r) {
  const tmp=new Float32Array(data.length);
  for(let pass=0;pass<4;pass++) {
    const src=pass%2 ? tmp:data, dst=pass%2 ? data:tmp;
    for(let y=0;y<size;y++) {
      let sum=0;
      for(let x=-r;x<size;x++) {
        if(x+r<size) sum+=src[y*size+x+r];
        if(x>r) sum-=src[y*size+x-r-1];
        if(x>=0) dst[x*size+y]=sum/(2*r+1);
      }
    }
  }
}

function shadows(parts, size=640) {
  const buffer=new Float32Array(size*size), accumulator=new Float32Array(size*size);
  const pixels=new Uint8Array(size*size*4);
  for(const [sx,sz,height,softness,opacity] of [
    [.27,-.32,3,15,.20],[.03,-.05,3,32,.16],[0,0,.85,15,.17],
    [0,0,.25,5,.24],[0,0,.065,1,.41]
  ]) {
    buffer.fill(-10);
    for(const {xyz,proj,index} of parts) {
      for(let p=0;p<xyz.length;p+=3) {
        const x=xyz[p],y=xyz[p+1],z=xyz[p+2];
        proj[p]=(x+y*sx)*(size/12)+size/2;
        proj[p+1]=(-z-y*sz)*(size/12)+size/2;
        proj[p+2]=-y;
      }
      raster(proj,index,buffer,size);
    }
    for(let i=0;i<buffer.length;i++) buffer[i]=Math.min(1,Math.max(0,1.64*(1+buffer[i]/height)));
    blur(buffer,size,softness);
    for(let i=0;i<buffer.length;i++) accumulator[i]+=buffer[i]*opacity;
  }
  for(let i=0;i<buffer.length;i++) {
    pixels[i*4]=57; pixels[i*4+1]=33; pixels[i*4+2]=18;
    pixels[i*4+3]=Math.min(255,Math.round(255*accumulator[i]));
  }
  return floorMesh(pixels,size);
}

function floorMesh(pixels,size) {
  const map=texture(pixels,size);
  map.colorSpace=T.SRGBColorSpace;
  const plane=new T.Mesh(new T.PlaneGeometry(12,12),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  plane.rotation.x=-Math.PI/2;
  plane.position.y=-.018;
  return plane;
}

// visibility.bin contains one byte of occlusion for each vertex followed
// by the 640 × 640 shadow mask. A missing cache is safe to regenerate.
function restore(root,cache) {
  let offset=0;
  const meshes=[];
  root.traverse(obj=>{if(obj.isMesh)meshes.push(obj)});
  const count=meshes.reduce((n,m)=>n+m.geometry.attributes.coat.count,0);
  if(cache.length!==count+640*640)return null;
  for(const mesh of meshes) {
    const attr=mesh.geometry.attributes.coat;
    for(let i=0;i<attr.count;i++)attr.setW(i,cache[offset++]/255);
  }
  const pixels=new Uint8Array(640*640*4);
  for(let i=0;i<pixels.length;i+=4) {
    pixels[i]=57; pixels[i+1]=33; pixels[i+2]=18; pixels[i+3]=cache[offset++];
  }
  return floorMesh(pixels,640);
}

export async function lightCache() {
  if(typeof DecompressionStream==='undefined')return null;
  try {
    const r=await fetch(new URL('./visibility.bin',import.meta.url));
    if(!r.ok||!r.body)return null;
    const stream=r.body.pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {return null}
}

export function bake(root,cache) {
  if(cache) {
    const result=restore(root,cache);
    if(result)return result;
  }
  root.updateMatrixWorld(true);
  const parts=[];
  root.traverse(obj=>{
    if(!obj.isMesh) return;
    const g=obj.geometry;
    const xyz=g.attributes.position.clone().applyMatrix4(obj.matrixWorld).array;
    const normal=g.attributes.normal.clone().transformDirection(obj.matrixWorld).array;
    parts.push({xyz, normal,index:g.index.array,coat:g.attributes.coat.array,
      proj:new Float32Array(xyz.length), shade:new Float32Array(xyz.length/3),total:new Float32Array(xyz.length/3)});
  });
  visibility(parts);
  return shadows(parts);
}
