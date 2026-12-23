import {noise} from './routes.js';
import {causeway} from './viaduct.js';
import {drawReef} from './reef.js';
import {ellipse,glint,line,poly,grad,prop,post,rope} from './coast.js';

const {floor,ceil,abs,min,max,sin,cos} = Math;
const step=70, strut=step*4;
const bayWood=['#ffe297','#f4ac52','#c06137','#843f35','#6b3640','#e98844','#903f29'];
function support(c,x,y,depth,pal,from,to){
  const [,b,,d,e,f]=pal;
  c.fillStyle=e;c.fillRect(x-16,y,32,depth);
  c.fillStyle=f;c.fillRect(x-14,y,14,depth);
  c.fillStyle=d;c.fillRect(x-6,y,15,depth);
  c.fillStyle=b;c.fillRect(x-15,y,3,depth);
  for(const sign of [-1,1]){
    if(x+sign*116>to||x+sign*116<from)continue;
    poly(c,d,[x+sign*90,y+14,x+sign*108,y+14,x+sign*9,y+142,x+sign*9,y+115],e,3.8);
    line(c,x+sign*81,y+35,x+sign*11,y+127,4,f);
    ellipse(c,x+sign*7,y+116,3,3,'#49333d');
  }
  c.fillStyle='#12244875';c.fillRect(x-16,y+17,32,49);
  if(depth>173){
    c.fillStyle=d;c.fillRect(x-21,y+135,42,18);
    c.fillStyle=f;c.fillRect(x-21,y+136,34,11);
    c.fillStyle=b;c.fillRect(x-21,y+137,32,3.3);
  }
}
function plank(c,x,y,x2,y2,id,pal){
  const [a,b,d,e,f,g,r]=pal;
  const shade=noise(id*737+5);
  const u=x2-x, k=(y2-y)/u;
  c.save();
  c.transform(1,k,0,1,x,y);
  c.fillStyle=e;c.fillRect(-1,-16,u+2,74);
  c.fillStyle=g;c.fillRect(-1,-15,u+2,67);
  c.fillStyle=f;c.fillRect(-1,34,u+2,13);
  c.fillStyle=d;c.fillRect(-1,30,u+2,10);
  c.fillStyle=e;c.fillRect(-1,48,u+2,11);
  c.fillStyle=r;c.fillRect(-1,9,u+2,25);
  c.fillStyle=g;c.fillRect(1,14,u-3,18);
  c.fillStyle=d;c.fillRect(1,23,u-3,9);
  c.fillStyle=shade>.4?a:b;c.fillRect(-.5,-19,u+1,32);
  if(shade<.4){c.fillStyle='#ffefb677';c.fillRect(0,-18,u,27)}
  c.fillStyle=b;c.fillRect(-.5,-16,u+1,4);
  c.fillStyle='#fffbc0';c.fillRect(-.5,-19,u+1,3.5);
  c.fillStyle=a;c.fillRect(-.5,6,u+1,5);
  c.fillStyle='#fff5b9';c.fillRect(0,7,u,3);
  line(c,7,-19,0,11,2.4,r);line(c,9,-18,2,10,1.65,'#fff3c9');
  if(u>33){
    const knot=u*(.34+shade*.4);
    poly(c,'#80402a40',[knot,-14,knot+6,3,knot+3,4]);
    poly(c,'#fffaaf91',[u*.33,-10,u*.33-3,5,u*.33-5,1]);
    line(c,0,13,0,31,2,f);
    ellipse(c,12,2.2,2.3,1.65,'#ac593c');
    ellipse(c,u-8,20.5,2.5,2.5,f);
    ellipse(c,u-9,19.5,1.4,1.4,'#ffd989');
    line(c,8,51,10+shade*(u-12),51,1.55,d);
  }
  c.restore();
}
function hazardPaint(c,x,y,k,flip){
  c.save();c.translate(x,y);c.transform(1,k,0,1,0,0);
  if(flip)c.scale(-1,1);
  c.fillStyle='#0f294f';c.fillRect(-72,6,74,25);
  for(let i=0;i<4;i++){
    const u=-71+i*18;
    poly(c,'#ffd531',[u,8,u+10,8,u+17,29,u+7,29]);
    poly(c,'#ffe475',[u,8,u+10,8,u+11,12,u+1,12]);
  }
  c.fillStyle='#8c4739';c.fillRect(0,-19,4,79);
  c.fillStyle='#ffcb73';c.fillRect(1,-19,4,31);
  c.restore();
}

