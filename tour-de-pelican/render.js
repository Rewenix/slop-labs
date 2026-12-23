import { routes, clamp, mix, smooth, noise } from './routes.js';
import { sampleGhost, BIKE_SCALE } from './race.js';
import { mod, prop, ink, cream, gold, ellipse, glint, grad, line, poly, paintSeascape, petals } from './coast.js';
import { boardwalk, shoreline, breakers } from './track.js';
import { drawPod } from './wildlife.js';
import { drawRival } from './rival.js';
import { drawRider } from './rider.js';
import { finishPose } from './finish.js';

const { PI, sin, cos, abs, atan2, floor, ceil, min, max }=Math;
const tau=PI*2;
const burstColors=['#fc3152','#ffb911','#16e8e1','#ffef75','#9ee454','#fffbed'];
function circle(c,x,y,s,width,color){
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.arc(x,y,s,0,tau);c.stroke();
}
function text(c,msg,x,y,size,color,stretch=1) {
  c.save();
  c.translate(x,y);
  c.scale(stretch,stretch);
  c.font=size+'px Fugaz, sans-serif';c.textAlign='center';c.textBaseline='middle';
  c.strokeStyle=ink;c.lineJoin='round';c.lineWidth=size*.165;c.strokeText(msg,0,1.8);
  c.fillStyle=color;c.fillText(msg,0,0);
  c.restore();
}
function pickUp(c,i,t) {
  const {x,y,type}=i;
  const phase=x*.014+2.75*t;
  const rise=sin(phase)*5;
  switch(type) {
    case 'shell': case 'heart':{
      const k=y+sin(phase)*8;
      const s=1.12+.05*cos(t*5);
      const shell=type==='shell';
      const g=c.createRadialGradient(x,k,0,x,k,58);
      g.addColorStop(0,shell?'#ff8fdc':'#ffce94');g.addColorStop(.51,'#fff1c1c0');g.addColorStop(1,'#ffb0dd00');
      ellipse(c,x,k,58,58,g);
      for(let j=0;j<4;j++)glint(c,x+39*cos(t*2+j*PI/2),k+37*sin(t*2+j*PI/2),5+sin(t*3+j)*3);
      prop(c,x,k,type,t,0,s);
      break;
    }
    case 'fish': {
      ellipse(c,x,y+rise,23,19,'#fff4a548');
      prop(c,x,y+rise,type,t+phase*.21,0,1.01);
      const twinkle=sin(t*4.29+x*.132);
      if(twinkle>.69)glint(c,x+10,y-13+rise,7*(twinkle-.69)/.31);
      break;
    }
    case 'hoop':{
      c.save();c.translate(x,y);c.scale(.48,1);
      circle(c,0,0,101,25,ink);circle(c,0,0,101,18,'#ff9b0a');circle(c,0,-1,98,10,gold);circle(c,0,0,95,4,cream);
      for(let j=0;j<14;j++){
        const a=t*3+tau*j/14;
        ellipse(c,100*cos(a),100*sin(a),6,4,cream);
      }
      c.restore();
      for(let j=0;j<4;j++)glint(c,x+51*cos(j*PI/2+t*2),y+105*sin(j*PI/2+t*2),13);
      break;
    }
    case 'gull':
      prop(c,x,y+sin(t*4+x)*10,type,t+x,0,1.17);
      break;
  }
}
function littleWeather(c,w,h,t,theme,quiet){
  if(theme===3){
    c.save();c.strokeStyle='#c9faff7a';c.lineWidth=1.35;
    c.beginPath();
    for(let i=0;i<165;i++){
      const y=mod(h*noise(142*i)+t*(.9+noise(i))*h,h);
      const x=mod(w*noise(i*361+7)-t*548,w);
      c.moveTo(x,y);c.lineTo(x-12,y+19);
    }
    c.stroke();c.restore();
    if(!quiet&&mod(t,9)<.38){
      c.fillStyle='rgba(195,232,255,'+.13*abs(sin(t*16))+')';c.fillRect(0,0,w,h);
    }
  }else if(theme===5||theme===4) {
    for(let j=0;j<3;j++){
      const a=t*.54+j*.59;
      const s=mod(a,1);
      if(s>.66)continue;
      const x=(.16+.68*noise(floor(a)*27+9*j))*w;
      const y=(.11+.2*noise(floor(a)*19+j))*h;
      const size=(1-(1-s)**3)*h*.112;
      c.save();c.globalAlpha=.88-1.3*s;
      const color=burstColors[(floor(a)+j)%burstColors.length];
      for(let k=0;k<23;k++){
        const dir=tau*k/23, r=size*(.81+.22*noise(k*31));
        line(c,x+r*cos(dir),y+r*sin(dir)+s*s*55,x+r*cos(dir)*.77,y+r*sin(dir)*.77+s*s*42,3,color);
        ellipse(c,x+r*cos(dir),y+r*sin(dir)+s*s*55,2,2,cream);
      }
      c.restore();
    }
  }
}

