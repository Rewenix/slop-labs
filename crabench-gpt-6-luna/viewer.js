import * as THREE from './three.module.min.js';
import { OrbitControls } from './OrbitControls.js';
import { buildCrab, buildHabitat, buildStudio } from './model.js';

const byId = id => document.getElementById(id);
const viewport = byId('viewport');
const errorScreen = byId('error-screen');

function createBackdrop(scene) {
  const uniforms = {
    top: { value: new THREE.Color(0x193b40) },
    middle: { value: new THREE.Color(0x426760) },
    bottom: { value: new THREE.Color(0x10282e) }
  };
  const backdrop = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.99999, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec3 top;
      uniform vec3 middle;
      uniform vec3 bottom;
      void main() {
        float glow = 1.0 - smoothstep(0.05, 0.92, distance(vUv, vec2(0.66, 0.75)));
        vec3 col = mix(bottom, top, smoothstep(0.0, 0.92, vUv.y));
        col = mix(col, middle, glow * 0.72);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), backdrop);
  plane.frustumCulled = false;
  plane.renderOrder = -1000;
  scene.add(plane);
  return uniforms;
}

function createMotes(scene) {
  let seed = 8912;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const positions = [];
  for (let i = 0; i < 145; i++) {
    positions.push((rand() - .5) * 22, .15 + rand() * 5, (rand() - .5) * 22);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const size = 32, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = (y * size + x) * 4;
    const d = Math.hypot((x + .5) / size - .5, (y + .5) / size - .5) * 2;
    data[k] = data[k + 1] = data[k + 2] = 255;
    data[k + 3] = Math.round(Math.max(0, 1 - d) ** 2 * 255);
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xc3e6cf, size: .044, transparent: true, opacity: .38,
    map: tex, depthWrite: false, sizeAttenuation: true
  }));
  scene.add(points);
  return points;
}

const anatomy = [
  {
    name: 'Carapace',
    detail: 'The broad, hard upper shell protects the crab’s organs. Its toothed margins help identify this rock crab.',
    anchor: new THREE.Vector3(-.25, 1.70, -.12)
  },
  {
    name: 'Claws',
    detail: 'The chelae are powerful pincers used to handle food and defend the crab. One finger pivots against the other.',
    anchor: new THREE.Vector3(1.81, 1.09, 2.26)
  },
  {
    name: 'Walking legs',
    detail: 'Four pairs of jointed walking legs carry the crab sideways across rocks and sand. Their pointed tips help grip the substrate.',
    anchor: new THREE.Vector3(2.65, .71, -.78)
  },
  {
    name: 'Eyes',
    detail: 'The eyes sit on short movable stalks, giving the crab a wide field of view while it remains low to the seabed.',
    anchor: new THREE.Vector3(-.53, 1.38, 1.12)
  }
];

