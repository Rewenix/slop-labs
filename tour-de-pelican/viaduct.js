// The road spline stays at full resolution. The structures under it are built
// in longer bays. Rasterise the artwork once, then shear the bays with the road.
import {noise} from './routes.js';
import {ellipse as oval,line,poly,grad,glint} from './coast.js';

const {PI,sin,cos,min,max,floor}=Math;
const BAY=280, STEP=70;
const kits=[];
function sprite(c,w,h,top,paint){
  const bitmap=typeof document!=='undefined'?document.createElement('canvas'):
    typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(2*w,2*h):new c.canvas.constructor(2*w,2*h);
  bitmap.width=2*w;bitmap.height=2*h;
  const g=bitmap.getContext('2d');
  g.scale(2,2);g.translate(0,-top);
  g.lineJoin=g.lineCap='round';
  paint(g);
  return {bitmap,h,top};
}
function rect(c,x,y,w,h,fill){
  c.fillStyle=fill;c.fillRect(x,y,w,h);
}
function band(c,y,h,fill,w=70){rect(c,0,y,w,h,fill)}
function path(c,d,fill,stroke,width=1){
  const p=new Path2D(d);
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(p)}
}
const vert=(c,y,h,...colors)=>grad(c,0,y,0,y+h,...colors);
const horz=(c,x,w,...colors)=>grad(c,x,0,x+w,0,...colors);
function halo(c,x,y,s,...colors){
  const g=c.createRadialGradient(x,y,0,x,y,s);
  colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
  oval(c,x,y,s,s,g);
}
function specks(c,x,y,w,h,n,a,b,seed=12){
  for(let i=0;i<n;i++){
    const u=x+w*noise(13*i+seed),v=y+h*noise(419*i+seed);
    oval(c,u,v,.8+2.6*noise(i*37),.4+.88*noise(i*131),i%4?a:b);
  }
}

