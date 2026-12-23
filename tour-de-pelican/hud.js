import {icon} from './icons.js';
import {clamp,COAST_METERS,METER,routes} from './routes.js';
import {RUSH_COST} from './race.js';
import {readable} from './progress.js';

export const image=(name,cls='')=>'<img alt="" class="'+cls+'" src="art/'+name+'.png" draggable="false">';
export class HUD{
  constructor(el){
    this.el=el;
    this.cached={};
    this.pad=false;
    this.touch=matchMedia('(pointer:coarse)').matches;
  }
  show(r){
    this.el.hidden=false;
    const course=r.course;
    this.el.innerHTML=`
    <div class="topHud">
      <div class="vitals">
        <div class="lifeRow"><span id="hearts" role="img"></span><span role="img" class="shellRow" id="shells"></span></div>
        <div class="scoreRow"><span id="score">0</span><span id="chain"></span>${r.endless?'':'<span id="scoreStar" hidden>'+icon('star')+'</span>'}</div>
      </div>
      <div class="routeMeter ${r.endless?'loopRoute':''}">
        <div class="location">${r.endless?icon('infinity'):''}<span id="placeName">${course.info.name}</span></div>
        <div class="lineMeter ${r.finn?'rivalMeter':''}"><div id="routeFill"></div>${r.endless?'<i id="bestPin" hidden>'+icon('trophy')+'</i>':`<i class="mark m1"></i><i class="mark m2"></i><i class="mark m3"></i>${r.finn?`<div id="pursuer">${image('finn')}</div>`:''}<div id="marker">${image('pip')}</div>`}</div>
        <div id="distance"></div>
      </div>
      <div class="hudRight">
        <div class="charge">
          <div class="fishCount">${image('fish')} <span id="fishTotal">0</span></div>
          <div class="fuel"><i></i><div id="rushFill"></div></div>
          <span id="rushLabel">RUSH</span>
        </div>
        <button class="round" data-do="pause" aria-label="Pause" title="Pause (Esc)">${icon('pause')}</button>
      </div>
    </div>
    <div id="message" aria-live="polite"></div>
    <div id="tip"></div>
    <div id="touch">
      <button class="touchAct" data-held="flip" aria-label="Flip">${icon('flip')}<span>Flip</span></button>
      <button class="touchAct jump" data-held="jump" aria-label="Jump or hold to glide">${icon('wing')}<span>Jump</span></button>
    </div>`;
    this.nodes={};
    for(const node of this.el.querySelectorAll('[id]'))this.nodes[node.id]=node;
    this.flipButton=this.el.querySelector('[data-held="flip"]');
    this.nodes.touch.hidden=!this.touch;
    this.nodes.shells.hidden=r.endless;
    this.cached={};this.noticeTime=0;
    this.update(r,0);
  }
  showTouch(enabled,pad=false){
    if(this.touch===enabled&&this.pad===pad)return;
    this.pad=pad;
    this.touch=enabled;
    if(this.nodes?.touch)this.nodes.touch.hidden=!enabled;
    this.cached.hint=undefined;
  }
  hide(){this.el.hidden=true}
  html(id,value){
    if(value!==this.cached[id]){
      this.nodes[id].innerHTML=String(value);
      this.cached[id]=value;
    }
  }
  announce(msg,time=.78,extra=''){
    const el=this.nodes.message;
    el.innerHTML=msg;el.className='';
    void el.offsetWidth;
    el.className='popped '+extra;
    this.noticeTime=time;
  }
  ping(key){
    const node=this.nodes?.[key];
    if(!node||!node.animate)return;
    node.animate([{scale:1.26},{scale:1}],{duration:225,easing:'ease-out'});
  }
  update(r,dt){
    if(this.el.hidden)return;
    const nodes=this.nodes;
    if(this.cached.lives!==r.lives){
      this.html('hearts',Array.from({length:3},(_,n)=>icon(n<r.lives?'heart':'dead')).join(''));
      nodes.hearts.setAttribute('aria-label',r.lives+' of 3 lives');
      this.cached.lives=r.lives;
    }
    if(this.cached.shell!==r.shells&&!r.endless){
      this.html('shells',Array.from({length:3},(_,n)=>image('shell',(r.shells&(1<<n))?'':'missing')).join(''));
      nodes.shells.setAttribute('aria-label',r.shellCount+' of 3 shells');
      this.cached.shell=r.shells;
    }
    if(this.cached.points!==r.score){
      if(nodes.scoreStar&&nodes.scoreStar.hidden&&r.score>=r.course.info.target){
        nodes.scoreStar.hidden=false;
        this.ping('scoreStar');
      }
      this.html('score',readable(r.score));this.cached.points=r.score;
    }
    this.html('fishTotal',r.fish);
    this.html('chain',r.combo>1?'×'+r.combo:'');
    if(r.finn){
      const meters=Math.round((r.x-r.finn.x)/METER);
      const gap=r.won?r.first?'Gold medal':'Second place':r.finn.won?'Finn finished':!meters?'Neck and neck':Math.abs(meters)+' m '+(meters>0?'ahead':'behind');
      this.html('distance',gap);
      nodes.pursuer.style.left=(r.finn.progress*100)+'%';
    }else if(r.endless){
      const meters=r.distance;
      if(this.cached.section!==r.section){
        this.html('placeName',routes[r.theme].name);
        if(this.cached.section!==undefined)this.ping('placeName');
        this.cached.section=r.section;
      }
      if(this.cached.meters!==meters){
        const best=r.bestDistance||0;
        const passed=best>0&&meters>best;
        const left=best/COAST_METERS-r.section;
        const goal=passed?'New best!':best?'Best '+readable(best)+' m':'Next '+readable((r.section+1)*COAST_METERS)+' m';
        this.html('distance',readable(meters)+' m · '+goal);
        nodes.distance.classList.toggle('ahead',passed);
        nodes.bestPin.hidden=!best||passed||left<0||left>1;
        if(!nodes.bestPin.hidden)nodes.bestPin.style.left=(left*100)+'%';
        this.cached.meters=meters;
      }
    }else this.html('distance',r.distance+' m / '+Math.round(r.course.length/METER)+' m');
    const pos=r.progress;
    nodes.routeFill.style.transform='scaleX('+pos+')';
    if(nodes.marker)nodes.marker.style.left=pos*100+'%';
    const rush=r.boost>0;
    const meter=clamp(rush?r.boost/r.boostMax:r.charge/RUSH_COST);
    if(this.cached.rush!==rush){
      nodes.rushFill.parentElement.parentElement.classList.toggle('hot',rush);
      this.cached.rush=rush;
    }
    nodes.rushFill.style.transform='scaleX('+meter+')';
    this.html('rushLabel',rush?'RUSH!':'RUSH');
    const hint=!r.done?r.hint:null;
    if(this.touch){
      const bell=r.grounded&&r.course.items.some(i=>i.type==='gull'&&!i.used&&i.x>=r.x-35&&i.x<r.x+510);
      if(this.cached.bell!==bell){
        this.flipButton.innerHTML=icon(bell?'bell':'flip')+'<span>'+(bell?'Ring':'Flip')+'</span>';
        this.flipButton.classList.toggle('bell',bell);
        this.flipButton.setAttribute('aria-label',bell?'Ring to shoo the gull':'Flip in air or ring bell on the ground');
        this.cached.bell=bell;
      }
    }
    if(this.cached.hint!==hint){
      this.cached.hint=hint;
      let key='',label=hint?.label||'';
      if(hint){
        if(hint.action==='jump')key=this.touch?'Tap':this.pad?'A':'Space';
        if(hint.action==='hold')key=this.touch?'Hold':this.pad?'A':'Space';
        if(hint.action==='flip')key=this.touch?'Flip':'X';
        if(hint.action==='rush')key='Rush';
        if(hint.action==='bell')key=this.touch?'Ring':'X';
      }
      nodes.tip.classList.toggle('now',label==='Jump now!');
      this.html('tip',label?((key?'<kbd>'+key+'</kbd>':'')+label):'');
    }
    if(this.noticeTime>0){
      this.noticeTime-=dt;
      if(this.noticeTime<=0)nodes.message.className='';
    }
  }
}
