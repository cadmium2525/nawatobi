// 人間のタイミング誤差をまねた自動プレイで、難易度カーブを確認する。
import { Sim, mulberry32 } from '../js/sim.js';

const PLAYERS = [
  { name: 'はじめて', sigma: 0.085, trick: 0.2 },
  { name: 'ふつう  ', sigma: 0.06, trick: 0.09 },
  { name: 'うまい  ', sigma: 0.042, trick: 0.03 },
  { name: '達人    ', sigma: 0.03, trick: 0.006 },
];

export function play(seed, { sigma, trick }) {
  const rnd = mulberry32(seed * 7919 + 13);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const sim = new Sim(seed);
  let done = -1;
  const killer = { v: null };
  sim.onEvent = (e) => { if (e.type === 'miss') killer.v = e.seg.trick || 'normal'; };
  while (!sim.dead && sim.count < 400) {
    const s = sim.seg;
    if (s.i === done) { sim.advance(s.t1 + 0.001); continue; }
    done = s.i;
    const changed = s.trick && (s.trickIndex === 0 || s.kind === 'fake');
    const err = gauss() * sigma * (changed ? 1.35 : 1);
    const botch = changed && rnd() < trick;
    const at = sim.idealTap() + err + (botch ? (rnd() < 0.5 ? -0.25 : 0.25) : 0);
    sim.tap(Math.max(sim.t, at));
  }
  return { count: sim.count, time: sim.deadT || sim.t, killer: killer.v };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const N = 4000;
  for (const p of PLAYERS) {
    const r = Array.from({ length: N }, (_, i) => play(i + 1, p)).sort((a, b) => a.count - b.count);
    const q = (f) => r[Math.floor(f * (N - 1))];
    const kill = {};
    for (const x of r) kill[x.killer] = (kill[x.killer] || 0) + 1;
    const top = Object.entries(kill).sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([k, v]) => `${k}:${Math.round((v / N) * 100)}%`).join(' ');
    console.log(`${p.name} 回数 25%=${q(0.25).count} 中央=${q(0.5).count} 75%=${q(0.75).count} 95%=${q(0.95).count} | 中央の時間 ${q(0.5).time.toFixed(1)}s | 失敗: ${top}`);
  }
}
