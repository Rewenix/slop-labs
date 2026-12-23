// Original decorative sprites and interactive objects. Distances are in course units.
// Origins are ground center except for airborne pickups and gulls, centered on the sprite.
export const propBounds = {
  heart: [-26,-26,52,52], start: [-184,-368,368,372],
  fish: [-25,-21,50,42], shell: [-32,-34,64,64], crab: [-46,-64,92,68],
  box: [-41,-71,82,74], gull: [-52,-42,104,84], buoy: [-56,-39,112,42],
  finish: [-184,-368,368,372], boost: [-72,-30,144,34], palm: [-187,-481,374,490],
  bush: [-128,-121,256,136], lamp: [-45,-236,90,240], sign: [-57,-126,114,130],
  shack: [-263,-326,526,335], umbrella: [-107,-191,214,199], boat: [-111,-236,222,247],
  lighthouse: [-125,-427,250,438], flags: [-248,-88,496,96], fan: [-61,-107,138,113],
  pine: [-170,-371,340,380], rocks: [-126,-110,252,117]
};

const ink = '#102948', white = '#fffef4', cream = '#fff5c8', blue = '#adddf8';
const { PI, sin, cos, abs, sqrt } = Math;
const sprites = new Map();
const shapes = new Map();
const renderers = {
  fish, shell, heart, gull, crab, buoy, boost,
  palm, pine, bush, rocks, lighthouse, boat, lamp, flags, umbrella, fan, shack,
  box: () => stamp('box', propBounds.box, 2.5, crate),
  sign: (_, i) => stamp('sign' + i, propBounds.sign, 2, () => signBoard(i)),
  finish: t => arch(t, 'FINISH'),
  start: t => arch(t, 'START')
};
let g;

// The drawing routines below use local coordinates, and run synchronously on one context.
function at(x, y, angle, sx, sy, draw) {
  g.save();
  g.translate(x, y);
  if (angle) g.rotate(angle);
  if (sx !== 1 || sy !== 1) g.scale(sx, sy);
  draw();
  g.restore();
}
// String paths are fixed artwork. Varying coordinates use native paths or transforms.
function getShape(path) {
  if (typeof path !== 'string') return path;
  let shape = shapes.get(path);
  if (!shape) {
    shape = new Path2D(path);
    shapes.set(path, shape);
  }
  return shape;
}
function p(path, fill, line, width = 1) {
  const shape = getShape(path);
  if (fill) {g.fillStyle = fill; g.fill(shape);}
  if (line) {g.lineWidth = width; g.strokeStyle = line; g.stroke(shape);}
}
function ln(path, line, width) { p(path, null, line, width); }
function e(x, y, rx, ry, fill, line, width = 1, angle = 0) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, angle, 0, PI * 2);
  if (fill) {g.fillStyle = fill; g.fill();}
  if (line) {g.lineWidth = width; g.strokeStyle = line; g.stroke();}
}
function r(x, y, w, h, fill, line, width = 1, radius = 0) {
  if (!radius && !line) {
    g.fillStyle = fill;
    g.fillRect(x, y, w, h);
    return;
  }
  g.beginPath();
  g.roundRect(x, y, w, h, radius);
  if (fill) {g.fillStyle = fill; g.fill();}
  if (line) {g.lineWidth = width; g.strokeStyle = line; g.stroke();}
}
function grad(x1, y1, x2, y2, colors) {
  const brush = g.createLinearGradient(x1, y1, x2, y2);
  colors.forEach((v, i) => brush.addColorStop(i / (colors.length - 1), v));
  return brush;
}
function v(y1, y2, ...colors) { return grad(0, y1, 0, y2, colors); }
function h(x1, x2, ...colors) { return grad(x1, 0, x2, 0, colors); }
function random(seed) {
  let s = seed >>> 0;
  return () => {s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296;};
}
function star(x, y, size, color = white, twist = 0) {
  if (size < .01) return;
  at(x, y, twist, size, size, () =>
    p('M0 -1Q.1 -.12 .79 0Q.12 .11 0 1Q-.12 .11 -.79 0Q-.12 -.11 0 -1Z', color));
}
function clip(path, draw) {
  g.save();
  g.clip(getShape(path));
  draw();
  g.restore();
}
// High-detail scenery is painted once into a transparent backing canvas. Only moving
// details are drawn each frame. Keep cache keys bounded even during endless rides.
function stamp(key, bounds, density, draw) {
  if (typeof document === 'undefined') {draw(); return;}
  let surface = sprites.get(key);
  const [x, y, w, ht] = bounds;
  if (!surface) {
    surface = document.createElement('canvas');
    surface.width = Math.ceil(w * density);
    surface.height = Math.ceil(ht * density);
    const parent = g;
    const layer = surface.getContext('2d');
    if (!layer) {draw(); return;}
    g = layer;
    g.scale(surface.width / w, surface.height / ht);
    g.translate(-x, -y);
    g.lineJoin = g.lineCap = 'round';
    try { draw(); } finally { g = parent; }
    sprites.set(key, surface);
  }
  g.drawImage(surface, x, y, w, ht);
}
export function drawProp(ctx, type, time = 0, variant = 0) {
  if (!Object.hasOwn(renderers, type)) return;
  const previous = g;
  g = ctx;
  ctx.save();
  try {
    ctx.lineCap = ctx.lineJoin = 'round';
    renderers[type](time, Math.abs(variant | 0) % 3);
  } finally {
    ctx.restore();
    g = previous;
  }
}

function fishBody() {
  const silhouette = 'M-10 -2Q-13 -6 -20 -6Q-18 -1 -17 1Q-20 4 -20 9Q-14 8 -10 4Q-7 9 -3 9Q-3 13 3 14Q6 13 7 9Q15 8 20 -1Q14 -11 4 -10L0 -14Q-6 -14 -7 -7Q-9 -6 -10 -2Z';
  ln(silhouette, white, 5);
  p(silhouette, v(-14, 14, '#ffe83e', '#ffbc00', '#f77507'), ink, 2.45);
  // A dorsal fin and dark gold edges keep the contour legible over sunlit water.
  p('M-10 -1Q-7 -8 3 -9Q13 -10 19 -1Q11 10 0 8Q-8 7 -10 -1', v(-9, 8, '#fff65c','#ffd214','#ff9200'));
  p('M-9 2Q2 7 14 2Q8 10 -3 7Q-6 6 -9 2', '#fff581');
  p('M-10 -1Q-11 0 -10 4L-13 2L-15 2L-12 1L-14 -1Z', '#d8530a');
  ln('M-6 -4Q-3 -8 3 -7', '#fffeca', 2);
  e(6, -7, .85, .75, white);
  p('M1 -1C-5 -2 -5 1 -3 3Q0 3 1 -1Z', '#ff9b00', '#c65207', 1);
  ln('M7 -5Q4 -1 7 3', '#d0600b', 1.05);
  e(12, -2.35, 2.2, 2.35, ink);
  e(12.6, -3.2, .7, .7, white);
  ln('M14 1Q15 3 18 1', ink, 1.2);
}
function fish(t) {
  stamp('fish', propBounds.fish, 3.5, fishBody);
  const a = Math.pow(.5 + .5 * sin(5.1*t), 3);
  star(-4, -6, 2 + a*5, white, -.18 + a*.3);
  star(16, 8, 3.5 * (1-a), '#fffb9a', .18);
}
function shellBody() {
  const edge = 'M-19 4Q-29 1 -24 -8Q-25 -15 -18 -17Q-16 -23 -9 -22Q0 -30 9 -22Q16 -23 18 -17Q25 -15 24 -8Q29 1 19 5L10 15Q17 18 12 23L6 22Q0 27 -6 22L-12 23Q-17 18 -10 15Z';
  ln(edge, white, 6);
  p(edge, v(-24, 21, '#fff5d5', '#ff8b67', '#ce3366'), '#562450', 3.1);
  clip(edge, () => {for (let i = -3; i <= 3; i++) {
    const a = i * .274, dist = 44.6 - 1.4 * i*i;
    at(0, 19, a, .99 - .09 * abs(i), dist / 43, () => {
      p('M0 -1Q-5 -22 -6 -36C-5 -44 5 -44 6 -36Q5 -21 0 -1Z',
        v(-42, -4, '#fff8d8', i%2 ? '#ff9b72' : '#ffabb2', '#ec4372', '#ab356b'));
      p('M0 -4Q-4 -22 -5 -35Q-5 -38 -3 -39Q-3 -27 0 -4Z', '#be2c675b');
      p('M1 -9Q3 -27 1 -39Q5 -38 4 -32Q3 -22 1 -9Z', '#fff6db9c');
      e(-.6, -36, 1.6, 2.25, white);
    });
  }});
  ln(edge, '#562450', 3.1);
  ln('M-10 15L-6 18M10 15L6 18', '#792458', 1.8);
  e(0, 14, 8, 8, '#87294f');
  e(0, 13, 6.7, 6.7, v(7, 19, '#fff4b7', '#fffdec', '#bbccff'), '#ffcc78', 1);
  e(-2, 11, 2.4, 2.4, white);
  p('M-8 19Q0 24 8 19Q6 24 0 23Q-6 24 -8 19', '#ffc8a7');
}
function shell(t) {
  stamp('shell', propBounds.shell, 3, shellBody);
  const s = .5 + .5*sin(5*t);
  star(15, -16, 5+6*s, white, s*.24);
  star(-15, 7, 7-6*s, '#fffbe6', -.17);
  star(-5, 10, 4+s*2);
}

