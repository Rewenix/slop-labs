// Finn rides the same wheelbase and joint rig as Pip. His face, plumage and
// helmet occupy their own cached layers, separate from the player's wardrobe.
import {drawRider} from './rider.js';

const INK='#0a1937', IVORY='#fffef2', GOLD='#ffce14';
const paths=new Map();
const unit=n=>Math.max(0,Math.min(1,n||0));

function inkFinn(ctx,part,opts,piece) {
  function draw(d,fill,width=0,color=INK) {
    let path=paths.get(d);
    if(!path) {path=new Path2D(d);paths.set(d,path);}
    if(fill) {ctx.fillStyle=fill;ctx.fill(path);}
    if(width) {ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke(path);}
    return path;
  }
  function line(d,width,color=INK){draw(d,null,width,color);}
  function dot(x,y,r,fill,width=0,color=INK){
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
    if(fill) {ctx.fillStyle=fill;ctx.fill();}
    if(width) {ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();}
  }
  function gradient(x,y,u,v,...colors) {
    const g=ctx.createLinearGradient(x,y,u,v);
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
    return g;
  }
  function clip(path) {ctx.save();ctx.clip(path);}
  function helmet() {
    // Aerodynamic black shell with offset gold stripes and a lightning badge.
    const cap=draw('M-42 -211 C-54 -220 -55 -229 -49 -239 C-39 -258 -9 -267 16 -262 Q39 -258 49 -243 C62 -239 63 -234 54 -233 C28 -230 10 -228 -5 -218 Q-22 -197 -42 -211Z',
      gradient(-20,-260,-12,-210,'#466185','#1b2c52','#0b1830','#233653'));
    clip(cap);
    draw('M-50 -235 Q-37 -257 -8 -257 Q-29 -253 -34 -236 L-50 -221Z','#374868');
    draw('M-29 -265 C-6 -267 22 -250 29 -228 L47 -232 Q33 -260 3 -270Z',
      gradient(0,-265,14,-232,'#fff78b','#ffcf17','#ffab09'));
    draw('M-27 -265 Q5 -256 20 -231 L24 -229 Q11 -256 -13 -264Z','#ffd822');
    draw('M-13 -261 Q13 -253 28 -235 Q19 -253 -13 -261Z','#fff7a4');
    draw('M7 -263 Q41 -257 50 -236 L56 -238 L47 -257Z','#fb9825');
    draw('M-55 -221 Q-43 -212 -30 -219 Q26 -239 60 -239 L66 -218 L-40 -194Z','#080f29');
    draw('M-52 -223 C-26 -213 -4 -242 60 -239 L58 -235 C20 -235 -3 -221 -21 -218 Q-42 -208 -52 -223Z',GOLD);
    line('M-43 -243 Q-31 -254 -18 -255',3.35,'#9cc8e7');
    line('M-5 -260 Q5 -260 19 -253',2.24,'#fffad1');
    line('M-37 -248 L-33 -250',2.45,'#f3ffff');
    line('M-44 -226 Q-39 -228 -31 -228 M-39 -232 Q-33 -235 -26 -234',3);
    draw('M-14 -249 L-3 -249 L-10 -241 L-1 -242 L-20 -227 L-16 -238 L-24 -237Z',GOLD);
    line('M-14 -248 L-9 -248',1.45,'#fffcca');
    ctx.restore();
    line('M-42 -211 C-54 -220 -55 -229 -49 -239 C-39 -258 -9 -267 16 -262 Q39 -258 49 -243 C62 -239 63 -234 54 -233 C28 -230 10 -228 -5 -218 Q-22 -197 -42 -211Z',3.8);
  }
  function visor() {
    // A single curved lens with a polarised rose-to-violet tint and a gold hinge.
    const lens='M-14 -219 Q11 -235 56 -231 Q64 -230 62 -218 C61 -206 55 -202 48 -201 L37 -203 Q31 -196 18 -195 C0 -193 -11 -201 -14 -219Z';
    clip(draw(lens,gradient(25,-232,32,-194,'#5e165f','#f62694','#ff79b6','#be39b5')));
    draw('M-18 -209 C12 -202 33 -224 68 -217 L67 -194 L-6 -184Z','#ed2898');
    draw('M-19 -208 C10 -200 45 -214 65 -213 Q59 -201 53 -199 L34 -199 Q16 -184 -7 -191Z','#ac2694');
    draw('M-12 -218 L1 -224 L-5 -199 L-14 -193Z M4 -228 L9 -229 L2 -204 L-2 -206Z M54 -230 L63 -228 L57 -208 L54 -212Z','#ff83ce');
    line('M-9 -218 C5 -226 29 -230 54 -229',2.1,'#ffe2ec');
    line('M-6 -205 Q3 -196 16 -197',2.4,'#ffb4eb');
    draw('M-3 -222 L-2 -216 L3 -215 L-2 -214 L-3 -208 L-4 -214 L-9 -215 L-4 -216Z',IVORY);
    ctx.restore();
    line(lens,3.55);
    line('M-30 -216 L-12 -215',10.7);
    line('M-30 -216 L-12 -215',5.3,'#485782');
    line('M-26 -218 L-14 -217',1.8,'#b4d2ec');
    dot(-22,-216,6.45,'#ffb618',2.9);
    dot(-22,-216,2.4,'#fffdf0',1.5);
  }
  function eye(far,blink,joy,hurt,hero) {
    ctx.save();ctx.translate(far?47.4:17.2,far?-215.4:-211.1);
    ctx.scale(far?-.78:1,far?.87:1);
    const close=Math.max(blink,unit(hurt*1.6));
    if(close>.82) {
      line(hurt>.1?'M-8 -3 L7 3 L-7 6':'M-9 4 Q0 -3 8 4',3.3);
    } else {
      ctx.scale(1,1-close*.95);
      ctx.rotate(-joy*.13);
      draw('M-11 -7 Q-1 -8 11 -2 Q14 8 2 10 Q-13 12 -11 -7Z',IVORY,2.05);
      const x=far?-2.8+hero*3.8:3.6-hero*2.8;
      dot(x,2,6.6,INK);
      dot(x,3.8,4.15,'#2d658e');
      dot(x,1.5,4.9,'#111936');
      dot(x-1.8,-.4,2.45,'#ffffff');
      dot(x+3.1,4.7,1.02,'#bdeaff');
      line('M-13 -9 Q-4 -10 12 -2',3.18);
    }
    ctx.restore();
  }

  switch(part) {
    case 'stripe':
      draw('M3 -4 Q12 -10 26 -6 Q17 -6 15 -2 L10 -3 Q6 -2 4 -1Z',GOLD);
      draw('M10 1 Q18 -3 25 -2 Q19 0 17 2 L13 1 L10 3Z','#34bfff');
      return true;
    case 'collar':
      draw('M-37 -183 Q7 -174 41 -181 L43 -164 Q13 -149 -35 -154Z','#1550cc',3.3);
      draw('M-32 -178 Q9 -171 39 -180 L42 -168 Q28 -166 -1 -168 L23 -165 Q-7 -160 -33 -164Z','#1983ff');
      line('M-23 -164 Q-10 -160 5 -163',1.8,'#6adaff');
      return true;
    case 'tail':
      draw('M10 6 Q-21 11 -35 2 Q-39 -2 -31 -4 Q-49 -12 -42 -17 L-30 -15 Q-41 -27 -36 -28 Q-22 -22 14 -14Z','#162b4b',3);
      draw('M-39 -14 Q-27 -10 -12 -9 Q-20 -7 -26 -8Z M-34 -25 L-9 -15 L-25 -18Z','#536b91');
      return true;
    case 'body': {
      const body='M-15 -190 Q-10 -170 -46 -166 C-65 -164 -69 -149 -81 -147 Q-84 -145 -77 -140 Q-81 -138 -75 -135 C-54 -111 -15 -109 7 -122 Q29 -135 21 -193Z';
      clip(draw(body,gradient(-33,-177,-38,-131,'#34466a','#152649','#08142e')));
      draw('M-75 -150 Q-68 -165 -43 -163 Q-60 -158 -62 -149 L-67 -151Z','#5474a0');
      draw('M-50 -111 Q-50 -134 -34 -142 Q-12 -158 10 -162 L36 -166 L35 -110Z',gradient(-12,-155,5,-111,IVORY,'#c7e9fd','#74a9d8'));
      draw('M-47 -135 Q-40 -136 -37 -141 Q-36 -136 -44 -131Z M-37 -142 Q-29 -145 -26 -149 Q-27 -139 -34 -138Z','#668bb1');
      ctx.restore();
      line(body,3.55);
      return true;
    }
    case 'head': {
      const face='M-40 -228 C-25 -259 22 -251 43 -237 C60 -228 60 -199 48 -184 Q27 -164 -9 -174 Q-33 -180 -38 -191 L-44 -190 Q-50 -193 -43 -199 Q-53 -199 -51 -204 Q-48 -207 -42 -210 Q-47 -217 -40 -228Z';
      clip(draw(face,gradient(-27,-221,5,-175,'#273b60','#101e3b','#0a1531')));
      draw('M-47 -203 Q-36 -206 -30 -212 Q-30 -202 -42 -201Z M-44 -193 Q-34 -195 -30 -200 Q-33 -193 -44 -193Z','#435883');
      draw('M-22 -207 Q-17 -229 18 -232 Q43 -240 61 -225 C62 -196 53 -170 26 -171 Q7 -169 -6 -176 C-16 -179 -23 -193 -22 -207Z',gradient(16,-221,7,-172,'#b0d7f0',IVORY,IVORY,'#afdbf3'));
      draw('M-22 -206 C-18 -183 2 -176 18 -182 Q28 -184 31 -193 Q45 -181 35 -161 L8 -163 Q-19 -172 -22 -206Z','#a7d2ef');
      draw('M-19 -194 Q-11 -179 5 -177 Q-12 -175 -19 -194Z','#7295c6');
      draw('M4 -199 L13 -187 L15 -197Z M14 -196 L20 -190 L22 -199Z','#fb7138');
      ctx.restore();
      line(face,3.6);
      helmet();visor();
      return true;
    }
    case 'beak': {
      const bill='M24 -191 C33 -193 37 -203 46 -203 C62 -203 85 -194 89 -179 Q91 -170 85 -169 Q81 -178 65 -178 C42 -178 31 -183 24 -191Z';
      clip(draw(bill,gradient(47,-203,62,-176,'#ffda32','#ff8b16','#ff5422','#ec3816')));
      draw('M44 -205 Q47 -192 34 -185 L20 -190 L28 -207Z','#ffb816');
      draw('M52 -208 Q55 -192 42 -178 L29 -184 Q43 -190 40 -206Z',gradient(45,-201,41,-178,'#507598','#162942'));
      draw('M51 -208 Q55 -193 42 -178 L48 -176 Q60 -191 57 -206Z',IVORY);
      draw('M64 -205 Q69 -192 55 -175 L59 -175 Q73 -191 68 -205Z','#ffcf27');
      draw('M50 -179 Q65 -187 80 -183 L88 -170 L64 -169Z','#e84418');
      line('M59 -199 Q73 -195 79 -189',2.5,'#ffda56');
      ctx.restore();
      line(bill,3.3);
      dot(24,-190,3.8,'#ffb01c',1.65);
      return true;
    }
    case 'pouch':
      draw('M26 -190 Q49 -184 84 -177 Q73 -166 47 -166 Q33 -168 26 -190Z','#ff7219',3.2);
      draw('M29 -186 Q50 -174 79 -177 C66 -170 45 -169 39 -172 Q34 -176 29 -186Z','#822337',1.6);
      draw('M38 -173 Q44 -178 52 -172 Q45 -171 38 -173Z','#ff99a0');
      line('M47 -168 Q55 -167 63 -170',1.9,'#ffb636');
      return true;
    case 'expression': {
      const {time=0}=opts, joy=unit(opts.happy), hurt=unit(opts.hurt);
      ctx.save();
      ctx.translate(9,-177);
      ctx.rotate(.13-.055*joy+.03*unit(opts.effort));
      ctx.translate(0,177);
      piece('head');
      const blink=opts.blink==null ? unit(1.38-Math.abs(time%4.47-3.18)*18) : unit(opts.blink);
      eye(true,blink,joy,hurt,unit(opts.hero));
      eye(false,blink,joy,hurt,unit(opts.hero));
      ctx.save();
      ctx.translate(25,-190);ctx.rotate(.1*joy-.14*hurt);ctx.translate(-25,190);
      piece('pouch');
      ctx.restore();
      piece('beak');
      ctx.restore();
      return true;
    }
    // Pip-only face details are not part of Finn's sheets.
    case 'white': case 'iris': case 'mouth': return true;
    default: return false;
  }
}

export function drawRival(ctx, opts={}) {
  drawRider(ctx,{...opts,outfit:0,rival:inkFinn});
}

export function drawRivalBadge(ctx) {
  ctx.save();
  ctx.lineJoin=ctx.lineCap='round';
  ctx.beginPath();ctx.arc(0,0,48,0,Math.PI*2);
  ctx.strokeStyle=INK;ctx.lineWidth=4;ctx.fillStyle=GOLD;
  ctx.fill();ctx.stroke();
  ctx.beginPath();ctx.arc(0,0,42,0,Math.PI*2);
  const sky=ctx.createLinearGradient(0,-39,0,42);
  sky.addColorStop(0,'#1c63e3');sky.addColorStop(1,'#08c9fa');
  ctx.fillStyle=sky;ctx.strokeStyle=INK;ctx.lineWidth=2.7;
  ctx.fill();ctx.stroke();ctx.clip();
  ctx.translate(-19.75,121);ctx.scale(.545,.59);
  inkFinn(ctx,'body');
  inkFinn(ctx,'collar');
  inkFinn(ctx,'expression',{hero:1,happy:.7,blink:0},id=>inkFinn(ctx,id));
  ctx.restore();
}
