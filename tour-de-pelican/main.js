import {Race,TICK} from './race.js';
import {challenge} from './challenge.js';
import {Duel,twoKeys,seatAt,drawDuel} from './duel.js';
import {DuelHUD} from './duel-hud.js';
import {drawFaceoff} from './faceoff.js';
import {routes,ENDLESS,clamp} from './routes.js';
import {Scene} from './render.js';
import {paintMenu} from './coast.js';
import {drawProp} from './props.js';
import {outfits} from './rider.js';
import {GameAudio} from './audio.js';
import {Progress} from './progress.js';
import {HUD} from './hud.js';
import {populate,icon} from './icons.js';
import {drawPostcard} from './postcard.js';
import {tourMap,pauseScreen,options,wardrobe,results,guide,souvenir,duelLobby,duelResults,duelPause} from './screens.js';

const byId=id=>document.getElementById(id);
const canvas=byId('world');
const ctx=canvas.getContext('2d',{alpha:false});
const home=byId('home'),overlay=byId('overlay'),curtain=byId('curtain');
const hud=new HUD(byId('hud'));
const profile=new Progress(),settings=profile.settings;
const audio=new GameAudio(settings);
const images={},scene=new Scene(images,settings);
const splitHUD=new DuelHUD(hud.el);
const panes=[scene,new Scene(images,settings)];
const jumps=[new Set(),new Set()];
let match=null,lobbyStage=0,confirmed=[false,false],faceCanvas=null;
const activeHUD=()=>match?splitHUD:hud;
let page='loading', stack=[], race=null, ghost=null, report=null;
let width=1,height=1,dpr=1,maxPixels=3250000;
let menuTime=1.15,hello=-10,worldTime=0,clock=0,acc=0,ready=0,settle=0;
let changing=false,noticeTimer,kit=settings.outfit,rideTheme=0;
let redraw=true,pickedMode='solo',pointerSlots=new Map(),keyNav=false;
const rememberedFocus=new Map();
const motionPreference=()=>document.documentElement.classList.toggle('reduced',settings.reduced);
const canScreen=!!(document.fullscreenEnabled||document.webkitFullscreenEnabled);

