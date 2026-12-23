import * as T from './vendor/three.module.min.js';
import { buildCrab } from './specimen.js';
import { shellMaterial, floorShadow } from './surface.js';
import { anatomyGuide } from './guide.js';

const $ = selector => document.querySelector(selector);
const canvas = $('#scene');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const {min, max, cos, sin, PI, abs} = Math;
const clamp = (x, a, b) => min(b,max(a,x));
const ease = t => t*t*(3-2*t);
const interval = (x,a,b) => ease(clamp((x-a)/(b-a),0,1));
const time = () => performance.now() / 1000;

async function start() {
  const renderer = new T.WebGLRenderer({canvas, antialias:true, alpha:true});
  const [shading, texture] = await Promise.all([
    fetch('./occlusion.bin').then(r => {
      if (!r.ok) throw Error('Could not load occlusion');
      return r.arrayBuffer();
    }),
    new T.TextureLoader().loadAsync('./shadow.png')
  ]);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(22,1,.1,80);
  const cr = buildCrab(shellMaterial(), new Uint8Array(shading));
  const shadow = floorShadow(texture);
  scene.add(cr.root, shadow);
  const home = {yaw:.13, pitch:.628, zoom:1, x:0, y:0};
  const goal = {...home}, view = {...goal};
  const target = new T.Vector3(0,.625,.03);
  const guide = anatomyGuide(cr, camera);
  let width, height, baseScale, spin = false;
  const pointers = new Map();
  const raycaster = new T.Raycaster();
  const limits = {min:.6, max:3};
  let dirty = true, previous = time(), snapping = false;
  let compact, short, currentPercent;
  const touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;
  if (touch) $('.hint span').textContent = 'Pinch to zoom';

  // Sample the stationary outline once. Projecting it at each new angle
  // keeps legs clear of the dock without chasing the animated fingers.
  const outline = [];
  for (const mesh of cr.meshes) {
    const points = mesh.geometry.attributes.position;
    for (let i=0; i<points.count; i+=47) {
      outline.push(new T.Vector3().fromBufferAttribute(points,i));
    }
  }
  const screenPoint = new T.Vector3();
  let topLimit, bottomLimit, title, pixelRatio, slow = false;

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    short = height <= 590 && height <= width;
    compact = width <= 760 && !short;
    pixelRatio = min(devicePixelRatio, 2, Math.sqrt(3200000/(width*height)));
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = width/height;
    baseScale = min(width/(compact ? 8.94 : 10.82), height/(short ? 6.72 : 6.9));
    if (!$('.title').hidden) title = $('.title').getBoundingClientRect();
    const margin = short ? 13 : min(36,height*.039);
    topLimit = (compact ? max(height*.225,155) : $('header').getBoundingClientRect().bottom) + margin;
    bottomLimit = (compact ? $('.zoom') : $('.dock')).getBoundingClientRect().top - margin;
    constrainPan();
    dirty = true;
  }

  function render() {
    const {yaw, pitch, zoom} = view;
    const distance = 15;
    camera.position.set(sin(yaw)*cos(pitch), sin(pitch), cos(yaw)*cos(pitch));
    camera.position.multiplyScalar(distance).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    let low=Infinity, high=-Infinity, extent=0;
    for (const p of outline) {
      screenPoint.copy(p).applyMatrix4(camera.matrixWorldInverse);
      const k = -distance/screenPoint.z;
      const y = -screenPoint.y*k;
      low = min(low,y);
      high = max(high,y);
      extent = max(extent,abs(screenPoint.x*k));
    }
    const fit = min(baseScale, (bottomLimit-topLimit)/(high-low), width*.474/extent);
    const scale = fit * zoom;
    const center = compact ? (bottomLimit+topLimit)/2 : height*.534;
    const offset = clamp(center-(high+low)*fit/2, topLimit-low*fit, bottomLimit-high*fit);
    const vertical = height*.5 - offset;
    camera.zoom = scale * 2 * distance * Math.tan(camera.fov*PI/360)/height;
    camera.setViewOffset(width,height,-view.x,vertical-view.y,width,height);
    const overlaps = outline.some(p => {
      screenPoint.copy(p).project(camera);
      return (screenPoint.x+1)*width/2 < title.right + 4 &&
             (1-screenPoint.y)*height/2 < title.bottom - 10;
    });
    $('main').classList.toggle('magnified',overlaps || zoom > 1.22);
    shadow.material.uniforms.opacity.value = clamp(pitch/.25,0,1);
    renderer.render(scene, camera);
    const available = compact ? width*.36 : min(184,width*.22-70);
    const cm = [5,2,1,.5].find(n => scale*.196*n <= available) || .5;
    $('.ticks').style.width = Math.round(scale*.196*cm) + 'px';
    $('#measure').textContent = cm + ' cm';
    if (guide.enabled) guide.update(width,height);
    const percent = Math.round(zoom*100);
    if (percent !== currentPercent) {
      $('#zoom').textContent = percent + '%';
      currentPercent = percent;
      if (touch) $('.hint span').textContent = percent > 122 ? 'Two fingers to pan' : 'Pinch to zoom';
      else $('.hint span').textContent = percent > 122 ? 'Shift + drag to pan' : 'Scroll to zoom';
    }
    $('#in').disabled = goal.zoom >= limits.max;
    $('#out').disabled = goal.zoom <= limits.min;
  }

  function setSpin(on) {
    spin = on;
    $('#spin').setAttribute('aria-pressed',String(on));
    $('#spin span').textContent = on ? 'Pause' : 'Auto-rotate';
    $('#spin use').setAttribute('href',on ? '#pause' : '#rotate');
    if (on) {
      guide.toggle(false);
      goal.x = goal.y = 0;
    }
    dirty = true;
  }
  function homeView() {
    setSpin(false);
    Object.assign(goal,home);
    // Take the short route home even after several full revolutions.
    view.yaw -= 2*PI*Math.round((view.yaw-home.yaw)/(2*PI));
  }
  function reset() {
    homeView();
    guide.toggle(false);
  }
  function setGuide(on) {
    homeView();
    guide.toggle(on);
    if (on) {
      goal.pitch = .77;
      goal.yaw = .045;
      goal.zoom = .9;
    }
  }

  function constrainPan() {
    const extent = baseScale * max(0,goal.zoom - 1);
    goal.x = clamp(goal.x,-extent*4,extent*4);
    goal.y = clamp(goal.y,-extent*3,extent*3);
  }
  function zoomBy(factor,x=width/2,y=height/2) {
    const old = goal.zoom;
    goal.zoom = clamp(goal.zoom*factor,limits.min,limits.max);
    const delta = goal.zoom/old - 1;
    goal.x -= (x-width/2-goal.x)*delta;
    goal.y -= (y-height/2-goal.y)*delta;
    constrainPan();
    dirty = true;
  }
  function orbit(dx,dy) {
    setSpin(false);
    goal.yaw -= dx;
    goal.pitch = clamp(goal.pitch+dy,-1.564,1.564);
  }

  function snap(list) {
    list.forEach((side,i) => { side.elapsed = -.065*i; });
    snapping = true;
    dirty = true;
  }
  function pose(t,dt) {
    snapping = false;
    for (const side of cr.sides) {
      const {arm,hand,jaw,antenna,stalk,s} = side;
      // Preserve the closing beat even on a renderer that skips frames.
      const elapsed = side.elapsed ?? 2;
      if (elapsed < 1.2) {
        side.elapsed = elapsed + min(.115,dt);
        snapping = true;
      }
      const lift = interval(elapsed,0,.24) - interval(elapsed,.68,1.2);
      const close = interval(elapsed,.25,.375) - interval(elapsed,.57,1.07);
      const cycle = t % 6;
      const idle = reduce.matches || slow ? 0 : interval(cycle,4,4.52)-interval(cycle,5.48,6);
      const twitch = sin(t*2.7 + s)*(.15+.85*interval(sin(t*1.6+s),.43,1))*idle;
      antenna.rotation.y = s*(.25*twitch + .08*idle*sin(t*1.38+s));
      antenna.rotation.x = idle*.13*cos(t*2+s) - lift*.18;
      stalk.rotation.x = idle*.085*sin(t*1.45+s) + .18*close;
      stalk.rotation.z = idle*.07*cos(t*.71+s);
      arm.rotation.x = -.108*lift;
      arm.rotation.y = s*.066*lift;
      hand.rotation.z = -s*.12*lift;
      jaw.rotation.y = -s*.105*close;
      jaw.rotation.z = s*(-.036 - .15*lift + .729*close + idle*.011*cos(t*1.5+s));
    }
  }
  function pickClaw(p) {
    const pointer = new T.Vector2(p.x*2/width-1,1-p.y*2/height);
    raycaster.setFromCamera(pointer,camera);
    const hit = raycaster.intersectObjects(cr.meshes,false)[0]?.object;
    for (const side of cr.sides) {
      if ([side.hand, side.jaw, side.arm].includes(hit?.parent)) {
        snap([side]);
        return;
      }
    }
  }

  let tap = null;
  const point = e => new T.Vector2(e.clientX,e.clientY);
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,point(e));
    tap = pointers.size === 1 ? point(e) : null;
    setSpin(false);
  });
  canvas.addEventListener('pointermove', e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const p = point(e), dx=p.x-prev.x, dy=p.y-prev.y;
    if (tap && p.distanceTo(tap)>5) tap = null;
    if (pointers.size >= 2) {
      const other = [...pointers.values()].find(v=>v!==prev);
      const start = max(1,prev.distanceTo(other));
      const center = prev.clone().lerp(other,.5);
      zoomBy(p.distanceTo(other)/start,center.x,center.y);
      goal.x += dx/2;
      goal.y += dy/2;
      constrainPan();
    } else if (e.shiftKey) {
      goal.x += dx;
      goal.y += dy;
      constrainPan();
    } else {
      const speed = 4.1/min(width,height);
      orbit(dx*speed,dy*speed);
    }
    pointers.set(e.pointerId,p);
    dirty = true;
  });
  function release(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (tap && e.type === 'pointerup') pickClaw(tap);
    tap = null;
  }
  for (const event of ['pointerup','pointercancel','lostpointercapture']) {
    canvas.addEventListener(event,release);
  }
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const dy = e.deltaY*(e.deltaMode===1 ? 14 : e.deltaMode===2 ? height : 1);
    zoomBy(Math.exp(clamp(-dy*.00155,-.4,.4)),e.clientX,e.clientY);
  },{passive:false});

  $('#snap').onclick = () => snap(cr.sides);
  $('#spin').onclick = () => setSpin(!spin);
  $('#reset').onclick = reset;
  $('#in').onclick = () => zoomBy(1.2);
  $('#out').onclick = () => zoomBy(1/1.2);
  $('#anatomy').onclick = () => setGuide(!guide.enabled);
  window.addEventListener('keydown',e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape' && guide.enabled) {
      if (!guide.dismiss()) setGuide(false);
      return;
    }
    if (e.target.closest('button,a')) return;
    switch(e.key) {
      case 'ArrowUp': orbit(0,.122); break;
      case 'ArrowDown': orbit(0,-.122); break;
      case 'ArrowRight': orbit(.165,0); break;
      case 'ArrowLeft': orbit(-.165,0); break;
      case '+': case '=': zoomBy(1.2); break;
      case '-': zoomBy(1/1.2); break;
      case ' ': if (!e.repeat) snap(cr.sides); break;
      case 'Home': case '0': reset(); break;
      default: return;
    }
    e.preventDefault();
  });

  const full = $('#fullscreen');
  if (!document.fullscreenEnabled) full.hidden = true;
  full.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { full.hidden = true; }
  };
  document.addEventListener('fullscreenchange', () => {
    const expanded = !!document.fullscreenElement;
    full.title = expanded ? 'Exit fullscreen' : 'Enter fullscreen';
    full.setAttribute('aria-label',full.title);
    full.querySelector('use').setAttribute('href',expanded?'#shrink':'#expand');
    resize();
  });
  window.addEventListener('resize',resize);
  document.fonts.ready.then(resize);
  canvas.addEventListener('webglcontextrestored',resize);
  reduce.addEventListener('change',()=> { dirty=true; });

  let resting = false, wasMoving = false;
  function frame() {
    requestAnimationFrame(frame);
    const t = time();
    const moving = spin || snapping || dirty || pointers.size;
    const rest = !moving && (reduce.matches || slow || t%6 < 4);
    if (!moving && resting && rest) return;
    if (!moving && !rest && t-previous < 1/20) return;
    // Reduce resolution only during interaction on slow renderers. Restore
    // full detail for the resting view and avoid continuous idle rendering.
    if (wasMoving && moving && t-previous>.095 && t-previous<2) slow = true;
    const ratio = moving && slow ? min(pixelRatio,Math.sqrt(600000/(width*height))) : pixelRatio;
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    resting = rest;
    wasMoving = moving;
    const dt = min(.15,t-previous);
    previous=t;
    dirty=false;
    if (spin) goal.yaw += dt*.38;
    const damping = reduce.matches ? 1 : 1-Math.exp(-dt*14);
    for (const key of Object.keys(goal)) {
      if (abs(view[key]-goal[key]) < .0001) view[key] = goal[key];
      else {
        view[key] += (goal[key]-view[key])*damping;
        dirty = true;
      }
    }
    pose(t,dt);
    render();
  }
  resize();
  frame();
  $('#status').hidden = true;
}
start().catch(e => {
  console.error(e);
  $('main').classList.add('fallback');
  $('#status').textContent = 'Interactive view unavailable. Enable WebGL 2 and reload to explore in 3D.';
});
