// audio.js — every sound is synthesized with WebAudio, nothing is loaded.
// A small SFX synth (thump, whoosh, tick, bell, boom) plus a quiet procedural
// music loop: a bass line and pentatonic plucks on a 112 BPM step sequencer.
// Audio starts on the first user gesture; M toggles mute.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.musicTimer = null;
    this.musicStep = 0;
    this.musicOn = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  _tone(freqA, freqB, dur, type, vol, when = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freqA, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, freqB), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  _noise(dur, filterFreq, vol, when = 0, sweepTo = null) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + when;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(filterFreq, t0);
    if (sweepTo !== null) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    f.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
  }

  punch() {
    this._tone(170, 55, 0.12, 'sine', 0.5);
    this._noise(0.08, 900, 0.35);
  }

  kick() {
    this._tone(130, 40, 0.18, 'sine', 0.6);
    this._noise(0.12, 500, 0.4);
  }

  block() {
    this._tone(720, 620, 0.06, 'square', 0.12);
    this._noise(0.05, 2400, 0.15);
  }

  whiff() {
    this._noise(0.09, 1400, 0.12, 0, 500);
  }

  jump() {
    this._noise(0.12, 800, 0.1, 0, 2200);
  }

  special() {
    this._tone(880, 220, 0.25, 'sawtooth', 0.14);
    this._noise(0.25, 1800, 0.25, 0, 400);
  }

  bell() {
    this._tone(1244, 1244, 0.5, 'sine', 0.3);
    this._tone(1866, 1866, 0.4, 'sine', 0.12, 0.02);
  }

  ko() {
    this._tone(90, 28, 0.7, 'sine', 0.8);
    this._noise(0.5, 300, 0.6);
    this._tone(55, 30, 0.9, 'triangle', 0.4, 0.05);
  }

  click() {
    this._tone(660, 660, 0.05, 'square', 0.1);
  }

  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.musicStep = 0;
    const stepDur = 60 / 112 / 2; // eighth notes at 112 BPM
    // A-minor pentatonic walk over a I–VI–III–VII bass line, all original.
    const bass = [55, 55, 43.65, 49, 55, 55, 65.41, 49];
    const pluck = [220, 261.63, 329.63, 392, 329.63, 261.63, 220, 196];
    const tick = () => {
      if (!this.musicOn) return;
      const s = this.musicStep % 16;
      if (s % 2 === 0) this._tone(bass[(s / 2) | 0], bass[(s / 2) | 0], 0.22, 'triangle', 0.16);
      if (s % 4 === 2) this._tone(pluck[(s / 2) | 0], pluck[(s / 2) | 0], 0.18, 'sine', 0.07);
      this.musicStep++;
    };
    tick();
    this.musicTimer = window.setInterval(tick, stepDur * 1000);
  }

  stopMusic() {
    this.musicOn = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}
