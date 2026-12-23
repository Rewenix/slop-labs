// Run node .tools/bake.mjs after changing the geometry. Only built-ins are
// required. The gallery builder omits this directory from the published site.
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { buildCrab } from '../specimen.js';

const save = (name, data) => writeFileSync(new URL('../' + name, import.meta.url), data);
const { meshes } = buildCrab();
const { min, max, floor, sqrt, cos, sin, abs } = Math;
const size = 896, width = 12, scale = size / width, half = size / 2;
const steps = 480, maskSize = 640;

function writeMask(pixels) {
  function int(n) {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32BE(n);
    return bytes;
  }
  function chunk(name, data) {
    const b = Buffer.concat([Buffer.from(name),data]);
    return Buffer.concat([int(data.length), b, int(crc32(b))]);
  }
  const bytes = Buffer.alloc(maskSize * (maskSize + 1));
  for (let y=0; y<maskSize; y++) {
    for (let x=0; x<maskSize; x++) bytes[y*(maskSize+1)+x+1] = pixels[y*maskSize+x];
  }
  save('shadow.png', Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([int(maskSize), int(maskSize),Buffer.from([8,0,0,0,0])])),
    chunk('IDAT',deflateSync(bytes)), chunk('IEND',Buffer.alloc(0))]));
}

// Rasterize an orthographic depth map for each sample on the sphere.
// This also gives us a cosine-weighted visibility integral on the floor.
const positions = [], normals = [], indices = [];
for (const {geometry, name} of meshes) {
  const offset = positions.length / 3;
  if (name !== 'setae') {
    for (const i of geometry.index.array) indices.push(i + offset);
  }
  for (const p of geometry.attributes.position.array) positions.push(p);
  for (const n of geometry.attributes.normal.array) normals.push(n);
}
const vertices = positions.length / 3;
const screen = new Float32Array(positions.length);
const depths = new Float32Array(size * size);
const blocked = new Float32Array(vertices);
const sums = new Float32Array(vertices);
const mask = new Float32Array(maskSize ** 2);
let total = 0;
function rasterize() {
  depths.fill(-100);
  for (let i=0; i<indices.length; i+=3) {
    const a=indices[i]*3, b=indices[i+1]*3, c=indices[i+2]*3;
    const x=screen[a], y=screen[a+1], z=screen[a+2];
    const x1=screen[b], y1=screen[b+1], x2=screen[c], y2=screen[c+1];
    const dx=x1-x, dy=y1-y, ex=x2-x, ey=y2-y;
    const area=dx*ey-dy*ex;
    if (abs(area)<.00001) continue;
    const minX = floor(min(x, x1, x2)), maxX = floor(max(x, x1, x2));
    const minY = floor(min(y, y1, y2)), maxY = floor(max(y, y1, y2));
    for (let row=minY; row<=maxY; row++) {
      const cy=row+.5-y;
      for (let col=minX; col<=maxX; col++) {
        const cx=col+.5-x;
        const u=(cx*ey-cy*ex)/area, v=(cy*dx-cx*dy)/area;
        if (u>=0 && v>=0 && u+v<=1) {
          const index=row*size+col;
          const depth = z + u*(screen[b+2]-z) + v*(screen[c+2]-z);
          if (depth>depths[index]) depths[index]=depth;
        }
      }
    }
  }
}

for (let d=0; d<steps; d++) {
  const y=(d+.5)*2/steps-1, r=sqrt(1-y*y), a=d*2.39996323;
  const x=r*cos(a), z=r*sin(a);
  const ax=sin(a), az=-cos(a), bx=y*az, bz=-y*ax;
  for (let i=0; i<positions.length; i+=3) {
    const u=positions[i], v=positions[i+1], w=positions[i+2];
    screen[i]=half + scale*(ax*u + az*w);
    screen[i+1]=half + scale*(bx*u + r*v + bz*w);
    screen[i+2]=x*u + y*v + z*w;
  }
  rasterize();
  for (let j=0; j<vertices; j++) {
    const i=3*j;
    const weight=x*normals[i]+y*normals[i+1]+z*normals[i+2];
    if (weight<=0) continue;
    sums[j]+=weight;
    const dist=depths[floor(screen[i])+size*floor(screen[i+1])]-screen[i+2];
    if (dist*weight>.011) blocked[j]+=weight/(1+.24*dist);
  }
  if (y<.09) continue;
  const light= y * (1 + 6*max(0, -.54*x + .819*y + .17*z)**12);
  total+=light;
  for(let j=0; j<maskSize; j++) {
    const w=width*((j+.5)/maskSize-.5);
    for(let i=0; i<maskSize; i++) {
      const u=width*((i+.5)/maskSize-.5);
      const ix=floor(half+scale*(ax*u+az*w)), iy=floor(half+scale*(bx*u+bz*w));
      if(ix<0||ix>=size||iy<0||iy>=size) continue;
      const dist=depths[iy*size+ix] - (x*u+z*w);
      if(dist>0) mask[i+j*maskSize]+=light/(1+.145*dist);
    }
  }
}

save('occlusion.bin',Uint8Array.from(sums,(s,i)=>s ? 255*(1-blocked[i]/s) : 204));
const smooth = new Float32Array(mask.length);
for (let pass=0;pass<6;pass++) {
  for (let j=0;j<mask.length;j++) {
    const stride=pass%2 ? maskSize : 1;
    const radius=1+floor(5*max(0,1-mask[j]/total*1.95));
    let sum=0;
    for (let t=-radius;t<=radius;t++) sum+=mask[j+t*stride]||0;
    smooth[j]=sum/(2*radius+1);
  }
  mask.set(smooth);
}
writeMask(Uint8Array.from(mask,s=>min(255,255*s/total)));
