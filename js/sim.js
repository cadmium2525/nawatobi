// ゲームの進行ロジック。描画・音・実時間に一切依存しない純粋な状態機械。
// 同じ seed と同じタップ時刻を与えれば必ず同じ結果になるので、
// リプレイ・自動テスト・難易度シミュレーションにそのまま使える。
import { periodAt, TUNING, TRICKS, stageAt } from './config.js';

const TAU = Math.PI * 2;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/**
 * 縄の進行は「セグメント」の列。1セグメント = 縄が足元を通ってから次に通るまで。
 * セグメントの終わり(t1)に必ず1回、縄が足元を通過する = 1ジャンプ。
 *
 * 角度 0 が真下、増える向きが「前から来て後ろへ抜ける」。
 */
class Choreographer {
  constructor(seed) {
    this.rand = mulberry32(seed);
    this.i = 0; // 次に作るセグメントの番号 = それを跳ぶ前の回数
    this.t = 0;
    this.dir = 1;
    this.queue = [];
    this.introduced = new Set();
    this.last = null;
    this.normalsLeft = TRICKS.reverse.from - 3; // 最初の技までの通常回転
  }

  next() {
    while (this.queue.length === 0) this.plan();
    const s = this.queue.shift();
    s.i = this.i++;
    s.t0 = this.t;
    s.t1 = this.t = this.t + s.dur;
    return s;
  }

  normal(extra = {}) {
    const p = periodAt(this.i + this.queue.length);
    this.queue.push({ kind: 'spin', dur: p, steps: 8, dir: this.dir, p, ...extra });
  }

  plan() {
    if (this.i === 0) {
      // 助走: 地面に寝ている縄が回り出す
      this.queue.push({ kind: 'start', dur: 1.55, steps: 8, dir: 1, p: 1 });
      return;
    }
    if (this.normalsLeft > 0) {
      this.normalsLeft--;
      this.normal();
      return;
    }
    const type = this.pick();
    // 技の2周前に予告する
    this.normal({ announce: type });
    this.normal();
    this[type]();
    const n = this.i + this.queue.length;
    this.normalsLeft = n < 30 ? 2 : n < 60 ? 1 : this.rand() < 0.5 ? 1 : 0;
  }

  pick() {
    const at = this.i + 2;
    const open = Object.keys(TRICKS).filter((k) => at >= TRICKS[k].from - 1);
    const fresh = open.find((k) => !this.introduced.has(k));
    let type = fresh;
    if (!type) {
      const pool = open.filter((k) => k !== this.last);
      const from = pool.length ? pool : open.length ? open : ['reverse'];
      type = from[Math.floor(this.rand() * from.length)];
    }
    this.introduced.add(type);
    this.last = type;
    return type;
  }

  special(type, n, make) {
    for (let k = 0; k < n; k++) {
      const p = periodAt(this.i + this.queue.length);
      this.queue.push({
        trick: type, trickIndex: k, trickLast: k === n - 1, dir: this.dir, p, ...make(p, k),
      });
    }
  }

  /** 真上まで行って引き返す → 以後は逆回転 */
  reverse() {
    this.special('reverse', 1, (p) => ({ kind: 'turn', dur: p * 1.25, steps: 10 }));
    this.dir = -this.dir;
    this.special('reverse', 2, (p) => ({ kind: 'spin', dur: p, steps: 8 }));
    this.queue[this.queue.length - 3].trickLast = false;
    this.queue[this.queue.length - 2].trickIndex = 1;
    this.queue[this.queue.length - 1].trickIndex = 2;
  }

  /** 回さずに振り子のように往復 */
  wave() {
    const n = this.rand() < 0.5 ? 4 : 6;
    this.special('wave', n, (p, k) => ({
      kind: 'swing', dur: Math.max(0.42, p * 0.8), steps: 6, dir: k % 2 ? -this.dir : this.dir,
    }));
  }

  /** 1ジャンプの間に縄が2回通る。2回目は空中タップ */
  double() {
    const n = this.i < 45 ? 1 : 2;
    for (let k = 0; k < n; k++) {
      const p = periodAt(this.i + this.queue.length);
      const common = { trick: 'double', kind: 'spin', dir: this.dir, p };
      this.queue.push({ ...common, trickIndex: k * 2, dur: p, steps: 8 });
      this.queue.push({
        ...common, trickIndex: k * 2 + 1, trickLast: k === n - 1, air: true,
        dur: clamp(p * 0.42, 0.29, 0.36), steps: 4,
      });
      // 着地して体勢を戻すぶん、次の1周は少し長い
      this.normal({ dur: p * 1.15, trick: k < n - 1 ? 'double' : undefined });
    }
  }

