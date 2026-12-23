'use strict';

const $ = id => document.getElementById(id);
const stage = $('stage'), canvas = $('world'), ctx = canvas.getContext('2d');
const ink = '#321c2c', gold = '#ffdb35', white = '#fffee9';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rand = (a,b) => a + Math.random() * (b-a);

// Draw at sprite resolution, then reuse the same pixels at every scale.
function sprite(width, height, paint, image = document.createElement('canvas')) {
  image.width = width;
  image.height = height;
  const c = image.getContext('2d');
  const box = (x,y,w,h,color) => {
    c.fillStyle = color;
    c.fillRect(x,y,w,h);
  };
  const oval = (x,y,w,h,r,color) => {
    for(let i=0; i<h; i++) {
      const t = Math.max(0, r-Math.min(i+.5,h-i-.5));
      const cut = Math.round(r-Math.sqrt(r*r-t*t));
      box(x+cut,y+i,w-2*cut,1,color);
    }
  };
  paint(box,oval);
  return image;
}

const toast = sprite(36,36,(b,o) => {
  for(const [d,color] of [[0,ink],[2,'#b65525'],[4,'#ff912a'],[5,'#ffcf60'],[6,'#ffe69c']]) {
    o(3+d,7+d,30-d*2,29-d*2,Math.max(1,5-d),color);
    o(d,3+d,36-2*d,17-d*1.6|0,Math.max(1,8-d),color);
  }
  b(7,9,21,5,'#ffe69c');
  b(7,30,21,2,'#ffc554');
  b(6,23,3,2,'#ff785f'); b(28,22,3,2,'#ff785f');
  b(7,26,2,2,'#f9b74e'); b(10,29,1,1,'#f9b74e'); b(26,26,2,1,'#f9b74e');
  o(7,12,13,12,5,ink); o(9,14,9,8,3,white);
  o(18,9,14,14,6,ink); o(20,11,10,10,4,white);
  o(13,16,4,5,1,ink); o(24,12,5,6,2,ink);
  b(15,16,1,1,white); b(27,13,1,1,white);
  b(14,24,11,2,ink); o(15,24,9,5,2,ink);
  o(17,25,7,6,2,ink); o(18,26,5,4,1,'#ff6493'); b(20,26,1,2,'#c62962');
  o(8,0,15,7,2,ink); b(10,2,11,4,gold); b(10,2,8,1,white);
  b(10,5,11,2,'#ffbb16'); b(10,6,3,3,gold); b(11,8,1,2,gold);
},$('tiny'));

const icon = document.createElement('link');
icon.rel = 'icon';
icon.href = toast.toDataURL();
document.head.append(icon);

const pat = sprite(18,14,(b,o) => {
  o(0,1,18,13,3,ink); o(2,3,14,9,1,'#ffa726');
  b(2,3,14,6,gold); b(2,3,12,1,white); b(3,4,2,2,white);
  b(2,9,14,1,'#e58419'); b(4,9,3,3,gold);
},$('pat'));

const fork = sprite(40,14,(b,o) => {
  o(8,0,10,14,4,ink); o(15,4,25,6,2,ink); b(16,6,22,2,'#acacd5');
  for(let y=0;y<14;y+=5) {
    b(0,y,13,4,ink); b(1,y+1,12,2,'#ababd1'); b(1,y+1,12,1,white);
  }
  o(10,2,6,10,2,'#d7e3ff'); b(10,1,4,1,white); b(10,11,5,2,'#9598cc');
  b(17,5,20,1,white); b(33,5,4,3,'#ec4561'); b(30,5,2,3,'#ec4561');
},$('fork'));

sprite(16,16,(b,o)=>{
  o(0,2,16,7,3,ink); b(2,4,12,2,gold);
  b(2,0,12,8,ink); o(3,4,10,7,3,ink);
  b(6,9,4,5,ink); b(3,13,10,3,ink);
  b(4,2,8,4,gold); o(5,5,6,4,2,'#ffae22'); b(7,8,2,5,gold);
  b(5,14,6,1,gold); b(5,2,2,3,white);
},$('trophy'));

