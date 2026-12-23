// 起動・画面遷移・入力・HUD。
import { Sim, resimulate } from './sim.js';
import { View, FAIL_INFO } from './view.js';
import { GameAudio } from './audio.js';
import { TRICKS, STAGES, SKINS, stageAt, rankOf } from './config.js';
import { makeCard, toBlob, shareText, challengeUrl, nativeShare, videoSupport, ReplayRecorder, framed } from './share.js';

const $ = (id) => document.getElementById(id);
const body = document.body;

// ───── セーブデータ ─────
const KEY = 'bakunawa.v1';
const save = { best: 0, total: 0, plays: 0, skin: 'kid', muted: false, seen: {}, quality: 0 };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* 壊れていたら初期値 */ }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* プライベートブラウズ等 */ } };

const params = new URLSearchParams(location.search);
const challenge = Math.min(999, Math.max(0, parseInt(params.get('c'), 10) || 0));

const audio = new GameAudio();
audio.muted = save.muted;

let view;
let sim;
let mode = 'loading';
let clock = 0; // sim の時刻
let lastNow = 0;
let scheduled = -1; // 伴奏を予約済みのセグメント番号
let botDone = -1;
let run = null; // {best0, snap, kind, word, isBest, unlocked}
let replay = null;

const setMode = (m) => { mode = m; body.dataset.mode = m; if (view) view.mode = m; };
const setPanel = (p) => { if (view) view.showcase = false; if (p) body.dataset.panel = p; else delete body.dataset.panel; };
const skinOpen = (s, total = save.total) => total >= s.need;

// ───── HUD ─────
const pops = $('pops');
function pop(text, color, small = '') {
  const [hx, hy] = view.headScreen();
  const d = document.createElement('div');
  d.textContent = text;
  if (small) { const s = document.createElement('small'); s.textContent = small; d.append(s); }
  const wide = innerWidth > innerHeight; // 横画面では数字と重ならないよう左へ
  d.style.cssText = `left:${wide ? 27 : 50 + (hx - 0.5) * 60}%;top:${wide ? 45 : Math.max(28, hy * 100)}%;--c:${color};--r:${(Math.random() * 10 - 5).toFixed(1)}deg`;
  pops.append(d);
  while (pops.children.length > 3) pops.firstChild.remove();
  d.onanimationend = () => d.remove();
}

const replayClass = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

let bannerTrick = null;
function banner(trick) {
  if (trick === bannerTrick) return;
  bannerTrick = trick;
  const el = $('banner');
  if (!trick) { el.className = 'off'; return; }
  const t = TRICKS[trick];
  el.className = '';
  void el.offsetWidth;
  el.style.setProperty('--c', t.color);
  el.firstElementChild.textContent = t.name;
  el.lastElementChild.textContent = t.hint;
  el.className = 'on';
}

function hudGoal(count) {
  const target = challenge && save.best < challenge ? challenge : 0;
  const st = stageAt(count);
  const next = STAGES[st + 1];
  const over = count > run.best0 && run.best0 > 0;
  $('bestVal').textContent = over ? count : run.best0 || '-';
  $('bestLabel').textContent = over ? '更新中!' : 'ベスト';
  document.querySelector('.best').classList.toggle('over', over);
  let label;
  let from;
  let to;
  if (target && count <= target) { label = `挑戦状まで あと${target - count + 1}回`; from = 0; to = target + 1; }
  else if (next) { label = `${next.from >= 50 && save.best < next.from ? '???' : next.name}まで あと${next.from - count}回`; from = STAGES[st].from; to = next.from; }
  else { label = '前人未到の領域'; from = 0; to = 1; }
  $('goalText').textContent = label;
  $('goalBar').style.width = `${Math.min(100, ((count - from) / (to - from)) * 100)}%`;
}

const PRAISE = { perfect: ['PERFECT', '#ffd400'], great: ['GREAT', '#5dff9b'], safe: ['ギリギリ!', '#9fe2ff'] };

