import { populateIcons, icon } from './icons.js';
import { forests } from './forests.js';
import { timeText, random, bestTime } from './math.js';
import { ForestSound } from './audio.js';
import { Controls } from './input.js';
import { Hud } from './hud.js';

const $ = (id) => document.getElementById(id);
const all = (s) => [...document.querySelectorAll(s)];
const panel = $('panel');
const storage = 'wildglide.v1';
let saved;
try {
  saved = JSON.parse(localStorage.getItem(storage)) || {};
} catch {
  saved = {};
}
const settings = {
  volume: 0.75,
  muted: false,
  hints: true,
  practice: false,
  thirdPerson: false,
  sensitivity: 1,
  quality: 'auto',
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  ...saved.settings,
};
const records = saved.records || {};
let selected = forests[saved.selected] ? Number(saved.selected) : 0;
let state = 'home',
  sheet = '',
  view,
  game,
  raf = 0,
  previous = 0,
  rate = 0,
  frames = 0,
  hideTimer;
let waitingToPause = false;
const sound = new ForestSound(settings);
const controls = new Controls(settings, {
  playing: () => state === 'play',
  player: () => game?.p,
  cameraArm: () => (settings.thirdPerson && view?.chase?.ready ? view.chase.arm : null),
  grounded: () => game?.p.mode === 'ground',
  pause,
  mute,
  camera: switchCamera,
});
const hud = new Hud(controls, settings);
populateIcons();
function save() {
  try {
    localStorage.setItem(storage, JSON.stringify({ settings, records, selected }));
  } catch {}
}
function current(map) {
  selected = map;
  for (const n of all('.forest')) {
    const active = +n.dataset.map === map;
    n.classList.toggle('selected', active);
    n.setAttribute('aria-pressed', active);
    const f = forests[n.dataset.map];
    n.title = f.name + ' · Hide ' + f.goal + ' acorns · ' + f.level;
  }
  $('best').hidden = !(records[selected] || settings.practice);
  const full = records['full' + map];
  $('best').querySelector('span').textContent = settings.practice
    ? 'Practice mode'
    : forests[map].name + ' best ' + bestTime(records[map]) + (full ? '\nAll hollows ' + bestTime(full) : '');
  $('play').querySelector('span').textContent = settings.practice ? 'Practice' : 'Play';
  $('play').title = 'Hide ' + forests[selected].goal + ' acorns in ' + forests[selected].name;
}
function replaceGlyph(selector, name, title) {
  for (const b of all(selector)) {
    b.innerHTML = icon(name);
    b.title = title;
    b.setAttribute('aria-label', title);
  }
}
function soundLabel() {
  const off = settings.muted || settings.volume <= 0;
  replaceGlyph('.sound', off ? 'mute' : 'sound', off ? 'Enable sound' : 'Mute sound');
}
function cameraLabel() {
  const third = settings.thirdPerson;
  $('aim').hidden = third;
  $('cameraToggle').setAttribute('aria-pressed', third);
  $('cameraToggle').title = third ? 'Switch to first person (V)' : 'Switch to third person (V)';
  $('world').setAttribute('aria-label', (third ? 'Third' : 'First') + '-person forest view');
}
function switchCamera() {
  settings.thirdPerson = !settings.thirdPerson;
  cameraLabel();
  sound.play('click');
  save();
}
function mute() {
  sound.unlock();
  if (settings.volume === 0) {
    settings.volume = 0.75;
    settings.muted = false;
  } else settings.muted = !settings.muted;
  soundLabel();
  sound.volume();
  sound.play('click');
  save();
}
function fullLabel() {
  const full = document.fullscreenElement;
  replaceGlyph('.full', full ? 'shrink' : 'expand', full ? 'Exit full screen' : 'Full screen');
  if (!document.fullscreenEnabled) for (const button of all('.full')) button.hidden = true;
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      if (controls.touch) screen.orientation?.lock?.('landscape').catch(() => {});
    }
  } catch {
    /* Some embedded browsers let the user expand the frame instead. */
  }
}
function guide() {
  const touch = controls.touch;
  $('guideCamera').innerHTML =
    (touch ? 'Tap the <strong>camera</strong>' : 'Press <strong>V</strong>') +
    ' to switch between first and third person.';
  $('guideMove').innerHTML = touch
    ? 'Move with the <strong>left stick</strong>, drag to look. Run up a trunk. Tap <strong>Fork</strong> or <strong>Grip</strong> to cling to a branch. Slide sideways to circle. Tap <strong>Top</strong> or <strong>Walk</strong> to stand.'
    : 'Use <strong>WASD</strong> to move, Shift to sprint and the mouse or arrows to look. Run up a trunk. Press <strong>E</strong> to grip or follow a fork, <strong>W/S</strong> to crawl, <strong>A/D</strong> to circle and <strong>C</strong> to walk or grip.';
  $('guideJump').innerHTML = touch
    ? 'Tap <strong>Jump</strong> to leap. Hold and drag to glide and steer. Push forward to dive, pull back to slow down.'
    : 'Tap <strong>Space</strong> to leap. Hold it to glide. Look to steer, bank with <strong>A/D</strong>, dive with <strong>W</strong> or slow down with <strong>S</strong>.';
  $('guideHide').innerHTML = touch
    ? 'Pass close to hanging or fallen acorns. Carry up to three. Tap <strong>Hide</strong> by a hollow. Tap the <strong>eye</strong> to scout.'
    : 'Pass close to hanging or fallen acorns to carry up to three. Press <strong>E</strong> by a hollow to hide them. Use <strong>F</strong> to scout.';
}
function openSheet(id, title) {
  sheet = id;
  panel.dataset.sheet = id;
  $('panelTitle').textContent = title;
  for (const item of all('.sheet')) item.hidden = item.id !== id;
  panel.querySelector('.panel-top button').hidden = id === 'results' || id === 'error';
  if (!panel.open && !portrait()) panel.showModal();
  const first = $(id).querySelector('button:not([hidden]),input,select');
  first?.focus({ preventScroll: true });
  panel.scrollTop = 0;
}
function closeSheet() {
  if (panel.open) panel.close();
  sheet = '';
}
function dismiss() {
  if (portrait()) return;
  if (sheet === 'paused') resume();
  else if (state === 'paused') pauseSheet();
  else if (state === 'end' || sheet === 'error') home();
  else closeSheet();
}
panel.addEventListener('cancel', (e) => {
  e.preventDefault();
  dismiss();
});
panel.addEventListener('click', (e) => {
  if (e.target !== panel || sheet === 'results') return;
  const r = panel.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dismiss();
});
function mode(next) {
  state = next;
  document.body.dataset.mode = state;
  $('menu').hidden = next !== 'home';
  $('loading').hidden = next !== 'loading';
  $('hud').hidden = next !== 'play';
  if (next !== 'play') cancelAnimationFrame(raf);
}
function home() {
  mode('home');
  closeSheet();
  controls.unlock();
  current(selected);
  sound.ambience(false, false);
  // Keep the last forest briefly for instant replays, then release GPU memory.
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (state === 'home') {
      view?.release();
      game = null;
    }
  }, 24000);
}
function pauseSheet() {
  $('progress').textContent =
    game.world.map.name + ' · ' + game.stored + ' / ' + game.goal + ' hidden · ' + timeText(game.time);
  openSheet('paused', 'Paused');
}
function pause() {
  if (state === 'loading') {
    waitingToPause = true;
    return;
  }
  if (state !== 'play') return;
  mode('paused');
  controls.unlock();
  sound.ambience(true, false);
  pauseSheet();
}
function resume() {
  if (state !== 'paused' || portrait()) return;
  closeSheet();
  controls.reset();
  controls.lock();
  sound.unlock();
  mode('play');
  sound.ambience(true, true);
  previous = performance.now();
  raf = requestAnimationFrame(frame);
}
function end() {
  mode('end');
  controls.unlock();
  sound.ambience(true, false);
  const win = game.result === 'won',
    m = game.world.map;
  const record = game.extended ? 'full' + m.id : m.id;
  const newBest = win && !game.practice && (!records[record] || game.time < records[record]);
  if (newBest) {
    records[record] = game.time;
    save();
  }
  $('stashed').textContent = game.stored + ' / ' + game.goal;
  $('elapsed').textContent = bestTime(game.time);
  $('longest').textContent = game.move.maxGlide.toFixed(1) + ' m';
  $('resultCopy').textContent = win
    ? newBest
      ? 'A new best time in ' + m.name + '!'
      : game.practice
        ? 'Practice complete in ' + m.name + '.'
        : 'The acorns are safe in ' + m.name + '.'
    : 'Try climbing higher to escape foxes. Get close to a trunk when a hawk dives.';
  $('next').hidden = !win;
  $('extra').hidden = !win || game.extended;
  $('extraLabel').textContent = 'Keep foraging · Fill all ' + game.world.caches.length + ' hollows';
  $('results').querySelector('[data-action=restart]').classList.toggle('primary', !win);
  $('next').innerHTML = 'Play ' + forests[(m.id + 1) % 3].name + icon('arrow');
  openSheet('results', win ? (game.extended ? 'Every hollow filled!' : 'Stocked for winter') : 'Caught!');
}
function extend() {
  if (state !== 'end' || portrait() || !game.extend()) return;
  $('targetCount').textContent = '/ ' + game.goal;
  hud.say(icon('tree') + ' Fill all ' + game.world.caches.length + ' hollows', 3.3);
  hud.update(0, view.cam);
  mode('paused');
  resume();
}
function errorScreen(message) {
  mode('error');
  controls.unlock();
  sound.ambience(false, false);
  $('errorText').textContent = message;
  openSheet('error', 'Forest unavailable');
}
function event(name, data = {}) {
  sound.play(name, data, game);
  hud.event(name, data);
}
async function play(which = selected) {
  if (state === 'loading' || portrait()) return;
  clearTimeout(hideTimer);
  closeSheet();
  current(which);
  save();
  controls.reset();
  controls.lock();
  sound.unlock();
  sound.play('begin');
  sound.ambience(true, false);
  document.activeElement?.blur();
  waitingToPause = false;
  mode('loading');
  $('loadingText').textContent = forests[which].name + ' · Hide ' + forests[which].goal + ' acorns';
  $('loadingTip').textContent = controls.touch
    ? 'Hold Jump to glide. Drag while holding to steer.'
    : 'Hold Space to glide. Steer with your mouse.';
  const bar = $('loading').querySelector('.bar span');
  bar.style.width = '4%';
  try {
    const { ForestView } = await import('./view.js');
    if (!view) view = new ForestView($('world'), settings);
    view.resize();
    await view.load(which, (v) => {
      bar.style.width = roundPct(v);
    });
    game = view.newRun(settings.practice, event);
    hud.reset(game);
    view.draw(0.4);
    hud.update(0, view.cam);
    bar.style.width = '100%';
    await new Promise((resolve) => requestAnimationFrame(resolve));
    sound.ambience(true, true);
    mode('play');
    frames = rate = 0;
    previous = performance.now();
    if (waitingToPause || document.hidden || portrait()) pause();
    else raf = requestAnimationFrame(frame);
  } catch (err) {
    console.error(err);
    try {
      view?.dispose();
    } catch {}
    view = null;
    errorScreen(
      /webgl/i.test(String(err))
        ? 'Wildglide needs WebGL 2. Try opening the game in a browser with hardware acceleration enabled.'
        : 'Part of the forest could not load. Check your connection and try again.'
    );
  }
}
function roundPct(f) {
  return Math.round(f * 100) + '%';
}

