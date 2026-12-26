import * as T from './three.module.min.js';

const {sin,cos,PI}=Math;
const step=(t,low,high)=>T.MathUtils.smoothstep(t,low,high);

// Cock the finger back, close in 75 ms and relax more gradually.
export function snapPhase(t){
  if(t<0||t>=1.08)return {grip:0,reach:0};
  const reach=step(t,0,.27)-step(t,.41,1.08);
  const grip=-.4*step(t,0,.19)+1.4*step(t,.19,.265)-step(t,.438,.985);
  return {grip,reach};
}

export function pose(model,t,snapTimes,lookX,lookY,still=false) {
  const drift=still?0:1;
  for(let j=0;j<2;j++) {
    const {side,main,jaw,axis}=model.pincers[j];
    const {grip,reach}=snapPhase(snapTimes[j]);
    const swing=drift*(.014*sin(t*1.52+j*4)+.007*cos(t*2.52+j*2));
    main.rotation.set(-.112*reach+swing,
      side*(-.078*reach+.013*sin(t*1.01+side)*drift),side*(-.071*reach+.61*swing));
    jaw.quaternion.setFromAxisAngle(axis,-.315*grip+drift*.019*sin(t*2.15+3*j));
    const flick=drift*(.078*sin(t*3.71+j)+.024*sin(t*7.8+side)+.15*step(sin(t*1.225+side),.79,1));
    model.feelers[j].rotation.set(flick-.12*reach-.08*lookY,.16*lookX+side*.078*drift*sin(t*2.8+j),0);
    model.eyes[j].rotation.set(-.035*drift*cos(t*2.41+j)+.13*lookY-.11*reach,.26*lookX,-.12*lookX);
  }
}

export function shortestArc(start,end){
  return start+T.MathUtils.euclideanModulo(end-start+PI,PI*2)-PI;
}

export function framing(width,height) {
  const aspect=width/height;
  const pixels=width<700 ? 9.39 : 10.36;
  const span=Math.max(pixels/aspect, width<700?6.28:6.68);
  const shift=width<700?.06:.036;
  const distance=15.4;
  return {distance,shift,fov:T.MathUtils.radToDeg(2*Math.atan(.5*span/distance))};
}

export const home={target:[0,.641,.414],azimuth:-.13,polar:.941,distance:15.4};
export const anatomy=[
  {name:'Carapace',label:'Shell',description:'The rigid upper shell shields the gills and internal organs. Small teeth line its front edge.',
    at:[.135,1.694,-.164],target:[0,1.10,.18],azimuth:.1,polar:.495,distance:10.85},
  {name:'Compound eyes',label:'Eyes',description:'Each eye sits on a movable stalk. Its many tiny lenses give the crab a wide field of view.',
    at:[.58,1.319,1.236],target:[.19,1.13,1.10],azimuth:.12,polar:1.168,distance:6.76},
  {name:'Pincers',label:'Claws',description:'The movable finger closes against the fixed one to grip food. Tap either claw to see it snap.',
    at:[-1.866,1.266,2.489],target:[-1.54,.873,2.183],azimuth:-.56,polar:1.154,distance:7.43},
  {name:'Walking legs',label:'Legs',description:'Four pairs of jointed legs support the body. The narrow, pointed tips grip the seabed.',
    at:[2.78,1.219,-.29],target:[2.57,.82,-.193],azimuth:.702,polar:.804,distance:9.78},
  {name:'Abdomen',label:'Underside',description:'The segmented abdomen folds flat against the underside of the crab, between the legs.',
    at:[0,.184,-.14],target:[0,.44,.03],azimuth:-.05,polar:2.79,distance:9.68}
];