function drawHearts() {
  $('hearts').setAttribute('aria-label', lives+' lives remaining');
  sprite(41,11,(b)=>{
    for(let i=0;i<3;i++) {
      const x = i*15;
      for(const [d,color] of [[0,ink],[1,i<lives?'#ff3e59':'#a39087']]) {
        b(x+1+d,d,4-d,2,color); b(x+6,d,4-d,2,color);
        for(let y=1+d;y<11-d;y++) {
          const left = Math.max(0,Math.floor((y-1+d)/2))+d;
          b(x+left,y,11-2*left,1,color);
        }
      }
      b(x+2,2,2,1,white);
    }
  },$('hearts'));
}

const cloud = sprite(82,30,(b,o)=>{
  for (const [d,color] of [[0,'#a8defa'],[3,'#e4faff'],[5,'#fffef1']]) {
    o(0,22,82,8-d,4,color);
    o(8,14,25,15-d,7,color);
    o(23,0,33,29-d,14,color);
    o(46,8,25,19-d,10,color);
    b(20,18,40,9-d,color);
  }
});
const tree = sprite(13,25,(b,o)=>{
  b(5,12,3,13,'#6b5550');
  o(0,0,13,20,6,'#269965'); o(1,1,10,16,5,'#6cc944'); o(3,1,5,10,3,'#b2ea53');
});
const rainbow = ['#ff4e70','#ff933b','#ffe646','#87e760','#4ebcff','#ad72fe'];
let W,H,portrait,unit,playerX,sky,dirty=true;
function resize() {
  dirty=true;
  const ratio = canvas.clientWidth / canvas.clientHeight;
  const oldWidth = W || 1, oldX = playerX || 0;
  H = canvas.height = 240;
  W = canvas.width = Math.round(H*ratio);
  portrait = ratio < 1.23;
  unit = clamp(W/330,.74,1);
  playerX = Math.round(W*.2);
  for(const thing of things) thing.x = playerX+(thing.x-oldX)*W/oldWidth;
  ctx.imageSmoothingEnabled = false;
  sky = ctx.createLinearGradient(0,0,0,H);
  sky.addColorStop(0,'#4ab6ff'); sky.addColorStop(.68,'#94ecff'); sky.addColorStop(1,'#dbfff9');
}
function draw(img,x,y,w=img.width,h=img.height) {
  ctx.drawImage(img,Math.round(x-w/2),Math.round(y-h/2),Math.round(w), Math.round(h));
}
function box(x,y,w,h,color) {
  ctx.fillStyle=color;
  ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));
}
function glint(x,y,r,color=white) {
  box(x-r,y-1,r*2,2,color); box(x-1,y-r,2,r*2,color); box(x-2,y-2,4,4,color);
}
function scenery(t) {
  ctx.fillStyle=sky; ctx.fillRect(0,0,W,H);
  for(let j=0;j<2;j++) {
    for(let i=0;i<W/150+2;i++) {
      const offset = t*(j?10:4)+80*j;
      const x = i*150-offset%150;
      const index = i+Math.floor(offset/150);
      draw(cloud,x,48+j*95+21*Math.sin(index*9.3+j*11), j?105:65, j?38:24);
    }
  }
  for(let layer=0;layer<3;layer++) {
    const speed = [6,14,30][layer];
    const spacing = [76,64,43][layer];
    for(let x=0;x<W;x+=2) {
      const k=x+Math.floor(t*speed/2)*2;
      const y=188+layer*16+Math.sin(k/spacing*3+layer*2)*9+Math.cos(k/spacing*5)*3;
      box(x,y,2,60,['#6fc7de','#4ac493','#58b842'][layer]);
      box(x,y,2,4,['#8fddec','#8ce3a2','#bcf457'][layer]);
      if(layer===1 && k%94===0) draw(tree,x,y-9);
      if(layer===2 && k%12===0) box(x,y+6,3,2,'#9bdf46');
      if(layer===2 && k%46===0) box(x,y+11,3,3,k%92?gold:'#fffebe');
    }
  }
}
function pilot(x,y,size,t,tilt) {
  const stripe = Math.max(1,Math.floor(size/10));
  for(let i=0;i<x;i+=2){
    const dy = Math.sin(i*.08+t*7)*stripe*.5;
    for(let j=0;j<6;j++) box(i,y+dy+(j-3)*stripe,2,stripe,rainbow[j]);
  }
  ctx.save();
  ctx.translate(Math.round(x),Math.round(y));
  ctx.rotate(tilt);
  draw(toast,0,0,size,size);
  ctx.restore();
}

