// All sound is synthesised in the browser: a puttering engine, slipstream
// noise and soft chimes. No audio files, nothing fetched.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, pitch follows throttle.
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth';
    this.oscB = ctx.createOscillator(); this.oscB.type = 'square';
    this.oscA.connect(this.engineFilter);
    this.oscB.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.oscA.start(); this.oscB.start();

    // Slipstream: looped filtered noise, level follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    this.wind = ctx.createBufferSource();
    this.wind.buffer = buffer; this.wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 700;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    this.wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
    this.wind.start();
  }

  update(throttle, speed, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 46 + throttle * 88 + speed * 0.35;
    this.oscA.frequency.setTargetAtTime(rpm, t, 0.08);
    this.oscB.frequency.setTargetAtTime(rpm * 0.5 + 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(running && !this.muted ? 0.05 + throttle * 0.075 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(running && !this.muted ? Math.min(0.16, speed * 0.0016) : 0, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(420 + speed * 9, t, 0.2);
  }

  tone(freq, when, dur, gain = 0.16, type = 'sine') {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(gain, when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(g).connect(this.master);
    osc.start(when); osc.stop(when + dur + 0.05);
  }

  chime(centre) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(centre ? 880 : 659.25, t, 0.5);
    this.tone(centre ? 1318.5 : 987.77, t + 0.09, 0.65);
    if (centre) this.tone(1760, t + 0.18, 0.8, 0.12);
  }

  thud() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(58, t, 0.55, 0.4, 'triangle');
    this.tone(41, t + 0.03, 0.7, 0.35, 'sine');
  }

  fanfare() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, t + i * 0.14, 0.9, 0.15));
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
