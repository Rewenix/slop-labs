// Every sound is synthesised: surf, footfalls, claw snaps, cracking shell, digging.
export class Sound {
  constructor() {
    this.on = false;
  }
  toggle() {
    this.on ? this.stop() : this.start();
    return this.on;
  }
  start() {
    if (!this.ac) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return;
      const ac = (this.ac = new A());
      this.out = ac.createGain();
      this.out.gain.value = 0;
      const lim = ac.createDynamicsCompressor();
      this.out.connect(lim).connect(ac.destination);
      const n = ac.sampleRate * 4,
        b = (this.noise = ac.createBuffer(1, n, ac.sampleRate)),
        d = b.getChannelData(0);
      let l = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1;
        l = l * 0.97 + w * 0.03;
        d[i] = w * 0.35 + l * 2.2;
      }
      const surf = (f, q, g) => {
        const s = ac.createBufferSource();
        s.buffer = b;
        s.loop = true;
        s.loopStart = Math.random();
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = f;
        lp.Q.value = q;
        const a = ac.createGain();
        a.gain.value = g;
        s.connect(lp).connect(a).connect(this.out);
        s.start();
        return { lp, a };
      };
      this.bed = surf(420, 0.3, 0.22);
      this.wash = surf(1800, 0.2, 0);
      this.sand = surf(3200, 0.4, 0);
    }
    this.ac.resume();
    this.on = true;
    this.out.gain.setTargetAtTime(0.9, this.ac.currentTime, 0.3);
  }
  stop() {
    this.on = false;
    this.out?.gain.setTargetAtTime(0, this.ac.currentTime, 0.12);
  }
  burst(freq, q, len, gain, type = 'bandpass', rate = 1) {
    if (!this.on) return;
    const ac = this.ac,
      t = ac.currentTime,
      s = ac.createBufferSource(),
      f = ac.createBiquadFilter(),
      g = ac.createGain();
    s.buffer = this.noise;
    s.playbackRate.value = rate;
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 3);
    s.stop(t + len + 0.02);
  }
  step(k) {
    this.burst(2300 + Math.random() * 1500, 1.6, 0.035, 0.1 * k);
    this.burst(620, 0.8, 0.03, 0.06 * k);
  }
  click(k = 1) {
    this.burst(2900, 5, 0.045, 0.9 * k);
    this.burst(1250, 7, 0.06, 0.7 * k);
    this.burst(320, 1.5, 0.05, 0.35 * k, 'lowpass');
  }
  crunch(k = 1) {
    for (let i = 0; i < 5; i++)
      setTimeout(
        () => this.burst(900 + Math.random() * 3200, 2.5, 0.04 + Math.random() * 0.05, 0.5 * k * (1 - i * 0.13)),
        i * (14 + Math.random() * 26),
      );
  }
  thud(k = 1) {
    this.burst(190, 0.8, 0.1, 0.8 * k, 'lowpass');
    this.burst(1500, 0.7, 0.07, 0.15 * k);
  }
  frame(t, tide, crabZ, digging) {
    if (!this.on) return;
    const s = (tide.t - tide.w0.x) / tide.w0.y,
      near = Math.max(0, 1 - Math.abs(tide.front(0) - crabZ) / 60),
      v = Math.abs(s) < 1 ? (1 - s * s) * (0.25 + near) : 0,
      T = this.ac.currentTime;
    this.bed.a.gain.setTargetAtTime(0.17 + 0.07 * Math.sin(t * 0.55), T, 0.3);
    this.bed.lp.frequency.setTargetAtTime(380 + 160 * Math.sin(t * 0.55), T, 0.3);
    this.wash.a.gain.setTargetAtTime(0.34 * v, T, 0.25);
    this.wash.lp.frequency.setTargetAtTime(900 + 2600 * v, T, 0.25);
    this.sand.a.gain.setTargetAtTime(digging ? 0.16 + 0.1 * Math.sin(t * 23) : 0, T, 0.05);
  }
}
