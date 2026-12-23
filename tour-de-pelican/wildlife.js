// Wildlife is drawn in the same world units as the bicycle. The waterline
// passes through the local origin. Everything is a function of the shot's phase.
const {sin,cos,min,max,PI,atan2} = Math;
const INK='#0d2b50', WHITE='#fffef5', FOAM='#ecffff', SEA='#27ddee';

const speckles=[[-49,15,2.6],[-42,12,1.5],[-40,18,3.8],[-34,19,1.5],[-30,16,2.5],[-13,17,3.6],[-22,19,1.6],[-7,12,1.4],[2,14,2.4],[9,9,1.6],[13,13,3.3],[23,9,1.7],[29,7,2.7]];
const bumps=[[81,-48,3.8],[95,-46,3.7],[107,-43,3.4],[118,-41,3.8],[128,-37,3.35],[137,-32,3.1],[144,-27,3.35]];
const paths=new Map();
const layers=new Map();
const pleats=[];
const unit=x=>max(0,min(1,x));
function ease(x,a=0,b=1){
  const u=unit((x-a)/(b-a));
  return u*u*(3-2*u);
}
function get(d) {
  if(typeof d!=='string') return d;
  let p=paths.get(d);
  if(!p) {p=new Path2D(d);paths.set(d,p);}
  return p;
}

