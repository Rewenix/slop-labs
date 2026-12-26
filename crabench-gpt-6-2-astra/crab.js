import * as THREE from './three.module.min.js';

const TAU = Math.PI * 2;
const vector = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const tone = hex => new THREE.Color(hex);
const warm = tone('#a55035');
const cream = tone('#e3bf91');
const black = tone('#2b211e');
const horn = tone('#79523b');
const rustTip = tone('#b17f59');

function hash(x, y) {
  let n = Math.imul(x + 271, 374761393) + Math.imul(y + 127, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const a = smooth(0, 1, x - xi), b = smooth(0, 1, y - yi);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), a),
    lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), a), b);
}

function microTexture(shell) {
  const size = shell ? 640 : 256;
  const pigment = new Uint8Array(size * size * 4);
  const bump = new Uint8Array(pigment.length);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i/size, v = j/size;
      const grain = hash(i, j);
      const n1 = noise(u*7 + 4,v*8 + 5), n2 = noise(u*33 + 7,v*32 + 3);
      const n3 = noise(u*97,v*78), n4 = noise(u*227,v*198);
      const spot = smooth(.63,.82, n3 * .58 + n4 * .42);
      const pore = smooth(.76,.87,n4) * .75 + smooth(.981,.998,grain) * .3;
      const speck = smooth(.72,.86,n2*.25 + n4*.75) * .65 + smooth(.926,.992,grain) * .5;
      const d = (n1-.5)*27 + (n2-.5)*29 + (n3-.5)*18 + (grain-.5)*13;
      const k = (j*size+i)*4;
      if (shell) {
        const x = (u-.5)*2, z = (v-.5)*2;
        const blotch = smooth(.47,.80,noise(Math.abs(x)*4.1 + 34, z*3.4 + n2*.3));
        const edge = smooth(.52,1,Math.sqrt(x*x+z*z));
        pigment[k]   = clamp(145 + d*1.1 + blotch*22 + edge*17 + spot*26 + speck*66 - pore*43,0,255);
        pigment[k+1] = clamp(70 + d*.89 + blotch*10 + edge*17 + spot*21 + speck*69 - pore*42,0,255);
        pigment[k+2] = clamp(45 + d*.65 + blotch*9 + edge*9 + spot*16 + speck*61 - pore*34,0,255);
      } else {
        const value = clamp(226 + d*.74 + speck*30 - pore*46,0,255);
        pigment[k]=value; pigment[k+1]=value; pigment[k+2]=value;
      }
      pigment[k+3]=255;
      const h=clamp(99+n4*57+grain*37+spot*40+speck*21-pore*35,0,255);
      bump[k]=h; bump[k+1]=h; bump[k+2]=h; bump[k+3]=255;
    }
  }
  function map(data, color) {
    const tex = new THREE.DataTexture(data, size, size);
    tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = shell ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps=true;
    tex.needsUpdate = true;
    return tex;
  }
  return { map:map(pigment,true), bumpMap:map(bump,false) };
}

function geometry(points, indices, uvs, colors) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(indices); g.computeVertexNormals(); return g;
}

function addMesh(group, geo, mat, name) {
  const mesh = new THREE.Mesh(geo,mat);
  mesh.name=name; mesh.castShadow=true; mesh.receiveShadow=true; group.add(mesh);
  return mesh;
}

function perimeter(a) {
  const ca=Math.cos(a), sa=Math.sin(a);
  const frontAngle=Math.atan2(sa,Math.abs(ca));
  const crust=smooth(-.69,-.49,frontAngle)*(1-smooth(1.06,1.29,frontAngle));
  const wave = ((Math.cos((frontAngle+.62)*29)+1)*.5);
  const notch = Math.pow(wave,6)*crust;
  const x = Math.sign(ca)*Math.pow(Math.abs(ca),.92)*1.57*(1+.11*sa);
  const z = Math.sign(sa)*Math.pow(Math.abs(sa),.82)*(sa>0?1.01:1.13);
  return [x*(1-.055*notch), z*(1-.064*notch) - .065*Math.exp(-Math.pow((Math.abs(x)-.65)/.14,2))*Math.max(0,sa)**8 + .022*Math.cos(23*x)*Math.max(0,sa)**15, notch, crust];
}