function claw(t) {
  // Two articulated fingers allow the pincer to snap without pulsing the whole arm.
  at(-4, 0, -.18 - .44*Math.pow(.5+.5*cos(t*8),4), 1, 1, () => {
    p('M-3 3Q-9 -6 -2 -12Q6 -8 6 -1L1 4Z',
      v(-11,3,'#ffb010','#ff3429','#cd1743'), ink, 2.5);
    ln('M-3 -7Q-4 -5 -3 -3', '#fff0c1', 1.7);
  });
  const a = 'M-6 7Q-11 0 -3 0L1 0Q-1 -9 5 -15Q14 -8 11 2Q9 11 1 11Q-4 11 -6 7Z';
  p(a, v(-14, 11, '#ffba22','#ff5321','#fa2331','#cc1350'), ink, 2.5);
  p('M-6 4Q2 8 10 2Q6 13 -4 8Z', '#d41541');
  ln('M5 -10Q8 -7 8 -4M8 0L8 1', '#fff6bc', 2.2);
}
function crabBody() {
  const shape = 'M-20 -17L-23 -26L-18 -24L-16 -31Q-5 -36 2 -35Q14 -35 18 -30L18 -24L23 -26L20 -17Q18 -6 0 -6Q-18 -6 -20 -17Z';
  p(shape, v(-32,-7,'#ff8b22','#ff3928','#ea183a'),ink,3);
  p('M-19 -18Q-1 -8 19 -18Q14 -7 0 -7Q-13 -7 -19 -18Z','#ffba58');
  p('M-4 -16Q0 -13 5 -16Q3 -10 -1 -11Q-4 -12 -4 -16',ink, ink, 1.25);
  p('M-1 -12Q2 -15 3 -13Q0 -10 -1 -12', '#ff8594');
  ln('M-4 -17L-5 -15M5 -17L6 -16',ink,1.3);
  for (const dir of [-1,1]) at(0,0,0,dir,1,() => {
    e(8,-29,8,9, white, ink, 2.1, -.1);
    e(5.4,-28.3,3.8,5.75, ink);
    e(6.6,-30.8,1.15,1.5,white);
    p('M1 -32Q9 -37 18 -40Q12 -34 1 -31Z', ink, ink, 2);
    ln('M14 -19L11 -18M17 -17L15 -16','#ffca72',1.7);
  });
}
function crab(t, i) {
  const w = t*8+i*2.08;
  for (let side of [-1,1]) at(0, 0, 0, side, 1, () => {
    for(let n=0;n<3;n++) at(9+n*3.4,-10-5*n,.19*sin(w*1.35+2*n+side),1,1,() => {
      p('M-4 -1Q6 -7 10 -4Q14 2 12 7Q9 2 6 1L0 3Z',
        v(-5,5,'#ff7b26','#eb1837'),ink,2.4);
      ln('M6 -2L8 -2', '#ffcc91',1.3);
    });
  });
  at(0, -1.3-.9*sin(w), 0, 1, 1, () => {
    for (let side of [-1,1]) at(0,0,0,side,1,()=>{
      const arm=-.1+.19*sin(w*.49+side);
      at(19,-22,arm,1,1,()=>{
        p('M0 2Q10 1 13 -11L6 -16Q5 -8 -4 -6Z','#ff5231',ink,2.3);
        at(10, -15, .16*sin(w*.66+side), 1,1,()=>claw(t+i+side*.22));
      });
    });
    stamp('crab', propBounds.crab, 2.5, crabBody);
  });
}
function crate() {
  const wood = '#632c2c', seam = '#a45126';
  p('M-35 -1L-35 -60L-30 -67H31L35 -60V-1Z',v(-67,0,'#ffd57d','#b74e1d'),ink,3);
  p('M-34 -61L-30 -65H29L33 -61Z','#ffe3a1');
  for (let k=0;k<4;k++) {
    const y = -58 + k*14;
    r(-32, y, 64, 13, v(y, y+14, '#ffb644', '#e57927', '#bd4620'), wood, 1.4);
    ln('M-31 '+(y+1)+'H31', '#ffda73', 1);
    at(0,y,0,k%2 ? 1 : -1,1,()=>{
      p('M-24 6Q-16 7 -10 4L8 3Q-8 5 -10 6Q-15 9 -24 6M4 10Q11 7 28 8L22 9Q14 9 4 10', '#b55024');
      e(13,5,4,1.15,seam, '#ffbc4c',.6);
    });
  }
  for(const s of [-1,1])at(0,0,0,s,1,()=>{
    p('M-34 -60H-25V-2H-34Z', h(-34,-24,'#ffdc7f','#ef913f','#b04b22'),wood,1.6);
    ln('M-33 -55V-7M-31 -46V-36', '#ffe8a6', .8);
    p('M-24 -53H-12L-24 -40ZM-24 -9V-21L-10 -9Z','#ffb24c',wood,1.35);
    ln('M-23 -44L-15 -51M-22 -18L-14 -11','#ffdb81',1.2);
  });
  r(-34,-60,68,8, v(-60,-52,'#ffe286','#f69031'),wood,1.5);
  ln('M-32 -58H31','#fff1b7',1.2);
  r(-35,-11,70,10, v(-10,-2,'#ffca82','#b5551d'),wood,1.3);
  r(-33,-9,66,6,'#eb2e26');
  for(let n=-24;n<25;n+=12) at(n,-9,0,1,1,()=>p('M0 0H6L2 6H-4Z', cream));
  for (let x of [-30,30]) for(let y of [-56,-6]) {
    e(x,y,2.4,2.4,'#627e8e',ink,.9);
    e(x-.6,y-.7,.9,.9,white);
  }
  // White shipping stencil.
  at(0,-31,-.3,1,1,()=>{
    const stencil = 'M-7 0L-18 -8Q-21 0 -18 8Z M-9 0Q-2 -9 4 -8L0 -12Q8 -12 11 -7Q17 -4 19 0Q15 6 9 7L4 11L4 8Q-4 8 -9 0Z';
    at(.5,1.9,0,1,1,()=>p(stencil,wood,wood,2.7));
    p(stencil,white,white,1.2);
    e(12,-1.3,1.65,1.65,wood);
    ln('M7 -5Q4 -1 7 4',wood,1.6);
  });
  ln('M-18 -15H-11M-8 -15H3M-8 -47H-1',cream,1.6);
}
function gullWing(far) {
  const path = 'M-5 2Q-8 -13 4 -24Q15 -32 31 -32Q32 -29 25 -25Q31 -24 23 -20Q24 -17 18 -16Q18 -12 11 -11Q11 2 4 5Q-3 7 -5 2Z';
  p(path, far ? '#7394ac' : v(-32, 3,'#e1f1f8','#adc7e2','#7199bf'), ink, 2.8);
  p('M7 -24Q15 -30 30 -31L23 -25H26L20 -21L13 -20Z', ink);
  if (!far) {
    p('M-4 -4Q-4 -18 9 -25L15 -24Q14 -19 6 -18L9 -16Q5 -12 3 -7Z',white);
    ln('M4 -5L8 -10M9 -14L13 -17','#46668d',1.4);
  }
}
function gull(t, i) {
  const a = sin(t*11+i*2);
  at(0,0,0,1,1,()=>{
    at(-2,0,-.025 + a*.88, .75,.82, ()=>gullWing(true));
    // Trailing webbed feet and black-tipped tail.
    p('M9 10Q24 17 31 16L35 11L41 17Q35 23 25 20L6 15', '#ffa50c',ink,2);
    p('M21 5Q38 -3 44 1L39 4L45 6Q36 12 23 11Z', blue, ink, 2.4);
    const body = 'M-34 2Q-36 -14 -24 -15L-28 -20Q-21 -20 -17 -16L-15 -19Q-10 -17 -9 -12Q-5 -5 5 -6Q23 -5 28 8Q21 20 1 20Q-25 20 -34 2Z';
    p(body, v(-15,20,white,white,'#c9e6f4'), ink, 2.8);
    p('M-20 11Q1 19 20 7L23 10Q15 19 -2 18Q-14 17 -20 11Z', '#8eb8d4');
    e(-24,-4,5.8,6.6,white,ink,1.8);
    e(-26,-3,2.65,4.1,ink);
    ln('M-31 -5L-18 -12',ink,3.5);
    p('M-29 1L-22 8L-26 13L-48 12Q-48 4 -39 3Z',v(1,13,'#fff63f','#ff8d0b'),ink,2.4);
    ln('M-45 10L-27 8',ink,1.3);
    ln('M-42 6L-36 5','#fff5a8',1.6);
    e(-17,5,4,1.8,'#ffad88');
    at(1,2,.53+a*.93, .95,.86,()=>gullWing(false));
  });
}
function buoyBody() {
  e(0,-15,51,14, '#ad3a49', ink, 2.5);
  p('M-51 -20L-50 -11C-47 3 47 3 50 -11L51 -20Z',
    h(-50,50,'#c02741','#fb321f','#cb1738','#8e2043'), ink, 2.8);
  p('M-37 -11L-20 -8L-18 -3L-35 -6ZM37 -11L20 -8L18 -3L35 -6Z',blue);
  e(0,-20,51,14, v(-34,-6,'#ffab34','#f32d37','#c41252'),ink,2.7);
  for(const side of [-1,1])at(0,0,0,side,1,()=>{
    p('M16 -31L32 -30L40 -27L23 -23ZM20 -14L39 -15L36 -11L18 -8Z', white);
    ln('M35 -28Q44 -26 46 -23M9 -31H13','#ffe3b7',2);
  });
  e(0,-19,36,8.5,v(-28,-11,'#167d95','#04aeb5','#4de3d5'),ink,2.1);
  ln('M-35 -16Q0 -7 34 -16','#ffefa0',1.6);
}
function buoy(t) {
  stamp('buoy', propBounds.buoy, 2.5, buoyBody);
  for (let x=-1; x<=1; x++) at(x*18, -.95*sin(t*9+x), 0,1,1,()=>{
    p('M-7 -16L0 -23L7 -16L7 -20L0 -27L-7 -20Z', '#ffffb4',ink,1);
  });
  star(-36,-28,4+2*sin(6*t));
  star(41,-17,3-2*sin(6*t));
}
function boostBody() {
  p('M-65 -1L-58 -15Q-57 -18 -54 -18H54Q57 -18 58 -15L65 -1Z',
    v(-18,-1,'#73ffe9','#0bcabe','#006180'),ink,2.6);
  p('M-58 -3L-53 -14H53L57 -3Z',h(-58,57,'#006582','#16426a','#143856','#006582'));
  ln('M-53 -16H54M-55 -4H55','#94ffff',1.4);
  for(const side of [-1,1])at(0,0,0,side,1,()=>{
    p('M48 -14L53 -4H57L52 -14Z','#18d0c0');
    ln('M54 -13L58 -6',white,1.1);
  });
}
function boost(t) {
  stamp('boost',propBounds.boost,2,boostBody);
  for(let i=-2; i<=2; i++) {
    const a=.5+.5*sin(t*15-i*1.4);
    at(i*18+1.6*a, -10-a,0,1,1,()=>{
      p('M-9 -7H2L9 0L2 7H-9L-2 0Z', a>.52?'#fff439':'#ffb006',ink,1.5);
      ln('M-5 -6H1L6 -1',a>.45?white:'#fff48a',1.4);
    });
  }
  star(48,-14,2+2*sin(t*9));
  star(-42,-17,2-2*sin(t*9));
}

// Trackside signs and the inflatable finish arch.
function signBoard(kind) {
  const edge = '#5c3532';
  r(-10, -85, 20, 85, h(-10,10,'#ffc471','#ce6a30','#863e29'),edge,2,2);
  r(-8,-72,4,70,'#ffd381');
  p('M-8 -72H8V-22L-8 -34ZM7 -16V-2H3Z','#88452d');
  ln('M0 -24L1 -10M-3 -8V-6','#aa5223',1.8);
  const a = 'M-6 -118Q0 -124 6 -118L44 -81Q50 -74 44 -68L6 -30Q0 -24 -6 -30L-44 -68Q-50 -74 -44 -81Z';
  at(0,4,0,1,1,()=>p(a,'#9b5032',ink,3));
  p(a, v(-122,-28,'#fffa7f','#ffca10','#ff8d0b'), ink,3.8);
  ln('M-42 -76L-2 -116Q0 -119 5 -114L43 -76', '#fff6b8', 2.8);
  ln('M-39 -69L-2 -32Q0 -30 5 -35L39 -69', '#e16515',1.8);
  if (kind === 1) {
    p('M-8 -92Q-10 -102 0 -102Q10 -102 8 -92L5 -70Q0 -66 -5 -70Z',ink);
    e(0,-57,6,6,ink);
  } else if (kind === 2) {
    for(let x of [-10,10])at(x,-75,0,1,1,()=>{
      p('M-14 -15H-1L14 0L-1 15H-14L1 0Z',ink);
    });
  } else {
    p('M-25 -58H-1L-1 -69Q-14 -59 -25 -58Z',ink);
    p('M1 -94H21V-74L14 -81Q0 -65 -21 -68Q-1 -71 8 -87Z',ink,ink,1.8);
    ln('M8 -60H23',ink,3);
  }
  for (const x of [-37,37]) {
    e(x,-74,2.4,2.4,'#748ca5',ink,1);
    e(x-.4,-75,.9,.9,white);
  }
}
function checkers(x, y, cols, rows, width) {
  r(x, y, cols*width, rows*width, white);
  for (let row=0; row<rows; row++)for (let col=row%2;col<cols;col+=2)
    r(x+col*width-.1, y+row*width-.1, width+.2, width+.2, ink);
}
const racingAlphabet = {
  F:[28,'M0 0H28V8H10V14H25V22H10V36H0Z'],
  I:[11,'M0 0H11V36H0Z'],
  N:[31,'M0 0H11L21 18V0H31V36H20L10 17V36H0Z'],
  S:[30,'M29 0H6L0 6V16L6 22H19V27H1V36H24L30 30V20L24 14H11V9H29Z'],
  H:[31,'M0 0H11V14H20V0H31V36H20V22H11V36H0Z'],
  T:[29,'M0 0H29V9H20V36H9V9H0Z'],
  A:[32,'M0 36L9 0H23L32 36H21L20 30H12L10 36ZM14 22H18L16 10Z'],
  R:[31,'M0 0H24L30 6V17L24 22L31 36H19L13 24H11V36H0ZM11 8V16H19V8Z']
};
function raceWord(word) {
  let total = -5;
  for (const ch of word) total += racingAlphabet[ch][0]+5;
  at(-total/2+3.3,-278,0,1,1,()=>{
    g.transform(1,0,-.18,1,0,0);
    for(const pass of [0,1,2]) {
      g.save();
      const depth = pass===0?4:pass===1?1.6:0;
      g.translate(0,depth);
      for(const ch of word) {
        const [width,d] = racingAlphabet[ch];
        if(pass===0)p(d,ink,ink,6);
        if(pass===1)p(d,'#f28a25',ink,3.9);
        if(pass===2)p(d,v(0,36,white,'#ffef9a','#ffca32'));
        g.translate(width+5,0);
      }
      g.restore();
    }
  });
}
function archFrame(word) {
  for(const side of [-1,1]) at(0,0,0,side,1,()=>{
    // Shadowed foot and glossy red inflatable pillars.
    r(114,-282,34,275,h(114,148,'#8d1e4a','#fc2337','#ff7042','#db123d'),ink,3.5,10);
    for(let k=0;k<4;k++)at(116,-68-k*47,0,1,1,()=>{
      p('M0 0L30 17V38L0 21Z',h(0,30,'#7faccd','#f1f7f2','#fffad5','#f8bd99'));
    });
    r(139,-207,3,179,'#fff8dd68',null,1,2);
    r(117,-211,5,183,'#4e164438',null,1,2);
    r(113,-244,36,45,'#561a4155',null,1,3);
    r(111,-219,40,9,v(-219,-210,'#ffcf60','#f2812c'),ink,2.5,3);
    r(113,-32,37,8,v(-32,-24,'#609cbc','#315a86'),ink,2.6,3);
    p('M110 -22Q111 -26 116 -26H148Q152 -26 153 -22L158 -3H105Z',
      h(105,158,'#24466b','#4a89a0','#86bfd5','#467da0'),ink,3);
    r(103,-9,57,9,'#274669',ink,3,2);
    ln('M146 -20L149 -13','#e0f6ff',3);
    for(let x of [115,143])e(x,-15,2.75,2.75,'#336e87',ink,1.5);
    // Pennant mast.
    r(137,-341,5,68,'#ffe395',ink,2,2);
    e(139.5,-341,5.5,5.5,'#ffbf2b',ink,2.2);
    e(141,-343,2,2,white);
    p('M136 -336Q119 -342 106 -337Q90 -332 77 -338L89 -324L77 -315Q92 -308 107 -314Q121 -320 136 -312Z',
      h(77,136,'#df173b','#ff5337','#c91438','#ff5330'),ink,2.3);
    ln('M132 -332Q117 -337 107 -332Q94 -327 88 -331', '#ffb55d',2.4);
    star(115,-324,8,white,.25);
  });
  // Rounded checker board with a ribbon that overlaps on the face.
  r(-155,-295,310,78,v(-295,-217,'#1a4c80','#163055'),ink,4,11);
  for(const side of [-1,1])at(0,0,0,side,1,()=>{
    checkers(96,-289,5,6,10.6);
    r(96,-285,53,60,v(-285,-225,'#76eaff00','#21337138'));
    ln('M103 -292H143Q151 -292 152 -285', '#c4eff1',2);
  });
  p('M-117 -298Q0 -313 117 -298L108 -261L117 -228Q0 -210 -117 -228L-108 -261Z',
    '#942245',ink,3.6);
  p('M-117 -302Q0 -318 117 -302L105 -263L117 -234Q0 -216 -117 -234L-105 -263Z',
    v(-303,-225,'#ff6040','#f82536','#d51a41'),ink,3.6);
  ln('M-108 -297Q0 -311 108 -297M-109 -238Q0 -223 109 -238','#ffec95',3);
  ln('M-107 -296Q0 -309 107 -296','#fff7cc',1.2);
  raceWord(word);
}
function arch(t, word) {
  stamp(word,propBounds.finish,1.6,()=>archFrame(word));
  const confetti = ['#fc2946','#ffe02f','#00e5c4','#ff83b3',white];
  for(let k=1; k<=31; k++) {
    const x = ((k*49.7+k*k*7.9)%244)-122;
    const age = (k*.7071 + k*k*.314 + t*(.39+.059*(k%4)))%1;
    const y = -216 + age*177 - 29*sin(PI*age);
    const size = Math.min(1, age*7)*(1-age**4);
    at(x+24*sin(k+age*7)*age,y,1.6*k+5*age, size, size*(.22+abs(cos(8*age+k))*.78),
      ()=> r(-3,-5,6,10,confetti[k%5], '#50364c87',1,1));
  }
  star(102,-291,5+5*sin(5*t));
  star(-99,-235,5-5*sin(5*t));
}