// Port Rosé and Lantern Cove. A back arch visible through the opening,
// individual limestone voussoirs, ochre carved mouldings and glazed tiles.
function colonnade(c,night){
  const ink=night?'#191345':'#764551';
  const mortar=night?'#45235d':'#bb735a';
  const pale=night?'#f89966':'#fff5cd';
  const gold=night?'#ffbf43':'#f7b251';
  const faces=night?['#754477','#b15776','#8e4677','#613771']:
    ['#fbd699','#f2af79','#ffe7b0','#fac188'];
  const dark=night?'#2f2456':'#b36753';
  path(c,'M-2 17H282V340H233V161C233 73 47 73 47 161V340H-2Z',
    vert(c,79,224,ink,night?'#352052':'#a9676c',night?'#144372':'#609ba5'),ink,3);
  for(const x of [0,BAY]){
    const s=x===0?1:-1;
    for(let i=0;i<7;i++){
      const y=166+i*26;
      line(c,x+s*27,y-5,x+s*46,y,2,ink);
      line(c,x+s*29,y-4,x+s*45,y+2,1.3,night?'#5765ac':'#dfada0');
    }
  }
  for(let i=0;i<=12;i++){
    const a=PI*i/12;
    line(c,140+107*cos(a),149-70*sin(a),140+93*cos(a),161-66*sin(a),2.1,ink);
  }
  path(c,'M0 25H280V338H248V145C248 51 32 51 32 145V338H0Z',
    vert(c,36,180,dark,faces[3],faces[0],night?'#454382':'#93adab'),ink,2.4);
  for(const x of [-35,245]){
    for(let i=0;i<8;i++){
      const y=143+i*25,u=x+(i%2?25:44);
      rect(c,x,y,70,25,i<3?faces[(i+2)%4]:i%2?'#ceabcc18':'#15488b2d');
      line(c,u,y,u,y+24,2,mortar);
      line(c,x,y,x+70,y,2,mortar);
      line(c,x,y+2,x+69,y+2,1.2,i>2?'#d8fbff8a':pale);
    }
    rect(c,x,151,70,10,'#4c21495e');
    rect(c,x,100,70,238,horz(c,x,72,'#51245372','#ffe8d721','#7b3b5288'));
    rect(c,x-4,133,78,19,ink);
    rect(c,x-2,134,74,14,vert(c,134,14,pale,faces[1],faces[2],mortar));
    line(c,x-2,142,x+72,142,1.8,mortar);
    rect(c,x-1,211,72,17,dark);
    rect(c,x-1,212,72,9,'#a5e1e65d');
  }
  for(const x of [0,280]){
    for(let i=0;i<5;i++){
      const y=27+i*22,w=[110,79,50,27,15][i];
      line(c,x,y+19,x+(x? -w:w),y+19,2,mortar);
      line(c,x,y+21,x+(x? -w:w),y+21,1,pale);
      const u=x+(x?-1:1)*(.18+.58*noise(i+9))*w;
      line(c,u,y-3,u,y+19,1.65,mortar);
    }
  }
  // Travertine blocks follow an elliptical arch.
  const at=(a,rx,ry)=>[140+rx*cos(a),145-ry*sin(a)];
  for(let i=0;i<15;i++){
    const a=i/15*PI,b=(i+1)/15*PI;
    const lo=at(a,106,65),hi=at(b,106,65);
    const outer=at(a,134,99),end=at(b,134,99);
    poly(c,faces[[0,2,3,1,2,0,3][i%7]],[...lo,...outer,...end,...hi],mortar,1.7);
    line(c,...at(a,131,96),...at(b,131,96),2,pale);
    line(c,...lo,...hi,5.5,dark);
    line(c,...at(a,110,69),...at(b,110,69),1.8,pale);
    if(i!==7){
      const [x,y]=at((a+b)*.5,120,83);
      specks(c,x-8,y-7,16,14,4,'#7c3b4e34','#ffefcc99',i*83+11);
    }
  }
  for(const x of [0,280]){
    oval(c,x,83,15,15,ink);
    oval(c,x,82,13.3,13.3,pale);
    oval(c,x,82,11.4,11.4,night?'#76387b':'#1f858f');
    for(let j=0;j<8;j++){
      const a=j*PI/4;
      oval(c,x+cos(a)*6.5,82+sin(a)*6.5,3.8,1.65,j%2?gold:pale,a);
    }
    oval(c,x,82,3,3,gold);
  }
  band(c,29,39,vert(c,29,39,'#391645ac','#46184100'),280);
  poly(c,ink,[118,40,162,40,153,86,140,90,127,86]);
  poly(c,vert(c,49,39,faces[3],pale,faces[1]),[120,42,160,42,151,83,140,87,129,83],mortar,1.8);
  poly(c,night?'#803577':'#26778a',[140,53,151,68,140,81,129,68],pale,2);
  glint(c,140,68,6.6,gold,1.4);
  if(night)halo(c,140,87,103,'#ffb044a2','#fa592340','#ff622200');
}
function ironwork(c,night){
  const blue=night?'#241946':'#16455b',edge=night?'#55407e':'#467886';
  const gold=night?'#ffae46':'#e79c50';
  const shine=night?'#ffed97':'#ffe6a3';
  for(let i=0;i<5;i++){
    const x=i*56;
    path(c,`M${x} -62q28 -44 56 0`,null,blue,3.2);
    if(i===0)continue;
    line(c,x,-78,x,18,4,blue);line(c,x-1.6,-77,x-1.6,-15,1,edge);
    line(c,x,-59,x,-51,7,blue);line(c,x,-59,x,-56,6,gold);
  }
  band(c,-85,8,blue,280);
  band(c,-86,2.5,gold,280);band(c,-86,1.3,shine,280);
}
function terrazzo(c,night,id){
  const ink=night?'#23204f':'#8c4749';
  const ivory=night?'#ffe9a8':'#fffde1';
  const gold=night?'#ffae51':'#ed994e';
  const tile=night?'#413070':'#278595';
  const stone=night?['#ea8860','#fd9960','#ffbe72','#d9796e']:
    ['#ffcc83','#ffdeae','#ffe7b1','#ffd996'];
  band(c,-19,68,ink);
  band(c,10,37,vert(c,10,37,stone[3],gold,stone[2],stone[0],ink));
  band(c,19,5,ink);band(c,24,16,tile);
  for(let i=0;i<4;i++){
    const x=8.75+i*17.5;
    poly(c,i%2?gold:ivory,[x-7,32,x,26,x+7,32,x,38]);
    if(i%2===0)oval(c,x,32,3.4,3.4,tile);
  }
  band(c,40,2,ink);band(c,42,3,ivory);band(c,44,2,gold);
  band(c,16,3,ivory);
  band(c,-18,31,vert(c,-18,31,gold,stone[id],stone[id],stone[(id+1)%4]));
  band(c,-19,3,ivory);band(c,8,4,ivory);
  line(c,9,-18,2,11,2,ink);line(c,11,-18,4,10,2,ivory);
  line(c,3,11,3,19,2,ink);
  specks(c,16,-14,50,19,12,'#853b482a','#fffbee9c',47+id*233);
  const x=17+id*9;
  poly(c,'#fffada77',[x,-10,x+12,-13,x+17,-12]);
  poly(c,'#8136393d',[x+14,11,x+18,7,x+21,11]);
  if(night)band(c,40,6,vert(c,40,6,'#ffd582','#ffffab','#ff7e2f'));
}
function lantern(c){
  c.translate(73,0);
  halo(c,0,0,73,'#fff196ff','#ff9e2080','#ff394524','#ff364400');
  line(c,0,9,0,33,1.8,'#ffb644');
  poly(c,'#ff813e',[-2,27,2,27,4,39,-4,39],'#713149',1);
  oval(c,0,0,17,20,'#d2314d');
  oval(c,0,0,16,19,vert(c,-19,38,'#ff6c30','#ffb22a','#ffff98','#ffae14','#f0383e'));
  for(const x of [-8,8])path(c,`M${x*.62} -18Q${1.7*x} 0 ${x*.62} 18`,null,'#d33a2e77',1.3);
  for(const y of [-20,17]){
    rect(c,-9,y,18,4,'#762542');
    rect(c,-7,y+1,14,1.5,'#ffb22e');
  }
  glint(c,-2,0,6,'#fffde7',1.4);
}