function shellSurface(radius, a) {
  const [ex,ez,notch,crust] = perimeter(a);
  const x=ex*radius, z=ez*radius, ax=Math.abs(x);
  const gauss = (center, width) => Math.exp(-Math.pow((ax-center)/width,2));
  const band = (center,width) => Math.exp(-Math.pow((z-center)/width,2));
  const cervical = gauss(.24 + .38 * Math.pow(z+.32,2),.052) * band(.06,.68);
  const flank = gauss(.65 + .22*Math.cos(z*4),.065)*band(-.16,.52);
  const rear = Math.exp(-Math.pow((z+.63-.26*ax)/.065,2))*gauss(.49,.50);
  const dome=.46*Math.pow(Math.max(0,1-radius*radius),.71);
  const lip=.047*Math.exp(-Math.pow((radius-.965)/.036,2));
  let y=.69+dome+lip-.052*cervical-.039*flank-.037*rear;
  y+=.041*gauss(.47,.24)*band(.12,.42) + .022*gauss(.12,.14)*band(-.30,.22);
  y+=.012*(noise(x*5+12,z*5+3)-.5) + .022*crust*(1-notch)*smooth(.88,.995,radius);
  return {x,y,z,notch,crust,cervical,flank,rear};
}

function carapace(group, material) {
  const points=[],colors=[],uvs=[],indices=[], angular=224, rings=66;
  const put=(x,y,z,color)=>{
    points.push(x,y,z);uvs.push(.5+x/3.45,.5+z/2.5);
    colors.push(color.r,color.g,color.b);
  };
  put(0,shellSurface(0,0).y,0,tone('#ffffff'));
  for(let i=1;i<=rings+4;i++) {
    const r=Math.min(i/rings,1), side=Math.max(0,i-rings);
    for(let j=0;j<angular;j++) {
      const a=j/angular*TAU;
      const s=shellSurface(r,a);
      let color=tone('#ffffff');
      color.lerp(tone('#b6a198'),.43*s.cervical+.29*s.flank+.22*s.rear);
      color.lerp(tone('#fff2d6'),smooth(.89,.99,r)*(.18+s.crust*.13));
      const inward=[1,1.003,.986,.96,.93][side];
      const drop=[0,.035,.067,.107,.18][side];
      if(side===1) color=tone('#ffe2bb');
      if(side===2) color=tone('#ac8a7a');
      if(side===3) color=tone('#c7a493');
      put(s.x*inward,s.y-drop,s.z*inward,color);
      const curr=1+(i-1)*angular+j, next=1+(i-1)*angular+(j+1)%angular;
      if(i===1) indices.push(0,next,curr);
      else indices.push(curr-angular,next-angular,curr,next-angular,next,curr);
    }
  }
  return addMesh(group,geometry(points,indices,uvs,colors),material,'Scalloped dorsal carapace');
}

function ellipse(group,mat,name,center,scale,color) {
  const g=new THREE.SphereGeometry(1,28,18), cs=[];
  for(let i=0;i<g.attributes.position.count;i++) cs.push(color.r,color.g,color.b);
  g.setAttribute('color',new THREE.Float32BufferAttribute(cs,3));
  const mesh=addMesh(group,g,mat,name);
  mesh.position.copy(center);mesh.scale.set(...scale);return mesh;
}

function tube(group, mat, name, nodes, options={}) {
  const points=[],indices=[],uvs=[],colors=[];
  const sides=options.sides||20, steps=options.steps||Math.max(14,nodes.length*5);
  const centers=nodes.map(v=>vector(v[0],v[1],v[2]));
  const path=new THREE.CatmullRomCurve3(centers,false,'centripetal');
  const top=options.top||warm, bottom=options.bottom||cream;
  for(let j=0;j<=steps;j++) {
    const t=j/steps, pos=path.getPoint(t), loc=t*(nodes.length-1);
    const i=Math.min(Math.floor(loc),nodes.length-2), f=smooth(0,1,loc-i);
    const w=lerp(nodes[i][3],nodes[i+1][3],f), h=lerp(nodes[i][4],nodes[i+1][4],f);
    const forward=path.getTangent(t).normalize();
    let across=vector(forward.z,0,-forward.x);
    if(across.lengthSq()<.00001)across=vector(1,0,0);
    across.normalize();
    const up=forward.clone().cross(across).normalize();
    for(let k=0;k<=sides;k++) {
      const theta=k/sides*TAU, co=Math.cos(theta), si=Math.sin(theta);
      const p=pos.clone().addScaledVector(across,w*co).addScaledVector(up,h*si);
      points.push(p.x,p.y,p.z);uvs.push(t*(options.repeat||1.7),k/sides);
      const c=bottom.clone().lerp(top,smooth(-.70,.57,si+Math.sin(t*7.7+co*2.7)*.09));
      if(options.pigment) options.pigment(c,t,si,co);
      colors.push(c.r,c.g,c.b);
      if(j<steps && k<sides) {
        const a=j*(sides+1)+k,b=a+sides+1;
        indices.push(a,a+1,b,a+1,b+1,b);
      }
    }
  }
  for(let k=1;k<sides-1;k++){
    const end=steps*(sides+1);
    indices.push(0,k+1,k,end,end+k,end+k+1);
  }
  return addMesh(group,geometry(points,indices,uvs,colors),mat,name);
}

