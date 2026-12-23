import { routes } from './routes.js';
const key='tour-de-pelican.v1';
export const readable=n=>Number(n).toLocaleString('en-US');
export const timeLabel=t=>{
  const centi=Math.round(100*t);
  return Math.floor(centi/6000)+':'+String(Math.floor(centi/100)%60).padStart(2,'0')+'.'+String(centi%100).padStart(2,'0');
};
export const starCount=bits=>(bits&1)+((bits>>1)&1)+((bits>>2)&1);
export const costs=[0,1,3,6,9,13,18];
export const cupKit=costs.length;
const defaultStage=()=>({gold:false,stars:0,best:0,time:0,distance:0,flips:0});
export class Progress {
  constructor(){
    const defaults={muted:false,sfx:.8,music:.57,outfit:0,ghost:false,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,assist:false};
    let stored={};
    this.local=true;
    try{stored=JSON.parse(localStorage.getItem(key))||{}}catch{this.local=false}
    this.stages=routes.map((_,i)=>Object.assign(defaultStage(),stored.stages?.[i]));
    this.settings=Object.assign(defaults,stored.settings);
    this.next=stored.next??0;
    this.newOutfit=-1;
    this.firstTour=false;
  }
  save(){
    const {stages,settings,next}=this;
    try{localStorage.setItem(key,JSON.stringify({stages,settings,next}))}catch{this.local=false}
  }
  get medals(){return this.stages.filter(s=>s.gold).length}
  owns(n){return n===cupKit?this.medals===6:costs[n]<=this.stars}
  get stars(){return this.stages.reduce((a,s)=>a+starCount(s.stars),0)}
  get unlocked(){return 5-this.stages.slice(0,5).filter(s=>!s.stars).length}
  canRide(n){return n===6||n<=this.unlocked}
  ghost(n){
    if(!this.settings.ghost)return null;
    try{return JSON.parse(localStorage.getItem(key+'.ride.'+n))}catch{return null}
  }
  saveDistance(r){
    if(!r?.endless||!r.distance)return;
    const s=this.stages[r.index];
    if(r.distance<=s.distance&&r.flips<=s.flips&&r.score<=s.best)return;
    s.distance=Math.max(s.distance,r.distance);
    s.best=Math.max(s.best,r.score);
    s.flips=Math.max(s.flips,r.flips);
    this.save();
  }
  record(r){
    const s=this.stages[r.index];
    const oldStars=this.stars;
    const newGold=r.first&&!s.gold;
    const personal=r.won&&!r.restarts&&!r.usedAssist&&(!s.time||r.elapsed<s.time);
    this.firstTour=r.won&&r.index===5&&!s.stars;
    const improved=r.endless?r.distance>(r.bestDistance??s.distance):r.won&&r.score>s.best;
    this.newOutfit=-1;
    if(r.won){
      s.stars|=r.stars;
      if(r.first)s.gold=true;
      if(personal){
        s.time=r.elapsed;
        try{localStorage.setItem(key+'.ride.'+r.index,JSON.stringify(r.frames))}catch{}
      }
      this.next=Math.min(5,r.index+1);
      costs.forEach((value,i)=>{
        if(value>oldStars&&value<=this.stars)this.newOutfit=i;
      });
      if(newGold&&this.medals===6)this.newOutfit=cupKit;
    }
    if(r.won||r.endless){
      s.distance=Math.max(s.distance,r.distance);s.best=Math.max(s.best,r.score);
      s.flips=Math.max(s.flips,r.flips);
    }
    this.save();
    return {improved,personal,newGold};
  }
}
