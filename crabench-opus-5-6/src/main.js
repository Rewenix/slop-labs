import { App } from './app.js';

const $ = s => document.querySelector(s),
  canvas = $('#view'),
  caption = $('#caption'),
  age = $('#age'),
  sun = $('#sun'),
  sound = $('#sound'),
  deeds = Object.fromEntries([...document.querySelectorAll('[data-do]')].map(b => [b.dataset.do, b]));
const coarse = matchMedia('(pointer: coarse)').matches,
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches,
  params = new URLSearchParams(location.search);

// ---- one line of narration, in the corner of the picture
let hide = 0;
function say(text, seconds = 0) {
  clearTimeout(hide);
  if (text) {
    caption.textContent = text;
    caption.classList.remove('away');
    if (seconds) hide = setTimeout(() => caption.classList.add('away'), seconds * 1000);
  } else caption.classList.add('away');
}
const HINT = coarse
  ? 'Tap the sand to send it somewhere. Tap the crab and it will object.'
  : 'Click the sand to send it somewhere. Click the crab and it will object.';
const LINES = {
  walk: ['Sideways is the fast way. Its knees only bend in that direction.'],
  drive: ['You have the legs. All eight of them.'],
  threat: [
    'Threat display: arms wide, trying to look bigger than it is.',
    'It would rather bluff than fight. Mostly.',
    'Still bluffing. Keep going and find out.',
  ],
  snap: ['That was a pinch.', 'The slim claw is quicker. The heavy one hurts more.'],
  flee: ['It has had enough of you.'],
  bury: ['Digging in, back end first.'],
  buried: [
    coarse ? 'Buried to the eyes. Tap it to bring it back up.' : 'Buried to the eyes. Click it to bring it back up.',
  ],
  emerge: ['Up again, shaking off the sand.'],
  eat: ['Mussels are its favourite. The heavy claw cracks, the slim claw picks.'],
  ate: ['Gone in six bites.'],
  brace: ['Legs wide, eyes down, waiting for the water to go.'],
};
const told = {};
let touched = false,
  opening = true;
function state(name) {
  const busy = {
    feed: name === 'eat',
    provoke: name === 'threat' || name === 'snap',
    bury: name === 'bury' || name === 'buried',
    wave: name === 'brace',
  };
  for (const k in deeds) deeds[k].classList.toggle('busy', !!busy[k]);
  deeds.bury.textContent = name === 'buried' ? 'Dig out' : 'Bury';
  if (opening) {
    if (name === 'idle') {
      opening = false;
      if (!touched) say(HINT, 14);
    }
    return;
  }
  const lines = LINES[name];
  if (!lines) return;
  const n = (told[name] = (told[name] || 0) + 1);
  if ((name === 'walk' || name === 'drive') && n > 1) {
    say('');
    return;
  }
  say(lines[(n - 1) % lines.length], name === 'buried' ? 0 : 5.5);
}

// ---- sliders
const mix = (stops, t) => {
  const f = t * (stops.length - 1),
    i = Math.min(stops.length - 2, f | 0),
    u = f - i;
  return `rgb(${stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * u)).join(' ')})`;
};
const AGE = ['Fresh from a moult', 'A few months past a moult', 'Long past a moult'],
  SUN = ['Just above the horizon', 'Low', 'Mid-morning', 'High', 'Noon'];
const paint = () => {
  const a = age.value / 100,
    s = sun.value / 100;
  age.style.setProperty(
    '--tint',
    mix(
      [
        [109, 125, 53],
        [192, 122, 44],
        [194, 58, 27],
      ],
      a,
    ),
  );
  sun.style.setProperty(
    '--tint',
    mix(
      [
        [122, 74, 99],
        [233, 139, 78],
        [243, 207, 133],
        [156, 201, 230],
      ],
      s,
    ),
  );
  age.setAttribute('aria-valuetext', AGE[Math.min(2, (a * 3) | 0)]);
  sun.setAttribute('aria-valuetext', SUN[Math.min(4, (s * 5) | 0)]);
};
paint();

function fail(text) {
  say(text);
  document.documentElement.style.setProperty('--loaded', 0);
  $('.picture').style.background = 'center / cover url(./cover.webp)';
  canvas.hidden = true;
}

async function boot() {
  let app;
  try {
    app = new App(canvas, {
      quality: params.get('quality'),
      reduced,
      state,
      progress: p => $('#band').style.setProperty('--loaded', p),
    });
  } catch {
    fail(
      'The crab needs WebGL 2, and this browser has it switched off or missing. A current Chrome, Edge, Firefox or Safari will show it.',
    );
    return;
  }
  try {
    await app.load();
  } catch (e) {
    console.error(e);
    fail('The crab did not load. Check your connection, then reload the page.');
    return;
  }

  new ResizeObserver(() => {
    app.resize();
    app.draw();
  }).observe(canvas);
  let from = 0;
  for (const [k, b] of Object.entries(deeds)) {
    b.disabled = false;
    b.addEventListener('click', () => {
      touched = true;
      opening = false;
      if (app[k]() && k === 'wave') say('Here comes one.', 3);
    });
  }
  age.addEventListener('input', () => {
    paint();
    app.setAge(age.value / 100);
    if (!told.age) say('Green means freshly moulted. The shell reddens as it ages.', 6);
    told.age = true;
  });
  let queued = false;
  sun.addEventListener('input', () => {
    paint();
    if (!queued) {
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        app.setSun(sun.value / 100);
      });
    }
  });
  sound.disabled = false;
  sound.addEventListener('click', () => sound.setAttribute('aria-pressed', app.sound.toggle()));
  canvas.addEventListener('pointerdown', () => {
    from = performance.now();
  });
  canvas.addEventListener('pointerup', () => {
    if (performance.now() - from < 600) {
      touched = true;
    }
  });
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    app.stop();
    say('The graphics driver reset. Reload the page to bring the crab back.');
  });
  document.documentElement.classList.add('ready');
  say('');
  app.setAge(age.value / 100);
  if (app.brain.name === 'idle') {
    opening = false;
    say(HINT, 14);
  }
  app.start();
}
boot();
