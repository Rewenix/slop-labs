import {routes,ENDLESS} from './routes.js';
import {outfits} from './rider.js';
import {image} from './hud.js';
import {icon} from './icons.js';
import {readable,costs,timeLabel,cupKit,starCount} from './progress.js';
import {rivalTime} from './challenge.js';

export const round=(action,pic,label,cls='')=>`<button class="round ${cls}" data-do="${action}" aria-label="${label}" title="${label}">${icon(pic)}</button>`;
const close=round('back','close','Close','close');
const tool=(action,pic,name,cls='pill')=>`<button class="${cls}" data-do="${action}">${icon(pic)}${name}</button>`;
const head=(name)=>'<h2 class="gameTitle">'+name+'</h2>';
const group=(name,body,cls='',canBack=true)=>`
 <section class="sheet ${cls}" aria-label="${name}">${canBack?close:''}
 ${head(name)}
 ${body}</section>`;
export function tourMap(p,mode='solo'){
  const versus=mode==='rival',local=mode==='local';
  const cards=routes.slice(0,6).map((route,i)=>{
    const data=p.stages[i],open=p.canRide(i);
    const stars=[1,2,4].map(bit=>icon(bit&data.stars?'star':'empty')).join('');
    const pb=versus?rivalTime(i):local?0:data.time;
    const status=local?'two players':versus?(data.gold?'medal won':'beat Finn in '+timeLabel(pb)):starCount(data.stars)+' stars';
    return `<button data-do="ride-${i}" class="postcard ${open?'':'closed'} ${p.next===i?'current':''}"
      aria-label="${i+1}. ${route.name}, ${open?status:'locked'}" ${open?'':'disabled'}>
        <span class="photo" style="background-image:url(art/${route.art}.webp)"></span>
        <span class="number">${i+1}</span>
        ${open?local?'':`<span class="earned">${versus?'<span class="recordTag">'+image('finn')+timeLabel(pb)+'</span>':stars}</span>${data.gold?'<span class="medal">'+icon('medal')+'</span>':''}`:`<span class="routeLock">${icon('lock')}</span>`}
        <span class="legend">${route.name}${pb&&!versus?`<small>${timeLabel(pb)}</small>`:''}</span>
      </button>`;
  }).join('');
  const best=p.stages[ENDLESS].distance;
  return `<section class="select-map ${versus?'duelMap':''}" aria-label="Tour map">
    ${close}
    <div class="countTotal">${icon('star')}${p.stars}<span>/18</span></div>
    ${head('Tour map')}
    <div class="modeChoice" role="group" aria-label="Game mode">
      <button data-do="solo" aria-pressed="${mode==='solo'}">${image('pip')}<span>Solo<span class="modeTail"> tour</span></span></button>
      <button data-do="rival" aria-pressed="${versus}">${image('finn')}Race Finn</button>
      <button data-do="local" aria-pressed="${local}">${icon('players')}2 players</button>
    </div>
    <div class="destinations">${cards}</div>
    ${local?`<div class="medalCount">${icon('players')} Split screen · One device</div>`:versus?`<div class="medalCount">${icon('medal')} ${p.medals}/6 · ${p.medals===6?'Gold cup complete!':'Beat Finn for a medal'}</div>`:`<button class="endless mini" data-do="ride-6">${icon('infinity')}Endless ride${best?`<small>${readable(best)} m</small>`:''}</button>`}
  </section>`;
}
const shellButton=(i,pick,unlock,active,o)=>`
 <button class="sample ${i===pick?'selected':''}" data-do="sample-${i}" aria-pressed="${i===pick}" aria-label="${o.name}${unlock?'':i===cupKit?', unlock with six medals':', unlock with '+costs[i]+' stars'}" title="${o.name}">
   ${icon('helmet').replace('#16d5d9',o.helmet).replace('#0088aa',o.bike)}
   <span style="background:${o.scarf}"></span>
   ${unlock?active?icon('tick'):'' :icon('lock')}
 </button>`;
