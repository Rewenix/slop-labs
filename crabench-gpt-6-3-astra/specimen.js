import * as T from './three.module.min.js';
import {shellMaterial, bake, randomSource} from './studio.js';

const TAU=2*Math.PI, {sin,cos,abs,pow,exp}=Math;
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const vec=p=>Array.isArray(p)?v(...p):p.clone();
const up=v(0,1,0), across=v(1,0,0);
const fade=t=>Math.max(0,Math.min(1,t));
const smooth=(a,b,t)=>{const x=fade((t-a)/(b-a));return x*x*(3-2*x)};
const bell=(x,w)=>exp(-(x*x)/(w*w));
const path=points=>new T.CatmullRomCurve3(points.map(vec),false,'centripetal');
const profile=(keys,t)=>{
  for(let i=1;i<keys.length;i++) if(t<keys[i][0]){
    const a=keys[i-1],b=keys[i],f=(t-a[0])/(b[0]-a[0]);
    return [a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];
  }
  return keys[keys.length-1].slice(1);
};
const skin=[1,0,0];

// Meshes share an index buffer within each movable anatomical part.
// The coat attribute carries value, shell-to-ivory blend, tip color and AO.
class Sculpture {
  constructor() {
    this.points=[]; this.colors=[]; this.faces=[];
  }
  vertex(p,paint=skin) {
    this.points.push(p.x,p.y,p.z);
    this.colors.push(paint[0],paint[1],paint[2],1);
  }
  rings(rows,n,fn) {
    const start=this.points.length/3;
    for(let i=0;i<=rows;i++) for(let j=0;j<n;j++){
      fn(i/rows,j*TAU/n,i,j);
      if(i===rows)continue;
      const a=start+i*n+j, b=start+i*n+(j+1)%n;
      this.faces.push(a,a+n,b,b,a+n,b+n);
    }
  }
  ellipsoid(center,radius,paint=skin,n=12,m=7,rotation=null) {
    const c=vec(center), r=vec(radius);
    this.rings(m,n,(t,a)=>{
      const s=Math.max(.001,sin(t*Math.PI));
      const p=v(s*sin(a)*r.x,cos(t*Math.PI)*r.y,s*cos(a)*r.z);
      if(rotation)p.applyQuaternion(rotation);
      this.vertex(p.add(c),typeof paint==='function'?paint(t,a):paint);
    });
  }
  tube(points,keys,options={}) {
    const {n=16,rows=18,paint=skin,shape=null,guide=up}=options;
    const curve=path(points), P=v(),D=v(),u=v(),w=v();
    let tw=0,th=0;
    const basis=t=>{
      curve.getPoint(t,P); curve.getTangent(t,D);
      u.crossVectors(D,guide);
      if(u.lengthSq()<1e-8)u.crossVectors(D,across);
      u.normalize();w.crossVectors(u,D);
      [tw,th]=profile(keys,t);
    };
    const point=(t,a)=>{
      const x=cos(a), y=sin(a);
      const f=shape?shape(t,a,x,y):1;
      return P.clone().addScaledVector(u,x*tw*f).addScaledVector(w,y*th*f);
    };
    this.rings(rows,n,(t,a,i,j)=>{
      if(!j) basis(t);
      const p=point(t,a);
      this.vertex(p,typeof paint==='function'?paint(t,a,p):paint);
    });
    return (t,a,offset=0)=>{
      basis(t);
      return point(t,a).addScaledVector(u,offset*cos(a)).addScaledVector(w,offset*sin(a));
    };
  }
  thread(points,r,paint=skin,n=6,rows=10) {
    this.tube(points,[[0,r,r],[.25,r*.96,r*.96],[.82,r*.47,r*.47],[1,.0005,.0005]],{paint,n,rows,guide:v(.12,.95,.18)});
  }
  bead(p,r,paint) {
    this.ellipsoid(p,[r,r*.87,r],paint,6,4);
  }
  finish(material,parent,pivot=v(),parentPivot=v()) {
    const geo=new T.BufferGeometry();
    geo.setIndex(this.faces);
    geo.setAttribute('position',new T.Float32BufferAttribute(this.points,3));
    geo.setAttribute('coat',new T.Float32BufferAttribute(this.colors,4));
    geo.translate(-pivot.x,-pivot.y,-pivot.z);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh=new T.Mesh(geo,material);
    mesh.position.copy(pivot).sub(parentPivot);
    parent.add(mesh);
    return mesh;
  }
}