function buildLegs(group,material,side) {
  const legs=[
    [[1.12,.54,.42],[1.61,.51,.47],[2.28,.68,.67],[2.79,.36,1.04],[3.02,.04,1.44]],
    [[1.17,.54,.13],[1.73,.46,.07],[2.57,.63,.11],[3.04,.32,.42],[3.31,.04,.69]],
    [[1.12,.52,-.23],[1.67,.43,-.29],[2.47,.60,-.52],[2.99,.32,-.32],[3.43,.04,-.15]],
    [[1.02,.50,-.59],[1.41,.42,-.68],[2.04,.53,-1.05],[2.62,.31,-1.25],[3.03,.04,-1.10]]
  ];
  const widths=[.14,.187,.134,.075], heights=[.125,.138,.101,.071];
  for(let leg=0;leg<4;leg++) {
    const nodes=legs[leg].map(([x,y,z],i)=>vector(side*(x+(side<0?.035*Math.sin(i+leg):0)),y,z+(side<0?.075*Math.sin(i*1.1+leg):0)));
    for(let j=0;j<4;j++) {
      const start=nodes[j],end=nodes[j+1],w=widths[j]*(1-leg*.032),h=heights[j]*(1-leg*.033);
      const pointed=j===3;
      const profile=pointed?[[0,.54],[.14,1.16],[.44,.84],[.75,.52],[1,.035]]
        :[[0,.59],[.11,.88],[.29,1.10],[.61,.96],[.85,.78],[1,.55]];
      const section=profile.map(([t,r])=>{
        const p=start.clone().lerp(end,t);p.y+=Math.sin(t*Math.PI)*(pointed?.042:.032);
        return [p.x,p.y,p.z,w*r,h*r];
      });
      tube(group,material,'Walking leg '+(leg+1)+' · segment '+(j+1),section,{
        top:tone(j===0?'#a4634b':'#b26a4b'),bottom:cream,
        pigment(c,t,s,co){
          const stripe = Math.exp(-Math.pow((s-.46-.14*Math.sin(t*7+leg))/.22,2));
          c.lerp(tone('#83452e'),stripe*.29);
          c.lerp(tone('#a85d43'),smooth(.66,.93,noise(t*12 + leg, co*4+j*9))*.40);
          if(pointed)c.lerp(tone('#73503b'),smooth(.36,.88,t)*.96);
          else c.lerp(tone('#d7a07c'),smooth(.64,1,s)*.25);
          c.lerp(tone('#a26b55'),(1-smooth(.02,.11,t))*.38);}
      });
      if(!pointed) ellipse(group,material,'Articular membrane',end,[w*.72,h*.75,w*.72],tone('#ae8768'));
      if(j===1||j===2){
        for(let q=0;q<5;q++){
          const t=.23+q*.134, p=start.clone().lerp(end,t);
          p.z-=w*.74;p.y+=h*.47+.021;
          const size=(j===1?.061:.043)*(.76+.30*hash(leg*7+q,j));
          tube(group,material,'Marginal leg spine',[
            [p.x,p.y,p.z,size*.49,size*.43],
            [p.x+side*size*.48,p.y+size*.22,p.z-size*.42,size*.29,size*.28],
            [p.x+side*size,p.y+size*.25,p.z-size*.62,.001,.001]],
            {top:rustTip,bottom:cream,steps:4,sides:6});
        }
      }
    }
  }
}

