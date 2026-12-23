// The quiet water below the last breaker on tall displays.
import {noise,clamp,smooth} from './routes.js';

const {PI,sin,cos,min,max,floor,ceil}=Math;
const tau=2*PI;
let art;
function image(c,w,h,paint){
  const bitmap=typeof document!=='undefined'?document.createElement('canvas'):
    typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(w,h):new c.canvas.constructor(w,h);
  bitmap.width=w;bitmap.height=h;
  const g=bitmap.getContext('2d');
  g.lineJoin=g.lineCap='round';
  paint(g);
  return bitmap;
}

// One irregular fan of light, feathered at the surface and at depth.
function sunlight(g){
  const color=g.createLinearGradient(0,0,0,417);
  color.addColorStop(0,'#86fff500');
  color.addColorStop(.09,'#87ffe655');
  color.addColorStop(.49,'#78fff932');
  color.addColorStop(1,'#58eee900');
  g.fillStyle=color;
  for(const [x,w,a] of [[225,170,.23],[223,16,.46],[258,85,.48],
      [261,14,.32],[286,8,.35],[362,32,.43],[439,74,.31],[490,6,.47]]){
    g.globalAlpha=a;g.beginPath();g.moveTo(x,0);g.lineTo(x+w,0);
    g.lineTo(x*1.22+w*1.5-268,418);g.lineTo(x*1.22-268,418);g.closePath();g.fill();
  }
  g.globalAlpha=.4;
  for(let i=0;i<16;i++){
    const x=215+noise(i*117+55)*276,y=9+noise(i*137+56)*43;
    g.beginPath();g.ellipse(x,y,6+noise(i*87+22)*32,1.8,.02*sin(i),0,tau);g.fill();
  }
}

// A few stems, waving kelp blades and branches of fan coral, all in silhouette.
function garden(g,v){
  g.translate(180,164);
  g.fillStyle=g.strokeStyle=v?'#041e47':'#02284c';
  const rand=i=>noise(431*i+v*145+75);
  for(let j=0;j<10;j++){
    const x=(j-4.5)*30+17*rand(j);
    g.beginPath();
    g.ellipse(x,2,22+26*rand(j+79),11+26*rand(j+91),rand(j+81)-.5,0,tau);
    g.fill();
  }
  for(const side of [-1,1]){
    const x=side*61;
    for(let i=0;i<11;i++){
      const a=i/10-.5,n=i+side*22;
      const h=(46+105*rand(n+80))*(1-.83*a*a);
      const w=2.8+7*rand(n),swing=31*rand(n+10)-14;
      g.save();g.translate(x+a*68,-14);
      g.rotate(.95*a+.22*side-.2);
      g.beginPath();g.moveTo(-w*.5,12);
      g.bezierCurveTo(-w*2,-.18*h,swing+w*.9,-.35*h,swing-w,-.54*h);
      g.bezierCurveTo(swing-w*1.6,-.65*h,-w,-.81*h,swing+13,-h);
      g.bezierCurveTo(w,-.75*h,swing+w*.6,-.72*h,swing+w*.35,-.53*h);
      g.bezierCurveTo(swing+1.6*w,-.24*h,w,-.24*h,w*.4,12);
      g.closePath();g.fill();g.restore();
    }
  }
  function branch(x,y,a,s,d){
    const u=x+s*sin(a),h=y-s*cos(a);
    g.lineWidth=d*1.65+1;g.beginPath();g.moveTo(x,y);
    g.quadraticCurveTo(x,y-s*.45,u,h);g.stroke();
    if(d){
      branch(u,h,a*.75+.42,s*.77,d-1);
      branch(u,h,a*.79-.62,s*.72,d-1);
    }
  }
  branch(v?-121:105,-7,v?-.2:.6,v?27:34,4);
  branch(-8,-9,.19,v?31:22,4);
}
function artwork(c){
  const grass=[0,1].map(i=>image(c,360,182,g=>garden(g,i)));
  for(const i of [0,1])grass.push(image(c,360,182,g=>{
    g.drawImage(grass[i],0,0);
    g.globalCompositeOperation='source-in';
    g.fillStyle=i?'#2877a8':'#26778a';g.fillRect(0,0,360,182);
  }));
  return {sun:image(c,544,418,sunlight),grass};
}

