// The music masters repeat half a second at the end. Looping within that
// overlap keeps MP3 padding and decoder priming outside the actual joins.
const LOOPS = {
  menu: 34.9090833333, ride: 60, port: 66.6666666667,
  rush: 64, night: 56.4705833333,
};

// [offset, duration] in seconds in one effects sprite. Ambience and freewheel
// loops have 50 ms of matched material on either side of the loop points.
const CLIPS = {
  tick: [.100, .20], pop: [.400, .25], twang: [.750, .32], bip: [1.170, .50],
  shimmer: [1.770, 1.844], prize: [3.714, 1.444], glint: [5.258, .37], bell: [5.728, 1.768],
  wood: [7.596, .52], land: [8.216, .52], crate: [8.836, .92], impact: [9.856, .90],
  wing: [10.856, .65], swipe: [11.606, .55], boost: [12.256, 1.406], splash: [13.762, 2.017],
  victory: [15.879, 4.30], fail: [20.279, 1.84],
  tire: [22.269, 4.25], sea: [26.719, 8.90], air: [35.819, 4.55],
  cheer: [40.519, 4],
};
// Separate download for Stormbreak and Lantern Cove.
const WEATHER = {3: [.1, 16, .21], 4: [16.3, 11.5, .069]};
const RIDER_EVENTS = new Set([
  'bell', 'jump', 'glide', 'fish', 'shell', 'hoop', 'heart', 'flip', 'land',
  'perfect', 'wobble', 'boost', 'hit', 'smash', 'splash', 'bounce', 'checkpoint',
]);
const bound = (x, max = 1) => Math.min(max, Math.max(0, Number(x) || 0));
const vary = (amount = .045) => 1 + (Math.random() * 2 - 1) * amount;
const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
const smallDevice = globalThis.navigator?.maxTouchPoints > 0 ||
  (globalThis.navigator?.deviceMemory || 8) <= 4;

function gainNode(context, target, amplitude) {
  const gain = context.createGain();
  gain.gain.value = amplitude;
  gain.connect(target);
  return gain;
}

export class GameAudio {
  constructor(options = {}) {
    this.settings = {music: .65, sfx: .8, muted: false};
    this.track = 'off';
    this.ctx = null;
    this.buffers = new Map();
    this.scores = new Map();
    this.loading = new Map();
    this.failed = new Set();
    this.last = {};
    this.players = [];
    this.round = 0;
    this.rideState = {};
    this.paused = false;
    this.pos = 0;
    this.duckUntil = 0;
    this.set(options);
    if (Context && Offline && !this.settings.muted) this._load('effects');
  }

  _load(key) {
    if (this.buffers.has(key) || this.loading.has(key) || this.failed.has(key)) return;
    if (!Context || (!this.ctx && !Offline)) return;
    // Prepare the first click before the gesture without opening an output device.
    const task = (async () => {
      const score = !!LOOPS[key];
      let data = this.scores.get(key);
      if (!data) {
        const file = await fetch(new URL('./sound/' + key + '.mp3', import.meta.url), {priority: 'low'});
        if (!file.ok) throw new Error('Missing game sound');
        data = await file.arrayBuffer();
        if (score) this.scores.set(key, data);
      }
      // MP3s expand significantly in memory. Keep the handheld mix at
      // 32 kHz, and never inflate the buffers for a 96 kHz output device.
      const rate = smallDevice ? 32000 : 48000;
      let decode = this.ctx;
      if (Offline && (!decode || decode.sampleRate > rate)) {
        try {
          this.decoder ??= new Offline(2, 1, rate);
          decode = this.decoder;
        } catch { /* use the live context once the user has unlocked it */ }
      }
      if (!decode) throw new Error('Audio requires a gesture');
      // decodeAudioData transfers its input. Keep the compact MP3 so returning
      // to an older course never requires a second download.
      const buffer = await decode.decodeAudioData(score ? data.slice(0) : data);
      this.buffers.set(key, buffer);
      if (key === 'effects') {
        // Some decoders retain a short encoder delay. Use the first click as a
        // timing reference so the other transients line up on those devices too.
        const first = buffer.getChannelData(0);
        const limit = Math.min(first.length, Math.ceil(buffer.sampleRate * .16));
        for (let i = 0; i < limit; i++) {
          if (Math.abs(first[i]) > .12) {
            this.pos = Math.min(.04, Math.max(-.008, i / buffer.sampleRate - .11555));
            break;
          }
        }
        this._ambience();
      } else if (key === 'weather') this._weather();
      else {
        if (this.track === key) this._song();
        // Two decoded scores cover a seamless crossfade. Other scores stay
        // compressed. Never evict the audible music or a requested transition.
        const cached = [...this.buffers.keys()].filter(name => LOOPS[name]);
        if (cached.length > 2) {
          const oldest = cached.find(name => name !== this.track && name !== this.song?.key);
          this.buffers.delete(oldest);
        }
      }
    })();
    this.loading.set(key, task.catch(() => this.failed.add(key)).finally(() => this.loading.delete(key)));
  }