export class Scene {
  constructor(images,settings){
    this.images=images;
    this.settings=settings;
    this.reset();
  }
  reset() {
    this.particles=[];this.captions=[];this.trail=[];this.scared=[];
    this.shake=0;this.flash=0;this.camY=null;this.camZoom=0;this.fast=0;
    this.after=0;this.tableau=null;this.prevTheme=-1;this.fade=0;this.lane=143;this.raceSide=1;this.lead=0;
  }
  caption(msg,x,y,color=cream,size=34,time=.93) {
    if(this.captions.length>=3)this.captions.shift();
    const prev=this.captions.at(-1);
    // Shell/hoop pairs may arrive only a fraction of a second apart.
    if(prev&&prev.t>.18){
      if(prev.msg.includes('CHAIN'))this.captions.pop();
      else if(msg.includes('CHAIN'))return;
    }
    this.captions.push({msg,x,y,color,size,max:time,t:time});
  }
  event(r,type,d={}){
    const x=r.x,y=r.y;
    const {item,amount,points}=d;
    const flash=(color,k)=>{this.flash=k;this.flashColor=color};
    switch(type){
      case 'fish':
        this.burst('star',item.x,item.y,5,gold,95);
        if(d.chain>1&&d.chain%10===0){
          this.caption(d.chain+' CHAIN',x+119,y-197,gold,27,.73);
        }
        break;
      case 'heart':case 'shell':case 'hoop':
        this.burst('star',item.x,item.y,23,type==='heart'?'#ff4161':type==='shell'?'#ffa1d6':gold,226);
        this.caption((type==='heart'?(points?'FULL HEARTS':' +1 HEART'):type==='shell'?'SHELL':'SKY RING')+(points?' +'+points:''),x+118,y-193,type==='shell'?'#ffceef':cream);
        break;
      case 'jump':
        this.burst('dust',x-24,y-6,9,cream,95);break;
      case 'bounce':
        this.burst('star',x,y,19,'#6bf8ff',260);this.burst('dust',x,y,8,cream,130);
        break;
      case 'flip':
        this.burst('star',x-40,y-87,9,'#68fff5',133);
        break;
      case 'perfect':
        this.burst('star',x,y-12,16,gold,208);
        this.caption((amount>2?amount+'× FLIP':amount===2?'DOUBLE FLIP':'BACKFLIP')+'  +'+points,x+148,y-194,gold,37);
        this.shake=2.3;break;
      case 'wobble':
        this.burst('dust',x,y,17,cream,193);
        this.shake=4;this.caption('WOBBLE!',x+70,y-190,'#ffce91');break;
      case 'bell':
        if(!d.gull)this.caption('DING!',x+83,y-197,gold,26,.54);
        break;
      case 'shoo':
        this.scared.push({x:item.x,y:item.y,elapsed:0});
        this.burst('star',item.x,item.y,15,'#dafcff',205);
        this.caption('DING! +300',x+71,y-226,gold,33,.88);
        break;
      case 'land':
        if(d.intensity>.38)this.burst('dust',x-20,y,7,cream,125);break;
      case 'boost':
        this.shake=3;
        this.burst('star',x,y-66,28,'#ffed3e',350);
        flash('#ffea70',.11);break;
      case 'hit':
        this.shake=12;
        this.burst('star',x+55,y-68,24,'#ff6551',304);
        flash('#ff3145',.23);
        this.caption('OUCH!',x+65,y-198,'#ff9a94');
        break;
      case 'splash':
        this.shake=8;
        this.burst('splash',x,y-12,35,'#cfffff',505);
        this.caption('SPLASH!',x+68,y-232,'#a8ffff');break;
      case 'smash':
        this.burst('star',item.x,item.y-20,13,'#fff7c0',340);
        this.caption('+'+points,x+103,y-213,gold,30,.64);
        break;
      case 'record':
        this.burst('confetti',x+119,y-274,44,'',306);
        break;
      case 'checkpoint':this.burst('confetti',x,y-172,25,'',292);break;
      case 'finish':
        this.burst('confetti',x-150,y-320,92,'',484);
        this.burst('confetti',x+150,y-320,90,'',457);
        break;
    }
  }
  burst(type,x,y,n,color,power) {
    const reduced=this.settings.reduced;
    if(reduced)n*=.41;
    const conf=type==='confetti', splash=type==='splash',dust=type==='dust';
    for(let i=0;i<n;i++){
      const a=Math.random()*tau;
      const speed=(.29+Math.random()*.93)*power;
      const t=conf?1.35+Math.random():splash?.7+Math.random()*.38:.22+Math.random()*.32;
      const vx=cos(a)*speed*(splash?.61:1)-(dust?110:0);
      const vy=-(splash||conf?.28*speed:0)-abs(speed*sin(a));
      const size=(dust?10:4)+Math.random()*(dust?14:7);
      this.particles.push({x,y,vx,vy,t,max:t,color:conf?burstColors[i%burstColors.length]:i%3?color:cream,type,size,a});
    }
    if(this.particles.length>350)this.particles.splice(0,40);
  }
  update(r,dt,t){
    if(r.won){
      const was=this.after;
      this.after+=dt;
      this.tableau=finishPose(r,this.after,this.settings.reduced);
      r=this.tableau;
      if(was<.63&&this.after>=.63){
        this.burst('confetti',r.x-148,r.y-295,56,'',355);
        this.burst('confetti',r.x+208,r.y-278,62,'',321);
      }
    }
    const c=r.course;
    const rise=mix(c.at(r.x),c.at(r.x+345),.29);
    const jump=max(0,rise-r.y);
    const target=rise-jump*.39;
    const quiet=this.settings.reduced;
    this.camY=this.camY===null?target:mix(this.camY,target,1-Math.exp(-dt*5.25));
    this.fast=mix(this.fast,r.boost>0?1:0,1-Math.exp(-dt*5));
    const lead=r.finn?r.x-r.finn.x:0;
    if(r.finn){
      // Project the far lane slightly to one side on a tie. Smooth the overtake
      // and merge the lanes at the finish. The gap timer always uses world space.
      if(abs(lead)>21)this.raceSide=Math.sign(lead);
      const near=smooth(clamp((219-abs(lead))/185));
      const split=1-.8*smooth(clamp((abs(r.y-r.finn.y)-52)/122));
      const approach=smooth(clamp((c.length-max(r.x,r.finn.x))/659));
      const pad=(143-.37*abs(lead))*this.raceSide*near*split*approach;
      this.lane=mix(this.lane,pad,1-Math.exp(-dt*12.7));
    }
    const racing=!quiet&&r.finn&&!r.finn.won&&!r.done;
    const keepClose=racing?smooth(clamp((lead-70)/230))*smooth(clamp((800-lead)/250)):0;
    this.lead=mix(this.lead,keepClose,1-Math.exp(-dt*2.7));
    const zooming=.111*this.fast+clamp(jump/340)*.081+.075*this.lead;
    this.camZoom=mix(this.camZoom,quiet?.06:zooming,1-Math.exp(-dt*3.3));
    this.shake=max(0,this.shake-dt*43);
    this.flash=max(0,this.flash-dt*.91);
    this.fade=max(0,this.fade-dt*.72);
    if(this.prevTheme!==r.theme){
      if(this.prevTheme!==-1) this.fade=1;
      this.prevTheme=r.theme;
    }
    for(const gull of this.scared)gull.elapsed+=dt;
    this.scared=this.scared.filter(g=>g.elapsed<1.6);
    for(const p of this.particles){
      p.x+=dt*p.vx;p.y+=p.vy*dt;
      p.a+=dt*6;
      p.vy+=dt*(p.type==='splash'?1190:p.type==='star'?570:p.type==='confetti'?640:260);
      p.vx*=Math.exp(-dt*1.6);p.t-=dt;
    }
    this.particles=this.particles.filter(p=>p.t>0);
    for(const p of this.captions){
      p.x+=dt*r.vx*.67;p.y-=dt*65;p.t-=dt;
    }
    this.captions=this.captions.filter(p=>p.t>0);
    if(!r.done&&dt>0&&t>0&&t!==this.trail.at(-1)?.t){
      this.trail.push({x:r.x-38,y:r.y-84,t});
      if(r.grounded&&Math.random()<dt*11)this.burst(r.surf?'splash':'dust',r.x-51,r.y-4,1,r.surf?'#90ffff':'#ffeba0',r.surf?315:55);
      if(r.boost>0&&Math.random()<dt*38)this.burst('star',r.x-48,r.y-50,2,gold,119);
    }
    this.trail=this.trail.filter(p=>p.t>t-.59);
  }
  streak(c,r,t) {
    if(r.boost<=0&&!r.spinning&&!r.surf&&this.fast<.06)return;
    const ps=this.trail;
    if(ps.length<=2)return;
    c.save();
    const boost=this.fast>.05;
    const cols=boost?['#ff5a37','#ff9d02','#ffde28','#fff7ad','#fffdf0']:['#fff9ce','#8defff','#fff'];
    c.globalAlpha=boost?min(.95,.36+this.fast):.59;
    for(let j=0;j<cols.length;j++){
      const amp=boost?16:6;
      const dy=j-cols.length*.5;
      c.beginPath();
      for(let i=0;i<ps.length;i++){
        const w=i/ps.length;
        const p=ps[i];
        c.lineTo(p.x,p.y+dy*w*amp+6*sin(12*t+i*.15));
      }
      for(let i=ps.length-1;i>=0;i--){
        const w=i/ps.length;
        const p=ps[i];
        c.lineTo(p.x,p.y+(dy+1.01)*w*amp+6*sin(12*t+i*.15));
      }
      c.closePath();c.fillStyle=cols[j];c.fill();
    }
    c.restore();
  }
  effects(c,r,time,range) {
    c.save();
    for(const p of this.particles){
      const k=p.t/p.max, s=p.size*min(1,k*2.7);
      c.globalAlpha=p.type==='dust'?k*.55:min(1,k*2.25);
      if(p.type==='star')glint(c,p.x,p.y,s,p.color,1.26,p.a);
      if(p.type==='confetti'){
        c.save();c.translate(p.x,p.y);c.rotate(p.a);c.fillStyle=p.color;c.fillRect(-s/2,-s,s*cos(p.a),s*1.45);c.restore();
      }
      if(p.type==='dust')ellipse(c,p.x,p.y,s,s*.65,p.color);
      if(p.type==='splash')ellipse(c,p.x,p.y,s*.52,s*1.21,p.color,atan2(p.vy,p.vx)-PI/2);
    }
    c.globalAlpha=1;
    for(const g of this.scared){
      const u=g.elapsed;
      prop(c,g.x-u*180,g.y-u*480-u*u*180,'gull',time*3,0,1.08,.67);
    }
    let yCeil=Infinity;
    for(let i=this.captions.length-1;i>=0;i--){
      const p=this.captions[i];
      const k=p.t/p.max;
      const s=1+.15*sin(clamp((1-k)*3)*PI);
      const leftEdge=r.x-(range*.203), halfWidth=p.msg.length*p.size*.328*s;
      const x=max(leftEdge+halfWidth,p.x);
      const y=min(p.y,r.y-215,yCeil);
      c.globalAlpha=min(1,k*4);
      text(c,p.msg,x,y,p.size,p.color,s);
      yCeil=y-p.size*1.25;
    }
    c.restore();
  }
  wildlife(c,r,theme,t,L,R){
    const cse=r.course;
    for(const g of cse.gaps){
      const center=(g.a+g.b)/2;
      if(center<L-230||center>R+560||center<r.x-780)continue;
      // The first jump in Sunbeam Bay is the introductory dolphin encounter.
      const id=r.endless?floor(g.a/1391):cse.gaps.indexOf(g);
      const kind=r.endless?[1,-1,0,-1][id%4]:
        [[0,-1],[-1,0,1,-1,0,-1],[-1,0,-1,-1,-1],[1,-1,-1,0,-1,-1,-1,1],[0,-1,-1,0,-1,-1],[1,-1,0,-1,-1,-1,-1,1,-1]][theme][id];
      if(kind!==0&&kind!==1)continue;
      const diff=r.x-center;
      const phase=(kind?.44:.45)+(diff+124)/(kind?1330:968);
      if(phase<=0||phase>=1)continue;
      const scale=kind?.99:(g.b-g.a<235?.79:.98);
      const y=cse.at(center)+(kind?94:51);
      c.save();
      c.translate(center+.23*(diff+124)-(kind?0:14),y);
      c.scale(scale,scale);drawPod(c,phase,kind);
      c.restore();
    }
  }
  rival(c,r,t,L,R){
    let opp=r.finn;
    if(opp?.won)opp=finishPose(opp,r.elapsed-opp.elapsed+this.after,true);
    else if(opp&&r.won)opp=finishPose(opp,this.after,true);
    if(!opp||opp.x<L-180||opp.x>R+180)return;
    const dy=abs(r.y-opp.y);
    const x=opp.x-this.lane;
    const rise=opp.course.at(x)-opp.course.at(opp.x);
    const y=opp.y+rise-15;
    const overlap=clamp((abs(x-r.x)+dy-38)/128);
    c.save();
    c.globalAlpha=(.16+.84*overlap)*(opp.hurt?.65+.21*sin(31*t):1);
    if(!opp.course.gap(x)){
      const radius=60*clamp(1-((opp.floor??0)-opp.y)*.002);
      ellipse(c,x,(opp.floor??0)+rise-13,radius,6,'#23305287',opp.groundAngle);
    }
    if(opp.boost>0){
      const g=c.createLinearGradient(x-157,y-62,x-16,y-85);
      g.addColorStop(0,'#1c7dff00');g.addColorStop(1,'#43eeff');
      poly(c,g,[x-173,y-94,x,y-83,x,y-40,x-158,y-52]);
      line(c,x-137,y-79,x-55,y-77,3,'#e1ffff');
    }
    if(overlap>.4&&dy<140&&abs(x-r.x)>116&&x>L+111&&x<r.x+470&&(!r.spinning||abs(x-r.x)>171)){
      text(c,'FINN',x,y-178,20,'#fff385');
      poly(c,ink,[x-6,y-166,x+6,y-166,x,y-158]);
    }
    c.translate(x,y);
    const anchor=opp.spinning?61+sin(PI*opp.flip)**2*29:0;
    c.translate(0,-anchor);c.rotate(opp.rotation-opp.hurt*.26);
    c.translate(0,anchor);c.scale(BIKE_SCALE*.88,BIKE_SCALE*.88);
    drawRival(c,{time:t+.45,phase:opp.pedal+1.5,spin:opp.spin,glide:opp.gliding,
      effort:opp.boost>0?1:opp.grounded?.72:.35,lean:opp.grounded?clamp(-opp.groundAngle*2,-.55,.65):clamp(opp.vy*.001,-.8,.7),
      hurt:opp.hurt,happy:opp.won?1:clamp(opp.cheer+.28),hero:opp.won?1:0});
    c.restore();
  }
  rider(c,r,t,outfit,ghost){
    const x=r.x,y=r.y;
    if(ghost?.length&&!r.done){
      const pose=sampleGhost(ghost,r.elapsed);
      if(pose){
        const {x:ax,y:ay,rotation,center}=pose;
        const delta=abs(x-ax)+abs(y-ay);
        if(ax<=r.course.length&&delta>141&&abs(x-ax)<1180){
          c.save();
          c.translate(ax,ay);
          c.globalAlpha=clamp((delta-141)/185)*.48;
          text(c,'BEST',0,-209,20,'#fff');
          c.translate(0,-center);c.rotate(rotation);c.translate(0,center);
          c.scale(BIKE_SCALE,BIKE_SCALE);
          drawRider(c,{time:t,phase:t*9,spin:ax/(42*BIKE_SCALE),outfit});
          c.restore();
        }
      }
    }
    if(!r.finn)this.streak(c,r,t);
    if(!r.course.gap(x)){
      const low=r.floor??0;
      const size=clamp(1-(low-y)*.0019);
      ellipse(c,x,low+2,74*size,9*size,'#61243e68',r.groundAngle);
      if(r.grounded){
        for(const z of [-1,1]){
          const lift=z===1?(r.wheelie||0)*2.85:0;
          ellipse(c,x+z*46,low+2+z*46*r.groundAngle,14*(1-lift),3.8*(1-lift),'#49244c91',r.groundAngle);
        }
      }
    }
    c.save();
    c.translate(x,y);
    if(r.wheelie){
      c.translate(-46,-27.5);c.rotate(-r.wheelie);c.translate(46,27.5);
    }
    const thud=r.squeeze*.085;
    const angle=r.rotation+r.wobble*.61*sin(t*34)-r.hurt*.26;
    // Rotate a flip about the center of mass. Normal riding pivots about the tires.
    const center=sin(PI*r.flip)**2*29+(r.spinning?61:0);
    c.translate(0,-center);c.rotate(angle);c.translate(0,center);
    c.scale(BIKE_SCALE*(1+thud*.2),BIKE_SCALE*(1-thud));
    if(r.invincible>0&&!r.done)c.globalAlpha=.68+.32*cos(t*26);
    if(r.boost>0){
      const g=c.createRadialGradient(0,-125,30,0,-125,190);
      g.addColorStop(0,'#fff56cb0');g.addColorStop(1,'#ffb32a00');ellipse(c,0,-125,186,186,g);
    }
    const drawBike=r.puffin?drawRival:drawRider;
    drawBike(c,{
      time:t,phase:r.pedal,spin:r.spin,glide:r.gliding,
      effort:r.done?.25:r.boost>0?1:r.grounded?.6:.28,
      lean:r.spinning?.94:r.grounded?clamp(-r.groundAngle*2,-.55,.65):clamp(r.vy*.001,-.8,.7),
      hurt:r.done&&!r.won?.88:r.hurt,happy:r.won?1:clamp(r.cheer*1.6+.24),hero:r.won?(r.wave??1):0,outfit
    });
    c.restore();
    if(r.spinning){
      c.save();c.translate(x,y-82);c.rotate(r.rotation);
      for(const m of [1,-1]){
        c.lineCap='round';c.beginPath();
        c.arc(0,0,110,m*PI/2,m*PI/2+1.9);c.strokeStyle='#ffffffbb';c.lineWidth=4;c.stroke();
      }
      c.restore();
    }
  }
  draw(c,r,w,h,t,outfit=0,ghost=null){
    if(r.won&&this.tableau)r=this.tableau;
    const course=r.course,theme=r.theme;
    const quiet=this.settings.reduced;
    const portrait=w/h<1;
    const height=portrait?min(h/920,w/805):min(h/745,w/1110);
    const cheer=quiet?0:smooth(clamp((this.after-.09)/1.01));
    const scale=mix(height/(1+this.camZoom),min(h/459,w/380),cheer);
    const anchor=mix(portrait?.648:.752,portrait?.68:.794,cheer)*h;
    const focus=mix(portrait?(r.finn?.28:.221)+.064*this.lead:.241+.115*this.lead,.509,cheer);
    const cx=r.x-focus*w/scale;
    const cy=this.camY??0;
    const L=cx-65,R=cx+w/scale+65,bottom=cy+(h-anchor)/scale+60;
    const art=this.images[routes[theme].art]||this.images.bay;
    const progress=r.progress;
    c.save();
    const shake=quiet?0:this.shake;
    if(shake){
      c.translate(sin(t*124)*shake*.72,sin(t*147)*shake);
      c.fillStyle='#14649c';c.fillRect(-20,-20,w+40,h+40);
    }
    const skyTime=quiet?t*.32:t;
    paintSeascape(c,art,w,h,skyTime,progress,-cy,theme);
    if(this.fade>0&&!quiet){
      c.save();c.globalAlpha=this.fade;
      paintSeascape(c,this.images[routes[(theme+5)%6].art],w,h,skyTime,1,-cy,(theme+5)%6);
      c.restore();
    }
    littleWeather(c,w,h,t,theme,quiet);
    c.save();
    c.translate(-cx*scale,anchor-cy*scale);c.scale(scale,scale);
    c.lineJoin='round';
    const horizon=[.54,.59,.58,.667,.593,.59][theme];
    const crowd=shoreline(c,course,L,R,cx,t,theme,cy+(horizon*h-anchor)/scale);
    if(!quiet)this.wildlife(c,r,theme,t,L,R);
    boardwalk(c,course,L,R,bottom+30,theme,crowd);
    breakers(c,L,R,bottom,t,theme);
    if(theme>1){
      c.fillStyle=['','','#ff8b301a','#17449333','#48147d42','#ff76251b'][theme];
      c.fillRect(L,cy-h/scale,R-L,2*h/scale);
    }
    if(r.finn){this.streak(c,r,t);this.rival(c,r,t,L,R)}
    for(const i of course.items){
      if(i.x<L-90||i.x>R+90||(i.used&&i.type!=='boost'&&i.type!=='buoy'))continue;
      if(['box','boost','buoy','crab'].includes(i.type)){
        const slope=Math.atan(course.slope(i.x,36));
        if(i.type!=='boost')ellipse(c,i.x,i.y+1,36,6,'#49244c50',slope);
        if(i.type==='buoy'&&i.used&&r.x-i.x<100){
          c.save();c.translate(i.x,i.y);c.scale(1.12,.61+.39*clamp((r.x-i.x)/100));prop(c,0,0,i.type,t,0,1.05,slope);c.restore();
        }else prop(c,i.x,i.y,i.type,t+i.x*.004,0,i.type==='crab'?1.1:1,slope);
      }else pickUp(c,i,t);
    }
    this.rider(c,r,t,outfit,ghost);
    this.effects(c,r,t,w/scale);
    // Faster fragments near the camera frame the lower edge.
    for(let i=floor(L*1.215/621)-2;i<ceil((R*1.215)/621)+2;i++){
      const tx=621*i-.215*cx;
      const a=noise(i*61+5);
      if(a>.46||tx<L-160||tx>R+160)continue;
      const y=bottom+108+96*a;
      prop(c,tx,y,'bush',t,i%3+3,1.87-.7*a);
    }
    c.restore();
    if(!quiet){
      if(theme!==3&&theme!==4)petals(c,w,h,t*1.5,theme===2?18:8,theme);
      if(this.fast>.04){
        c.save();
        for(let i=0;i<32;i++){
          const base=noise(i*139+3);
          const y=(base>.5?.77+.23*noise(i*122):.24*noise(i*82))*h;
          const x=w*mod(noise(i*22+9)-t*(.9+noise(i)),1.28)-.27*w;
          c.globalAlpha=this.fast*.61*noise(i*155);
          poly(c,i%3?cream:gold,[x,y,x+.195*w,y-1,x+.225*w,y+1,x,y+3]);
        }
        c.restore();
      }
      if(this.flash>0){
        c.save();c.globalAlpha=this.flash;c.fillStyle=this.flashColor;
        c.fillRect(-25,-25,w+50,h+50);c.restore();
      }
    }
    c.restore();
  }
}
