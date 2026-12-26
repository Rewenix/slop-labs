import * as THREE from './three.module.min.js';

// A deterministic, articulated surface model. All dimensions are in scene units.
const V = (x,y,z) => new THREE.Vector3(x,y,z);
const clamp = THREE.MathUtils.clamp;
function seeded(seed=7){return()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296;};}
const rand=seeded(71);

function oval(parent,position,scale,material,segments=32){
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(1,segments,20),material);
  mesh.position.copy(position);mesh.scale.copy(scale);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
}

// A sweep with elliptical sections, taper, and vertex colors gives each limb a
// continuous shell, rather than a stack of visible primitives.
function sweep(points,radii,material,{flat=1,segments=28,radial=12,colors=false}={}){
  const curve=new THREE.CatmullRomCurve3(points);
  const frames=curve.computeFrenetFrames(segments,false);
  const positions=[],normals=[],uvs=[],cols=[],indices=[];
  const rust=new THREE.Color(0xa84628),light=new THREE.Color(0xd58c62),bone=new THREE.Color(0xe4c3a0);
  for(let i=0;i<=segments;i++){
    const t=i/segments,p=curve.getPointAt(t),k=t*(radii.length-1),a=Math.min(Math.floor(k),radii.length-2),r=THREE.MathUtils.lerp(radii[a],radii[a+1],k-a);
    for(let j=0;j<=radial;j++){
      const angle=j/radial*Math.PI*2,n=frames.normals[i].clone().multiplyScalar(Math.cos(angle)).addScaledVector(frames.binormals[i],Math.sin(angle)*flat);
      positions.push(p.x+n.x*r,p.y+n.y*r,p.z+n.z*r);n.normalize();normals.push(n.x,n.y,n.z);uvs.push(j/radial,t);
      if(colors){const blend=clamp((n.y+.1)*1.4,0,1);const c=bone.clone().lerp(rust,blend).lerp(light,.12+Math.sin(t*37+j)*.04);cols.push(c.r,c.g,c.b);}
      if(i<segments&&j<radial){const q=i*(radial+1)+j;indices.push(q,q+1,q+radial+1,q+1,q+radial+2,q+radial+1);}
    }
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));if(colors)geo.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));geo.setIndex(indices);geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,material);mesh.castShadow=true;mesh.receiveShadow=true;return mesh;
}