export function wardrobe(p,pick){
  const total=p.stars,ready=p.owns(pick),cup=pick===cupKit;
  const samples=outfits.map((o,i)=>shellButton(i,pick,p.owns(i),p.settings.outfit===i,o)).join('');
  const picked=outfits[pick];
  return `<section aria-label="Outfits" class="outfits">
    ${close}
    <div class="kit">
      ${head('Outfits')}
      <div class="setName">${picked.name}</div>
      <div class="samples">${samples}</div>
      <div class="starProgress">${cup?icon('medal')+' '+p.medals+' / 6':icon('star')+' '+total+' / 18'}</div>
      ${ready?tool('wear','tick',p.settings.outfit===pick?'Equipped':'Wear it','mini'):`<span class="goalLock">${icon('lock')}${cup?'Beat Finn on all six rides':'Needs '+costs[pick]+' stars'}</span>`}
    </div>
  </section>`;
}
export function guide(touch=false,pad=false){
  return group('How to play',`
    <div class="lead">Pip pedals on his own. You handle the airtime!</div>
    <div class="lessons">
      <div class="instruction"><kbd>${touch?'Tap':pad?'A':'Space'}</kbd><p><strong>Jump</strong> over crabs, crates and gaps.</p></div>
      <div class="instruction"><kbd>${touch?'Hold':pad?'Hold A':'Hold Space'}</kbd><p><strong>Glide</strong> to stay up. Release to drop.</p></div>
      <div class="instruction"><kbd>${touch?'Flip':'X'}</kbd><p><strong>Flip</strong> in the air. Land upright for a boost.</p></div>
      <div class="instruction">${icon('bell')}<p><strong>Ring the bell</strong> on the ground with ${touch?'the left button':'X'} to shoo gulls.</p></div>
      <div class="instruction">${image('fish')}<p><strong>Rush</strong> through obstacles. Fish and flips fill the meter.</p></div>
      <div class="instruction">${image('shell')}<p><strong>Earn stars</strong> for finishing, finding all three shells and beating the score goal.</p></div>
    </div>
    <p class="note">${touch?'Tap anywhere to jump. Use both thumbs to flip while gliding.':pad?'Use the D-pad in menus. Press Start to pause and B to go back.':'Click to jump. Right-click to flip. Press Esc to pause.'}</p>
    <div class="under">${tool('settings','music','Settings')}${tool('back','tick','Got it','mini')}</div>`,'guide');
}
export function pauseScreen(r,settings){
  const current=r.course.info;
  const track=r.endless?routes[r.theme].name+' · '+readable(r.distance)+' m':current.name+' · '+Math.floor(r.progress*100)+'%';
  return group('Paused',`
    <div class="lead">${track}${r.finn?' · Race Finn':''}</div>
    ${!r.endless?`<div class="goals">${image('shell')} ${r.shellCount}/3 <span></span>${icon('trophy')} ${readable(r.score)} / ${readable(current.target)}</div>`:`<div class="goals">${icon('trophy')} Best · ${readable(Math.max(r.distance,r.bestDistance||0))} m</div>`}
    ${tool('resume','play','Resume','big')}
    <div class="under">${tool("restart","restart","Restart")}${tool("quit","home","Home")}</div>
    <div class="under utilities">
      ${round('help','help','How to play')}
      ${round('mute',settings.muted?'muted':'sound',settings.muted?'Unmute':'Mute')}
      ${round('screen',document.fullscreenElement?'shrink':'screen','Full screen')}
      ${tool('settings','music','Settings')}
    </div>`,'pause',false);
}
export function options(settings) {
  const knob=(name,label,min,max)=>`<label class="volume">${label}<input type="range" min="${min}" max="${max}" value="${Math.round(settings[name]*100)}" data-opt="${name}"></label>`;
  const toggle=(name,label)=>`<label class="switch">${label}<input type="checkbox" data-opt="${name}" ${settings[name]?'checked':''}><i></i></label>`;
  return group('Settings',`
    <div class="options">
      ${knob('music','Music',0,100)}
      ${knob('sfx','Effects',0,100)}
      ${toggle('reduced','Reduced motion')}
      ${toggle('ghost','Show solo ghost')}
      ${toggle('assist','Relaxed pace')}
    </div>
    <p class="note">Ride 20% slower at a relaxed pace. Time records require a full ride at normal speed without checkpoint retries.</p>
    ${tool('back','tick','Done','mini')}`,'prefs');
}
export function souvenir(){
  return `<section class="keepsake" aria-label="Souvenir postcard">
    <figure><canvas id="postcardArt" width="1680" height="1120" role="img" aria-label="Your illustrated ride postcard"></canvas></figure>
    <div class="under">${tool('back','close','Back')}${tool('download','save','Save postcard','mini')}</div>
  </section>`;
}
export function results(r,p,record){
  const {won,endless,index}=r;
  const duel=!!r.finn;
  const showFinal=p.firstTour&&won&&!duel;
  const stars=[1,2,4].map((mask,i)=>`<div class="goal ${r.stars&mask?'success':''}" style="--delay:${.12+i*.24}s">
    ${icon(r.stars&mask?'star':'empty')}<span>${['Finish','3 shells',readable(r.course.info.target)+' pts'][i]}</span></div>`).join('');
  const title=showFinal?'Tour champion!':won&&duel?r.first?'Gold medal!':'2nd place':won?'Finish!':endless?'Ride over':'Wipeout!';
  const award=p.newOutfit>=0&&won?`<button class="earnedKit" data-do="newkit">${icon('helmet')}${outfits[p.newOutfit].name} unlocked!</button>`:'';
  const big=endless?tool('restart','restart','Ride again','big'):
     won&&duel&&!r.first?tool('restart','restart','Rematch','big'):
     won?(index===5?tool('map','trophy','Tour map','big'):tool('next','play','Next ride','big')):
     r.checkpoint?tool('retry','play','Checkpoint','big'):tool('restart','restart','Try again','big');
  const stamp=won&&record.personal?'New best time':record.improved?'New best!':'';
  return group(title,`
    ${won||endless?round('postcard','camera','Your souvenir postcard','close camera'):''}
    <div class="lead">${r.course.info.name}${duel?' · Finn '+timeLabel(rivalTime(index)):''}</div>
    ${won?`<div class="awardRow">${stars}</div>`:
    `<strong class="bigDistance">${readable(r.distance)} m</strong><div class="note">${endless?'Best distance · '+readable(p.stages[6].distance)+' m':r.course.info.hint}</div>`}
    <div class="stats">
      <div>${readable(r.score)}<small>Score</small></div>
      <div>${r.fish}<small>Fish</small></div>
      <div>${r.flips}<small>Flips</small></div>
      <div>${timeLabel(r.elapsed)}<small>Time</small></div>
    </div>
    ${award||(won&&r.first?`<span class="ribbon">${icon('medal')} ${p.medals}/6 gold medals</span>`:'')||(stamp?`<span class="ribbon">${icon('trophy')}${stamp}</span>`:'')}
    ${big}
    <div class="under utilities">
      ${round('quit','home','Home')}
      ${!endless&&(r.checkpoint||won&&(!duel||r.first))?round('restart','restart','Ride again'):''}
      ${won&&!duel?`<button class="pill rivalBtn" data-do="challenge">${image('finn')}Race Finn</button>`:''}
      ${!won&& !endless ?round('help','help','How to play'):''}
      ${won&&!duel?r.index===5?round('outfits','helmet','Outfits'):round('map','map','Tour map'):won&&duel&&r.first&&index===5?tool('outfits','helmet','Outfits'):tool('map','map','Tour map')}
    </div>`,'report'+(won?' won':'')+(showFinal?' finale':''),false);
}