function resize(){
  width=canvas.clientWidth||innerWidth;
  height=canvas.clientHeight||innerHeight;
  dpr=Math.min(devicePixelRatio||1,2.4,Math.sqrt(maxPixels/width/height));
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  ctx.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='low';
  redraw=true;
}
function notice(msg,delay=1600){
  const el=byId('announce');
  clearTimeout(noticeTimer);
  el.textContent=msg;el.classList.add('visible');
  noticeTimer=setTimeout(()=>el.classList.remove('visible'),delay);
}
function soundButtons(){
  for(const node of document.querySelectorAll('[data-do="mute"]')){
    const name=settings.muted?'Unmute':'Mute';
    node.innerHTML=icon(settings.muted?'muted':'sound');
    node.setAttribute('aria-label',name);node.title=name+' (M)';
  }
}
function screenButtons(){
  const full=document.fullscreenElement||document.webkitFullscreenElement;
  for(const node of document.querySelectorAll('[data-do="screen"]')){
    node.hidden=!canScreen;node.innerHTML=icon(full?'shrink':'screen');
    const label=full?'Exit full screen':'Full screen';
    node.setAttribute('aria-label',label);node.title=label+' (F)';
  }
}
async function toggleScreen(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(document.webkitFullscreenElement)document.webkitExitFullscreen();
    else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();
    else document.documentElement.webkitRequestFullscreen();
    screenButtons();
  }catch{notice('Full screen is unavailable in this window.')}
}
function release(){
  for(const set of jumps)set.clear();
  pointerSlots.clear();
  race?.releaseJump();match?.players[1].releaseJump();
  document.querySelectorAll('.pressed').forEach(el=>el.classList.remove('pressed'));
}
function open(name,remember=false){
  if(remember)stack.push(page);
  if(document.activeElement?.dataset.do)rememberedFocus.set(page,document.activeElement.dataset.do);
  page=name; redraw=true;
  const panel=!['ride','settle','home'].includes(page);
  home.hidden=name!=='home';
  hud.el.hidden=panel||page==='home';
  overlay.hidden=!panel;overlay.dataset.page=page;
  overlay.scrollTop=0;
  let markup='';
  if(name==='map')markup=tourMap(profile,pickedMode);
  if(name==='lobby')markup=duelLobby(lobbyStage,hud.touch,padCount());
  if(name==='help')markup=guide(hud.touch,hud.pad);
  if(name==='outfits')markup=wardrobe(profile,kit);
  if(name==='pause')markup=match?duelPause(match,splitHUD.startTouch,padCount()):pauseScreen(race,settings);
  if(name==='settings')markup=options(settings);
  if(name==='report')markup=match?duelResults(match):results(race,profile,report);
  if(name==='postcard')markup=souvenir();
  overlay.innerHTML=markup;
  faceCanvas=byId('faceoff');
  if(name==='postcard'){
    drawPostcard(byId('postcardArt'),race,images,report.outfit);
    audio.play('star',1);
  }
  const hidden=page==='ride'||page==='settle';
  if(!hidden){screenButtons();soundButtons()}
  if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
  if(keyNav&&!hidden){
    const container=page==='home'?home:overlay;
    const saved=page!=='report'&&page!=='pause'&&rememberedFocus.get(page);
    const preferred=saved&&container.querySelector('[data-do="'+saved+'"]:enabled:not([hidden])');
    const target=preferred||container.querySelector('.big,.current,.selected,.mini')||container.querySelector('input,button:not(.close):enabled');
    target?.focus({preventScroll:true});
  }
}
function back(){
  if(page==='ride')return pause();
  if(page==='pause')return resume();
  if(page==='report')return toHome();
  if(!stack.length)return;
  audio.play('back');
  open(stack.pop());
}
function wipe(fn) {
  if(changing)return;
  release();changing=true;
  if(settings.reduced){
    fn();changing=false;return;
  }
  curtain.classList.add('sweep');
  setTimeout(()=>{fn();},230);
  setTimeout(()=>{changing=false;curtain.classList.remove('sweep')},522);
}
function toHome(){
  wipe(()=>{
    audio.music('menu');
    race=null;match=null;report=null;stack=[];pickedMode='solo';ghost=null;
    kit=settings.outfit;menuTime=1.15;hello=-10;
    scene.reset();open('home');
  });
}
function pause(){
  if(page!=='ride'||race.done)return;
  profile.saveDistance(race);
  audio.play('pause');release();
  stack=[];open('pause');
}
function resume(){
  if(page!=='pause')return;
  audio.play('resume');release();open('ride');
  ready=Math.max(ready,.53);clock=performance.now();
  activeHUD().announce('Ready',ready,'minor');
}
function soundtrack(){
  const theme=race.theme;
  rideTheme=theme;
  audio.stage(theme);
  audio.music(['ride','ride','port','rush','night','rush'][theme]);
}
function start(index=profile.next,fromFlag=false,duel=!!race?.finn) {
  if(!profile.canRide(index))return;
  wipe(()=>{
    stack=[];report=null;match=null;
    if(!fromFlag||!race||!race.retryFlag()){
      race=new Race(index,handleEvent,Math.floor(Math.random()*2000000),settings.assist);
    }
    if(duel&&!race.endless)challenge(race);
    if(race.endless)race.bestDistance=profile.stages[ENDLESS].distance;
    pickedMode=race.finn?'rival':'solo';
    ghost=race.finn||race.endless?null:profile.ghost(index);
    worldTime=race.elapsed;
    ready=fromFlag?1.32:1.55;settle=0;acc=0;
    clock=performance.now();
    soundtrack();audio.play('start');
    scene.reset();hud.show(race);
    open('ride');
    hud.announce(fromFlag?'Back in!':race.finn?'Race Finn!':'Ready?',ready);
    if(document.hidden)pause();
  });
}