function architecture(c,theme){
  if(theme===1)return bamboo(c);
  if(theme===3)return stormBridge(c);
  if(theme===5)return regatta(c);
  colonnade(c,theme===4);
  ironwork(c,theme===4);
}
function surface(c,theme,id){
  if(theme===1)return rattan(c,id);
  if(theme===3)return soaked(c,id);
  if(theme===5)return goldLeaf(c,id);
  terrazzo(c,theme===4,id);
}
function sideLight(c,flame,x,y,phase){
  c.save();
  c.translate(x,y+80);
  c.rotate(.088*sin(phase)+.045);
  line(c,0,0,0,16,2.1,'#48163b');
  c.globalAlpha*=.93+.07*cos(phase*3);
  c.drawImage(flame.bitmap,-73,-39,146,146);
  c.restore();
}
function attach(c,piece,x,y,z,q,overlap=.8){
  // Let neighboring tiles overlap slightly to avoid subpixel hairlines.
  const k=(q-y)/(z-x),w=z-x+2*overlap;
  c.save();
  c.transform(1,k,0,1,x-overlap,y-k*overlap);
  c.drawImage(piece.bitmap,0,piece.top,w,piece.h);
  c.restore();
}

// Stormbreak's wet iron trestle. Pale reflected sky on the planks and
// vermilion signal paint on the piers keep the jump markings distinctive.
function stud(c,x,y,size,bronze=false){
  oval(c,x,y+1,size+1,size+1,bronze?'#912e26':'#0a1a34');
  oval(c,x,y,size,size,bronze?'#f8992c':'#6884a2');
  oval(c,x-size*.25,y-size*.34,size*.67,size*.42,bronze?'#fff092':'#dcf7fd');
}
function beam(c,x,y,u,v,w,fill,rim,edge){
  line(c,x,y,u,v,w+5,edge);
  line(c,x,y,u,v,w,fill);
  line(c,x,y-w*.28,u,v-w*.28,w*.21,rim);
  line(c,x,y+w*.35,u,v+w*.35,w*.25,'#28133366');
}
function stormBridge(c){
  const ink='#0b2241',ice='#a9e3eb';
  const blue=vert(c,35,142,'#2d3158','#4b6584','#4c7ea1');
  for(const x of [0,BAY]){
    const s=x? -1:1;
    beam(c,x,150,x+s*166,25,17,blue,'#76b9c9',ink);
    beam(c,x,37,x+s*126,142,14,'#5e4754','#b67856',ink);
    beam(c,x,152,x+s*133,152,12,blue,'#7096ae',ink);
    for(const y of [100,215]){
      rect(c,x-22,y,44,135,ink);
      rect(c,x-20,y,40,135,horz(c,x-20,40,'#56364c','#c97643','#744450','#31305c'));
    }
    rect(c,x-23,9,46,124,ink);
    rect(c,x-20,18,40,114,horz(c,x-20,40,'#446688','#7688a1','#263c64','#182d51'));
    for(const y of [48,174,257]){
      rect(c,x-26,y,52,15,ink);
      rect(c,x-24,y+2,48,10,blue);
      line(c,x-23,y+2,x+23,y+2,1.8,ice);
      stud(c,x+s*15,y+6,3);
    }
    line(c,x+s*18,64,x+s*18,118,2,'#90ccda');
    rect(c,x-20,69,40,30,ink);
    rect(c,x-19,71,38,25,'#e5492e');
    for(let i=0;i<2;i++){
      const u=x-20+i*20;
      poly(c,'#fff8dc',[u+9,71,u+19,71,u+11,96,u+1,96]);
    }
    rect(c,x-19,87,38,10,'#371f4a54');
    poly(c,ink,[x-25,117,x+25,117,x+53,141,x+53,168,x-53,168,x-53,141]);
    poly(c,blue,[x-23,120,x+23,120,x+51,143,x+51,165,x-51,165,x-51,143]);
    line(c,x-20,123,x+20,123,2,'#82cbd6');
    for(const [u,v] of [[43,153],[17,132],[14,154]])stud(c,x+s*u,v,4);
    specks(c,x-18,186,35,70,26,'#341d533f','#b7edffa3');
  }
  poly(c,ink,[103,116,140,88,177,116,177,160,103,160]);
  poly(c,'#3b4873',[106,118,140,92,174,118,174,156,106,156]);
  line(c,106,119,140,94,2,'#7b9da7');
  for(const x of [115,165])for(const y of [125,146])stud(c,x,y,4);
  // A pair of storm cables and the painted, steel-capped bollards.
  for(const y of [-81,-56]){
    path(c,`M0 ${y}Q140 ${y+38} 280 ${y}`,null,'#182c49',5);
    path(c,`M0 ${y-1.6}Q140 ${y+36} 280 ${y-1.6}`,null,'#789bac',1.8);
  }
}
function soaked(c,id){
  const deck=['#df975c','#efac61','#dda668','#f8c57b'][id];
  const ink='#202144';
  band(c,-19,76,ink);
  band(c,-18,30,vert(c,-18,30,'#d8edf8',deck,deck,'#bc7355'));
  band(c,9,4,'#f7cd87');
  band(c,-19,3,'#f9ffff');band(c,-16,3,'#c9dded95');
  // Long silver streaks reflected in pools of water.
  const x=14+id*7,y=3*id-9;
  poly(c,'#e9ffff6b',[x-5,y-3,x+27,y-4,x+21,y+5,x-8,y+5,x+4,y]);
  line(c,x,y+2,x+20,y+2,2,'#fcfff2');
  line(c,x+13,y+4,x+24,y+4,1.8,'#fffae7');
  line(c,8,-17,1,11,2.6,ink);line(c,10,-16,3,10,1.7,'#ebfdff');
  oval(c,12,3,2.6,1.8,ink);oval(c,11,2,1.7,1,'#e4ffff');
  band(c,16,35,vert(c,16,35,'#906449','#bb7046','#6a4148','#3a2f52'));
  band(c,16,4,'#ee853e');
  band(c,28,21,ink);
  band(c,30,16,vert(c,30,16,'#6895ab','#354367','#283755'));
  band(c,30,2,'#a4ced8');
  band(c,47,5,'#4c6886');
  rect(c,1,18,2,9,'#52334a');
  rect(c,47,32,1.6,16,'#172c47');
  stud(c,40,38,3);stud(c,53,38,3);
  specks(c,3,21,62,7,10,'#381d4660','#ffb76891',id*100+10);
  if(id%2===0)line(c,3,48,24+id*11,48,2,'#bbfaff');
}
function drizzle(c,x,y,t){
  const d=110*((t*1.1+x*.004)%1);
  if(d<0||d>94)return;
  c.save();
  c.globalAlpha*=.85*(1-d/94);
  line(c,x,y+54+d,x-2,y+60+d,.9,'#68eaff');
  oval(c,x-2,y+62+d,1.6,3,'#e2ffff',.24);
  c.restore();
}

