// Split-screen championship portrait. Both riders share the same live
// animation rig as the race. All poster geometry uses a 640 by 200 canvas.
import {drawRider} from './rider.js';
import {drawRival} from './rival.js';

const {sin,cos,PI}=Math;
const INK='#102645',CREAM='#fffdec',GOLD='#ffca13';
const paths=new Map();
function path(d){
  if(typeof d!=='string')return d;
  if(!paths.has(d))paths.set(d,new Path2D(d));
  return paths.get(d);
}
function gradient(c,x,y,u,v,...stops){
  const g=c.createLinearGradient(x,y,u,v);
  stops.forEach((s,i)=>g.addColorStop(i/(stops.length-1),s));
  return g;
}
function shape(c,d,fill,w=0,ink=INK){
  const p=path(d);
  if(fill){c.fillStyle=fill;c.fill(p);}
  if(w){c.lineWidth=w;c.strokeStyle=ink;c.stroke(p);}
}
function place(c,x,y,r=0,s=1){
  c.save();
  c.translate(x,y);
  if(r)c.rotate(r);
  if(s!==1)c.scale(s,s);
}
function glint(c,x,y,s,r=0,color=CREAM){
  place(c,x,y,r,s);
  shape(c,'M0 -1.32 Q.12 -.15 .99 0 Q.12 .15 0 1.32 Q-.12 .15 -.99 0 Q-.12 -.15 0 -1.32Z',color);
  c.restore();
}
function star(c,x,y,s,r=0,color=GOLD,w=0,stroke=INK){
  place(c,x,y,r,s);
  shape(c,'M0 -1 L.31 -.34 L1 -.26 L.5 .21 L.62 .94 L0 .59 L-.62 .94 L-.5 .21 L-1 -.26 L-.31 -.34Z',color,w,stroke);
  c.restore();
}

let screen;
function halftone(c){
  if(!screen){
    screen=new Path2D();
    for(let i=0;i<17;i++)for(let j=0;j<20;j++){
      const x=i*10+5*(j%2),y=j*10+4;
      const r=3.75-.19*i-.008*Math.abs(100-y);
      if(r<=.37)continue;
      screen.moveTo(x+r,y);
      screen.arc(x,y,r,0,PI*2);
    }
  }
  shape(c,screen,'#12215f33');
}

function panel(c,right){
  c.fillStyle=right?
    gradient(c,28,186,282,11,'#aa1f62','#ef334b','#ff613c','#ff9553'):
    gradient(c,35,177,291,0,'#1338bc','#047be8','#00cddb','#56fadd');
  c.fillRect(0,0,640,200);
  const glow=c.createRadialGradient(151,115,8,151,115,177);
  glow.addColorStop(0,right?'#fff791':'#faffd6');
  glow.addColorStop(.46,right?'#ffbf3dc2':'#4bffffc9');
  glow.addColorStop(1,'#ffffff00');
  c.fillStyle=glow;c.fillRect(0,0,349,200);
  halftone(c);
  shape(c,'M-4 0 H42 L228 80Z M65 0 L156 0 L252 69Z M225 0 L269 0 L290 62Z M-4 56 L226 89 L-4 93Z M-4 115 L228 107 L-4 151Z M-4 185 L238 133 L64 200 L-4 200Z M187 200 L270 135 L238 200Z',right?'#84145350':'#18299450');
  shape(c,'M-5 8 L230 80 L-5 32Z M-5 98 L216 94 L-5 108Z M28 200 L220 132 L107 200Z M138 0 L196 0 L261 63Z M305 0 H336 L310 63Z M267 200 L296 131 L301 200Z',right?'#ffe78977':'#f1ffff70');
  shape(c,'M-1 35 L214 82 L-1 42Z M-2 86 L136 87 L-2 89Z M-2 126 L131 111 L-2 132Z M-2 169 L175 124 L-2 184Z M160 -5 L211 47 L154 -5Z M310 -2 H317 L304 31Z','#ffffffb0');
}

