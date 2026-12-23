import {clamp,mix,smooth,noise} from './routes.js';
import {drawProp} from './props.js';
import {drawRider} from './rider.js';

export const ink='#0b2244', cream='#fffde8', gold='#ffdc23';
const {PI, sin, cos, abs, floor, max, min} = Math;
const tau=2*PI;
export const mod=(a,n)=>((a%n)+n)%n;
export function ellipse(c,x,y,rx,ry,col,angle=0) {
  c.fillStyle=col;c.beginPath();c.ellipse(x,y,rx,ry,angle,0,tau);c.fill();
}
export function line(c,x,y,x2,y2,width,color) {
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();
}
export function poly(c,fill,coords,stroke='',w=1){
  c.beginPath();c.moveTo(coords[0],coords[1]);
  for(let i=2;i<coords.length;i+=2)c.lineTo(coords[i],coords[i+1]);
  c.closePath();
  if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.lineWidth=w;c.strokeStyle=stroke;c.stroke()}
}
export function grad(c,x,y,x2,y2,...colors){
  const g=c.createLinearGradient(x,y,x2,y2);
  colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
  return g;
}
export function glint(c,x,y,s,col='#fffef3',h=1.3,angle=0){
  c.save();
  c.translate(x,y);
  c.rotate(angle);
  c.scale(s,s*h);
  c.beginPath();
  c.moveTo(0,-1);
  c.quadraticCurveTo(.065,-.075,1,0);c.quadraticCurveTo(.055,.085,0,1);
  c.quadraticCurveTo(-.055,.085,-1,0);c.quadraticCurveTo(-.065,-.075,0,-1);
  c.fillStyle=col;c.fill();
  c.restore();
}
export function prop(c,x,y,name,time=0,variant=0,s=1,angle=0){
  c.save();
  c.translate(x,y);if(angle)c.rotate(angle);
  if(s!==1)c.scale(s,s);
  drawProp(c,name,time,variant);
  c.restore();
}
function wildGull(c,x,y,w,t,light){
  c.save();
  c.translate(x,y);c.scale(w/20,w/20);
  c.rotate(-.16+.2*sin(t*.4));
  const flap=-2+5*Math.sin(t*2.7)*(.55+.45*Math.sin(t*1.35));
  c.beginPath();
  c.moveTo(-14,flap);
  c.quadraticCurveTo(-6,flap-3,0,-1);c.quadraticCurveTo(6,flap-3,14,flap-1);
  c.quadraticCurveTo(6,flap-.6,1,1.8);
  c.lineTo(-1,1.9);c.quadraticCurveTo(-5,flap,-14,flap);
  c.fillStyle=light?'#fffdf1':'#15538a';c.fill();
  c.restore();
}

export function paintSeascape(c,img,w,h,t,progress=0,rise=0,theme=0,menu=false){
  const scale=h/900;
  const dark=theme===3||theme===4;
  if(img?.width){
    const iw=img.naturalWidth||img.width, ih=img.naturalHeight||img.height;
    const k=max(w/iw,h/ih)*(menu?1.008:1.145);
    const wide=iw*k, high=ih*k;
    const dx=(w-wide)*(menu?.76:.04+.94*progress);
    const dy=(h-high)*.54+clamp(rise*.127*scale,-.45*(high-h),.4*(high-h));
    c.drawImage(img,dx,dy,wide,high);
  }else{
    c.fillStyle=grad(c,0,0,0,h,'#0360d3','#59e8ff','#48acd4','#22bbe1');c.fillRect(0,0,w,h);
  }
  c.save();
  // Tiny crests of sunlight animate independently of the distant painted water.
  const ocean=(theme===2||theme===1?.598:.56)*h+rise*.125*scale;
  const density=menu?72:62;
  for(let i=0;i<density;i++){
    const a=noise(i*23+4);
    const y=ocean+noise(i*31+71)*.39*h;
    const j=sin(i*71+t*(1.9+noise(i)*2.1));
    if(j<-.36)continue;
    const x=mod(a*w-t*7*scale+8*sin(t*2+i*19)*scale,w);
    if(theme===0&&x>w*.72&&y<.75*h)continue;
    const opacity=(j+.36)*.63;
    c.globalAlpha=opacity;
    const size=(2+noise(i*101+3)*11)*scale;
    ellipse(c,x,y,size,1.1*scale,dark?'#adfaff':'#ffffff');
    if(i%3===0&&j>.48)glint(c,x,y,size*j,dark?'#d7f6ff':'#fffde0',1.45);
  }
  c.globalAlpha=.91;
  for(let i=0;i<(menu?7:11);i++){
    const zone=i<4?0:1;
    const group=i-4*zone;
    const rx=mod((zone?.97:.513)+group*.031-t*(zone?.016:.024),1.2)-.08;
    const ry=(zone?.328:.132)+sin(i*4.11+zone)*.035+sin(.94*t+i*2.3)*.008;
    wildGull(c,rx*w,ry*h,(zone?9:13+noise(i+9)*12)*scale,t*.84+i*1.92,!zone||dark);
  }
  if(theme===4){
    for(let i=0;i<34;i++){
      const n=noise(i*77+90);
      const x=mod(noise(422*i+55)*w-t*(7+n*23)*scale,w);
      const y=mod(noise(i*22)*h-t*(6+n*13)*scale,h*.79);
      const k=(.22+n)*scale;
      const g=c.createRadialGradient(x,y,0,x,y,k*26);
      g.addColorStop(0,'#ffb72299');g.addColorStop(1,'#ff470000');
      ellipse(c,x,y,26*k,26*k,g);
      ellipse(c,x,y,3.8*k,5.6*k,'#fed34b');
      ellipse(c,x,y+1.6*k,2.4*k,3.1*k,'#fff6b8');
    }
  }
  c.restore();
}

