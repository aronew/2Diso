// Procedural audio: every sound is synthesized (original, no external assets).
// Buses: master -> {sfx, music, ui}. Layered impacts = transient click + body thump + tail.
export class Audio {
  constructor() {
    this.ctx = null; this.vol = { master: 0.8, sfx: 0.9, music: 0.55, ui: 0.8 };
    this.cool = new Map(); this.musicState = null; this.intensity = 0; this.targetIntensity = 0;
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain(); this.master.connect(c.destination);
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(this.master);
    this.sfx = c.createGain(); this.sfx.connect(comp);
    this.music = c.createGain(); this.music.connect(comp);
    this.ui = c.createGain(); this.ui.connect(comp);
    // shared reverb send
    this.verb = c.createConvolver(); this.verb.buffer = this.makeImpulse(2.4, 2.8);
    this.verbSend = c.createGain(); this.verbSend.gain.value = 0.28; this.verbSend.connect(this.verb); this.verb.connect(comp);
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 1.5, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
  }
  makeImpulse(sec, decay) {
    const c = this.ctx, len = c.sampleRate * sec, b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  }
  applyVolumes() { if (!this.ctx) return; this.master.gain.value = this.vol.master; this.sfx.gain.value = this.vol.sfx; this.music.gain.value = this.vol.music; this.ui.gain.value = this.vol.ui; }
  now() { return this.ctx.currentTime; }
  env(g, t, a, peak, d, end = 0.0001) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(end, t + a + d); }
  osc(type, f0, f1, dur, vol, bus, t = this.now(), verb = 0) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    this.env(g, t, 0.003, vol, dur); o.connect(g); g.connect(bus); if (verb) { const s = c.createGain(); s.gain.value = verb; g.connect(s); s.connect(this.verbSend); }
    o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur, vol, bus, { type = 'bandpass', f = 1200, f1 = null, q = 1, t = this.now(), verb = 0, attack = 0.002 } = {}) {
    const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    fl.type = type; fl.frequency.setValueAtTime(f, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur); fl.Q.value = q;
    this.env(g, t, attack, vol, dur); s.connect(fl); fl.connect(g); g.connect(bus);
    if (verb) { const sg = c.createGain(); sg.gain.value = verb; g.connect(sg); sg.connect(this.verbSend); }
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  limit(name, gap) { const t = performance.now(); if ((this.cool.get(name) || 0) > t) return false; this.cool.set(name, t + gap * 1000); return true; }
  play(name, p = {}) {
    if (!this.ctx) return; const S = this.sfx, U = this.ui, r = 1 + (Math.random() - 0.5) * 0.12;
    switch (name) {
      case 'carbine': if (!this.limit(name, 0.03)) return;
        this.noise(0.06, 0.5, S, { type: 'highpass', f: 2500 }); this.osc('square', 420 * r, 90, 0.07, 0.18, S); this.osc('sine', 140 * r, 50, 0.1, 0.35, S, undefined, 0.15); break;
      case 'rail': this.osc('sawtooth', 1600, 120, 0.35, 0.22, S, undefined, 0.4); this.noise(0.3, 0.5, S, { f: 4000, f1: 300, q: 3, verb: 0.4 }); this.osc('sine', 80, 30, 0.4, 0.6, S); break;
      case 'scatter': this.noise(0.25, 0.9, S, { type: 'lowpass', f: 3000, f1: 200, verb: 0.3 }); this.osc('sine', 110 * r, 35, 0.25, 0.8, S); this.osc('square', 220, 60, 0.08, 0.15, S); break;
      case 'slug': this.noise(0.35, 1, S, { type: 'lowpass', f: 1800, f1: 120, verb: 0.5 }); this.osc('sine', 70, 25, 0.45, 1, S); break;
      case 'lance': if (!this.limit(name, 0.05)) return; this.osc('sawtooth', 900 * r, 1400, 0.08, 0.08, S); this.noise(0.08, 0.2, S, { f: 6000, q: 6 }); break;
      case 'charge': this.osc('sine', 200, 900, p.dur || 0.6, 0.12, S); break;
      case 'chargeReady': this.osc('triangle', 1200, 1200, 0.12, 0.15, S); this.osc('triangle', 1800, 1800, 0.12, 0.1, S, this.now() + 0.05); break;
      case 'swing': this.noise(0.14, 0.45, S, { f: 900, f1: 3000, q: 1.5, attack: 0.02 }); break;
      case 'clang': this.osc('triangle', 1900 * r, 1700, 0.3, 0.2, S, undefined, 0.5); this.osc('square', 2900 * r, 2600, 0.15, 0.05, S); break;
      case 'hit': if (!this.limit(name, 0.025)) return;
        this.noise(0.05, 0.6, S, { type: 'highpass', f: 1800 }); this.osc('square', 300 * r, 80, 0.06, 0.18, S); this.osc('sine', 120, 50, 0.08, 0.4, S); break;
      case 'crit': this.osc('square', 1400, 600, 0.1, 0.18, S); this.noise(0.12, 0.6, S, { f: 3000, q: 2 }); this.osc('sine', 90, 40, 0.18, 0.6, S); break;
      case 'shieldHit': this.osc('triangle', 2400 * r, 1800, 0.08, 0.12, S); break;
      case 'explode': this.noise(0.7, 1, S, { type: 'lowpass', f: 2500, f1: 60, verb: 0.6 }); this.osc('sine', 90 * r, 20, 0.6, 1, S); this.noise(0.08, 0.6, S, { type: 'highpass', f: 3000 }); break;
      case 'smallExplode': this.noise(0.35, 0.7, S, { type: 'lowpass', f: 3000, f1: 150, verb: 0.4 }); this.osc('sine', 160 * r, 40, 0.3, 0.6, S); break;
      case 'dash': this.noise(0.18, 0.5, S, { f: 600, f1: 2400, q: 1, attack: 0.01 }); this.osc('sine', 300, 120, 0.15, 0.15, S); break;
      case 'perfectDodge': this.osc('sine', 600, 1600, 0.25, 0.2, S, undefined, 0.5); this.osc('triangle', 1600, 2400, 0.3, 0.1, S, this.now() + 0.05, 0.5); break;
      case 'hurt': this.noise(0.2, 0.8, S, { type: 'lowpass', f: 1500, f1: 200 }); this.osc('square', 180, 60, 0.2, 0.3, S); break;
      case 'enemyShot': if (!this.limit(name, 0.04)) return; this.osc('sine', 700 * r, 300, 0.12, 0.12, S); break;
      case 'telegraph': this.osc('sawtooth', 160, 320, 0.4, 0.1, S); this.osc('sine', 330, 660, 0.4, 0.08, S); break;
      case 'slam': this.noise(0.5, 1, S, { type: 'lowpass', f: 900, f1: 50, verb: 0.6 }); this.osc('sine', 55, 25, 0.6, 1, S); break;
      case 'pickup': if (!this.limit(name, 0.03)) return; this.osc('triangle', 900 * r, 1800, 0.08, 0.12, U); break;
      case 'coin': if (!this.limit(name, 0.05)) return; this.osc('square', 1300 * r, 1300, 0.05, 0.05, U); this.osc('square', 1950 * r, 1950, 0.08, 0.05, U, this.now() + 0.04); break;
      case 'heal': this.osc('sine', 400, 800, 0.4, 0.2, U, undefined, 0.4); this.osc('sine', 600, 1200, 0.4, 0.15, U, this.now() + 0.08, 0.4); break;
      case 'door': this.noise(0.6, 0.6, S, { type: 'lowpass', f: 400, f1: 100, attack: 0.05 }); this.osc('sawtooth', 50, 70, 0.5, 0.12, S); break;
      case 'barrier': this.osc('sawtooth', 110, 220, 0.5, 0.12, S, undefined, 0.3); this.osc('sine', 880, 440, 0.5, 0.1, S); break;
      case 'clear': [523, 659, 784, 1046].forEach((f, i) => this.osc('triangle', f, f, 0.5, 0.12, U, this.now() + i * 0.09, 0.5)); break;
      case 'ui': this.osc('square', 800, 800, 0.03, 0.06, U); break;
      case 'uiConfirm': this.osc('square', 700, 700, 0.05, 0.07, U); this.osc('square', 1050, 1050, 0.08, 0.07, U, this.now() + 0.05); break;
      case 'uiBack': this.osc('square', 500, 350, 0.08, 0.06, U); break;
      case 'special': this.osc('sawtooth', 80, 30, 0.8, 0.5, S, undefined, 0.6); this.noise(0.9, 1, S, { type: 'lowpass', f: 4000, f1: 80, verb: 0.8 }); this.osc('sine', 1200, 200, 0.6, 0.2, S, undefined, 0.6); break;
      case 'death': this.osc('sawtooth', 300, 30, 1.6, 0.3, S, undefined, 0.8); this.noise(1.5, 0.6, S, { type: 'lowpass', f: 1200, f1: 50, verb: 0.8 }); break;
      case 'bossRoar': this.osc('sawtooth', 70, 40, 1.4, 0.5, S, undefined, 0.7); this.osc('square', 140, 90, 1.2, 0.15, S, undefined, 0.7); this.noise(1.3, 0.5, S, { f: 300, q: 2, verb: 0.7 }); break;
      case 'step': if (!this.limit(name, 0.12)) return; this.noise(0.04, 0.12, S, { type: 'lowpass', f: 700 }); break;
      case 'overheat': this.noise(0.6, 0.4, S, { type: 'highpass', f: 2000, f1: 6000, attack: 0.02 }); this.osc('square', 220, 110, 0.3, 0.08, S); break;
      case 'vent': this.noise(0.4, 0.3, S, { type: 'highpass', f: 3000, attack: 0.05 }); break;
      case 'shell': if (!this.limit(name, 0.05)) return; this.osc('triangle', 3200 * r, 3000, 0.04, 0.03, S); break;
      case 'lowHp': this.osc('sine', 60, 55, 0.25, 0.4, S); this.osc('sine', 60, 55, 0.25, 0.3, S, this.now() + 0.28); break;
      case 'warp': this.osc('sine', 100, 1600, 1.2, 0.25, S, undefined, 0.8); this.noise(1.2, 0.4, S, { f: 300, f1: 6000, q: 2, verb: 0.8, attack: 0.3 }); break;
    }
  }
  // ---------- music: generative pads + combat percussion layer ----------
  startMusic(theme) {
    if (!this.ctx) return; if (this.musicState && this.musicState.theme === theme) return;
    this.stopMusic();
    const c = this.ctx, out = c.createGain(); out.gain.value = 0.0001; out.connect(this.music); out.gain.exponentialRampToValueAtTime(1, c.currentTime + 3);
    const st = (this.musicState = { theme, out, nodes: [], timer: null, step: 0 });
    const chords = { hub: [[45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59], [40, 47, 52, 55]], kharon: [[38, 45, 50, 53], [36, 43, 48, 51], [34, 41, 46, 50], [37, 44, 49, 52]], thessa: [[44, 51, 56, 59], [42, 49, 54, 61], [40, 47, 52, 56], [47, 54, 59, 63]], marrow: [[33, 40, 45, 48], [34, 41, 46, 49], [31, 38, 43, 46], [32, 39, 44, 47]], boss: [[33, 40, 45, 48], [34, 41, 46, 50], [36, 43, 48, 51], [35, 42, 47, 50]], title: [[40, 47, 52, 55], [36, 43, 48, 52], [38, 45, 50, 53], [35, 42, 47, 50]] }[theme] || [[40, 47, 52, 55]];
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.7; lp.connect(out);
    const vs = c.createGain(); vs.gain.value = 0.5; lp.connect(vs); vs.connect(this.verbSend);
    const perc = c.createGain(); perc.gain.value = 0; perc.connect(out); st.perc = perc;
    const bpm = theme === 'boss' ? 132 : 100, beat = 60 / bpm; st.beat = beat;
    let next = c.currentTime + 0.1;
    const tick = () => {
      if (this.musicState !== st) return;
      while (next < c.currentTime + 0.6) {
        const bar = Math.floor(st.step / 16), s16 = st.step % 16;
        const ch = chords[bar % chords.length];
        if (s16 === 0) {
          for (const m of ch) { // pad voice
            for (const det of [-6, 6]) {
              const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
              g.gain.setValueAtTime(0.0001, next); g.gain.exponentialRampToValueAtTime(0.022, next + beat * 2); g.gain.exponentialRampToValueAtTime(0.0001, next + beat * 4.5);
              o.connect(g); g.connect(lp); o.start(next); o.stop(next + beat * 4.6);
            }
          }
          const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = mtof(ch[0] - 12);
          g.gain.setValueAtTime(0.0001, next); g.gain.exponentialRampToValueAtTime(0.12, next + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, next + beat * 3.8); o.connect(g); g.connect(out); o.start(next); o.stop(next + beat * 4);
        }
        // arpeggio shimmer
        if (s16 % 3 === 0) { const m = ch[(st.step / 3 | 0) % ch.length] + 24; const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = mtof(m);
          g.gain.setValueAtTime(0.0001, next); g.gain.exponentialRampToValueAtTime(0.012, next + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, next + beat * 0.9); o.connect(g); g.connect(lp); g.connect(vs); o.start(next); o.stop(next + beat); }
        // combat percussion (gain follows intensity)
        const sb = beat / 4;
        if (s16 % 4 === 0) { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(120, next); o.frequency.exponentialRampToValueAtTime(40, next + 0.15); g.gain.setValueAtTime(0.5, next); g.gain.exponentialRampToValueAtTime(0.0001, next + 0.2); o.connect(g); g.connect(perc); o.start(next); o.stop(next + 0.25); }
        if (s16 === 4 || s16 === 12) { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; f.type = 'bandpass'; f.frequency.value = 1800; g.gain.setValueAtTime(0.25, next); g.gain.exponentialRampToValueAtTime(0.0001, next + 0.15); s.connect(f); f.connect(g); g.connect(perc); s.start(next); s.stop(next + 0.2); }
        if (s16 % 2 === 1) { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; f.type = 'highpass'; f.frequency.value = 7000; g.gain.setValueAtTime(0.06, next); g.gain.exponentialRampToValueAtTime(0.0001, next + 0.04); s.connect(f); f.connect(g); g.connect(perc); s.start(next); s.stop(next + 0.05); }
        next += sb; st.step++;
      }
      st.timer = setTimeout(tick, 120);
    };
    tick();
  }
  setIntensity(v) { this.targetIntensity = v; }
  update(dt) {
    if (!this.musicState || !this.musicState.perc) return;
    this.intensity += (this.targetIntensity - this.intensity) * Math.min(1, dt * 1.5);
    this.musicState.perc.gain.value = this.intensity * 0.9;
  }
  stopMusic() {
    const st = this.musicState; if (!st) return; this.musicState = null; clearTimeout(st.timer);
    const t = this.ctx.currentTime; st.out.gain.cancelScheduledValues(t); st.out.gain.setValueAtTime(st.out.gain.value, t); st.out.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    setTimeout(() => st.out.disconnect(), 1800);
  }
}
export const audio = new Audio();