function deckSpan(c,course,from,to,bottom,theme,time,L,R){
  if(theme>0)return causeway(c,course,from,to,theme,time,L,R);
  const pal=bayWood,a=floor(from/strut),b=ceil(to/strut);
  for(let i=a;i<=b;i++){
    const x=i*strut;
    if(x<from+78||x>to-78)continue;
    const y=course.at(x);
    support(c,x,y,bottom-y,pal,from,to);
  }
  for(const x of [from+18,to-18])if(to-from>90)support(c,x,course.at(x),bottom-course.at(x),pal,from,to);
  for(let i=a;i<=b;i++){
    const x=max(from,min(to,i*strut)),z=min(to,(i+1)*strut);
    if(z<=x)continue;
    const y=course.at(x),q=course.at(z);
    rope(c,x,y-78,z,q-78,54,.88);
    post(c,x,y-13,.97);
    if(z===to)post(c,z,q-13,.97);
  }
  for(let i=floor(from/step);i*step<to;i++){
    const x=max(i*step,from),z=min(to,(i+1)*step);
    if(z-x>=.2)plank(c,x,course.at(x),z,course.at(z),i,pal);
  }
}
export function boardwalk(c,course,L,R,bottom,theme,crowd){
  // Include one whole bay so arches ending at gaps never resize on screen.
  const margin=theme?strut+6:145;
  const a=floor((L-margin)/strut)*strut;
  const b=ceil((R+margin)/strut)*strut;
  let from=a;
  for(const gap of course.gaps){
    if(gap.b<a)continue;
    if(gap.a>b)break;
    if(gap.a>from){
      deckSpan(c,course,from,gap.a,bottom,theme,crowd.time||0,L,R);
      hazardPaint(c,gap.a,course.at(gap.a),course.slope(gap.a),false);
    }
    from=gap.b;
  }
  if(from<b)deckSpan(c,course,from,b,bottom,theme,crowd.time||0,L,R);
  for(const [x,v,sc] of crowd){
    if(x<L-84||x>R+84)continue;
    const y=course.at(x)-16;
    ellipse(c,x,y+1,36*sc,4,'#59283c4a');
    prop(c,x,y,'fan',x*.01+crowd.time,v,sc);
  }
  for(const {x,y,variant} of course.signs){
    if(x<L-80||x>R+80)continue;
    prop(c,x,y-14,'sign',0,variant,.96);
  }
  for(const gap of course.gaps)if(gap.b>=a&&gap.b<b)hazardPaint(c,gap.b,course.at(gap.b),course.slope(gap.b),true);
}

