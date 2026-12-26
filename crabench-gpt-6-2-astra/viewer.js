import * as THREE from './three.module.min.js';
import {OrbitControls} from './OrbitControls.js';
import {buildCrab} from './crab.js';

const $ = id => document.getElementById(id);
const canvas = $('model'), stage = $('stage');
const V = (x,y,z) => new THREE.Vector3(x,y,z);
const aim = V(0,.48,.30);
const cameras = {oblique:V(1.2,6.65,8.4), dorsal:V(0,10,.302), frontal:V(0,2.1,10)};
const features = [
  {name:'Carapace', text:'This broad shield protects the gills and internal organs. Its rounded lobes form the distinctive pie-crust edge.', point:V(-.12,1.15,-.14)},
  {name:'Chela', text:'The movable finger closes against a fixed extension of the palm. Both fingers end in dark, hardened tips.', point:V(-1.72,.92,1.64)},
  {name:'Walking legs', text:'Four pairs of jointed walking legs extend behind the claws. Their pointed tips find purchase on irregular rock.', point:V(2.42,.65,-.48)}
];
let activeView='oblique', selected=-1, markersOn=false;
let changeView, changeZoom, reset, rotate, repositionMarkers=()=>{}, showFeature=()=>{};

for(let i=0;i<features.length;i++){
  const el=document.createElement('button');el.className='marker';el.type='button';
  el.textContent=String(i+1).padStart(2,'0');el.setAttribute('aria-label',features[i].name);
  el.setAttribute('aria-pressed','false');el.addEventListener('click',()=>selectFeature(i));$('markers').append(el);
}
function selectFeature(index) {
  selected=index;$('detail').hidden=index<0;
  [...$('markers').children].forEach((m,i)=>m.setAttribute('aria-pressed',String(i===index)));
  if(index<0)return;
  $('feature-number').textContent=String(index+1).padStart(2,'0');$('feature-title').textContent=features[index].name;
  $('feature-description').textContent=features[index].text;showFeature(index);
}
function setViewState(id){
  activeView=id;
  document.querySelectorAll('[data-view]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.view===id)));
}
$('anatomy').addEventListener('click',()=>{
  markersOn=!markersOn;$('markers').hidden=!markersOn;$('anatomy').setAttribute('aria-pressed',String(markersOn));
  if(!markersOn)selectFeature(-1);else repositionMarkers();
});
$('close-detail').addEventListener('click',()=>selectFeature(-1));
document.querySelectorAll('[data-view]').forEach(el=>el.addEventListener('click',()=>changeView(el.dataset.view)));
$('zoom-in').addEventListener('click',()=>changeZoom(1.19));$('zoom-out').addEventListener('click',()=>changeZoom(1/1.19));
$('reset').addEventListener('click',()=>reset());
$('spin').addEventListener('click',()=>rotate());
const motionReduced=matchMedia('(prefers-reduced-motion: reduce)').matches;

function contactMaterial(){
  const n=96, pixels=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const d=Math.hypot((x+.5)/n*2-1,(y+.5)/n*2-1);
    const k=(y*n+x)*4;pixels[k]=pixels[k+1]=pixels[k+2]=255;pixels[k+3]=255*Math.pow(Math.max(0,1-d*d),3.7);
  }
  const map=new THREE.DataTexture(pixels,n,n);map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
  return new THREE.MeshBasicMaterial({map,transparent:true,color:0x634733,opacity:.22,depthWrite:false});
}