  unlock() {
    if (!Context || this.unsupported) return;
    try {
      if (!this.ctx) {
        const c = this.ctx = new Context({latencyHint: 'interactive'});
        this.master = gainNode(c, c.destination, this.settings.muted ? 0 : .9);
        this.musicGain = gainNode(c, this.master, this.settings.music * .68);
        this.filter = c.createBiquadFilter();
        this.filter.type = 'lowpass';
        this.filter.frequency.value = Math.min(20500, c.sampleRate * .49);
        this.filter.Q.value = -3;
        this.filter.connect(this.musicGain);
        this.duck = gainNode(c, this.filter, 1);
        this.fx = gainNode(c, this.master, this.settings.sfx);
        globalThis.document?.addEventListener('visibilitychange', () => {
          if (document.hidden) c.suspend().catch(() => {});
          else c.resume().catch(() => {});
        });
        globalThis.addEventListener?.('online', () => {
          this.failed.clear();
          if (!this.settings.muted) this._prepare();
        });
        // A browser may permit decoding only in the live context.
        this.failed.clear();
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      if (!this.settings.muted) this._prepare();
    } catch {
      this.unsupported = true;
      this.ctx = null;
    }
  }

  _prepare() {
    this._load('effects');
    this._ambience();
    this._song();
    this._weather();
  }

  _ease(param, value, time = .025) {
    const now = this.ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, time);
  }

  set(settings = {}) {
    const s = this.settings;
    if (settings.muted != null) s.muted = !!settings.muted;
    if (settings.sfx != null) s.sfx = bound(settings.sfx);
    if (settings.music != null) s.music = bound(settings.music);
    if (!this.ctx) return;
    this._ease(this.master.gain, s.muted ? 0 : .9, .004);
    this._ease(this.musicGain.gain, s.music * .68);
    this._ease(this.fx.gain, s.sfx);
    if (!s.muted) this._prepare();
  }

  music(track) {
    const key = Object.prototype.hasOwnProperty.call(LOOPS, track) ? track : 'off';
    if (this.track !== key) {
      this.track = key;
      this.paused = false;
      this._mix();
      if (key === 'menu' || key === 'off') {
        this.round++;
        this.ride(0);
      }
      this._ocean();
      this._weather();
    }
    this._song();
  }

  _song() {
    const key = this.track;
    if (key === this.song?.key) return;
    const c = this.ctx;
    // On a slow connection keep the current tune until its replacement is
    // ready. A stale decode can never start music from an earlier screen.
    const active = key !== 'off' && !this.settings.muted && this.settings.music;
    if (active) this._load(key);
    const buffer = this.buffers.get(key);
    if (active && !buffer) return;
    if (this.song) {
      this._ease(this.song.level.gain, 0, .095);
      this.song.src.stop(c.currentTime + .58);
      this.song = null;
    }
    if (!active || !c) return;
    this.buffers.delete(key);
    this.buffers.set(key, buffer);
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = .125;
    src.loopEnd = .125 + LOOPS[key];
    const level = gainNode(c, this.duck, 0);
    src.connect(level);
    this._ease(level.gain, 1, .085);
    src.start();
    this.song = {key, src, level};
  }

  _mix() {
    if (!this.ctx) return;
    const normal = this.paused ? .23 : 1;
    const quiet = this.duckUntil > this.ctx.currentTime;
    const open = Math.min(20500, this.ctx.sampleRate * .49);
    this._ease(this.filter.frequency, this.paused ? 1150 : open, .045);
    this._ease(this.duck.gain, quiet ? .08 : normal, quiet ? .021 : .083);
    if (quiet) this.duck.gain.setTargetAtTime(normal, this.duckUntil, .28);
  }

