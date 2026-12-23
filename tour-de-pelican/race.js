import { Course, ENDLESS, COAST_METERS, clamp, mix, METER } from './routes.js';
export const TICK=1/120, RUSH_COST=18, BIKE_SCALE=.655, FLIP_TIME=.545;
const TAU=Math.PI*2;
const stampKeys=['score','fish','flips','perfects','hoops','hits','elapsed','shells','bestChain','pedal','spin','charge','x'];
export const ghostStep=1/12;

// The first sample follows the first physics tick. Unwrap the angle over
// each short interval so crossing a full turn never spins the ghost backward.
export function sampleGhost(frames,elapsed){
  if(!Array.isArray(frames)||frames.length<6||frames.length%3)return null;
  const pos=Math.max(0,(elapsed-TICK)/ghostStep);
  const last=frames.length/3-1;
  if(pos>last+1)return null;
  const i=Math.min(last-1,Math.floor(pos))*3;
  // The final interval can end between samples. Coast for that fraction only.
  const k=pos-i/3;
  const x=mix(frames[i],frames[i+3],k);
  const y=mix(frames[i+1],frames[i+4],k);
  const delta=(frames[i+5]-frames[i+2])*.01;
  const arc=Math.atan2(Math.sin(delta),Math.cos(delta));
  const rotation=frames[i+2]*.01+k*arc;
  if(!Number.isFinite(x+y+rotation))return null;
  const turn=Math.sin(rotation*.5)**2;
  const spinning=Math.abs(arc)>.39||turn>.08;
  const center=spinning?61+29*turn:0;
  return {x,y,rotation,center};
}
export class Race {
  constructor(index,emit=()=>{},seed=22,assist=false){
    this.course=new Course(index,seed);
    this.index=index;
    this.emit=emit;
    this.assist=assist;this.usedAssist=false;
    this.endless=index===ENDLESS;
    this.baseSpeed=this.course.info.speed;
    this.done=false; this.won=false;
    this.x=0; this.y=0; this.vx=this.baseSpeed*.69;this.vy=0;
    this.pedal=0; this.spin=0; this.angle=0;this.groundAngle=0;
    this.air=0; this.held=false; this.grounded=true; this.hasJump=false;
    this.gliding=0; this.wings=false; this.launch=0;
    this.jumpBuffer=0;this.flipBuffer=0;this.coyote=0;
    this.flip=0;this.spinning=false;this.airFlips=0;this.wobble=0;
    this.charge=0;this.boost=0;this.boostMax=0;this.surge=0;this.surf=false;
    this.invincible=0;this.bonk=0;this.cheer=0;this.squeeze=0;
    this.lives=3; this.score=0;this.fish=0;this.flips=0;
    this.hoops=0;this.perfects=0;this.hits=0;this.shells=0;
    this.elapsed=0;this.chain=0;this.bestChain=0;this.chainTimer=0;
    this.checkpoint=null;this.restarts=0;
    this.frames=[];this.frameTimer=0;
    this.bellCooldown=0;
    if(!this.endless) {
      this.flags=[.32,.64].map(part=>this.course.road.find(r=>r.x>this.course.length*part).x);
      this.flags.forEach(x=>this.course.gates.push({x,type:'flag'}));
    }
  }
  get first(){return !!(this.won&&this.finn&&(!this.finn.won||this.elapsed<=this.finn.elapsed))}
  get distance(){return Math.round(this.x/METER)}
  get shellCount(){return (this.shells&1)+((this.shells>>1)&1)+((this.shells>>2)&1)}
  get combo(){return 1+Math.min(3,Math.floor(this.chain/10))}
  get section(){return this.endless?Math.floor(this.x/(METER*COAST_METERS)):this.index}
  get theme(){return this.section%ENDLESS}
  get progress(){return this.endless?this.x/(METER*COAST_METERS)-this.section:clamp(this.x/this.course.length)}
  get stars(){return this.won&&!this.endless?1+(this.shells===7?2:0)+(this.score>=this.course.info.target?4:0):0}
  get hurt(){return clamp(this.bonk*1.65)}
  pressJump(){
    if(!this.done && !this.held) {
      this.jumpBuffer=.155;
      this.held=true;
    }
  }
  releaseJump(){this.held=false}
  trick(){
    if(this.done)return;
    if(this.grounded&&this.jumpBuffer<=0){
      if(this.bellCooldown<=0){
        this.bellCooldown=.45;
        this.cheer=.4;
        const gull=this.course.items.find(i=>i.type==='gull'&&!i.used&&i.x>=this.x-35&&i.x<this.x+510);
        this.emit('bell',{gull});
        if(gull){
          gull.used=true;
          this.score+=300;this.fill(3);
          this.emit('shoo',{item:gull,points:300});
        }
      }
    } else if(!this.spinning||this.flip>.68) this.flipBuffer=.17;
  }
  takeoff(strength,kind){
    this.hasJump=true;
    this.grounded=false;this.coyote=0; this.air=0;
    this.vy=-strength; this.jumpBuffer=0;
    this.squeeze=0;this.airFlips=0;
    this.launch=kind==='bounce'?1:0;
    this.emit(kind);
  }
  rush(duration,pad=false){
    if(!pad)this.charge=0;
    this.boostMax=this.boost=Math.max(duration,this.boost);
    this.surge=.46;
    this.cheer=.65;
    this.emit('boost',{pad});
  }
  fill(n){
    if(this.boost>0)return;
    this.charge=Math.min(RUSH_COST,this.charge+n);
    if(this.charge>=RUSH_COST)this.rush(2.55);
  }
  catch(item){
    item.used=true;
    let points=0;
    const {type}=item;
    if(type==='fish'){
      this.fish++; this.chain++; this.bestChain=Math.max(this.bestChain,this.chain);
      this.chainTimer=2.15;
      points=30*this.combo*(this.boost>0?2:1);
      this.fill(1);
    }
    if(type==='heart'){
      if(this.lives>=3)points=350;
      this.lives=Math.min(3,this.lives+1);
      this.cheer=.65;
    }
    if(type==='shell'){
      this.shells|=1<<item.number;
      points=500; this.cheer=.65;
      this.fill(3);
    }
    if(type==='hoop'){
      this.hoops++; points=400;
      this.vy=Math.min(this.vy,-460);
      this.cheer=.65;this.fill(5);
    }
    this.score+=points;
    this.emit(type,{item,points,chain:this.chain});
  }
  hit(type,item){
    if(item)item.used=true;
    // A two-crab formation counts as one obstacle, even as Rush fades.
    const smashing=this.boost>0||(item?.pair&&item.pair===this.clearedPair);
    if(this.invincible>0||smashing) {
      if(smashing&&item){
        if(item.pair)this.clearedPair=item.pair;
        this.score+=150;
        this.emit('smash',{item,points:150});
      }
      return;
    }
    this.lives--; this.hits++;
    this.invincible=this.assist?3.5:2.1;
    this.bonk=.76;this.cheer=0;
    this.chain=0; this.chainTimer=0;
    this.charge=Math.floor(this.charge*.5);
    this.vx=this.baseSpeed*.46;
    this.spinning=false;this.airFlips=0;this.flip=0;
    this.emit(type,{item,lost:!this.lives});
    if(this.lives<=0)this.finish(false);
  }
  finish(won){
    this.done=true; this.won=won; this.held=false;
    this.emit(won?'finish':'fail');
  }
  saveFlag(x){
    this.checkpoint=Object.fromEntries(stampKeys.map(key=>[key,this[key]]));
    this.checkpoint.x=x;
    this.checkpoint.used=this.course.items.map(item=>item.used);
    this.emit('checkpoint');
  }
  retryFlag(){
    if(!this.checkpoint)return false;
    const p=this.checkpoint;
    const fresh=new Race(this.index,this.emit,this.course.seed,this.assist);
    for(const key of stampKeys)fresh[key]=p[key];
    fresh.course.items.forEach((item,i)=>item.used=p.used[i]);
    fresh.y=fresh.course.at(p.x);
    fresh.restarts=this.restarts+1;
    fresh.usedAssist=this.usedAssist;
    fresh.checkpoint=p;
    fresh.invincible=2.2;
    fresh.frames=this.frames.slice(0,Math.ceil(p.elapsed/ghostStep)*3);
    Object.assign(this,fresh);
    return true;
  }
  land(surf){
    this.grounded=true;this.surf=surf;this.launch=0;this.hasJump=false;
    this.y=this.floor;this.squeeze=clamp(this.vy/720,.28,1);
    this.vy=0;this.wings=false;
    if(this.spinning&&this.flip<.76){
      this.vx*=.66;
      this.wobble=.61; this.cheer=0;
      this.chain=0; this.emit('wobble');
    }else{
      const amount=this.airFlips+(this.spinning?1:0);
      if(amount){
        this.flips+=amount;this.perfects++;
        this.surge=.7;this.cheer=.81;
        const points=[0,200,600,1200,2100][Math.min(4,amount)];
        this.score+=points;this.fill(amount*3);
        this.emit('perfect',{amount,points});
      }else if(this.air>.12)this.emit('land',{intensity:this.squeeze});
    }
    this.air=0;this.spinning=false;this.flip=0;this.airFlips=0;
    this.flipBuffer=0;
  }
  step(dt=TICK){
    if(this.done)return;
    const c=this.course;
    this.moveRival?.();
    this.elapsed+=dt;
    if(this.assist)this.usedAssist=true;
    this.invincible=Math.max(0,this.invincible-dt);
    this.bonk=Math.max(0,this.bonk-dt);
    this.cheer=Math.max(0,this.cheer-dt);
    this.wobble=Math.max(0,this.wobble-dt);
    this.bellCooldown=Math.max(0,this.bellCooldown-dt);
    this.squeeze=Math.max(0,this.squeeze-dt*4.6);
    this.surge=Math.max(0,this.surge-dt);
    this.coyote=Math.max(0,this.coyote-dt);
    this.boost=Math.max(0,this.boost-dt);
    this.chainTimer=Math.max(0,this.chainTimer-dt);
    if(!this.chainTimer)this.chain=0;
    if(this.endless)c.extend(this.x);
    const rise=c.slope(this.x,47);
    const base=this.baseSpeed+ (this.endless?Math.min(126,this.x/960):0);
    const target=base*(this.boost>0?1.47:1)+this.surge*104+(this.grounded?rise*base*.43:0);
    this.vx=mix(this.vx,target,1-Math.exp(-dt*(this.boost>0?6.2:2.55)));
    const prevX=this.x;
    this.x+=this.vx*dt;
    this.pedal+=dt*(this.grounded?this.vx*.023:2.5);
    this.spin+=dt*this.vx/(42*BIKE_SCALE);
    const gap=c.gap(this.x);
    const floor=this.floor=(c.at(this.x-47)+c.at(this.x+47))*.5;
    this.groundAngle=Math.atan(c.slope(this.x,47));
    if(this.grounded){
      this.y=floor;
      this.coyote=.129;
      if(gap){
        if(this.boost>0||this.surf||this.invincible>0)this.surf=true;
        else {this.grounded=false;this.air=0}
      } else this.surf=false;
    }
    if(this.jumpBuffer>0 && (this.grounded || (this.coyote>0 && !this.hasJump))){
      this.takeoff(828-clamp(rise,-.27,.23)*289,'jump');
    }
    this.jumpBuffer=Math.max(0,this.jumpBuffer-dt);
    if(!this.grounded){
      this.air+=dt;
      if(this.flipBuffer>0&&!this.spinning&&(this.hasJump||this.vy<0)){
        this.spinning=true;this.flip=0;this.flipBuffer=0;
        this.emit('flip');
      }
      if(this.spinning){
        this.flip+=dt/FLIP_TIME;
        if(this.flip>=1){
          this.spinning=false;this.airFlips++;this.flip=0;
        }
      }
      const glide=this.held&&this.air>.14&&this.vy>-165&&this.hasJump;
      if(glide&&!this.wings&&!this.spinning)this.emit('glide');
      this.wings=glide;
      if(glide){
        this.vy+=dt*1140;
        const maxFall=this.spinning?206:151;
        if(this.vy>maxFall)this.vy=Math.max(maxFall,this.vy-4700*dt);
      }else this.vy+=dt*2050;
      this.y+=this.vy*dt;
      if(!gap&&this.y>=floor&&this.vy>=0)this.land(false);
      if(gap&&this.y>=floor&&this.vy>=0&&(this.boost>0||this.invincible>0))this.land(true);
      if(gap&&this.y>floor+62){
        this.hit('splash');
        this.y=floor;this.vy=-530;this.surf=true;
        this.hasJump=true;this.air=0;
      }
    }
    this.flipBuffer=Math.max(0,this.flipBuffer-dt);
    this.gliding=mix(this.gliding,this.wings&&!this.spinning&&!this.grounded?1:0,1-Math.exp(-17*dt));
    const pitch=this.grounded?this.groundAngle:clamp(this.vy*.00044,-.32,.29);
    this.angle=mix(this.angle,pitch,1-Math.exp(-dt*(this.grounded?47:11)));
    if(this.done)return;
    // The scarf and most of the beak are deliberately outside the damage hitbox.
    const centerY=this.y-83;
    for(const i of c.items){
      if(i.used)continue;
      const dx=i.x-this.x;
      if(dx>222||dx< -169)continue;
      const dy=i.y-centerY;
      switch(i.type){
        case 'fish': case 'heart': case 'shell': {
          const magnet=this.boost>0?1.86:1;
          const sx=(dx-12)/(86*magnet);
          const sy=dy/((i.type==='fish'?104:113)*magnet);
          if(sx*sx+sy*sy<1)this.catch(i);
          break;
        }
        case 'hoop':
          if(Math.abs(dx)<43&&Math.abs(dy)<103)this.catch(i);
          break;
        case 'buoy':
          if(dx<39&&dx> -59&&this.y>=i.y-36&&this.vy>=0){
            i.used=true;
            this.y=i.y-20;
            this.takeoff(1220,'bounce');
            this.cheer=.55;
          }
          break;
        case 'boost':
          if(Math.abs(dx)<65&&this.y>=i.y-16){
            i.used=true;
            this.rush(1.95,true);
          }
          break;
        case 'gull':
          if(Math.abs(dx)<55&&Math.abs(dy+Math.sin(this.elapsed*4+i.x)*10)<86)this.hit('hit',i);
          break;
        case 'box': case 'crab':
          if(Math.abs(dx)<(i.type==='crab'?56:63) && this.y>i.y-(i.type==='crab'?44:59))this.hit('hit',i);
          break;
      }
      if(this.done)break;
    }
    if(!this.endless&&!this.done){
      this.frameTimer-=dt;
      if(this.frameTimer<=0){
        this.frames.push(Math.round(this.x),Math.round(this.y),Math.round(this.rotation*100));
        this.frameTimer+=ghostStep;
      }
      for(const x of this.flags)if(this.x>=x&&prevX<x)this.saveFlag(x);
      if(this.x>=c.length)this.finish(true);
    }
  }
  get rotation(){
    const t=this.flip;
    return this.angle-TAU*(t-Math.sin(t*TAU)*.038);
  }
  get hint(){
    const x=this.x;
    return this.course.hints.find(h=>x>=h.x&&x<=h.until);
  }
}