// Reuse fixed layers, keeping the live cyclists, reflections and speed
// streaks independent of display density. The artwork cache is < 3 MiB.
const prints = new Map();
function stamp(c,paint,x,y,w,h,d=2.25){
  let image=prints.get(paint);
  if(!image){
    if(typeof OffscreenCanvas!=='undefined')image=new OffscreenCanvas(w*d,h*d);
    else if(typeof document!=='undefined'){
      image=document.createElement('canvas');
      image.width=w*d;image.height=h*d;
    }else return paint(c);
    const pen=image.getContext('2d');
    if(!pen)return paint(c);
    pen.scale(d,d);pen.translate(-x,-y);
    pen.lineCap=pen.lineJoin='round';
    paint(pen);
    if(image.transferToImageBitmap)image=image.transferToImageBitmap();
    prints.set(paint,image);
  }
  c.drawImage(image,x,y,w,h);
}

function paper(c){
  panel(c,0);
  c.save();
  c.clip(path('M348 0 H640 V200 H278Z'));
  c.translate(640,0);c.scale(-1,1);
  panel(c,1);
  c.restore();
}

function divider(c){
  shape(c,'M332 -5 H367 L320 74 L344 62 L306 126 L322 119 L292 205 H263 L306 121 L287 130 L320 72 L304 78Z','#0a3061');
  shape(c,'M344 -4 H357 L312 81 L335 72 L297 132 L311 127 L283 205 H271 L315 111 L295 123 L329 61 L311 71Z','#ffe569');
  shape(c,'M331 -5 H352 L309 86 L329 76 L295 145 L314 132 L280 205 H265 L309 117 L289 125 L325 56 L309 65Z',CREAM);
}

function letters(c){
  c.textAlign='center';c.textBaseline='alphabetic';
  c.font='90px Fugaz,Impact,sans-serif';
  c.strokeStyle=INK;c.lineWidth=15;
  c.strokeText('VS',-4,38);
  c.strokeText('VS',-4,30);
  c.lineWidth=2;
  c.fillStyle=c.strokeStyle='#e65318';
  c.fillText('VS',-4,37);c.strokeText('VS',-4,37);
  c.fillStyle=c.strokeStyle='#ff9213';
  c.fillText('VS',-4,34);c.strokeText('VS',-4,34);
  c.lineWidth=2.2;c.strokeStyle='#fffdba';c.strokeText('VS',-4,30);
  const gold=c.createLinearGradient(0,-36,0,32);
  gold.addColorStop(0,'#fffed9');
  gold.addColorStop(.28,'#fff67a');
  gold.addColorStop(.5,'#ffec32');
  gold.addColorStop(.51,'#ffbf15');
  gold.addColorStop(1,'#ff9800');
  c.fillStyle=gold;c.fillText('VS',-4,30);
}

function versus(c,t){
  place(c,320,99,-.115+.018*sin(2.1*t),1+.018*sin(3.2*t));
  if(!prints.has(letters)&&typeof document!=='undefined'&&document.fonts&&!document.fonts.check('90px Fugaz'))letters(c);
  else stamp(c,letters,-72,-52,144,104,3);
  glint(c,32,-35,7+2*sin(4*t),.1,'#ffffff');
  c.restore();
}