  _ambience() {
    const c = this.ctx, buffer = this.buffers.get('effects');
    if (!c || this.beds || !buffer) return;
    this.beds = {};
    for (const key of ['tire', 'air', 'sea']) {
      const [start, len] = CLIPS[key];
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = start + this.pos;
      src.loopEnd = src.loopStart + len;
      const level = gainNode(c, this.fx, 0);
      src.connect(level);
      src.start(c.currentTime, src.loopStart);
      this.beds[key] = {src, level};
    }
    this._ocean();
  }

  _ocean() {
    if (!this.beds) return;
    const volume = this.track === 'off' ? 0 : this.track === 'menu' ? .136 : this.course === 1 ? .085 : .052;
    this._ease(this.beds.sea.level.gain, volume, .29);
  }

  stage(index) {
    this.round++;
    this.course = index;
    this._ocean();
    this._weather();
  }

  _weather() {
    const c = this.ctx;
    const inRace = this.track !== 'menu' && this.track !== 'off';
    const key = inRace && WEATHER[this.course];
    if (key === this.sky?.key) return;
    if (this.sky) {
      this._ease(this.sky.level.gain, 0, .13);
      this.sky.src.stop(c.currentTime + .8);
      this.sky = null;
    }
    if (!key || !c || this.settings.muted || !this.settings.sfx) return;
    this._load('weather');
    const buffer = this.buffers.get('weather');
    if (!buffer) return;
    const [start, len, volume] = key;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = start;
    src.loopEnd = start + len;
    const level = gainNode(c, this.fx, 0);
    src.connect(level);
    src.start(c.currentTime, start);
    this._ease(level.gain, volume, .18);
    this.sky = {key, src, level};
  }

  ride(speed, airborne = false, glide = false, boost = false) {
    if (!this.beds) return;
    const s = this.paused ? 0 : bound(speed, 1.25);
    const {tire, air} = this.beds;
    const now = this.ctx.currentTime;
    const last = this.rideState;
    if (last.speed === s && last.airborne === airborne && last.glide === glide && last.boost === boost) return;
    if (s && last.speed && now - last.time < .033) return;
    this.rideState = {speed: s, airborne, glide, boost, time: now};
    const roll = !s || airborne ? 0 : (.055 + s * .101);
    const wind = s * (.063 + (glide ? .06 : airborne ? .03 : 0) + (boost ? .097 : 0));
    this._ease(tire.level.gain, roll, .041);
    this._ease(air.level.gain, wind, .096);
    this._ease(tire.src.playbackRate, .51 + s * .89, .055);
    this._ease(air.src.playbackRate, .68 + s * .42 + (boost ? .15 : 0), .13);
  }

  _sound(key, volume, rate = 1, delay = 0, output = this.fx) {
    const [start, duration] = CLIPS[key];
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.buffers.get('effects');
    src.playbackRate.value = rate;
    src.connect(gainNode(c, output, volume));
    const at = c.currentTime + delay;
    src.start(at, start + this.pos);
    src.stop(at + duration / rate);
  }

  play(event, value = 0) {
    if (event === 'finish' || event === 'fail' || event === 'pause') this.round++;
    this._play(event, value, this);
  }

  playerSound(player, event, value = 0) {
    if ((player !== 0 && player !== 1) || !RIDER_EVENTS.has(event)) return;
    const c = this.ctx;
    if (!c || this.settings.muted || !this.settings.sfx) return;
    // Both bikes can collect the same fish in the same frame. Give each a
    // persistent effects bus, cooldowns and pitch history independent of solo.
    let channel = this.players[player];
    if (!channel) {
      let output = this.fx;
      if (c.createStereoPanner) {
        try {
          const pan = c.createStereoPanner();
          pan.pan.value = player === 0 ? -.29 : .29;
          pan.connect(output);
          output = pan;
        } catch { /* Older devices can still mix both riders in the center. */ }
      }
      channel = this.players[player] = {fx: gainNode(c, output, .69)};
    }
    if (channel.round !== this.round) {
      channel.round = this.round;
      channel.last = {};
      channel.streak = 0;
    }
    this._play(event, value, channel);
  }