function buildClaw(group, mat, side) {
  const xyz=(x,y,z)=>[x*side,y,z+(side===-1?.085:0)];
  function section(p) {return p.map(([x,y,z,w,h])=>[...xyz(x,y,z),w,h]);}
  tube(group,mat,'Cheliped merus',section([
    [.87,.53,.44,.10,.10],[1.22,.53,.63,.23,.18],[1.66,.59,.78,.26,.23],
    [1.94,.60,.94,.18,.16]]),{top:tone('#a75135'),bottom:cream});
  tube(group,mat,'Cheliped carpus',section([
    [1.84,.61,.90,.12,.13],[2.02,.62,.97,.25,.23],
    [2.12,.65,1.16,.28,.24],[2.13,.64,1.33,.16,.17]]),{top:tone('#ae573a')});
  const base=vector(...xyz(2.15,.63,1.21));
  const forward=vector(-side*.79,0,.61), across=vector(side*.61,0,.79);
  ellipse(group,mat,'Wrist articulation',base.clone().addScaledVector(forward,.075),[.188,.167,.172],tone('#b98160'));
  const d=side>0?1.035:.95;
  const point=(s,y,o,w,h)=>{
    const p=base.clone().addScaledVector(forward,s*d).addScaledVector(across,o);
    return [p.x,p.y+y,p.z,w*d,h*d];
  };
  const lower=[
    [0,0,0,.13,.14],[.16,-.005,.005,.26,.26],[.39,.008,.035,.32,.32],
    [.64,.005,.035,.33,.31],[.82,-.013,.018,.27,.25],[.97,-.095,-.017,.17,.15],
    [1.11,-.14,-.030,.135,.117],[1.28,-.125,-.052,.099,.085],
    [1.42,-.074,-.068,.060,.055],[1.49,-.007,-.075,.009,.010]];
  tube(group,mat,'Palm and fixed finger',lower.map(p=>point(...p)),{
    sides:30,steps:57,top:tone('#ab5034'),bottom:tone('#e0b48e'),
    pigment(c,t,si,co){c.lerp(black,smooth(.64,.77,t+si*.045+co*.017));}
  });
  const upper=[
    [.70,.14,.008,.052,.065],[.76,.212,-.023,.161,.151],
    [.89,.25,-.045,.177,.146],[1.03,.256,-.064,.148,.118],
    [1.18,.214,-.068,.106,.091],[1.33,.145,-.079,.077,.064],
    [1.43,.058,-.079,.018,.024]];
  const hinge=vector(...point(.73,.15,-.02,0,0).slice(0,3));
  const movable=new THREE.Group();movable.position.copy(hinge);group.add(movable);
  const upperLocal=upper.map(p=>{const n=point(...p);n[0]-=hinge.x;n[1]-=hinge.y;n[2]-=hinge.z;return n;});
  tube(movable,mat,'Movable finger',upperLocal,{sides:26,steps:40,top:tone('#86412f'),
    bottom:tone('#b07860'),pigment(c,t,si){c.lerp(black,smooth(.17,.43,t-si*.032));}});
  for(let i=0;i<4;i++){
    const p=point(.98+i*.095,-.005+i*.011,-.055,0,0);
    ellipse(group,mat,'Blunt crushing tooth',vector(...p.slice(0,3)),[.051,.045,.045],tone(i===0?'#9b795a':'#534233'));
  }
  return {joint:movable,axis:across.clone().normalize(),side};
}