function startViewer() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x29494a, 13, 35);
  const backdrop = createBackdrop(scene);
  const camera = new THREE.PerspectiveCamera(38, 1, .1, 100);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  viewport.appendChild(renderer.domElement);
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', '3D crab. Drag to rotate, scroll or pinch to zoom. Use arrow keys to rotate, plus and minus to zoom, and Home to reset.');

  const hemi = new THREE.HemisphereLight(0xc5e6db, 0x594637, 1.12);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffdfb8, 3.2);
  key.position.set(4, 9, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(window.innerWidth < 700 ? 1024 : 2048, window.innerWidth < 700 ? 1024 : 2048);
  key.shadow.camera.left = -7; key.shadow.camera.right = 7;
  key.shadow.camera.top = 7; key.shadow.camera.bottom = -7;
  key.shadow.camera.near = .5; key.shadow.camera.far = 35;
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -.00018;
  key.shadow.normalBias = .025;
  key.shadow.radius = 3;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xa1d8e6, 1.05);
  fill.position.set(-5, 5, -4); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffc493, 1.35);
  rim.position.set(-4, 4, -5); scene.add(rim);

  const crab = buildCrab();
  scene.add(crab.root);
  const habitat = buildHabitat();
  scene.add(habitat.group);
  const studio = buildStudio();
  studio.visible = false;
  scene.add(studio);
  const motes = createMotes(scene);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = .075;
  controls.enablePan = false;
  controls.minPolarAngle = .18;
  controls.maxPolarAngle = Math.PI * .48;
  controls.autoRotateSpeed = .65;
  const homeTarget = new THREE.Vector3(0, .83, .20);
  const homeDirection = new THREE.Vector3(4.25, 4.9, 6.65).normalize();
  const baseDistance = Math.hypot(4.25, 4.9, 6.65);
  let homeDistance = baseDistance;
  let previousWidth = 0, previousHeight = 0;
  let resetAnimation = null;
  let isHabitat = true, showAnatomy = false, autoOrbit = false, selected = 0;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let animateSpecimen = !reducedMotion;
  let contextLost = false;

  function setHome() {
    controls.target.copy(homeTarget);
    camera.position.copy(homeDirection).multiplyScalar(homeDistance).add(homeTarget);
    camera.lookAt(homeTarget);
    controls.update();
  }
  function resize() {
    const width = Math.max(1, viewport.clientWidth), height = Math.max(1, viewport.clientHeight);
    if (width === previousWidth && height === previousHeight) return;
    const oldDistance = camera.position.distanceTo(controls.target);
    const oldHome = homeDistance;
    homeDistance = baseDistance * Math.max(1, (width > 900 ? 1.45 : 1.22) / (width / height));
    controls.minDistance = Math.min(5.1, homeDistance * .60);
    controls.maxDistance = Math.max(22, homeDistance * 1.7);
    renderer.setSize(width, height, false);
    camera.setViewOffset(width, height, width > 900 ? -width * .045 : 0, width > 900 ? height * .075 : -height * .025, width, height);
    camera.updateProjectionMatrix();
    if (!previousWidth || !oldDistance) setHome();
    else {
      const dir = camera.position.clone().sub(controls.target).normalize();
      camera.position.copy(controls.target).addScaledVector(dir, oldDistance / oldHome * homeDistance);
      controls.update();
    }
    previousWidth = width; previousHeight = height;
    renderer.shadowMap.needsUpdate = true;
  }
  resize();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(viewport);

  function setAuto(value) {
    autoOrbit = value;
    controls.autoRotate = value;
    byId('auto-orbit').setAttribute('aria-pressed', String(value));
  }
  function resetView() {
    setAuto(false);
    const end = homeDirection.clone().multiplyScalar(homeDistance).add(homeTarget);
    resetAnimation = {
      startPosition: camera.position.clone(), startTarget: controls.target.clone(),
      endPosition: end, started: performance.now()
    };
    if (reducedMotion) { resetAnimation = null; setHome(); }
  }
  controls.addEventListener('start', () => {
    resetAnimation = null;
    if (autoOrbit) setAuto(false);
  });
  byId('auto-orbit').addEventListener('click', () => {
    resetAnimation = null;
    setAuto(!autoOrbit);
  });
  byId('reset-view').addEventListener('click', resetView);

  const habitatButton = byId('habitat-toggle');
  habitatButton.setAttribute('aria-label', 'Toggle habitat view');
  habitatButton.addEventListener('click', () => {
    isHabitat = !isHabitat;
    habitat.group.visible = isHabitat;
    studio.visible = !isHabitat;
    motes.visible = isHabitat;
    byId('habitat-label').textContent = isHabitat ? 'Habitat' : 'Studio';
    habitatButton.setAttribute('aria-pressed', String(isHabitat));
    habitatButton.title = isHabitat ? 'Switch to studio view' : 'Switch to habitat view';
    scene.fog.color.setHex(isHabitat ? 0x29494a : 0x273b3e);
    backdrop.top.value.setHex(isHabitat ? 0x193b40 : 0x283c42);
    backdrop.middle.value.setHex(isHabitat ? 0x426760 : 0x526561);
    backdrop.bottom.value.setHex(isHabitat ? 0x10282e : 0x17292f);
    renderer.shadowMap.needsUpdate = true;
  });

  const markerHost = byId('annotations'), panel = byId('anatomy-panel');
  const list = byId('anatomy-list'), markers = [], listButtons = [];
  function selectAnatomy(index) {
    selected = index;
    byId('anatomy-title').textContent = anatomy[index].name;
    byId('anatomy-description').textContent = anatomy[index].detail;
    markers.forEach((m, i) => m.setAttribute('aria-pressed', String(i === index)));
    listButtons.forEach((m, i) => m.setAttribute('aria-pressed', String(i === index)));
  }
  anatomy.forEach((item, index) => {
    const marker = document.createElement('button');
    marker.className = 'marker'; marker.type = 'button';
    marker.textContent = String(index + 1);
    marker.setAttribute('aria-label', item.name);
    marker.title = item.name;
    marker.addEventListener('click', () => selectAnatomy(index));
    markerHost.appendChild(marker); markers.push(marker);
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = String(index + 1);
    button.setAttribute('aria-label', item.name);
    button.title = item.name;
    button.addEventListener('click', () => selectAnatomy(index));
    list.appendChild(button); listButtons.push(button);
  });
  function toggleAnatomy(value) {
    showAnatomy = value;
    markerHost.hidden = !value; panel.hidden = !value;
    byId('anatomy-toggle').setAttribute('aria-pressed', String(value));
    if (value) selectAnatomy(selected);
  }
  byId('anatomy-toggle').addEventListener('click', () => toggleAnatomy(!showAnatomy));
  byId('close-anatomy').addEventListener('click', () => {
    toggleAnatomy(false); byId('anatomy-toggle').focus();
  });
  const projected = new THREE.Vector3();
  function updateMarkers() {
    if (!showAnatomy) return;
    const w = viewport.clientWidth, h = viewport.clientHeight;
    anatomy.forEach((item, i) => {
      projected.copy(item.anchor).project(camera);
      const x = (projected.x * .5 + .5) * w, y = (-projected.y * .5 + .5) * h;
      const hidden = projected.z < -1 || projected.z > 1 || x < 15 || x > w - 15 || y < 72 || y > h - 75;
      markers[i].hidden = hidden;
      markers[i].style.left = x + 'px'; markers[i].style.top = y + 'px';
    });
  }

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && showAnatomy) {
      toggleAnatomy(false); byId('anatomy-toggle').focus(); return;
    }
    if (document.activeElement !== renderer.domElement) return;
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', 'Home'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Home') { resetView(); return; }
    resetAnimation = null; setAuto(false);
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if (event.key === 'ArrowLeft') s.theta -= .13;
    if (event.key === 'ArrowRight') s.theta += .13;
    if (event.key === 'ArrowUp') s.phi -= .10;
    if (event.key === 'ArrowDown') s.phi += .10;
    if (event.key === '+' || event.key === '=') s.radius *= .90;
    if (event.key === '-') s.radius *= 1.10;
    s.phi = THREE.MathUtils.clamp(s.phi, controls.minPolarAngle, controls.maxPolarAngle);
    s.radius = THREE.MathUtils.clamp(s.radius, controls.minDistance, controls.maxDistance);
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(s));
    controls.update();
  });

  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault(); contextLost = true; errorScreen.hidden = false;
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    contextLost = false; errorScreen.hidden = true; renderer.shadowMap.needsUpdate = true;
  });

  let elapsed = 0, last = performance.now(), frame = 0;
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (document.hidden || contextLost) return;
    elapsed += dt;
    if (resetAnimation) {
      const t = Math.min(1, (now - resetAnimation.started) / 650);
      const ease = t * t * (3 - 2 * t);
      camera.position.copy(resetAnimation.startPosition).lerp(resetAnimation.endPosition, ease);
      controls.target.copy(resetAnimation.startTarget).lerp(homeTarget, ease);
      if (t === 1) resetAnimation = null;
    }
    if (animateSpecimen) {
      for (const leg of crab.legs) {
        leg.group.rotation.z = Math.sin(elapsed * 1.5 + leg.phase) * .010 * leg.sign;
        leg.group.rotation.y = Math.sin(elapsed * .9 + leg.phase) * .009;
      }
      crab.claws.forEach((claw, i) => {
        claw.hinge.rotation.y = -(.035 + .028 * Math.sin(elapsed * .85 + i * 1.4));
      });
      crab.eyes.forEach((eye, i) => {
        eye.rotation.y = Math.sin(elapsed * .72 + i) * .045;
      });
      habitat.causticTex.offset.set(Math.sin(elapsed * .13) * .024, Math.cos(elapsed * .11) * .022);
      motes.rotation.y = Math.sin(elapsed * .09) * .08;
    }
    controls.update();
    camera.updateMatrixWorld();
    updateMarkers();
    if (frame++ % 3 === 0) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
}

try {
  startViewer();
} catch (error) {
  console.error('Unable to start the 3D specimen viewer.', error);
  errorScreen.hidden = false;
}
