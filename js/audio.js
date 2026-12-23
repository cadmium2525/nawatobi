// 音は全てその場で合成する(音源ファイルなし)。
// BGMは縄のセグメント単位で予約するので、縄が足元を通る瞬間=キックが必ず一致し、
// 縄が速くなるほど曲のテンポも上がる。
import { mulberry32 } from './sim.js';

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const rnd = mulberry32(1234);

// 王道進行 IV-V-iii-vi (ハ長調)。1コード = 16ステップ
const CHORDS = [[53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62], [57, 60, 64, 67]];
const ROOTS = [41, 43, 40, 45];
const _ = 0;
const LEAD = [
  69, _, 72, _, 74, _, 72, 69, 72, _, _, 69, 67, _, 69, _,
  71, _, 74, _, 76, _, 74, 71, 74, _, _, 71, 67, _, _, _,
  67, _, 71, _, 76, _, 74, _, 76, _, 79, _, 76, 74, 71, _,
  72, _, 76, _, 81, _, 79, 76, 74, _, 72, _, 74, 76, _, _,
];
const PENTA = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96];

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.pos = 0;
    this.live = [];
  }

  /** ユーザー操作の中で呼ぶこと */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch { return; }
      this.setup();
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  setup() {
    const c = this.ctx;
    this.out = c.createGain();
    this.out.gain.value = this.muted ? 0 : 0.85;
    const comp = (this.comp = c.createDynamicsCompressor());
    comp.threshold.value = -14;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;
    this.master = c.createGain();
    this.master.connect(comp);
    comp.connect(this.out);
    this.out.connect(c.destination);
    this.sfx = c.createGain();
    this.sfx.gain.value = 0.9;
    this.sfx.connect(this.master);

    const len = c.sampleRate;
    this.noise = c.createBuffer(1, len, len);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = rnd() * 2 - 1;

    const ir = c.createBuffer(2, Math.floor(len * 1.1), len);
    for (let ch = 0; ch < 2; ch++) {
      const b = ir.getChannelData(ch);
      for (let i = 0; i < b.length; i++) b[i] = (rnd() * 2 - 1) * (1 - i / b.length) ** 3.2;
    }
    this.verb = c.createConvolver();
    this.verb.buffer = ir;
    const vg = c.createGain();
    vg.gain.value = 0.22;
    this.verb.connect(vg);
    vg.connect(this.master);
    this.newBus();
  }

  newBus() {
    if (!this.ctx) return;
    this.bus = this.ctx.createGain();
    this.bus.gain.value = 0.62;
    this.bus.connect(this.master);
    this.duck = this.ctx.createGain(); // キックに合わせて沈むパッド用
    this.duck.connect(this.bus);
    this.wet = this.ctx.createGain();
    this.wet.gain.value = 0.7;
    this.wet.connect(this.bus);
    this.wet.connect(this.verb);
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.02);
  }

  /** 音が実際に聞こえるまでの遅れ。見た目と合わせるため、その分早く予約する */
  get latency() {
    return this.ctx ? Math.min(0.12, this.ctx.outputLatency || this.ctx.baseLatency || 0) : 0;
  }

  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  get ok() { return !!this.ctx && this.ctx.state !== 'closed'; }

  // ───── 発音 ─────
  tone(t, freq, dur, { type = 'triangle', gain = 0.2, a = 0.004, to = 0, cut = 0, q = 1, cutTo = 0, dest = this.sfx, detune = 0, vib = 0, music = false } = {}) {
    if (!this.ok) return;
    const c = this.ctx;
    t = Math.max(t, c.currentTime);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    o.detune.value = detune;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + 0.01, dur));
    let tail = o;
    if (cut) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(cut, t);
      if (cutTo) f.frequency.exponentialRampToValueAtTime(cutTo, t + dur);
      f.Q.value = q;
      o.connect(f);
      tail = f;
    }
    tail.connect(g);
    g.connect(dest);
    if (vib) {
      const l = c.createOscillator();
      const lg = c.createGain();
      l.frequency.value = 26;
      lg.gain.value = vib;
      l.connect(lg);
      lg.connect(o.frequency);
      l.start(t);
      l.stop(t + dur + 0.02);
    }
    o.start(t);
    o.stop(t + dur + 0.03);
    if (music) this.live.push({ o, end: t + dur });
  }

  hiss(t, dur, { gain = 0.2, type = 'highpass', f = 6000, to = 0, q = 0.8, a = 0.002, dest = this.sfx } = {}) {
    if (!this.ok) return;
    const c = this.ctx;
    t = Math.max(t, c.currentTime);
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const fl = c.createBiquadFilter();
    fl.type = type;
    fl.frequency.setValueAtTime(f, t);
    if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
    fl.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, a + 0.01));
    s.connect(fl);
    fl.connect(g);
    g.connect(dest);
    s.start(t, rnd() * 0.8);
    s.stop(t + dur + 0.03);
  }

  // ───── BGM ─────
  startRun() {
    this.pos = 0;
    this.live = [];
    if (!this.ctx) return;
    this.bus.gain.setTargetAtTime(0, this.now, 0.03);
    this.newBus();
  }

  /** セグメント1つ分の伴奏を、時刻 at から鳴るように予約 */
  scheduleSeg(seg, at, { count = 0, stage = 0 } = {}) {
    const { steps } = seg;
    const from = this.pos;
    this.pos += steps;
    if (!this.ok) return;
    const now = this.now;
    this.live = this.live.filter((l) => l.end > now);
    const d = seg.dur / steps;
    const bus = this.bus;
    const fast = d < 0.085; // 速すぎるときは音数を間引く
    const level = count < 5 ? 0 : count < 15 ? 1 : count < 30 ? 2 : count < 50 ? 3 : 4;
    const holdFrom = seg.kind === 'fake' ? 4 : 99;
    const holdTo = seg.kind === 'fake' ? 4 + seg.hold * 8 : 0;

    if (seg.kind === 'start') { // 助走はドラムのカウントイン
      for (const k of [0, 2, 4, 5, 6, 7]) this.hiss(at + k * d, 0.07, { type: 'bandpass', f: 1700, gain: 0.12 + k * 0.022, q: 0.9, dest: bus });
      this.hiss(at, seg.dur, { type: 'bandpass', f: 300, to: 5000, gain: 0.1, a: seg.dur * 0.95, dest: bus });
      return;
    }

    for (let k = 0; k < steps; k++) {
      const t = at + k * d;
      const s = (from + k) % 64;
      const ci = Math.floor(s / 16);
      if (k >= holdFrom && k < holdTo) { // フェイント中は無音+ドラムロール
        this.hiss(t, 0.05, { type: 'bandpass', f: 1900, gain: 0.04 + 0.13 * ((k - holdFrom) / (holdTo - holdFrom)), dest: bus });
        continue;
      }
      // ドラム
      if (k === 0) {
        this.tone(t, 165, 0.26, { type: 'sine', to: 44, gain: 0.85, a: 0.002, dest: bus });
        this.hiss(t, 0.02, { gain: 0.16, f: 3000, dest: bus });
        const g = this.duck.gain;
        g.setValueAtTime(0.25, Math.max(t, now));
        g.linearRampToValueAtTime(1, Math.max(t, now) + Math.min(0.24, seg.dur * 0.5));
      }
      if (level >= 3 && k === 6 && steps === 8 && !fast) this.tone(t, 150, 0.18, { type: 'sine', to: 50, gain: 0.5, dest: bus });
      if (k === 4 && steps >= 6) {
        this.hiss(t, 0.16, { type: 'bandpass', f: 1900, q: 0.7, gain: 0.36, dest: bus });
        this.hiss(t + 0.012, 0.09, { type: 'highpass', f: 5000, gain: 0.12, dest: bus });
      }
      if (k % 4 === 2) this.hiss(t, level >= 2 ? 0.12 : 0.05, { f: 8000, gain: 0.12, dest: bus });
      else if (level >= 3 && !fast) this.hiss(t, 0.03, { f: 9500, gain: 0.055, dest: bus });
      if (stage === 2 && (k === 0 || k === 3 || k === 6)) this.tone(t, 110, 0.3, { type: 'sine', to: 62, gain: 0.4, dest: bus }); // 祭り太鼓

      // ベース
      if (k === 0 || k === 3 || k === 6 || (level >= 3 && k % 2 === 0)) {
        const n = ROOTS[ci] + (k === 6 ? 12 : 0);
        this.tone(t, mtof(n), Math.min(0.3, d * 2.2), { type: 'sawtooth', gain: 0.27, cut: 900, cutTo: 180, q: 4, dest: bus, music: true });
      }
      // コード
      if (level >= 1 && (k % 4 === 2 || (level >= 4 && k % 2 === 0))) {
        for (const n of CHORDS[ci]) this.tone(t, mtof(n + 12), Math.min(0.24, d * 1.8), { type: 'sawtooth', gain: level >= 4 ? 0.06 : 0.05, cut: 2600, cutTo: 700, dest: this.duck, detune: rnd() * 14 - 7, music: true });
      }
      if (level >= 3 && k === 0) {
        for (const n of CHORDS[ci].slice(1)) for (const dt of [-11, 11]) this.tone(t, mtof(n + 12), seg.dur, { type: 'sawtooth', gain: 0.032, a: 0.03, cut: 3400, dest: this.duck, detune: dt, music: true });
      }
      // メロディ
      const m = LEAD[s];
      if (level >= 2 && m) {
        const hi = stage >= 4 ? 12 : 0;
        this.tone(t, mtof(m + hi), Math.min(0.34, d * 2.1), { type: 'square', gain: 0.075, cut: 4200, cutTo: 1300, dest: this.wet, music: true });
        this.tone(t, mtof(m + 12 + hi), 0.2, { type: 'triangle', gain: 0.07, dest: this.wet, music: true });
      }
      // 16分アルペジオ
      if (level >= 4 && !fast) this.tone(t, mtof(CHORDS[ci][(s * 3) % 4] + 24), d * 1.2, { type: 'square', gain: 0.026, cut: 6000, dest: this.wet, music: true });
    }
  }

  /** レコードが止まるように曲をしぼませる */
  tapeStop() {
    if (!this.ok) return;
    const t = this.now;
    for (const { o, end } of this.live) {
      if (end < t) continue;
      try {
        o.detune.cancelScheduledValues(t);
        o.detune.setValueAtTime(o.detune.value, t);
        o.detune.linearRampToValueAtTime(-2800, t + 0.55);
        o.stop(t + 0.6);
      } catch { /* 終了済み */ }
    }
    this.live = [];
    this.bus.gain.cancelScheduledValues(t);
    this.bus.gain.setValueAtTime(0.62, t);
    this.bus.gain.linearRampToValueAtTime(0, t + 0.55);
  }

  // ───── 効果音 ─────
  jump(air) {
    const t = this.now;
    this.tone(t, air ? 520 : 300, 0.16, { type: 'sine', to: air ? 1250 : 720, gain: 0.16 });
    if (air) this.hiss(t, 0.18, { type: 'bandpass', f: 900, to: 4200, gain: 0.14 });
  }

  land() { this.tone(this.now, 130, 0.08, { type: 'sine', to: 60, gain: 0.22 }); }

  pass(period) {
    const t = this.now;
    this.hiss(t, 0.05, { type: 'bandpass', f: 2600, gain: 0.2, q: 0.6 });
    this.hiss(t, Math.min(0.24, period * 0.3), { type: 'bandpass', f: 700 + 500 / period, to: 300, gain: 0.13, q: 1.4 });
  }

  verdict(v, combo) {
    const t = this.now;
    if (v === 'perfect') {
      const i = Math.min(combo - 1, 4 + ((combo - 1) % 7));
      const n = PENTA[Math.max(0, i)];
      const dest = this.wet || this.sfx;
      this.tone(t, mtof(n), 0.4, { type: 'triangle', gain: 0.26, dest });
      this.tone(t, mtof(n + 12), 0.26, { type: 'sine', gain: 0.16, dest });
      this.tone(t + 0.045, mtof(n + 7), 0.3, { type: 'sine', gain: 0.1, dest });
      if (combo >= 10) this.tone(t + 0.07, mtof(n + 24), 0.26, { type: 'sine', gain: 0.08, dest });
    } else if (v === 'great') this.tone(t, mtof(67), 0.16, { type: 'triangle', gain: 0.16 });
    else this.tone(t, 210, 0.07, { type: 'square', gain: 0.07, cut: 1200 });
  }

  announce() {
    const t = this.now;
    this.tone(t, 2350, 0.075, { type: 'square', gain: 0.075, vib: 190, cut: 5200 });
    this.tone(t + 0.11, 2350, 0.17, { type: 'square', gain: 0.085, vib: 190, cut: 5200 });
  }

  cheer(power = 1) {
    const t = this.now;
    for (const f of [720, 1150, 2300]) this.hiss(t, 1 + power * 0.5, { type: 'bandpass', f, to: f * 1.25, q: 3.2, gain: 0.11 * power, a: 0.16 });
  }

  stage() {
    const t = this.now;
    this.tone(t, 120, 1.1, { type: 'sine', to: 28, gain: 0.7 });
    this.hiss(t, 1.5, { f: 3600, gain: 0.24, a: 0.004 });
    [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => this.tone(t + i * 0.045, mtof(n + 12), 0.5, { type: 'triangle', gain: 0.13, dest: this.wet || this.sfx }));
    this.cheer(1);
  }

  record() {
    const t = this.now;
    [72, 76, 79, 84, 79, 84, 88].forEach((n, i) => this.tone(t + i * 0.075, mtof(n), 0.35, { type: 'square', gain: 0.07, cut: 4500, dest: this.wet || this.sfx }));
    this.cheer(1);
  }

  fever() {
    const t = this.now;
    [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => this.tone(t + i * 0.03, mtof(72 + n), 0.24, { type: 'sawtooth', gain: 0.055, cut: 7000, dest: this.wet || this.sfx }));
  }

  hit() {
    const t = this.now;
    this.hiss(t, 0.13, { type: 'lowpass', f: 3800, to: 300, gain: 0.95 });
    this.hiss(t, 0.03, { f: 3000, gain: 0.5 });
    this.tone(t, 190, 0.34, { type: 'sine', to: 38, gain: 0.8 });
    this.tone(t + 0.02, 880, 0.25, { type: 'square', to: 170, gain: 0.09, cut: 2400 });
  }

  slideUp() { this.tone(this.now, 420, 0.85, { type: 'sine', to: 3100, gain: 0.2, vib: 14 }); }

  slideDown() { this.tone(this.now, 2300, 0.6, { type: 'sine', to: 190, gain: 0.17, vib: 14 }); }

  twinkle() { const t = this.now; [96, 103, 108].forEach((n, i) => this.tone(t + i * 0.06, mtof(n), 0.6, { type: 'sine', gain: 0.13, dest: this.wet || this.sfx })); }

  thud(k = 1) {
    const t = this.now;
    this.tone(t, 150, 0.26, { type: 'sine', to: 36, gain: 0.7 * k });
    this.hiss(t, 0.15, { type: 'lowpass', f: 900, to: 160, gain: 0.5 * k });
  }

  splat() {
    const t = this.now;
    this.hiss(t, 0.22, { type: 'lowpass', f: 2400, to: 240, gain: 0.9 });
    this.tone(t, 260, 0.2, { type: 'triangle', to: 70, gain: 0.5 });
    for (let i = 0; i < 5; i++) this.tone(t + 0.02 + i * 0.025, 1900 + rnd() * 2600, 0.12, { type: 'square', gain: 0.045 });
  }

  squeak() { this.tone(this.now, 900, 0.7, { type: 'sine', to: 420, gain: 0.07, vib: 70 }); }

  wrap() { const t = this.now; for (let i = 0; i < 5; i++) this.hiss(t + i * 0.07, 0.08, { type: 'bandpass', f: 1000 + i * 350, gain: 0.3 }); }

  whine() { // 「ちーん…」
    const t = this.now;
    for (const [f, g] of [[1320, 0.14], [2660, 0.06], [3980, 0.03]]) this.tone(t, f, 1.5, { type: 'sine', gain: g, dest: this.wet || this.sfx });
  }

  ui(up = true) { this.tone(this.now, up ? 660 : 520, 0.09, { type: 'triangle', to: up ? 990 : 390, gain: 0.16 }); }

  unlockJingle() { const t = this.now; [67, 72, 76, 79, 84].forEach((n, i) => this.tone(t + i * 0.09, mtof(n), 0.5, { type: 'triangle', gain: 0.18, dest: this.wet || this.sfx })); }

  /** 録画用に、いま鳴っている音の写しを MediaStream として取り出す */
  tap() {
    if (!this.ctx || !this.ctx.createMediaStreamDestination) return null;
    const d = this.ctx.createMediaStreamDestination();
    const g = this.ctx.createGain(); // 消音中でも動画には音を入れる
    g.gain.value = 0.7;
    this.comp.connect(g);
    g.connect(d);
    return { stream: d.stream, stop: () => this.comp.disconnect(g) };
  }
}
