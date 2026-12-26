import * as THREE from './three.module.min.js';
import { OrbitControls } from './OrbitControls.js';
import { createCrab } from './crab.js';

const $ = (id) => document.getElementById(id);
const viewport = $('viewport');
const stage = document.querySelector('.stage');
const scaleLine = document.querySelector('.scale-marker > span');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (error) {
  $('loading').hidden = true;
  $('webgl-error').hidden = false;
  for (const button of document.querySelectorAll('button')) button.disabled = true;
  throw error;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.setClearColor(0xebe8de, 0);
renderer.domElement.setAttribute('aria-label', 'Interactive 3D brown crab');
viewport.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, .1, 70);
const home = new THREE.Vector3(4.6,4.6,7.3);
camera.position.copy(home);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0,.52,.18);
controls.enableDamping = true; controls.dampingFactor = .075;
controls.enablePan = false; controls.minDistance = 4.5; controls.maxDistance = 13;
controls.minPolarAngle = .18; controls.maxPolarAngle = Math.PI * .48;
controls.rotateSpeed = .65; controls.zoomSpeed = .65;
controls.update();
const crab = createCrab(); scene.add(crab.root);

const ambient = new THREE.HemisphereLight('#fff8e9', '#786c57', 1.65); scene.add(ambient);
const key = new THREE.DirectionalLight('#fff1d5', 3.0); key.position.set(-3.5,7,5); key.castShadow = true;
key.shadow.mapSize.set(2048,2048); key.shadow.camera.left=-4;key.shadow.camera.right=4;key.shadow.camera.top=4;key.shadow.camera.bottom=-4;
key.shadow.camera.near=.1;key.shadow.camera.far=20;key.shadow.normalBias=.018;key.shadow.bias=-.00015;key.shadow.radius=4;scene.add(key);
const rim = new THREE.DirectionalLight('#ffffff', 1.6);rim.position.set(3,3,-4);scene.add(rim);
const fill = new THREE.DirectionalLight('#d5e0d9', .65);fill.position.set(-4,1,-1);scene.add(fill);

// A transparent shadow catcher lets the specimen sit on the page itself.
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.ShadowMaterial({color:'#3c3828',opacity:.18}));
ground.rotation.x=-Math.PI/2;ground.position.y=-.011;ground.receiveShadow=true;scene.add(ground);
const shadowData=new Uint8Array(128*128*4);
for(let y=0;y<128;y++)for(let x=0;x<128;x++){
  const d=((x-63.5)/63.5)**2+((y-63.5)/63.5)**2, i=(y*128+x)*4;
  shadowData[i]=39;shadowData[i+1]=35;shadowData[i+2]=21;shadowData[i+3]=Math.max(0,Math.round((1-d)**3*39));
}
const shadowTexture=new THREE.DataTexture(shadowData,128,128);shadowTexture.needsUpdate=true;shadowTexture.magFilter=THREE.LinearFilter;
const contact = new THREE.Mesh(new THREE.PlaneGeometry(3.75,3.35),new THREE.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false,opacity:.85}));
contact.rotation.x=-Math.PI/2;contact.position.set(0,-.005,.1);scene.add(contact);

// Scattered mineral grains provide a quiet sense of scale.
const grainGeometry=new THREE.IcosahedronGeometry(1,0);
const grainMaterial=new THREE.MeshStandardMaterial({color:'#aaa18c',roughness:1});
const grains=new THREE.InstancedMesh(grainGeometry,grainMaterial,95),dummy=new THREE.Object3D();
let seed=1979;function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
for(let i=0;i<95;i++){
  const a=random()*Math.PI*2,r=1.6+random()*1.7,s=.009+random()*.018;
  dummy.position.set(Math.cos(a)*r,.004,Math.sin(a)*r*.77);dummy.scale.set(s,s*.35,s*.8);dummy.rotation.set(random(),random()*3,random());dummy.updateMatrix();grains.setMatrixAt(i,dummy.matrix);
}
scene.add(grains);