function onEvent(e) {
  view.on(e, sim);
  if (mode === 'replay') return;
  if (mode === 'title') return;
  if (e.type === 'pass') {
    const [t, c] = PRAISE[e.verdict];
    if (e.combo === 10) pop('FEVER!!', '#ff7ad9');
    else pop(t, c, e.combo > 1 ? `×${e.combo}` : '');
    hudGoal(e.count);
    if (e.count === run.best0 + 1 && run.best0 >= 5) { pop('自己ベスト更新!', '#ff7ad9'); audio.record(); view.fx.confetti(0, 1, 0, 80, 1.2); }
    if (challenge && e.count === challenge + 1) { pop('挑戦状クリア!!', '#ffd400'); audio.record(); }
    if (navigator.vibrate) navigator.vibrate(e.verdict === 'perfect' ? 12 : 6);
  } else if (e.type === 'announce') banner(e.trick);
  else if (e.type === 'seg') {
    const s = e.seg;
    if (s.trick && s.trickIndex === 0) save.seen[s.trick] = (save.seen[s.trick] || 0) + 1;
    if (!s.trick && !s.announce && !sim.segs[1].trick && !sim.segs[2]?.trickIndex) banner(null);
  } else if (e.type === 'stage') {
    $('stageName').textContent = STAGES[e.stage].name;
    replayClass($('stageName'), 'go');
  } else if (e.type === 'miss') gameOver();
}

// ───── 進行 ─────
function begin(seed) {
  sim = new Sim(seed);
  sim.onEvent = onEvent;
  clock = 0;
  scheduled = -1;
  botDone = -1;
}

function toTitle() {
  setPanel(null);
  setMode('title');
  begin((Math.random() * 1e9) | 0);
  view.audio = null;
  view.reset(0);
  crack(false);
  $('titleBest').textContent = save.best ? `ベスト ${save.best}回「${rankOf(save.best)}」` : '';
  const ch = $('challenge');
  ch.hidden = !challenge;
  if (challenge) {
    ch.textContent = '';
    const b = document.createElement('b');
    b.textContent = `${challenge}回`;
    ch.append('友だちからの挑戦状', b, save.best > challenge ? 'クリア済み!' : 'を超えろ!');
  }
}

function startRun() {
  audio.unlock();
  document.activeElement?.blur();
  setPanel(null);
  resumeHold = 0;
  run = { best0: save.best, seed: (Math.random() * 2 ** 31) | 0, snap: null, kind: null, word: '', isBest: false };
  view.reset(0);
  view.audio = audio;
  begin(run.seed);
  audio.startRun();
  save.plays++;
  banner(null);
  $('banner').className = '';
  $('word').className = '';
  $('stageName').className = '';
  pops.textContent = '';
  crack(false);
  body.classList.remove('isBest');
  $('ready').textContent = 'いくよ!';
  replayClass($('ready'), 'go');
  setMode('play');
  hudGoal(0);
}

function gameOver() {
  const n = sim.count;
  const before = save.total;
  save.total += n;
  run.isBest = n > save.best;
  save.best = Math.max(save.best, n);
  run.unlocked = SKINS.filter((s) => skinOpen(s) && !skinOpen(s, before));
  run.kind = view.failKind;
  run.deadT = sim.deadT;
  run.taps = sim.taps.slice();
  run.count = n;
  run.stage = sim.stage;
  persist();
  banner(null);
  $('tapHint').className = '';
  setMode('fail');
  if (navigator.vibrate) navigator.vibrate([60, 40, 120]);
}

const RESULT_AT = { star: 2.75, splat: 1.55, wrap: 1.75, dive: 1.5 };

function showResult() {
  const n = run.count;
  $('rCount').textContent = n;
  $('rRank').textContent = rankOf(n);
  body.classList.toggle('isBest', run.isBest);
  if (run.isBest) { audio.record(); view.fx.confetti(0, 1.5, 0.5, 120, 1.3); }

  // 「あとちょっとだった」を必ずひとつ見せる
  const next = STAGES.find((s) => s.from > n);
  const el = $('rNext');
  el.textContent = '';
  const gap = (num, before, after) => { const b = document.createElement('b'); b.textContent = num; el.append(before, b, after); };
  if (challenge && n <= challenge) gap(`${challenge - n + 1}回`, '挑戦状クリアまで あと', '');
  else if (!run.isBest && save.best - n <= 6) gap(`${save.best - n + 1}回`, 'ベスト更新まで あと', '!');
  else if (next && next.from - n <= 9) gap(`${next.from - n}回`, 'あと', `で「${next.name}」だった!`);
  else if (!run.isBest) gap(`${save.best}回`, '自己ベスト ', '');
  else if (next) gap(`${next.from - n}回`, `「${next.name}」まで あと`, '');

  const u = $('rUnlock');
  const locked = SKINS.find((s) => !skinOpen(s));
  if (run.unlocked.length) {
    u.firstElementChild.textContent = `新キャラ「${run.unlocked.at(-1).name}」解放!`;
    u.querySelector('u').style.width = '100%';
    setTimeout(() => audio.unlockJingle(), 350);
  } else if (locked) {
    const prev = SKINS[SKINS.indexOf(locked) - 1].need;
    u.firstElementChild.textContent = `累計あと${locked.need - save.total}回で新キャラ「${locked.name}」`;
    u.querySelector('u').style.width = `${((save.total - prev) / (locked.need - prev)) * 100}%`;
  } else {
    u.firstElementChild.textContent = `累計 ${save.total}回 ジャンプ`;
    u.querySelector('u').style.width = '100%';
  }
  $('btnVideo').hidden = framed || !videoSupport();
  setMode('result');
  resultAt = performance.now();
}
let resultAt = 0;