// Golden Cape. Curved checkerboard fabric and deep vermilion swags below
// the riding line let the finale feel festive without covering the rider.
function festoon(c){
  const ink='#661d41';
  const red=vert(c,35,90,'#7c1746','#e92334','#ff5e3a','#bc112e');
  path(c,'M-2 23H282V54Q140 195 -2 54Z',red,ink,3.8);
  path(c,'M-2 48Q140 189 282 48',null,'#ffb939',5);
  path(c,'M-2 44Q140 185 282 44',null,'#fff291',2.4);
  // Project rectangular checks onto a curved band.
  const at=(i,j)=>{
    const u=i/18,v=u*(1-u)*4;
    return [u*280,22+j*11+(59+3*j)*v];
  };
  path(c,'M0 22H280V44Q140 174 0 44Z','#fff2c9');
  for(let i=0;i<18;i++)for(let j=0;j<2;j++)if((i+j)%2===0){
    poly(c,'#202344',[...at(i,j),...at(i+1,j),...at(i+1,j+1),...at(i,j+1)]);
  }
  path(c,'M-2 22Q140 140 282 22',null,'#ffb743',3.4);
  path(c,'M-2 20Q140 138 282 20',null,'#fff5b4',1.8);
  for(const x of [0,280]){
    c.save();c.translate(x,0);
    if(x)c.scale(-1,1);
    poly(c,'#5d104956',[0,40,69,67,48,79,67,100,39,88]);
    poly(c,'#6a164244',[17,27,73,48,123,74,85,66]);
    poly(c,'#fff7b52b',[23,53,62,70,89,101,64,87]);
    poly(c,'#ea263a',[0,29,53,128,29,117,18,139,0,85],ink,2.4);
    poly(c,'#ffae46',[4,40,46,124,39,119,1,55]);
    poly(c,'#90214a',[0,35,17,100,19,128,0,89]);
    c.restore();
  }
  path(c,'M-2 20H282V44Q140 74 -2 44Z',vert(c,20,43,'#54163e','#60204b00'));
}
function regatta(c){
  const ink='#681d3c',wood='#bb4630',shine='#fff3aa';
  const gilt=vert(c,93,61,'#ffcf33','#f7791b','#ffda52','#f4881f');
  for(const x of [0,BAY]){
    const s=x? -1:1;
    beam(c,x,149,x+96*s,15,16,wood,'#ff9329',ink);
    rect(c,x-20,16,40,324,ink);
    rect(c,x-17,16,34,324,horz(c,x-17,34,'#bc2c2e','#ff7640','#b41e38','#7b1c42'));
    for(const y of [146,231]){
      rect(c,x-23,y,46,20,ink);
      rect(c,x-21,y+2,42,15,gilt);
      line(c,x-21,y+4,x+21,y+4,2,shine);
      rect(c,x-17,y+20,34,11,'#600f4e62');
      stud(c,x+s*13,y+10,3,true);
    }
    line(c,x-12,166,x-12,231,3,'#ffb43d');
  }
  festoon(c);

  // Restrained gold cord and enamel poles above the crowd.
  path(c,'M0 -78Q140 -26 280 -78',null,ink,7);
  path(c,'M0 -79Q140 -27 280 -79',null,'#f2a439',4.4);
  path(c,'M0 -80Q140 -28 280 -80',null,shine,1.8);
}
function goldLeaf(c,id){
  const wood=['#ffe388','#ffca56','#ffe278','#ffd362'][id];
  const ink='#81203d',pale='#fff6b0';
  band(c,-19,66,ink);
  band(c,-19,31,vert(c,-19,31,'#ffb642',wood,wood,'#ffe986'));
  band(c,-19,3,pale);band(c,8,4,pale);
  line(c,8,-17,1,11,2.3,'#ae4528');
  line(c,10,-16,3,11,1.8,'#fff89c');
  oval(c,13,3,2.5,1.6,'#a64214');
  for(let i=0;i<4;i++){
    const x=23+noise(72*i+id*117)*46,v=i*(6-id);
    poly(c,i%2?'#b7481c44':'#fff79aab',[x,v-15,x+5,4,x+1,v+2]);
  }
  band(c,14,30,vert(c,17,25,'#fe6b2c','#c82c24','#ba1534'));
  band(c,16,2,'#ff9b37');
  band(c,34,2,ink);
  band(c,36,8,vert(c,36,8,pale,'#ffb72b','#c63532'));
  for(const x of [0,70]){
    line(c,x,15,x,34,2,ink);
    line(c,x,35,x+6,30,2,ink);
  }
  stud(c,12,24,3.2,true);
  line(c,22,24,62,24,2.2,'#fa9935');
  line(c,35,27,56,27,1.6,'#f47339');
}