function heart(t) {
  stamp('heart',propBounds.heart,3.5,()=>{
    const shape='M0 19C-9 12 -23 2 -20 -10C-18 -19 -6 -21 0 -12C8 -21 19 -18 20 -9C22 3 10 12 0 19Z';
    ln(shape,white,5.6);
    p(shape, v(-18,20,'#ff8366','#ff3038','#e71233','#b01044'),ink,2.7);
    p('M-16 -9C-12 -20 1 -9 0 -6Q9 -19 16 -9C17 -4 10 -3 3 -2Q-8 -1 -16 -9Z','#ff666155');
    ln('M-15 -7Q-14 -12 -9 -12','#fff5ca',3);
    e(-5,-10.5,1.3,1.3,'#ffcb94');
    ln('M8 8Q16 1 16 -6','#ff7369',1.8);
  });
  const a = .5+.5*sin(t*5);
  star(11,-12,3+6*a,white,-.25+a*.22);
  star(-13,10,5-4*a,'#fff797',.15);
}

// Scenic layers. Clusters of short, broken strokes put the trees and rocks between
// the painted distance and the sharper outlines in the playable foreground.
const foliageInk = '#10545a';
function palmTrunk() {
  const silhouette = 'M-34 2Q-22 -19 -22 -76C-20 -172 -55 -224 -10 -334L5 -352L19 -329C-29 -210 13 -150 18 -78Q20 -25 32 2Z';
  p(silhouette, v(-334,0,'#61404b','#b86637','#a2604b','#664253'), '#373759', 3.2);
  clip(silhouette,()=>{
    const rng=random(803);
    const center = y => -17 + 20*(1-y)**3 + 17*y*y - 8*sin(5*y);
    for(let i=0; i<17; i++){
      const y=-339+i*21, u=i/16, x=center(u);
      const w = 18 + 7*u;
      at(x,y,-.17*cos(u*6)-.04+rng()*.18,w/20,1,()=>{
        p('M-42 2Q-22 -8 -2 0L8 0L13 2L22 -2L43 -5V18L17 23Q12 25 1 24L-7 25L-19 21L-45 19Z',
          h(-20,25,'#ffc471','#e29042','#a45738','#724252','#906054'), '#74384b',1.8);
        p('M-29 4L-14 2L-2 1L8 3L24 -1V5L14 10L8 7L2 12L-14 7L-29 6Z','#68395087');
        p('M-27 4L-20 8L-11 9L-4 11L-13 12L-10 15L-15 17L-23 13Z','#ffe195a8');
        p('M-41 19Q-20 16 -8 19L-5 18L1 22Q14 23 25 16L45 18V23L9 28L-9 24Z','#653747');
        for(let j=0;j<16;j++){
          const dx=rng()*40-20, dy=4+rng()*16;
          e(dx,dy,.7+rng()*3,.4+rng()*1.25,rng()>.57?'#5229486b':'#ffd9878e',null,1,rng()*.55-.3);
        }
      });
    }
    p('M-28 -332L14 -358L30 -304Q-7 -270 -6 -233L-19 -258L-16 -224L-30 -247Z','#4023418f');
    p('M4 13Q7 -63 1 -115L27 -64L42 11Z','#1b2a5b6b');
    p('M15 -72L17 -59L16 -45L22 -37L27 0L42 -2L25 -105Z','#a0d4c579');
    p('M-38 0Q-26 -45 -19 -101L-24 -182Q-13 -141 -18 -68L-14 -56L-20 -25Z','#ffde9685');
  });
  p('M-24 -306Q-27 -324 -27 -335Q-21 -332 -12 -317L-13 -345L1 -323L13 -337L16 -323L27 -331L13 -309Z',
    '#976137','#4e403b',1.4);
}
const palms = [
  ['#13495a','#147556','#2c9c4a','#b8d234','#fff777'],
  ['#12544d','#0f8461','#34b055','#92d737','#e5fc6c'],
  ['#104651','#0d6457','#148856','#57ab48','#aed956'],
  ['#14464c','#1d7957','#72b439','#d1d93c','#fff580']
];
function frond(x, y, tipX, tipY, ctrlX, ctrlY, width, tint, n, seed) {
  const colors = palms[tint];
  const a = abs(tipX)+abs(ctrlX)<5 ? 1 : Math.sign(ctrlX+tipX) || 1;
  at(x,y,0,a,1,()=>{
    const rng=random(seed*963);
    tipX*=a; ctrlX*=a;
    n = Math.round(n*1.33);
    const loc = (t,dy=0) => {
      const px=2*t*(1-t)*ctrlX+t*t*tipX;
      const py=2*t*(1-t)*ctrlY+t*t*tipY;
      const dx=(1-2*t)*ctrlX+t*tipX;
      const dt=(1-2*t)*ctrlY+t*tipY;
      const l=sqrt(dx*dx+dt*dt)||1;
      return [px-dy*dt/l,py+dy*dx/l];
    };
    const spine = 'M0 0Q'+ctrlX+' '+ctrlY+' '+tipX+' '+tipY;
    ln(spine,colors[0],3.7);
    for (let side of [1,-1]) {
      const path=new Path2D();
      path.moveTo(0,0);
      for(let j=1;j<=n;j++){
        const t=j/n;
        const w=width*side*Math.pow(sin(PI*t),.8)*(side===1?1.18:.82);
        path.lineTo(...loc(t,w*(.46+.15*rng())));
      }
      path.quadraticCurveTo(ctrlX,ctrlY,0,0);
      path.closePath();
      p(path,colors[side>0?0:1]);
      for (let j=n-1;j>=0;j--) {
        const t=(j+.2)/n;
        const part = Math.pow(sin(PI*t),.74);
        const slant= (.08+.13*part)*(.71+.6*rng());
        const a=t-.51/n, b=t+.9/n;
        const w=width*side*part*(side>0?1.3:.88);
        const base=loc(Math.max(0,a));
        const start=loc(Math.min(1,b));
        const control=loc(t+slant*.46,w*.52);
        const tip=loc(Math.min(1.045,t+slant),w*(.77+.53*rng()));
        const end=loc(t+slant*.8,w*.60);
        const cp=loc(t+slant*.5+.7/n,w*.35);
        const leaflet=new Path2D();
        leaflet.moveTo(...base);
        leaflet.quadraticCurveTo(...control,...tip);
        leaflet.bezierCurveTo(...end,...cp,...start); leaflet.closePath();
        const c = side>0 ? (rng()<.35?0:1) : (rng()<.55?2:1);
        p(leaflet,grad(...base,...tip,[colors[c],colors[c+1],colors[Math.min(4,c+2)]]),colors[0]+'92',.63);
        if (rng() < (side>0?.48:.73)) {
          const streak = new Path2D();
          streak.moveTo(...loc(t,w*.09));
          streak.quadraticCurveTo(...control,...tip);
          ln(streak,colors[Math.min(4,c+2)]+'a9',1.7);
        }
      }
    }
    ln(spine,colors[0],1.7);
    const line=new Path2D();
    line.moveTo(0,-1);
    line.quadraticCurveTo(ctrlX,ctrlY-1,tipX,tipY);
    ln(line,colors[3],1.8);
  });
}
function palmBack() {
  frond(0,0,22,-115,40,-81,19,1,13,1);
  frond(0,0,-94,-84,-41,-117,21,0,13,2);
  frond(0,0,-36,-82,-36,-82,15,2,9,7);
  frond(0,0,114,-72,53,-124,24,1,14,3);
  frond(0,0,-147,15,-94,-98,27,2,16,4);
  frond(0,0,135,13,82,-93,27,0,16,5);
  frond(0,0,-60,107,-83,3,28,2,13,6);
  frond(0,0,72,88,77,-5,24,2,14,8);
}
function palmFront() {
  frond(0,0,-159,57,-113,-49,29,1,16,11);
  frond(0,0,137,69,100,-62,31,0,16,12);
  frond(0,0,-32,102,-44,7,23,2,13,13);
  for (const [x,y,a] of [[11,10,-.3],[-13,11,.34],[1,20,.05]])at(x,y,a,1,1,()=>{
    e(0,0,9,13,grad(-6,-9,4,10,['#ffd253','#ee871e','#9e4c24','#693c2c']),'#553635',1.7);
    ln('M-5 -3Q-4 -9 1 -10','#fff68a',1.7);
    e(2,8,2,1.3,'#562a2e');
  });
  frond(0,0,-104,-41,-36,-54,23,3,11,14);
  frond(0,0,102,-31,39,-60,24,1,11,15);
  frond(0,0,49,85,46,-7,22,1,11,16);
}
function palm(t,i) {
  const phase = i*2.7 + t*.94;
  const dx = i===1 ? -1 : 1;
  at(0,0,.009*sin(phase),dx,1,()=>{
    stamp('palmTrunk',[-43,-366,86,375],1.65,palmTrunk);
    at(0,-339,.024*sin(phase+.3),1,1,()=>{
      stamp('palmBack',[-170,-140,340,270],1.65,palmBack);
    });
    at(0,-339,.034*sin(phase+1.1),1,1,()=>{
      stamp('palmFront',[-184,-78,356,210],1.65,palmFront);
    });
  });
}

// Oleander, hibiscus and daisies. Each cluster has a darker row of foliage below
// the sunlit tips so the flower heads stay readable against the sparkling water.
const leafTones = [
  ['#103b53','#105753','#18814f','#4aa341','#9fcd35','#e9ed4b'],
  ['#133447','#164952','#0c7667','#109654','#6cba3c','#e7e953'],
  ['#183653','#183e5c','#075661','#0b7966','#2b9c68','#85c446']
];
const petalTones = [
  ['#92194c','#eb2f69','#fa5880','#ff89a3','#ffd9be'],
  ['#9e2647','#ef3827','#ff7141','#ffb332','#ffeec0'],
  ['#434972','#a89bde','#d1d9fa','#fff5dc','#fffbe1']
];
function spearLeaf(x,y,a,s,width,tone,light) {
  const colors=leafTones[tone];
  at(x,y,a,width,s,()=>{
    p('M0 0Q-10 -12 1 -29Q10 -17 0 0',colors[light],colors[Math.max(0,light-2)],.65);
    p('M0 0Q-9 -12 1 -29Q-3 -18 0 0', colors[light+1]);
    p('M0 0Q-1 -13 1 -22L1 -14Z',colors[Math.max(0,light-1)]);
    if(light>=3)ln('M-3 -13Q-3 -19 0 -25','#fff8ab9c',.85);
  });
}
function leafBranch(x, y, angle, scale, rng, palette, light) {
  at(x,y,angle,scale,scale,()=>{
    p('M-2 2Q3 -19 -1 -43Q5 -31 2 2Z','#594328',foliageInk,1.3);
    for(let i=0;i<8;i++){
      const side=i%2===0?-1:1;
      const tilt=(.48+rng()*.82)*(1-i*.05);
      const value=Math.min(4,light+(i>3?1:0)+(rng()>.72?1:0));
      spearLeaf(0,-i*5.2,side*tilt,.48+rng()*.58,.97+rng()*.34,palette,value);
    }
    spearLeaf(0,-40,.12,.76,.93,palette,4);
  });
}
function bloom(x,y,angle,size,kind,lit=1) {
  const colors=petalTones[kind], n=kind===2 ? 9 : 5;
  at(x,y,angle,size,size*.84,()=>{
    for(let i=0;i<n;i++) at(0,0,i*(PI*2/n),kind===2?.65:1,1+.12*sin(2*i+1),()=>{
      p('M0 1C-11 -7 -8 -17 -1 -13C3 -18 12 -11 0 1',colors[2+lit],colors[lit],.86);
      p('M0 1Q-9 -7 -4 -12Q-5 -9 0 -5L-1 -10L2 -7L6 -11Q4 -4 0 1Z',colors[1+lit]);
      p('M-5 -9Q-6 -15 -1 -12L-2 -10L2 -12L1 -10Z',colors[4]);
    });
    e(0,0,kind===2?4:3,kind===2?4:3,'#c34721');
    e(-.6,-.6,kind===2?3.5:2,kind===2?3.5:2,'#ffb410');
    e(-1,-1,1.4,1.4,'#ffff94');
    if(kind===1) {
      ln('M0 0L3 -5M0 0L6 -3M0 0V-4','#ffcb2f',1.25);
      for(const [x,y] of [[3,-5],[6,-3],[0,-4]])e(x,y,.99,.99,'#fff686');
    }
  });
}
function shrub(i) {
  const rng=random(210+i*200);
  const color=i===0?0:1;
  p('M-110 0Q-114 -27 -97 -34Q-98 -59 -71 -61Q-67 -86 -31 -79Q8 -98 33 -74Q69 -82 75 -56Q97 -54 93 -33Q119 -26 112 0Z',
    v(-85,0,'#1c784b','#064f50','#153352'), '#114257',2);
  // Sap-green foliage at the sunlit crown.
  const positions=[[-70,-10,-.82,1],[-69,-23,-.43,1.05],[-44,-39,-.66,1.1],
    [-24,-41,-.24,1.15],[-2,-50,.15,1],[9,-45,.47,1.1],[33,-30,.6,1.15],
    [59,-22,.21,.97],[63,-25,.88,1],[76,-8,1,.75]];
  for(let [x,y,a,s] of positions)
    leafBranch(x,y,a+.18*rng()-.09,s,rng,color,2);
  for(let k=0;k<16;k++){
    const x=-84+11*k;
    const dy = -10-19*(1-abs(x)/87)*rng();
    leafBranch(x,dy,x/137+rng()*1.08-.54,.55+rng()*.52,rng,(k+i)%3,1);
  }
  for(const [x,y,n] of [[-76,-48,4],[-44,-73,5],[2,-84,5],[44,-64,6],[82,-27,4],[-7,-43,3],[-66,-22,2],[36,-26,2]]) {
    for(let j=0;j<n;j++){
      const angle = j*2*PI/n+rng()*.4;
      const radius = j===n-1 ? 0 : (9+rng()*9);
      const scale = (i===1?.92:i===2?.69:.79)*(j===n-1?1.27:.66+rng()*.5);
      bloom(x+radius*cos(angle),y+radius*.79*sin(angle),rng()*PI,scale,i,j%3===0?0:1);
    }
  }
  // Broken glints of sunlight on leaves and tiny buds.
  for(let j=0;j<93;j++){
    const x=rng()*187-91, top=-21-65*sqrt(Math.max(0,1-(x/93)**2));
    const y=top+(Math.abs(top)-6)*rng();
    const c=j%4===0 ? petalTones[i][j%3+2] : j%3===0 ? '#f5f26fcc' : '#52c75c88';
    e(x,y,.4+rng()*1.25,1+rng()*2.9,c,null,1,.65-rng()*1.3);
  }
  // Tufts in the foreground.
  for(let n=0;n<11;n++){
    const x=-95+n*19;
    leafBranch(x,0,x/133+sin(n*5.3)*.51,.3+rng()*.32,rng,n%2?1:2,1);
  }
  for(let i=0;i<26;i++){
    const x=rng()*201-100;
    spearLeaf(x,0,i%2?-.98:.91,rng()*.5+.28,.97,2,i%3);
  }
}
function bush(t,i) {
  at(0,0,.014*sin(1.6*t+i),1,1,()=>stamp('bush'+i,propBounds.bush,1.75,()=>shrub(i)));
}

