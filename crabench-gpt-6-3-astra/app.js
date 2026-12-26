import * as T from './three.module.min.js';
import {OrbitControls} from './OrbitControls.js';
import {createSpecimen} from './specimen.js';
import {lightCache} from './studio.js';
import {home, anatomy, framing, pose, shortestArc} from './motion.js';

const $=id=>document.getElementById(id);
const viewer=$('viewer'),canvas=$('scene'),status=$('status');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const direction=new T.Vector3(),focus=new T.Vector3();
const position=(center,settings)=>direction.setFromSphericalCoords(
  settings.distance,settings.polar,settings.azimuth).add(center);

async function start(){
  const cache=lightCache();
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
  renderer.setClearColor(0,0);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(24,1,.045,70);
  const model=createSpecimen(await cache);
  scene.add(model.root,model.shadow);
  const controls=new OrbitControls(camera,canvas);
  controls.enableDamping=true;
  controls.dampingFactor=.106;
  controls.rotateSpeed=.687;
  controls.zoomSpeed=1.16;
  controls.minPolarAngle=.055;
  controls.maxPolarAngle=Math.PI-.055;
  controls.minDistance=5.1;
  controls.maxDistance=28;
  controls.maxTargetRadius=3.45;
  controls.autoRotateSpeed=1.06;
  controls.target.fromArray(home.target);
  camera.position.copy(position(controls.target,home));
  controls.update();

  let width,height,shift,changing=null,selected=-1,tracked=null,dragging=false,dirty=true;
  let previous=performance.now(),lastDraw=-Infinity,lastInput=previous;
  let mouseX=0,mouseY=0,lookX=0,lookY=0,clock=0,buttonTimer;
  const snapAt=[-20,-20],times=[20,20];
  const mark=$('marker'),hint=$('hint'),parts=$('parts');
  const tabs=anatomy.map((part,k)=>{
    const button=document.createElement('button');
    button.type='button';
    button.textContent=part.label;
    button.title=part.name;
    button.addEventListener('click',()=>choose(k));
    parts.append(button);
    return button;
  });
  const changed=()=>{dirty=true;lastInput=performance.now()};
  const spin=on=>{
    controls.autoRotate=on;
    $('rotate').setAttribute('aria-pressed',String(on));
    $('rotate').title=on?'Pause rotation':'Auto-rotate';
    changed();
  };
  function resize(){
    width=Math.max(1,viewer.clientWidth);
    height=Math.max(1,viewer.clientHeight);
    const frame=framing(width,height);
    shift=frame.shift;
    camera.aspect=width/height;
    camera.fov=frame.fov;
    camera.setViewOffset(width,height,0,height*shift,width,height);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2.25,Math.sqrt(4500000/(width*height))));
    renderer.setSize(width,height,false);
    changed();
  }
  window.addEventListener('resize',resize);
  resize();

  function moveTo(settings,duration=.72) {
    spin(false);
    const start=performance.now();
    const from=new T.Spherical().setFromVector3(direction.subVectors(camera.position,controls.target));
    changing={
      start,duration:reduce.matches?0:duration*1000,
      origin:controls.target.clone(),end:new T.Vector3().fromArray(settings.target),
      from,to:new T.Spherical(settings.distance,settings.polar,shortestArc(from.theta,settings.azimuth))
    };
    changed();
  }
  function updateCamera(now,dt){
    if(changing){
      const {start,duration,origin,end,from,to}=changing;
      const t=duration?T.MathUtils.smootherstep((now-start)/duration,0,1):1;
      controls.target.lerpVectors(origin,end,t);
      direction.setFromSphericalCoords(
        T.MathUtils.lerp(from.radius,to.radius,t),T.MathUtils.lerp(from.phi,to.phi,t),
        T.MathUtils.lerp(from.theta,to.theta,t));
      camera.position.copy(controls.target).add(direction);
      if(t>=1)changing=null;
    }
    const moved=controls.update(dt);
    if(moved)dirty=true;
    const elevation=(camera.position.y-controls.target.y)/controls.getDistance();
    model.shadow.material.opacity=T.MathUtils.smoothstep(elevation,.005,.187);
    model.shadow.visible=model.shadow.material.opacity>.001;
  }
  function choose(index){
    const active=index!==-1;
    selected=index;
    viewer.dataset.anatomy=String(active);
    $('anatomy').setAttribute('aria-pressed',String(active));
    hint.hidden=active;
    parts.hidden=!active;
    mark.hidden=!active;
    tabs.forEach((tab,k)=>tab.setAttribute('aria-pressed',String(index===k)));
    $('name').textContent=active?anatomy[index].name:'Red rock crab';
    if(active) {
      $('description').textContent=anatomy[index].description;
      tracked=index===1?model.eyes[1]:index===2?model.pincers[0].main:null;
      focus.fromArray(anatomy[index].at);
      if(tracked)focus.sub(tracked.position);
      moveTo(anatomy[index]);
    } else {
      const scientific=document.createElement('i');
      scientific.lang='la';
      scientific.textContent='Cancer productus';
      $('description').replaceChildren(scientific);
      moveTo(home);
    }
  }
  function annotate(){
    if(selected<0)return;
    const p=direction.copy(focus);
    if(tracked)p.applyMatrix4(tracked.matrixWorld);
    p.project(camera);
    const x=(p.x+1)*width*.5, y=(1-p.y)*height*.5;
    const above=camera.position.y-controls.target.y>-.51;
    const behind=selected===4 ? above : selected===1
      ? camera.position.z<controls.target.z : !above;
    mark.hidden=behind || p.z>1 || p.z< -1 || x<12 || y<12 || x>width-12 || y>height-12;
    if(!mark.hidden)mark.style.transform='translate3d('+x+'px,'+y+'px,0)';
  }
  function snap(which=-1){
    const now=performance.now()/1000;
    for(let i=0;i<2;i++)if(which===-1||which===i)snapAt[i]=now+(which===-1?i*.082:0);
    $('snap').classList.add('pulse');
    clearTimeout(buttonTimer);
    buttonTimer=setTimeout(()=>$('snap').classList.remove('pulse'),485);
    changed();
  }

  $('anatomy').addEventListener('click',()=>choose(selected<0?0:-1));
  $('reset').addEventListener('click',()=>choose(-1));
  $('snap').addEventListener('click',()=>snap());
  $('rotate').addEventListener('click',()=>{
    changing=null;
    spin(!controls.autoRotate);
  });
  const full=$('full');
  if(document.fullscreenEnabled&&viewer.requestFullscreen){
    full.hidden=false;
    full.addEventListener('click',async()=>{
      try{
        if(document.fullscreenElement)await document.exitFullscreen();
        else await viewer.requestFullscreen();
      } catch {
        full.hidden=true;
      }
    });
    document.addEventListener('fullscreenchange',()=>{
      const active=!!document.fullscreenElement;
      full.classList.toggle('active',active);
      full.title=active?'Exit fullscreen':'Enter fullscreen';
      full.setAttribute('aria-label',full.title);
      resize();
    });
  }

  controls.addEventListener('start',()=>{
    changing=null;dragging=true;
    spin(false);
  });
  controls.addEventListener('end',()=>{dragging=false;changed()});
  controls.addEventListener('change',()=>{dirty=true});
  const raycaster=new T.Raycaster(),ndc=new T.Vector2();
  const clawParts=model.pincers.flatMap(c=>[c.main,c.jaw]);
  const hits=[...clawParts,model.carapaceMesh,model.walkingLegs];
  const pointers=new Set();
  let press=null;
  function hitTest(event){
    ndc.set(2*event.clientX/width-1,1-2*event.clientY/height);
    raycaster.setFromCamera(ndc,camera);
    const hit=raycaster.intersectObjects(hits,false)[0];
    if(!hit)return false;
    const i=clawParts.indexOf(hit.object);
    snap(i<0?-1:Math.floor(i/2));
    return true;
  }
  canvas.addEventListener('pointerdown',e=>{
    pointers.add(e.pointerId);
    press=pointers.size===1&&e.button===0?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
    canvas.classList.add('drag');
  });
  canvas.addEventListener('pointermove',e=>{
    if(press&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>6)press=null;
    if(e.pointerType==='mouse'&&!reduce.matches){
      mouseX=2*e.clientX/width-1;
      mouseY=2*e.clientY/height-1;
      changed();
    }
  });
  const endPointer=e=>{
    pointers.delete(e.pointerId);
    if(!pointers.size)canvas.classList.remove('drag');
    if(e.type==='pointerup'&&press?.id===e.pointerId)hitTest(e);
    press=null;
  };
  canvas.addEventListener('pointerup',endPointer);
  canvas.addEventListener('pointercancel',endPointer);
  canvas.addEventListener('pointerleave',()=>{mouseX=mouseY=0});

  window.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const key=e.key.toLowerCase();
    if(key===' '&&e.target.closest?.('button,a'))return;
    if(key===' '){if(!e.repeat)snap()}
    else if(key==='r'||key==='escape')choose(-1);
    else if(key==='a'){if(!e.repeat)choose(selected<0?0:-1)}
    else if(['arrowleft','arrowright','arrowup','arrowdown','+','=','-','_'].includes(key)){
      const orbit=new T.Spherical().setFromVector3(direction.subVectors(camera.position,controls.target));
      if(key==='arrowleft')orbit.theta-=.166;
      if(key==='arrowright')orbit.theta+=.166;
      if(key==='arrowup')orbit.phi-=.131;
      if(key==='arrowdown')orbit.phi+=.131;
      if(key==='+'||key==='=')orbit.radius*=.89;
      if(key==='-'||key==='_')orbit.radius/=.89;
      moveTo({target:controls.target.toArray(),azimuth:orbit.theta,
        polar:T.MathUtils.clamp(orbit.phi,controls.minPolarAngle,controls.maxPolarAngle),
        distance:T.MathUtils.clamp(orbit.radius,controls.minDistance,controls.maxDistance)},.12);
    }else return;
    e.preventDefault();
  });

  function frame(now){
    const dt=Math.max(0,Math.min((now-previous)/1000,.065));
    previous=now;
    updateCamera(now,dt);
    const active=dragging||changing||controls.autoRotate||now-lastInput<1150;
    if(!dirty&&!active&&(reduce.matches||now-lastDraw<1000/30))return;
    clock+=(now-lastDraw<125?(now-lastDraw)/1000:0);
    lastDraw=now;
    times[0]=now/1000-snapAt[0];
    times[1]=now/1000-snapAt[1];
    lookX+=(mouseX-lookX)*.12;lookY+=(mouseY-lookY)*.12;
    pose(model,clock,times,lookX,lookY,reduce.matches);
    renderer.render(scene,camera);
    annotate();
    dirty=false;
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    viewer.dataset.loading='true';
    status.textContent='Restoring the 3D view…';
    status.hidden=false;
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    viewer.dataset.loading='false';
    status.hidden=true;changed();
  });
  frame(previous);
  viewer.dataset.loading='false';
  status.hidden=true;
  renderer.setAnimationLoop(frame);
}
start().catch(error=>{
  console.error(error);
  viewer.dataset.failed='true';
  status.textContent='The interactive model needs WebGL. A still view is shown here.';
});