export function drawPod(ctx,phase,variant=0) {
  if(!(phase>0&&phase<1)) return;
  const whale=variant===1;
  const p=phase;
  const m=ctx.getTransform(), scale=Math.hypot(m.a,m.b);
  const fine=scale>.5;
  ctx.save();
  ctx.lineJoin=ctx.lineCap='round';

  // Keep the many ink strokes on the face, flippers and foam as small
  // transparent layers. The moving silhouette and waterline stay vector.
  function layer(key,x,y,w,h,paint){
    if(scale>1.36)return paint();
    let image=layers.get(key);
    if(!image){
      const d=1.5;
      if(typeof OffscreenCanvas!=='undefined')image=new OffscreenCanvas(w*d,h*d);
      else if(typeof document!=='undefined'){
        image=document.createElement('canvas');
        image.width=w*d;image.height=h*d;
      }else return paint();
      const target=ctx,pen=image.getContext('2d');
      if(!pen)return paint();
      ctx=pen;
      ctx.scale(d,d);
      ctx.translate(-x,-y);
      ctx.lineJoin=ctx.lineCap='round';
      paint();
      ctx=target;
      if(image.transferToImageBitmap)image=image.transferToImageBitmap();
      layers.set(key,image);
    }
    ctx.drawImage(image,x,y,w,h);
  }
  ctx.imageSmoothingEnabled=true;
  if(scale<.57)ctx.imageSmoothingQuality='medium';

  function shape(d,fill,width=0,stroke=INK) {
    const path=get(d);
    if(fill){ctx.fillStyle=fill;ctx.fill(path);}
    if(width){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke(path);}
    return path;
  }
  function line(d,w,c=INK){shape(d,null,w,c);}
  function gradient(x,y,u,v,...colors) {
    const g=ctx.createLinearGradient(x,y,u,v);
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
    return g;
  }
  function oval(x,y,rx,ry,c,angle=0) {
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,angle,0,PI*2);
    ctx.fillStyle=c;ctx.fill();
  }
  function save(x=0,y=0,angle=0,sx=1,sy=sx){
    ctx.save();ctx.translate(x,y);
    if(angle)ctx.rotate(angle);
    if(sx!==1||sy!==1)ctx.scale(sx,sy);
  }
  function clip(d){ctx.save();ctx.clip(get(d));}
  function glint(x,y,size){
    save(x,y,0,size);
    shape('M0 -1.5 L.18 -.2 L1.1 0 L.18 .2 L0 1.5 L-.18 .2 L-1.1 0 L-.18 -.2Z',WHITE);
    ctx.restore();
  }

  function sheen(x,y,s,u,start,duration){
    const t=(u-start)/duration;
    if(t>0&&t<1)glint(x,y,s*sin(PI*t)**2);
  }

  function flukes(dark,light) {
    layer(dark,-42,-32,52,62,()=>{
      // The foreshortened blades are staggered in depth.
      shape('M6 -3 C-4 -14 -15 -25 -34 -27 Q-37 -26 -33 -23 C-24 -17 -28 -9 -18 -3 Q-25 -2 -23 2 Q-13 6 6 3Z',dark,2.9);
      shape('M-29 -23 Q-20 -17 -20 -10 Q-15 -4 -9 -5 Q-17 -19 -29 -23Z',light);
      shape('M6 4 Q-3 16 -21 19 Q-32 19 -38 25 Q-35 16 -29 12 Q-24 0 -12 -3 Q-3 -7 6 -4Z',gradient(-18,-5,-12,21,light,dark),2.85);
      shape('M-30 15 Q-22 8 -11 9 L-16 7 Q-11 0 1 -3 Q-19 -3 -30 15Z',light);
      line('M-19 4 Q-16 1 -10 0',1.8,'#b7edff');
    });
  }

  // The flukes throw a separate, finer trail. Each drop takes a little
  // of the tail's upward velocity, slows, then falls behind the animal.
  function trail(u,x,y,size,offset=0){
    if(u<.355||u>.758)return;
    const gain=ease(u,.355,.445)*(1-ease(u,.55,.758));
    save(x,y,0,size);
    ctx.globalAlpha*=gain*.93;
    for(let i=0;i<8;i++){
      const age=(u*4.9+i*.381+offset)%1;
      const r=(.97+i%3*.57)*sin(PI*age)**.7;
      const dx=-age*(41+27*cos(12*i))+7*sin(4*i);
      const dy=age*(58*age+36+17*sin(i*1.8));
      oval(dx,dy,r,r*(1.15+.56*age),i%4?FOAM:'#51efff',.3);
    }
    ctx.restore();
  }

  function dolphin(u,calf=false) {
    if(u<=0||u>=1)return;
    const age=u-.5;
    const s=calf ? .58 : 1;
    const x=(calf?-166:0)+244*s*age;
    const y=s*(123-4*237*u*(1-u));
    const a=atan2(1840*age,244)*.45+age*1.16+.06;
    const blue=calf?'#1377ae':'#155c9e';
    const light=calf?'#4edce9':'#25c3dc';
    const flex=sin(u*PI)*23+sin(u*10.4-2)*6;
    const tailX=-81+.23*flex, tailY=5+flex;
    const flap=-.014*flex+.18*sin(u*11+1);
    if(!calf||fine){
      trail(u,x+s*((tailX-19)*cos(a)-tailY*sin(a)),y+s*((tailX-19)*sin(a)+tailY*cos(a)),s,calf ? .35 : 0);
    }
    save(x,y,a,s);
    save(tailX,tailY,flap,1,.77+.16*cos(u*PI*2));
    flukes(blue,'#299ec5');
    ctx.restore();

    // Far pectoral fin and swept dorsal.
    save(23,9,.17*sin(PI*2*u));
    shape('M8 -4 Q8 21 -10 29 Q-16 32 -14 24 L-12 0Z',blue,3.2);
    ctx.restore();
    layer('dorsal'+blue,-46,-58,58,52,()=>{
      shape('M-32 -11 C-28 -29 -28 -38 -39 -48 Q-42 -52 -35 -52 C-18 -51 -3 -39 7 -21Z',gradient(-32,-50,-12,-12,blue,'#2191c3'),3.2);
      shape('M-36 -49 Q-25 -44 -18 -28 L-22 -26 Q-25 -41 -36 -49Z',light);
    });

    const skin=new Path2D(get('M-23 -20 C-5 -26 18 -31 46 -27 Q66 -25 73 -15 Q77 -9 83 -8 L96 -7 C106 -6 106 2 97 4 Q85 9 73 9 C57 23 10 29 -21 18'));
    skin.bezierCurveTo(-40,12+flex*.17,-55,tailY+1,tailX,tailY+6);
    skin.quadraticCurveTo(tailX-4,tailY,tailX,tailY-5);
    skin.bezierCurveTo(-56,tailY-7,-50,-10+flex*.12,-23,-20);
    skin.closePath();
    clip(shape(skin,gradient(0,-29,3,21,light,'#269acb',blue,'#194e94')));
    // Pale swept marking links the eye to the changing curvature of the tail.
    const belly=new Path2D(get('M107 0 Q98 2 81 1 Q65 -2 58 2 C32 12 13 8 -12 7'));
    belly.bezierCurveTo(-41,5,-58,tailY+1,tailX-4,tailY+1);
    belly.lineTo(-93,70);belly.lineTo(110,70);belly.closePath();
    shape(belly,gradient(0,0,0,27,WHITE,'#d7f6fc','#6fbee6'));
    layer('swimmer',-42,-30,148,42,()=>{
      shape('M-38 -3 Q-9 -12 7 -9 C24 -6 36 -11 49 -5 Q34 -2 28 1 C13 -4 -18 -6 -38 -3Z','#46cbe1');
      shape('M-8 -21 Q20 -31 46 -25 Q57 -22 62 -18 Q33 -25 -8 -21Z','#8ce9f4');
      line('M28 -24 Q40 -24 47 -22 M54 -20 L55 -19.5',2.45,WHITE);
      line('M79 -5 L92 -4',2.4,'#82e5ee');
      oval(-15,-12,4.6,1.8,'#79ddeb',-.28);
      oval(-24,-8,2.6,1.45,'#79ddeb',-.3);
      line('M63 -.4 Q76 7 100 .7',2.3);
      line('M61 1.2 Q61 -1.8 65 -1.7',1.9);
      line('M44 -18 Q49 -21 54 -19',1.8);
      oval(51,-10,6.28,6.5,'#dcfaff');
      oval(51,-10.5,5.45,5.8,INK);
      oval(52.4,-12.3,2.14,2.03,WHITE);
      oval(49.5,-7.5,1.04,.94,'#83deff');
    });
    ctx.restore();line(skin,3.45);
    sheen(34,-24,calf?5:6.5,u,.31,.16);

    // The near fin tucks backward on entry.
    save(20,8,-.25*cos(u*2*PI)+.15);
    layer('flipper'+blue,-48,-8,62,50,()=>{
      shape('M-12 -3 Q-23 23 -39 30 Q-45 33 -39 36 C-20 38 3 19 10 5',gradient(-7,0,-13,36,'#267fba',blue,'#113f7a'),3.25);
      shape('M-11 1 Q-15 17 -31 29 Q-12 20 -6 5Z',light);
    });
    ctx.restore();
    ctx.restore();
  }


  function humpback(u) {
    if(u<=0||u>=1)return;
    const x=-78+171*u;
    const y=165-4*323*u*(1-u);
    // Launch nose-first. Roll sideways and present the broad flank to the sea
    // on landing. The drag on the flukes delays the motion of the tail stock.
    const roll=ease(u,.44,.89);
    const a=-1.24+.32*u+.285*ease(u,.07,.5)+.942*roll;
    const drag=sin(PI*u);
    const tailX=-132+10*drag;
    const tailY=4*drag-34*roll+7*sin(10*u);
    trail(u-.045,x+(tailX-21)*cos(a)-tailY*sin(a),y+(tailX-21)*sin(a)+tailY*cos(a),1.38);
    save(x,y,a);
    save(tailX,tailY,.04*drag+.64*roll,1.4,1.57);
    flukes('#0e264b','#385a80');
    ctx.restore();

    // Long tapered far flipper, seen from above.
    save(38,-13,-.29+.37*drag-.38*roll);
    layer('far',-72,-142,94,154,()=>{
      shape('M16 1 C17 -31 -9 -101 -61 -135 Q-70 -141 -67 -131 L-63 -119 L-64 -111 L-57 -96 L-58 -89 L-50 -77 C-47 -51 -33 -14 -12 7Z',
        gradient(-58,-126,11,-22,'#95dce8','#437498','#1a3e6b'),3.85);
      shape('M-65 -133 Q-40 -114 -21 -78 Q-49 -112 -57 -104 L-61 -113 L-58 -116Z','#dcfcff');
      line('M-51 -117 Q-31 -103 -14 -72',2.45,'#70bfdc');
      oval(-44,-89,4.2,2.1,'#38678d',.94);
      oval(-49,-97,2.4,1.7,'#38678d',.7);
    });
    ctx.restore();

    // The short hump and hooked dorsal precede the flexing tail.
    shape('M-92 -9 Q-89 -23 -98 -27 C-76 -32 -73 -19 -61 -17 L-42 -5Z','#193c66',3.65);
    const skin=new Path2D(get('M-56 -27 C-13 -50 53 -58 96 -47 C115 -45 140 -40 148 -24 Q159 -6 145 15 C131 43 90 61 47 60 C8 59 -28 42 -56 28'));
    skin.bezierCurveTo(-85,16+tailY*.6,-105,tailY+9,tailX,tailY+8);
    skin.quadraticCurveTo(tailX-9,tailY,tailX,tailY-12);
    skin.bezierCurveTo(-102,tailY-10,-79,-16+tailY*.42,-56,-27);
    skin.closePath();
    clip(shape(skin,gradient(25,-50,20,45,'#366d93','#183d67','#102446','#0b1c3e')));
    layer('belly',-102,-64,276,138,()=>{
      shape('M-49 -25 Q36 -70 109 -44 C45 -49 -2 -32 -33 -22Z','#4c8eb0');
      shape('M-36 -30 Q31 -58 93 -46 Q18 -46 -36 -30Z','#9edff0');
      shape('M-95 2 C-43 -17 -14 -32 37 -30 C-1 -24 -8 -6 -37 -11 Q-62 -11 -95 2Z','#20527b');
      shape('M-86 10 Q-36 13 -15 -3 Q-45 3 -48 3 Q-29 -14 -5 -12 C-25 1 11 -9 36 -7 L115 8 L-26 37Z','#102444');

      // White pleated underside and the leading edge of the lower jaw.
      const throat='M-81 17 Q-52 29 -15 26 Q17 17 42 13 Q45 2 65 5 Q108 14 150 -10 L166 4 L121 61 L92 67 L14 68 L-59 35Z';
      clip(shape(throat,gradient(117,4,22,44,WHITE,'#effefb','#c1e1ed','#76adce')));
      shape('M-36 43 Q74 72 159 -1 L155 46 L79 75 L-34 61Z','#97cce1');
      for(let i=0;i<8;i++){
        if(!pleats[i]){
          const seam=new Path2D();
          seam.moveTo(147-i*.18,-7+i*4.15);
          seam.bezierCurveTo(124-i*.28,12+i*4.6,88-i,10+i*8.15,32-i*4,11+i*6.2);
          pleats[i]=seam;
        }
        line(pleats[i],i%2?1.38:1.75,i>5?'#6191b2':'#70a6c3');
      }
      ctx.restore();
      // Luminous patches and barnacle flecks just above the waterline.
      for(const [x0,y0,r] of speckles) oval(x0,y0,r,r*.75,'#8dc6df',-.26);
      line('M-55 -17 Q-33 -30 -5 -35 M-.5 -36 L5 -37',1.8,'#689cc3');
      line('M57 -42 Q80 -43 92 -39',2.65,'#71a4c4');
    });
    ctx.restore();line(skin,4.15);

    layer('face',27,-57,130,86,()=>{
      // Tubercles around the rostrum are characteristic of humpbacks.
      for(const [x0,y0,r] of bumps){
        oval(x0,y0,r+1.4,r+1.3,INK);
        oval(x0,y0+.7,r,r,'#5087ad');
        oval(x0,y0-1.1,r*.48,r*.35,'#b3ecf2');
      }
      shape('M62 2 Q98 15 147 -10 Q92 24 62 2Z',INK,2.5);
      line('M61 6 Q60 .65 66 -.35',3.35);
      line('M78 11 Q98 15 119 10',2.3,WHITE);
      line('M34 -15 Q41 -21 49 -20',3.4);
      shape('M33 -6 Q41 -17 55 -9 C53 6 36 6 33 -6Z','#6192b7');
      oval(45,-6,9.3,8.6,INK);
      oval(45,-6,7.65,6.87,'#57b0d7');
      oval(45.75,-7.2,6.54,6.21,'#061b35');
      oval(48,-9.6,2.82,2.42,WHITE);
      oval(42,-3.3,1.25,1,'#bdf5ff');
    });
    // Pale, scalloped near flipper. Its tip bends as water resistance gives way.
    save(27,26,.17-.55*drag+.85*roll);
    layer('flipper',-45,-11,86,164,()=>{
      const fin='M-19 0 C-30 20 -29 76 -39 131 Q-41 140 -37 146 Q-24 145 -8 129 Q-5 128 -3 122 L5 114 Q12 113 12 104 Q21 97 20 85 Q30 73 27 60 Q35 50 31 39 Q39 31 30 18 Q24 4 12 0';
      clip(shape(fin,gradient(-30,109,25,17,'#73a9c7','#cef2f5','#fffef3')));
      shape('M-30 -3 Q-5 14 -14 59 L-26 115 Q-26 127 -37 142 L-55 129Z','#76aed0');
      shape('M27 21 C22 60 17 108 -37 145 Q-2 134 28 102 L47 29Z','#feffed');
      for(let i=0;i<6;i++) oval(-4+7*sin(1.3*i)-3.4*i,28+i*16,3+i%2,1.8,'#6da4c3',1.25);
      line('M19 21 Q28 47 12 81',4.7,WHITE);
      ctx.restore();
      line(fin,3.8);
      line('M-20 1 Q-10 -10 8 -4',2.85,'#5686a9');
    });
    ctx.restore();

    sheen(98,-46,8.8,u,.42,.13);
    sheen(-42,-26,5.8,u,.54,.11);
    // Air and fine mist leave the blowhole as the head first clears the water.
    const blow=unit((u-.1)/.38);
    if(blow>0&&blow<1) {
      save(66,-48,-a-.31);
      ctx.globalAlpha*=ease(blow,0,.07)*(1-ease(blow,.49,1));
      const h=57*sin(blow*PI*.72);
      save(0,0,0,1,h/55);
      shape('M-4 0 Q-6 -54 -36 -49 Q-9 -68 -1 -26 Q4 -61 24 -57 Q7 -51 3 0Z','#e7ffffd4');
      shape('M-2 0 Q-10 -59 -28 -52 Q-8 -63 1 -19 L2 0Z','#75edff');
      ctx.restore();
      for(let i=0;i<17;i++){
        const s=(i%2?1:-1)*blow;
        const x=s*(23+29*sin(2.4*i)),y=-h*(.78+.21*cos(i*4.2))+i%4;
        oval(x,y,1.3+i%3,.9+i%2,FOAM);
      }
      ctx.restore();
    }
    ctx.restore();
  }


  function ripple(x,t,size){
    save(x,0,0,size*(.43+.75*ease(t,0,.72)+.4*t),size*(.6+.64*t));
    ctx.globalAlpha*=ease(t,0,.075)*(1-ease(t,.43,1));
    layer('rings',-104,-14,208,32,()=>{
      oval(0,0,74,7.2,'#0177a785');
      oval(1,-2,62,4.7,'#3fe2f2ca');
      line('M-87 -2 C-79 -9 -34 -10 -3 -10 M19 -10 L34 -9 M45 -9 Q94 -6 92 0 M-96 -.5 Q-100 5 -61 8 M-49 10 Q28 14 67 8 M78 6 Q89 5 97 2',2.2,'#b8ffff');
      line('M-66 1 Q-30 9 50 4 M-78 3 L-72 4',2.5,FOAM);
    });
    ctx.restore();
    if(t>.21){
      save(x,0,0,size*(1.17+.54*t),size*(.77+.64*t));
      ctx.globalAlpha*=.78*ease(t,.21,.37)*(1-ease(t,.43,.98));
      line('M-96 1 Q-92 6 -54 8 M-41 10 L-22 11 M4 11 Q73 12 95 3',1.7,FOAM);
      ctx.restore();
    }
  }

  // The foam shears sideways as it collapses. Each jet has a different
  // launch speed, so the white tips lead the falling curtain of water.
  function jet(dir,t,height){
    const u=t*(dir<0 ? 1.38 : 1.55);
    if(u<=0||u>=1)return;
    const rise=4*u*(1-u), spread=.23+.48*ease(u,0,.24)+.65*u;
    save(0,1.8,0,dir*spread,rise*height);
    ctx.globalAlpha*=1-ease(u,.72,1);
    layer('jet',-8,-56,104,68,()=>{
      shape('M-5 0 Q10 -7 18 -34 C20 -43 26 -41 26 -33 Q27 -22 31 -22 C34 -25 36 -46 53 -51 Q64 -55 57 -44 Q42 -34 44 -16 Q49 -28 67 -29 Q78 -29 70 -24 Q58 -19 57 -12 Q68 -17 77 -15 Q81 -13 76 -11 Q66 -8 65 -5 L91 -1 Q50 8 -5 0Z','#22b8da');
      shape('M-3 -2 Q10 -9 18 -34 C20 -43 26 -41 26 -33 Q27 -22 31 -22 C34 -25 36 -46 53 -51 Q64 -55 57 -44 Q42 -34 44 -16 Q49 -28 67 -29 Q78 -29 70 -24 Q58 -19 57 -12 Q68 -17 77 -15 Q81 -13 76 -11 Q62 -9 60 -3 Q47 2 15 0Z','#80f5fc');
      shape('M2 -4 C9 -9 16 -24 18 -34 C20 -43 26 -41 26 -33 Q22 -34 23 -27 Q16 -30 16 -18 Q16 -10 2 -4 M27 -10 C36 -26 33 -44 53 -51 Q64 -55 57 -44 Q49 -41 48 -34 Q42 -35 40 -27 Q40 -19 27 -10 M42 -9 Q48 -27 67 -29 Q78 -29 70 -24 Q57 -22 54 -16 Q50 -19 42 -9 M51 -6 Q67 -19 77 -15 Q81 -13 76 -11 Q63 -11 51 -6Z',FOAM);
      shape('M15 1 Q27 -4 33 -12 Q31 -5 38 -7 Q37 -3 50 -2Z',SEA);
    });
    ctx.restore();
  }

  function splash(x,t,size,height){
    if(t<=0||t>=.93)return;
    save(x,0,0,size);
    ctx.globalAlpha*=ease(t,0,.045)*(1-ease(t,.69,.93));
    jet(-1,t,height);
    jet(1,t,height*.77);
    save(0,2.4,0,.41+.42*ease(t,0,.13)+.6*t,.65+.44*sin(PI*t));
    layer('foam',-92,-18,186,26,()=>{
      shape('M-88 0 Q-72 -2 -67 -5 Q-61 -8 -55 -6 Q-48 -11 -34 -6 Q-29 -14 -19 -9 Q-13 -6 -11 -8 Q-1 -16 11 -9 Q18 -5 23 -7 Q33 -13 40 -8 Q54 -10 61 -6 Q66 -5 67 -3 L90 0 Q56 2 38 1 Q5 6 -30 2Z',FOAM);
      shape('M-54 -3 Q-42 -9 -36 -3 Q-31 -6 -25 -3 Q-35 0 -54 -3 M-23 0 Q-13 -6 1 -2 Q15 -6 23 -2 Q16 1 -23 0 M41 -3 Q47 -8 59 -3Z',SEA);
    });
    ctx.restore();

    const count=fine?22:14;
    const white=new Path2D(),blue=new Path2D();
    for(let i=0;i<count;i++){
      const u=(t-.018*(i%7))*(1.31+.3*cos(i*4.2));
      if(u<=0||u>=1)continue;
      const dir=i%2?1:-1,z=.5+.5*cos(i*2.7+.3);
      const h=(46+57*z)*height;
      const vx=dir*(81+57*sin(22+i));
      const dx=dir*(13+5*(i%5))+vx*u,dy=-4*u*(1-u)*h;
      const r=(1.9+.61*(i%4))*(1-u*.58);
      const theta=atan2((8*u-4)*h,vx);
      const drops=i%4?white:blue,rx=r*(1.1+1.55*Math.abs(2*u-1));
      drops.moveTo(dx+rx*cos(theta),dy+rx*sin(theta));
      drops.ellipse(dx,dy,rx,r,theta,0,2*PI);
      if(fine&&i<3&&u>.26&&u<.72)glint(dx,dy,5.8*sin(PI*(u-.26)/.46));
    }
    shape(blue,'#62f9ff');
    shape(white,FOAM);
    ctx.restore();
  }

  // Impulses are timed to each nose, flipper and tail crossing the surface.
  function water(foreground){
    const event=(x,start,duration,size,h=1)=>{
      const t=(p-start)/duration;
      if(t<=0||t>=1)return;
      if(foreground)splash(x,t,size,h);
      else ripple(x,t,size);
    };
    if(whale){
      event(-50,.058,.52,1.59,1.11);
      event(-89,.26,.34,.92,.79);
      event(113-64*ease(p,.475,.606),.493,.304,.75,.95);
      event(118,.628,.372,1.64,1.34);
      event(-21,.691,.302,1.31,1.46);
    }else{
      event(-88,.091,.453,1,.96);
      event(-216,.205,.384,.59,1.13);
      event(98,.595,.402,1,1.07);
      event(-111,.679,.321,.61,1.04);
    }
  }
  water(false);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-460,-420,920,420);
  ctx.clip();
  if(whale)humpback((p-.054)/.756);
  else{
    dolphin((p-.187)/.698,true);
    dolphin((p-.074)/.746);
  }
  ctx.restore();
  water(true);
  ctx.restore();
}
