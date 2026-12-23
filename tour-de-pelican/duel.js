import {Race} from './race.js';
import {METER} from './routes.js';

// Both riders see the same course. Collision flags, items, jump buffers and
// health belong to each rider. Resolve the match only after BOTH step.
export class Duel {
  constructor(index,emit=()=>{},assist=false,standings=[0,0]){
    this.emit=emit;
    this.index=index;
    this.wins=standings.slice();
    this.done=false;
    this.winner=null;
    this.players=[0,1].map(id=>{
      const rider=new Race(index,(evt,data)=>{
        if(evt!=='finish'&&evt!=='fail')emit(id,evt,data);
      },22,assist);
      rider.flags.length=0;
      rider.course.gates=rider.course.gates.filter(g=>g.type!=='flag');
      rider.puffin=id===1;
      rider.local=true;
      return rider;
    });
  }
  get gap(){return Math.round((this.players[0].x-this.players[1].x)/METER)}
  step(){
    if(this.done)return;
    const [a,b]=this.players;
    a.step();b.step();
    if(!a.done&&!b.done)return;
    this.done=true;
    const rank=r=>r.won?2:r.done?0:1;
    this.winner=rank(a)===rank(b)?-1:rank(a)>rank(b)?0:1;
    this.finishLine=a.won||b.won;
    if(this.winner>=0)this.wins[this.winner]++;
    this.players.forEach((r,id)=>{
      r.done=true;
      r.won=this.winner===id||this.winner===-1&&this.finishLine;
      r.releaseJump();
      this.emit(id,r.won?'finish':'fail');
    });
  }
}

export function twoKeys(key){
  if(['Space','KeyW'].includes(key))return [0,'jump'];
  if(['KeyX','KeyD','ShiftLeft'].includes(key))return [0,'flip'];
  if(['ArrowUp','KeyI'].includes(key))return [1,'jump'];
  if(['ArrowRight','ArrowDown','KeyL','ShiftRight'].includes(key))return [1,'flip'];
  return null;
}
export function sideBySide(w,h){return w/h>=1.22}
export function seatAt(x,y,w,h){return sideBySide(w,h)?Number(x>=w/2):Number(y>=h/2)}

export function drawDuel(c,scenes,duel,w,h,time,kit){
  const vertical=sideBySide(w,h);
  const width=vertical?w*.5:w,height=vertical?h:h*.5;
  for(let id=0;id<2;id++){
    c.save();
    c.translate(vertical?id*width:0,vertical?0:id*height);
    c.beginPath();c.rect(0,0,width,height);c.clip();
    scenes[id].draw(c,duel.players[id],width,height,time,kit);
    c.restore();
  }
  c.save();
  c.fillStyle='#061d43';
  const unit=Math.max(2.5,Math.min(w,h)*.0037);
  if(vertical)c.fillRect(width-unit,0,2*unit,h);
  else c.fillRect(0,height-unit,w,2*unit);
  c.fillStyle='#18dee5';
  if(vertical)c.fillRect(width-unit,0,unit*.49,h);
  else c.fillRect(0,height-unit,w,unit*.49);
  c.fillStyle='#ff4870';
  if(vertical)c.fillRect(width+unit*.51,0,unit*.49,h);
  else c.fillRect(0,height+unit*.51,w,unit*.49);
  c.restore();
}
