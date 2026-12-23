import {HUD} from './hud.js';
import {RUSH_COST} from './race.js';
import {icon} from './icons.js';
import {clamp} from './routes.js';
const names=['Pip','Finn'];
const meter=(id,person)=>`<div class="duoLine bar${person}" id="line${id}-${person}"></div>`;
const pane=id=>`
<div class="seatPane who${id}" data-seat="${id}">
  <div class="splitStats">
    <div class="duoPower">
      <div class="duoFace">${names[id]} <span id="lives${id}"></span></div>
      <div class="fuel"><i></i><div id="power${id}"></div></div>
    </div>
    <div class="positions">
      <div class="battleBars">${meter(id,0)}${meter(id,1)}</div>
      <div id="duoGap${id}"></div>
    </div>
  </div>
  <div class="duoStatus" id="status${id}"></div>
  <div class="pairTouch">
    <button class="touchAct" data-held="flip" aria-label="${names[id]} flip or bell" id="flip${id}"></button>
    <button class="touchAct jump" data-held="jump" aria-label="${names[id]} jump or hold to glide">${icon('wing')}<span>Jump</span></button>
  </div>
</div>`;
export class DuelHUD extends HUD{
  show(game,touch){
    this.el.hidden=false;
    this.el.innerHTML=`<div id="splitView">
      ${pane(0)}${pane(1)}
      <button class="round pairPause" data-do="pause" aria-label="Pause" title="Pause (Esc)">${icon('pause')}</button>
      <div id="message" aria-live="polite"></div>
    </div>`;
    this.nodes={};
    for(const n of this.el.querySelectorAll('[id]'))this.nodes[n.id]=n;
    this.cached={};
    this.startTouch=touch;
    this.noticeTime=0;
    this.update(game,0,touch);
  }
  update(game,dt,touch){
    if(this.el.hidden)return;
    const {nodes,cached}=this;
    // Once touch controls have been used they remain available to both riders.
    this.startTouch||=touch;
    nodes.splitView.classList.toggle('finger',this.startTouch);
    for(let i=0;i<2;i++){
      const r=game.players[i];
      if(cached['hp'+i]!==r.lives){
        cached['hp'+i]=r.lives;
        this.html('lives'+i,Array.from({length:3},(_,k)=>icon(k<r.lives?'heart':'dead')).join(''));
        nodes['lives'+i].setAttribute('aria-label',r.lives+' of 3 lives');
      }
      const boost=r.boost>0;
      const v=clamp(boost?r.boost/r.boostMax:r.charge/RUSH_COST);
      nodes['power'+i].style.transform='scaleX('+v+')';
      nodes['power'+i].parentElement.classList.toggle('blazing',boost);
      for(let player=0;player<2;player++){
        nodes['line'+i+'-'+player].style.transform='scaleX('+game.players[player].progress+')';
      }
      const gap=(i?-1:1)*game.gap;
      this.html('duoGap'+i,gap?Math.abs(gap)+' m '+(gap>0?'ahead':'behind'):'Neck and neck');
      const status=game.done?game.winner<0?'Tie!':game.winner===i?'Winner!':r.lives?'2nd place':'Wipeout!':boost?'Rush!':'';
      this.html('status'+i,status);
      if(this.startTouch){
        const bell=r.grounded&&r.course.items.some(o=>o.type==='gull'&&!o.used&&o.x>=r.x-35&&o.x<r.x+510);
        if(cached['chime'+i]!==bell){
          cached['chime'+i]=bell;
          this.html('flip'+i,icon(bell?'bell':'flip')+'<span>'+(bell?'Ring':'Flip')+'</span>');
          nodes['flip'+i].classList.toggle('bell',bell);
        }
      }
    }
    if(this.noticeTime>0){
      this.noticeTime-=dt;
      if(this.noticeTime<=0)nodes.message.className='';
    }
  }
}
