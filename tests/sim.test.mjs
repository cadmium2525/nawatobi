import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, resimulate, ropeAngles } from '../js/sim.js';
import { TRICKS, STAGES, periodAt } from '../js/config.js';

const TAU = Math.PI * 2;

/** 毎回ちょうど理想のタイミングで跳ぶ */
function perfectRun(seed, upto, onEvent) {
  const sim = new Sim(seed);
  sim.onEvent = onEvent;
  let done = -1;
  while (!sim.dead && sim.count < upto) {
    if (sim.seg.i === done) { sim.advance(sim.seg.t1 + 1e-4); continue; }
    done = sim.seg.i;
    sim.tap(Math.max(sim.t, sim.idealTap()));
  }
  return sim;
}

test('理想のタイミングなら全ての技を跳び続けられる(理不尽な譜面がない)', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const sim = perfectRun(seed, 250);
    assert.equal(sim.dead, false, `seed ${seed} が ${sim.count} 回で詰んだ`);
  }
});

test('何もしなければ最初の縄で失敗し、記録は0回', () => {
  const sim = new Sim(5);
  sim.advance(10);
  assert.equal(sim.dead, true);
  assert.equal(sim.count, 0);
});

test('連打しているだけでは記録は伸びない', () => {
  const counts = [];
  for (let seed = 1; seed <= 200; seed++) {
    const sim = new Sim(seed);
    let t = 0;
    while (!sim.dead && sim.count < 200) sim.tap((t += 0.12));
    counts.push(sim.count);
  }
  counts.sort((a, b) => a - b);
  assert.ok(counts[100] < 25, `連打の中央値が ${counts[100]} 回`);
});

test('同じseedとタップ列は、進める刻み幅に関係なく同じ結果になる', () => {
  const a = perfectRun(42, 60);
  a.advance(a.t + 5);
  const { sim: b } = resimulate(42, a.taps);
  for (let t = b.t; t < a.t; t += 0.0071) b.advance(t);
  b.advance(a.t);
  assert.deepEqual([b.count, b.dead, b.deadT, b.combo], [a.count, a.dead, a.deadT, a.combo]);
  assert.equal(a.dead, true);
});

test('特殊技は設定した順に1つずつ解禁され、必ず事前に予告される', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const first = {};
    let announced = null;
    let announcedAt = 0;
    perfectRun(seed, 120, (e) => {
      if (e.type === 'announce') { announced = e.trick; announcedAt = e.t; }
      if (e.type === 'seg' && e.seg.trick && e.seg.trickIndex === 0) {
        assert.equal(announced, e.seg.trick);
        assert.ok(e.t - announcedAt > 0.5, '予告が短すぎる');
        first[e.seg.trick] ??= e.seg.i;
      }
    });
    const order = Object.keys(TRICKS);
    assert.deepEqual(Object.keys(first), order);
    for (const k of order) assert.ok(first[k] >= TRICKS[k].from - 1 && first[k] <= TRICKS[k].from + 14, `${k}: ${first[k]}`);
  }
});

test('縄は各セグメントの終わりに必ず足元(角度0)へ来て、角度は連続している', () => {
  const mod = (a) => { const m = ((a % TAU) + TAU) % TAU; return Math.min(m, TAU - m); };
  for (let seed = 1; seed <= 40; seed++) {
    let prevA = 0;
    perfectRun(seed, 120, (e) => {
      if (e.type !== 'pass') return;
      const s = e.seg;
      const [a0, b0] = ropeAngles(s, s.t0);
      const [a1, b1] = ropeAngles(s, s.t1);
      assert.ok(mod(a0 - prevA) < 1e-6, `${s.kind} の始点が不連続`);
      const atFeet = s.kind === 'dutch' && s.half === 0 ? b1 : a1;
      assert.ok(mod(atFeet) < 1e-6, `${s.kind} の終点が足元でない`);
      assert.equal(b0 === null, s.kind !== 'dutch');
      prevA = a1;
    });
  }
});

test('ジャンプが少し遅れても救済され、大きく遅れれば失敗する', () => {
  const late = (d) => { const s = new Sim(3); s.tap(s.seg.t1 + d); return s; };
  assert.equal(late(0.03).count, 1);
  assert.equal(late(0.08).dead, true);
});

test('回数とともに速くなり、ステージも進む', () => {
  for (let i = 1; i < 300; i++) assert.ok(periodAt(i) <= periodAt(i - 1));
  const stages = [];
  perfectRun(9, 101, (e) => e.type === 'stage' && stages.push(e.stage));
  assert.deepEqual(stages, STAGES.map((_, i) => i).slice(1));
});