// Palm Falls. Bundled cane, hemp lashings and ferns growing from the joints.
function lash(c,x,y,w,n=3){
  for(let i=0;i<n;i++){
    const v=y+6*i;
    line(c,x-w,v+3,x+w,v-1,8,'#603e37');
  }
  for(let i=0;i<n;i++){
    const v=y+6*i;
    line(c,x-w,v+3,x+w,v-1,5.3,'#ecad61');
    line(c,x-w,v+1.6,x+w,v-2.4,1.8,'#fff6b8');
  }
}
function cane(c,x,y,w,h){
  const edge='#614334';
  rect(c,x-w-1.6,y,w*2+3.2,h,edge);
  rect(c,x-w,y,w*2,h,horz(c,x-w,w*2,'#b8692f','#fbc949','#de9133','#904323'));
  line(c,x-w*.57,y+2,x-w*.57,y+h-2,1.6,'#ffe079');
  for(let i=0;i<h;i+=67){
    const v=y+i;
    rect(c,x-w-2.2,v,w*2+4.4,8,edge);
    rect(c,x-w-1.4,v+1.5,w*2+2.8,4,horz(c,x-w,w*2,'#edc955','#ffd764','#bd7529'));
    rect(c,x-w,v+8,w*2,4,'#65352544');
  }
  specks(c,x-w+1,y+15,2*w-2,h-15,13,'#6e391c52','#ffe28977',43);
}
function fern(c,x,y,a,sc,v){
  c.save();
  c.translate(x,y);c.rotate(a);c.scale(sc,sc);
  const dark='#064c41',hue=v?'#0c9064':'#63aa33',tip=v?'#61db68':'#b2ea43';
  path(c,'M0 0Q33 10 54 68',null,dark,3.8);
  for(let i=0;i<8;i++){
    const k=i*.125,x=66*k-12*k*k,y=20*k+48*k*k;
    const curve=.72+k*.34;
    c.save();c.translate(x,y);c.rotate(curve);c.scale(1-.42*k,1-.42*k);
    for(const s of [-1,1]){
      c.save();c.scale(1,s);
      path(c,'M-3 -1Q10 -17 33 -15Q18 -2 0 2Z',hue,dark,1.5);
      path(c,'M0 0Q13 -16 33 -15Q18 -11 0 0Z',tip);
      c.restore();
    }
    c.restore();
  }
  path(c,'M0 0Q33 10 54 68',null,tip,1.35);
  c.restore();
}
function bamboo(c){
  const edge='#503334',rust='#a75021';
  for(const x of [0,BAY]){
    const s=x? -1:1;
    beam(c,x,165,x+s*116,25,15,rust,'#f8ae43',edge);
    beam(c,x,150,x+s*91,24,10,'#c7732a','#ffbd40',edge);
    cane(c,x-12,31,11,312);cane(c,x+12,31,11,312);
    lash(c,x,110,24,3);lash(c,x,161,23,4);lash(c,x,253,23,3);
  }
  // Slim dangling vines in silhouette behind the ferns.
  for(let i=0;i<3;i++){
    const x=42+i*28;
    const h=65+i*20;
    path(c,`M${x} 37Q${x+24} ${h} ${x+93} 35`,null,'#1c503b',2.5);
    for(let j=0;j<7;j++){
      const u=j/7;
      const v=x+48*u+45*u*u,y=37+2*(h-37)*u*(1-u);
      oval(c,v,y,5,9,j%2?'#198859':'#338a38',j%2?-.7:.7);
    }
  }
  path(c,'M0 -72Q140 1 280 -72',null,'#804427',9);
  path(c,'M0 -73Q140 0 280 -73',null,'#f1af49',6);
  path(c,'M0 -75Q140 -2 280 -75',null,'#fff3af',2.7);
}
function rattan(c,id){
  const wood=['#ffd461','#ffe68d','#ffcd57','#ffec98'][id];
  const edge='#6b3d2c';
  band(c,-19,69,edge);
  band(c,-19,30,vert(c,-19,30,'#f2a13f',wood,wood,'#e79536'));
  band(c,-19,3,'#fff8bc');band(c,8,3,'#ffe693');
  for(const x of [1,36]){
    line(c,x+6,-16,x,9,2.4,edge);
    line(c,x+9,-16,x+3,8,2.6,'#ffec9a');
    line(c,x+33,-12,x+28,7,2.5,'#c86a315a');
    oval(c,x+9,4,2,1.6,'#8a4c34');
    const u=x+9+noise(id*97+x)*14;
    line(c,u,-11,u+1,3,1.8,'#d6752933');
    poly(c,'#fffec183',[u+2,-12,u+6,-12,u+3,4]);
  }
  band(c,14,31,'#643733');
  for(const y of [14,31]){
    band(c,y,15,vert(c,y,15,'#edaf35','#ffc751','#a2501d','#683024'));
    band(c,y+2,1.7,'#ffd56d');
    const x=y===14?18:53;
    rect(c,x,y,6,15,edge);
    rect(c,x+2,y,3,14,'#dc8232');
    rect(c,x+1,y+2,3,3,'#ffdc6b');
    line(c,x-14,y+6,x-3,y+6,1.6,'#80381046');
    line(c,x+11,y+4,x+14,y+4,2,'#fff2a54d');
  }
  band(c,45,2,'#945129');
}
function fronds(c,leaves,x,y,phase,s){
  c.save();
  c.translate(x,y+47);
  c.scale(s,s);
  c.rotate(.05*sin(phase));
  c.drawImage(leaves.bitmap,-98,-15,196,140);
  c.restore();
}