// Outline on the right, from the rostrum through the orbit, nine marginal
// teeth and down to the flatter posterior edge.
function shellContour() {
  const rim=[
    [0,1.255],[.055,1.307],[.12,1.29],[.16,1.253],[.23,1.296],[.29,1.276],[.345,1.22],
    [.425,1.242],[.46,1.184],[.484,1.095],[.565,1.047],[.66,1.072],[.728,1.145],[.778,1.17]
  ];
  for(let i=0;i<9;i++){
    const a=i/9,b=(i+1)/9;
    const edge=t=>[.778+1.037*sin(t*1.50),1.17-1.355*(1-cos(t*1.50))];
    const end=edge(b),mid=edge(.34*a+.66*b);
    const dx=.026+.055*sin(a*1.6),dz=.058+.026*sin(a*3.);
    rim.push([mid[0],mid[1]],[end[0]+dx,end[1]+dz],[end[0]+dx*.64,end[1]+dz*.2],[end[0],end[1]]);
  }
  rim.push([1.778,-.221],[1.68,-.46],[1.527,-.7],[1.343,-.93],[1.097,-1.123],
    [.861,-1.241],[.634,-1.291],[.32,-1.308],[0,-1.314]);
  const spline=path(rim.map(p=>[p[0],0,p[1]]));
  return {at:t=>{const p=spline.getPoint(t<=.5?2*t:2-2*t);return [t<=.5?p.x:-p.x,p.z]}};
}

function carapace(g,rnd){
  const {at}=shellContour();
  const top=(r,x,z)=>{
    const u=abs(x);
    const lobes=.042*bell(u-.94,.49)*bell(z+.24,.45)+.06*bell(u,.51)*bell(z-.4,.64);
    const crease=bell(z-(.29-.53*u+.46*u*u),.065)*bell(u-.7,.45);
    const branch=bell(u-(.39+.29*z+.42*z*z),.043)*bell(z-.21,.47);
    const heart=bell(z+.5-.4*u*u,.05)*bell(u,.41);
    const seam=.021*bell(r-.925,.025);
    const bump=.009*sin(x*18+cos(11*z))*sin(z*16+sin(x*15))+.005*cos(z*29)*sin(x*36);
    return 1.093+.084*z+.612*pow(Math.max(0,1-r*r),.64)+lobes+seam+bump-.048*crease-.036*branch-.034*heart;
  };
  const rimPoint=(r,a)=>{
    const [ex,ez]=at(a);
    const angle=Math.atan2(ex,(ez+.07)*1.31);
    const f=smooth(.88,1,r);
    const x=r*((1-f)*1.782*sin(angle)+f*ex);
    const z=-.07+r*((1-f)*1.29*cos(angle)+f*(ez+.07));
    return v(x,top(r,x,z),z);
  };
  const n=312, rows=65;
  const outline=Array.from({length:n},(_,i)=>at(i/n));
  g.rings(rows+12,n,(t,a,i,j)=>{
    if(i<=rows) {
      const r=Math.max(.001,sin(i/rows*Math.PI*.5));
      const p=rimPoint(r,j/n);
      const lip=smooth(.981,.999,r);
      g.vertex(p,[1.06-.145*bell(r-.964,.014)+.06*cos(p.x*7)*sin(p.z*6),.17*lip+.13*bell(r-.923,.015),0]);
    } else {
      const d=(i-rows)/12;
      const [x,z]=outline[j];
      const e=1-.56*d*d-.06*sin(d*Math.PI);
      const y=1.093+.084*z-.535*pow(d,.78);
      const angle=Math.atan2(x,(z+.07)*1.31);
      const blend=.91*smooth(0,.27,d);
      g.vertex(v((x*(1-blend)+1.751*sin(angle)*blend)*e,y,(z*(1-blend)+(1.275*cos(angle)-.07)*blend)*e),[.82+.24*d,.13+.74*smooth(.08,.64,d),0]);
    }
  });
  for(let i=0;i<620;i++) {
    const q=rnd(),r= i<270?.84+rnd()*.139:.08+.84*Math.sqrt(rnd());
    const p=rimPoint(r,q);
    const rad=.005+.017*rnd()**2;
    p.y-=rad*.38;
    g.bead(p,rad,[1.06+rnd()*.16,.015+rnd()*.29,0]);
  }
  for(const s of [-1,1]){
    for(const [x,z,a] of [[.5,.38,.07],[.92,.1,-.58],[1.14,-.25,-.61],[.64,-.59,.66],[.82,.64,.31]]) {
      for(let j=-5;j<=5;j++){
        const px=x+j*.024*cos(a),pz=z+j*.024*sin(a)-.0018*j*j;
        const q=Math.sqrt((px/1.782)**2+((pz+.07)/1.29)**2);
        g.bead([s*px,top(q,px,pz),pz],.011+.012*(1-abs(j/5)),[1.13,.14,0]);
      }
    }
  }
}