export function petals(c,w,h,t,n=17,theme=0){
  const colors=theme===1?['#61bb3a','#ffe329','#abd628']:['#ff7591','#ffbbb7','#fff6bd','#ff4469'];
  const s=h/900;
  c.save();
  for(let i=0;i<n;i++){
    const a=noise(323*i+18);
    const speed=s*(79+a*215);
    const x=mod(noise(i*17+3)*w-t*speed,w+150)-75;
    const y=(.11+noise(i+78)*.9+cos(t*1.2+i*38)*.058)*h;
    const r=(2.7+a*7.9)*s,angle=sin(t*3+i*8)*.8-.45;
    c.globalAlpha=.45+.46*a;
    ellipse(c,x,y,r,r*(.07+.39*abs(sin(t*4+i))),colors[i%colors.length],angle);
  }
  c.restore();
}

// Sun-bleached timber and braided mooring rope along the boardwalk.
export function post(c,x,y,s=1){
  c.save();
  c.translate(x,y);
  c.scale(s,s);
  const wood=grad(c,-14,0,14,0,'#ba6450','#ffbe65','#dc834b','#7e4449');
  c.fillStyle=wood;c.fillRect(-13,-90,26,94);
  line(c,-7,-82,-8,-20,1.6,'#a85b4180');line(c,7,-54,5,-12,1.2,'#763f3c80');
  c.fillStyle='#77423c';c.fillRect(-14,-91,28,8);
  c.fillStyle='#e65d38';c.fillRect(-14,-90,28,6);
  ellipse(c,0,-90,14,3.8,'#fff2bb');
  ellipse(c,0,-90,11.4,2.4,'#e39253');
  c.lineCap='round';
  for(let i=0;i<3;i++){
    const dy=-72+6*i;
    line(c,-13,dy+1,13,dy-1,8,'#865342');
    line(c,-13,dy,13,dy-2,5.25,'#f8cea1');
    line(c,-13,dy-.9,13,dy-3,1.75,'#fff7cd');
  }
  c.restore();
}
export function rope(c,a,y1,b,y2,depth=65,s=1){
  const m=(a+b)*.5,h=(y1+y2)*.5+depth;
  c.save();
  c.lineCap='round';c.lineJoin='round';
  for (const [k,col,delta] of [[6.5,'#8e564a',2],[5.3,'#e49c5a',0],[2.5,'#fff8ce',-2]]){
    c.strokeStyle=col;c.lineWidth=k*s;c.beginPath();
    c.moveTo(a,y1+delta);c.quadraticCurveTo(m,h+delta,b,y2+delta);c.stroke();
  }
  c.restore();
}