// ───── 一時停止 ─────
let pausedFrom = null;
let resumeHold = 0;
function pause() {
  if (mode !== 'play') return;
  pausedFrom = mode;
  if (audio.ctx) audio.ctx.suspend();
  setMode('pause');
}
function resume() {
  if (mode !== 'pause') return;
  // いきなり縄が来ないよう、ひと呼吸おいてから動かす
  resumeHold = 0.9;
  $('ready').textContent = 'いくよ!';
  replayClass($('ready'), 'go');
  setMode(pausedFrom);
}
function toggleMute() {
  save.muted = !save.muted;
  audio.unlock();
  audio.setMuted(save.muted);
  persist();
  syncMute();
  audio.ui();
}
function syncMute() {
  for (const id of ['btnMute', 'btnMute2']) { $(id).textContent = save.muted ? '音 なし' : '音 あり'; $(id).setAttribute('aria-pressed', String(save.muted)); }
}

// ───── キャラ選択 ─────
function openSkins() {
  $('skinTotal').textContent = `累計ジャンプ ${save.total}回`;
  const list = $('skinList');
  list.textContent = '';
  for (const s of SKINS) {
    const b = document.createElement('button');
    const open = skinOpen(s);
    b.disabled = !open;
    b.setAttribute('aria-pressed', String(save.skin === s.id));
    b.textContent = open ? s.name : '???';
    if (!open) { const m = document.createElement('small'); m.textContent = `累計${s.need}回`; b.append(m); }
    b.onclick = () => {
      save.skin = s.id;
      persist();
      view.setSkin(s.id);
      audio.unlock();
      audio.ui();
      view.fx.confetti(0, 0.6, 0, 40);
      for (const o of list.children) o.setAttribute('aria-pressed', String(o === b));
    };
    list.append(b);
  }
  setPanel('skins');
  view.showcase = true;
}

// ───── シェア ─────
let mediaUrl = '';
function openShare(title, el, note, { blob, name }) {
  const text = shareText(run.count, run.kind);
  const url = challengeUrl(run.count);
  $('shareTitle').textContent = title;
  $('shareMedia').replaceChildren(el);
  $('shareNote').textContent = note;
  const canNative = !framed && !!navigator.share;
  $('btnShareGo').hidden = !canNative;
  $('btnShareGo').onclick = () => nativeShare({ blob, name, text, url });
  const links = $('shareLinks');
  links.textContent = '';
  const link = (label, href, extra = {}) => { const a = Object.assign(document.createElement('a'), { textContent: label, href, target: '_blank', rel: 'noopener' }, extra); links.append(a); };
  link('X', `https://x.com/intent/post?text=${encodeURIComponent(text)}${url ? `&url=${encodeURIComponent(url)}` : ''}`);
  link('LINE', `https://line.me/R/share?text=${encodeURIComponent(url ? `${text}\n${url}` : text)}`);
  if (!framed) link('保存', mediaUrl, { download: name, target: '' });
  setPanel('share');
}
function closeShare() {
  setPanel(null);
  $('shareMedia').replaceChildren();
}
async function shareImage() {
  if (!run.snap) { view.render(); view.onSnap(view.canvas); } // 決定的瞬間の前にシェアが押された場合
  const c = makeCard({ count: run.count, stage: run.stage, word: FAIL_INFO[run.kind].word, snap: run.snap, best: run.isBest });
  const blob = await toBlob(c);
  URL.revokeObjectURL(mediaUrl);
  mediaUrl = URL.createObjectURL(blob);
  const img = new Image();
  img.src = mediaUrl;
  img.alt = `爆なわ ${run.count}回の記録`;
  openShare('シェア', img, '画像は長押しでも保存できます', { blob, name: `bakunawa-${run.count}.jpg` });
}