function underside(g) {
  g.ellipsoid([0,.813,-.05],[1.56,.459,1.212],(t,a)=>[.99,.53+.4*t,0],44,20);
  for(const s of [-1,1]) {
    for(let i=0;i<5;i++){
      const z=.739-i*.421;
      const tilt=new T.Quaternion().setFromAxisAngle(up,s*(.36-.146*i));
      g.ellipsoid([s*(.65-.042*i),.52+.015*i,z],[.69,.184,.259],(t,a)=>[.96,.72+.18*sin(a*2),0],18,8,tilt);
    }
  }
  for(let i=0;i<7;i++){
    const z=-1.05+i*.266;
    g.ellipsoid([0,.425+.148*abs(z)-.128*sin(i*.45),z],[.57-.057*i,.139,.249],(t,a)=>[.99,.82+.16*sin(a*2),0],22,9);
  }
}
function face(g,material,root,rnd){
  const eyes=[],feelers=[];
  for(const s of [-1,1]) {
    const outer=points=>points.map(([x,y,z])=>[x*s,y,z]);
    g.ellipsoid([s*.584,1.111,1.052],[.246,.173,.155],[.62,.02,.28],22,12);
    g.tube(outer([[.37,1.179,1.127],[.469,1.032,1.17],[.635,1.001,1.13],[.794,1.107,1.048]]),
      [[0,.01,.01],[.23,.076,.064],[.72,.085,.057],[1,.022,.021]],{paint:[1.07,.2,0]});
    const eye=new Sculpture(),pivot=v(.535*s,1.064,1.09);
    eye.tube(outer([[.543,1.062,1.093],[.554,1.182,1.177],[.574,1.305,1.227]]),
      [[0,.068,.078],[.32,.105,.094],[.68,.083,.086],[1,.086,.093]],
      {n:20,rows:12,guide:across,paint:(t,a)=>[.96+.12*sin(12*t),.55-.4*t,.66*smooth(.72,.91,t)]});
    eye.ellipsoid([s*.58,1.319,1.236],[.108,.111,.099],(t,a)=>[.91,.0,1.94],32,20);
    eyes.push(eye.finish(material,root,pivot));
    g.ellipsoid([s*.145,.872,1.114],[.172,.237,.132],[.59,.01,.39],18,10);
    for(let j=0;j<3;j++){
      const x=.095+j*.132;
      const z=1.21-j*.063;
      g.tube(outer([[x,.995,z-.059],[x+.053,.84,z+.046],[x*.65,.694,z+.017],[x*.26,.706,z-.06]]),
        [[0,.04,.027],[.27,.086,.091],[.64,.073,.065],[1,.013,.01]],{
          n:12,rows:13,paint:(t,a)=>[.996,.26+.36*sin(t*Math.PI)+.14*sin(a),.2*t]
        });
      for(let k=0;k<8;k++){
        const dx=.018*k;
        g.thread(outer([[x+dx*.17,.77+dx,z+.069],[x-.027,.76+dx,z+.107],[x-.069,.77+dx,z+.118+rnd()*.019]]),
          .004,[.96,.44,.28],4,4);
      }
    }
    const stalk=new Sculpture(),base=v(s*.232,1.089,1.168);
    stalk.tube(outer([[.232,1.089,1.168],[.226,1.153,1.288],[.267,1.217,1.35]]),
      [[0,.05,.056],[.32,.06,.053],[.79,.037,.044],[1,.021,.021]],{paint:[1.18,.4,0],rows:10,n:10});
    stalk.thread(outer([[.264,1.214,1.349],[.344,1.293,1.465],[.473,1.322,1.645],[.684,1.331,1.795]]),.013,[.87,.14,.12]);
    stalk.thread(outer([[.255,1.202,1.34],[.225,1.244,1.435],[.153,1.278,1.559]]),.01,[1.07,.32,0]);
    feelers.push(stalk.finish(material,root,base));
  }
  return {eyes,feelers};
}
const legPlans=[
  [[1.02,.743,.471],[1.505,.774,.409],[2.67,1.187,.493],[3.268,1.035,.868],[3.702,.538,1.325],[3.895,.019,1.753]],
  [[1.11,.719,.086],[1.584,.712,-.061],[2.745,1.181,-.302],[3.411,1.063,-.188],[3.96,.584,-.027],[4.193,.012,.23]],
  [[1.14,.694,-.292],[1.506,.688,-.485],[2.498,1.052,-1.052],[3.189,.957,-1.202],[3.771,.524,-1.258],[4.026,.018,-1.351]],
  [[.961,.707,-.64],[1.322,.689,-.91],[2.045,.917,-1.679],[2.586,.731,-2.059],[2.925,.386,-2.417],[3.117,.012,-2.851]]
];