  /** 真上でピタッと止まってから落ちてくる */
  fake() {
    const hold = [0.5, 1, 1.5][Math.floor(this.rand() * 3)];
    this.special('fake', 1, (p) => ({ kind: 'fake', dur: p * (1 + hold), hold, steps: 8 + hold * 8 }));
  }

  /** 2本の縄が逆向きに回る。半周ごとに交互に通過 */
  dutch() {
    const n = this.rand() < 0.5 ? 6 : 8;
    this.special('dutch', n, (p, k) => ({
      kind: 'dutch', half: k % 2, dur: Math.max(0.36, p * 0.7), steps: 4,
    }));
  }

  rush() {
    this.special('rush', 5, (p) => ({ kind: 'spin', dur: Math.max(0.3, p * 0.64), steps: 4 }));
  }

  ghost() {
    this.special('ghost', 3, (p) => ({ kind: 'spin', dur: p, steps: 8, ghost: true }));
  }
}

const easeSpin = (u) => u + (0.22 * Math.sin(TAU * u)) / TAU; // 下で速く上で遅い自然な回し

/** セグメント s の時刻 t における縄A・縄Bの角度。縄Bが無いときは null */
export function ropeAngles(s, t) {
  const u = clamp((t - s.t0) / s.dur, 0, 1);
  switch (s.kind) {
    case 'start': {
      const v = u * u * (1.55 - 0.55 * u);
      return [TAU * v, null];
    }
    case 'turn':
      return [s.dir * 0.93 * Math.PI * Math.sin(Math.PI * u), null];
    case 'swing':
      return [s.dir * 1.35 * Math.sin(Math.PI * u), null];
    case 'fake': {
      const total = 1 + s.hold;
      const x = u * total; // 0..0.5 上昇 / 静止 / 最後の0.5で落下
      if (x < 0.5) {
        const v = x / 0.5;
        return [s.dir * Math.PI * (1 - (1 - v) ** 2.1), null];
      }
      if (x < 0.5 + s.hold) {
        const w = (x - 0.5) / s.hold;
        return [s.dir * (Math.PI + 0.07 * Math.sin(w * 34) * w), null];
      }
      const v = (x - 0.5 - s.hold) / 0.5;
      return [s.dir * Math.PI * (1 + v ** 1.7), null];
    }
    case 'dutch':
      // half=0: Aが下→上, Bが上→下 / half=1: その逆
      return s.half === 0
        ? [s.dir * Math.PI * u, -s.dir * Math.PI * (1 + u)]
        : [s.dir * Math.PI * (1 + u), -s.dir * Math.PI * u];
    default:
      return [s.dir * TAU * easeSpin(u), null];
  }
}

export class Sim {
  constructor(seed = 1) {
    this.seed = seed;
    this.ch = new Choreographer(seed);
    this.segs = [];
    this.t = 0;
    this.count = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfects = 0;
    this.stage = 0;
    this.dead = false;
    this.deadT = 0;
    this.arc = null; // 現在のジャンプ {t0, A, h, y0, air}
    this.queued = false; // 先行入力
    this.pending = null; // 着地中に縄が来た直後の救済待ち
    this.taps = [];
    this.onEvent = null;
    while (this.segs.length < 5) this.segs.push(this.ch.next());
  }

  emit(type, data) {
    if (this.onEvent) this.onEvent({ type, t: this.t, ...data });
  }

  get seg() { return this.segs[0]; }

  get fever() { return this.combo >= TUNING.feverCombo; }

  heightAt(t) {
    const a = this.arc;
    if (!a) return 0;
    const u = (t - a.t0) / a.A;
    if (u >= 1 || u < 0) return 0;
    return a.y0 * (1 - u) + 4 * a.h * u * (1 - u);
  }

  /** 空中にいるなら 0〜1、地上なら -1 */
  airPhase(t = this.t) {
    if (!this.arc) return -1;
    const u = (t - this.arc.t0) / this.arc.A;
    return u < 1 ? u : -1;
  }