function frame(now) {
  if (state !== 'play') return;
  const elapsed = Math.max(0.00001, (now - previous) / 1000);
  previous = now;
  const dt = Math.min(0.09, elapsed);
  const input = controls.consume();
  if (input.dx || input.dy) game.move.look(input.dx, input.dy);
  const steps = Math.ceil(dt * 100);
  for (let i = 0; i < steps; i++) {
    game.update(dt / steps, input);
    input.pressed = input.scan = input.hide = input.grip = false;
  }
  sound.update(game);
  view.draw(dt);
  hud.update(dt, view.cam);
  if (game.result) {
    end();
    return;
  }
  if (settings.quality === 'auto') {
    rate += Math.min(0.25, elapsed);
    frames++;
    // React quickly to sustained stalls, then adjust in smaller increments.
    // Avoid resizing render targets between otherwise healthy adjacent frames.
    if (frames === 6 && rate / frames > 0.058 && view.auto > 0.52) {
      view.auto = Math.max(0.52, view.auto - 0.27);
      view.resize();
      rate = frames = 0;
    } else if (frames === 30) {
      let last = view.auto;
      if (rate / frames > 0.026) view.auto = Math.max(0.52, view.auto - 0.1);
      if (rate / frames < 0.0176) view.auto = Math.min(1, view.auto + 0.06);
      if (view.auto !== last) view.resize();
      rate = frames = 0;
    }
  }
  raf = requestAnimationFrame(frame);
}
function portrait() {
  return matchMedia('(orientation:portrait)').matches;
}
function updateOrientation() {
  view?.resize();
  if (portrait()) {
    if (state === 'play') pause();
    if (panel.open) panel.close();
  } else {
    if (sheet && !panel.open) panel.showModal();
    if (state === 'paused' && view?.world) view.draw(0);
  }
}
function settingsSheet() {
  $('practiceRow').hidden = state !== 'home';
  for (const item of all('#settings input, #settings select')) {
    if (item.type === 'checkbox') item.checked = settings[item.id];
    else item.value = settings[item.id];
  }
  openSheet('settings', 'Settings');
}
$('settings').addEventListener('input', (e) => {
  const n = e.target;
  settings[n.id] = n.type === 'checkbox' ? n.checked : n.type === 'range' ? +n.value : n.value;
  if (n.id === 'volume') {
    settings.muted = false;
    sound.volume();
    soundLabel();
  }
  if (n.id === 'quality') {
    if (view) view.auto = 1;
    view?.resize();
  }
  if (n.id === 'reduced') $('dust').hidden = settings.reduced;
  if (n.id === 'thirdPerson') cameraLabel();
  current(selected);
  save();
});
$('settings').addEventListener('change', () => sound.play('click'));
const actions = {
  play: () => play(),
  resume,
  pause,
  home,
  guide: () => {
    guide();
    openSheet('guide', 'How to play');
  },
  settings: settingsSheet,
  close: dismiss,
  restart: () => play(),
  next: () => play((selected + 1) % 3),
  extend,
};
document.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button || button.closest('#touch')) return;
  if (button.dataset.action === 'camera') {
    // Pointer presses are handled in Controls. Keep keyboard and assistive activation.
    if (!e.detail) switchCamera();
    return;
  }
  if (!button.classList.contains('sound')) {
    sound.unlock();
    sound.play('click');
  }
  if (button.dataset.action) actions[button.dataset.action]?.();
  if (button.classList.contains('forest')) {
    current(+button.dataset.map);
    save();
  }
  if (button.classList.contains('full')) fullscreen();
  if (button.classList.contains('sound')) mute();
});
window.addEventListener('keydown', (e) => {
  if (panel.open || state !== 'home' || e.repeat) return;
  if (e.code === 'Enter' && e.target === document.body) {
    e.preventDefault();
    play();
  }
  if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
    current((selected + (e.code === 'ArrowRight' ? 1 : 2)) % 3);
    save();
  }
});
$('world').addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  if (state !== 'home')
    errorScreen('The graphics context was interrupted. Reload the page to enter the forest again.');
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
  sound.volume();
});
window.addEventListener('resize', updateOrientation);
window.addEventListener('blur', () => {
  if (state === 'play') pause();
});
document.addEventListener('fullscreenchange', fullLabel);
const rnd = random(1865);
for (let i = 0; i < 46; i++) {
  const n = document.createElement('b'),
    size = rnd.r(1.3, 4.4);
  n.style.cssText =
    'top:' +
    rnd.r(5, 104) +
    '%;left:' +
    rnd.r(4, 96) +
    '%;width:' +
    size +
    'px;height:' +
    size +
    'px;--duration:' +
    rnd.r(8, 19) +
    's;--wait:-' +
    rnd.r(1, 17) +
    's';
  $('dust').append(n);
}
$('dust').hidden = settings.reduced;
cameraLabel();
soundLabel();
fullLabel();
current(selected);