let paused=reducedMotion,anatomy=false,pinchStart=-100,lastTime=0,elapsed=0;
const labels=crab.anchors.map(anchor=>{
  const el=document.createElement('span');el.className='anatomy-label';el.textContent=anchor.name;el.hidden=true;$('labels').append(el);return{...anchor,el};
});
const announce=(text)=>{$('announcement').textContent=text;};
function setMode(value){
  anatomy=value;
  $('anatomy').classList.toggle('selected',value);$('anatomy').setAttribute('aria-pressed',String(value));
  $('explore').classList.toggle('selected',!value);$('explore').setAttribute('aria-pressed',String(!value));
  $('mode-note').innerHTML=value?'A shell, two claws, eight walking legs.<br>Rotate to discover the details.':'Drag to turn. Scroll to move closer.<br>A whole little world, at your fingertips.';
  $('scene-caption').textContent=value?'ANATOMY STUDY':'LIVE SPECIMEN';
  labels.forEach(label=>label.el.hidden=!value);
  announce(value?'Anatomy labels shown.':'Anatomy labels hidden.');
}
$('anatomy').addEventListener('click',()=>setMode(true));$('explore').addEventListener('click',()=>setMode(false));
function pinch(){pinchStart=performance.now()/1000;announce('The crab closes and opens its claws.');}
$('pinch').addEventListener('click',pinch);
function updateMotion(){
  $('motion').setAttribute('aria-pressed',String(paused));
  $('motion').setAttribute('aria-label',paused?'Resume specimen movement':'Pause specimen movement');
  $('motion-icon').setAttribute('d',paused?'M8 5l10 7-10 7Z':'M9 6v12M15 6v12');
}
$('motion').addEventListener('click',()=>{paused=!paused;updateMotion();announce(paused?'Specimen movement paused.':'Specimen movement resumed.');});updateMotion();
function setLighting(value){
  stage.classList.toggle('dark',value);
  $('daylight').classList.toggle('selected',!value);$('tidepool').classList.toggle('selected',value);
  $('daylight').setAttribute('aria-pressed',String(!value));$('tidepool').setAttribute('aria-pressed',String(value));
  ambient.color.set(value?'#a1cfca':'#fff8e9');ambient.groundColor.set(value?'#173a3e':'#786c57');ambient.intensity=value?1.15:1.65;
  key.color.set(value?'#b4dce4':'#fff1d5');key.intensity=value?3.2:3.0;
  rim.color.set(value?'#8be2d6':'#ffffff');rim.intensity=value?2.3:1.6;
  fill.intensity=value?.4:.65;ground.material.opacity=value?.34:.18;
  grainMaterial.color.set(value?'#56716b':'#aaa18c');contact.material.opacity=value?.7:.85;
  announce(value?'Tidepool lighting selected.':'Daylight lighting selected.');
}
$('daylight').addEventListener('click',()=>setLighting(false));$('tidepool').addEventListener('click',()=>setLighting(true));
function zoom(factor){const offset=camera.position.clone().sub(controls.target);offset.setLength(THREE.MathUtils.clamp(offset.length()*factor,controls.minDistance,controls.maxDistance));camera.position.copy(controls.target).add(offset);controls.update();}
$('zoom-in').addEventListener('click',()=>zoom(.87));$('zoom-out').addEventListener('click',()=>zoom(1.15));
function reset(){camera.position.copy(home);controls.target.set(0,.52,.18);controls.update();announce('Camera reset to the original view.');}
$('reset').addEventListener('click',reset);
viewport.addEventListener('keydown',event=>{
  if(event.target!==viewport&&event.target!==renderer.domElement)return;
  if(event.key==='+'||event.key==='='){zoom(.9);event.preventDefault();}
  if(event.key==='-'){zoom(1.1);event.preventDefault();}
  if(event.key.toLowerCase()==='r'){reset();event.preventDefault();}
  if(event.key==='Enter'||event.key===' '){pinch();event.preventDefault();}
  if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
    const spherical=new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if(event.key==='ArrowLeft')spherical.theta-=.12;if(event.key==='ArrowRight')spherical.theta+=.12;
    if(event.key==='ArrowUp')spherical.phi-=.1;if(event.key==='ArrowDown')spherical.phi+=.1;
    spherical.phi=THREE.MathUtils.clamp(spherical.phi,controls.minPolarAngle,controls.maxPolarAngle);
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical));controls.update();event.preventDefault();
  }
});
const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();let down=null;
renderer.domElement.addEventListener('pointerdown',event=>{down={x:event.clientX,y:event.clientY,time:performance.now()};});
renderer.domElement.addEventListener('pointerup',event=>{
  if(!down||Math.hypot(event.clientX-down.x,event.clientY-down.y)>6||performance.now()-down.time>550){down=null;return;}
  const rect=renderer.domElement.getBoundingClientRect();pointer.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);
  raycaster.setFromCamera(pointer,camera);if(raycaster.intersectObject(crab.root,true).length)pinch();down=null;
});
renderer.domElement.addEventListener('pointercancel',()=>down=null);
let width=1,height=1;
function resize(){
  width=viewport.clientWidth;height=viewport.clientHeight;if(!width||!height)return;
  renderer.setSize(width,height,false);camera.aspect=width/height;
  camera.fov=width<600?42:35;camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(viewport);resize();
const projected=new THREE.Vector3();
let visible=true;
document.addEventListener('visibilitychange',()=>{visible=!document.hidden;lastTime=0;});
renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();$('webgl-error').hidden=false;});
renderer.domElement.addEventListener('webglcontextrestored',()=>{$('webgl-error').hidden=true;});
function frame(ms){
  requestAnimationFrame(frame);if(!visible)return;
  const seconds=ms/1000,dt=lastTime?Math.min(.05,seconds-lastTime):0;lastTime=seconds;if(!paused)elapsed+=dt;
  const p=seconds-pinchStart;
  // Close quickly, hold, then ease the articulated finger open again.
  let squeeze=0;
  if(p>=0&&p<.28)squeeze=Math.sin(p/.28*Math.PI*.5);
  else if(p<.72&&p>=.28)squeeze=1;
  else if(p<1.35&&p>=.72)squeeze=(1+Math.cos((p-.72)/.63*Math.PI))*.5;
  crab.animate(elapsed,squeeze,!paused);controls.update();
  const visibleHeight=2*Math.tan(THREE.MathUtils.degToRad(camera.fov)*.5)*camera.position.distanceTo(controls.target);
  scaleLine.style.width=`${height*.5/visibleHeight}px`;
  if(anatomy){
    crab.root.updateMatrixWorld(true);
    for(const label of labels){
      projected.copy(label.point);crab.root.localToWorld(projected);projected.project(camera);
      label.el.style.left=`${(projected.x*.5+.5)*width+label.offset[0]}px`;
      label.el.style.top=`${(-projected.y*.5+.5)*height+label.offset[1]}px`;
      label.el.style.opacity=projected.z<1&&projected.z>-1?'1':'0';
    }
  }
  renderer.render(scene,camera);
}
$('loading').remove();requestAnimationFrame(frame);