function joint(g,p,r) {
  g.ellipsoid(p,[r*1.06,r,r*.995],(t,a)=>[.824+.14*sin(t*16)**2,.56+.22*cos(a*7),0],14,8);
}

function leg(g,s,i,rnd){
  const k=[1,1.02,.969,.864][i],pts=legPlans[i].map(([x,y,z],j)=>v(
    s*(x+(s>0 ? .076*sin(i*7.9)*j/5:0)),y+(s>0&&j<5?.084*sin(i*3.955+j*.48):0),z+(s>0?.152*cos(i*4.77)*j/5:0)));
  for(let j=0;j<5;j++){
    const scale=k*[.197,.204,.167,.126,.095][j];
    const a=pts[j],b=pts[j+1];
    joint(g,a,scale*1.056);
    const dir=v().subVectors(b,a).normalize();
    const A=a.clone().addScaledVector(dir,.01), B=b.clone().addScaledVector(dir,j===4?0:-.021);
    const mid=A.clone().lerp(B,.53);
    mid.y+=[.017,.058,.094,.048,.045][j];
    mid.z+=[0,0,.013,-.012,-.037][j];
    const radii=j===4 ? [[0,.78,.85],[.12,.98,.92],[.36,.79,.78],[.72,.44,.51],[.92,.17,.22],[1,.013,.013]]
        : [[0,.64,.59],[.065,.97,.99],[.176,.981,1.03],[.427,.976,1.122],[.67,.907,1.03],[.83,.819,.934],[.926,.827,.939],[.946,.91,.962],[1,.59,.63]];
    const W=[1.11,.934,.995,.94,.835][j],H=[1.02,1.158,1.005,1.12,1][j];
    const surf=g.tube([A,mid,B],radii.map(([t,x,y])=>[t,scale*x*W,scale*y*H]),{
      n:18,rows:18, shape:(t,a,x,y)=>1+.088*cos(3*a-.45*s)+.046*cos(5*a+.48)+.023*sin(t*13-a*3)+.053*pow(abs(sin(a+.18)),18),
      paint:(t,a)=>{
        const underside=smooth(.03,-.74,sin(a));
        const edge=.34*bell(t-.096,.053)+.25*bell(t-.924,.047);
        return [.95+.11*sin(a*4+.51)+.035*sin(t*43)+.055*cos(t*22+a*5),
          .075+.71*underside+edge+.09*cos(a*7)+.09*(j===0),j===4?smooth(.61,1.08,t)*.92:0];
      }
    });
    if(j===0)continue;
    const steps=j===1?10:7;
    for(let h=1;h<=steps;h++){
      const t=.09+.84*h/(steps+1),angle=1.48+.11*sin(h*5);
      const r=scale*(.088+rnd()*.076);
      g.bead(surf(t,angle),r,[1.11,.21+rnd()*.24,0]);
      if(j<4&&h%2===0) {
        const p=surf(t,angle,-.013),q=surf(t+.061,angle,r*1.65);
        g.thread([p,p.clone().lerp(q,.53),q],r,[1.1,.22,0],6,4);
      }
    }
    if(j===3||j===4){
      for(let h=0;h<21;h++){
        const f=.076+.74*rnd(),a=(rnd()<.5?1.54:4.7)+rnd()*.47-.24;
        const p=surf(f,a),q=surf(f+.08,a,.016+.039*rnd());
        g.thread([p,p.clone().lerp(q,.5).addScaledVector(dir,-.01),q],.0037,[.84,.5,.16],4,3);
      }
    }
  }
}