function deck(c,halfWidth,t,depth){
  const step=115;
  c.fillStyle=grad(c,0,-48,0,depth,'#fff2ba','#fab567','#ffd58a','#f7a256','#e2824e');
  c.fillRect(-halfWidth,-46,halfWidth*2,depth+48);
  c.fillStyle='#a5533c';c.fillRect(-halfWidth,-57,halfWidth*2,15);
  c.fillStyle='#f9b062';c.fillRect(-halfWidth,-57,halfWidth*2,10);
  c.fillStyle='#fff7bd';c.fillRect(-halfWidth,-55,halfWidth*2,4.2);
  const shift=t*310;
  const start=floor((shift-halfWidth)/step)-1;
  for(let i=start;i<=start+2*halfWidth/step+3;i++){
    const x=i*step-shift;
    c.save();
    c.translate(x,-42);
    c.transform(1,0,(x+240)*.00086,1,0,0);
    const d=depth+45;
    const r=noise(i*51+4);
    if(r>.5)poly(c,'rgba(255,251,189,'+((r-.4)*.68)+')',[0,0,step+1,0,step*(1+d*.00086)+1,d,0,d]);
    else poly(c,'rgba(205,80,54,'+((.5-r)*.42)+')',[0,0,step,0,step*(1+d*.00086),d,0,d]);
    line(c,0,0,0,d,4.8,'#8c4741');
    line(c,3,-1,3,d,3.5,'#ffecab');
    line(c,-4,-1,-4,d,3.9,'#b4563480');
    for(let n=0;n<12;n++){
      const a=noise(i*72+n+3);
      const u=7+noise(17*n+3*i)*91;
      const b=2+noise(185*n+i)*d;
      const l=15+a*85;
      poly(c,n%3?'#af4b252a':'#ffeea698',[u,b,u+4,b+l*.34,u+u*.06,b+l]);
    }
    for (const u of [16,step-16]){
      ellipse(c,u,12,4,2.6,'#ffedb9');
      ellipse(c,u,11,3.4,2.5,'#95524a');
      ellipse(c,u-.6,9.7,2,1.1,'#eed0a6');
    }
    c.restore();
  }
}

export function paintMenu(c,img,width,height,t,outfit=0,opts={}){
  const portrait=width/height<1.01;
  const k=height/900,w=width/k,h=900;
  const quiet=!!opts.reduced;
  const wind=quiet?0:t;
  c.save();c.scale(k,k);
  paintSeascape(c,img,w,h,wind,0,0,0,true);
  const hero=opts.wardrobe;
  const compact=portrait&&height<600;
  const cap=compact?1.045:1.16;
  const size=hero?(portrait?min(compact?.92:1.02,w/354):min(1.59,w*.0043)):
    portrait?min(cap*(outfit===7?.87:1),w/367):min(2.37,w*.001489);
  const x=hero?(portrait?w*.5:w*.325):(portrait?w*.496:w*.735);
  const y=hero?(portrait?(compact?445:510):650):(portrait?629:769);
  const tilt=hero?0:portrait?-.054:-.073;
  const s=portrait?.74:1.55;
  c.save();
  c.translate(x,y);c.rotate(tilt);
  const span=287*s;
  const shift=mod(wind*310,span);
  for(let i=floor((-w-shift)/span);i<=w/span+1;i++){
    const px=i*span-shift;
    const base=-48;
    rope(c,px,base-67*s,px+span,base-67*s,82*s,s);
    post(c,px,base,s);
  }
  deck(c,w+110,wind,hero?520:390);
  c.save();c.scale(size,size);
  ellipse(c,-14,3,121,10.6,'#612d4145');
  for(const sign of [-1,1]){
    ellipse(c,sign*72,2,39,4.8,'#5b283f80');
    ellipse(c,sign*72,1.1,18,3.45,'#501f38b0');
  }
  const cycle=mod(wind+1.5,9.2);
  const salute=quiet?0:clamp((t-(opts.hello??-10))/.86);
  const hop=4*salute*(1-salute);
  if(hop>0){
    c.translate(0,-(portrait?14:32)*hop);
    c.rotate(-.07*sin(tau*salute));
    for(let i=0;i<5;i++){
      const a=i*.49-2.37,rad=76+39*salute;
      glint(c,5+rad*cos(a),-203+rad*sin(a),hop*(7+3*sin(13*i)),i%2?gold:cream);
    }
  }
  const waving=quiet?0:max(clamp(min((cycle-3)*2.65,(5.5-cycle)*2.65)),clamp(hop*1.93));
  drawRider(c,{time:t,phase:wind*3+.42,spin:wind*310/size/42,
    effort:.37,happy:.87,hero:smooth(waving),outfit});
  c.restore();c.restore();
  if(!hero) {
    c.save();
    c.translate(0,h);c.scale(portrait?.65:1,portrait?.65:1);
    prop(c,-20,68,'bush',wind,2,2.25);
    prop(c,161,78,'bush',wind,1,1.28);
    prop(c,8,79,'bush',wind,0,1.81);
    c.restore();
    prop(c,w+24,941,'bush',wind+2,1,portrait?.83:1.38);
    if(!portrait){
      prop(c,w+23,983,'bush',wind,0,1.36);
    }
    petals(c,w,h,wind,portrait?8:16);
  }
  c.restore();
  return {x:x*k,y:y*k,scale:size*k};
}