// Encrusting acorn barnacles, seated tangentially on the convex carapace.
function barnacle(group, material, r, a, size, seed){
  const s=shellSurface(r,a), radial=shellSurface(r+.001,a), angular=shellSurface(r,a+.001);
  const normal=vector(angular.x-s.x,angular.y-s.y,angular.z-s.z)
    .cross(vector(radial.x-s.x,radial.y-s.y,radial.z-s.z)).normalize();
  const cluster=new THREE.Group();
  cluster.position.set(s.x,s.y-.005,s.z);
  cluster.quaternion.setFromUnitVectors(vector(0,1,0),normal);group.add(cluster);
  const points=[],indices=[],uvs=[],colors=[],count=24;
  const rings=[[1.03,-.11],[.95,.02],[.68,.56],[.59,.66],[.43,.57],[.37,.28],[.014,.28]];
  for(let j=0;j<rings.length;j++){
    const [rad,height]=rings[j];
    for(let k=0;k<count;k++){
      const angle=k/count*TAU+seed, ribs=Math.cos(angle*6+seed);
      const rib=Math.pow((ribs+1)/2,4);
      const rr=size*rad*(1+.058*rib+.026*Math.sin(angle*5.2+seed));
      points.push(rr*Math.cos(angle),size*(height+.052*rib),rr*Math.sin(angle)*.91);
      uvs.push(k/count,j/6);
      const c=tone(j>=5?'#5d4940':j===4?'#a58270':'#dac8a9');
      if(j<5)c.lerp(tone('#947c67'),rib*.53);
      if(j===6)c.lerp(tone('#af9882'),.42);
      colors.push(c.r,c.g,c.b);
      if(j>0){const prev=(j-1)*count+k,pn=(j-1)*count+(k+1)%count,cur=j*count+k,cn=j*count+(k+1)%count;
        indices.push(prev,cur,pn,pn,cur,cn);}
    }
  }
  addMesh(cluster,geometry(points,indices,uvs,colors),material,'Acorn barnacle');
}

export function buildCrab() {
  const group=new THREE.Group();group.name='Brown crab, Cancer pagurus';
  const carMat=new THREE.MeshStandardMaterial({...microTexture(true),roughness:.71,
    metalness:0,bumpScale:.012,vertexColors:true});
  const limbMat=new THREE.MeshStandardMaterial({...microTexture(false),roughness:.62,
    metalness:0,bumpScale:.006,vertexColors:true});
  const eyeMat=new THREE.MeshPhysicalMaterial({color:'#30271f',roughness:.19,clearcoat:.6});
  const pale=tone('#d1b18c'), rust=tone('#b87454');
  const torso=ellipse(group,limbMat,'Ventral thorax',vector(0,.54,-.05),[1.46,.32,1.01],pale);
  torso.rotation.x=.025;
  for(let i=0;i<6;i++) {
    const z=-.72+i*.249, width=.43-.033*i;
    ellipse(group,limbMat,'Folded abdominal plate',vector(0,.275+Math.pow(z,2)*.10,z),
      [width,.065,.187],tone(i%2?'#cdab86':'#d7b897'));
  }
  carapace(group,carMat);
  for(const [r,a,size,seed] of [[.66,2.77,.093,1],[.72,2.74,.064,3],[.68,2.62,.056,6],
    [.76,2.67,.039,4],[.59,2.81,.036,2],[.71,2.87,.031,3],
    [.72,-.34,.056,2],[.755,-.29,.040,1],[.82,-.26,.025,5]])
    barnacle(group,limbMat,r,a,size,seed);
  const claws=[];
  for(const s of [-1,1]) {
    buildLegs(group,limbMat,s);claws.push(buildClaw(group,limbMat,s));
    ellipse(group,limbMat,'Orbital recess',vector(s*.67,.717,.94),[.16,.083,.12],tone('#806049'));
    tube(group,limbMat,'Eyestalk',[
      [s*.61,.70,.89,.103,.08],[s*.69,.755,.99,.085,.081],
      [s*.74,.805,1.035,.069,.069]],{top:rust,bottom:pale});
    const eye=addMesh(group,new THREE.SphereGeometry(1,24,16),eyeMat,'Compound eye');
    eye.position.set(s*.744,.811,1.047);eye.scale.set(.081,.077,.076);
    tube(group,limbMat,'Third maxilliped',[
      [s*.12,.42,.88,.056,.057],[s*.207,.515,.99,.085,.07],
      [s*.25,.62,1.023,.070,.062],[s*.13,.68,1.052,.037,.04]],{top:rust,bottom:pale});
    tube(group,limbMat,'Antennule',[
      [s*.27,.675,.96,.021,.022],[s*.32,.71,1.072,.020,.019],
      [s*.29,.78,1.149,.013,.012],[s*.235,.804,1.202,.003,.003]],{top:horn,bottom:pale,sides:9});
    tube(group,limbMat,'Antenna',[
      [s*.43,.68,1,.022,.021],[s*.48,.72,1.10,.020,.019],
      [s*.65,.75,1.30,.009,.009],[s*.77,.77,1.41,.002,.002]],{top:horn,bottom:pale,sides:9});
  }
  return {group,claws};
}
