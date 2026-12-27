// Instrumenty syntezowane na żywo. Działają tak samo w AudioContext i OfflineAudioContext.
export class Synth {
  constructor(ctx, song) {
    this.ctx = ctx;
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    this.gain = gain;
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -10; limit.ratio.value = 12; limit.attack.value = 0.002; limit.release.value = 0.15;
    this.out = gain(0.76, ctx.destination); limit.connect(this.out);
    this.master = gain(0.8, limit);
    this.duck = gain(1, this.master); // bas i melodia przygasają pod stopą
    this.delay = ctx.createDelay(2); this.fb = gain(0.42); this.delay.connect(this.fb).connect(this.delay); this.delaySend = gain(0, this.delay);
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2800; this.delay.connect(tone).connect(this.duck);
    const verb = ctx.createConvolver(), len = ctx.sampleRate * 2.2 | 0, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    let s = 7; const rnd = () => (s = s * 48271 % 2147483647) / 1073741823.5 - 1;
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = rnd() * (1 - i / len) ** 3; }
    verb.buffer = ir; verb.connect(this.master); this.verbSend = gain(0, verb);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = rnd();
    this.ch = Array.from({ length: 8 }, (_, i) => gain(0, i > 5 ? this.duck : this.master));
    this.ch[7].connect(this.delaySend); this.ch[7].connect(this.verbSend);
    gain(0.35, this.verbSend); const snare = gain(0.3, this.verbSend); this.ch[1].connect(snare); this.ch[2].connect(snare);
    this.update(song, true);
  }
  update(song, now) {
    this.song = song; const t = this.ctx.currentTime, set = (p, v) => now ? (p.value = v) : p.setTargetAtTime(v, t, 0.02);
    this.ch.forEach((c, i) => set(c.gain, (song.vol[i] / 100) ** 1.6));
    set(this.delaySend.gain, song.delay / 100); set(this.verbSend.gain, song.verb / 100); set(this.delay.delayTime, 60 / song.bpm * 0.75);
  }
  env(t, peak, dec, to, att = 0.002) { const g = this.gain(0, to); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + att); g.gain.exponentialRampToValueAtTime(0.0008, t + att + dec); return g; }
  osc(type, f, t, end, to) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(to); o.start(t); o.stop(end); return o; }
  hiss(type, f, q, t, end, to) { const n = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(); n.buffer = this.noise; n.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; n.connect(b).connect(to); n.start(t, (t * 7.3) % 0.9); n.stop(end); }

  play({ part, vel, freq, dur }, t) {
    const to = this.ch[part];
    switch (part) {
      case 0: {
        const o = this.osc('sine', 165, t, t + 0.5, this.env(t, vel * 1.1, 0.42, to)); o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
        this.hiss('highpass', 2500, 0.5, t, t + 0.02, this.env(t, vel * 0.25, 0.012, to));
        const d = this.duck.gain; d.setValueAtTime(1, t); d.linearRampToValueAtTime(0.45, t + 0.012); d.linearRampToValueAtTime(1, t + 0.2); break;
      }
      case 1: { const o = this.osc('triangle', 230, t, t + 0.2, this.env(t, vel * 0.55, 0.13, to)); o.frequency.exponentialRampToValueAtTime(150, t + 0.07); this.hiss('highpass', 1500, 0.4, t, t + 0.3, this.env(t, vel * 0.55, 0.19, to)); break; }
      case 2: for (const [d, l] of [[0, 0.018], [0.013, 0.018], [0.027, 0.2]]) this.hiss('bandpass', 1500, 1.1, t + d, t + d + l + 0.05, this.env(t + d, vel * 1.1, l, to)); break;
      case 3: this.hiss('highpass', 8200, 0.7, t, t + 0.1, this.env(t, vel * 0.42, 0.045, to)); break;
      case 4: this.hiss('highpass', 7200, 0.7, t, t + 0.45, this.env(t, vel * 0.38, 0.3, to)); break;
      case 5: { const o = this.osc('sine', 190, t, t + 0.4, this.env(t, vel * 0.85, 0.28, to)); o.frequency.exponentialRampToValueAtTime(85, t + 0.2); break; }
      case 6: {
        const top = 90 * 2 ** (this.song.cut / 100 * 6), f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 7;
        f.frequency.setValueAtTime(Math.min(9000, top * 2.2), t); f.frequency.exponentialRampToValueAtTime(Math.max(60, top * 0.55), t + 0.22);
        const g = this.gain(0, to), end = t + dur; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.5, t + 0.006); g.gain.setValueAtTime(vel * 0.5, Math.max(t + 0.01, end - 0.03)); g.gain.linearRampToValueAtTime(0, end + 0.02);
        f.connect(g); this.osc('sawtooth', freq, t, end + 0.03, f); this.osc('sine', freq, t, end + 0.03, g); break;
      }
      case 7: {
        if (this.song.lead === 0) {
          const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2; f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(500, t + 0.3);
          f.connect(this.env(t, vel * 0.32, 0.5, to)); for (const d of [-6, 6]) this.osc('sawtooth', freq, t, t + 0.55, f).detune.value = d;
        } else if (this.song.lead === 1) {
          const g = this.gain(0, to), end = t + dur * 1.6; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.2, t + 0.02); g.gain.setTargetAtTime(0, end, 0.08);
          [[1, 1], [2, 0.5], [3, 0.22]].forEach(([k, a]) => this.osc('sine', freq * k, t, end + 0.6, this.gain(a, g)));
        } else {
          const c = this.osc('sine', freq, t, t + 1.3, this.env(t, vel * 0.36, 1.2, to)); const m = this.env(t, freq * 2.4, 0.5, c.frequency, 0.001); this.osc('sine', freq * 3.01, t, t + 1.3, m);
        }
      }
    }
  }
}
