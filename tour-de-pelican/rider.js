// Tour de Pelican • a fully articulated, inked canvas character.
// The local origin is the road beneath the midpoint of the wheelbase.
export const outfits = [
  { id: 'lagoon',  name: 'Lagoon',     helmet: '#0dd5c8', scarf: '#f32d37', bike: '#f6323d' },
  { id: 'lemon',   name: 'Lemon Drop', helmet: '#ffcb13', scarf: '#1976f6', bike: '#ffb212' },
  { id: 'berry',   name: 'Wildberry',  helmet: '#ff68b0', scarf: '#9228da', bike: '#fd4291' },
  { id: 'kelp',    name: 'Sea Glass',  helmet: '#2ccc73', scarf: '#ffc51e', bike: '#13be85' },
  { id: 'sunset',  name: 'Sunset',     helmet: '#ff5635', scarf: '#1aa7f9', bike: '#e22e3c' },
  { id: 'reef',    name: 'Neon Reef',  helmet: '#8848ff', scarf: '#02ffd1', bike: '#a338ff' },
  { id: 'captain', name: 'Captain',    helmet: '#183661', scarf: '#ffac22', bike: '#ffba21' },
  { id: 'royal',   name: 'Royal Flush', helmet: '#6926bb', scarf: '#ffda24', bike: '#6716b7' }
];

const INK = '#102948', CREAM = '#fffef4', SHADE = '#adddf8';
const TAU = Math.PI * 2;
const {sin, cos, atan2, hypot, min, max} = Math;
const clamp = (x, a = 0, b = 1) => max(a, min(b, x));
const mix = (a,b,t) => a+(b-a)*t;
function tint(a,b,t){
  const n = parseInt(a.slice(1),16), m = parseInt(b.slice(1),16);
  const channel = shift => Math.round(mix((n>>shift)&255,(m>>shift)&255,t));
  return 'rgb('+channel(16)+','+channel(8)+','+channel(0)+')';
}
function paint(color) {
  return {
    main: color, dark: tint(color, '#10113e', .55), shade: tint(color, '#140741', .27),
    light: tint(color, '#fff3ce', .40), gloss: tint(color,'#ffffff',.76)
  };
}
const palettes = outfits.map(o => ({helmet:paint(o.helmet),scarf:paint(o.scarf),bike:paint(o.bike)}));
const raceKit = {scarf:paint('#166ffa'),bike:paint('#ffce15')};
const white='M-13 3 C-14 -7 -8 -16 1 -16 C10 -16 15 -7 13 4 C12 13 7 16 0 16 Q-11 16 -13 3Z';
const mouth='M26 -194 C47 -188 83 -185 127 -179 Q110 -176 77 -175 C54 -174 37 -179 26 -194Z';
const paths = new Map();
function path(d) {
  if(typeof d !== 'string') return d;
  let p = paths.get(d);
  if(!p) {p = new Path2D(d); paths.set(d,p);}
  return p;
}

// Two immutable sprite sheets per density. Most of the illustration is shared
// by every rider. Only the small livery sheet changes in the wardrobe.
// Entries contain atlas x/y, local x/y and width/height.
const livery = {
  frame:        [  0,   0,   -84, -146,    192, 122],
  head:         [  0, 122,   -58, -272,    124, 108],
  marks:        [124, 122,   -40,  -40,     80,  80],
  tie:          [  0, 230,   -36, -196,     70,  42]
};
const common = {
  tyre:         [  0,   0,   -44,  -44,     88,  88],
  body:         [ 88,   0,   -88, -198,    116,  88],
  spokes:       [204,   0,   -38,  -38,     76,  76],
  pouch:        [280,   0,    22, -198,    126,  62],
  soar:         [  0,  88,   -14,  -30,    146,  58],
  soarRear:     [146,  88,   -14,  -30,    146,  58],
  tail:         [292,  88,   -50,  -34,     72,  48],
  white:        [364,  88,   -18,  -20,     36,  40],
  grip:         [  0, 146,   -14,  -24,    126,  46],
  gripRear:     [126, 146,   -14,  -24,    126,  46],
  beak:         [252, 146,    16, -206,    138,  44],
  thigh:        [  0, 192,   -16,  -18,     56,  36],
  thighRear:    [ 56, 192,   -16,  -18,     56,  36],
  ring:         [112, 192,   -16,  -16,     32,  32],
  iris:         [144, 192,   -10,  -14,     20,  28],
  mouth:        [164, 192,    22, -196,    110,  26],
  foot:         [274, 192,   -18,  -16,     42,  24],
  footRear:     [316, 192,   -18,  -16,     42,  24],
  crank:        [358, 192,    -6,   -6,     32,  12]
};
const sheets = new Map();
let residentPixels = 0;
function sheetFor(outfit,d,rival) {
  const key=(rival?'f':'')+outfit+':'+d;
  let sheet=sheets.get(key);
  if(sheet) {
    sheets.delete(key);
    sheets.set(key,sheet);
    return sheet;
  }
  const base=outfit===-1;
  const w=(base?406:204)*d, h=(base?228:272)*d;
  // Bound memory while switching outfits and screen orientations.
  while(sheets.size && residentPixels + w*h > 6250000) {
    const [old,discard] = sheets.entries().next().value;
    residentPixels-=discard.size;
    sheets.delete(old);
    if(discard.image.close) discard.image.close();
    else discard.image.width = 1;
  }
  let image;
  if (typeof OffscreenCanvas !== 'undefined') image = new OffscreenCanvas(w,h);
  else if (typeof document !== 'undefined') {
    image = document.createElement('canvas');
    image.width=w; image.height=h;
  } else return null;
  const pen=image.getContext('2d');
  if(!pen) return null;
  pen.lineCap=pen.lineJoin='round';
  sheet={image,pen,d,ready:false,size:w*h,parts:base?common:livery};
  sheets.set(key,sheet);
  residentPixels+=sheet.size;
  return sheet;
}