// A single path per shoal. Vary tail beat and spacing within the group.
function shoal(c,x,y,dir,sc,p){
  c.save();
  c.translate(x,y);c.scale(dir*sc,sc);c.rotate(.096*sin(p*.35));
  c.beginPath();
  for(let j=0;j<9;j++){
    const u=school[j*2]+6*sin(p+j*.76),v=school[j*2+1]+7*sin(p*.83+j*.91);
    const r=6+6.6*noise(j*31+22);
    const d=r*(1.5+.24*sin(p*6+j));
    c.moveTo(u+r,v);
    c.bezierCurveTo(u+.5*r,v-r*.61,u-r*.05,v-r*.89,u-r*.96,v-.11*r);
    c.lineTo(u-d,v-r*.56);c.lineTo(u-d*.86,v);c.lineTo(u-d,v+r*.47);
    c.lineTo(u-r*.96,v+.11*r);
    c.bezierCurveTo(u-r*.11,v+r*.67,u+.52*r,v+r*.58,u+r,v);
    c.closePath();
  }
  c.fill();c.restore();
}
const school=[86,-3,31,-16,48,20,-7,4,-35,-42,-58,-13,-22,35,-115,15,-97,-30];
function drift(c,L,R,cam,depth,t,dark){
  for(let layer=0;layer<2;layer++){
    const origin=cam*(layer?.81:.91)+t*(layer?27:-21);
    const step=layer?932:721;
    c.fillStyle=dark?(layer?'#5ea7e837':'#52bad025'):(layer?'#002c565e':'#033f641f');
    for(let i=ceil((L-origin-310)/step);i*step<R-origin+190;i++){
      const x=origin+i*step+noise(i*531+29)*115;
      if(x<L-177||x>R+177)continue;
      const y=max(layer?331:306,250+depth*(layer?.52:.32)+36*(noise(i*441+9)-.5));
      const s=(layer?.88:.51)+.26*noise(i*771+11);
      shoal(c,x,y,layer?1:-1,s,t*1.21+i*4.52);
    }
  }
}
function bubbles(c,L,R,cam,depth,t,dark){
  const origin=cam*.75;
  c.lineWidth=1.6;
  c.strokeStyle=dark?'#83c6ff73':'#acfff278';
  c.fillStyle=dark?'#addaff81':'#d7ffff89';
  for(let i=floor((L-origin)/416)-1;i*416<R-origin+36;i++){
    const seed=noise(i*97+22),x=origin+i*416+209*seed;
    if(x<L-28||x>R+28)continue;
    for(let j=0;j<3;j++){
      const k=t*(.066+.026*seed)+seed*13-j*.08;
      const u=k-floor(k),r=(3+3.6*noise(i*431+j*83))*sin(PI*u);
      if(r<.85)continue;
      const ax=x+11*sin(t*1.65+i+j*2.35)+j*3.4,ay=270+depth*(1-u);
      c.beginPath();c.arc(ax,ay,r,0,tau);c.stroke();
      c.beginPath();c.arc(ax-.4*r,ay-.6*r,.31*r,0,tau);c.fill();
    }
  }
}

export function drawReef(c,L,R,bottom,t,theme){
  if(bottom<=420)return;
  art ||= artwork(c);
  const dark=theme===3||theme===4;
  const cam=(L+R)*.5,depth=bottom-312;
  const alpha=c.globalAlpha*smooth(clamp((bottom-420)/118));
  c.save();
  c.globalAlpha=alpha;
  const wash=c.createLinearGradient(0,252,0,bottom-60);
  wash.addColorStop(0,'#16dada00');
  wash.addColorStop(.22,dark?'#1a8abd1c':'#08f7d423');
  wash.addColorStop(1,dark?'#030f3b35':'#04285547');
  c.fillStyle=wash;c.fillRect(L,252,R-L,depth+30);

  const sunX=cam*.933;
  for(let i=ceil((L-sunX-836)/534);i*534<R-sunX+170;i++){
    const w=.76+noise(i*139+45)*.42;
    const x=sunX+i*534+151*noise(i+9)+19*cos(t*.46+i*3.1)+(1-w)*365;
    c.save();
    c.globalAlpha=alpha*(dark?.28:.65)*(.67+.33*noise(i*41+31))*(.87+.13*sin(t*.91+i));
    c.transform(w,0,.066*sin(t*.42+i)+.39*(w-1),1,x,252);
    c.drawImage(art.sun,0,0);
    c.restore();
  }
  drift(c,L,R,cam,depth,t,dark);
  bubbles(c,L,R,cam,depth,t,dark);

  const floorY=bottom-42,scale=min(1,depth/300);
  for(let i=ceil((L-cam*.69-384)/452);i*452<R-cam*.69+244;i++){
    const x=cam*.69+i*452+noise(i*731+91)*131;
    if(x<L-223||x>R+223)continue;
    const s=.68+.45*noise(i*593+17);
    c.save();
    c.globalAlpha=alpha*(dark?.24:.42);
    c.transform(i%2?-s:s,0,.085*sin(i+t*1.3),s*scale,x,floorY);
    c.drawImage(art.grass[(i&1)+(dark?2:0)],-180,-164);
    c.restore();
  }
  c.restore();
}