// Keep the posts upright at changes of grade and give both ends of a
// gap their own, complete post instead of cutting through a shared one.
function bollard(c,theme,x){
  if(theme===1){
    cane(c,x,-91,10,109);
    oval(c,x,-90,12.5,4,'#ffec99');
    oval(c,x,-90,9,2.4,'#88502a');
    lash(c,x,-76,11,3);
  }else if(theme===3){
    const ink='#0b2241',ice='#a9e3eb';
    rect(c,x-11,-94,22,112,ink);
    rect(c,x-8,-90,16,108,horz(c,x-8,16,'#f0823e','#a34a44','#673656'));
    rect(c,x-8,-70,16,12,horz(c,x-8,16,'#e4faff','#7f98b2'));
    for(const y of [-91,-83,-55,-28]){
      rect(c,x-12,y,24,7,ink);
      rect(c,x-11,y+1.6,22,2.4,'#7595b8');
    }
    oval(c,x,-92,12,3,ink);
    oval(c,x,-93,11,2,ice);
  }else if(theme===5){
    const ink='#681d3c',shine='#fff3aa';
    rect(c,x-9,-81,18,98,ink);
    rect(c,x-6,-78,12,93,horz(c,x-6,12,'#fcaf52','#db292e','#911a31'));
    for(const y of [-83,-35]){
      rect(c,x-12,y,24,7,ink);
      rect(c,x-11,y+1,22,4,'#ffb824');
      line(c,x-11,y+1,x+11,y+1,1.3,shine);
    }
    oval(c,x,-92,9.3,10.6,ink);
    oval(c,x,-92,7.4,8.6,vert(c,-100,16,shine,'#ffb22e','#d74516'));
    oval(c,x-2,-95,3,2.8,shine);
  }else{
    const night=theme===4;
    const blue=night?'#241946':'#16455b',edge=night?'#55407e':'#467886';
    const gold=night?'#ffae46':'#e79c50';
    const shine=night?'#ffed97':'#ffe6a3';
    rect(c,x-6,-90,12,108,blue);
    line(c,x-3,-82,x-3,0,2,edge);
    rect(c,x-8,-74,16,7,blue);
    rect(c,x-7,-73,14,3,gold);
    rect(c,x-9,-91,18,6,blue);
    rect(c,x-9,-90,18,2.3,gold);
    oval(c,x,-97,7,8,blue);oval(c,x,-97,5,6,gold);
    oval(c,x-1.6,-99,2.7,2.3,shine);
  }
}
function rosette(c){
  const x=34,ink='#681d3c';
  const gilt=vert(c,41,46,'#ffcf33','#f7791b','#ffda52','#f4881f');
  oval(c,x,64,29,30,ink);
  for(let i=0;i<18;i++){
    const a=i/9*PI;
    oval(c,x+23*cos(a),64+23*sin(a),8.8,5.25,
      i%2?'#f68921':'#ffc83a',a);
    oval(c,x+27*cos(a),64+27*sin(a),4.8,2,'#ffdb4f',a);
  }
  oval(c,x,64,23,23,ink);
  oval(c,x,63,21,21,gilt);
  oval(c,x,63,18,18,'#d72c31');
  const points=[];
  for(let i=0;i<10;i++){
    const a=(i/5-.5)*PI,r=i%2?7.3:15;
    points.push(x+r*cos(a),63+r*sin(a));
  }
  poly(c,'#ffe04b',points,'#fff2a1',1.3);
}