// Layered coastal limestone, drawn as weathered facets with a cool reflected side.
const rockPalette = [
  ['#243f64','#425174','#757894','#ae8481','#da996f','#f4be84','#ffdc9c','#fff0bb','#fff9da'],
  ['#193d60','#2c536d','#45728d','#768ea1','#98afae','#bdb78f','#d3c7ac','#fce6b5','#fffbd3'],
  ['#44304b','#66415a','#995357','#b75847','#e3764c','#f89857','#faaa61','#ffcd83','#ffe7ac']
];
function boulder(x,y,sx,sy,rng,kind,tilt=0) {
  const c=rockPalette[kind];
  at(x,y,0,sx,sy,()=>{
    g.transform(1,0,tilt,1,0,0);
    const shape='M-50 0L-49 -16L-45 -23L-41 -46L-34 -58L-32 -73L-20 -87L-3 -94L7 -93L17 -97L28 -91L38 -89L44 -68L46 -48L44 -40L48 -38L54 -23L61 0Z';
    p(shape,h(-48,47,c[6],c[4],c[2],c[1]),c[1],1.7);
    clip(shape,()=>{
      p('M-51 -19L-29 -48L-33 -23L-23 -29L-15 -59L-1 -72L7 -55L21 -71L31 -94L36 -80L50 -93V-119H-49Z',c[5]);
      p('M-57 -29L-31 -66L-28 -73L-19 -73L-13 -79L-7 -74L-1 -81L22 -79L31 -88L46 -86L42 -96L6 -112L-52 -100Z',c[7]);
      p('M6 -79L4 -57L14 -62L12 -46L22 -61L15 -61L23 -79Z',c[4]);
      p('M-32 -27L-20 -58L-24 -64L-18 -71L-7 -71L-10 -59L-20 -49Z',c[6]);
      p('M1 -28L8 -45L15 -49L18 -39L22 -53L35 -74L27 -30L43 -46L64 -21L61 5H-53L-30 -17L-23 -34L-20 -25L-12 -37L-17 -10L0 -16Z',c[2]);
      p('M22 -34L12 -14L13 -2L-32 6L68 6L39 -71L38 -45L30 -17L31 -39Z',c[1]);
      p('M34 -36L38 -42L41 -34L46 -45L55 -9L41 -17L34 -10L32 2L22 2Z',c[0]);
      p('M-32 -72L-23 -85L-16 -84L-3 -96L13 -97L17 -92L-3 -85L-12 -79L-15 -83Z',c[8]);
      p('M-48 -32L-39 -50L-42 -34L-33 -52L-36 -36L-45 -19Z',c[7]);
      p('M-23 -44L-15 -50L-6 -66L-3 -58L-10 -49L-12 -40L-19 -37Z',c[3]);
      p('M-34 -56L-21 -69L-13 -72L-8 -81L-11 -71L-23 -63Z',c[3]);
      p('M-28 -4L-24 -14L-18 -17L-13 -30L-17 -14Z',c[0]);
      p('M4 -18L14 -33L20 -31L25 -52L19 -27L15 -28Z',c[1]);
      p('M19 -74L29 -88L35 -85L34 -75L32 -85L27 -83Z',c[2]);
      // Small, sharp flecks of reflected light on the weathered faces.
      for(let j=0;j<93;j++){
        const dx=rng()*98-48, dy=-rng()*100;
        const bright = dx+dy*.57 < -22;
        const col=bright ? c[rng()>.33?8:4] : c[rng()>.5?0:3];
        e(dx,dy,.7+rng()*1.7,1+rng()*4.6,col+'93',null,1,rng()*.68-.1);
      }
    });
  });
}
function rockyBank(i) {
  const rng=random(1153+i);
  boulder(-50,0,.68,.72,rng,i,-.28);
  boulder(4,0,1.08,.97,rng,i);
  boulder(64,0,.77,.58,rng,i,.18);
  leafBranch(-43,-45,-.58,.74,rng,0,2);
  leafBranch(-54,-40,-1.15,.42,rng,1,2);
  leafBranch(48,-45,.62,.55,rng,1,2);
  bloom(-51,-65,.45,.72,i,1);
  bloom(-63,-59,-.98,.59,i,1);
  boulder(-41,0,.82,.49,rng,i,.14);
  boulder(-89,0,.58,.41,rng,i,-.17);
  boulder(45,0,.55,.49,rng,i,.28);
  boulder(94,0,.36,.22,rng,i,-.21);
  boulder(-2,0,.58,.19,rng,i,-.32);
  const colors=rockPalette[i];
  p('M-75 -28L-74 -39L-55 -44L-46 -41L-42 -38L-54 -34L-64 -33Z',colors[6]);
  p('M-73 -38L-60 -44L-49 -43L-60 -39L-56 -38L-68 -36Z',colors[8]);
  p('M-61 -17L-59 -33L-56 -35L-45 -34L-54 -32Z',colors[2]);
  p('M-32 -18L-21 -31L-8 -28L-6 -19L-16 -17L-26 -21Z',colors[1]);
  p('M13 -24L18 -41L28 -49L41 -47L53 -38L34 -33L19 -15Z',colors[5]);
  p('M15 -32L27 -49L34 -48L45 -44L29 -43Z',colors[8]);
  p('M28 -22L32 -35L41 -38L50 -38L39 -34L33 -24L31 -28Z',colors[2]);
  p('M58 -18L65 -37L68 -24L73 -22L72 -12Z',colors[1]);
  p('M-86 -19L-90 -11L-96 -5L-89 -15L-91 -12Z',colors[0]);
  for(const [x,s] of [[-98,.37],[-79,.29],[23,.43],[74,.33],[80,.52]]) {
    for(let n=0;n<6;n++)spearLeaf(x,0,-.96+n*.35, (.88+.82*rng())*s,.48+rng()*.4,1,n%4);
  }
  for (let j=0;j<37;j++){
    const x=rng()*216-108, y=-rng()*4;
    e(x,y,1+rng()*6,.7+rng()*2.9,rockPalette[i][1+j%6],null,1,-.25+rng()*.5);
  }
}
function rocks(t,i) {stamp('rocks'+i,propBounds.rocks,1.65,()=>rockyBank(i));}

function pineWood() {
  const outside = '#39394b';
  const big='M-43 0Q-16 -9 -18 -47L-23 -103Q-35 -159 -75 -172L-110 -185L-114 -202L-101 -199L-96 -231L-90 -199L-75 -186Q-46 -180 -38 -171L-44 -193L-57 -211L-42 -209Q-16 -177 -15 -157L-11 -112L2 -149Q13 -188 -4 -218L-21 -240L-19 -253L7 -233L15 -256L21 -263Q14 -230 26 -225L56 -244L77 -290L83 -277L51 -222L26 -209L24 -188L19 -157L29 -159L52 -179L74 -221L74 -205L99 -219L100 -211L72 -192L57 -165L84 -175L119 -208L119 -191L97 -174L62 -157Q28 -144 18 -114L10 -57Q8 -12 32 0Z';
  p(big,h(-70,68,'#85452e','#b86a36','#73454b','#3c3651'),outside,2.1);
  clip(big,()=>{
    p('M-15 0Q-4 -38 -5 -73L-13 -107L-1 -91L-2 -111L9 -148L14 -183L28 -205L19 -164L53 -192L35 -144L15 -126L7 -94L16 -108L16 -62L17 -43L38 4Z', '#482f46');
    p('M-37 0L-19 -29L-20 -64L-12 -82L-16 -94L-13 -103L-20 -110L-26 -151L-49 -178L-42 -186L-21 -163L-12 -129L-9 -113L-13 -86L-9 -63L-10 -74L-5 -54L-11 -46L-9 -29L-13 -7Z', '#c4763b');
    p('M-18 0L-14 -24L-16 -39L-15 -57L-21 -72L-22 -63L-30 -48L-29 -17L-44 -1Z', '#ffc563');
    p('M-93 -187L-77 -174L-51 -161L-31 -141L-37 -164L-74 -183L-89 -193Z', '#f0a654');
    p('M-16 -112L-10 -90L3 -139L10 -148L7 -167L14 -201L-4 -224L-2 -174L-6 -152Z','#de8b38');
    p('M-74 -165L-61 -161L-23 -182L11 -178L9 -149L19 -154L27 -132L43 -147L63 -145L89 -139L132 -175V-310H-140V-142Z','#231f4575');
    const rng=random(701);
    for(let j=0;j<106;j++){
      const x=rng()*44-23, y=-rng()*169;
      e(x,y,.6+rng()*1.3,1+rng()*9,rng()>.5?'#46234499':'#ffd07272',null,1,(rng()-.5)*.49);
    }
  });
  p('M-6 0Q-18 -39 -3 -59Q-10 -19 5 0Z','#583447');
  p('M-15 -98L-65 -145L-68 -172L-76 -182L-70 -153L-89 -166L-94 -183L-100 -186L-97 -167L-125 -185L-106 -163L-75 -147L-53 -131L-16 -75Z','#694242',outside,1.9);
  p('M-16 -73L-40 -114L-55 -131L-37 -115L-14 -89L-12 -75Z','#ec9f4b');
  p('M6 -79Q25 -121 67 -127L87 -140L111 -176L106 -161L131 -179L116 -157L87 -134L71 -122L58 -121Q20 -109 7 -55Z','#493852',outside,1.8);
}
const pineColors=['#143e52','#105355','#096854','#2b8048','#649b39','#8ab340','#c1cc48','#e8e75d'];
function pineMass(x,y,rx,ry,rng,shade) {
  // Irregular layered margins mimic a cluster of small umbrella-pine boughs.
  at(x,y,0,rx/50,ry/38,()=>{
    const shape = 'M-48 21L-52 10L-49 5L-51 -4L-45 -7L-42 -17L-37 -15L-31 -22L-19 -27L-14 -31L-8 -29L0 -36L10 -34L19 -30L24 -24L34 -24L37 -16L47 -8L45 -1L52 7L48 16L52 22L41 20L38 27L27 25L19 32L9 29L5 35L-3 32L-7 36L-16 31L-27 31L-34 25L-41 28Z';
    p(shape,v(-36,35,pineColors[5-shade],pineColors[3-shade],pineColors[1],pineColors[0]),pineColors[0],1.4);
    for(let j=0;j<96;j++){
      const angle=rng()*PI*2, radius=sqrt(rng());
      const dx=47*radius*cos(angle), dy=32*radius*sin(angle)-2;
      const brightness=Math.max(0,Math.min(6,Math.floor(3.55-shade-dy*.066-dx*.022+rng()*1.8)));
      const size=.88+rng()*1.58;
      const col=pineColors[brightness];
      const dab=new Path2D();
      dab.moveTo(dx-4*size,dy);
      dab.lineTo(dx-3*size,dy-3*size);
      dab.lineTo(dx,dy-2*size);
      dab.lineTo(dx+2*size,dy-4*size);
      dab.lineTo(dx+5*size,dy+size);
      dab.lineTo(dx,dy+size);
      dab.lineTo(dx,dy+3*size);
      p(dab,col);
      if (j%3===0) {
        e(dx-3,dy-4,2*size,size,pineColors[brightness+1],null,1,-.46);
        e(dx+1,dy-2,1.8*size,.84*size,pineColors[brightness+1],null,1,.6);
        if(brightness>2) e(dx+2,dy-4,1.53*size,.71*size,'#ffe97b85',null,1,-1.05);
      }
    }
  });
}
function pineHead() {
  const rng=random(8772);
  for(const [x,y,w,h,shade] of [
    [-71,-220,64,61,2],[13,-216,64,64,2],[84,-219,55,60,2],[110,-199,45,46,3],
    [-112,-192,43,33,3],[-81,-178,44,31,2],[-52,-263,65,58,1],[29,-277,60,53,1],
    [83,-258,64,46,1],[-20,-300,70,53,0],[-91,-278,38,33,0],[39,-313,47,37,0],
    [70,-286,49,32,1],[-93,-234,54,46,0],[-126,-215,29,33,1],[137,-222,23,26,2],
    [-46,-237,48,29,2],[15,-248,48,38,1],[57,-214,39,35,3],[-10,-207,25,26,2],
    [100,-237,53,31,1],[132,-208,27,23,2],[-105,-190,39,27,2],[-77,-171,20,16,2]
  ])pineMass(x,y,w,h,rng,shade);
}
function pine(t,i) {
  const dx=i%2?-1:1;
  at(0,0,0,dx,1,()=>{
    stamp('pineWood',[-135,-305,275,312],1.5,pineWood);
    at(0,0,.009*sin(t*.71+i*4),1,1,()=>stamp('pineHead',[-168,-375,336,246],1.5,pineHead));
  });
}

