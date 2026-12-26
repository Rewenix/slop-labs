import * as THREE from './three.module.min.js';
import { OrbitControls } from './OrbitControls.js';
import { createCrab } from './crab.js';

const $=id=>document.getElementById(id);
const stage=$('stage');
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const state={walking:false,anatomy:false,basalt:false,snapStart:-100,paused:false};
const details={
  carapace:{title:'The living shield',text:'A broad, mineral-rich carapace protects the soft body. Its toothed edges and pebbled surface help this crab blend into a rocky shore.'},
  claws:{title:'A formidable pair',text:'These powerful pincers, or chelae, grip food and defend territory. The dark tips are hardened tools for a life among rocks and shells.'},
  eyes:{title:'Eyes on the tide',text:'Two movable eye stalks lift the crab’s view above its shell. Compound eyes detect movement while short antennae sense the surrounding water.'},
  legs:{title:'Built to move sideways',text:'Four pairs of jointed walking legs spread the crab’s weight over uneven ground. The pointed last segments find purchase in sand and rock.'}
};
function announce(text){$('announcement').textContent=text;}
let seed=2026;
function random(){seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296;}
function textureCanvas(size){const c=document.createElement('canvas');c.width=c.height=size;return[c,c.getContext('2d')];}
function makeTextures(){
  const [canvas,ctx]=textureCanvas(768),image=ctx.createImageData(768,768);
  const grids=[12,24,64,160].map(size=>({size,values:Float32Array.from({length:(size+1)**2},random)}));
  function noise(x,y,g){const px=x*g.size,py=y*g.size,ix=Math.floor(px),iy=Math.floor(py),tx=px-ix,ty=py-iy,sx=tx*tx*(3-2*tx),sy=ty*ty*(3-2*ty),w=g.size+1;return THREE.MathUtils.lerp(THREE.MathUtils.lerp(g.values[iy*w+ix],g.values[iy*w+ix+1],sx),THREE.MathUtils.lerp(g.values[(iy+1)*w+ix],g.values[(iy+1)*w+ix+1],sx),sy);}
  for(let y=0;y<768;y++)for(let x=0;x<768;x++){
    const u=x/768,v=y/768,n=noise(u,v,grids[0])*.48+noise(u,v,grids[1])*.28+noise(u,v,grids[2])*.17+noise(u,v,grids[3])*.07;
    const speck=random(),p=(y*768+x)*4;
    const scar=(Math.sin(u*77+Math.sin(v*29)*2)*Math.cos(v*93+u*17)>.94)?.11:0;
    const pale=speck>.983?22:0,dark=speck<.025?-25:0;
    image.data[p]=119+n*104+pale+dark+scar*100;
    image.data[p+1]=39+n*61+pale*.8+dark*.6+scar*65;
    image.data[p+2]=21+n*42+pale*.5+dark*.4;
    image.data[p+3]=255;
  }
  ctx.putImageData(image,0,0);
  // Subtle branching mottles and worn ivory flecks sit under the fine grain.
  for(let i=0;i<1100;i++){const x=random()*768,y=random()*768,r=random()*2.2+.4;ctx.fillStyle=i%8===0?'rgba(234,177,116,.22)':'rgba(72,34,21,.11)';ctx.beginPath();ctx.ellipse(x,y,r,r*.7,random()*3,0,Math.PI*2);ctx.fill();}
  const shell=new THREE.CanvasTexture(canvas);shell.colorSpace=THREE.SRGBColorSpace;shell.anisotropy=4;
  const [grainCanvas,gctx]=textureCanvas(256),grainImage=gctx.createImageData(256,256);
  for(let i=0;i<grainImage.data.length;i+=4){const v=90+random()*140;grainImage.data[i]=grainImage.data[i+1]=grainImage.data[i+2]=v;grainImage.data[i+3]=255;}gctx.putImageData(grainImage,0,0);
  const grain=new THREE.CanvasTexture(grainCanvas);grain.wrapS=grain.wrapT=THREE.RepeatWrapping;grain.repeat.set(3,3);
  const [sandCanvas,sctx]=textureCanvas(512);sctx.fillStyle='#ccba98';sctx.fillRect(0,0,512,512);
  for(let i=0;i<62000;i++){const v=120+Math.floor(random()*100);sctx.fillStyle=`rgba(${v+20},${v+9},${v-12},${.14+random()*.2})`;const s=random()*1.7+.3;sctx.fillRect(random()*512,random()*512,s,s);}
  const sand=new THREE.CanvasTexture(sandCanvas);sand.colorSpace=THREE.SRGBColorSpace;sand.wrapS=sand.wrapT=THREE.RepeatWrapping;sand.repeat.set(3,3);sand.anisotropy=4;
  return{shell,grain,sand};
}
function createShore(textures){
  const group=new THREE.Group(),radius=4.62,rings=56,steps=144,positions=[],colors=[],uvs=[],indices=[];
  const baseColor=new THREE.Color(0xdac6a0);
  for(let i=0;i<=rings;i++)for(let j=0;j<=steps;j++){
    const theta=j/steps*Math.PI*2,r=i/rings*radius*(1+.012*Math.sin(theta*11)+.009*Math.cos(theta*17)),x=Math.sin(theta)*r,z=Math.cos(theta)*r;
    const edge=THREE.MathUtils.smoothstep(r,3.8,4.62),ripple=Math.sin(r*23+Math.sin(theta*5)*.8)*.008*Math.min(1,r/2);
    const y=-.015+Math.sin(x*3.1)*Math.cos(z*2.7)*.012+ripple-edge*.065;
    positions.push(x,y,z);uvs.push(x/9.3+.5,z/9.3+.5);const c=baseColor.clone().multiplyScalar(.96+Math.sin(x*8+z*13)*.018-edge*.06);colors.push(c.r,c.g,c.b);
    if(i<rings&&j<steps){const a=i*(steps+1)+j;indices.push(a,a+steps+1,a+1,a+1,a+steps+1,a+steps+2);}
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setIndex(indices);geometry.computeVertexNormals();
  const groundMaterial=new THREE.MeshStandardMaterial({color:0xffffff,map:textures.sand,bumpMap:textures.grain,bumpScale:.018,roughness:.98,vertexColors:true});
  const ground=new THREE.Mesh(geometry,groundMaterial);ground.receiveShadow=true;group.add(ground);
  const sideMaterial=new THREE.MeshStandardMaterial({color:0xc2aa85,roughness:1});
  const side=new THREE.Mesh(new THREE.CylinderGeometry(4.59,4.51,.22,144,1,true),sideMaterial);side.position.y=-.17;side.receiveShadow=true;side.castShadow=true;group.add(side);
  // Diffuse contact occlusion grounds the body between its many narrow feet.
  const [shadowCanvas,shadowCtx]=textureCanvas(256),gradient=shadowCtx.createRadialGradient(128,128,20,128,128,128);gradient.addColorStop(0,'rgba(39,30,18,.43)');gradient.addColorStop(.55,'rgba(39,30,18,.15)');gradient.addColorStop(1,'rgba(39,30,18,0)');shadowCtx.fillStyle=gradient;shadowCtx.fillRect(0,0,256,256);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(4.3,3.6),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.022;group.add(shadow);
  const rockGeometry=new THREE.IcosahedronGeometry(1,2),attribute=rockGeometry.attributes.position;
  for(let i=0;i<attribute.count;i++){const x=attribute.getX(i),y=attribute.getY(i),z=attribute.getZ(i),n=1+.09*Math.sin(x*9+y*7)*Math.cos(z*8-x*4);attribute.setXYZ(i,x*n,y*n,z*n);}rockGeometry.computeVertexNormals();
  const rockMats=[0x8c9183,0xb0a992,0x737d70,0xbab49e].map(color=>new THREE.MeshStandardMaterial({color,roughness:.9,bumpMap:textures.grain,bumpScale:.035}));
  const rocks=[];
  for(let i=0;i<54;i++){
    const theta=random()*Math.PI*2,r=3.45+random()*.82,x=Math.sin(theta)*r,z=Math.cos(theta)*r;
    if(z>1.6&&Math.abs(x)<2)continue;
    const rock=new THREE.Mesh(rockGeometry,rockMats[i%rockMats.length]),s=i<7?.18+random()*.25:.035+random()*.12;
    rock.scale.set(s*(1.1+random()*.6),s*(.45+random()*.3),s*(1+random()*.6));rock.position.set(x,s*.28-.02,z);rock.rotation.set(random(),random()*6,random()*.25);rock.castShadow=true;rock.receiveShadow=true;group.add(rock);rocks.push(rock);
  }
  // A pair of small, ribbed clam valves provides a familiar sense of scale.
  const shellMat=new THREE.MeshStandardMaterial({color:0xe9dfc5,roughness:.75,side:THREE.DoubleSide});
  for(let i=0;i<3;i++){
    const clam=new THREE.Group();clam.position.set(-2.2+i*.34,.025,2.77-i*.14);clam.rotation.y=i*1.6;
    const valve=new THREE.Mesh(new THREE.SphereGeometry(.14,24,12,0,Math.PI*2,0,Math.PI/2),shellMat);valve.scale.set(1,.32,1.35);valve.receiveShadow=true;valve.castShadow=true;clam.add(valve);
    for(let j=0;j<10;j++){const a=j/10*Math.PI*2,pts=[];for(let k=0;k<8;k++){const r=k/7;pts.push(new THREE.Vector3(Math.sin(a)*r*.14,Math.sqrt(Math.max(0,1-r*r))*.046+.003,Math.cos(a)*r*.18));}clam.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),8,.003,4,false),shellMat));}group.add(clam);
  }
  const algaeMat=new THREE.MeshStandardMaterial({color:0x646e40,roughness:.82,side:THREE.DoubleSide});
  for(let i=0;i<13;i++){
    const x=-2.7+random()*.8,z=-2.4+random()*.6,points=[];for(let j=0;j<5;j++)points.push(new THREE.Vector3(x+Math.sin(j*.9+i)*j*.025,.005+j*.018,z+j*.07));
    const strand=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),12,.012+random()*.01,5,false),algaeMat);strand.castShadow=true;group.add(strand);
  }
  return{group,groundMaterial,sideMaterial,rocks};
}