// Prepaint one small set per visited route, including the moving accents.
function kit(c,theme){
  return {
    bay:sprite(c,BAY,424,-90,g=>architecture(g,theme)),
    road:[0,1,2,3].map(id=>sprite(c,STEP,84,-20,g=>surface(g,theme,id))),
    post:sprite(c,36,134,-112,g=>bollard(g,theme,18)),
    flame:theme===4&&sprite(c,146,146,-73,lantern),
    badge:theme===5&&sprite(c,68,68,30,rosette),
    edge:(theme===2||theme===4)&&sprite(c,26,275,0,g=>archEnd(g,theme===4)),
    leaves:theme===1&&sprite(c,196,140,-15,g=>{
      fern(g,97,0,.92,1,1);
      fern(g,94,0,-.52,.83,1);
      fern(g,96,0,.38,.9,0);
      fern(g,97,0,-.14,.72,1);
      fern(g,98,0,1.42,.61,0);
    }),
  };
}
function archEnd(c,night){
  const edge=night?'#282049':'#874650';
  const face=night?'#934b78':'#f1b878',rim=night?'#ffa452':'#ffdf9a';
  rect(c,0,0,23,275,edge);
  rect(c,2,0,19,275,horz(c,2,19,rim,face,edge));
  for(let i=0;i<8;i++){
    const y=9+34*i;
    rect(c,2,y,19,2,edge);
    rect(c,2,y+2,19,1.35,rim);
  }
  for(const y of [0,78,144]){
    rect(c,0,y,26,13,edge);
    rect(c,1,y+2,24,8,vert(c,y,10,rim,face));
  }
}
function pillar(c,art,x,y,end){
  if(end&&art.edge){
    c.save();c.translate(x,y+47);c.scale(end,1);
    c.drawImage(art.edge.bitmap,0,0,26,275);
    c.restore();
  }
  c.drawImage(art.post.bitmap,x+end*13-18,y-112,36,134);
  if(art.badge){
    const r=end?20:34;
    c.drawImage(art.badge.bitmap,x+end*r-r,y+64-r,r*2,r*2);
  }
}