const banner='<canvas id="faceoff" width="1024" height="320" aria-label="Pip the pelican versus Finn the puffin"></canvas>';
const names=['Pip','Finn'];
const riderSide=(id,lines)=>`<div class="sideDetails who${id}"><b>${names[id]}</b>${lines}</div>`;
const faceLabels=(id,touch,pad)=>{
  if(touch)return '<span>Tap to jump</span><span>Flip / Ring button</span>';
  const keys=pad?['A','X']:(id?['↑','→']:['Space','X']);
  return `<span><kbd>${keys[0]}</kbd> Jump</span><span><kbd>${keys[1]}</kbd> Flip / Ring</span>`;
};
export function duelLobby(index,touch,pads){
  const cards=[0,1].map(id=>{
    const ctrl=faceLabels(id,touch,pads>id);
    return `<button class="playerReady who${id}" data-do="ready-${id}" aria-pressed="false" aria-label="${names[id]} ready">
      ${riderSide(id,ctrl)}<b class="readyTag">${icon('tick')}Ready</b>
    </button>`;
  }).join('');
  return group(routes[index].name,`
    ${banner}
    <p class="duelRule">Cross the finish first or be the last bird riding.</p>
    <div class="pairCards">${cards}</div>
    <p class="note" id="readyHelp">${touch?'Tap your card when ready. Each player gets half the screen.':'Both players press jump or select their card to get ready.'}</p>`,'pairPanel preRace');
}
export function duelResults(game){
  const winner=game.winner;
  const stats=game.players.map((r,id)=>riderSide(id,`
    <span>${readable(r.score)} pts · ${r.flips} flips</span><span>${readable(r.distance)} m · ${timeLabel(r.elapsed)}</span>
    <strong>${game.wins[id]} ${game.wins[id]===1?'win':'wins'}</strong>`)).join('');
  return group(winner<0?'A tie!':names[winner]+' wins!',`
    ${banner}
    <div class="pairCards">${stats}</div>
    ${tool('rematch','restart','Rematch','big')}
    <div class="under">${tool('map','map','Tour map')}${tool('quit','home','Home')}</div>`,'pairPanel localResult',false);
}
export function duelPause(game,touch,pads) {
  return group('Paused',`
    <div class="lead">${routes[game.index].name} · 2 players</div>
    <div class="pairCards">${game.players.map((r,id)=>riderSide(id,faceLabels(id,touch,pads>id))).join('')}</div>
    ${tool('resume','play','Resume','big')}
    <div class="under">${tool('restart','restart','Restart')}${tool('quit','home','Home')}</div>
    <div class="under utilities">
      ${round('mute','sound','Mute')}
      ${round('screen','screen','Full screen')}
      ${tool('settings','music','Settings')}
    </div>`,'pairPanel gamePaused',false);
}