function cup(c){
  const glaze=gradient(c,-42,0,42,0,'#e96913','#ffbb17','#fff16a','#ffbf08','#ec6517');
  for(const sign of [-1,1]){
    c.save();c.scale(sign,1);
    // Inlaid loops on either side of the bowl.
    const handle='M34 -36 Q61 -42 56 -23 Q54 -4 23 5';
    shape(c,handle,null,13,INK);
    shape(c,handle,null,6.1,'#ffb416');
    shape(c,'M39 -38 Q56 -41 56 -28 M54 -20 Q49 -11 35 -5',null,2.1,'#fff78e');
    c.restore();
  }

  // Squared gilt plinth, turned stem and navy enamel foot.
  shape(c,'M-10 10 Q-4 30 -21 35 V42 H21 V35 Q4 30 10 10Z',glaze,4);
  shape(c,'M-3 15 Q-2 29 -12 34 L2 32 V16Z','#fffda8');
  shape(c,'M-25 34 H25 Q30 34 31 39 L33 52 H-33 L-31 39 Q-30 34 -25 34Z',gradient(c,0,34,0,52,'#415985','#102445'),4);
  shape(c,'M-32 48 H32 Q36 49 36 52 V56 H-36 V52 Q-36 49 -32 48Z',glaze,3.8);
  shape(c,'M-16 37 H16 V45 H-16Z',glaze);
  shape(c,'M-13 39 H10',null,1.8,CREAM);

  const bowl='M-39 -45 Q-37 10 -2 17 Q37 13 39 -45Z';
  shape(c,bowl,glaze,4.6);
  c.save();c.clip(path(bowl));
  shape(c,'M-39 -43 C-30 -3 -4 18 35 -9 L15 24 H-41Z','#f3840c');
  shape(c,'M28 -41 C29 -19 20 -1 5 10 Q30 2 37 -31Z','#ff9c00');
  shape(c,'M-31 -40 Q-29 -14 -15 -10 Q-24 -20 -21 -40Z','#fffcaa');
  shape(c,'M-39 -39 H39 V-31 L-39 -27Z','#cb511749');
  shape(c,'M-24 -12 Q-19 -.5 -10 3',null,2.3,'#fff077');
  c.restore();
  star(c,0,-12,16,0,'#ff9413',.17,'#ac4315');
  star(c,0,-14,14.6,0,'#fff688',.1,'#fffef0');
  star(c,0,-14,10.6,0,'#ffd21c');
  shape(c,'M-39 -51 H39 Q45 -51 45 -45 Q45 -39 39 -39 H-39 Q-45 -39 -45 -45 Q-45 -51 -39 -51Z',glaze,4.4);
  shape(c,'M-38 -47 H8 M16 -47 H24',null,2.8,CREAM);
  shape(c,'M-12 15 Q-13 11 -9 11 H9 Q13 11 12 15 Q12 20 7 20 H-7 Q-12 20 -12 15Z',glaze,3.5);
  shape(c,'M-7 14 H3',null,1.7,'#fff79f');
}

function flags(c){
  for(const dir of [-1,1]){
    c.save();c.scale(dir,1);
    shape(c,'M-24 45 L26 -47',null,10,INK);
    shape(c,'M-24 45 L26 -47',null,3.6,'#ffd530');
    const flag='M26 -44 C41 -48 43 -28 66 -32 L47 5 C29 10 27 -10 7 -8Z';
    shape(c,flag,CREAM,4);
    c.save();c.clip(path(flag));
    shape(c,'M25 -44 Q33 -45 39 -41 L34 -29 Q27 -35 19 -32Z M49 -34 Q58 -31 67 -34 L61 -21 Q53 -19 43 -23Z M34 -29 L43 -23 L37 -11 L28 -16Z M14 -20 Q20 -21 28 -16 L22 -4 L6 -5Z M37 -11 Q48 -5 56 -8 L49 7 L31 5Z',INK);
    c.restore();
    c.restore();
  }
  star(c,0,5,21,-.08,GOLD,.22,INK);
  star(c,0,4,13,-.08,'#fff490');
}

function badge(c){
  shape(c,'M-17 -13 Q-15 -19 0 -19 Q15 -19 17 -13 L15 5 Q13 14 0 20 Q-13 14 -15 5Z',gradient(c,0,-18,0,19,'#fff794','#ffb914'),3.8);
  shape(c,'M-13 -12 Q0 -17 13 -12 L11 4 Q10 10 0 15 Q-10 10 -11 4Z',gradient(c,0,-12,0,13,'#28efbd','#00987a'),1.8);
  shape(c,'M-7 -1 L-2 4 L8 -7',null,5.1,CREAM);
}

function shine(c,t,i,lit){
  const p=t*3.4+i*2.7;
  glint(c,i?191:173,i?33:39,6.5+3*sin(p),.1*sin(p));
  glint(c,i?202:195,i?48:32,3.6+1.6*cos(p));
  glint(c,i?31:210,i?85:158,5+2*cos(p*1.35));
  if(lit){
    glint(c,i?82:34,41,9+3*sin(p*.8),-.2);
    glint(c,i?194:208,151,7+2*cos(p));
  }
}