// Coastal landmarks and passing sailboats.
function cypress(x,y,s,rng) {
  at(x,y,0,s,s,()=>{
    p('M-3 0L-1 -48H2L4 0Z','#533b46');
    p('M0 -15Q-7 -17 -11 -37L-9 -43L-11 -49L-8 -63L-9 -70L-7 -81L-5 -104L-3 -106L-4 -113L0 -126L4 -114L5 -97L8 -88L7 -78L9 -63L7 -60L10 -53L9 -43L11 -38Q7 -18 0 -15Z',
      h(-10,9,'#94bb33','#2e8946','#0c584e','#123a4d'), '#154654',1.25);
    for(let i=0;i<62;i++){
      const y=-21-rng()*96, x=(rng()*17-9)*Math.min(1,(126+y)/53);
      e(x,y,.8+rng()*1.4,1+rng()*5,x< -3?'#a7c639b8':x<1?'#318244b8':'#102e499c',null,1,x*.05);
    }
  });
}
function rockyIsle() {
  const rng=random(146);
  p('M-111 0L-93 -44L-61 -74L-4 -83L54 -78L86 -54L102 -22L115 0Z','#4a526e','#2f4762',1.4);
  boulder(-49,-7,.89,.73,rng,0,-.15);
  boulder(4,-17,1.13,.66,rng,0,.03);
  boulder(59,-5,.82,.69,rng,0,.13);
  for(const [x,y,a,s] of [[-83,-41,-.49,.6],[-71,-52,.15,.55],[77,-39,.8,.42],[59,-52,.48,.66]])
    leafBranch(x,y,a,s,rng,1,1);
  boulder(-80,0,.62,.44,rng,0,-.31);
  boulder(-27,0,.79,.43,rng,0,.23);
  boulder(19,0,.74,.34,rng,0,-.15);
  boulder(69,0,.69,.32,rng,0,.42);
  boulder(97,0,.34,.19,rng,0,.23);
  p('M-121 2L-108 -5L-97 -3L-93 -10L-82 -5L-62 0L-53 -3L-35 0L-18 -9L-4 -4L13 -12L25 -5L43 -3L64 -7L75 -4L92 -8L106 -3L117 -5L121 1L83 3L69 1L41 6L5 2L-20 5L-83 2Z', '#c4f7f5');
  for(let i=0;i<90;i++) {
    const x=rng()*223-111,y=rng()*11-8;
    e(x,y,1+rng()*6,.22+rng()*1.7,y<0?white:i%2?'#089eaf':'#0099c7',null,1,rng()*.26-.12);
  }
}
function beacon() {
  const rng=random(912);
  cypress(-74,-42,1.11,rng);
  cypress(-61,-37,1.34,rng);
  cypress(63,-49,1.03,rng);
  cypress(75,-39,.78,rng);
  // Tapered limewashed shaft with narrow windows.
  const tower='M-50 -54L-30 -290L-29 -306H28L30 -290L50 -54Z';
  p(tower,h(-43,44,'#ffc794','#fff7cd','#fcebd3','#c8cede','#7194bd'),'#444160',2.4);
  clip(tower,()=>{
    for(let i=0;i<3;i++) {
      const y=-311+92*i;
      at(0,y,0,1,1,()=>{
        p('M-60 -3Q0 3 60 -3V40Q0 49 -60 40Z',
          h(-38,42,'#e55430','#ff4727','#e4312e','#b52443','#852349'), '#96343b',.8);
        ln('M-45 0L-21 1M-42 41L-23 42M-18 43H-7','#ffab61',1.5);
      });
    }
    p('M14 -300L37 -301L52 -87L19 -84L21 -137L19 -208Z','#38366b18');
    p('M-37 -285L-26 -294L-40 -76L-46 -64Z','#ffde8770');
    // Narrow stonework shadows.
    for(let i=0;i<120;i++){
      const x=rng()*96-48, y=-303+rng()*228;
      r(x,y,.9+rng()*6,.4+rng()*2,rng()>.57?'#fffbd747':'#92404c30');
    }
    p('M-48 -304L39 -308L43 -253L32 -267L27 -260L25 -267L16 -260L14 -270L4 -266L2 -273L-6 -267L-16 -268L-22 -274L-39 -266Z','#49356264');
    for(let i=0;i<4;i++){
      at(-9-i*1.1,-248+i*46,0,.84+.1*i,.81+.1*i,()=>{
        p('M-5 11V-6Q-5 -17 5 -11Q8 -9 8 -4V11Z', '#fff0d0', '#8d4a47',1.2);
        p('M-4 9V-5Q-4 -11 1 -11Q4 -11 4 -5V9Z', '#2a4563');
        p('M-4 9V0L4 -6V7Z', '#4085a3');
        ln('M-4 -1H5M0 -9V9', '#1d3755',1.5);
        ln('M-7 12H9', '#904b46',1.5);
        ln('M-7 10H8', cream,2.4);
      });
      if(i%2)at(22+i*1.4,-250+i*45,0,.75,.91,()=>{
        p('M-3 8V-6Q0 -13 3 -6V8Z','#3c365c','#923e4a',1);
        ln('M-4 9H4','#d6bdad',1.7);
      });
    }
  });
  // Gallery corbels, plinth and lantern.
  for(let side of [-1,1])at(0,0,0,side,1,()=>{
    p('M28 -274Q33 -295 43 -293V-301H28Z','#9a8798','#444360',1.24);
    p('M29 -278Q32 -291 41 -296H30Z','#fff2c2');
    p('M8 -278Q10 -294 17 -294L9 -298H4Z','#d4b8ac','#875a70',1.25);
  });
  r(-43,-304,86,10,h(-44,43,'#ffb886','#fffce2','#eee0cf','#acb9d6','#6685ab'),'#443f64',1.8,2);
  r(-46,-308,92,6,h(-48,47,'#fe6c3e','#fb3b23','#bb2143','#6a2654'),'#56314e',1.8,2);
  r(-23,-337,46,29,h(-23,24,'#eb422c','#ff7042','#db2435','#96274d'),'#6a3455',1.6);
  r(-25,-340,50,5,'#204569','#162f52',1.6,1);
  const lens='M-23 -340L-22 -376H22L23 -340Z';
  p(lens,h(-20,21,'#2989a5','#89e0da','#fdf8ba','#95dace','#286490'),'#173050',2.3);
  p('M-20 -357L-12 -373H-6L-18 -345ZM4 -360L13 -376H16L11 -365Z','#fffbd77d');
  p('M-8 -342L-5 -361L2 -365L7 -361L9 -342Z','#ffd249');
  for(let x=-20;x<=20;x+=10)ln('M'+x+' -374V-341',x<0?'#143456':'#113452',1.75);
  ln('M-22 -357H22', '#2f607c',1.2);
  // Weatherproof roof and brass finial.
  ln('M0 -391V-417','#253353',2);
  e(0,-414,3.8,3.8,'#ffdf67','#834732',1);
  p('M-30 -377Q-28 -389 -9 -397L-5 -402H5L9 -397Q27 -389 30 -377Z',
    h(-27,30,'#f77c32','#f83a28','#cf252b','#842348'),'#493552',2);
  p('M-27 -379Q-23 -388 -8 -396L-12 -390L-15 -380Z','#ffad54');
  ln('M-21 -382L-15 -390M-15 -383L-11 -390','#ffe485',1.4);
  r(-31,-379,62,5,h(-31,31,'#2d4860','#45849a','#122e51'),'#183256',1.7,2);
  for(let n=0;n<11;n++){
    const x=n*8.5-42.5;
    ln('M'+x+' -307V-326', '#28344c',1.45);
    ln('M'+(x-.45)+' -308V-325', '#ffe29c',.75);
  }
  ln('M-45 -326H45M-44 -319H44','#193551',1.6);
  ln('M-44 -327H44','#ffefc0',1.1);
  r(-50,-84,100,10,h(-51,50,'#ffd899',cream,'#d7c6c7','#527198'),'#664560',1.7,2);
  // Keeper's cottage.
  at(0,-20,0,1,1,()=>{
  r(-77,-100,56,48,'#eed0a6','#563c57',1.8);
  r(-72,-102,11,45,'#ffd898');
  r(-41,-130,9,24,'#fad4a2','#794354',1.45);
  r(-43,-133,13,6,'#ef5d36','#85495a',1.5);
  p('M-89 -95L-72 -117H-25L-9 -95Z', v(-117,-95,'#ff9b42','#f75b2e','#b33231'),'#694256',1.9);
  for(let n=0;n<9;n++)at(-84+n*8,-96,0,1,1,()=>{
    ln('M0 0L'+(13-n*3)+' -19', '#a83930',1.1);
    ln('M1 -1L'+(13-n*3)+' -15','#ffb467',.8);
  });
  ln('M-70 -116H-26','#ffe181',1.5);
  ln('M-81 -93H-17','#714452',2);
  r(-67,-86,13,18,'#288083','#583e55',1.2,1.3);
  ln('M-60 -86V-67M-67 -78H-55',cream,1.5);
  r(-44,-88,15,32,'#156075','#66354e',1.6,3);
  r(-41,-84,9,12,'#8bdacc');
  });
  cypress(-7,-51,.64,rng);
  cypress(43,-47,.74,rng);
  rockyIsle();
  p('M-97 -39L-91 -49L-89 -65L-80 -63L-77 -72L-64 -78L-56 -76L-45 -83L-25 -78L-13 -83L3 -83L10 -89L31 -86L51 -79L64 -72L74 -72L80 -61L83 -57L85 -46L78 -56L73 -56L67 -67L57 -63L54 -52L52 -64L39 -73L20 -72L17 -77L6 -74L-4 -79L-17 -77L-25 -68L-33 -72L-51 -67L-64 -67L-78 -59L-89 -44L-93 -44Z',
    v(-89,-53,'#79bb38','#347848','#144a51'));
  for(let j=0;j<90;j++){
    const x=rng()*171-84;
    const y=-86+23*(x/86)**2+rng()*10;
    e(x,y,.9+rng()*1.7,1+rng()*3,j%3===0?'#99cb46':j%4===0?'#e7e85d':'#3e9c54',null,1,rng()*1.6-.8);
  }
  for(const [x,y,a,s] of [[-84,-46,.01,.46],[-68,-64,-.42,.51],[6,-77,.28,.37],[33,-72,.75,.49],[63,-48,.52,.62]])
    leafBranch(x,y,a,s,rng,0,1);
  for(const [x,y,s] of [[-83,-65,.37],[-79,-69,.49],[15,-82,.39],[46,-76,.31],[68,-61,.49],[78,-55,.47]])
    bloom(x,y,.5,s,0,1);
}
function lighthouse(t) {
  e(0,2,114,6,'#093d6c5a');
  for(let i=0;i<8;i++)e(-90+i*24+cos(t+i)*4,4+4*sin(2*t+i),14+6*cos(t+i),1.6,'#04557673');
  stamp('lighthouse',propBounds.lighthouse,1.65,beacon);
  const a=Math.pow(.5+.5*cos(t*2.7),6);
  const light=g.createRadialGradient(0,-355,0,0,-355,13+45*a);
  light.addColorStop(0,'#fffee6'); light.addColorStop(.24,'#ffed9777'); light.addColorStop(1,'#ffec8c00');
  e(0,-355,14+46*a,14+46*a,light);
  star(0,-355,6+25*a,white,-.16+.35*a);
  for(let i=0;i<11;i++) {
    const x=-107+i*21+3*sin(i+t);
    const y=1.5*sin(t*3+i)-2;
    e(x,y,1+6*abs(cos(2*t+i*2)),1.2,white);
  }
}