const REPLAY_LEN = 6;
function startReplay() {
  audio.unlock();
  setPanel(null);
  const from = Math.max(0, run.deadT - REPLAY_LEN);
  const r = resimulate(run.seed, run.taps, from);
  sim = r.sim;
  sim.onEvent = onEvent;
  clock = from;
  scheduled = sim.seg.i;
  setMode('replay');
  view.reset(sim.stage);
  view.combo = sim.combo;
  view.period = sim.seg.p;
  if (sim.count) { view.big.set(sim.count); view.big.wantShow = 1; }
  view.forceFail = run.kind;
  view.audio = audio;
  audio.startRun();
  audio.pos = sim.seg.i * 8;
  const rec = new ReplayRecorder(audio.tap());
  replay = { rec, nextTap: r.nextTap, wordT: 99, end: 0, started: false };
}
function replayFrame(dt) {
  const R = replay;
  if (!R.started) { R.started = true; R.rec.start(); }
  R.wordT += dt;
  const over = view.failT >= 0 ? view.failReal : 0;
  const endAt = RESULT_AT[run.kind] + 0.5;
  if (over > endAt) R.end += dt / 2;
  R.rec.frame(view.canvas, { count: run.count, word: FAIL_INFO[run.kind].word, wordT: R.wordT, end: R.end, stage: run.stage });
  if (R.end >= 1) finishReplay();
}
async function finishReplay() {
  const { rec } = replay;
  replay = null;
  view.forceFail = null;
  setMode('result');
  const blob = await rec.stop();
  URL.revokeObjectURL(mediaUrl);
  mediaUrl = URL.createObjectURL(blob);
  const v = Object.assign(document.createElement('video'), { src: mediaUrl, loop: true, autoplay: true, playsInline: true, muted: true, controls: true });
  const mp4 = blob.type.includes('mp4');
  openShare('リプレイ動画', v, mp4 ? '音つきの縦動画です' : 'この端末ではwebm形式で保存されます', { blob, name: `bakunawa-${run.count}.${mp4 ? 'mp4' : 'webm'}` });
}