  _play(event, value, channel) {
    const c = this.ctx;
    if (!c) return;
    const now = c.currentTime;
    if (event === 'pause' || event === 'resume' || event === 'go') {
      this.paused = event === 'pause';
      if (this.paused) this.ride(0);
      else this.duckUntil = 0;
      this._mix();
    }
    if (this.settings.muted || !this.settings.sfx) return;
    if (!this.buffers.has('effects')) {
      const round = this.round;
      this.loading.get('effects')?.then(() => {
        if (this.ctx !== c || (channel !== this && this.round !== round)) return;
        if (this.buffers.has('effects') && c.currentTime - now < .32) this._play(event, value, channel);
      });
      return;
    }
    const previous = channel.last[event] ?? -100;
    const elapsed = now - previous;
    if (elapsed < (event === 'hover' ? .072 : event === 'glide' ? .25 : .028)) return;
    channel.last[event] = now;
    // Separate simultaneous attacks by a few milliseconds so identical
    // transients don't double in amplitude when both riders hit an obstacle.
    const offset = channel === this.players[1] ? .006 : 0;
    const sound = (clip, gain, rate, delay = 0) => this._sound(clip, gain, rate, delay + offset, channel.fx);
    const v = typeof value === 'object'
      ? value?.intensity ?? value?.chain ?? value?.amount ?? 0 : value;
    switch (event) {
      case 'hover':
        sound('tick', .081, .64 * vary());
        break;
      case 'click':
        sound('pop', .42, .94 * vary());
        sound('tick', .094, .67);
        break;
      case 'back': case 'pause':
        sound('pop', .32, .61);
        sound('swipe', .14, 1.65);
        break;
      case 'start': case 'resume': case 'bell':
        sound('bell', event === 'bell' ? .36 : .32, .80 * vary(.024));
        break;
      case 'count':
        sound('bip', .27, .91);
        break;
      case 'go':
        sound('twang', .3, 1.16);
        sound('swipe', .27, .9);
        break;
      case 'jump':
        sound('swipe', .26, 1.44 * vary());
        sound('twang', .105, .68 * vary());
        break;
      case 'glide':
        sound('wing', .27, .83 * vary());
        break;
      case 'fish': {
        // Short, progressively brighter pops for rapid chains. The first catch
        // after a gap resets the pitch rise, even if the score combo survived.
        channel.streak = elapsed > .58 ? 0 : Math.min(9, (channel.streak || 0) + 1);
        const pitch = .77 + channel.streak * .052 + .03 * bound(v / 30);
        sound('pop', .30, pitch);
        sound('glint', .155, 1.52 * pitch);
        break;
      }
      case 'shell':
        sound('shimmer', .57, 1.08);
        sound('pop', .26, .88);
        break;
      case 'hoop':
        sound('swipe', .32, 1.22);
        sound('prize', .41, 1.21);
        break;
      case 'heart':
        sound('prize', .49, .92);
        break;
      case 'flip':
        sound('wing', .32, 1.45 * vary());
        break;
      case 'land':
        sound('land', .21 + .26 * (bound(v) || 1), vary());
        break;
      case 'perfect':
        sound('wood', .36, 1.08);
        sound('prize', .38, 1.45 + .09 * bound(v, 3), .034);
        break;
      case 'wobble':
        sound('impact', .47, .77);
        break;
      case 'boost':
        sound('boost', .59, 1.32);
        sound('swipe', .32, .94);
        break;
      case 'hit': {
        const box = value?.item?.type === 'box';
        // The two layers of the crate crash stack sharply in split screen.
        const force = box && channel !== this ? .68 : 1;
        sound(box ? 'crate' : 'impact', .72 * force, .87 * vary());
        sound('wood', .50 * force, .81);
        break;
      }
      case 'smash':
        sound('crate', .56, 1.17 * vary());
        break;
      case 'splash':
        sound('splash', .81, 1.05 * vary());
        if (channel !== this) break;
        // Briefly muffle the score under water, leaving the splash itself clear.
        this._ease(this.filter.frequency, 640, .031);
        this.filter.frequency.setTargetAtTime(Math.min(20500, c.sampleRate * .49), now + .28, .12);
        break;
      case 'bounce':
        sound('twang', .26, .72);
        sound('wood', .39, 1.29);
        break;
      case 'checkpoint':
        sound('bell', .24, .98);
        break;
      case 'finish': case 'fail': {
        this.ride(0);
        const win = event === 'finish';
        this.duckUntil = now + (win ? 3.25 : 1.79);
        this._mix();
        sound(win ? 'victory' : 'fail', win ? .64 : .69, 1, win ? .04 : .27);
        if (win) sound('cheer', .54);
        break;
      }
      case 'star':
        sound('prize', .49, 1.04 + bound(v, 3) * .17);
        break;
      case 'unlock':
        sound('shimmer', .52, .97);
        break;
      case 'record':
        sound('shimmer', .49, 1.33);
        break;
    }
  }
}
