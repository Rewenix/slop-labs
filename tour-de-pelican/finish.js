import {clamp, mix, smooth} from './routes.js';
import {BIKE_SCALE, FLIP_TIME} from './race.js';

// The score and clock stop at the stripe. The camera follows a separate pose
// so riders can land a jump, freewheel into the crowd and wave to the stands.
export function finishPose(atLine,age,quiet=false){
  const pose=Object.create(atLine);
  const t=Math.max(0,age);
  const coast=1-Math.exp(-1.47*t);
  const advance=coast*clamp(atLine.vx*.57,232,392);
  pose.x+=advance;
  pose.vx=atLine.vx*(1-coast);
  pose.spin+=advance/(42*BIKE_SCALE);
  pose.pedal+=2.52*coast;
  pose.floor=(pose.course.at(pose.x-47)+pose.course.at(pose.x+47))*.5;
  pose.groundAngle=Math.atan(pose.course.slope(pose.x,47));
  const motion=t*.81;
  pose.vy=atLine.vy+motion*2050;
  pose.y=atLine.y+motion*(atLine.vy+1025*motion);
  pose.grounded=atLine.grounded||pose.vy>=0&&pose.y>=pose.floor;
  if(pose.grounded){
    pose.y=pose.floor;
    pose.vy=0;
  }
  pose.angle=mix(atLine.angle,pose.groundAngle,smooth(clamp(t*2.7)));
  pose.gliding=atLine.gliding*(1-clamp(t*2.1));
  pose.squeeze=atLine.squeeze*(1-clamp(t*4.6));
  pose.flip=atLine.spinning?atLine.flip+motion/FLIP_TIME:0;
  pose.spinning=atLine.spinning&&pose.flip<1&&!pose.grounded;
  if(!pose.spinning)pose.flip=0;
  pose.wobble=0;
  pose.bonk=0;
  pose.invincible=0;
  pose.boost=Math.max(0,Math.min(.2,atLine.boost)-t);
  const up=smooth(clamp((t-.35)/.48));
  const down=smooth(clamp((t-1.11)/.43));
  const firstOnRoad=atLine.grounded?0:(atLine.vy+Math.sqrt(Math.max(0,atLine.vy**2+4100*(atLine.floor-atLine.y))))/(2050*.81);
  pose.wave=pose.grounded?smooth(clamp((t-firstOnRoad-.07)*2.56)):0;
  pose.wheelie=quiet?0:pose.wave*(up-down)*.27;
  return pose;
}