// ───── ひび割れ ─────
{
  const svg = $('crack');
  let d = '';
  let ring = '';
  const spokes = Array.from({ length: 13 }, (_, i) => (i / 13) * Math.PI * 2 + Math.sin(i * 7) * 0.16);
  spokes.forEach((a, i) => {
    let r = 16;
    let aa = a;
    d += `M${200 + Math.cos(a) * r} ${200 + Math.sin(a) * r}`;
    const len = 110 + ((i * 53) % 90);
    while (r < len) { r += 19 + ((i * 31 + r) % 17); aa += Math.sin(i * 3 + r) * 0.09; d += `L${(200 + Math.cos(aa) * r).toFixed(1)} ${(200 + Math.sin(aa) * r).toFixed(1)}`; }
    const b = spokes[(i + 1) % 13];
    for (const q of [38, 72, 112]) if ((i + q) % 4) ring += `M${200 + Math.cos(a) * q} ${200 + Math.sin(a) * q}L${200 + Math.cos(b) * (q + 5)} ${200 + Math.sin(b) * (q + 5)}`;
  });
  svg.innerHTML = `<path d="${d}" stroke-width="7" opacity=".28"/><path d="${d}" stroke-width="2.4"/><path d="${ring}" stroke-width="1.7" opacity=".85"/>`;
  const pts = Array.from({ length: 48 }, (_, i) => { const r = i % 2 ? 66 : 96 - ((i * 7) % 3) * 6; const a = (i / 48) * Math.PI * 2; return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`; }).join(' ');
  document.querySelector('.burst').innerHTML = `<polygon points="${pts}" fill="#fff" opacity=".92"/>`;
}
const crack = (on) => { $('crack').classList.toggle('on', on && mode !== 'replay'); };

// ───── 入力 ─────
function tapAt(stamp) {
  if (resumeHold > 0) return;
  if (mode === 'play') {
    const lead = Math.min(0.06, Math.max(-0.03, (stamp - lastNow) / 1000));
    sim.tap(Math.max(sim.t, clock + lead));
  } else if (mode === 'fail' && view.failReal > 0.55) showResult();
}
// タッチでは pointerup/click になって初めて音の再生が許可される
const unlock = () => { if (mode !== 'pause' && resumeHold <= 0) audio.unlock(); };
addEventListener('pointerup', unlock);
addEventListener('pointerdown', (e) => {
  unlock();
  if (e.target.closest('button,a,.sheet,.card')) return;
  e.preventDefault();
  tapAt(e.timeStamp || performance.now());
}, { passive: false });
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') { if (mode === 'play') pause(); else if (mode === 'pause') resume(); return; }
  if (e.repeat || !['Space', 'Enter', 'ArrowUp'].includes(e.code)) return;
  if (e.target.closest?.('button,a') && mode !== 'play') return;
  e.preventDefault();
  audio.unlock();
  if (body.dataset.panel) return;
  if (mode === 'title') startRun();
  else if (mode === 'result') { if (performance.now() - resultAt > 350) startRun(); } else if (mode === 'pause') resume();
  else tapAt(e.timeStamp);
});
for (const t of ['contextmenu', 'gesturestart', 'dblclick']) addEventListener(t, (e) => { if (!e.target.closest?.('#shareMedia')) e.preventDefault(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

const click = (id, fn) => $(id).addEventListener('click', fn);
click('btnStart', startRun);
click('btnRetry', () => { if (performance.now() - resultAt > 250) startRun(); });
click('btnHome', () => { audio.ui(false); toTitle(); });
click('btnPause', pause);
click('btnResume', resume);
click('btnQuit', () => { audio.startRun(); if (audio.ctx) audio.ctx.resume(); toTitle(); });
click('btnMute', toggleMute);
click('btnMute2', toggleMute);
click('btnSkins', () => { audio.unlock(); audio.ui(); openSkins(); });
click('btnSkinsClose', startRun);
click('btnShare', shareImage);
click('btnVideo', startReplay);
click('btnShareClose', closeShare);

// ───── メインループ ─────
function scheduleMusic() {
  if (!audio.ctx || (mode !== 'play' && mode !== 'replay') || sim.dead) return;
  const ahead = 0.16 + audio.latency;
  for (const s of sim.segs) {
    if (s.i <= scheduled) continue;
    const wait = s.t0 - clock;
    if (wait > ahead) break;
    scheduled = s.i;
    audio.scheduleSeg(s, audio.now + Math.max(0, wait - audio.latency), { count: s.i, stage: stageAt(s.i) });
  }
}

function step(dt) {
  if (mode === 'pause') return;
  if (resumeHold > 0) {
    resumeHold -= dt;
    if (resumeHold <= 0 && audio.ctx) audio.ctx.resume();
    return;
  }
  clock += dt;
  if (mode === 'title' || (mode === 'play' && autopilot)) { // お手本の自動プレイ
    const at = sim.idealTap();
    if (sim.seg.i !== botDone && clock >= at) { botDone = sim.seg.i; sim.tap(Math.max(sim.t, at)); }
    if (mode === 'title' && sim.count >= 26) { begin(sim.seed + 1); view.toMorning(); }
  } else if (mode === 'replay') {
    while (replay.nextTap < run.taps.length && run.taps[replay.nextTap] <= clock) sim.tap(run.taps[replay.nextTap++]);
  }
  scheduleMusic();
  if (!sim.dead) sim.advance(clock);
  if (mode === 'play') {
    const s = sim.seg;
    const newbie = sim.count < (save.plays <= 2 ? 6 : 3);
    const learning = s.trick && (save.seen[s.trick] || 0) <= 2;
    view.guideOn = newbie || learning;
    const hint = $('tapHint');
    const d = sim.idealTap() - sim.t;
    const cls = newbie || learning ? (d < 0.09 && d > -0.1 && sim.airPhase() < 0 ? 'show now' : 'show') : '';
    if (hint.className !== cls) hint.className = cls;
    if (s.kind === 'fake') {
      const x = ((sim.t - s.t0) / s.dur) * (1 + s.hold);
      const el = $('banner').lastElementChild;
      const text = x < 0.42 ? TRICKS.fake.hint : x < 0.5 + s.hold ? '待て…!' : '来るぞ!!';
      if (el.textContent !== text) el.textContent = text;
    }
  } else view.guideOn = false;
  view.update(dt, sim);
  if (mode === 'fail' && view.failReal > RESULT_AT[run.kind]) showResult();
}

// 端末の性能に合わせて画質を自動で下げる
const perf = { acc: 0, n: 0, warm: 0 };
const dprFor = (q) => Math.min(devicePixelRatio || 1, [1, 1, 1.5, 2][q]);
function layout() {
  view.resize(innerWidth, innerHeight, dprFor(view.quality));
  // 技名やタップの合図は、縄が通る範囲より下の空きに収める
  const [top, bottom] = view.ropeSpan();
  const st = $('hud').style;
  st.setProperty('--rope-top', `${Math.round(top * innerHeight)}px`);
  st.setProperty('--rope-bottom', `${Math.round(bottom * innerHeight)}px`);
}
function watchPerf(ms) {
  if (ms > 250 || mode === 'pause' || mode === 'replay') return;
  if (perf.warm++ < 30) return;
  perf.acc += ms;
  if (++perf.n < 50) return;
  const avg = perf.acc / perf.n;
  perf.acc = perf.n = 0;
  if (avg > 21.5 && view.quality > 1) {
    view.setQuality(view.quality - 1);
    layout();
    save.quality = view.quality;
    persist();
    perf.warm = 0;
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  if (manual) return;
  const ms = now - lastNow;
  lastNow = now;
  const dt = Math.min(0.1, Math.max(0, ms / 1000));
  step(dt);
  view.render();
  if (mode === 'replay' && replay) replayFrame(dt);
  watchPerf(ms);
}

let manual = false;
let autopilot = false;

async function boot() {
  const bar = document.querySelector('#loading u');
  bar.style.width = '35%';
  try {
    await Promise.race([
      Promise.all([document.fonts.load("40px 'Dela Gothic One'", '爆なわ'), document.fonts.load("800 20px 'M PLUS Rounded 1c'", '回')]),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
  } catch { /* フォント無しでも遊べる */ }
  bar.style.width = '70%';
  await new Promise((r) => setTimeout(r, 30));
  try { view = new View($('gl')); } catch (e) {
    console.error(e);
    $('loading').innerHTML = '<p>この端末・ブラウザでは3D表示(WebGL2)が使えません。<br>別のブラウザでお試しください。</p>';
    return;
  }
  if (save.plays % 10 === 0) save.quality = 0; // たまに最高画質を試し直す
  view.setQuality(save.quality || 3);
  if (!SKINS.some((s) => s.id === save.skin && skinOpen(s))) save.skin = 'kid';
  view.setSkin(save.skin);
  view.onFailWord = (w) => {
    if (mode === 'replay') { replay.wordT = 0; return; }
    $('word').textContent = w;
    $('word').style.setProperty('--fs', `${Math.min(innerWidth * 0.86 / w.length * 1.12, innerHeight * 0.22)}px`);
    replayClass($('word'), 'go');
  };
  view.onSplat = crack;
  view.onSnap = (canvas) => {
    if (!run || mode === 'replay' || run.snap) return;
    const k = Math.min(1, 1080 / canvas.width);
    const c = document.createElement('canvas');
    c.width = Math.round(canvas.width * k);
    c.height = Math.round(canvas.height * k);
    c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
    const [x, y] = view.subjectScreen();
    run.snap = { canvas: c, x, y };
  };
  $('gl').addEventListener('webglcontextlost', (e) => e.preventDefault());
  $('gl').addEventListener('webglcontextrestored', () => location.reload());
  addEventListener('resize', layout);
  layout();
  syncMute();
  toTitle();
  // シェーダーを先に作っておき、最初のジャンプで引っかからないようにする
  view.warmup();
  bar.style.width = '100%';
  lastNow = performance.now();
  requestAnimationFrame(frame);

  if (params.has('debug')) {
    window.__game = {
      get view() { return view; }, get sim() { return sim; }, get mode() { return mode; }, get run() { return run; }, save, audio,
      manual(v) { manual = v; }, autopilot(v) { autopilot = v; },
      step(sec, fps = 60) { for (let i = 0; i < Math.round(sec * fps); i++) step(1 / fps); if (!window.__skip) view.render(); if (mode === "replay" && replay) replayFrame(1 / fps); },
      startRun, toTitle, showResult, shareImage, startReplay,
    };
  }
}
boot();