  /** 時刻 to まで進める。途中のイベントは必ず時刻順に処理される */
  advance(to) {
    for (;;) {
      let next = to;
      let what = null;
      const consider = (t, w) => { if (t <= next) { next = t; what = w; } };
      if (!this.dead) {
        consider(this.seg.t1, 'pass');
        if (this.pending) consider(this.pending.t + this.pending.grace, 'miss');
      }
      if (this.arc) consider(this.arc.t0 + this.arc.A, 'land');
      this.t = Math.max(this.t, next);
      if (!what) return;
      if (what === 'pass') this.pass();
      else if (what === 'land') this.land();
      else this.miss();
    }
  }

  land() {
    this.arc = null;
    this.emit('land', {});
    if (this.queued && !this.dead) {
      this.queued = false;
      this.jump();
    }
  }

  pass() {
    const s = this.segs.shift();
    this.segs.push(this.ch.next());
    const y = this.heightAt(this.t);
    if (y >= TUNING.clear) {
      const d = Math.abs(this.airPhase() - 0.5);
      this.succeed(s, d < TUNING.perfect ? 'perfect' : d < TUNING.great ? 'great' : 'safe');
    } else {
      this.pending = { t: this.t, seg: s, grace: Math.min(TUNING.grace, s.p * 0.07) };
      // 踏み切った直後なら足は上がりかけている。ギリギリ成功にする
      if (this.arc && this.airPhase() < 0.5) this.rescue();
    }
    this.emit('seg', { seg: this.seg });
    if (this.seg.announce) this.emit('announce', { trick: this.seg.announce });
  }

  succeed(seg, verdict) {
    this.count++;
    if (verdict === 'perfect') { this.combo++; this.perfects++; } else this.combo = 0;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.emit('pass', { seg, verdict, count: this.count, combo: this.combo });
    const st = stageAt(this.count);
    if (st !== this.stage) {
      this.stage = st;
      this.emit('stage', { stage: st });
    }
  }

  rescue() {
    const { seg } = this.pending;
    this.pending = null;
    this.succeed(seg, 'safe');
  }

  miss() {
    const { seg } = this.pending;
    this.pending = null;
    this.dead = true;
    this.deadT = this.t;
    this.deadSeg = seg;
    this.emit('miss', { seg, count: this.count });
  }

  jump(air = false) {
    const cur = this.seg;
    const nxt = this.segs[1];
    let A = 0.55 * (air || cur.air || nxt.air ? cur.dur : Math.min(cur.dur, nxt.dur * 1.35));
    if (cur.air) A = Math.max(A, 0.42);
    // 縄が通った直後(救済・遅延タップ)の場合も含め、極端に短くも長くもしない
    A = clamp(A, 0.2, 0.5);
    this.arc = {
      t0: this.t, A, h: 0.36 + A * 0.75, y0: air ? this.heightAt(this.t) : 0, air,
    };
    this.emit('jump', { air, A });
  }

  /** 時刻 t にタップ。戻り値はジャンプとして受け付けたかどうか */
  tap(t) {
    this.advance(t);
    if (this.dead) return false;
    this.taps.push(this.t);
    if (!this.arc) {
      this.jump();
      if (this.pending) this.rescue();
      return true;
    }
    if (this.seg.air && !this.arc.air) {
      this.jump(true);
      return true;
    }
    if (this.segs[1].air && !this.arc.air && this.seg.t1 - this.t < 0.13 && this.airPhase() > 0.25) {
      // 二重跳びの2回目を少し早く押した場合も受け付ける
      this.jump(true);
      return true;
    }
    if (this.arc.t0 + this.arc.A - this.t < TUNING.buffer) {
      this.queued = true;
      return true;
    }
    return false;
  }

  /** 次に踏み切るべき理想の時刻(自動操縦・お手本リング用) */
  idealTap() {
    const s = this.seg;
    const nxt = this.segs[1];
    if (s.air) return s.t0 + 0.09;
    const A = clamp(0.55 * (nxt.air ? s.dur : Math.min(s.dur, nxt.dur * 1.35)), 0.2, 0.5);
    return s.t1 - A / 2;
  }
}

/** seed とタップ列から、時刻 until まで一気に再現する */
export function resimulate(seed, taps, until = Infinity) {
  const sim = new Sim(seed);
  let k = 0;
  while (k < taps.length && taps[k] <= until) sim.tap(taps[k++]);
  if (Number.isFinite(until)) sim.advance(until);
  return { sim, nextTap: k };
}
