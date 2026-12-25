import { clamp, flat, lerp } from './math.js';
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export class ForestSound {
  constructor(settings) {
    this.settings = settings;
    this.samples = {};
    this.ctx = null;
    this.stepTime = 0;
    this.nextBeat = 0;
    this.nextBark = 0;
    this.active = false;
    this.running = false;
  }
  unlock() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!this.ctx) {
      const ctx = (this.ctx = new Ctx());
      this.out = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 5;
      this.out.connect(comp);
      comp.connect(ctx.destination);
      this.out.gain.value = this.settings.muted ? 0 : this.settings.volume;
      const noise = (this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate));
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.wind = this.air(290);
      this.river = this.air(1240);
      for (const name of ['forest', 'hawk', 'fox', 'patter', 'claws']) {
        fetch(new URL('../audio/' + name + '.mp3', import.meta.url))
          .then((r) => r.arrayBuffer())
          .then((buf) => ctx.decodeAudioData(buf))
          .then((decoded) => {
            this.samples[name] = decoded;
            if (name === 'forest') this.loop();
          })
          .catch(() => {
            /* The forest is also playable with just the synthesized cues. */
          });
      }
    }
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  volume() {
    if (!this.ctx) return;
    this.out.gain.setTargetAtTime(
      this.settings.muted || document.hidden ? 0 : this.settings.volume,
      this.ctx.currentTime,
      0.045
    );
  }
  air(hz) {
    const c = this.ctx,
      s = c.createBufferSource(),
      gain = c.createGain(),
      filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = hz;
    filter.Q.value = 0.75;
    gain.gain.value = 0;
    s.buffer = this.noise;
    s.loop = true;
    s.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    s.start(0, Math.random() * 2);
    return { gain: gain.gain, freq: filter.frequency };
  }
  loop() {
    if (!this.samples.forest || this.bed) return;
    const c = this.ctx,
      source = c.createBufferSource();
    this.bed = c.createGain();
    this.bed.gain.value = 0;
    source.buffer = this.samples.forest;
    source.loop = true;
    source.connect(this.bed);
    this.bed.connect(this.out);
    source.start();
    this.ambience(this.active, this.running);
  }
  ambience(active, running) {
    this.active = active;
    this.running = running;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.bed?.gain.setTargetAtTime(active ? (running ? 0.76 : 0.33) : 0, t, 0.34);
    if (!running) {
      this.wind.gain.setTargetAtTime(0, t, 0.11);
      this.river.gain.setTargetAtTime(0, t, 0.2);
    }
  }
  sample(name, vol, rate = 1, pan = 0, start = 0, len = 0) {
    if (!this.ctx || !this.samples[name] || this.settings.muted) return;
    const c = this.ctx,
      s = c.createBufferSource(),
      g = c.createGain(),
      t = c.currentTime;
    s.buffer = this.samples[name];
    s.playbackRate.value = rate;
    const dur = (len || s.buffer.duration - start) / rate;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.setValueAtTime(vol, t + Math.max(0.009, dur - 0.035));
    g.gain.linearRampToValueAtTime(0, t + dur);
    s.connect(g);
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      p.connect(this.out);
    } else g.connect(this.out);
    s.start(t, start, Math.min(s.buffer.duration - start, len || s.buffer.duration));
  }
  chime(hz, amp = 0.1, duration = 0.32, wait = 0, end = hz, type = 'sine') {
    if (!this.ctx || this.settings.muted) return;
    const c = this.ctx,
      t = c.currentTime + wait;
    const s = c.createOscillator(),
      gain = c.createGain();
    s.type = type;
    s.frequency.setValueAtTime(hz, t);
    s.frequency.exponentialRampToValueAtTime(end, t + duration);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(amp, t + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    s.connect(gain);
    gain.connect(this.out);
    s.start(t);
    s.stop(t + duration + 0.01);
  }
  rush(low, high, vol, len) {
    if (!this.ctx) return;
    const c = this.ctx,
      t = c.currentTime,
      s = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.noise;
    filter.type = 'lowpass';
    filter.Q.value = 0.78;
    filter.frequency.setValueAtTime(low, t);
    filter.frequency.exponentialRampToValueAtTime(high, t + len);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + len * 0.24);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(filter);
    filter.connect(g);
    g.connect(this.out);
    s.start(t, Math.random() * 1.7, len);
  }
  play(name, data = {}, run = null) {
    if (!this.ctx || this.settings.muted) return;
    const p = run?.p,
      t = this.ctx.currentTime;
    switch (name) {
      case 'click':
        this.chime(624, 0.054, 0.113, 0, 350);
        this.chime(1158, 0.013, 0.105, 0.017, 942);
        break;
      case 'begin':
        [392, 493.88, 587.33, 783.99].forEach((hz, i) => this.chime(hz, 0.08, 0.56, i * 0.082));
        break;
      case 'step':
        if (t < this.stepTime + 0.074) break;
        this.stepTime = t;
        if (data.mode === 'water') this.rush(1850, 440, 0.17, 0.19);
        else if (data.mode === 'climb' || data.mode === 'branch' || data.mode === 'cling') {
          this.sample(
            'claws',
            0.52,
            1 + Math.random() * 0.38,
            Math.sin(p.step) * 0.47,
            pick([0.25, 1.635, 2.799, 5.645]),
            0.21
          );
          this.chime(138, 0.033, 0.079, 0, 85);
        } else
          this.sample(
            'patter',
            0.86,
            1 + Math.random() * 0.3,
            Math.sin(p.step) * 0.4,
            pick([0.37, 0.68, 1.29, 1.47, 2.17, 2.82, 3.23]),
            0.2
          );
        break;
      case 'leap':
        this.sample('claws', 0.45, 1.05, 0, 0.24, 0.34);
        this.rush(460, 1050, 0.19, 0.34);
        break;
      case 'open':
        this.rush(360, 1440, 0.26, 0.56);
        break;
      case 'fold':
        this.rush(1280, 380, 0.21, 0.23);
        break;
      case 'splash':
        this.rush(3200, 410, 0.31, 0.52);
        break;
      case 'climb':
        this.sample('claws', 0.87, 0.91, 0, 0.23, 0.66);
        this.chime(119, 0.124, 0.19, 0, 56);
        break;
      case 'perch':
        this.sample('claws', 0.69, 1.08, 0, 1.58, 0.44);
        this.rush(380, 920, 0.071, 0.32);
        break;
      case 'land':
        if (data.water) {
          this.play('splash');
          break;
        }
        this.sample(data.branch ? 'claws' : 'patter', 0.77, 0.82, 0, data.branch ? 1.64 : 2.56, 0.36);
        this.chime(105, 0.046 + data.impact * 0.14, 0.16, 0, 44);
        break;
      case 'pickup': {
        const root = [659, 784, 988][data.carried - 1] || 784;
        this.chime(root, 0.091, 0.33);
        this.chime(root * 1.5, 0.068, 0.39, 0.069);
        this.sample('claws', 0.23, 1.52, 0, 0.28, 0.1);
        break;
      }
      case 'scan':
        this.chime(740, 0.058, 0.4);
        this.chime(1109, 0.041, 0.65, 0.11);
        break;
      case 'stash':
        this.sample('patter', 0.74, 1.19, 0, 1.04, 0.74);
        [523, 659, 784, 1047].forEach((hz, i) => this.chime(hz, 0.069, 0.57, i * 0.071));
        break;
      case 'bark':
      case 'screech': {
        // Two foxes can see the player on the same frame. Avoid doubling
        // the same recording and keep a hawk call audible over the chase.
        if (name === 'bark') {
          if (t < this.nextBark) break;
          this.nextBark = t + 1.22;
        }
        // The listener's right ear follows the squirrel around a branch.
        const dx = data.predator.x - p.x,
          dy = data.predator.y - p.y,
          dz = data.predator.z - p.z;
        const side = dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw);
        const front = dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw);
        const up = dy * Math.cos(p.pitch) - front * Math.sin(p.pitch);
        const pan =
          ((side * Math.cos(p.roll) + up * Math.sin(p.roll)) * 0.82) / Math.max(0.01, Math.hypot(dx, dy, dz));
        this.sample(name === 'bark' ? 'fox' : 'hawk', 0.68, 0.94 + Math.random() * 0.1, pan);
        break;
      }
      case 'hit':
        this.rush(840, 90, 0.5, 0.5);
        this.chime(209, 0.16, 0.37, 0, 66, 'triangle');
        break;
      case 'finish':
        (data.win
          ? [392, 493.88, 587.33, 783.99, 880, 987.77, 1174.66, 1567.9]
          : [392, 349, 294, 220]
        ).forEach((hz, i) => {
          this.chime(hz, 0.091, 0.88, i * 0.14 + 0.34);
          this.chime(hz * 0.5, 0.048, 1.15, i * 0.14 + 0.32);
        });
        break;
    }
  }
  update(run) {
    if (!this.ctx) return;
    const p = run.p,
      time = this.ctx.currentTime;
    const fast = clamp(p.speed / 16, 0, 1);
    const air = p.mode === 'glide' ? 1 : p.mode === 'air' ? 0.56 : 0.13;
    this.wind.gain.setTargetAtTime(fast * 0.26 * air, time, 0.146);
    this.wind.freq.setTargetAtTime(lerp(187, 542, fast), time, 0.16);
    const water = run.world.shore(p.x, p.z);
    const wt = clamp(1 - Math.hypot(Math.max(0, water), p.y - run.world.map.water) / 11, 0, 1);
    this.river.gain.setTargetAtTime(wt * (run.world.map.id === 1 ? 0.027 : 0.093), time, 0.44);
    if (run.hunt.threat && this.nextBeat < time) {
      const d = flat(run.hunt.threat, p);
      this.chime(91, 0.097, 0.18, 0, 47);
      this.chime(82, 0.06, 0.24, 0.14, 42);
      this.nextBeat = time + clamp(0.43 + d * 0.027, 0.5, 0.87);
    }
  }
}