let renderer,scene,camera,controls,crab,shore,clock;
try{
  renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-label','A realistic red rock crab on a small sandy shore');renderer.domElement.setAttribute('role','img');renderer.domElement.tabIndex=0;stage.insertBefore(renderer.domElement,stage.firstChild);
  scene=new THREE.Scene();scene.fog=new THREE.Fog(0xf3f1e9,24,48);
  camera=new THREE.PerspectiveCamera(32,1,.1,80);
  const hemisphere=new THREE.HemisphereLight(0xfff8e9,0x7d8267,2.3);scene.add(hemisphere);
  const sunlight=new THREE.DirectionalLight(0xffedcd,3.3);sunlight.position.set(-4,8,5);sunlight.castShadow=true;sunlight.shadow.mapSize.set(2048,2048);sunlight.shadow.camera.left=-7;sunlight.shadow.camera.right=7;sunlight.shadow.camera.top=7;sunlight.shadow.camera.bottom=-7;sunlight.shadow.normalBias=.035;sunlight.shadow.bias=-.00015;sunlight.shadow.radius=4;scene.add(sunlight);
  const fill=new THREE.DirectionalLight(0xc8d7e4,1.4);fill.position.set(6,5,-4);scene.add(fill);
  const envScene=new THREE.Scene();envScene.background=new THREE.Color(0xdce1d2);
  const envTop=new THREE.Mesh(new THREE.PlaneGeometry(16,16),new THREE.MeshBasicMaterial({color:0xffffff}));envTop.rotation.x=Math.PI/2;envTop.position.y=8;envScene.add(envTop);
  const envFront=new THREE.Mesh(new THREE.PlaneGeometry(10,6),new THREE.MeshBasicMaterial({color:0xf7e4c3}));envFront.position.set(-6,4,8);envFront.lookAt(0,1,0);envScene.add(envFront);
  const pmrem=new THREE.PMREMGenerator(renderer),environment=pmrem.fromScene(envScene,.06);scene.environment=environment.texture;pmrem.dispose();envTop.geometry.dispose();envTop.material.dispose();envFront.geometry.dispose();envFront.material.dispose();
  const textures=makeTextures();crab=createCrab({shellMap:textures.shell,grainMap:textures.grain});crab.root.rotation.y=-.14;scene.add(crab.root);shore=createShore(textures);scene.add(shore.group);
  controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,.25,.1);controls.enableDamping=true;controls.dampingFactor=.075;controls.enablePan=false;controls.minDistance=7.6;controls.maxDistance=23;controls.minPolarAngle=.20;controls.maxPolarAngle=Math.PI*.48;controls.autoRotateSpeed=.65;
  let firstSize=true;
  const initialPosition=new THREE.Vector3(5.5,7.8,10.2);
  function resetView(){const aspect=stage.clientWidth/stage.clientHeight,scale=Math.max(1,1.30/aspect);controls.target.set(0,.25,.1);camera.position.copy(initialPosition).multiplyScalar(scale);controls.update();controls.saveState();}
  function resize(){const width=stage.clientWidth,height=stage.clientHeight;if(!width||!height)return;renderer.setSize(width,height);camera.aspect=width/height;camera.updateProjectionMatrix();if(firstSize){resetView();firstSize=false;}else{const min=width/height<1.15?14:7.6;controls.minDistance=min;if(camera.position.distanceTo(controls.target)<min){camera.position.sub(controls.target).setLength(min).add(controls.target);}}}
  const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(stage);resize();
  $('reset-view').addEventListener('click',()=>{resetView();announce('Camera reset to the original view.');});
  function zoom(factor){const offset=camera.position.clone().sub(controls.target);offset.setLength(THREE.MathUtils.clamp(offset.length()*factor,controls.minDistance,controls.maxDistance));camera.position.copy(controls.target).add(offset);controls.update();}
  $('zoom-in').addEventListener('click',()=>zoom(.86));$('zoom-out').addEventListener('click',()=>zoom(1.16));
  function snapClaws(){state.snapStart=clock.getElapsedTime();$('snap-button').classList.add('snapping');announce('The crab snaps its claws.');}
  $('snap-button').addEventListener('click',snapClaws);
  $('walk-button').addEventListener('click',()=>{state.walking=!state.walking;$('walk-button').setAttribute('aria-pressed',String(state.walking));announce(state.walking?'Scuttle animation started.':'The crab has settled.');});
  $('rotate-button').addEventListener('click',()=>{controls.autoRotate=!controls.autoRotate;$('rotate-button').setAttribute('aria-pressed',String(controls.autoRotate));announce(controls.autoRotate?'Automatic rotation started.':'Automatic rotation stopped.');});
  $('surface-button').addEventListener('click',()=>{
    state.basalt=!state.basalt;shore.groundMaterial.color.set(state.basalt?0x737e79:0xffffff);shore.sideMaterial.color.set(state.basalt?0x515e58:0xc2aa85);$('surface-label').textContent=state.basalt?'Basalt':'Sandstone';$('surface-button').setAttribute('aria-label',`Switch to ${state.basalt?'sandstone':'dark basalt'} ground`);$('surface-button').style.setProperty('--swatch',state.basalt?'#5e6c63':'#c9b894');$('surface-button').querySelector('i').style.background=state.basalt?'#5e6c63':'#c9b894';announce(`${state.basalt?'Basalt':'Sandstone'} shore selected.`);
  });
  $('anatomy-button').addEventListener('click',()=>{state.anatomy=!state.anatomy;$('markers').hidden=!state.anatomy;$('anatomy-button').setAttribute('aria-pressed',String(state.anatomy));if(!state.anatomy)$('detail-card').hidden=true;announce(state.anatomy?'Anatomy labels shown. Select a label to learn more.':'Anatomy labels hidden.');});
  function showDetail(part){if(!details[part])return;$('detail-title').textContent=details[part].title;$('detail-text').textContent=details[part].text;$('detail-card').hidden=false;}
  document.querySelectorAll('.marker').forEach(button=>button.addEventListener('click',()=>showDetail(button.dataset.part)));
  $('close-detail').addEventListener('click',()=>{$('detail-card').hidden=true;});
  window.addEventListener('keydown',event=>{if(event.code==='Space'&&!['BUTTON','INPUT','TEXTAREA','SELECT','A'].includes(document.activeElement.tagName)){event.preventDefault();snapClaws();}if(event.key==='Escape')$('detail-card').hidden=true;});
  const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();let down=null;
  renderer.domElement.addEventListener('pointerdown',event=>{down={x:event.clientX,y:event.clientY};});
  renderer.domElement.addEventListener('pointerup',event=>{
    if(!down||Math.hypot(event.clientX-down.x,event.clientY-down.y)>6){down=null;return;}down=null;
    const rect=renderer.domElement.getBoundingClientRect();pointer.set((event.clientX-rect.left)/rect.width*2-1,-((event.clientY-rect.top)/rect.height)*2+1);raycaster.setFromCamera(pointer,camera);const hits=raycaster.intersectObject(crab.root,true);if(hits.length){let object=hits[0].object;while(object&&!object.userData.part)object=object.parent;if(object)showDetail(object.userData.part);}
  });
  const markerButtons=[...document.querySelectorAll('.marker')],projected=new THREE.Vector3();
  clock=new THREE.Clock();
  function animate(){
    const elapsed=clock.getElapsedTime(),age=elapsed-state.snapStart;
    let snap=0;if(age>=0&&age<1.0){const phase=age*3.0%1;snap=Math.pow(Math.sin(Math.PI*phase),.45);}else $('snap-button').classList.remove('snapping');
    crab.update(elapsed,{walking:state.walking,snap,reducedMotion});controls.update();
    if(state.anatomy){crab.root.updateMatrixWorld();for(const button of markerButtons){projected.copy(crab.anchors[button.dataset.part]);crab.root.localToWorld(projected);projected.project(camera);button.style.left=`${(projected.x*.5+.5)*stage.clientWidth}px`;button.style.top=`${(-projected.y*.5+.5)*stage.clientHeight}px`;button.style.visibility=projected.z>1||projected.z<-1?'hidden':'visible';}}
    renderer.render(scene,camera);
  }
  renderer.setAnimationLoop(animate);$('loading').classList.add('done');setTimeout(()=>$('loading').remove(),600);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){renderer.setAnimationLoop(null);clock.stop();}else{clock.start();state.snapStart=-100;renderer.setAnimationLoop(animate);}});
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();renderer.setAnimationLoop(null);$('error').hidden=false;});
}catch(error){
  console.error('Unable to initialize the crab scene:',error);$('loading').hidden=true;$('error').hidden=false;
}