function showLobby(index){
  if(!profile.canRide(index)||index===ENDLESS)return;
  lobbyStage=index;confirmed=[false,false];
  open('lobby',true);
}
function confirmSeat(id){
  if(page!=='lobby'||changing||confirmed[id])return;
  confirmed[id]=true;
  audio.play('star',id+1);
  overlay.querySelector('[data-do="ready-'+id+'"]').setAttribute('aria-pressed','true');
  if(confirmed.every(Boolean)){
    byId('readyHelp').textContent='Both riders ready!';
    beginPair(lobbyStage);
  }else{
    byId('readyHelp').textContent=(id?'Finn':'Pip')+' is ready! Waiting for '+(id?'Pip':'Finn')+'…';
    if(keyNav)overlay.querySelector('[data-do="ready-'+(1-id)+'"]').focus({preventScroll:true});
  }
}
function beginPair(index){
  if(index===ENDLESS||!profile.canRide(index))return;
  wipe(()=>{
    stack=[];report=null;ghost=null;
    match=new Duel(index,(id,type,data)=>{
      panes[id].event(match.players[id],type,data);
      if(type!=='finish'&&type!=='fail')audio.playerSound(id,type,data);
    },settings.assist,match?.wins);
    race=match.players[0];
    pickedMode='local';
    worldTime=0;ready=2.28;settle=0;acc=0;
    clock=performance.now();
    soundtrack();audio.play('start');
    for(const s of panes)s.reset();
    splitHUD.show(match,hud.touch||navigator.maxTouchPoints>0);
    open('ride');splitHUD.announce('3',.76);
    if(document.hidden)pause();
  });
}
function endPair(){
  release();audio.ride(0);audio.play(match.winner===-1&&!match.finishLine?'fail':'finish');
  settle=1.75;
  open('settle');splitHUD.announce('',0);
}
function handleEvent(type,d={}){
  scene.event(race,type,d);
  audio.play(type,d);
  switch(type){
    case 'boost':hud.announce('Rush!',.74,'minor');break;
    case 'record':hud.announce('New best!',1.28,'minor');break;
    case 'checkpoint':hud.announce('Checkpoint',.85,'minor light');break;
    case 'shell':hud.ping('shells');break;
    case 'hit':case 'splash':case 'heart':hud.ping('hearts');break;
    case 'finish':case 'fail':
      release();audio.ride(0);
      report=profile.record(race);report.outfit=settings.outfit;
      settle=race.won?1.58:1.09;
      open('settle');hud.announce(race.first?'You win!':race.won?'Finish!':race.endless?'Ride over':'Wipeout!',settle,race.won?'victory':'');
      break;
  }
}
function showReport(){
  if(!race||page!=='settle')return;
  open('report');
  if(match)return;
  const flag=race;
  if(race.won){
    [1,2,4].forEach((mask,i)=>{
      if(mask&race.stars)setTimeout(()=>{
        if(flag===race&&page==='report')audio.play('star',i+1);
      },140+240*i);
    });
    if(profile.newOutfit>=0)setTimeout(()=>{
      if(flag===race&&page==='report')audio.play('unlock');
    },970);
  }
  if(!profile.local)notice('Progress is available for this session only.',3100);
}
function action(cmd){
  if(changing||!cmd||page==='loading')return;
  if(cmd==='mute'){
    settings.muted=!settings.muted;
    audio.set(settings);if(!settings.muted){audio.unlock();audio.play('click')}
    profile.save();soundButtons();return;
  }
  if(cmd==='screen'){toggleScreen();return}
  if(cmd==='back'){back();return}
  if(cmd==='pause'){pause();return}
  if(cmd==='resume'){resume();return}
  audio.play('click');
  switch(cmd){
    case 'play':start();break;
    case 'restart':if(match)beginPair(match.index);else start(race.index);break;
    case 'rematch':beginPair(match.index);break;
    case 'ready-0':case 'ready-1':confirmSeat(+cmd.slice(-1));break;
    case 'retry':start(race.index,true);break;
    case 'next':start(race.index+1);break;
    case 'map':pickedMode=match?'local':race?.finn?'rival':'solo';open('map',true);break;
    case 'solo':case 'rival':case 'local':
      if(cmd!==pickedMode){
        pickedMode=cmd;
        open('map');
        if(keyNav)overlay.querySelector('[data-do="'+cmd+'"]').focus({preventScroll:true});
      }
      break;
    case 'challenge':start(race.index,false,true);break;
    case 'help':open('help',true);break;
    case 'settings':open('settings',true);break;
    case 'quit':toHome();break;
    case 'postcard':open('postcard',true);break;
    case 'download':savePostcard();break;
    case 'outfits': case 'newkit':
      kit=cmd==='newkit'?profile.newOutfit:settings.outfit;
      open('outfits',true);break;
    case 'wear':
      if(profile.owns(kit)){
        settings.outfit=kit;profile.save();audio.play('bell');
        open(stack.pop()||'home');
      }
      break;
    default:
      if(cmd.startsWith('ride-')){
        const i=Number(cmd.substring(5));
        if(pickedMode==='local'&&i<ENDLESS)showLobby(i);
        else start(i,false,pickedMode==='rival');
      }
      if(cmd.startsWith('sample-')){
        kit=Number(cmd.substring(7));
        const active=document.activeElement?.dataset.do===cmd;
        const el=overlay.querySelector('.kit');
        const temp=document.createElement('div');temp.innerHTML=wardrobe(profile,kit);
        el.replaceWith(temp.querySelector('.kit'));
        if(active)overlay.querySelector('[data-do="'+cmd+'"]').focus({preventScroll:true});
        redraw=true;
      }
  }
}