export function causeway(c,course,from,to,theme,time,L,R){
  const art=kits[theme]||(kits[theme]=kit(c,theme));
  let x=from,y=course.at(from);
  while(x<to){
    // Widen the adjacent span when only a sliver of arch would remain.
    let z=(floor(x/BAY)+1)*BAY;
    if(z-x<130)z+=BAY;
    if(to-z<130)z=to;
    const q=course.at(z);
    if(z>L-104&&x<R+104){
      attach(c,art.bay,x,y,z,q);
      if(art.flame)sideLight(c,art.flame,(x+z)/2,(y+q)/2,time*2+x*.014);
      if(theme===3)drizzle(c,.24*x+.76*z,.24*y+.76*q,time);
      if(art.leaves&&x-from>92)fronds(c,art.leaves,x,y,time*2+x*.014,.63+.44*noise(x+17));
      pillar(c,art,x,y,x===from?1:0);
      if(z===to)pillar(c,art,z,q,-1);
    }
    x=z;y=q;
  }
  for(let i=floor(max(from,L-2)/STEP);i*STEP<min(to,R+2);i++){
    const u=max(from,i*STEP),v=min(to,(i+1)*STEP);
    if(v-u<.2)continue;
    const id=min(3,floor(noise(i*737+5)*4));
    attach(c,art.road[id],u,course.at(u),v,course.at(v),1.5);
  }
}