// Clocks are supplied by the game for deterministic pauses and replays.
// Time is in seconds, phase and spin are in radians. Hero, glide, effort,
// hurt and happy are normalized. Lean ranges from -1 (back) to 1 (tucked).
// Pass a numeric outfit index and optionally blink or vector for stills.
export function drawRider(ctx, opts = {}) {
  const {time:t = 0, phase = 0, spin = 0} = opts;
  const glide = clamp(opts.glide||0);
  const hero = clamp(+opts.hero||0);
  const effort = clamp(opts.effort||0);
  const lean = clamp(opts.lean||0,-1,1);
  const hurt = clamp(opts.hurt||0);
  const happy = clamp(opts.happy||0);
  const outfit = Number.isInteger(opts.outfit) && palettes[opts.outfit] ? opts.outfit : 0;
  const rival = typeof opts.rival==='function' ? opts.rival : null;
  const {helmet,scarf,bike} = rival ? raceKit : palettes[outfit];
  const mat = ctx.getTransform();
  const scale = Math.round(hypot(mat.a,mat.b)*1000)/1000;
  const detailed = scale >= .60;
  const fine = scale >= 1.15;
  const density = scale<.60 ? 1 : scale<1.15 ? 1.5 : scale<2.10 ? 2.5 : scale<3.36 ? 3.5 : 4.5;
  const base = !opts.vector && scale<4.2 ? sheetFor(-1,density,rival) : null;
  const kit = base && sheetFor(outfit,density,rival);
  ctx.save();
  if (base) {
    ctx.imageSmoothingEnabled=true;
    if(scale/density<.48) ctx.imageSmoothingQuality='medium';
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Populate the entire sheet before its first draw on the destination canvas.
  // Interleaving writes with drawImage would force a copy after each part.
  function prepareSheet(sheet) {
    const target=ctx;
    const {d,pen}=sheet;
    ctx=pen;
    for(const id in sheet.parts) {
      const [u,v,x,y]=sheet.parts[id];
      ctx.save();
      ctx.setTransform(d,0,0,d,(u-x)*d,(v-y)*d);
      paintPiece(id);
      ctx.restore();
    }
    ctx=target;
    if(sheet.image.transferToImageBitmap) {
      sheet.image=sheet.image.transferToImageBitmap();
      sheet.pen=null;
    }
    sheet.ready=true;
  }
  function piece(id) {
    const sheet=common[id]?base:kit;
    if(!sheet) return paintPiece(id);
    const [u,v,x,y,w,h]=sheet.parts[id];
    const {d,image}=sheet;
    ctx.drawImage(image,u*d,v*d,w*d,h*d,x,y,w,h);
  }

  function draw(d, fill, width=0, stroke=INK) {
    const p = path(d);
    if(fill) {ctx.fillStyle=fill; ctx.fill(p);}
    if(width>0) {ctx.strokeStyle=stroke; ctx.lineWidth=width; ctx.stroke(p);}
    return p;
  }
  function line(d, width, stroke=INK) { return draw(d,null,width,stroke); }
  function oval(x,y,rx,ry,fill,width=0,stroke=INK,angle=0) {
    ctx.beginPath();
    ctx.ellipse(x,y,rx,ry,angle,0,TAU);
    if(fill) { ctx.fillStyle=fill; ctx.fill(); }
    if(width>0) { ctx.strokeStyle=stroke; ctx.lineWidth=width; ctx.stroke(); }
  }
  function dot(x,y,r,fill,width=0,stroke=INK) {oval(x,y,r,r,fill,width,stroke);}
  function linear(x1,y1,x2,y2,...colors) {
    const g = ctx.createLinearGradient(x1,y1,x2,y2);
    for(let i=0;i<colors.length;i++) {
      const stop=colors[i];
      if(Array.isArray(stop)) g.addColorStop(stop[0],stop[1]);
      else g.addColorStop(i/(colors.length-1),stop);
    }
    return g;
  }
  function save(x=0,y=0,angle=0) {
    ctx.save(); ctx.translate(x,y);
    if(angle) ctx.rotate(angle);
  }
  function clip(d) {ctx.save(); ctx.clip(path(d));}

  // The heel, knee, crank and wheel positions come from the same angular clocks.
  const swing = sin(phase*2);
  const boost = clamp((effort-.65)/.35);
  const tuck = clamp(.88*lean + .15*(effort-.45) + .43*boost,-1,1);
  const bob = (1-glide)*(.80*swing + .55*sin(3.1*t)) - 1.1*glide;
  const dx = 8.5*tuck + .69*cos(phase) - 4.7*hurt;
  const dy = bob + 1.55*effort + 1.5*hurt + 4.6*tuck;
  const hipX = -21 + dx*.33, hipY = -127 + dy*.48;
  const crankX = -10, crankY = -45.5, arm = 19.5;
  const pedalX = arm*cos(phase), pedalY = arm*sin(phase);

  function wheel(x) {
    save(x,-42);
    // Alloy spokes in alternating three-cross pairs. Single path to keep the fine
    // lines crisp and inexpensive even at large sizes.
    save(0,0,spin);
    piece('spokes');
    ctx.restore();

    piece('tyre');
    if(detailed) {
      save(0,0,spin);
      piece('marks');
      ctx.restore();
    }
    ctx.restore();
  }

  function crank(side) {
    save(crankX,crankY,phase+(side<0?Math.PI:0));
    piece('crank');
    ctx.restore();
  }

  function leg(side) {
    const near=side>0;
    const px=crankX+side*pedalX, py=crankY+side*pedalY;
    const hx=hipX - side*2, hy=hipY;
    const footAngle = side*.16*cos(phase-.50) - .02;
    // Rotate the ankle with the shoe so the foot always rests on the pedal.
    const ax=px-6*cos(footAngle)+7*sin(footAngle);
    const ay=py-6*sin(footAngle)-7*cos(footAngle);
    const d=hypot(ax-hx,ay-hy);
    const ux=(ax-hx)/d,uy=(ay-hy)/d;
    const a=46.5,b=52;
    const along=(a*a+d*d-b*b)/(2*d);
    const bend=Math.sqrt(max(0,a*a-along*along));
    const kx=hx+ux*along+uy*bend, ky=hy+uy*along-ux*bend;
    const legPath=new Path2D();
    legPath.moveTo(hx,hy);
    legPath.lineTo(kx,ky);
    legPath.lineTo(ax,ay);
    line(legPath,11.8);
    line(legPath,7.2,near?'#eb7314':'#ac4e18');
    save(.2,-1);
    line(legPath,5.3,near?'#ffba29':'#de7818');
    ctx.restore();
    if(detailed&&near){
      const shine=new Path2D();
      shine.moveTo(kx+.8,ky-.9);
      shine.lineTo(mix(kx,ax,.76)+1,mix(ky,ay,.76)-.9);
      line(shine,1.65,'#ffe886');
    }
    // Puffy white feathered thigh on the upper leg.
    save(hx,hy,atan2(ky-hy,kx-hx));
    piece(near?'thigh':'thighRear');
    ctx.restore();

    save(px,py,footAngle);
    piece(near?'foot':'footRear');
    ctx.restore();
  }

  function bicycle() {
    piece('frame');
    // Five-arm chainring with a dark spinning carrier and machined rim.
    save(crankX,crankY,phase);
    piece('ring');
    ctx.restore();
    dot(crankX,crankY,4.5,'#bdd7e5',1.6);

  }

  function frame() {
    // Chain, freewheel and rear derailleur.
    dot(-72,-42,7,'#446688',2);
    line('M-73 -48 L-11 -58 Q4 -56 3 -44 Q1 -34 -8 -33 L-65 -32 Q-76 -30 -78 -40 Q-79 -46 -73 -48Z',3.3);
    if(detailed) {
      ctx.setLineDash([1.2,2.1]);
      line('M-73 -48 L-11 -58 Q4 -56 3 -44 Q1 -34 -8 -33 L-65 -32 Q-76 -30 -78 -40 Q-79 -46 -73 -48Z',1.1,'#93b7c8');
      ctx.setLineDash([]);
    }
    draw('M-74 -44 Q-82 -37 -69 -30 Q-63 -29 -63 -34 L-69 -42Z','#7594aa',1.8);
    dot(-66,-33,1.9,'#d7f0f3',1);
    // The light edge follows the top left of each painted tube.
    function tube(d,w) {
      line(d,w+4.4);
      line(d,w,bike.shade);
      save(-.35,-w*.16);
      line(d,w*.67,bike.main);
      ctx.restore();
      if(detailed) {
        save(-.7,-w*.32);
        line(d,w*.16,bike.light);
        ctx.restore();
      }
    }
    tube('M-72 -42 L-31 -101',3.65);
    tube('M-72 -42 L-10 -45.5',4.4);
    line('M-38 -119 L-31 -99',7.9);
    line('M-38 -119 L-31 -99',4.5,'#7eb4ce');
    line('M-39 -119 L-32 -99',1.4,'#e0fdff');
    tube('M-10 -45.5 L-32 -104',6.9);
    tube('M-31 -98 L46 -104',6.45);
    tube('M-10 -45.5 L51 -89',8);
    tube('M51 -90 C58 -74 61 -49 72 -42',5.8);
    tube('M45 -108 L53 -85',7.5);
    draw('M-36 -103 L-28 -106 L-29 -109 L-37 -106Z','#8fc8de',1.7);
    draw('M48 -84 L58 -87 L57 -90 L47 -87Z','#90b7d2',1.8);
    draw('M39 -106 L50 -110 L49 -114 L38 -110Z','#86acce',1.8);
    if(detailed) {
      save(51,-89,atan2(-43.5,61));
      draw('M-17 -4 H-12 L-15 4 H-20Z M-24 -4 H-21 L-24 4 H-27Z',CREAM);
      draw('M-57 -4 H-54 L-57 4 H-60Z','#ffd050');
      // Tiny wing decal.
      draw('M-30 -2.6 L-36 .8 L-38 2 L-49 2 L-45 .4 H-41 L-45 -.4 L-43 -1.3 H-36 L-41 -2.6Z',CREAM);
      ctx.restore();
      line('M-22 -100.8 L36 -105.1',1.2,bike.gloss);
      line('M52 -82 L57 -69',1.1,bike.gloss);
      line('M-40 -87 L-65 -51',.95,bike.gloss);
    }
    dot(-72,-42,4.1,'#a5cfdd',1.9);
    dot(72,-42,4.1,'#a5cfdd',1.9);
    dot(-72,-42,1.7,INK);
    dot(72,-42,1.7,INK);

    // Saddle and rails.
    save(-3,4);
    draw('M-49 -120 L-41 -112 Q-39 -110 -35 -112 L-24 -119Z','#7c9db8',2);
    draw('M-60 -124 C-46 -121 -41 -121 -31 -122 Q-9 -126 -11 -119 Q-13 -116 -27 -116 C-42 -114 -58 -113 -62 -120 Q-63 -123 -60 -124Z','#29456c',2.2);
    line('M-54 -118 Q-48 -115 -34 -117',1.4,'#6782a2');
    ctx.restore();

    // Stem, dropped handlebars, brake cables, polished brass bell.
    line('M44 -111 L40 -122 L66 -125',8.5);
    line('M44 -111 L40 -122 L66 -125',4.7,'#779fb6');
    line('M43 -112 L39 -123 L66 -126',1.5,'#d0edf6');
    line('M83 -120 C108 -126 105 -98 83 -98 Q65 -97 58 -83',1.9);
    line('M60 -126 C48 -143 29 -118 35 -108 Q39 -101 47 -104',1.8);
    line('M66 -125 C85 -128 92 -119 86 -108 Q82 -99 67 -98',9.5);
    line('M66 -125 C85 -128 92 -119 86 -108 Q82 -99 67 -98',5.6,'#375077');
    line('M72 -126 Q82 -127 85 -121 M87 -114 Q86 -106 81 -104',1.7,'#7594b8');
    if(detailed) {
      line('M76 -104 L78 -98 M71 -102 L72 -97 M84 -112 L89 -111',1.35);
      line('M67 -101 L68 -95',2,CREAM);
    }
    draw('M81 -126 L84 -133 Q85 -135 89 -132 L93 -122 Q91 -119 85 -119Z','#345077',2);
    line('M90 -125 Q99 -120 93 -106',4.4);
    line('M90 -125 Q99 -120 93 -106',1.6,'#b3d9e7');
    draw('M55 -124 L54 -130 H59 L60 -124Z','#315270',1.5);
    dot(55,-139,1.7,'#ffe494',1);
    draw('M48 -130 Q48 -138 55 -138 Q62 -139 63 -132 Q66 -129 62 -129 L50 -128 Q47 -128 48 -130Z','#ffb229',1.95);
    line('M51 -133 Q52 -136 56 -136',1.45,'#fff9bd');
  }


  function body() {
    save(dx*.45,dy*.64);
    // Fanned tail separates the rump from the saddle and scarf.
    save(-59,-142, .065*sin(7*t)+.03*swing - .14*glide);
    piece('tail');
    ctx.restore();

    piece('body');
    ctx.restore();
  }

  function wing(far) {
    // When the wing swings out of the picture plane it foreshortens. The
    // shoulder, four primary feathers, and wrist then unfold independently.
    const hx=(far?-5:-26)+dx*.72, hy=(far?-159:-153)+dy*.7;
    const grip=max(0,tuck);
    const grabX=(far?71:76)+3.6*grip, grabY=(far?-126:-123)+3.65*grip;
    const reach=atan2(grabY-hy,grabX-hx);
    const wave=far?0:hero;
    const f=clamp(Math.max(wave,glide*(far?1.13:1)));
    const open=clamp((f-.44)/.555);
    const fan=open*open*(3-2*open);
    const flap=.095*sin(t*7.7) + .025*sin(t*15.4);
    const angle=mix(reach,Math.PI+(wave?.925:far?1.062+flap:.566+flap),f);
    const len=mix(hypot(grabX-hx,grabY-hy),wave?100:far?102:106,f)*(1-.42*sin(f*Math.PI));
    save(hx,hy,angle);
    ctx.scale(len/100,(far?.92:1)+f*(wave?0:.15)-.13*grip*(1-f));
    const id=fan===0?(far?'gripRear':'grip'):fan===1&&!wave?(far?'soarRear':'soar'):null;
    if(id) piece(id);
    else drawFeathers(far,wave,fan);
    ctx.restore();
  }

  function drawFeathers(far,wave,fan) {
    const wag=.295*sin(9.8*t)+.06*sin(5*t);
    const s=sin(wag),c=cos(wag),sx=sin(Math.PI+.925),cx=cos(Math.PI+.925);

    // All three poses use the same feather joints. The waving pose is drawn
    // with an upright wrist so only the outer feathers oscillate.
    function feather(commands,grip,flight,salute) {
      const p=new Path2D();
      let i=0;
      function point(){
        const x=grip[i], y=grip[i+1];
        let tx=flight[i], ty=flight[i+1];
        if(wave) {
          const initialY=salute[i+1], extension=clamp((-initialY-7)/40);
          const ax=salute[i]-12*extension, ay=initialY+.14*max(0,-initialY-40), weight=clamp((-ay-25)/25);
          const u=mix(ax,-69+(ax+69)*c-(ay+42)*s,weight);
          const v=mix(ay,-42+(ax+69)*s+(ay+42)*c,weight);
          tx=cx*u+sx*v; ty=-sx*u+cx*v;
        }
        i+=2;
        return [mix(x,tx,fan),mix(y,ty,fan)];
      }
      for(const op of commands){
        if(op==='M') p.moveTo(...point());
        if(op==='L') p.lineTo(...point());
        if(op==='Q') p.quadraticCurveTo(...point(),...point());
        if(op==='C') p.bezierCurveTo(...point(),...point(),...point());
        if(op==='Z') p.closePath();
      }
      return p;
    }
    const outline=feather('MCQCQQQQQQQCQCZ',[
      -6,-13, 8,-27,36,-7,62,-8, 77,-9,91,-14, 100,-17,107,-11,107,-4,
      108,0,103,-1, 104,4,100,5, 97,6,93,3, 92,8,87,7, 83,6,82,3,
      81,3,80,4, 79,5,78,5, 70,11,50,12,38,14, 21,19,5,15, -7,12,-16,-2,-6,-13
    ],[
      -6,-13, 8,-19,36,-14,62,-12, 86,-14,108,-22, 126,-29,133,-25,125,-18,
      117,-11,97,-9, 126,-10,119,-3, 113,4,92,3, 118,7,108,13, 101,18,80,12,
      97,23,85,24, 76,25,65,18, 54,20,48,17,38,17, 21,20,5,14, -7,11,-16,-2,-6,-13
    ],[
      -7,13, -22,17,-49,7,-58,-13, -66,-29,-79,-41, -92,-54,-83,-65,-73,-56,
      -68,-52,-65,-47, -80,-82,-67,-84, -59,-87,-56,-57, -49,-96,-39,-82, -35,-77,-43,-55,
      -26,-75,-25,-60, -26,-50,-38,-34, -35,-27,-25,-18,-13,-18, -1,-19,9,-10, 17,-3,10,12,-7,13
    ]);
    draw(outline,rival ? linear(0,-14,0,15,'#36456e','#132341','#0a1735') :
      far?'#80add2':linear(0,-14,0,15,CREAM,'#f4fcff','#bde3fd'));
    clip(outline);
    draw(feather('MCQQQLLLZ',[
      -14,-7, 8,16,24,6,31,5, 24,10,19,11, 37,11,46,3, 56,6,74,-14, 76,21,-6,28,-14,-7
    ],[
      -14,-7, 4,21,24,4,32,1, 24,9,19,11, 37,8,46,1, 53,5,73,-13, 75,29,-6,29,-14,-7
    ],[
      -12,13, -3,8,-4,-1,-21,-8, -16,-10,-14,-11, -34,-10,-42,-26, -48,-30,-58,-42, -24,-52,19,-19,16,14
    ]),rival?'#07122d':far?'#5985ab':SHADE);
    draw(feather('MQQQQQLLLLZ',[
      59,-11, 66,-7,57,-4, 60,0,67,-1, 64,2,56,3, 60,6,66,5, 62,10,52,13,
      86,20,117,16,117,-26,55,-24
    ],[
      62,-16, 72,-10,60,-6, 65,-3,74,-4, 71,-1,57,1, 59,6,72,5, 68,11,51,19,
      80,35,135,32,135,-30,73,-29
    ],[
      -67,-26, -62,-33,-53,-28, -56,-34,-59,-38, -52,-32,-49,-26, -48,-30,-49,-37, -43,-28,-36,-25,
      0,-55,-28,-105,-106,-99,-108,-27
    ]),far?INK:'#25466c');
    draw(feather('MQQQLQZ',[
      65,-11, 83,-10,95,-14, 103,-14,106,-6, 102,-10,96,-9, 78,-5, 70,-4,65,-11
    ],[
      68,-13, 86,-15,105,-20, 121,-26,125,-22, 117,-20,113,-17, 83,-8, 75,-7,68,-13
    ],[
      -64,-28, -72,-41,-81,-47, -89,-56,-81,-57, -81,-52,-77,-50, -66,-37, -63,-35,-64,-28
    ]),far?'#30557b':'#5986ac');
    draw(feather('MQQQQZ',[
      53,15, 64,13,73,4, 80,-2,96,-4, 85,1,91,8, 85,17,53,15
    ],[
      53,18, 65,13,76,11, 89,10,99,16, 89,16,81,15, 97,36,53,18
    ],[
      -35,-26, -37,-39,-37,-43, -30,-53,-21,-54, -24,-42,-27,-35, -30,-29,-35,-26
    ]),INK);
    line(feather('MQMQ',[
      103,1,101,-7,95,-7, 93,3,93,-1,89,-2
    ],[
      98,-9,91,-8,87,-8, 92,3,87,3,82,1
    ],[
      -65,-47,-63,-44,-63,-42, -56,-57,-56,-52,-56,-49
    ]),1.75);
    if(fan>.05) {
      ctx.save();
      ctx.globalAlpha*=fan;
      line(feather('MQMQ',[
        95,-10,101,-11,103,-7, 94,-4,99,-4,99,1
      ],[
        85,-5,96,-6,105,-5, 85,6,93,7,97,9
      ],[
        -69,-63,-73,-77,-67,-79, -47,-65,-43,-78,-40,-78
      ]),2.1,far?'#35587e':'#547da0');
      ctx.restore();
    }
    if(!far) {
      line('M9 -14 Q17 -15 25 -12',2.2,rival?'#7295c6':'#ffffff');
      if(rival) rival(ctx,'stripe');
    }
    ctx.restore();
    line(outline,far?2.45:3.15);
  }

  function scarfTails() {
    save(-24+dx,-173+dy);
    const breeze=t*7.7+.18*swing;
    function ribbon(front) {
      const length=(front?117:102)+8*effort+5*tuck+hero*5;
      function point(u,v) {
        const a=u*(front?7.8:8.7)-breeze-(front?0:1.75);
        const amp=front?7.5:6.4;
        const y=-u*((front?31:12)+6*tuck-19*glide)+u*amp*sin(a)+5*u*sin(2.5*u-breeze*.56) - (1-effort)*3*u;
        const half=7+u*(front?5:3)+u*1.7*cos(a);
        return [-u*length+v*(u*4.5*cos(a)-4), y+half*v];
      }
      function arc(p,a,b,height,count=18) {
        for(let i=0;i<=count;i++) {
          const u=mix(a,b,i/count);
          const [x,y]=point(u,typeof height==='function'?height(u):height);
          p.lineTo(x,y);
        }
      }
      function strip(a,b,top,bot,fill,n=16) {
        const p = new Path2D();
        arc(p,a,b,top,n);
        arc(p,b,a,bot,n);
        p.closePath();
        draw(p,fill);
      }
      const p=new Path2D();
      arc(p,0,1,-1);
      const notch=point(.918,.1);
      p.lineTo(notch[0],notch[1]);
      arc(p,1,0,1);
      p.closePath();
      draw(p,front?scarf.main:scarf.shade);
      clip(p);
      strip(0,1,u=>.23+.40*sin(7*u-breeze),1.2,front?scarf.shade:scarf.dark);
      strip(.08,1,-1,u=>-.78+.15*cos(9*u-breeze),front?scarf.light:scarf.main);
      strip(0,.35,-1,u=>.68-u*6,scarf.dark);
      strip(.77,.815,-1.2,1.2,front?'#ffde84':'#ffb960',5);
      strip(.84,.861,-1.2,1.2,front?'#fff5ba':'#ffd887',5);
      ctx.restore();
      line(p,3);
    }
    ribbon(false); ribbon(true);
    ctx.restore();
  }

  function necktie() {
    save(dx,dy);
    piece('tie');
    ctx.restore();
  }


  function cap() {
    // Moulded vintage shell with an ivory centre band, silver rim and vents.
    const shell='M-39 -206 C-53 -229 -38 -258 -9 -264 C17 -270 39 -256 48 -245 C52 -242 60 -244 61 -240 Q61 -236 41 -237 C14 -240 0 -231 -11 -216 Q-21 -199 -39 -206Z';
    draw(shell,linear(-25,-265,2,-205,helmet.light,[.32,helmet.main],[.72,helmet.shade],helmet.dark));
    clip(shell);
    draw('M-42 -224 Q-39 -239 -29 -242 C-37 -218 3 -253 33 -241 L55 -238 Q11 -252 -19 -216 Q-43 -192 -42 -224Z',helmet.main);
    draw('M-18 -265 C9 -266 21 -255 30 -228 L44 -229 C35 -256 16 -272 -6 -271Z',linear(0,-265,0,-227,CREAM,[.73,'#fff6d8'],'#afdfeb'));
    draw('M-3 -265 C18 -260 30 -247 35 -233 Q31 -248 19 -258 L2 -267Z','#ffffff');
    draw('M-43 -219 C-25 -207 -17 -235 18 -242 Q40 -246 64 -242 L64 -221 L-30 -192 L-47 -201Z',helmet.dark);
    draw('M-39 -211 Q-23 -210 -10 -226 C11 -245 41 -243 61 -241 C36 -241 25 -239 17 -237 Q0 -232 -10 -215 Q-31 -198 -39 -211Z',helmet.light);
    line('M-35 -240 Q-28 -253 -14 -257',4.4,helmet.gloss);
    line('M-31 -244 Q-27 -250 -20 -253',2.4,'#ffffff');
    oval(-7,-258,3.8,1.9,'#ffffff',0,INK,-.14);
    line('M39 -249 L42 -246',1.8,helmet.gloss);
    // Tapered rear vents.
    draw('M-40 -229 Q-37 -234 -24 -237 Q-26 -231 -35 -228 Q-41 -225 -40 -229Z M-39 -220 Q-37 -225 -26 -227 Q-30 -219 -39 -220Z',helmet.dark);
    draw('M-40 -231 Q-37 -236 -24 -239 Q-26 -233 -35 -230 Q-41 -227 -40 -231Z M-39 -222 Q-37 -227 -26 -229 Q-30 -221 -39 -222Z',INK);
    // Each unlock has its own enamel badge.
    save(-9,-243,-.16);
    switch(outfit) {
      case 1:
        draw('M0 -10 L3 -3 L10 -2 L5 3 L6 9 L0 6 L-7 9 L-5 2 L-10 -2 L-3 -3Z',CREAM,1.3,'#ea8410');
        break;
      case 2:
        draw('M0 9 C-17 -2 -7 -12 0 -5 C7 -12 17 -2 0 9Z',CREAM);
        draw('M0 5 C-9 -1 -4 -6 0 -2 C4 -6 9 -1 0 5Z',scarf.main);
        break;
      case 3:
        draw('M-11 5 Q-8 -3 -2 -6 Q4 -9 9 -3 C1 -6 -2 1 4 2 L12 1 Q8 6 -1 4 Q-5 3 -11 5Z',CREAM);
        line('M-8 8 Q-4 6 1 7',1.8,CREAM);
        break;
      case 4:
        draw('M-7 1 A7 7 0 0 1 7 1Z',CREAM);
        line('M-9 4 H9 M-4 7 H4 M0 -10 V-8 M-8 -7 L-6 -5 M8 -7 L6 -5 M-11 -1 L-9 0 M11 -1 L9 0',1.75,CREAM);
        break;
      case 5:
        draw('M-1 -9 H8 L2 -2 H8 L-5 10 L-2 2 H-9Z',scarf.main,1.4,CREAM);
        break;
      case 7:
        draw('M-11 -7 L-5 -2 L0 -10 L5 -2 L11 -7 L8 6 L-8 6Z','#ffcf1e',1.2,INK);
        line('M-7 9 H7',2,CREAM);
        dot(0,0,2.1,CREAM);
        break;
      case 6:
        dot(0,-6,3,null,2.25,'#ffc450');
        line('M0 -3 V8 M-5 -2 H5 M-8 2 Q-6 7 0 8 Q6 7 8 2',2.4,'#ffc450');
        draw('M-9 0 L-5 2 L-9 5Z M9 0 L5 2 L9 5Z','#ffc450');
        break;
      default:
        ctx.rotate(.16);
        draw('M-12 -3 L4 -6 L12 0 L7 2 L2 -2 L-7 1Z M-7 3 L1 0 L5 4 L-2 6Z M-2 8 L4 6 L7 9 L1 10Z',CREAM);
    }
    ctx.restore();
    ctx.restore();
    line(shell,3.8);
    dot(-21,-212,6.1,helmet.shade,2.1);
    dot(-21,-212,3.1,'#c7eafb',1.1);
    dot(-21.7,-212.8,1.15,'#ffffff');
  }

  function eye(far,blink) {
    save(far?45:21.9,far?-216.3:-213.7,far?.025:.095);
    const rx=far?10.3:12.45, ry=far?13.6:14.94;
    const squint=clamp(hurt*1.5);
    const close=max(blink,squint);
    const sy=1-close*.95;
    save(0,close*4.8);
    ctx.scale(rx/13,ry/16);
    ctx.scale(1,sy);
    if(close<.92) {
      piece('white');
      clip(white);
      const look=mix(2.85+.9*sin(t*.73)-1.4*happy,far?-1.35:.4,hero);
      const up=1.95-.75*sin(t*1.25)-1.4*glide-.9*hero;
      save(look,up);
      piece('iris');
      ctx.restore(); ctx.restore();
      line('M-13 2 C-14 -11 -5 -18 3 -15.8 Q10 -14.9 12 -8',2.97);
    }
    ctx.restore();
    if(close>.78) {
      line(hurt>.28?(far?'M9 -5 L-8 3 L9 5':'M-10 -5 L8 3 L-9 5'):'M-11 5 Q0 -3 10 5',3.3);
    }
    // Raised brows become lower and more purposeful when sprinting.
    const set=effort*(1-happy);
    save(far?-1:.5,-19.5-.85*happy+.5*set, far?-.08-.20*set:.08+.23*set);
    if(far) {
      draw('M-7 -1 Q-3 -5 3 -3 Q7 0 7 2 Q3 0 -4 1 Q-9 3 -7 -1Z',INK);
    } else {
      draw('M-10 -.4 Q-4 -6 6 -4 C12 -3 12 1 7 1 Q-2 -2 -10 3 Q-14 4 -10 -.4Z',INK);
    }
    ctx.restore();
    ctx.restore();
  }

  function bill() {
    const joy=happy*(1-hurt);
    // Expand the lower part of the pouch when grinning.
    save(0,-190);
    ctx.scale(1,1+.069*joy-.11*hurt);
    ctx.translate(0,190);
    piece('pouch');
    save(0,-194);
    ctx.scale(1,1+.43*joy-.48*hurt);
    ctx.translate(0,194);
    piece('mouth');
    ctx.restore();ctx.restore();

    piece('beak');
  }

  function head() {
    const tilt=-.113+.018*sin(t*2.6)+.011*sin(phase*2)-.044*glide+.039*tuck-.10*hurt-.031*happy;
    save(dx+.6*effort,dy-181,tilt);
    ctx.translate(0,176);
    if(rival) {
      rival(ctx,'expression',opts,piece);
      ctx.restore();
      return;
    }
    piece('head');
    if(outfit===7) {
      // The gold cup reward sits proud of the helmet.
      save(-5,-262,-.14+.025*sin(phase));
      draw('M-24 -25 L-9 -16 L0 -32 L10 -16 L24 -25 L19 -1 Q0 -5 -18 -1Z',linear(-19,0,24,0,'#ff9122','#ffec30','#fff287','#ffbb17','#ee6b18'),3.2);
      draw('M-20 -5 Q-1 -9 20 -5 L21 1 Q2 -2 -21 1Z','#ffdb1c',2.4);
      draw('M0 -22 L5 -15 L0 -10 L-5 -15Z','#ff3760',2);
      line('M-16 -3 L-6 -4',1.6,CREAM);
      for(const x of [-24,0,24]){
        const y=x?-25:-32;
        dot(x,y,4.2,'#ffbe13',2.35);
        dot(x-1,y-1,1.3,CREAM);
      }
      ctx.restore();
    }
    const cycle=t%7.21;
    const blink=opts.blink==null ? clamp(1.25-16*min(Math.abs(cycle-2.84),Math.abs(cycle-5.92),Math.abs(cycle-6.15))) : clamp(+opts.blink);
    eye(true,blink);
    eye(false,blink);
    oval(8,-191,7.9,3.7,'#ffd9b1',0,INK,.03);
    line('M4 -192 L3 -190 M9 -192 L8 -190 M14 -192 L13 -190',1.5,'#ff9666');
    save(25,0);ctx.scale(1-.055*tuck,1);ctx.translate(-25,0);
    bill();
    ctx.restore();
    ctx.restore();
  }

  function paintPiece(id) {
    if(rival && rival(ctx,id)) return;
    switch(id) {
      case 'frame': return frame();
      case 'grip': return drawFeathers(false,0,0);
      case 'gripRear': return drawFeathers(true,0,0);
      case 'soar': return drawFeathers(false,0,1);
      case 'soarRear': return drawFeathers(true,0,1);
      case 'white': return draw(white,linear(0,-16,0,14,'#badceb',[.42,'#ffffff'],CREAM),2.35);
      case 'spokes': {
        const spokes = detailed ? 18 : 12;
        const spokePath = new Path2D();
        for(let i=0;i<spokes;i++) {
          const a=i*TAU/spokes, b=a+(i%2?.82:-.82);
          spokePath.moveTo(4*cos(b),4*sin(b));
          spokePath.lineTo(35*cos(a),35*sin(a));
        }
        line(spokePath,detailed?1.18:1.55,'#244366');
        if(fine){
          ctx.translate(.28,-.35);
          line(spokePath,.43,'#a4def7');
          ctx.translate(-.28,.35);
        }
        break;
      }
      case 'tyre': {
        dot(0,0,37.05,null,9.9,INK);
        dot(0,0,37.7,null,5.6,linear(0,-42,0,42,'#425c81','#14274b','#071c36'));
        dot(0,0,35.86,null,3.8,CREAM);
        dot(0,0,33.8,null,1.3,'#77c3e7');
        if(detailed) {
          line('M-35 -19 A40 40 0 0 1 -10 -38.7 M-6 -39.5 Q-2 -40 3 -39.7',1.25,'#7396b7');
          line('M30.6 25 A39.6 39.6 0 0 1 4 39.3',1.6,'#253253');
          line('M-33.8 -4 A34 34 0 0 1 30 -16',1.2,'#d3efff');
        }
        dot(0,0,5.5,'#76a6c5',2);
        dot(0,0,3.5,'#d4f5ff',1.1);
        break;
      }
      case 'marks': {
        line('M0 -34 L0 -29.8',2.4);
        line('M0 -33 L0 -31',.9,'#a9cee7');
        [0,Math.PI].forEach(a=>{
          save(0,0,a);
          line('M16 -31.9 A35.5 35.5 0 0 1 25 -25.3',2.8,bike.main);
          line('M27 -23.2 L28.3 -21.7',2.8,bike.main);
          ctx.restore();
        });
        break;
      }
      case 'crank': {
        line('M0 0 L19.5 0',5.7);
        line('M0 0 L19.5 0',2.7,'#88aabe');
        if(detailed) line('M0 -.9 L18.7 -.9',1.1,'#e2fdff');
        dot(0,0,3,'#90bdcc',1.5);
        break;
      }
      case 'thighRear':
      case 'thigh': {
        const near=id==='thigh';
        draw('M-6 -10 C3 -15 25 -12 32 -7 Q35 -5 32 -3 L29 -2 C40 3 35 9 28 7 C32 12 23 14 15 13 C-11 13 -15 -3 -6 -10Z',near?'#94c9eb':'#729bbd',2.9);
        draw('M-6 -8 C6 -14 24 -10 31 -6 Q33 -5 27 -3 Q35 1 31 5 Q28 6 22 3 Q18 6 9 4 Q-3 2 -6 -8Z',near?CREAM:SHADE);
        break;
      }
      case 'footRear':
      case 'foot': {
        const near=id==='foot';
        draw('M-9 -1 H9 Q12 -1 11 2 L10 3 H-9 Q-13 1 -9 -1Z','#4384a8',2.2);
        if(detailed) line('M-6 1 H7',1,'#e2fdff');
        // Webbed, slightly upturned feet.
        draw('M-10 -10 Q-11 -7 -12 -6 C-16 -3 -14 -1 -10 -.8 C-6 -.4 3 -.9 8 -.3 Q19 .4 16 -4 Q22 -8 17 -10 Q13 -11 8 -8 Q11 -14 4 -11 L-2 -8 L-2 -11',near?'#ff8b18':'#c85716',2.4);
        draw('M-8 -9 Q-8 -7 -10 -5 Q-5 -3 13 -4 Q18 -6 17 -8 Q14 -10 6 -6 Q9 -10 5 -10 Q-3 -6 -5 -8Z',near?'#ffcb36':'#eb8b1e');
        line('M9 -4 Q13 -5 16 -4',1.3,'#a54b1a');
        break;
      }
      case 'ring': {
        dot(0,0,12.6,'#233c60',2.25);
        dot(0,0,10.4,null,2.2,'#85adc8');
        for(let i=0;i<5;i++){
          line('M0 0 L9 0',3.5,'#6a8fa8');
          if(detailed) dot(8.7,0,1.1,'#d9faff');
          ctx.rotate(TAU/5);
        }
        break;
      }
      case 'tail': {
        draw('M18 -3 C1 -9 -19 -15 -33 -28 Q-39 -33 -37 -24 Q-36 -18 -27 -11 C-34 -12 -39 -16 -43 -17 C-51 -19 -44 -8 -29 -3 Q-42 -1 -36 3 C-25 10 -3 9 10 8Z','#244366',3);
        draw('M-34 -25 Q-25 -9 -2 -5 L8 -5 Q-16 -12 -34 -25Z M-43 -14 Q-36 -6 -20 -6 Q-30 -8 -43 -14Z','#5981a3');
        draw('M-15 -13 Q-15 -9 -9 -7 Q-13 -6 -21 -7 Q-19 -3 -12 -2 Q-19 0 -25 0 Q-17 6 8 6 L17 -4Z',SHADE);
        break;
      }
      case 'body': {
        const torso='M-10 -190 C-12 -166 -40 -173 -60 -157 Q-70 -150 -80 -150 Q-86 -149 -75 -143 Q-79 -143 -82 -141 Q-78 -135 -67 -133 C-59 -111 -13 -108 8 -127 C24 -142 25 -161 24 -194Z';
        draw(torso,linear(0,-164,0,-108,CREAM,[.56,'#eefaff'],'#c2eaff'));
        clip(torso);
        draw('M-85 -157 Q-76 -142 -52 -144 Q-66 -141 -69 -142 Q-54 -134 -39 -137 Q-48 -133 -55 -133 Q-32 -123 -17 -133 Q-21 -135 -24 -143 L-15 -173 L25 -153 L23 -110 L-88 -99Z',SHADE);
        draw('M-66 -134 C-50 -114 -16 -122 -4 -138 Q-5 -156 19 -154 L25 -106 L-65 -103Z','#76add8');
        draw('M-5 -174 Q-15 -154 -47 -150 C-36 -171 -3 -158 -6 -185Z','#e7f7ff');
        ctx.restore();
        line(torso,3.55);
        line('M-69 -136 Q-61 -133 -56 -137',1.45,'#659fcf');
        break;
      }
      case 'tie': {
        draw('M-25 -183 Q-2 -182 25 -191 L29 -170 C17 -161 -2 -157 -15 -160 Q-30 -161 -28 -171Z',scarf.shade,3.1);
        draw('M-22 -180 L25 -187 L26 -177 Q3 -166 -6 -169 L1 -170 Q-8 -166 -19 -168Z',scarf.main);
        draw('M-9 -165 C5 -166 15 -170 19 -172 Q1 -162 -9 -165Z',scarf.light);
        draw('M-28 -182 C-19 -185 -11 -179 -14 -169 Q-14 -162 -22 -163 C-33 -164 -36 -179 -28 -182Z',scarf.main,2.95);
        draw('M-30 -174 Q-23 -168 -15 -174 Q-15 -165 -22 -165 Q-28 -165 -30 -174Z',scarf.shade);
        line('M-28 -178 Q-25 -181 -21 -179',1.95,scarf.light);
        break;
      }
      case 'iris': {
        oval(0,0,8.35,11.7,INK);
        oval(.15,3.75,6.8,6.85,'#1770a1');
        oval(.3,-.95,6.75,9.1,'#0c203c');
        dot(-3.1,-5.3,3.3,'#ffffff');
        dot(3.9,4.2,1.48,'#ecfbff');
        break;
      }
      case 'pouch': {
        const pouch='M27 -194 Q28 -191 37 -190 C69 -184 108 -181 144 -177 C119 -162 101 -144 79 -141 C58 -138 42 -149 35 -168 Q31 -179 27 -194Z';
        draw(pouch,linear(52,-193,77,-141,'#ffb117',[.56,'#ffa126'],[.82,'#fb6a20'],'#ed5022'));
        clip(pouch);
        draw('M29 -182 C49 -141 74 -142 106 -160 Q119 -172 135 -176 L91 -132 L41 -135Z','#f75b1c');
        draw('M36 -170 C56 -135 82 -145 96 -150 Q55 -130 36 -170Z','#ff8550');
        draw('M32 -186 C56 -166 93 -169 132 -176 Q99 -167 75 -153 Q47 -149 32 -186Z','#ffbd25');
        draw('M25 -191 Q41 -169 62 -169 Q39 -166 30 -181Z','#da4421');
        draw('M34 -182 Q42 -166 56 -159 Q41 -164 34 -182Z M40 -177 Q55 -163 69 -162 Q56 -159 40 -177Z','#ed7612');
        oval(88,-159,9,2.7,'#ffd957',0,INK,-.32);
        oval(100,-163.2,2.6,1.7,'#ffdd60',0,INK,-.34);
        ctx.restore();
        line(pouch,3.45);
        break;
      }
      case 'mouth': {
        draw(mouth,'#522139',1.9);
        clip(mouth);
        draw('M35 -180 C46 -185 58 -182 60 -177 Q70 -181 83 -174 L67 -166 L39 -168Z','#fc6870');
        line('M44 -181 Q51 -182 55 -179',1.6,'#ff9b88');
        ctx.restore();
        break;
      }
      case 'beak': {
        const upper='M24 -194 C34 -194 39 -200 45 -201 Q54 -203 66 -199 C93 -193 134 -193 143 -186 C149 -182 151 -174 145 -169 Q142 -167 140 -173 Q138 -177 134 -177 C97 -180 45 -179 25 -194Z';
        draw(upper,linear(62,-202,58,-178,'#fff583',[.40,'#ffda34'],[.76,'#ffb41c'],'#f88613'));
        clip(upper);
        draw('M34 -202 Q46 -197 49 -198 C65 -198 99 -186 145 -187 Q128 -195 52 -206Z','#fff48b');
        draw('M29 -194 Q43 -188 75 -186 Q105 -183 133 -182 Q144 -181 144 -171 L139 -167 L25 -179Z','#f39312');
        draw('M137 -190 Q152 -184 145 -170 Q147 -183 132 -183Z','#ffdd50');
        draw('M31 -194 Q37 -194 44 -199 Q40 -192 34 -192Z','#fff583');
        line('M65 -196 Q76 -193 103 -191 M109 -190.4 L114 -190',2.45,'#fff9af');
        oval(55,-196.4,4.3,1.8,'#a04b16',0,INK,.12);
        ctx.restore();
        line(upper,3.25);
        line('M21 -190 Q21 -196 28 -197',2.85);
        break;
      }
      case 'head': {
        const feathers='M-30 -221 C-25 -246 12 -266 44 -245 C65 -225 56 -195 38 -181 Q27 -171 7 -172 Q-9 -172 -19 -184 Q-24 -182 -33 -185 Q-38 -188 -32 -192 Q-48 -191 -47 -197 Q-47 -200 -39 -201 C-48 -203 -53 -211 -49 -213 Q-44 -210 -31 -213Z';
        draw(feathers,linear(-25,-206,48,-219,'#d7f0ff',[.37,CREAM],'#ffffff'));
        clip(feathers);
        draw('M-49 -219 Q-23 -210 -13 -224 L26 -252 L58 -240 Q25 -248 1 -223 Q-17 -206 -10 -190 Q-18 -201 -17 -208 Q-27 -199 -49 -207Z',SHADE);
        draw('M-49 -208 Q-33 -201 -20 -206 Q-25 -201 -34 -198 Q-25 -196 -16 -199 Q-21 -193 -26 -191 Q-17 -191 -11 -193 Q4 -179 31 -187 L51 -181 Q35 -167 -5 -166 L-54 -179Z','#91c9ef');
        draw('M-12 -187 Q3 -178 27 -186 Q22 -195 40 -193 Q45 -194 48 -186 L28 -170 L3 -167Z','#d4f0ff');
        ctx.restore();
        line(feathers,3.55);
        // A snug strap runs down the cheek with a red clasp under the chin.
        draw('M-25 -219 L-18 -219 Q-8 -184 10 -174 Q5 -170 -4 -174 Q-15 -180 -25 -219Z',INK);
        line('M-19 -208 Q-11 -180 4 -175',1.6,'#3f6b91');
        save(-8,-181,.85);
        draw('M-4 -4 H4 Q5 1 3 4 H-4Z',scarf.main,1.85);
        line('M-1 -2 L-2 2',1.2,scarf.light);
        ctx.restore();
        save(-21,-212,-.128);ctx.scale(1,.907);ctx.translate(21,212);cap(); ctx.restore();
        break;
      }
    }
  }

  if(base && !base.ready) prepareSheet(base);
  if(kit && !kit.ready) prepareSheet(kit);
  wheel(-72); wheel(72);
  crank(-1); leg(-1);
  wing(true);
  bicycle();
  scarfTails(); body();
  crank(1); leg(1);
  necktie(); head();
  wing(false);
  ctx.restore();
}