function savePostcard(){
  const photo=byId('postcardArt');
  if(!photo||!race)return;
  const name='Tour-de-Pelican-'+(race.endless?'Endless':race.index+1)+'-'+race.score+'.png';
  try{
    const url=photo.toDataURL('image/png');
    const link=document.createElement('a');
    link.download=name;link.href=url;
    document.body.append(link);link.click();link.remove();
  }catch{notice('This browser could not save the postcard.')}
}
function rideAction(kind,slot,id=0){
  if(page!=='ride'||changing||ready>0)return;
  const i=match?id:0;
  const rider=match?match.players[i]:race;
  if(kind==='jump'){
    if(jumps[i].size===0)rider.pressJump();
    jumps[i].add(slot);
  }else if(kind==='flip')rider.trick();
}
function letGo(slot){
  jumps.forEach((set,id)=>{
    if(set.delete(slot)&&set.size===0)(match?.players[id]||race)?.releaseJump();
  });
}
function seat(ev){
  if(!match)return 0;
  const panel=ev.target.closest('[data-seat]');
  return panel?Number(panel.dataset.seat):seatAt(ev.clientX,ev.clientY,width,height);
}
function overRider(ev){
  const portrait=width/height<1.01;
  const s=height/900;
  const k=portrait?Math.min((height<600?1.045:1.16)*(settings.outfit===7?.87:1)*s,width/367):Math.min(2.37*s,width*.001489);
  const x=ev.clientX-width*(portrait?.496:.735),y=ev.clientY-s*(portrait?629:769);
  return x>-133*k&&x<139*k&&y> -277*k&&y<6*k;
}
function bindInputs(){
  window.addEventListener('resize',resize);
  document.addEventListener('fullscreenchange',screenButtons);
  document.addEventListener('webkitfullscreenchange',screenButtons);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){release();pause()}
    clock=performance.now();
  });
  window.addEventListener('blur',()=>{release();pause()});
  window.addEventListener('pagehide',()=>profile.saveDistance(race));
  document.addEventListener('contextmenu',ev=>{if(ev.target===canvas||page==='ride')ev.preventDefault()});
  document.addEventListener('pointerover',ev=>{
    if(ev.pointerType==='mouse'&&ev.target instanceof Element&&ev.target.closest('button:enabled'))audio.play('hover');
  });
  document.addEventListener('click',ev=>{
    const button=ev.target.closest('button');
    if(button?.dataset.held&&ev.detail===0){
      rideAction(button.dataset.held,'switch',seat(ev));letGo('switch');return;
    }
    const cmd=button?.dataset.do;
    if(cmd){audio.unlock();action(cmd)}
  });
  document.addEventListener('input',ev=>{
    const key=ev.target.dataset.opt;
    if(!key)return;
    const value=ev.target.type==='checkbox'?ev.target.checked:Number(ev.target.value)/100;
    settings[key]=value;
    if(key==='sfx'||key==='music'){
      if(settings.muted&&value>0)settings.muted=false;
      audio.set(settings);soundButtons();
    }
    if(key==='ghost'&&race&&!match&&!race.finn&&!race.endless)ghost=profile.ghost(race.index);
    if(key==='assist'&&race){
      race.assist=!!value;
      if(match)match.players[1].assist=!!value;
    }
    if(key==='reduced')motionPreference();
    profile.save();redraw=true;
  });
  document.addEventListener('pointermove',ev=>{
    if(ev.pointerType==='mouse'&&ev.target===canvas){
      const look=page==='home'&&overRider(ev)?'pointer':'';
      if(canvas.style.cursor!==look)canvas.style.cursor=look;
    }
  });
  document.addEventListener('pointerdown',ev=>{
    audio.unlock();
    keyNav=false;
    if(page==='home'&&ev.target===canvas&&ev.button===0&&overRider(ev)&&menuTime>hello+.38){
      hello=menuTime;audio.play('bell');
    }
    if(ev.pointerType==='mouse'){
      if(ev.target===canvas&&page==='ride')hud.showTouch(false);
      return;
    }
    if(ev.pointerType==='touch'||ev.pointerType==='pen')hud.showTouch(true);
    if(page!=='ride' || changing)return;
    const btn=ev.target.closest('button');
    if(btn&&!btn.dataset.held)return;
    if(ev.button!==2&&ev.button!==0)return;
    ev.preventDefault();
    let kind=btn?.dataset.held||(ev.button===2?'flip':'jump');
    try{ev.target.setPointerCapture(ev.pointerId)}catch{}
    pointerSlots.set(ev.pointerId,{kind,btn});
    btn?.classList.add('pressed');
    rideAction(kind,'p'+ev.pointerId,seat(ev));
  });
  const pointerUp=ev=>{
    letGo('p'+ev.pointerId);
    const rec=pointerSlots.get(ev.pointerId);
    if(rec)rec.btn?.classList.remove('pressed');
    pointerSlots.delete(ev.pointerId);
  };
  document.addEventListener('pointerup',pointerUp);
  document.addEventListener('pointercancel',pointerUp);
  document.addEventListener('lostpointercapture',pointerUp);
  // A mouse can hold left to glide while tapping right to flip. Pointer Events
  // only report the first mouse button down and the last one up.
  document.addEventListener('mousedown',ev=>{
    if(page!=='ride'||changing||ev.sourceCapabilities?.firesTouchEvents)return;
    const btn=ev.target.closest('button');
    if(btn&&!btn.dataset.held||ev.button!==0&&ev.button!==2)return;
    ev.preventDefault();
    const kind=ev.button===2?'flip':btn?.dataset.held||'jump';
    btn?.classList.add('pressed');
    if(btn)pointerSlots.set('mouse'+ev.button,{btn});
    rideAction(kind,'mouse'+ev.button,seat(ev));
  });
  window.addEventListener('mouseup',ev=>{
    const slot='mouse'+ev.button;
    letGo(slot);
    pointerSlots.get(slot)?.btn.classList.remove('pressed');
    pointerSlots.delete(slot);
  });
  document.addEventListener('keydown',ev=>{
    if(ev.altKey||ev.ctrlKey||ev.metaKey||page==='loading'||changing)return;
    const key=ev.code;
    keyNav=true;
    const field=ev.target.tagName==='INPUT';
    audio.unlock();
    if(key==='Escape'||key==='KeyP'&&(page==='pause'||page==='ride')){
      ev.preventDefault();if(!ev.repeat)back();return;
    }
    if(key==='KeyM'||key==='KeyF'){
      if(!ev.repeat)action(key==='KeyM'?'mute':'screen');
      return;
    }
    if(field)return;
    if(page==='lobby'||(page==='ride'&&match)){
      const control=twoKeys(key);
      if(control){
        ev.preventDefault();
        if(!ev.repeat){
          const [id,kind]=control;
          if(page==='lobby'){
            if(kind==='jump')confirmSeat(id);
          }else rideAction(kind,key,id);
        }
        return;
      }
    }
    if(page==='ride'){
      if(ev.target.tagName==='BUTTON'&&(key==='Space'||key==='Enter')){
        const kind=ev.target.dataset.held;
        if(kind){ev.preventDefault();if(!ev.repeat)rideAction(kind,key)}
        return;
      }
      const jump=['Space','KeyW','ArrowUp'].includes(key);
      const flip=['KeyX','ShiftLeft','ShiftRight','KeyD','ArrowRight'].includes(key);
      if(jump||flip){
        ev.preventDefault();
        if(!ev.repeat){hud.showTouch(false);rideAction(jump?'jump':'flip',key)}
      }
      return;
    }
    if(page==='settle')return;
    if(['ArrowRight','ArrowDown','ArrowUp','ArrowLeft'].includes(key)){
      ev.preventDefault();moveFocus(key);return;
    }
    if((key==='Space'||key==='Enter')&&!ev.repeat&&(ev.target===document.body||ev.target===canvas)){
      ev.preventDefault();primary();
    }
  });
  document.addEventListener('keyup',ev=>letGo(ev.code));
}
function moveFocus(key){
  const list=[...(page==='home'?home:overlay).querySelectorAll('button:enabled:not([hidden]),input')];
  if(!list.length)return;
  const index=list.indexOf(document.activeElement);
  const ahead=key==='ArrowRight'||key==='ArrowDown';
  const next=index<0?list.find(x=>x.matches('.big,.current,.selected,.mini'))||list[0]:list[(index+(ahead?1:-1)+list.length)%list.length];
  next.focus({preventScroll:false});
}
function primary(){
  const target=document.activeElement;
  if(target?.tagName==='BUTTON')return target.click();
  if(target?.tagName==='INPUT'){
    if(target.type==='checkbox')target.click();
    return;
  }
  const first=(page==='home'?home:overlay).querySelector('button.big,button.current,button.mini');
  first?.click();
}
let controller=false,previousButtons=[],previousGuest=[];
function connectedPads(){
  if(!navigator.getGamepads)return [];
  try{return Array.from(navigator.getGamepads()).filter(p=>p?.connected)}
  catch{return []}
}
function padCount(){return controller?connectedPads().length:0}
function playWithPad(id,keys,last){
  const down=n=>keys[n]&&!last[n];
  if(keys.some((k,i)=>k&&down(i))){
    audio.unlock();keyNav=true;
  }
  if(page==='lobby'){
    if(down(0))confirmSeat(id);
    if(down(1)||down(9))back();
  }else if(page==='ride'){
    if(down(9)){pause();return}
    if(down(0))rideAction('jump','pad'+id,id);
    if(down(2)||down(1))rideAction('flip','padFlip'+id,id);
    if(last[0]&&!keys[0])letGo('pad'+id);
  }
}
function gamepads(){
  if(!controller||!navigator.getGamepads)return;
  const [pad,guest]=connectedPads();
  if(!pad)return;
  const keys=pad.buttons.map(b=>b.pressed);
  const guestKeys=guest?guest.buttons.map(b=>b.pressed):[];
  if(page==='lobby'||page==='ride'&&match){
    playWithPad(0,keys,previousButtons);
    if(guest)playWithPad(1,guestKeys,previousGuest);
    previousButtons=keys;previousGuest=guestKeys;
    return;
  }
  if(page==='pause'&&match&&guestKeys[9]&&!previousGuest[9]){
    previousGuest=guestKeys;previousButtons=keys;
    resume();return;
  }
  previousGuest=guestKeys;
  const just=n=>keys[n]&&!previousButtons[n];
  if(keys.some((k,i)=>k&&just(i))){audio.unlock();keyNav=true;hud.showTouch(false,true)}
  if(just(9))back();
  else if(page==='ride'){
    if(just(0))rideAction('jump','pad');
    if(just(2)||just(1))rideAction('flip','padFlip');
    if(previousButtons[0]&&!keys[0])letGo('pad');
  }else if(page!=='loading'&&page!=='settle'){
    if(just(0))primary();
    if(just(1))back();
    [12,13,14,15].forEach((n,i)=>{
      if(!just(n))return;
      const focus=document.activeElement;
      if(focus?.type==='range'&&i>=2){
        focus.valueAsNumber+=i===2?-5:5;
        focus.dispatchEvent(new Event('input',{bubbles:true}));
      }else moveFocus(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'][i]);
    });
  }
  previousButtons=keys;
}
window.addEventListener('gamepadconnected',()=>{controller=true});
window.addEventListener('gamepaddisconnected',()=>{
  letGo('pad');letGo('pad0');letGo('pad1');pause();
  previousButtons=[];previousGuest=[];
});
function updateWorld(dt){
  scene.update(race,dt,worldTime);
  if(match){
    panes[1].update(match.players[1],dt,worldTime);
    splitHUD.update(match,dt,hud.touch);
  }else hud.update(race,dt);
}
function tick(dt){
  if(page==='ride'){
    if(ready>0){
      const last=ready;
      ready=Math.max(0,ready-dt);
      if(match){
        for(let n=2;n>0;n--){
          if(last>.76*n&&ready<=.76*n){splitHUD.announce(String(n),.78);audio.play('count')}
        }
      }else if(last>.8&&ready<=.8)audio.play('count');
      if(!ready){activeHUD().announce('Go!',.51,'emphasis');audio.play('go')}
    }else{
      const motion=dt*(settings.assist?.8:1);
      acc+=motion;
      while(acc>=TICK&&!race.done){
        if(match)match.step();else race.step();
        acc-=TICK;
      }
      if(match?.done)endPair();
      worldTime+=motion;
      if(race.endless&&!race.done){
        if(rideTheme!==race.theme){
          soundtrack();
          profile.saveDistance(race);
        }
        if(race.bestDistance&&!race.brokeRecord&&race.distance>race.bestDistance){
          race.brokeRecord=true;
          handleEvent('record');
          profile.saveDistance(race);
        }
      }
      if(!race.done){
        const other=match?.players[1]||race;
        audio.ride((race.vx+other.vx)/1440,!race.grounded&&!other.grounded,race.wings||other.wings,race.boost>0||other.boost>0);
      }
    }
    updateWorld(dt);
  }else if(page==='settle'){
    worldTime+=dt*.78;
    updateWorld(dt);
    settle-=dt;
    if(settle<=0)showReport();
  }else if(page==='home'||page==='outfits'||faceCanvas)menuTime+=dt;
}

let lastFrame=0,slowTime=0;
function frame(now){
  requestAnimationFrame(frame);
  if(document.hidden||page==='loading')return;
  const inMotion=page==='ride'||page==='settle';
  if(!inMotion&&!redraw&&now-lastFrame<(faceCanvas?32:1000/45))return;
  lastFrame=now;
  let dt=clamp((now-clock)*.001,0,.085);clock=now;
  if(inMotion&&dt>.035)slowTime+=dt;
  else slowTime=Math.max(0,slowTime-dt*.3);
  if(slowTime>1.3&&maxPixels>950000&&width*height*dpr*dpr>1050000){
    maxPixels=Math.max(940000,Math.min(maxPixels*.68,width*height*dpr*dpr*.76));
    resize();slowTime=0;
  }
  gamepads();
  tick(dt);
  const live=page==='ride'||page==='settle';
  if(redraw||live||page==='home'||page==='outfits'){
    redraw=false;
    const outfitPage=page==='outfits';
    if(race&&!outfitPage&&page!=='map'&&page!=='home'&&page!=='lobby'){
      if(match)drawDuel(ctx,panes,match,width,height,worldTime,settings.outfit);
      else scene.draw(ctx,race,width,height,worldTime,settings.outfit,ghost);
    }
    else paintMenu(ctx,images.bay,width,height,menuTime,outfitPage?kit:settings.outfit,{reduced:settings.reduced,wardrobe:outfitPage,hello:outfitPage?-10:hello});
  }
  if(faceCanvas){
    const w=Math.min(1240,Math.max(320,Math.round((faceCanvas.clientWidth||512)*dpr)));
    if(faceCanvas.width!==w){faceCanvas.width=w;faceCanvas.height=Math.round(w/3.2)}
    drawFaceoff(faceCanvas.getContext('2d'),w,faceCanvas.height,menuTime,settings.outfit,
      confirmed,page==='lobby'?null:match.winner,settings.reduced);
  }
}
function loadArt(name,priority='low'){
  const img=new Image();
  img.fetchPriority=priority;img.src='art/'+name+'.webp';
  return img.decode().then(()=>{images[name]=img;redraw=true}).catch(()=>{});
}
function warm(){
  const sample=document.createElement('canvas');sample.width=sample.height=2;
  const g=sample.getContext('2d');
  const sprites=['start','fan','fish','fan1','fan2','palm','umbrella','sign','crab','box','shell','pine','shack','lighthouse','rocks1','boat','boat1','boat2','finish','lamp','heart','boost','buoy','bush1','bush2','palm1','palm2','pine1','pine2','shack1','shack2','gull','flags','sign1','sign2'];
  const idle=window.requestIdleCallback?.bind(window)||((fn)=>setTimeout(fn,82));
  function batch(){
    if(!sprites.length)return;
    if(page==='ride'&&ready<=0){
      setTimeout(batch,2500);
      return;
    }
    const [,name,variant]=sprites.shift().match(/^([a-z]+)(\d?)$/);
    drawProp(g,name,.3,Number(variant));
    if(sprites.length)idle(batch,{timeout:210});
  }
  idle(batch,{timeout:300});
}
async function boot(){
  motionPreference();populate(home);resize();bindInputs();
  await Promise.all([loadArt('bay','high'),document.querySelector('.brand img').decode().catch(()=>{}),
    ...['32px Fugaz','1000 18px Nunito','26px Lilita'].map(font=>document.fonts.load(font).catch(()=>{}))]);
  images.logo=document.querySelector('.brand img');
  audio.music('menu');
  open('home');
  clock=performance.now();
  frame(clock);
  byId('boot').classList.add('ready');
  setTimeout(()=>byId('boot').hidden=true,320);
  warm();
  for(const s of routes.slice(1,6))loadArt(s.art);
}
boot().catch(()=>{byId('boot').innerHTML='<button class="mini" onclick="location.reload()">Reload game</button>'});