const sailColors = [
  ['#ffd872','#fe5430','#d21e3d','#821e45'],
  ['#fff97a','#ffbc21','#f2791d','#b64436'],
  ['#c5f7c5','#22e1d1','#1589bf','#274187']
];
function hull(i) {
  const c=sailColors[i];
  const seaInk = '#2c4769';
  // Mast, standing rigging, spreaders and deck railing.
  ln('M-79 -17L4 -213L89 -29M-36 -18L5 -147L42 -19', '#335670',1.45);
  ln('M-75 -24L4 -207L85 -35','#fff2c2',.63);
  r(2,-221,5,199,h(2,7,'#ffecb3','#e69d4b','#93514b'),'#6a4650',1.25,2);
  e(4,-220,2.4,2.4,'#ffcc65',seaInk,1.3);
  ln('M-16 -138H19M-22 -105H20','#643e46',1.75);
  ln('M-72 -50H4','#7b5348',4.4);
  ln('M-71 -51H4','#ffcb6b',1.73);
  // A cream mainsail with a contrasting foot.
  const big='M0 -209Q-52 -154 -77 -54Q-45 -48 0 -54Z';
  p(big,h(-70,4,'#d7e6fb','#fffde8','#fff5d1','#f5c993'),'#675769',1.65);
  clip(big,()=>{
    p('M-71 -124Q-41 -111 7 -121V-112Q-43 -102 -68 -117Z',c[1]);
    p('M-91 -96Q-36 -80 2 -91V-52L-83 -43Z',v(-94,-48,c[1],c[2]));
    p('M-85 -80Q-42 -68 6 -77V-68Q-56 -58 -86 -70Z',white);
    p('M-22 -203Q-3 -86 -28 -52L0 -47V-200Z','#95375924');
    p('M-2 -206L-16 -141L-19 -137L-67 -73L-74 -39L-91 -47L-43 -194Z','#5381b82e');
    ln('M-48 -151Q-21 -135 4 -141M-59 -106Q-28 -99 5 -103','#b580684d',1.1);
    ln('M-50 -136L-35 -159M-30 -165L-17 -182M-66 -74L-60 -90',white,1.35);
  });
  // Small racing fish emblem.
  at(-17,-144,-.3,.65,.72,()=>{
    p('M-7 0L-15 -8V8ZM-8 0Q-1 -8 6 -7L9 -10L8 -6Q14 -4 17 0Q14 5 7 6L5 9L4 6Q-2 7 -8 0Z',c[2],c[2],1.5);
    e(10,0,1.6,1.6,white);
  });
  // Jib bellied by the breeze, with a bright leech against the sky.
  const jib='M10 -190Q62 -126 79 -58Q37 -59 9 -43Q28 -97 10 -190Z';
  p(jib,h(9,79,'#abc8e2','#f8f6df','#fff6c4','#f3d09d'),'#705870',1.3);
  clip(jib,()=>{
    p('M3 -132Q45 -96 54 -150L70 -109Q47 -80 4 -117Z',c[1]);
    p('M-6 -68Q55 -108 90 -78V-23H-3Z',c[2]);
    p('M-6 -61Q41 -87 83 -73L85 -68Q57 -80 -6 -53Z',cream);
    p('M34 -171Q62 -106 49 -46L84 -56L73 -119Z','#47577f24');
    ln('M4 -85Q39 -105 71 -95','#5667a426',1.25);
  });
  ln('M13 -182Q60 -125 76 -60M-2 -201Q-50 -149 -73 -56', '#fffde3',1.72);
  ln('M-75 -20L-73 -32H78L93 -40V-25','#d6e0d0',1.5);
  for(let n=0;n<11;n++){
    const x=-68+15*n;
    ln('M'+x+' -20V-32',seaInk,1);
  }
  // Sunlit cabin.
  p('M-42 -24L-35 -40H17L38 -24Z',v(-41,-21,'#fff6b8','#ffe7a7','#e8a769'),seaInk,1.8);
  p('M-35 -30L-30 -38H-11V-30ZM-6 -38H8V-30H-6ZM13 -38H17L27 -30H13Z','#1d5478');
  p('M-21 -38L-26 -30H-31L-26 -38ZM-1 -38L-5 -30H-2L3 -38Z','#49adc0');
  ln('M-37 -40H19',white,2.5);
  // Curved lacquered hull.
  const body='M-88 -27Q-22 -18 98 -32Q87 -9 63 0H-54Q-80 -5 -88 -27Z';
  p(body,v(-29,0,'#2e668a','#1a4f74','#142d51'),seaInk,2);
  clip(body,()=>{
    p('M-94 -36L102 -40V-24Q-29 -6 -89 -20Z',v(-33,-17,white,cream));
    p('M-97 -10Q0 3 98 -17L72 0H-81Z',c[2]);
    ln('M-86 -16Q-15 -7 97 -22','#ffce71',1.6);
    p('M-85 -22L-51 -13L-45 0L-88 -3Z','#3336605e');
  });
  ln('M-88 -28Q-20 -19 98 -33','#f9b851',2.4);
  ln('M-84 -28Q-28 -20 94 -33','#fff9d8',1.4);
  for(let j=0;j<4;j++) e(-22+18*j,-12-j*.86,2.16,2.16,'#143151',cream,1);
}
function boat(t,i) {
  const a=t*1.6+i*2.35;
  const c=sailColors[i];
  e(0,1,91,5,'#0c356459');
  for(let j=0;j<7;j++)e(-72+j*23+sin(t+j)*8,5+3*sin(a+j),17+3*cos(t+j),1.7,'#053d6456');
  at(0,1.85*sin(a),.024*sin(a+.5),i===2?-1:1,1,()=>{
    stamp('boat'+i,propBounds.boat,1.7,()=>hull(i));
    at(1,-218,.072*sin(3*a),1,1+.11*sin(5*a),()=>{
      p('M0 0Q-8 -3 -20 1Q-28 4 -40 -1L-33 8L-38 15Q-27 19 -18 14Q-9 10 0 14Z',h(-40,0,c[2],c[1],c[2]),'#744353',1);
      ln('M-3 2Q-10 0 -19 3Q-27 6 -34 4',c[0],1.7);
    });
  });
  p('M-91 0L-76 -4L-66 -3L-58 -6L-47 -2L-25 -3L-18 0L2 -1L20 -3L36 -2L49 -5L68 -3L82 -12L84 -5L97 -3L89 0L56 2L22 1L0 5L-12 2L-20 4L-79 3Z','#99eef3');
  for(let i=0;i<24;i++) {
    const x=-88+i*7.7+6*sin(2*a+i), y=1.6*sin(i*3+.73*t)+1.2*sin(3*t+i);
    e(x,y+2,2+6*abs(cos(2*t+i*2)),1.35,i%3===0?'#089cc5':white);
    e(x,y-2,1.8+3*abs(sin(t+i)),1.53,'#fff9ce');
  }
  star(81,-9,4+4*cos(2*t),white);
}

// Promenade furniture.
function streetLight() {
  const edge='#25324f';
  const brass=(x,y)=>h(x,y,'#b85c2a','#ffda7c','#db8025','#773837');
  const steel=(x,y)=>h(x,y,'#1c4963','#52a4ae','#17617b','#162955','#163459');
  r(-20,-8,40,8,steel(-20,17),edge,2.4,2);
  p('M-16 -7V-14Q-9 -18 -9 -41V-54H9V-41Q9 -18 16 -14V-7Z',steel(-16,14),edge,2.1);
  ln('M-10 -13Q-5 -23 -6 -37','#aff9ed',1.5);
  r(-13,-49,26,8,steel(-12,10),edge,1.8,3);
  r(-10,-56,20,7,brass(-10,10),edge,1.75,2);
  r(-5,-149,10,94,steel(-5,5),edge,1.8);
  ln('M-3 -145V-59','#9cced9',1.3);
  ln('M2 -72V-58M2 -144V-76','#0b3352',1.3);
  r(-8,-141,16,6,brass(-9,8),edge,1.7,2);
  for(const s of [-1,1]) at(0,0,0,s,1,()=>{
    ln('M4 -109Q6 -132 20 -137Q38 -144 34 -156C31 -166 19 -160 23 -152',edge,5.5);
    ln('M5 -110Q6 -132 20 -137Q38 -144 34 -156C31 -166 19 -160 23 -152','#26718a',2.4);
    ln('M23 -141Q35 -146 33 -155','#a2d4d8',1.2);
    e(23,-152,3,3,brass(20,25),edge,1.1);
  });
  p('M-9 -144Q-11 -153 -20 -159L-31 -204H31L20 -159Q11 -153 9 -144Z',
    steel(-26,22),edge,2.4);
  const lamp='M-17 -161L-25 -200H25L17 -161Z';
  p(lamp,v(-200,-157,'#ffb031','#ffe592','#fffcce','#ffdb63'),edge,2.4);
  clip(lamp,()=>{
    p('M-7 -164L-6 -192L-2 -198H3L7 -191L9 -163Z','#fffbc7');
    p('M-23 -193H21L25 -201L-26 -204Z','#f08d2788');
    p('M-24 -182L-6 -198H0L-20 -173ZM-16 -158L20 -188L19 -180L-7 -158Z','#fffcedb6');
    ln('M-10 -200L-6 -160M10 -200L6 -160',edge,3.8);
    ln('M-10 -200L-6 -160M10 -200L6 -160','#427789',1.5);
  });
  r(-21,-162,42,5,brass(-20,16),edge,1.6,2);
  r(-12,-149,24,7,steel(-13,10),edge,1.6,2);
  e(0,-153,4.6,4.6,brass(-5,5),edge,1.2);
  p('M-35 -205Q-21 -209 -13 -220H13Q21 -209 35 -205Z',steel(-30,25),edge,2.3);
  p('M-23 -208L-9 -218H-4L-9 -208Z','#8fc7c9');
  r(-36,-207,72,6,steel(-36,33),edge,2.1,2.5);
  ln('M-32 -205H-18M-14 -205H-8','#c0f1ee',1.4);
  r(-14,-222,28,5,brass(-11,11),edge,1.55,2);
  e(0,-227,6,6,brass(-6,6),edge,2);
  e(-2,-229,2,2,white);
}
function lamp(t,i) {
  stamp('lamp',propBounds.lamp,1.85,streetLight);
  const a=.5+.5*sin(t*2.35+i);
  const glow=g.createRadialGradient(0,-178,0,0,-178,38+3*a);
  glow.addColorStop(0,'#fffea2a0');
  glow.addColorStop(.5,'#ffdf6936');
  glow.addColorStop(1,'#ff9b2700');
  e(0,-178,42,42,glow);
  star(-18,-201,2.5+3*a,white,-.4);
}
const flagsColors=[
  ['#ffd153','#ff3934','#b7203f'], ['#ffef7b','#ffbe1e','#e4771a'],
  ['#a7f8e6','#1cd2ba','#08778c'], ['#fff8df','#fff6be','#dc9e7d'],
  ['#f492ae','#ed3369','#9b2655'], ['#b2d8fa','#348fe4','#255997']
];
function buntingPiece(i) {
  const c=flagsColors[i];
  const shape='M-14 0L14 0Q10 19 1 36Q-5 25 -14 0Z';
  p(shape,grad(-13,3,9,24,c),'#273858',1.25);
  p('M-11 1Q-5 21 1 33L-3 15L-3 4Z','#fff9bd4e');
  p('M12 2L8 16L5 20L7 9L3 5Z','#781a411e');
  ln('M-12 2H12',c[0],2.1);
  if(i===4||i===0)star(0,13,6.8,white,.16);
  if(i===5||i===1)p('M-11 7H12L10 11H-9Z',white);
  if(i===2)p('M-1 13L-7 9L-6 15ZM-2 13Q1 8 7 12Q4 18 -2 13Z',white);
  if(i===3) {
    for(let n=0;n<3;n++) for(let j=0;j<4;j++) if((j+n)%2===0)r(-8+j*4,5+4*n,4,4,ink);
  }
}
function flags(t,i) {
  ln('M-240 -80Q0 3 240 -80','#223e63',2.7);
  ln('M-240 -81Q0 2 240 -81','#ffdaa0',1.1);
  const palettes=[[0,1,2,3,4,5],[1,0,3,2],[5,3,2,0]];
  const palette=palettes[i];
  for(let n=0;n<15;n++){
    const u=(n+.5)/15,x=480*u-240,y=-80+166*u*(1-u);
    const a=sin(4.2*t-n*.69);
    const idx=palette[n%palette.length];
    at(x,y,Math.atan(.346*(1-2*u)),1,1,()=>{
      g.transform(1,0,-.17+a*.18,.9+.08*cos(4.6*t-n*.75),0,0);
      stamp('flag'+idx,[-16,-2,32,40],1.7,()=>buntingPiece(idx));
    });
  }
}
function beachParasol(i) {
  const edge='#513955';
  const c=sailColors[i];
  const fabric=v(-178,-114,c[0],c[1],c[2]);
  const cloth=v(-171,-107,'#fffedb','#fff5ca','#efbc9d');
  p('M-94 -111Q-60 -140 -1 -157Q62 -140 94 -113Q69 -83 14 -88Q-69 -86 -94 -111Z',
    h(-95,93,'#92546c',c[2],c[3], '#4c325e'),edge,2.4);
  // Shaded underside, ribs and center post.
  p('M-44 -95L0 -156L-14 -89ZM24 -89L0 -156L57 -95Z','#ffcb957e');
  ln('M-80 -117L0 -98L81 -117M-47 -96L0 -131L45 -96','#703452',2);
  ln('M-80 -118L0 -99L81 -118','#ffbb77',1.55);
  r(-4,-178,8,178,h(-4,4,'#e69638','#fff8a8','#984e36'),edge,1.75,3);
  r(-6,-91,12,10,v(-91,-81,'#685363','#e9a845'),edge,1.55,2);
  r(-5,-101,10,5,'#be6646',edge,1.4,2);
  r(-5,-45,10,6,'#ffe091',edge,1.44,2);
  ln('M-2 -78V-64M-2 -59V-51M-2 -35V-13','#fff5c3',1.12);
  for(const side of [-1,1]) at(0,0,0,side,1,()=>{
    for(let j=0;j<3;j++){
      const x=[11,46,74][j], y=[-96,-103,-109][j];
      ln('M0 -148L'+x+' '+y, '#743a50',1.8);
      ln('M0 -144L'+x+' '+(y-.8),'#fbb975',.7);
    }
  });
  // Sewn panels and a scalloped valance.
  const panels=[
    [-94,-116,-83,-148],[-73,-113,-63,-158],[-45,-111,-43,-166],
    [-15,-110,-12,-173],[15,-110,12,-173],[45,-111,43,-166],
    [73,-113,63,-158],[94,-116,83,-148]
  ];
  for(let j=0;j<7;j++){
    const [x,y,a,b]=panels[j], [u,z,d,f]=panels[j+1];
    const section='M0 -171Q'+a+' '+b+' '+x+' '+y+'Q'+(x+u)/2+' '+(y-3)+' '+u+' '+z+'Q'+d+' '+f+' 0 -171Z';
    const valance='M'+x+' '+(y-2)+'Q'+(x+u)/2+' '+(y-3)+' '+u+' '+(z-2)+'V'+(z+9)+'Q'+(x+u)/2+' '+(z+23)+' '+x+' '+(y+8)+'Z';
    const bright=j%2===1;
    p(section,bright?cloth:fabric,bright?'#a55558':c[3],1.45);
    p(valance,bright?v(y-1,y+17,'#ffedbe','#f5cca0','#d68570'):v(y-2,y+15,c[1],c[2],c[3]),edge,1.58);
    ln('M'+(x+.5)+' '+(y+5)+'Q'+(x+u)/2+' '+(y+21)+' '+(u-.5)+' '+(z+5),bright?'#fffbd6':c[0],1.3);
    ln('M'+(x+1)+' '+(y-3)+'Q'+(a*.88)+' '+b+' 0 -170',bright?'#fffdda':c[0],1.3);
    ln('M'+x+' '+(y-2)+'L'+u+' '+(z-2),'#fde59f',1.2);
  }
  p('M-94 -116Q-83 -148 0 -171Q83 -148 94 -116',null,edge,2.35);
  p('M-25 -161Q-18 -176 0 -175Q20 -176 25 -161Q0 -166 -25 -161Z',
    v(-175,-162,c[0],c[1]),edge,1.5);
  r(-4,-182,8,9,'#ffcc6d',edge,1.6,2.1);
  ln('M-3 -180V-176',white,1.7);
}
function umbrella(t,i) {
  at(0,0,i===0?-.065:i===1?.061:-.032,1,1,()=>{
    stamp('umbrella'+i,propBounds.umbrella,1.8,()=>beachParasol(i));
  });
  p('M-25 0Q-5 -9 5 -5L18 -2L29 0Z','#fbe59d','#ca8443',1);
  e(8,-2,3,1.3,'#fffbdf');
  e(-19,0,5,1.5,'#d68d36');
}