// Distant boats run on a slower layer than the boardwalk.
export function shoreline(c,course,L,R,base,t,theme,eyeY){
  const crowd=[];
  crowd.time=t;
  const shift=base*.705;
  const near=theme===2||theme===4;
  for(let i=floor((L-shift-310)/690);i*690<R-shift+310;i++){
    const seed=noise(i*419+84);
    const x=i*690+shift+270*seed,y=eyeY+94+seed*77;
    if(x<L-112||x>R+112)continue;
    const sc=.35+.33*noise(i*184);
    if(seed<.58){
      prop(c,x,y+3.4*sin(t*1.65+i),'boat',t,abs(i)%3,sc,sin(t+i*4)*.035);
      continue;
    }
    const island=seed>.91;
    prop(c,x,y,'rocks',t,1,sc*(island?1.18:1));
    if(island)prop(c,x,y-18,'lighthouse',t,abs(i)%2,sc);
  }
  for(let i=floor((L-480)/485);i*485<R+480;i++){
    const seed=noise(i*17+2+theme*747);
    const x=i*485+seed*194;
    if(x<L-240||x>R+240)continue;
    const y=course.at(x)-2;
    if(course.gap(x)||course.gap(x-125)||course.gap(x+125))continue;
    if(abs(x)<468||abs(x-course.length)<574)continue;
    const sc=.77+noise(i*779)*.42;
    const v=abs(i)%3;
    c.save();
    if(seed<.36){
      const block=course.items.some(o=>abs(o.x-x)<239&&(o.type==='box'||o.type==='crab'||o.type==='buoy'));
      if(seed<.09&&(theme!==3)&&!block&&noise((i-1)*17+2+theme*747)>.09&&abs(course.slope(x))<.13)prop(c,x,y,'shack',t,v,.78);
      else if(near||theme===3){
        prop(c,x,y,'lamp',t,v,1.08);
        if(seed>.24)prop(c,x+110,y+10,'pine',t,v,.78);
      }else prop(c,x,y,theme===0&&i%3===0?'pine':'palm',t,v,.87*sc);
      if(!course.gap(x+75))prop(c,x+75,course.at(x+75)+6,'bush',t,v,.7*sc);
      if(seed>.21)prop(c,x-38,course.at(x-38)+7,'bush',t,(v+1)%3,.54*sc);
    }else if(seed<.54&&theme!==3&&!course.items.some(o=>abs(o.x-x)<247&&['crab','box','buoy'].includes(o.type))) {
      if(!near)prop(c,x,y,'umbrella',t,v,sc*.92);
      for(let j=0;j<3;j++){
        const sx=x-83+j*84;
        crowd.push([sx,(j+v)%3,.82]);
      }
    }else if(seed<.71){
      prop(c,x,y+4,'bush',t,v,sc*.64);
    }
    c.restore();
  }
  if(theme===5||theme===4||theme===2) {
    // Strings of pennants over selected plazas.
    const spacing=3600;
    for(let i=floor((L-580)/spacing);i*spacing<R+580;i++){
      const tx=1240+i*spacing,y=course.at(tx)-415;
      if(tx<L-260||tx>R+260||course.gap(tx-240)||course.gap(tx+240))continue;
      for(let dir of [-1,1]){
        const x=tx+dir*240;
        line(c,x,y-87,x,course.at(x),7,'#253858');
        line(c,x-2,y-87,x-2,course.at(x),2,'#d7c09d');
        ellipse(c,x,y-87,7,9,'#ffb43d');
      }
      prop(c,tx,y,'flags',t,abs(i)%3);
    }
  }

  for(const {x,type} of course.gates){
    if(x<L-554||x>R+554) continue;
    const y=course.at(x);
    if(type==='flag'){
      line(c,x,y,x,y-205,8,'#0c294d');
      line(c,x-1,y,x-1,y-205,4,'#f1ffff');
      ellipse(c,x,y-211,7,9,'#ffd44e');
      poly(c,'#00c992',[x+3,y-201,x+114,y-171+7*sin(t*3),x+3,y-143], '#143358',3);
      line(c,x+20,y-177,x+29,y-167,5,'#fff');line(c,x+29,y-167,x+43,y-185,5,'#fff');
      crowd.push([x-68,1,.95]);
    }else{
      for(const dir of [-1,1])for(let n=0;n<3;n++){
        const px=x+dir*(204+n*84);
        crowd.push([px,n,.95+.11*(n%2)]);
      }
      prop(c,x,y+6,type,t,0,1.12);
    }
  }
  return crowd;
}
export function breakers(c,L,R,bottom,t,theme) {
  const dark=theme===3||theme===4;
  const seaTop=175;
  const xStart=floor((L-210)/18)*18;
  for(let k=0;k<3;k++){
    const a=seaTop+k*33;
    if(a>bottom+14)break;
    const colors=dark?['#173675','#183370','#0d2256']:['#0396c4','#00b9d1','#008dba'];
    c.fillStyle=k===2?grad(c,0,a,0,bottom,colors[k],dark?'#041436':'#075481'):colors[k];
    c.beginPath();
    for(let x=xStart;x<=R+200;x+=18){
      let y=a+sin(x*.013+t*2+k*14)*6+cos(x*.035-t*3+k*7)*4;
      if(x===xStart)c.moveTo(x,y);else c.lineTo(x,y);
    }
    c.strokeStyle=dark?'#399ccb':'#72faff';c.lineWidth=7;c.stroke();
    c.strokeStyle=dark?'#b8d5ff':'#fff';c.lineWidth=3;c.stroke();
    c.lineTo(R+210,bottom+150);c.lineTo(xStart,bottom+150);c.closePath();c.fill();
  }
  if(bottom>seaTop)for(let i=floor(L/39)-2;i<R/39+1;i++){
    const a=noise(i*903+5),b=noise(i*23+911);
    const x=i*39+cos(t*2+a*3)*6,y=seaTop+6+min(bottom-seaTop,248)*b+5*sin(t+i);
    ellipse(c,x,y,7+14*a,1.4,dark?'#599ed777':'#7bf9ffc0');
    if(a>.71)glint(c,x,y,8*abs(sin(t*3+i*8)),'#fff',1.45);
  }
  if(bottom>420)drawReef(c,L,R,bottom,t,theme);
}
