// Distances in world units. The same geometry drives collision, placement and drawing.
export const METER = 48;
export const routes = [
  {name:'Sunbeam Bay', art:'bay', speed:414, target:16000, colors:['#0468c9','#62e7f5'], hint:'Jump over crabs and follow the fish.'},
  {name:'Palm Falls', art:'reef', speed:435, target:25000, colors:['#078576','#48e8bc'], hint:'Bounce off life rings. Hold jump to soar.'},
  {name:'Port Rosé', art:'port', speed:450, target:32000, colors:['#eb5452','#ffb550'], hint:'Stay low and ring your bell to shoo gulls.'},
  {name:'Stormbreak', art:'storm', speed:465, target:40000, colors:['#3351ae','#1accd9'], hint:'Take off near the edge of each gap.'},
  {name:'Lantern Cove', art:'night', speed:478, target:47000, colors:['#5631a6','#ec72b2'], hint:'Ride the high line to find the shells.'},
  {name:'Golden Cape', art:'cape', speed:498, target:55000, colors:['#f36636','#ffbc32'], hint:'Chain tricks and fish for an unbeatable rush.'},
  {name:'Endless Ride', art:'bay', speed:445, target:Infinity, colors:['#0072be','#18d7dc'], hint:'How far can you go on three hearts?'}
];
export const ENDLESS = 6;
export const COAST_METERS = 450;
export const clamp = (x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
export const mix = (a,b,t)=>a+(b-a)*t;
export const smooth = t=>t*t*(3-2*t);
export function noise(i) {
  i = Math.imul(i ^ i >>> 16, 0x7feb352d);
  i = Math.imul(i ^ i >>> 15, 0x846ca68b);
  return ((i ^ i >>> 16) >>> 0) / 4294967296;
}

export class Course {
  constructor(index, seed=22) {
    this.index=index;
    this.seed=seed;
    this.info=routes[index];
    this.road=[{x:-4000,y:0}];
    this.items=[];
    this.signs=[];
    this.gaps=[];
    this.gates=[];
    this.hints=[];
    this.shells=0;
    this.x=0; this.y=0;
    this.length=Infinity;
    this.step=0;
    this.road.push({x:0,y:0});
    this.gates.push({x:-10,type:'start'});
    if(index===ENDLESS) this.extend(0);
    else this.compose(index);
  }
  at(x){
    const road=this.road;
    let a=0, b=road.length-1;
    while(b-a>1){
      let m=(a+b)>>1;
      if (road[m].x>x)b=m;
      else a=m;
    }
    const l=road[a],r=road[b];
    return mix(l.y,r.y,smooth(clamp((x-l.x)/(r.x-l.x))));
  }
  slope(x,d=41){return (this.at(x+d)-this.at(x-d))/(2*d)}
  gap(x){
    for(const g of this.gaps) {if(x<g.a)return null;if(x<=g.b)return g}
    return null;
  }
  // Each pattern has its own safely spaced run-in and landing.
  span(length,y=this.y) {
    const x=this.x;
    this.x+=length;
    this.y=y;
    this.road.push({x:this.x,y});
    return x;
  }
  object(type,x,h=0,extra={}){
    const item={type,x,y:this.at(x)-h,used:false,...extra};
    if(type==='shell')item.number=this.shells++;
    this.items.push(item);
    return item;
  }
  trail(x,n=5,step=82,h=78,rise=0,special=''){
    for(let i=0;i<n;i++){
      const arc=Math.sin(Math.PI*i/(n-1));
      this.object(i===Math.floor(n/2)&&special?special:'fish',x+i*step,h+rise*arc);
    }
  }
  hint(x,duration,action,label){
    this.hints.push({x,until:x+duration,action,label});
  }
  routeSign(x,variant=0){this.signs.push({x,y:this.at(x),variant})}
  pattern(name,y=0,prize=''){
    const d=this.index===ENDLESS?clamp(this.step/16)*5:this.index;
    const pace=(this.info.speed-414)/100;
    const rise=Math.abs(y-this.y);
    const plain=(l)=>this.span(Math.max(l,rise*4.5),y);
    switch(name) {
      case 'start': {
        let x=plain(1160);
        this.trail(x+520,5,92);
        break;
      }
      case 'coast': case 'boost': {
        const x=plain(name==='boost'?1040:880);
        if(name==='boost')this.object('boost',x+130);
        this.trail(x+294,5,93,76,prize?30:0,prize);
        break;
      }
      case 'crab': case 'box': case 'pair': case 'stack': {
        const pair=name==='pair', stack=name==='stack';
        const len=(pair||stack?1310:1190)-d*34;
        const x=plain(len);
        const mid=(this.x+x)/2-52;
        const dx=pair?81:0;
        this.object(pair?'crab':stack?'box':name,mid-dx,0,pair?{pair:mid}:{});
        if(pair)this.object('crab',mid+dx,0,{pair:mid});
        if(stack)this.object('box',mid,66,{stacked:true});
        const space=pair?96:77+pace*9;
        this.trail(mid-3*space,7,space,88,stack?183:160,prize);
        if((d<1&&this.x<4000)||stack)this.routeSign(mid-371,0);
        break;
      }
      case 'gull': case 'swoop': {
        let x=plain(1150-d*25)+508;
        const low=name==='swoop';
        this.object('gull',x,low?115:226,{low});
        if(low)this.routeSign(x-398,0);
        this.trail(x-242,7,80,low?87:66,low?151:2,prize);
        break;
      }
      case 'double': {
        let x=plain(1560)+368;
        this.object('box',x);
        this.object('crab',x+685);
        this.trail(x-190,5,95,124,111);
        this.trail(x+495,5,95,124,111,prize);
        break;
      }
      case 'gap': case 'chasm': {
        const w=name==='chasm'?355+16*d:195+d*25;
        const x=plain(595+w+515);
        const a=x+541;
        this.gaps.push({a,b:a+w});
        this.routeSign(a-250,1);
        this.trail(a-150,9,(w+293)/8,108,149,prize);
        break;
      }

      case 'spring': case 'sky': case 'wing': {
        const sky=name==='sky', wing=name==='wing';
        const len=sky||wing?2030:1580;
        const x=plain(len)+335;
        this.routeSign(x-190,2);
        this.object('buoy',x);
        // The life ring always clears the lower channel. Glide through the high arc.
        if(sky)this.gaps.push({a:x+135,b:x+483});
        if(wing) {
          this.object('gull',x+844,220);
          this.trail(x+710,5,80,74);
        }
        const flightSpeed=this.info.speed*1.12;
        const origin=this.at(x-39);
        for(let i=0;i<10;i++){
          const dx=sky||wing?[52,137,231,336,447,550,767,891,1016,1150][i]:48+i*85;
          const seconds=(dx+39)/flightSpeed;
          const up=Math.min(.59,seconds);
          const drop=Math.max(0,seconds-.64)*166;
          let h=103+1220*up-1025*up*up-drop;
          if((sky||wing)&&dx>664) h=417-Math.max(0,dx-891)*.304;
          const pearl=prize&&i===(sky||wing?7:6);
          this.object(pearl?prize:'fish',x+dx,h+this.at(x+dx)-origin);
        }
        if(sky||wing)this.object('hoop',x+664,355+this.at(x+664)-origin);
        break;
      }
      case 'dip': {
        const x=this.span(590,145);
        this.span(650,-95);
        this.span(780,y);
        this.object('boost',x+325);
        this.trail(x+510,8,89,80);
        this.trail(x+1270,7,90,120,125,prize);
        break;
      }
      case 'recover': {
        const x=plain(1110);
        this.trail(x+208,7,107,93,0,'heart');
        break;
      }
      case 'finish': {
        const x=plain(1290);
        this.trail(x+183,6,104);
        this.length=this.x-185;
        this.gates.push({x:this.length,type:'finish'});
        this.span(4000);
        break;
      }
      default: throw Error('Unknown course pattern '+name);
    }
  }
  compose(index) {
    // Altitude increases upward in this score. An asterisk places a pearl shell.
    const scores=[
      `start crab coast:70 box:76 boost:-36 crab*:-55 spring:45 coast:82
        gap:78 recover:-18 crab:-62 spring*:-22 box:45 boost:0 dip:-12
        crab:40 gap*:42 coast:-45 pair:-38 finish`,
      `start coast:95 box:40 spring:-15 pair:-10 gap:54 sky*:43
        coast:-65 crab:-39 boost:12 dip:-90 box:-94 chasm:-78 recover:35
        pair*:52 spring:0 gap:0 dip:63 box:80 pair:34
        sky*:46 boost:-56 chasm:-41 finish`,
      `start box:60 gull:55 coast:-42 stack:-46 sky*:35 crab:94
        boost:108 gull:35 double:-46 recover:12 chasm:15 wing:20
        stack*:24 dip:80 gull:59 pair:-49 gap:-67 spring:0 gull:-35
        double:43 recover:95 sky*:49 boost:-20 box:-45 chasm:-48 finish`,
      `start dip:-10 chasm:-16 pair:40 spring:0 gap*:25 gull:12
        double:72 sky:84 recover:10 stack:-36 gull:-60 dip:23
        chasm:3 box:95 spring*:-13 pair:-15 wing:5 stack:31
        recover:35 chasm:34 gap:46 double:-24 sky*:0
        swoop:49 boost:68 dip:13 pair:17 chasm:-20 finish`,
      `start gull:59 pair:-15 wing:46 stack*:-19 double:54 boost:12
        sky:-47 chasm:-72 recover:-51 gull:32 dip:0 wing:0
        gap:19 stack:72 chasm*:68 gull:0 swoop:-66 double:-64
        boost:32 sky:56 recover:74 pair:68 spring:-27 wing:20
        stack:8 gull:13 double*:-25 dip:10 chasm:6 boost finish`,
      `start dip:-33 double:-48 gull:-23 stack:0 chasm*:0 sky:46
        boost:90 pair:72 wing:20 gap:27 double:-18 recover:-50
        stack:0 dip:40 gull:23 swoop:68 chasm:55 sky*:10 pair:-65
        double:-41 boost:38 stack:26 chasm:21 recover:3 wing:-30
        pair:-58 gap:-60 double:-8 gull:29 spring:58 chasm*:56
        boost:34 dip:12 double:12 sky:-8 finish`
    ];
    for(const s of scores[index].trim().split(/\s+/)){
      const [tag,y]=s.split(':');
      const name=tag.replace('*','');
      if(!index){
        if(name==='start') {
          this.hint(1020,400,'jump','Get ready to jump');
          this.hint(1420,241,'jump','Jump now!');
        }
        if(name==='box'&&this.x<4000) this.hint(this.x+112,551,'hold','Hold to glide');
        if(name==='boost'&&this.x<6500)this.hint(this.x-140,1180,'rush','Smash through obstacles!');
        if(name==='spring'&&this.x<8100)this.hint(this.x+306,838,'flip','Flip in the air');
        if(name==='spring'&&this.x>8100)this.hint(this.x+306,838,'hold','Glide to the shell');
        if(name==='pair')this.hint(this.x+180,520,'hold','Hold to clear both!');
        if(name==='gap'&&this.x<12500)this.hint(this.x+125,660,'hold','Glide over the gap');
      }
      if(index===1&&name==='sky'&&this.x<9700)this.hint(this.x+306,925,'hold','Glide through the ring');
      if(index===2&&name==='gull'&&this.x<4500)this.hint(this.x+5,490,'bell','Ring to shoo the gull!');
      if(index===2&&name==='stack'&&this.x<6000)this.hint(this.x+229,389,'hold','Hold to clear the stack');
      if(name==='swoop')this.hint(this.x+5,465,'bell','Ring or jump!');
      this.pattern(name,-Number(y||0),tag.includes('*')?'shell':'');
    }
    if(this.shells!==3)throw Error('Missing course treasure');
  }
  extend(at){
    if(this.index!==ENDLESS||this.x>at+5600)return;
    const pool=['crab','box','spring','gap','pair','boost','dip','gull','sky','double','stack','wing','chasm','swoop'];
    if(!this.step)this.pattern('start');
    while(this.x<at+14000){
      const size=Math.min(pool.length,6+Math.floor(this.step/2));
      const n=(noise(this.seed+this.step*43)*size)|0;
      const name=this.step%12===11?'recover':pool[n===this.last?(n+1)%size:n];
      const y=name==='gap'||name==='chasm'?this.y:Math.floor(noise(this.seed+this.step*121+9)*144-72);
      this.pattern(name,y);
      this.last=n;this.step++;
    }
    this.items=this.items.filter(i=>i.x>at-6000);
    this.signs=this.signs.filter(i=>i.x>at-6000);
    this.gaps=this.gaps.filter(i=>i.b>at-6000);
    while(this.road.length>2 && this.road[1].x<at-7000)this.road.shift();
  }
}