// Tiny spectators. The heads are cached, but each set of flippers, paws and props
// moves independently so the crowd can wave without a sprite-sheet dependency.
function dotEye(x,y,s,open) {
  at(x,y,0,s,s,()=>{
    if(open) {
      e(0,0,3.8,5.4,ink);
      e(1,-2,1.35,1.65,white);
      e(-1.5,2,.75,.75,'#68bbff');
    } else {
      ln('M-4 1Q0 -7 4 1',ink,2.85);
    }
  });
}
function pennant() {
  ln('M0 5V-50',ink,3.8);
  ln('M0 5V-50','#ffbd5b',2);
  e(0,-50,2.5,2.5,'#ffec76',ink,1.25);
  p('M2 -48L34 -40L2 -30Z', v(-48,-30,'#ffad38','#f73724','#c7154e'),ink,1.8);
  p('M10 -39L5 -43V-35ZM9 -39Q15 -46 23 -39Q15 -33 9 -39Z',white);
  e(18,-39,1.2,1.1,ink);
}
function penguinHead() {
  for(const s of [-1,1]) at(0,0,0,s,1,()=>{
    p('M3 -13Q7 -19 20 -13L25 -7L23 -4L24 -1Q10 1 4 -4Z','#ff9d16',ink,2.5);
    ln('M19 -5L22 -3','#d76213',1.8);
  });
  const a='M-26 -45C-26 -61 -22 -74 -7 -76L-14 -81Q-5 -81 -3 -79L-4 -85Q7 -84 10 -77C31 -70 27 -58 30 -42Q35 -14 15 -7Q-12 0 -25 -15Q-34 -25 -26 -45Z';
  p(a,v(-78,-4,'#3084a4','#193c61','#151f46'),ink,2.5);
  p('M-24 -48C-23 -65 -12 -70 1 -58Q14 -72 22 -61Q29 -50 24 -41Q18 -36 23 -34Q32 -17 14 -11C-6 -4 -28 -15 -21 -34Q-24 -40 -24 -48Z',
    v(-64,-8,white,white,blue));
  for (const s of [-1,1])at(1,0,0,s,1,()=>{
    dotEye(11,-49,1,true);
    e(18,-41,5,2.5,'#ff9b83');
  });
  p('M-6 -41Q0 -48 8 -42Q5 -30 -4 -35Z','#c83429',ink,1.8);
  p('M-8 -42Q1 -50 10 -42Q1 -37 -8 -42Z','#ffbb1b',ink,1.5);
  ln('M-3 -43H1','#ffef9a',1.4);
  p('M-25 -37Q1 -31 26 -38L25 -30Q2 -21 -22 -29Z',
    v(-39,-28,'#ff8b38','#ff2033','#a00f44'),ink,2.2);
  p('M-17 -33L-7 -26L-13 -13L-16 -16L-24 -15Z','#ec2137',ink,1.75);
  ln('M-19 -22L-12 -20M-19 -25L-12 -23','#ffcf66',1.5);
  ln('M6 -30L12 -31M16 -32L19 -33','#ff9965',1.5);
  ln('M-22 -63Q-21 -69 -14 -71','#6dbac7',1.8);
}
function penguin(t) {
  const b=sin(t*7.6);
  at(0,-1.7+1.6*b,.032*b,1,1,()=>{
    for(const s of [-1,1])at(21*s,-27,s*(.18+b*.23),s,1,()=>{
      p('M-7 0Q-4 -15 12 -23Q19 -28 19 -19Q17 2 3 5Z',v(-23,4,'#207593','#183f65','#102948'),ink,2.4);
      ln('M6 -14L13 -20','#61b7ca',1.75);
      if (s===1) at(13,-18,-.34,.69,.97,()=>pennant());
    });
    stamp('penguin',[-40,-91,80,97],2,penguinHead);
  });
}
function sealHead() {
  p('M-15 -13Q-32 -19 -44 -7Q-39 -7 -37 -3L-23 0Q-21 -8 -12 -7',
    '#8cb9d6',ink,2.4);
  const a='M-23 -32Q-30 -40 -29 -51C-26 -75 -13 -78 0 -78Q18 -78 26 -62Q35 -45 22 -32Q26 -25 28 -21Q33 -1 0 -1Q-32 -1 -26 -21Z';
  p(a,v(-78,-5,white,'#e7f6fe','#86b2d8','#7392bb'),ink,2.45);
  e(2,-23,18,19, '#e8f4ed');
  p('M-25 -57Q-19 -70 2 -71Q22 -70 26 -52L21 -39Q15 -32 0 -33Q-21 -32 -24 -44Z',white);
  p('M-26 -59L-30 -67Q0 -78 25 -67L24 -61Q-4 -67 -26 -59Z',v(-69,-58,'#49e9c6','#07a697'),ink,1.8);
  p('M-8 -68Q12 -72 35 -66Q31 -58 3 -60L-11 -64Z','#00c9b0',ink,1.8);
  ln('M2 -66L21 -66','#8af7c8',1.7);
  for(const s of [-1,1])at(1,0,0,s,1,()=>{
    dotEye(12,-53,1,false);
    e(19,-46,5.4,2.55,'#ff9d9c');
    ln('M17 -42L34 -43M16 -40L33 -35M18 -38L29 -30',ink,1.35);
  });
  p('M-6 -44Q0 -51 7 -44L6 -34Q-2 -23 -6 -37Z',ink,ink,1.4);
  p('M-4 -36Q1 -40 5 -36Q0 -28 -4 -36Z','#f3606a');
  e(-4,-43,6,4.7,white,ink,1.15);
  e(5,-43,6,4.7,white,ink,1.15);
  p('M-5 -47Q1 -51 6 -47Q1 -39 -5 -47Z',ink, ink,1.2);
  e(-1,-47,1.3,.77,white);
  for(const s of [-1,1])at(0,0,0,s,1,()=>{
    e(14,-11,11,7,'#b7d3e2',ink,1.85,.29);
    ln('M17 -9L19 -5M21 -11L24 -9','#4f7e9e',1.35);
  });
}
function seal(t) {
  const b=sin(t*12);
  at(0,0,.03*cos(7*t),1,1+.027*b,()=>{
    stamp('seal',[-47,-86,94,91],2,sealHead);
    for(const s of [-1,1])at(s*17,-20,s*(-.38+.52*b),s,1,()=>{
      p('M-4 0C-8 -1 -11 -17 -7 -19Q-3 -22 2 -18Q9 -12 8 -3Q5 4 -4 0Z',
        v(-21,4,'#fefbe9','#9bcce4'),ink,2.2);
      ln('M-4 -16L-2 -12M0 -16L2 -13','#5f86a4',1.33);
    });
  });
  star(-33,-64,3.2+2.7*b);
  star(28,-83,3.4-2.7*b);
}
function otterHead() {
  for(const side of [-1,1])at(0,0,0,side,1,()=>{
    e(13,-7,11,6,'#a04c2a',ink,2.3,.1);
    ln('M16 -5L17 -2M20 -6L21 -3','#6b342f',1.38);
    e(26,-68,9,10,'#b95d32',ink,2.3);
    e(27,-67,5.5,5,'#ffb069');
  });
  p('M-24 -19L-18 -38H19L24 -18L18 -8H-16Z',
    v(-37,-6,'#489ec9','#24588f','#19365c'),ink,2.45);
  p('M-23 -19Q1 -14 23 -19L21 -14Q1 -10 -21 -14Z',cream);
  p('M-21 -29Q1 -24 21 -29L22 -24Q1 -18 -22 -24Z',cream);
  const d='M-29 -58Q-29 -75 -9 -79L-11 -85Q-3 -84 0 -82L5 -86L9 -79Q28 -76 30 -58Q37 -40 18 -34Q1 -29 -17 -33Q-36 -40 -29 -58Z';
  p(d,v(-84,-32,'#f6a049','#cc6b27','#96512d'),ink,2.45);
  p('M-25 -56Q-30 -63 -21 -69Q-10 -72 -1 -65Q9 -75 20 -69Q28 -65 26 -55Q35 -41 17 -37Q-4 -31 -20 -37Q-31 -43 -25 -56Z',
    v(-69,-35,'#ffd182','#fff6bd','#eb955b'));
  for(const s of [-1,1])at(0,0,0,s,1,()=>{
    dotEye(13,-57,1.04,true);
    e(20,-49,5,2.5,'#f67e59');
    ln('M16 -45L29 -46M14 -43L25 -40','#6d3944',1.45);
  });
  p('M-7 -45Q0 -48 8 -45Q3 -34 -3 -38Z',ink,ink,1.4);
  p('M-4 -41Q2 -43 4 -40Q-1 -36 -4 -41Z','#ec5d75');
  p('M-12 -47Q-10 -56 0 -54Q13 -56 13 -46Q4 -42 0 -47Q-6 -42 -12 -47Z',white,ink,1.33);
  p('M-6 -53Q0 -59 7 -53Q1 -43 -6 -53Z',ink,ink,1.25);
  e(-1,-54,2,.7,white);
}
function pom() {
  for(let n=0;n<11;n++)at(0,0,n*.57,1,1,()=>{
    p('M-4 0L-4 -7L-7 -10L0 -14L4 -11L2 -7L4 0Z',n%2?'#ffcd21':'#ff7935','#b8452f',.78);
    ln('M-2 -11L1 -11','#fff5a2',2);
  });
  e(0,0,6,6,'#ffb20e');
  star(0,0,7);
}
function otter(t) {
  const a=sin(8.13*t);
  at(0,-5*abs(a),.04*a,1,1,()=>{
    for(const s of [-1,1])at(s*18,-25,s*(-.25+.41*a*s),s,1,()=>{
      ln('M-2 0Q9 9 23 -7',ink,12);
      ln('M-2 0Q9 9 23 -7','#bc5b2b',8);

    });
    stamp('otter',[-40,-90,80,95],2,otterHead);
    for(const s of [-1,1])at(s*18,-25,s*(-.25+.41*a*s),s,1,()=>{
      at(22,-6,a*.25,1,1,()=>stamp('pom',[-18,-18,36,36],2,pom));
    });
  });
}
const spectators = [penguin,seal,otter];
function fan(t,i) { spectators[i](t); }