function shellOutline(theta,r=1){
  const scallop=1+.016*Math.cos(theta*16)+.008*Math.sin(theta*23);
  return V(Math.sin(theta)*1.58*r*scallop*(1-.055*Math.cos(theta)),1.28+.47*Math.pow(Math.max(0,1-r*r),.67),Math.cos(theta)*1.135*r*scallop);
}
function carapaceGeometry(){
  const radial=120,rings=44,positions=[],uvs=[],indices=[];
  for(let i=0;i<=rings;i++)for(let j=0;j<=radial;j++){
    const r=i/rings,theta=j/radial*Math.PI*2,p=shellOutline(theta,r);
    p.y+=(Math.sin(p.x*21+p.z*11)*Math.cos(p.z*31)*.003+Math.sin(p.x*7-p.z*9)*.009)*r;
    positions.push(p.x,p.y,p.z);uvs.push(p.x/3.5+.5,p.z/2.6+.5);
    if(i<rings&&j<radial){const a=i*(radial+1)+j;indices.push(a,a+radial+1,a+1,a+1,a+radial+1,a+radial+2);}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();return geo;
}
function tag(group,part){group.userData.part=part;return group;}

export function createCrab({shellMap=null,grainMap=null}={}){
  const root=new THREE.Group();root.name='Cancer productus';
  const shellMaterial=new THREE.MeshPhysicalMaterial({color:0xffffff,map:shellMap,roughness:.65,bumpMap:grainMap,bumpScale:.035,clearcoat:.22,clearcoatRoughness:.48,side:THREE.DoubleSide});
  const limbMaterial=new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.58,bumpMap:grainMap,bumpScale:.022,clearcoat:.22,clearcoatRoughness:.5});
  const rust=new THREE.MeshStandardMaterial({color:0x9a3e26,roughness:.65,bumpMap:grainMap,bumpScale:.025});
  const deepRust=new THREE.MeshStandardMaterial({color:0x612c20,roughness:.72});
  const ivory=new THREE.MeshStandardMaterial({color:0xd9bda0,roughness:.67});
  const jointMat=new THREE.MeshStandardMaterial({color:0xbc805c,roughness:.65});
  const blackTip=new THREE.MeshPhysicalMaterial({color:0x211c18,roughness:.36,clearcoat:.35});
  const eyeMaterial=new THREE.MeshPhysicalMaterial({color:0x111912,roughness:.08,clearcoat:1,clearcoatRoughness:.08});
  const shellGroup=tag(new THREE.Group(),'carapace');root.add(shellGroup);
  oval(shellGroup,V(0,1.12,-.03),V(1.47,.31,1.05),deepRust);
  oval(shellGroup,V(0,.96,-.02),V(1.28,.21,.92),ivory);
  const shell=new THREE.Mesh(carapaceGeometry(),shellMaterial);shell.castShadow=true;shell.receiveShadow=true;shellGroup.add(shell);
  const edge=[];for(let i=0;i<=120;i++){const p=shellOutline(i/120*Math.PI*2);p.y+=.014;edge.push(p);}
  const rim=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge,true),180,.023,7,true),rust);rim.castShadow=true;shellGroup.add(rim);
  // Coarse granules sit proud of the shell and catch the low coastal light.
  const grains=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),rust,1050);
  const dummy=new THREE.Object3D(),grainColor=new THREE.Color();
  for(let i=0;i<1050;i++){
    const r=Math.sqrt(rand())*.978,theta=rand()*Math.PI*2,p=shellOutline(theta,r);p.y+=.007;
    dummy.position.copy(p);const size=.007+rand()*.010;dummy.scale.set(size,size*.6,size);dummy.rotation.set(rand()*2,rand()*3,rand()*2);dummy.updateMatrix();grains.setMatrixAt(i,dummy.matrix);
    grainColor.setHSL(.035+rand()*.025,.42+rand()*.25,.23+rand()*.18);grains.setColorAt(i,grainColor);
  }grains.castShadow=true;grains.receiveShadow=true;shellGroup.add(grains);
  // The ten marginal teeth on either side are part of the shell silhouette.
  for(const side of [-1,1]){
    for(let i=0;i<8;i++){
      const theta=side*(.68+i*.22),p=shellOutline(theta,.985),extent=.13+(i===4?.13:0)+Math.sin(i*.7)*.025;
      const tip=p.clone().add(V(side*extent,.025,-.03));
      shellGroup.add(sweep([p.clone().add(V(-side*.08,-.035,0)),p,tip],[.08,.055,.001],rust,{flat:.48,segments:9,radial:7}));
    }
    // Low ridges follow the gastric and branchial regions of the carapace.
    for(let row=0;row<3;row++){
      const pts=[];for(let i=0;i<16;i++){const t=i/15,x=side*(.15+t*(.64+row*.16)),z=.35-row*.34-Math.sin(t*Math.PI)*.17;const r=Math.sqrt((x/1.58)**2+(z/1.135)**2);pts.push(V(x,1.28+.47*Math.pow(Math.max(0,1-r*r),.67)+.008,z));}
      shellGroup.add(sweep(pts,[.002,.013,.005],rust,{segments:22,radial:5}));
    }
  }
  // Segmented ventral plates are visible when the specimen is rotated.
  for(let i=0;i<5;i++){const plate=oval(shellGroup,V(0,.79-i*.008,-.53+i*.25),V(.63-i*.035,.07,.18),ivory);plate.rotation.x=.05;}

  const legs=[];
  const legPaths=[
    [[1.20,1.08,.64],[2.12,1.00,1.00],[2.91,.54,1.53],[3.36,.055,2.04]],
    [[1.39,1.04,.18],[2.47,.86,.27],[3.29,.40,.65],[3.72,.05,.96]],
    [[1.38,1.03,-.33],[2.48,.77,-.63],[3.25,.36,-.88],[3.66,.045,-1.11]],
    [[1.16,1.04,-.73],[2.08,.76,-1.31],[2.69,.34,-1.97],[2.96,.045,-2.53]]
  ];
  for(const side of [-1,1])for(let i=0;i<4;i++){
    const pts=legPaths[i].map(([x,y,z])=>V(x*side,y,z)),leg=tag(new THREE.Group(),'legs');
    const anchor=pts[0].clone();leg.position.copy(anchor);const p=pts.map(v=>v.clone().sub(anchor));
    oval(leg,p[0],V(.23,.18,.22),jointMat,20);
    for(let s=0;s<3;s++){
      const start=p[s],end=p[s+1],middle=start.clone().lerp(end,.5);middle.y+=s===0?.045:.025;
      const radius=[.165,.125,.095][s]*(1-i*.035),endRadius=s===2?.009:radius*.65;
      leg.add(sweep([start,middle,end],[radius*.8,radius,endRadius],limbMaterial,{flat:s===0?.72:.69,segments:18,radial:10,colors:true}));
      if(s<2){const joint=oval(leg,end,V(radius*.76,radius*.7,radius*.7),deepRust,18);joint.rotation.z=side*.3;oval(leg,end.clone().add(V(0,.018,0)),V(radius*.62,radius*.69,radius*.58),jointMat,18);}
    }
    // Dark, worn dactyl tips and small directional spines.
    const end=p[3],tipStart=p[2].clone().lerp(end,.78);leg.add(sweep([tipStart,tipStart.clone().lerp(end,.55),end],[.052,.033,.001],blackTip,{flat:.7,segments:9,radial:8}));
    for(let j=0;j<4;j++){
      const t=.28+j*.15,sp=p[0].clone().lerp(p[1],t);sp.y+=.11;
      leg.add(sweep([sp,sp.clone().add(V(side*.08,.07,.055)),sp.clone().add(V(side*.12,.07,.13))],[.035,.023,.001],rust,{segments:7,radial:6}));
    }
    root.add(leg);legs.push({group:leg,side,index:i,rest:leg.rotation.clone()});
  }
  const claws=[];
  for(const side of [-1,1]){
    const arm=tag(new THREE.Group(),'claws');root.add(arm);
    const p0=V(side*1.10,1.08,.77),p1=V(side*1.74,.91,1.43),p2=V(side*1.98,1.12,2.02);
    oval(arm,p0,V(.24,.23,.28),jointMat);
    arm.add(sweep([p0,p0.clone().lerp(p1,.5).add(V(0,-.08,0)),p1],[.22,.25,.19],limbMaterial,{flat:.8,colors:true}));
    oval(arm,p1,V(.24,.22,.24),deepRust);
    arm.add(sweep([p1,p1.clone().lerp(p2,.5).add(V(side*.1,.08,0)),p2],[.22,.28,.21],limbMaterial,{flat:.8,colors:true}));
    for(let i=0;i<4;i++){const a=p1.clone().lerp(p2,.22+i*.18).add(V(side*.16,.10,0));arm.add(sweep([a,a.clone().add(V(side*.08,.09,.04)),a.clone().add(V(side*.13,.09,.08))],[.05,.03,.001],rust,{segments:8,radial:7}));}
    const claw=new THREE.Group();claw.position.copy(p2);claw.rotation.set(.02,side*.13,side*-.08);claw.scale.set(side*(side===1?1.08:.95),side===1?1.08:.95,side===1?1.08:.95);arm.add(claw);
    oval(claw,V(0,0,.26),V(.36,.29,.55),rust);
    oval(claw,V(0,-.12,.28),V(.345,.19,.52),ivory);
    oval(claw,V(.01,.08,.28),V(.345,.22,.48),rust);
    // The propodus forms the immobile finger; the dactyl pivots independently.
    const fixed=[V(-.22,0,.48),V(-.32,.015,.76),V(-.23,.01,1.00),V(.01,0,1.16)];
    claw.add(sweep(fixed,[.19,.155,.095,.006],limbMaterial,{colors:true,flat:.84}));
    claw.add(sweep([fixed[2].clone().lerp(fixed[1],.18),fixed[2],fixed[3]],[.11,.085,.002],blackTip,{flat:.85,segments:15}));
    const hinge=new THREE.Group();hinge.position.set(.22,0,.52);claw.add(hinge);
    const moving=[V(0,0,0),V(.18,.01,.24),V(.12,.008,.47),V(-.13,0,.63)];
    hinge.add(sweep(moving,[.155,.145,.085,.004],limbMaterial,{colors:true,flat:.85}));
    hinge.add(sweep([moving[2].clone().lerp(moving[1],.2),moving[2],moving[3]],[.095,.075,.002],blackTip,{flat:.85,segments:15}));
    oval(claw,V(.22,.015,.52),V(.12,.18,.13),deepRust,20);
    // Molar teeth line the bite surfaces; their alternating heights interlock.
    for(let i=0;i<4;i++){
      const z=.61+i*.105,position=V(-.18+i*.016,-.025,z);
      claw.add(sweep([position,position.clone().add(V(.085,0,.025))],[.038,.001],ivory,{segments:5,radial:6}));
      const m=V(.07,-.025,.12+i*.10);hinge.add(sweep([m,m.clone().add(V(-.077,0,.02))],[.033,.001],ivory,{segments:5,radial:6}));
    }
    const palmGrains=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.012,0),rust,90);
    for(let i=0;i<90;i++){const theta=rand()*Math.PI*2,phi=rand()*Math.PI*.78;dummy.position.set(Math.sin(phi)*Math.cos(theta)*.35,Math.abs(Math.sin(phi)*Math.sin(theta))*.285,.26+Math.cos(phi)*.53);dummy.scale.setScalar(.6+rand()*.8);dummy.updateMatrix();palmGrains.setMatrixAt(i,dummy.matrix);}claw.add(palmGrains);
    claws.push({hinge,claw,arm,side});
  }
  const face=tag(new THREE.Group(),'eyes');root.add(face);
  for(const side of [-1,1]){
    // Eye sockets, stalks and corneal globes.
    oval(face,V(side*.62,1.30,1.02),V(.23,.15,.19),deepRust);
    face.add(sweep([V(side*.57,1.32,1.03),V(side*.68,1.48,1.19),V(side*.75,1.58,1.29)],[.085,.067,.07],limbMaterial,{colors:true,segments:15,radial:10}));
    const eye=oval(face,V(side*.75,1.60,1.32),V(.115,.12,.105),eyeMaterial);eye.rotation.z=side*-.25;
    oval(face,V(side*.77,1.64,1.382),V(.019,.023,.012),new THREE.MeshBasicMaterial({color:0xdedbc3}),12);
    // Chelate mouthparts and short tactile antennae.
    for(let i=0;i<3;i++){const jaw=oval(face,V(side*(.15+i*.105),1.015+i*.055,1.12-i*.025),V(.11,.19-i*.025,.11),i%2?rust:ivory,20);jaw.rotation.z=side*(.3+i*.16);}
    const antenna=[V(side*.24,1.20,1.16),V(side*.35,1.26,1.43),V(side*.42,1.24,1.65)];face.add(sweep(antenna,[.025,.013,.001],jointMat,{segments:16,radial:6}));
  }
  for(let i=0;i<3;i++){const x=(i-1)*.14;face.add(sweep([V(x,1.40,1.04),V(x,1.43,1.16),V(x*.8,1.39,1.23)],[.07,.05,.001],rust,{flat:.5,segments:8,radial:7}));}
  root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  const anchors={carapace:V(.05,1.78,-.13),claws:V(2.28,1.48,2.70),eyes:V(-.75,1.74,1.32),legs:V(-2.6,.6,.3)};
  return {root,legs,claws,anchors,update(time,{walking=false,snap=0,reducedMotion=false}={}){
    const idle=reducedMotion?0:Math.sin(time*1.5)*.012;
    root.position.y=idle+(walking?Math.abs(Math.sin(time*5))*.045:0);
    root.position.x=walking?Math.sin(time*1.65)*.32:root.position.x*.92;
    root.rotation.z=walking?Math.sin(time*5)*.016:0;
    for(const {group,side,index} of legs){const phase=time*5+index*Math.PI*.85+(side===1?Math.PI:0);group.rotation.y=walking?Math.sin(phase)*.12*side:Math.sin(time*.7+index)*.004*(reducedMotion?0:1);group.rotation.z=walking?Math.max(0,Math.cos(phase))*.12*side:0;}
    for(const {hinge,claw,side} of claws){hinge.rotation.y=-(.22+(reducedMotion?0:(Math.sin(time*.75+side)+1)*.07))*(1-snap)+snap*.015;claw.rotation.x=.02-snap*.08;}
  }};
}