function claw(material,root,s,rnd){
  const scale=s<0?1.038:.959;
  const g=new Sculpture(),finger=new Sculpture();
  const point=([x,y,z])=>v(s*(x+(x-2.27)*(scale-1)),y+(s>0?.084*(z-1.6):0),z+(s>0?-.067*x+.06:.05));
  const chain=ps=>ps.map(point);
  const pivot=point([1.088,.715,.719]);
  const elbow=point([2.192,.852,1.046]);
  joint(g,pivot,.271);
  joint(g,elbow,.272);
  const arm=g.tube(chain([[1.043,.717,.704],[1.573,.693,.863],[1.994,.786,.943],[2.194,.855,1.056]]),
    [[0,.193,.196],[.28,.302,.286],[.67,.292,.307],[.87,.305,.327],[1,.19,.207]],{
      n:24,rows:20,shape:(t,a)=>1+.082*cos(3*a+.27),
      paint:(t,a)=>[.973+.05*cos(3*a),.118+.741*smooth(.061,-.66,sin(a)),0]
    });
  const wrist=g.tube(chain([[2.159,.844,1.029],[2.355,.94,1.302],[2.391,1.018,1.624],[2.253,.996,1.877]]),
    [[0,.209,.211],[.18,.346,.308],[.425,.394,.364],[.671,.393,.352],[.945,.301,.277],[1,.235,.215]],{
      n:27,rows:18,shape:(t,a)=>1+.061*cos(4*a)+.049*sin(3*a+5*t),
      paint:(t,a)=>[1.02+.077*sin(5*a),.035+.608*smooth(-.11,-.94,sin(a)),0]
    });
  for (const surf of [arm,wrist]){
    for(let j=0;j<40;j++) {
      const t=.089+.81*rnd(),a=.05+Math.PI*rnd();
      g.bead(surf(t,a),.008+rnd()*.018,[1.096,.18+rnd()*.18,0]);
    }
    for(let j=0;j<6;j++){
      const f=.12+j*.132;
      const p=surf(f,1.49,-.021),q=surf(f+.063,1.5,.036+.042*rnd());
      g.thread([p,p.clone().lerp(q,.5),q],.048,[1.13,.221,0],8,5);
    }
  }
  joint(g,point([2.277,.974,1.788]),.309);
  const palm=g.tube(chain([[2.362,1.024,1.765],[2.135,1.011,2.067],[1.793,.946,2.339],[1.469,.818,2.491],[1.351,.709,2.585]]),
    [[0,.17,.203],[.07,.314,.345],[.22,.427,.484],[.42,.451,.535],[.544,.43,.524],[.713,.374,.445],
    [.805,.314,.316],[.921,.215,.228],[1,.117,.149]].map(([t,w,h])=>[t,w*scale,h*scale]),{
      n:44,rows:38,shape:(t,a,x,y)=>1+.036*sin(3*a+2*t)+.042*cos(4*a+1.4*t)+.019*sin(8*a+4*t),
      paint:(t,a,p)=>[1.061+.063*cos(a*4+t*8),.04+.83*smooth(.798,.391,p.y)+.123*bell(t-.127,.067),0]
    });
  for(let j=0;j<235;j++){
    const f=.098+rnd()*.705,a=-.51+rnd()*(Math.PI+1.14);
    const r=.004+rnd()**2*.024;
    g.bead(palm(f,a,-.34*r),r,[1.08+rnd()*.16,.115+rnd()*.331,0]);
  }
  for(const angle of [1.32,1.93,s>0?.277:Math.PI-.277]){
    for(let j=0;j<15;j++){
      const f=.173+j*.036;
      const r=.015+.027*sin(j/15*Math.PI)*(.6+.4*rnd());
      const a=angle+.136*sin(f*4);
      g.bead(palm(f,a,-.35*r),r,[1.27,.286,0]);
    }
  }
  const lower=g.tube(chain([[1.696,.754,2.395],[1.419,.623,2.611],[1.093,.568,2.843],[.785,.574,2.972],[.552,.656,3.019],[.458,.744,3.002]]),
    [[0,.251,.227],[.21,.231,.193],[.441,.183,.137],[.733,.124,.094],[.882,.078,.073],[.967,.036,.034],[1,.004,.004]],{
      n:28,rows:31,shape:(t,a)=>1+.067*cos(a*3+1.61)+.026*sin(7*a-3*t),
      paint:(t,a)=>[1.04+.063*sin(a*7),.67*smooth(.13,-.74,sin(a))+.16,Math.min(1,t*2.52-.65+.091*sin(4*a))]
    });
  const hinge=point([1.647,1.166,2.409]);
  g.ellipsoid(hinge,[.21,.183,.207],[.8,.14,.12],18,12);
  const upper=finger.tube(chain([[1.733,1.125,2.357],[1.497,1.284,2.524],[1.207,1.368,2.639],[.851,1.336,2.753],[.593,1.224,2.84],[.494,1.111,2.912]]),
    [[0,.162,.137],[.12,.221,.199],[.261,.219,.209],[.479,.174,.161],[.662,.123,.114],[.819,.086,.084],[.949,.044,.044],[1,.004,.004]],{
      n:28,rows:32,shape:(t,a)=>1+.043*cos(4*a-.31)+.032*sin(a*7+t*4),
      paint:(t,a)=>[1.04+.063*sin(a*7),.15+.09*sin(4*a),Math.min(1,t*2.51-.568+.084*sin(4*a))]
    });
  for (const [part,surf,angle] of [[g,lower,Math.PI*.5],[finger,upper,Math.PI*1.5]]) {
    for(let j=0;j<8;j++){
      const f=.248+.077*j+(part===g?.035:0), radius=.084-.0045*j+.009*cos(2.84*j);
      const A=surf(f,angle,-.038), B=surf(f+.014,angle,radius*.65), C=surf(f+.019,angle,radius*.91);
      const ink=Math.min(1,f*2.37-.527);
      part.tube([A,B,C],[[0,radius,radius*1.12],[.4,radius*.764,radius*.87],[.66,.53*radius,.627*radius],[.94,.33*radius,.45*radius],[1,.002,.003]],{
        guide:across,n:9,rows:6,paint:(t,a)=>[1.14,.31+.19*t,ink]
      });
    }
    for(let j=0;j<11;j++){
      const f=.127+j*.042;
      const p=surf(f,1.59,-.009);
      part.bead(p,.016+rnd()*.021,[1.13,.256,f*1.17]);
    }
  }
  const main=g.finish(material,root,pivot);
  const jaw=finger.finish(material,main,hinge,pivot);
  return {main,jaw,axis:v(-.453,-.285*s,-.887*s).normalize(),side:s};
}

export function createSpecimen(cache){
  const rnd=randomSource(842229);
  const root=new T.Group(),shell=new Sculpture(),legs=new Sculpture(),material=shellMaterial();
  carapace(shell,rnd);
  underside(shell);
  const {eyes,feelers}=face(shell,material,root,rnd);
  for(const s of [-1,1]) for(let i=0;i<4;i++) leg(legs,s,i,rnd);
  const carapaceMesh=shell.finish(material,root);
  const walkingLegs=legs.finish(material,root);
  const pincers=[-1,1].map(s=>claw(material,root,s,rnd));
  const shadow=bake(root,cache);
  return {root,shadow,pincers,eyes,feelers,carapaceMesh,walkingLegs};
}