function splash(t) {
  const x = W*(portrait ? .5 : .274), y = H*(portrait ? .28 : .49)+Math.sin(t*3)*3;
  const size = Math.min(W*.228,104);
  const s = portrait ? Math.min(W*.39,72) : size;
  pilot(x,y,s,t,-.16+Math.sin(t*3)*.035);
  for(const [i,j] of [[-.65,-.59],[.5,-.69],[.66,.25],[-.44,.68]]) {
    glint(x+s*i,y+s*j,Math.round(4+Math.sin(t*5+i*4)*1.5));
  }
  draw(pat,x+s*.73,y-s*.28+Math.sin(t*3)*3, s*.24,s*.19);
}

let mode='ready', things=[], particles=[], lives=3, bonus=0, elapsed=0, sceneTime=0;
let y=120, velocity=0, cooldown=0, nextWave=0, best=0, sound=false, audio, lastFrame;
const held = new Set();
const total = () => Math.floor(elapsed*10)+bonus;
try {
  best=Number(localStorage.getItem('toast-pilot-best')) || 0;
  sound=localStorage.getItem('toast-pilot-audio')==='on';
} catch {}
$('best').textContent=best;
$('sound').setAttribute('aria-pressed',String(sound));

function chirp(from,to,duration=.12) {
  if(!sound || !window.AudioContext) return;
  audio ??= new AudioContext();
  if(audio.state==='suspended') audio.resume();
  const osc=audio.createOscillator(), gain=audio.createGain(), now=audio.currentTime;
  osc.type='square';
  osc.frequency.setValueAtTime(from,now);
  osc.frequency.exponentialRampToValueAtTime(to,now+duration);
  gain.gain.setValueAtTime(.035,now);
  gain.gain.exponentialRampToValueAtTime(.001,now+duration);
  osc.connect(gain).connect(audio.destination);
  osc.start(); osc.stop(now+duration);
}
function setMode(state) {
  mode=stage.dataset.mode=state;
  dirty=true;
  held.clear();
  if(state==='playing') {
    $('score').textContent=total(); drawHearts();
    chirp(400,800);
    return;
  }
  const done=state==='over';
  const record=done && total()>best;
  if(record) {
    best=total();
    try { localStorage.setItem('toast-pilot-best',best) } catch {}
    $('best').textContent=best;
  }
  $('play').querySelector('span').textContent=done?'Retry':'Resume';
  document.querySelector('h1').innerHTML=done?'<span>YOU’RE</span><span>TOAST!</span>':'<span>PAUSED</span>';
  $('result').textContent=(record?'New best! ':'Score ')+total();
  if(done) chirp(300,45,.55);
}
function play() {
  if(mode==='playing') return;
  if(mode!=='paused') {
    y=120; velocity=-90; lives=3; cooldown=bonus=elapsed=0;
    things=[]; particles=[]; nextWave=.35;
  }
  setMode('playing');
  if(document.activeElement.matches('button')) document.activeElement.blur();
}
function pause() {
  if(mode==='playing') setMode('paused');
  else if(mode==='paused') play();
}
function toggleSound() {
  if(mode==='playing')$('sound').blur();
  sound=!sound;
  $('sound').setAttribute('aria-pressed',String(sound));
  try { localStorage.setItem('toast-pilot-audio',sound?'on':'off') } catch {}
  chirp(440,880);
}
function fullscreen() {
  if(mode==='playing')$('expand').blur();
  if(document.fullscreenElement) document.exitFullscreen();
  else if(document.fullscreenEnabled) document.documentElement.requestFullscreen().catch(()=>{});
}
if (!document.fullscreenEnabled) $('expand').hidden=true;
$('pause').onclick=pause;
$('play').onclick=play;
$('sound').onclick=toggleSound;
$('expand').onclick=fullscreen;
stage.addEventListener('pointerdown', e=>{
  if(e.target.closest('button') || e.button!==0 || mode!=='playing')return;
  if(document.activeElement.matches('button'))document.activeElement.blur();
  stage.setPointerCapture(e.pointerId);
  held.add(e.pointerId);
});
for (const type of ['pointerup','pointercancel','lostpointercapture']) {
  stage.addEventListener(type,e=>held.delete(e.pointerId));
}
const flightKeys=['Space','ArrowUp','KeyW'];
window.addEventListener('keydown',e=>{
  if(e.altKey || e.ctrlKey || e.metaKey)return;
  if(e.code==='Space' && e.target.matches('button:focus-visible'))return;
  if(flightKeys.includes(e.code)){
    e.preventDefault();
    if(e.repeat)return;
    play();
    held.add(e.code);
  } else if(!e.repeat) {
    if(e.code==='KeyP' || e.code==='Escape')pause();
    if(e.code==='KeyM')toggleSound();
    if(e.code==='KeyF')fullscreen();
  }
});
window.addEventListener('keyup',e=>held.delete(e.code));
window.addEventListener('blur',()=>{ if(mode==='playing')pause() });
document.addEventListener('visibilitychange',()=>{ if(document.hidden && mode==='playing')pause() });