// Promenade kiosk. A hipped tile roof, timber shutters, striped canvas and hand-cut
// lettering keep all three shops legible without depending on a loaded webfont.
const shopPalette=[
  ['#ffd794','#ff542b','#e83032','#8f2144','#1dacab','#165a71','#1a3457'],
  ['#ffe495','#2ddfbc','#02a8b2','#1b698f','#fa6d4a','#b73748','#642653'],
  ['#fff292','#ffbb17','#ea6022','#8c3037','#31aaa7','#1b6080','#162e51']
];
function clayRoof() {
  const edge='#74384b', rng=random(914);
  const extrusion='M-222 -210L-156 -266H154L221 -210Z';
  p(extrusion,v(-267,-202,'#ffb85b','#e7682e','#b43c28'),edge,2.4);
  clip(extrusion,()=>{
    p('M114 -268L225 -264L220 -203H175Z','#9724398e');
    for(let j=0;j<5;j++){
      const y=-266+j*11.6,w=163+j*13.4;
      for(let k=-15;k<=15;k++){
        const a=k*w/14;
        at(a,y,0,1,1,()=>{
          g.transform(1,0,k*.034,1,0,0);
          const light=rng();
          p('M-8 0H7L8 10Q6 16 -5 14L-8 12Z',
            h(-7,7,light>.65?'#b04827':'#8d332b',light>.43?'#ff9651':'#ed6934',light>.48?'#ff6b25':'#d94c27'), '#9c3e33',.71);
          p('M-5 2L-3 10L0 11L-1 5L2 2Z', light>.37?'#ffc981':'#fa7839');
          ln('M-3 13L4 13','#ffb361',.8);
        });
      }
    }
  });
  for(const s of [-1,1]) at(0,0,0,s,1,()=>{
    ln('M126 -264L176 -209','#8c2c37',8);
    ln('M126 -264L176 -211','#ff9236',6);
    ln('M126 -264L174 -212','#ffd48b',2.4);
    ln('M155 -264L220 -209',edge,6);
    ln('M155 -264L220 -209','#ff7a31',4);
  });
  r(-160,-272,320,9,v(-272,-263,'#ffd88a','#ff7b32','#ad3f35'),edge,2,4);
  for(let n=0;n<21;n++)r(-152+n*15,-271,2.15,7,'#a84433');
  r(-221,-211,442,16,v(-211,-195,'#ffeda1','#dd693d','#763f4f'),edge,2.4,1.3);
  ln('M-219 -208H217','#ffeac1',2);
  for(let n=0;n<21;n++)r(-211+n*20.8,-199,10,9,'#7c3e33','#582b42',1.4,2);
}
function wallDetail() {
  const rng=random(599);
  r(-194,-205,388,204,v(-199,0,'#ffd28a','#fff3b7','#f9d99a','#d47e48'),'#674159',2);
  r(-192,-198,376,25,'#7e475a62');
  r(176,-197,17,195,'#a05a4d5e');
  r(-191,-182,11,158,'#ffe9b6');
  for(let j=0;j<100;j++){
    const x=rng()*366-184, y=-184+rng()*173;
    r(x,y,.8+rng()*8,.6+rng()*2,rng()>.57?'#fffbd798':'#ae65563b');
  }
  for(const s of [-1,1])at(0,0,0,s,1,()=>{
    for(let j=0;j<12;j+=2){
      r(178,-186+14*j,17,12,s>0?'#dca678':'#ffe6b1','#c47557',1,1);
      ln('M181 '+(-184+14*j)+'H194','#fff2c4',1.2);
    }
    p('M161 -164L182 -161V-118L164 -98L175 -140Z','#9a51465e');
    r(171,-178,7,151,h(171,178,'#cf6735','#7f4645','#73374d'),'#6a3244',1.2);
    r(168,-178,13,16,'#f1a04e','#753d46',1.35,2);
  });
  r(-196,-30,392,9,v(-30,-20,'#fff7ca','#da7e4f'),'#875149',1.6);
  r(-194,-21,388,21,v(-21,0,'#b06044','#9b5656'),'#713f53',1.7);
  for(let j=0;j<16;j++) {
    r(-193+24*j,-18,22,17,j%4?'#e29460':'#d4825c','#8a4446',1.2,2);
    ln('M'+(-191+24*j)+' -15h17','#ffce83',1.2);
  }
}
function awning(c) {
  const edge='#67364d';
  p('M-196 -157L-158 -121H172L190 -156Z','#64375569');
  for(const s of [-1,1]) at(0,0,0,s,1,()=>{
    p('M156 -184L193 -154L159 -131Z',c[3],edge,1.7);
    ln('M167 -129L195 -154',edge,5);
    ln('M167 -129L195 -154','#efb963',2.8);
    e(166,-129,4,4,c[1],edge,1.4);
  });
  for(let j=-7;j<=7;j++){
    const a=23.75*(j-.5), b=23.75*(j+.5);
    const x=26*(j-.5), u=26*(j+.5);
    const pale=Math.abs(j)%2===0;
    const cloth='M'+a+' -198H'+b+'Q'+(u-.9*j)+' -187 '+u+' -159H'+x+'Q'+(x-.9*j)+' -187 '+a+' -198Z';
    const shade=pale?v(-199,-158,'#ffe7b3','#fff8d5','#ffefc0'):v(-199,-158,c[2],c[1],c[2]);
    p(cloth,shade,pale?'#d49178':c[3],1.3);
    ln('M'+(x+3)+' -162L'+(a+3)+' -195',pale?'#fffdf4':c[0],1.6);
    at(x,-161,0,1,1,()=>{
      p('M0 0H26V9Q13 30 0 9Z',pale?v(0,19,'#fff7ce','#f7d197','#cf876a'):v(0,19,c[1],c[2],c[3]),edge,1.5);
      ln('M1 7Q13 24 25 7',pale?'#fffcec':c[0],1.4);
      ln('M2 1H24','#ffffc4',1.6);
    });
  }
  r(-181,-201,362,7,v(-202,-193,'#ffdfa1','#f0844c','#983f49'),edge,1.9,3);
  ln('M-177 -199H178','#fff8b6',1.4);
}
const shopLetters = {
  C:[26,'M24 7C15 -3 2 3 2 18S15 39 24 30'],
  A:[30,'M2 35L14 3H17L28 35M6 26H24'],
  F:[24,'M2 35V3H23M3 19H20'],
  É:[25,'M23 3H2V35H23M3 19H20M12 -4L18 -8'],
  E:[25,'M23 3H2V35H23M3 19H20'],
  G:[28,'M24 8C16 -3 2 2 2 18Q2 35 15 35Q25 35 26 28V21H18'],
  L:[23,'M2 3V35H22'],
  T:[29,'M1 3H27M14 4V35'],
  O:[29,'M2 19C2 -3 27 -3 27 19S2 41 2 19Z'],
  S:[26,'M22 6Q6 -4 3 10Q2 17 13 19Q28 22 22 31Q15 40 3 31'],
  R:[27,'M2 35V3H14C28 3 28 20 14 20H3M14 21L26 35'],
  B:[27,'M2 3H14C28 3 28 19 14 19H3M14 19C30 19 30 35 14 35H2V3']
};
function shopName(c,i) {
  const name=['CAFÉ','GELATO','SORBET'][i];
  const half=i===0?102:124, edge='#47364d';
  const w=Array.from(name).reduce((a,ch)=>a+shopLetters[ch][0]+10,-10);
  r(-half,-267,2*half,61,c[6],edge,2.7,18);
  r(-half,-272,2*half,61,h(-half,half,c[6],c[5],c[6]),edge,2.3,18);
  r(5-half,-267,2*half-10,51,null,'#ffd980',2,14);
  for(let j of [-1,1]) {
    e((half-12)*j,-241,4.6,4.6,'#ffd672','#71413f',1.7);
    e((half-12)*j-1,-242,1.7,1.7,white);
  }
  const scale = i===0 ? 1 : .9;
  at(-w*scale/2,i===0?-254:-257,0,scale,i===0?.8:.87,()=>{
    for(const ch of name){
      const [width,d]=shopLetters[ch];
      at(0,2.5,0,1,1,()=>ln(d,c[6],8.3));
      ln(d,'#fba542',6.9);
      at(0,-1.2,0,1,1,()=>ln(d,'#fff7bd',5.6));
      g.translate(width+10,0);
    }
  });
}
function shopWindow(c) {
  r(-93,-165,186,98,'#8e4d44','#5a3743',2,4);
  r(-87,-159,174,90,v(-156,-69,'#1c355a','#1a5774','#1c7581'),'#3c3246',1.6,2);
  r(-84,-157,168,35,'#19345398');
  r(-84,-110,168,8,v(-110,-102,'#ffc177','#813d37'),'#4b3147',1.4);
  // Bottles, tins and stacks of cups.
  const rng=random(3871);
  const jars=['#f48b4e','#ffca68','#4be4cc','#fde99f','#38a6c2','#f0756e'];
  for(let j=0;j<8;j++){
    const x=-76+j*12;
    at(x,-112,0,.9,.8+rng()*.7,()=>{
      p('M-5 0V-10L-2 -13V-19H2V-13L5 -10V0Z',jars[j%6],ink,1.2);
      r(-3,-8,6,6,'#ffedab');
      r(-3,-19,6,2,'#ee9239');
      ln('M-3 -11V-9',white,.8);
    });
  }
  for(let i=0;i<2;i++)at(33+i*25,-112,0,1,1,()=>{
    for(let j=0;j<(i===1?2:3);j++)at(0,-j*6,0,1,1,()=>{
      e(8,-5,4,3,null,'#ffe0ab',2);
      p('M-9 -10H7L4 0H-5Z','#fff6c1','#914b4a',1.1);
      r(-7,-8,13,2,c[2]);
    });
  });
  for(let j of [-1,1])at(0,0,0,j,1,()=>{
    r(90,-161,31,96,h(90,122,c[5],c[4]),c[6],1.7,2);
    for(let n=0;n<10;n++){
      r(93,-146+n*8,25,6,v(-146+n*8,-140+n*8,c[4],c[5]),c[6],.9,1);
    }
    ln('M92 -141V-72','#fff2b679',1.3);
    r(88,-90,10,5,'#ffbe5a',c[6],1.1,1);
  });
  // A glass cooler and a tray of citrus.
  r(-69,-94,44,21,'#83ccce','#173e5a',1.5,4);
  r(-67,-92,40,9,'#adece1');
  p('M-66 -80L-60 -92H-55L-61 -80ZM-44 -78L-38 -92H-34L-40 -78Z',white);
  e(-47,-80,6,6,c[2],c[6],1.4);
  e(-48,-81,1.8,1.8,white);
  for(let j=0;j<8;j++){
    const x=7+(j%5)*11+(j>4?5:0), y=-77-(j>4?9:0);
    e(x,y,6,6,j%3===0?'#ffce17':'#fd761e','#9f432a',1.3);
    e(x-1.6,y-2.2,1.7,1.4,'#ffe87b');
    if(j>4)e(x+4,y-5,4,1.8,'#5ba339','#235046',.76,-.55);
  }
  p('M-6 -78H63L57 -67H0Z','#f4e3ae','#7b393e',1.45);
  p('M-108 -66L-92 -54L-84 -41L-79 -54H83L94 -45L105 -61L108 -66Z','#95495948');
  r(-111,-74,222,10,v(-74,-65,'#fff6ca','#eda05a','#965447'),'#693447',1.6,2);
  for(const x of [-92,-23,76]){
    p('M'+x+' -64h15l-15 17Z','#b26342','#723d3c',1.25);
  }
  ln('M-105 -72H106',white,1.5);
}
function pot(x,y,scale,i) {
  const rng=random(551+i);
  at(x,y,0,scale,scale,()=>{
    for(let j=0;j<5;j++)leafBranch(-8+j*4,-30,-.91+j*.42,.65+rng()*.3,rng,j%2,1);
    for(let j=0;j<8;j++)
      bloom(-30+j*8,-50-17*sin(PI*j/7)+rng()*8,rng(),.55+rng()*.35,i,j%2);
    p('M-20 -33H20L15 -1H-15Z',h(-19,18,'#d74826','#fc9a46','#b44223','#8a3c39'),'#5a3441',2.3);
    p('M-18 -26L-8 -22L16 -21L18 -31H-18Z','#7439496b');
    r(-23,-37,46,9,h(-23,23,'#d2492d','#ffb557','#d75b2f','#893b34'),'#673b47',1.75,2);
    ln('M-18 -34H2M-12 -19L-10 -5','#ffdc7f',1.8);
    e(-6,-19,1.8,1.8,'#fff2bf');
  });
}
function chalkMenu(c,i) {
  at(137,-1,.086,1,1,()=>{
    const edge='#5c3439';
    r(-30,-77,60,78,'#b76832',edge,2,2);
    r(-25,-70,50,64,'#174252',edge,1.7);
    r(-31,-77,62,7,'#ffb755',edge,1.55,2);
    ln('M-28 -65V-9M-29 -74H23','#ffdd8e',1.3);
    ln('M-16 -23H4M-16 -17H8M10 -23H16M13 -17H16',cream,1.9);
    star(-14,-53,4,c[0]);
    star(15,-38,3.8,c[0]);
    if(i===0) {
      e(13,-43,5,4,null,cream,2.1);
      p('M-12 -49H10L7 -35H-8Z',cream);
      ln('M-13 -32H13',white,1.46);
      ln('M-4 -52Q-11 -56 -6 -61M3 -53Q9 -57 5 -61',white,1.4);
    } else {
      p('M-9 -46H8L0 -29Z','#ffba64',cream,1.3);
      for(const [x,y,d] of [[-5,-50,'#fdf6bb'],[5,-50,'#ee6c85'],[0,-57,'#85dcc1']])e(x,y,6,6,d,cream,1.3);
    }
  });
}
function shop(i) {
  const c=shopPalette[i], edge='#543543';
  // Chimney and a fish weathervane.
  r(-144,-297,28,47,v(-298,-248,'#ffdd9c','#ffbe7e','#db834a'),edge,1.8);
  r(-126,-297,9,47,'#d56d4c');
  for(let j=0;j<2;j++)r(-143+j*8,-290+j*9,8,4,'#ed9563');
  r(-148,-303,35,10,v(-303,-293,'#ffb751','#e5552e'),edge,2,2);
  ln('M-146 -301H-116',cream,1.6);
  ln('M108 -266V-308M80 -284H136',edge,3.5);
  ln('M108 -266V-308M80 -284H136','#f6a434',1.65);
  p('M93 -304L77 -315L79 -291ZM91 -304Q113 -324 133 -304Q113 -286 91 -304Z',
    v(-315,-292,'#fff08c','#ffc135','#db7421'),edge,1.75);
  e(124,-306,2.7,2.7,edge);
  ln('M117 -311Q113 -304 117 -297',edge,1.55);
  ln('M103 -308L109 -310','#fffbc4',1.8);
  wallDetail();
  clayRoof();
  shopWindow(c);
  awning(c);
  shopName(c,i);
  for(const side of [-1,1])at(0,0,0,side,1,()=>{
    ln('M144 -157V-122',edge,1.7);
    p('M136 -121L144 -127L152 -121V-98L144 -92L136 -98Z',
      h(136,152,c[2],cream,c[2]),edge,1.4);
    r(137,-125,14,5,edge,null,1,1.5);
    r(137,-99,14,5,edge,null,1,1.5);
    ln('M135 -110H153',edge,1.2);
  });
  pot(-192,-3,1.09,i);
  pot(-144,0,.72,(i+2)%3);
  pot(199,-2,.99,(i+1)%3);
  chalkMenu(c,i);
}
function shack(t,i) {
  stamp('shack'+i,propBounds.shack,1.55,()=>shop(i));
  for (const x of [-144,144]) {
    const light=g.createRadialGradient(x,-110,0,x,-110,23);
    light.addColorStop(0,'#ffe68bcd');light.addColorStop(1,'#ff9b2700');
    e(x,-110,24,24,light);
  }
  star(93,-307,4+4*cos(t*2.7),white,.18);
  star(-82,-263,4-4*cos(t*2.7),white,-.25);
}