// Converging speed streaks keep the center clear.
function streaks(c,t,i,fast){
  for(let n=0;n<11;n++){
    const u=(t*(fast?1.2:.81)+n*.348+i*.2)%1;
    const ang=((n*23)%45-22)*.023;
    const d=110+305*u;
    const k=sin(u*PI);
    place(c,299-d*cos(ang),100-d*sin(ang),ang);
    c.scale(.75+.41*cos(n*4.4),.6+.7*k);
    c.globalAlpha*=k*.68;
    shape(c,'M-33 -1 L80 0 L6 1.7Z',CREAM);
    c.restore();
  }
}

function celebrate(c,t,i){
  for(let j=0;j<28;j++){
    const z=(j*.3421+t*(.21+.047*(j%3)))%1;
    const x=10+(j*67)%258+12*sin(2*PI*z+j),y=247*z-22;
    const rot=t*(.87+.28*(j%3))+1.39*j;
    if(j%4===0)star(c,x,y,7+j%5,rot,'#ffdc19',.13,'#fff9d6');
    else{
      place(c,x,y,rot);
      c.scale(1,.33+Math.abs(.7*cos(rot*3)));
      shape(c,'M-4 -9 L4 -6 L2 7 L-4 9Z',[CREAM,'#ffbc0a','#ff674d','#48fbe7','#fff162'][j%5]);
      c.restore();
    }
  }
}

export function drawFaceoff(c,width,height,t,outfit=0,ready=[false,false],winner=null,reduced=false){
  if(!(width>0&&height>0))return;
  t=reduced ? .42 : t||0;
  c.save();
  c.scale(width/640,height/200);
  c.lineJoin=c.lineCap='round';
  c.clip(path('M0 0 H640 V200 H0Z'));
  c.imageSmoothingEnabled=true;
  if(width<460)c.imageSmoothingQuality='medium';
  stamp(c,paper,0,0,640,200,1.75);
  const tied=winner===-1;
  for(let i=0;i<2;i++){
    c.save();
    if(i===1){c.translate(640,0);c.scale(-1,1);}
    const win=winner===i,lose=winner===1-i;
    const set=winner===null&&!!ready[i];
    const clock=t+(i?1.18:0),phase=clock*3.1;
    const crown=!i&&outfit===7;
    const side=i?'M0 0 H292 L362 200 H0Z':'M0 0 H348 L278 200 H0Z';
    if(win||set||tied){
      const glow=c.createRadialGradient(136,107,25,136,107,188);
      glow.addColorStop(0,'#ffffcd');
      glow.addColorStop(.4,win?'#ffe51ce3':'#fff68395');
      glow.addColorStop(1,'#ffec6500');
      shape(c,side,glow);
    }
    streaks(c,t,i,win||set);
    if(win)celebrate(c,t,i);
    const s=(i?1.32:crown?1.09:1.16)*(win ? 1.016 : lose ? .93 : 1);
    const x=(i ? 109 : 77)+(win && !i ? -4 : lose ? -3 : 0);
    const y=(i?22:crown?50:17)+(win ? 0 : lose ? 17 : 0);
    place(c,x,y+1.55*sin(clock*2.7),0,s);
    c.translate(0,265);
    (i?drawRival:drawRider)(c,{
      time:clock,phase,spin:phase*2.4,outfit,
      lean:(win ? .1 : lose ? .06 : .34)+.03*sin(clock*1.94),effort:set ? .74 : .55,
      happy:win ? 1 : lose ? 0 : i ? .22 : .63
    });
    c.restore();
    if(!lose)shine(c,t,i,win||set||tied);
    if(lose){
      shape(c,side,'#061d4885');
    }
    c.restore();
    if(set){
      place(c,i ? 410 : 222,30+1.2*sin(4*clock),i ? .12 : -.12);
      badge(c);
      c.restore();
    }
  }
  divider(c);
  if(winner===null)versus(c,t);
  else{
    place(c,320,99+2.3*sin(2.69*t),tied?0:(winner===0?-.065:.065)+.032*sin(t*2.27));
    if(tied)stamp(c,flags,-72,-56,144,112);
    else stamp(c,cup,-68,-60,136,124);
    glint(c,-36,-46,8+3*sin(3.2*t),.16,'#ffffff');
    glint(c,32,31,5+3*cos(4.6*t),-.23,CREAM);
    c.restore();
  }
  c.restore();
}