function wave() {
  const x = W+22;
  // Aim some volleys at the current altitude so neither edge is a safe spot.
  const lane = Math.random()<.48 ? y : rand(51,216);
  if(elapsed>1) {
    things.push({img:fork,x,y:lane});
    if(elapsed>20 && Math.random()<.45) {
      things.push({img:fork,x,y:lane<134 ? lane+82 : lane-82});
    }
  }
  const free = [53,96,139,182,214].filter(h=>things.every(a=>a.x!==x || Math.abs(a.y-h)>33));
  things.push({img:pat,x,y:free[Math.floor(Math.random()*free.length)]});
  nextWave=Math.max(.78,1.35-elapsed*.012);
}
function burst(x,y,good) {
  for(let i=0;i<14;i++) particles.push({x,y,vx:rand(-85,85),vy:rand(-100,35),life:.5,
    color:i%2?white:(good?gold:'#f62752')});
  if(good) particles.push({x,y,vx:0,vy:-50,life:.55,label:true});
}
function update(dt) {
  elapsed+=dt; nextWave-=dt; cooldown-=dt;
  const speed = Math.min(410,W)*Math.min(.7,.39+elapsed*.006);
  if(nextWave<=0) wave();
  const ceiling=51, floor=216;
  velocity=clamp(velocity+dt*(held.size?-560:490),-190,190);
  y=clamp(y+velocity*dt,ceiling,floor);
  if(y===ceiling || y===floor)velocity=0;
  for(const a of things) {
    a.x-=dt*speed;
    const good=a.img===pat;
    const nearX = Math.abs(playerX-a.x)<(a.img.width/2+(good?12:9))*unit;
    const nearY = Math.abs(y-a.y)<(good?20:16)*unit;
    if(nearX && nearY && (good || cooldown<=0)) {
      burst(a.x,a.y,good);
      a.x=-100;
      if(good) {
        bonus+=25;
        chirp(740,1480);
      } else {
        lives--; cooldown=1.35;
        drawHearts();
        chirp(165,50,.22);
        if(!lives) { setMode('over'); return }
      }
    }
  }
  things=things.filter(a=>a.x>-32);
  for(const p of particles) {
    p.x+=dt*p.vx; p.y+=dt*p.vy; p.life-=dt;
    if(!p.label) p.vy+=250*dt;
  }
  particles=particles.filter(p=>p.life>0);
  $('score').textContent=total();
}
function action(t) {
  for(const a of things) {
    draw(a.img,a.x,a.y,a.img.width*unit,a.img.height*unit);
    if(a.img===pat) glint(a.x+6*unit,a.y-7*unit,2+Math.sin(t*7));
  }
  if(cooldown>0 && Math.floor(cooldown*10)%2) ctx.globalAlpha=.5;
  pilot(playerX,y,28*unit,t,velocity*.0015); ctx.globalAlpha=1;
  for(const p of particles) {
    if(p.label) {
      ctx.font='18px Jersey,monospace'; ctx.fillStyle=ink; ctx.fillText('+25',p.x,p.y);
    } else box(p.x,p.y,3,3,p.color);
  }
  if(cooldown>1.17) box(0,0,W,H,'#ff154a44');
}
function frame(now) {
  const dt=Math.min(.05,(now-(lastFrame??now))/1000);
  lastFrame=now;
  if(!dirty && mode!=='playing' && (mode!=='ready' || reduced)) {
    requestAnimationFrame(frame);
    return;
  }
  dirty=false;
  if(mode==='playing')update(dt);
  if(mode==='playing' || mode==='ready' && !reduced)sceneTime+=dt;
  scenery(sceneTime);
  if(mode==='ready') splash(sceneTime);
  if(mode==='playing') action(sceneTime);
  requestAnimationFrame(frame);
}
resize();
new ResizeObserver(resize).observe(stage);
requestAnimationFrame(frame);
