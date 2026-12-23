import * as T from './vendor/three.module.min.js';

// A tileable RGBA texture. R is cloudy pigment, G is the cuticle's pebbled
// relief, B stores the colour of the flecks and A their irregular edges.
function cuticle() {
  const size = 512, count = size * size;
  const pixels = new Uint8ClampedArray(count * 4);
  let seed = 103;
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  const index = (x, y) => 4 * ((x & 511) + (y & 511) * size);
  const smooth = v => v * v * (3 - 2 * v);
  const field = new Float32Array(count);
  for (let n = 4; n <= 256; n *= 2) {
    const grid = Float32Array.from({length:n*n}, () => random() - .5);
    const amplitude = 160 * (n / 4) ** (-.37);
    for (let y = 0; y < size; y++) {
      const gy = y * n / size, iy = Math.floor(gy), t = smooth(gy - iy);
      for (let x = 0; x < size; x++) {
        const gx = x * n / size, ix = Math.floor(gx), u = smooth(gx - ix);
        const j = (ix + 1) % n, k = ((iy + 1) % n) * n;
        const a = grid[iy*n+ix] * (1-u) + grid[iy*n+j] * u;
        const b = grid[k+ix] * (1-u) + grid[k+j] * u;
        field[y*size+x] += ((1-t) * a + t * b) * amplitude;
      }
    }
  }
  for (let i=0; i<count; i++) {
    pixels[i*4] = 128 + field[i];
    pixels[i*4+1] = 56 + random() * 65;
    pixels[i*4+2] = 128;
  }
  for (let i=0; i<18900; i++) {
    const x = random() * size, y = random() * size, r = 1.1 + random() ** 2 * 2.8;
    const value = random(), factor = random() < .4 ? -1 : 1;
    const spot = random() < .32;
    for (let b=Math.floor(y-r); b<=y+r; b++) {
      for (let a=Math.floor(x-r); a<=x+r; a++) {
        const f = 1-((x-a)**2+(y-b)**2)/(r*r);
        if (f <= 0) continue;
        const j = index(a,b);
        pixels[j+1] += f * 116 * factor;
        if (spot) {
          pixels[j+2] = value * 255;
          pixels[j+3] = 255 * Math.min(1, f * 2);
        }
      }
    }
  }
  const tex = new T.DataTexture(new Uint8Array(pixels.buffer), size, size);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function shellMaterial() {
  return new T.ShaderMaterial({
    uniforms:{ noiseMap:{value:cuticle()} },
    side:T.DoubleSide,
    vertexShader:`
      attribute vec4 pigment;
      attribute float ao;
      varying vec3 vLocal, vNormal, vRestNormal, vWorld;
      varying vec4 vPigment;
      varying float vAO;
      void main() {
        vec4 p = modelMatrix * vec4(position,1.);
        vLocal = position;
        vWorld = p.xyz;
        vNormal = mat3(modelMatrix) * normal;
        vRestNormal = normal;
        vPigment = vec4(pigment.rgb/255.,pigment.a);
        vAO = ao;
        gl_Position = projectionMatrix * viewMatrix * p;
      }
    `,
    fragmentShader:`
      uniform sampler2D noiseMap;
      varying vec3 vLocal, vNormal, vRestNormal, vWorld;
      varying vec4 vPigment;
      varying float vAO;

      vec4 field(vec3 p, vec3 w) {
        return texture2D(noiseMap, p.yz) * w.x
             + texture2D(noiseMap, p.xz) * w.y
             + texture2D(noiseMap, p.xy) * w.z;
      }

      // Surface gradient in world space, avoiding UV seams on compound curves.
      vec3 bump(vec3 n, float h) {
        vec3 x = dFdx(vWorld), y = dFdy(vWorld);
        vec3 a = cross(y,n), b = cross(n,x);
        float det = dot(x,a);
        vec3 gradient = dFdx(h)*a + dFdy(h)*b;
        return normalize(n - gradient*sign(det) / max(abs(det), .00000001));
      }

      float lobe(vec3 direction, vec3 light, float power) {
        return pow(max(0., dot(direction, normalize(light))),power);
      }

      void main() {
        vec3 view = normalize(cameraPosition-vWorld);
        vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1. : -1.);
        vec3 w = pow(abs(vRestNormal),vec3(4.));
        w /= max(.001,w.x+w.y+w.z);
        vec4 coarse = field(vLocal*.47, w);
        vec4 medium = field(vLocal*1.17+.263,w);
        vec4 fine = field(vLocal*2.85+.613,w);
        float pores = vPigment.a;
        float hard = 1. - smoothstep(.01,.4,pores);
        float wet = 1. - smoothstep(0.,.1,pores);
        float height = .012*coarse.r + .0036*medium.r + .0013*fine.r
                     + .0014*medium.g + .0007*fine.g + .0013*coarse.g;
        n = bump(n, height*pores);
        float clouds = (coarse.r-.5)*.68 + (medium.r-.5)*.45 + (fine.r-.5)*.31;
        vec3 color = vPigment.rgb;
        color += vec3(.24,.23,.13)*clouds*pores;
        float fleck = (coarse.b-.56)*coarse.a + (medium.b-.48)*medium.a;
        color = mix(color, vec3(1.,.86,.64), max(fleck,0.)*1.42*pores);
        color *= 1. + pores*(min(0.,fleck) + .33*(fine.g-.51) + .2*(medium.g-.43));
        color = mix(color, vec3(.97,.78,.47), .21*pores*smoothstep(.754,.98,medium.r+fine.r*.23));

        // Broad warm key, overhead cool fill, a narrow strip at the back,
        // and warm bounce from the tabletop. Work in display-referred RGB.
        vec3 key = normalize(vec3(-.58,.82,.39));
        vec3 fill = normalize(vec3(.82,.43,-.21));
        vec3 rim = normalize(vec3(.14,.74,-.85));
        vec3 refl = reflect(-view,n);
        float occ = pow(clamp(vAO,0.,1.),1.3);
        float lambert = max(0.,dot(n,key)*.82+.18);
        vec3 light = vec3(.51,.443,.418) + vec3(.575,.602,.613)*lambert
                   + vec3(.19,.217,.254)*max(0.,dot(n,fill))
                   + .16*max(0.,dot(n,rim)) + vec3(.18,.12,.08)*max(0.,-n.y);
        float gloss = mix(1.,2.55,hard) + wet*3.;
        float fresnel = pow(1.-clamp(dot(n,view),0.,1.),3.);
        float spec = .145*lobe(refl,key,9.*gloss)
                   + .34*lobe(refl,key,78.*gloss)
                   + .115*lobe(refl,fill,19.*gloss)
                   + .43*lobe(refl,rim,34.*gloss)
                   + .09*lobe(refl,rim,6.);
        spec *= (1. + hard*.62 + .35*wet) * (.72 + .72*(fine.g-.24)*pores);
        spec += wet * lobe(refl,vec3(-.35,.73,.68),123.)*2.35;
        spec += hard * .126 * lobe(refl,vec3(.16,.88,.4),48.);
        spec += .105 * hard * smoothstep(.83,.94,refl.y);
        spec += (.052+.184*fresnel)*smoothstep(-.4,.95,refl.y);
        spec += fresnel*.12;
        color *= light * mix(vec3(.254,.163,.137),vec3(1.05),occ);
        color += vec3(1.,.982,.95)*spec*occ;
        gl_FragColor = vec4(color,1.);
      }
    `
  });
}

export function floorShadow(texture) {
  const mat = new T.ShaderMaterial({
    uniforms:{ mask:{value:texture}, opacity:{value:1} },
    transparent:true, depthWrite:false,
    vertexShader:`
      varying vec2 coord;
      void main() {
        coord=uv;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      uniform sampler2D mask;
      uniform float opacity;
      varying vec2 coord;
      void main() {
        vec2 edge = smoothstep(vec2(0.),vec2(.127),min(coord,1.-coord));
        float a = texture2D(mask,coord).r * edge.x * edge.y;
        gl_FragColor=vec4(.15,.079,.031,opacity*min(1.,a*.985));
      }
    `
  });
  const plane = new T.Mesh(new T.PlaneGeometry(12,12),mat);
  plane.rotation.x = -Math.PI/2;
  return plane;
}