function liveViewer(renderer) {
  const scene=new THREE.Scene(), camera=new THREE.OrthographicCamera(-4,4,2,-2,.1,65);
  renderer.setClearColor(0,0);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  const {group,claws}=buildCrab();scene.add(group);
  const hemisphere=new THREE.HemisphereLight(0xfff8e9,0xc0ad95,1.36);scene.add(hemisphere);
  const key=new THREE.DirectionalLight(0xfff2d9,2.34);key.position.set(-4,8,3.8);key.castShadow=true;
  const shadow=key.shadow;shadow.mapSize.set(2048,2048);shadow.bias=-.00015;shadow.normalBias=.012;
  Object.assign(shadow.camera,{left:-4.8,right:4.8,top:4.8,bottom:-4.8,near:.5,far:22});
  scene.add(key);
  const fill=new THREE.DirectionalLight(0xe5f2ff,.8);fill.position.set(3.2,3.5,.4);scene.add(fill);
  const rim=new THREE.DirectionalLight(0xffe6c6,1.14);rim.position.set(.4,4.7,-3.5);scene.add(rim);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(60,60),new THREE.ShadowMaterial({opacity:.16}));
  floor.receiveShadow=true;floor.rotation.x=-Math.PI/2;floor.position.y=-.018;scene.add(floor);
  const soft=contactMaterial();
  function contact(x,z,w,h,opacity){
    const material=soft.clone();material.opacity=opacity;
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),material);
    mesh.position.set(x,-.009,z);mesh.rotation.x=-Math.PI/2;scene.add(mesh);
  }
  contact(0,-.04,4.85,3.1,.29);
  for(const s of [-1,1]){
    contact(1.75*s,1.38,1.67,1.55,.19);
    for(const [x,z] of [[3.02,1.44],[3.31,.69],[3.43,-.15],[3.03,-1.10]])contact(x*s,z,.6,.4,.19);
  }
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false;controls.enableDamping=true;controls.dampingFactor=.085;
  controls.minPolarAngle=.001;controls.maxPolarAngle=Math.PI*.83;controls.rotateSpeed=.75;
  controls.minZoom=.66;controls.maxZoom=3;controls.autoRotateSpeed=.9;
  controls.target.copy(aim);camera.position.copy(cameras.oblique);controls.update();
  let dirty=true, transition=null, clawStart=null, manualGesture=false, manualPosition=camera.position.clone();
  function enableSpin(enabled){
    controls.autoRotate=enabled;$('spin').setAttribute('aria-pressed',String(enabled));
    $('spin').setAttribute('aria-label',enabled?'Pause automatic rotation':'Rotate automatically');
    $('spin').title=enabled?'Pause automatic rotation':'Rotate automatically';
    if(enabled)setViewState(null);dirty=true;
  }
  rotate=()=>{transition=null;enableSpin(!controls.autoRotate);};
  controls.addEventListener('start',()=>{
    transition=null;enableSpin(false);manualGesture=true;manualPosition.copy(camera.position);
  });
  controls.addEventListener('end',()=>{manualGesture=false;});
  controls.addEventListener('change',()=>{
    dirty=true;
    if(manualGesture && camera.position.distanceToSquared(manualPosition)>.0001)setViewState(null);
  });
  function animateView(id){
    controls.update();enableSpin(false);setViewState(id);
    const old=new THREE.Spherical().setFromVector3(camera.position.clone().sub(aim));
    const destination=new THREE.Spherical().setFromVector3(cameras[id].clone().sub(aim));
    let delta=destination.theta-old.theta;
    delta=THREE.MathUtils.euclideanModulo(delta+Math.PI,Math.PI*2)-Math.PI;
    transition={start:performance.now(),from:old,to:destination,delta};
    dirty=true;
  }
  changeView=animateView;
  changeZoom=factor=>{
    camera.zoom=THREE.MathUtils.clamp(camera.zoom*factor,controls.minZoom,controls.maxZoom);
    camera.updateProjectionMatrix();dirty=true;
  };
  reset=()=>{camera.zoom=1;camera.updateProjectionMatrix();animateView('oblique');selectFeature(-1);};
  showFeature=i=>{if(i===1&&!motionReduced)clawStart=performance.now();};
  repositionMarkers=()=>{
    features.forEach((f,i)=>{
      const p=f.point.clone().project(camera),el=$('markers').children[i];
      el.style.left=(p.x*.5+.5)*100+'%';el.style.top=(.5-p.y*.5)*100+'%';
      el.style.visibility=Math.abs(p.x)<.97&&Math.abs(p.y)<.96?'visible':'hidden';
    });
  };
  canvas.addEventListener('keydown',e=>{
    if(e.key==='+'||e.key==='='){changeZoom(1.18);e.preventDefault();return;}
    if(e.key==='-'){changeZoom(1/1.18);e.preventDefault();return;}
    if(e.key==='Home'){reset();e.preventDefault();return;}
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();transition=null;enableSpin(false);setViewState(null);
    const pos=new THREE.Spherical().setFromVector3(camera.position.clone().sub(aim));
    pos.theta+=({'ArrowLeft':-.12,'ArrowRight':.12}[e.key]||0);
    pos.phi=THREE.MathUtils.clamp(pos.phi+({'ArrowUp':-.12,'ArrowDown':.12}[e.key]||0),controls.minPolarAngle,controls.maxPolarAngle);
    camera.position.copy(aim).add(V(0,0,0).setFromSpherical(pos));controls.update();dirty=true;
  });
  function resize(){
    const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;
    const ratio=w/h, halfHeight=Math.max(3.45,7.63/ratio)/2;
    Object.assign(camera,{top:halfHeight,bottom:-halfHeight,left:-halfHeight*ratio,right:halfHeight*ratio});
    camera.updateProjectionMatrix();renderer.setSize(w,h,false);dirty=true;
  }
  const observer=new ResizeObserver(resize);observer.observe(stage);resize();
  let previous=performance.now(), inFrame=true;
  const visibility=new IntersectionObserver(entries=>{inFrame=entries[0].isIntersecting;dirty=true;});
  visibility.observe(stage);
  function frame(now){
    requestAnimationFrame(frame);
    const dt=Math.min(.06,(now-previous)/1000);previous=now;
    if(!inFrame||document.hidden)return;
    if(transition){
      const tr=transition, t=motionReduced?1:Math.min(1,(now-tr.start)/480);
      const f=t*t*(3-2*t);
      const pos=new THREE.Spherical(THREE.MathUtils.lerp(tr.from.radius,tr.to.radius,f),THREE.MathUtils.lerp(tr.from.phi,tr.to.phi,f),tr.from.theta+tr.delta*f);
      camera.position.copy(aim).add(V(0,0,0).setFromSpherical(pos));dirty=true;
      if(t===1)transition=null;
    }
    if(clawStart!==null){
      const t=Math.min(1,(now-clawStart)/1000);
      claws.forEach(c=>c.joint.quaternion.setFromAxisAngle(c.axis,-c.side*.23*Math.pow(Math.sin(Math.PI*t),2)));
      if(t===1)clawStart=null;renderer.shadowMap.needsUpdate=true;dirty=true;
    }
    controls.update(dt);
    if(!dirty)return;
    renderer.render(scene,camera);dirty=false;if(markersOn)repositionMarkers();
  }
  renderer.render(scene,camera);$('status').hidden=true;requestAnimationFrame(frame);
}

