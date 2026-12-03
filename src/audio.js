// Tiny synthesized soundscape: surf, outboard engine, UI chimes. No audio files needed.
export class GameAudio {
  init() {
    if (this.ctx) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0.6;
      this.master.connect(ctx.destination);

      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
      const surf = ctx.createBufferSource();
      surf.buffer = buf;
      surf.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 700;
      const sg = ctx.createGain();
      sg.gain.value = 0.25;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.11;
      const lg = ctx.createGain();
      lg.gain.value = 0.12;
      lfo.connect(lg).connect(sg.gain);
      surf.connect(lp).connect(sg).connect(this.master);
      surf.start();
      lfo.start();

      this.eng = ctx.createOscillator();
      this.eng.type = 'sawtooth';
      this.eng.frequency.value = 40;
      const ef = ctx.createBiquadFilter();
      ef.type = 'lowpass';
      ef.frequency.value = 380;
      this.engGain = ctx.createGain();
      this.engGain.gain.value = 0;
      this.eng.connect(ef).connect(this.engGain).connect(this.master);
      this.eng.start();
    } catch (e) {
      this.ctx = null;
    }
  }
  engine(on, f = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.eng.frequency.setTargetAtTime(38 + f * 75, t, 0.1);
    this.engGain.gain.setTargetAtTime(on ? 0.05 + f * 0.08 : 0, t, 0.15);
  }
  chime(up = true) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(up ? 523 : 330, t);
    o.frequency.exponentialRampToValueAtTime(up ? 1046 : 165, t + 0.25);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.65);
  }
}
