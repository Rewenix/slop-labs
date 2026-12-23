import {paintSeascape,ellipse,line,poly,glint,prop,ink,cream,grad} from './coast.js';
import {boardwalk} from './track.js';
import {drawRider} from './rider.js';
import {drawRival} from './rival.js';
import {readable,timeLabel} from './progress.js';
import {noise,routes} from './routes.js';

const tau=Math.PI*2;
const {sin,cos,PI}=Math;
const gold='#ffcf21';
function letters(c,msg,x,y,size,color=ink,face='Fugaz',align='center',limit=1570){
  c.textAlign=align;
  c.textBaseline='middle';
  c.font=size+'px '+face+',sans-serif';
  c.fillStyle=color;
  c.fillText(msg,x,y,limit);
}
function star(c,x,y,size,on=true){
  c.save();
  c.translate(x,y);c.rotate(-.05);
  const pts=[];
  for(let n=0;n<10;n++){
    const a=PI*n/5, r=n%2?size*.51:size;
    pts.push(sin(a)*r,-cos(a)*r);
  }
  poly(c,on?grad(c,0,-size,0,size,'#fff269','#ffcf22','#ff8a0f'):'#cddbee',pts,ink,3.8);
  if(on)poly(c,'#fff9c1',[-size*.6,-size*.2,0,-size*.33,0,-size*.74,-size*.16,-size*.29]);
  c.restore();
}
function seal(c,r){
  c.save();c.translate(1480,178);c.rotate(.17);
  const color=r.first?'#984019':'#19527c';
  const base=r.first?'#ffeb69':'#fff9da';
  const points=[];
  for(let n=0;n<64;n++){
    const a=tau*n/64,rad=n%2?105:98;
    points.push(cos(a)*rad,sin(a)*rad);
  }
  c.save();c.translate(0,6);poly(c,'#0c21405c',points);c.restore();
  poly(c,base,points,ink,5);
  for(const size of [91,84]){
    c.beginPath();c.arc(0,0,size,0,tau);c.strokeStyle=color;c.lineWidth=size===91?5:1.75;c.stroke();
  }
  for(const dir of [-1,1])line(c,-63,dir*31,63,dir*31,3,color);
  if(r.endless){
    letters(c,'COAST',0,-51,24,color);
    letters(c,'ENDLESS',0,2,31,color);
    letters(c,'RIDE',0,54,23,color);
  }else{
    letters(c,r.first?'GOLD':'STAGE',0,-51,24,color);
    if(r.first)star(c,0,0,28);
    else letters(c,String(r.index+1).padStart(2,'0'),0,5,55,color);
    for(const dir of [-1,1])glint(c,dir*58,0,9,color);
    letters(c,r.first?'MEDAL':'FINISH',0,54,22,color);
  }
  c.restore();
}
function cardBorder(c,w,h){
  c.fillStyle=cream;
  c.fillRect(0,0,w,h);
  c.save();c.beginPath();c.rect(12,12,w-24,h-24);c.clip();
  for(let i=-16;i<=34;i++){
    const x=i*82;
    poly(c,i%2?'#ee4f47':'#0a6ea2',[x,0,x+59,0,x-897,h,x-956,h]);
  }
  c.restore();
  c.fillStyle=cream;c.fillRect(25,25,w-50,h-50);
}
// An illustrated souvenir of this ride. All media stays in this browser.
export function drawPostcard(canvas,r,images,kit){
  const c=canvas.getContext('2d',{alpha:false});
  const w=1680,h=1120;
  canvas.width=w;canvas.height=h;
  c.lineCap=c.lineJoin='round';
  c.imageSmoothingQuality='high';
  cardBorder(c,w,h);
  const stage=r.theme;
  const theme=routes[stage],art=images[theme.art]||images.bay;
  const t=2.2+stage*.32;
  c.save();c.beginPath();c.roundRect(44,44,w-88,794,13);c.clip();
  paintSeascape(c,art,w,860,t,.62,0,stage,true);
  // A low-angle view of the same hand-painted bridge as the ride.
  const roll=-.064;
  const road=x=>751+(x-1080)*Math.tan(roll);
  c.save();c.translate(1080,751);c.rotate(roll);c.scale(1.64,1.64);
  const course={gaps:[],signs:[],at:()=>0,slope:()=>0};
  boardwalk(c,course,-700,440,280,stage,[]);
  c.restore();
  if(stage===4||stage===3){
    prop(c,154,road(154)-28,'lamp',t,1,1.3,roll);
    prop(c,1540,road(1540)-28,'lamp',t,1,1.2,roll);
  }
  for(let i=0;i<58;i++){
    const x=noise(i*105+stage*71)*w,y=noise(i*941+14)*758;
    if(x>850&&x<1390)continue;
    const dx=noise(257*i)*22-11;
    line(c,x,y,x+dx,y+8+sin(i)*10,7,['#fffacc','#ff375a','#ffbd32','#26e4de'][i%4]);
  }
  if(r.finn){
    c.save();
    const x=r.first?464:524;
    c.translate(x,road(x)-13);c.rotate(roll);
    ellipse(c,0,0,170,11,'#21234775');
    c.scale(1.49,1.49);
    drawRival(c,{time:t,spin:r.spin,phase:r.pedal+1,effort:.8,happy:.82,vector:true,blink:0});
    c.restore();
  }else{
    const x=388;
    prop(c,x-85,road(x-85)-21,'fan',t,0,1.97,roll);
    prop(c,x+90,road(x+90)-19,'fan',t,2,1.86,roll);
  }
  c.save();c.translate(1080,751);c.rotate(roll);
  ellipse(c,0,5,263,18,'#52253b64');
  for(const d of [-1,1])ellipse(c,d*160,3,68,8,'#49214165');
  c.scale(2.24,2.24);
  drawRider(c,{time:t,spin:r.spin,phase:r.pedal,hero:1,effort:.39,happy:1,blink:0,outfit:kit,vector:true});
  c.restore();
  prop(c,34,918,'bush',t,1,2.38);
  prop(c,1685,882,'bush',t,2,2.2);
  if(images.logo&&(images.logo.naturalWidth||images.logo.width)){
    const len=r.finn?630:661;
    c.save();c.translate(77,68);c.rotate(-.012);
    c.drawImage(images.logo,0,0,len,len*(images.logo.naturalHeight||images.logo.height)/(images.logo.naturalWidth||images.logo.width));
    c.restore();
  }
  c.restore();
  seal(c,r);
  c.strokeStyle=ink;c.lineWidth=4;c.beginPath();c.roundRect(44,44,w-88,794,13);c.stroke();
  const blue='#086c9e';
  const title=r.endless?'ENDLESS RIDE':theme.name.toUpperCase();
  letters(c,title,78,941,71,ink,'Fugaz','left',618);
  if(r.endless)letters(c,readable(r.distance)+' METERS',85,1025,38,blue,'Lilita','left',610);
  else{
    [1,2,4].forEach((v,n)=>star(c,113+74*n,1020,31,!!(r.stars&v)));
    letters(c,r.finn?r.first?'BEAT FINN':'RIVAL RACE':'SOLO TOUR',325,1026,35,blue,'Lilita','left',368);
  }
  for(const [x,label,val] of [[880,'SCORE',readable(r.score)],[1173,'FLIPS',r.flips],[1462,'TIME',timeLabel(r.elapsed)]]){
    line(c,x-146,898,x-146,1038,3,'#c7d1bc');
    letters(c,label,x,920,35,blue);
    letters(c,String(val),x,1001,61,ink,'Lilita','center',250);
  }
}