function illustratedViewer() {
  const img=document.createElement('img');img.className='fallback';img.alt='Rendered view of the brown crab';
  stage.insertBefore(img,canvas);canvas.hidden=true;
  let zoom=1, view='oblique';
  const fallbackMarkers={oblique:[[.493,.282],[.264,.579],[.812,.396]],dorsal:[[.484,.395],[.277,.819],[.814,.314]],frontal:[[.484,.325],[.277,.449],[.814,.429]]};
  function render(){
    img.src='./'+view+'.webp';img.style.transform='translate(-50%,-50%) scale('+zoom+')';
    setViewState(view);repositionMarkers();
  }
  repositionMarkers=()=>{
    const rect=img.getBoundingClientRect(), parent=stage.getBoundingClientRect();
    const imageRatio=view==='oblique'?1302/600:1100/600;
    let w=rect.width,h=w/imageRatio;
    if(h>rect.height){h=rect.height;w=h*imageRatio;}
    fallbackMarkers[view].forEach(([x,y],i)=>{
      const el=$('markers').children[i];
      el.style.left=(parent.width/2+(x-.5)*w)+'px';el.style.top=(parent.height/2+(y-.5)*h)+'px';
    });
  };
  changeView=id=>{view=id;render();};changeZoom=f=>{zoom=THREE.MathUtils.clamp(zoom*f,.66,3);render();};
  reset=()=>{zoom=1;changeView('oblique');selectFeature(-1);};rotate=()=>{};
  $('spin').hidden=true;$('spin').nextElementSibling.hidden=true;
  const hint=document.querySelector('.viewer-foot span');hint.textContent='Rendered specimen views';
  const observer=new ResizeObserver(repositionMarkers);observer.observe(stage);img.addEventListener('load',repositionMarkers);
  $('status').hidden=true;render();
}
let renderer;
try {renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});}
catch {illustratedViewer();}
if(renderer) liveViewer(renderer);
