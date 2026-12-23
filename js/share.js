// シェア画像の生成と、リプレイ動画の録画。どちらも端末の中だけで完結し、どこにも送信しない。
import { HASHTAG, rankOf } from './config.js';

const DISP = "'Dela Gothic One', sans-serif";
const BODY = "'M PLUS Rounded 1c', sans-serif";
const INK = '#1b1340';
const BG = [['#12b6ff', '#8fe0ff'], ['#ff5a3c', '#ffb84a'], ['#2a1b80', '#c02a9a'], ['#ff7fc2', '#ffe08a'], ['#1a0b5c', '#5a35e0'], ['#ff3f8e', '#ffc72e']];

/** Claudeのアーティファクト等、iframe内では共有/保存APIが使えない */
export const framed = (() => { try { return window.top !== window; } catch { return true; } })();

export function challengeUrl(count) {
  if (framed || !/^https?:$/.test(location.protocol)) return '';
  return `${location.origin}${location.pathname}?c=${count}`;
}

export function shareText(count, kind) {
  const end = { star: '地面に刺さった', splat: '画面に激突した', wrap: '縄に巻かれた', dive: '顔からすべり込んだ' }[kind] || '転んだ';
  return `【${count}回】跳んで${end}\n称号「${rankOf(count)}」\nキミは何回跳べる?\n#${HASHTAG}`;
}

function outlined(x, text, px, py, { size, fill = '#fff', stroke = INK, w = size * 0.2, font = DISP, align = 'center', rot = 0 }) {
  x.save();
  x.translate(px, py);
  x.rotate(rot);
  x.font = `800 ${size}px ${font}`;
  if (font === DISP) x.font = `400 ${size}px ${font}`;
  x.textAlign = align;
  x.textBaseline = 'middle';
  x.lineJoin = 'round';
  if (w) { x.lineWidth = w; x.strokeStyle = stroke; x.strokeText(text, 0, 0); }
  x.fillStyle = fill;
  x.fillText(text, 0, 0);
  x.restore();
}

function rays(x, W, H, cx, cy, stage, rot = 0) {
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, BG[stage][0]);
  g.addColorStop(1, BG[stage][1]);
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(255,255,255,.2)';
  for (let i = 0; i < 14; i++) {
    const a = rot + (i / 14) * Math.PI * 2;
    x.beginPath();
    x.moveTo(cx, cy);
    x.lineTo(cx + Math.cos(a) * 2200, cy + Math.sin(a) * 2200);
    x.lineTo(cx + Math.cos(a + 0.22) * 2200, cy + Math.sin(a + 0.22) * 2200);
    x.fill();
  }
}

/** シェア用の1枚絵 (1080x1350)。snap = {canvas, x, y} 転んだ瞬間の写真と被写体の位置(0〜1) */
export function makeCard({ count, stage, word, snap, best }) {
  const W = 1080;
  const H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  rays(x, W, H, W / 2, 560, stage, 0.1);

  // 写真
  x.save();
  x.translate(W / 2, 545);
  x.rotate(-0.045);
  x.shadowColor = 'rgba(27,19,64,.45)';
  x.shadowBlur = 40;
  x.shadowOffsetY = 18;
  x.fillStyle = '#fff';
  x.fillRect(-440, -385, 880, 790);
  x.shadowColor = 'transparent';
  const pw = 820;
  const ph = 690;
  if (snap) {
    const s = snap.canvas;
    const sw = Math.min(s.width, s.height * (pw / ph)) * (s.width < s.height ? 0.84 : 0.7);
    const sh = sw * (ph / pw);
    const sx = Math.max(0, Math.min(s.width - sw, snap.x * s.width - sw / 2));
    const sy = Math.max(0, Math.min(s.height - sh, snap.y * s.height - sh / 2));
    x.drawImage(s, sx, sy, sw, sh, -pw / 2, -355, pw, ph);
  }
  x.restore();
  if (word) outlined(x, word, W / 2 + 60, 275, { size: Math.min(150, 760 / word.length), w: 40, stroke: '#ff2e63', rot: -0.13 });

  outlined(x, '爆なわ!!', 60, 92, { size: 92, fill: '#ffd400', w: 28, align: 'left', rot: -0.03 });

  const str = String(count);
  const size = str.length > 2 ? 300 : 350;
  x.font = `400 ${size}px ${DISP}`;
  const w = x.measureText(str).width;
  x.font = `800 130px ${BODY}`;
  const uw = x.measureText('回').width;
  const left = W / 2 - (w + uw + 16) / 2;
  outlined(x, str, left + w / 2, 1035, { size, fill: '#ffd400', w: 56 });
  outlined(x, '回', left + w + 16 + uw / 2, 1100, { size: 130, w: 34, font: BODY });

  x.font = `400 54px ${DISP}`;
  const rank = rankOf(count);
  const rw = Math.min(980, x.measureText(rank).width + 90);
  x.fillStyle = INK;
  x.beginPath();
  x.roundRect(W / 2 - rw / 2, 1202, rw, 92, 26);
  x.fill();
  outlined(x, rank, W / 2, 1247, { size: 54, w: 0 });
  if (best) outlined(x, '自己ベスト!', 905, 878, { size: 58, fill: '#fff', stroke: '#ff2e63', w: 20, rot: 0.12 });
  outlined(x, `#${HASHTAG}`, 1022, 92, { size: 48, font: BODY, w: 14, align: 'right' });
  return c;
}

export const toBlob = (c, type = 'image/jpeg', q = 0.9) => new Promise((r) => c.toBlob(r, type, q));

export function videoSupport() {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return null;
  // X や Instagram にそのまま載せられる mp4 を優先
  return ['video/mp4;codecs=avc1.4D0028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find((t) => MediaRecorder.isTypeSupported(t)) || null;
}

/** ゲーム画面に帯や文字を重ねながら縦動画(720x1280)を録画する */
export class ReplayRecorder {
  constructor(audioTap) {
    this.c = document.createElement('canvas');
    this.c.width = 720;
    this.c.height = 1280;
    this.x = this.c.getContext('2d', { alpha: false });
    this.mime = videoSupport();
    const stream = this.c.captureStream(30);
    this.audioTap = audioTap;
    if (audioTap) for (const t of audioTap.stream.getAudioTracks()) stream.addTrack(t);
    this.rec = new MediaRecorder(stream, { mimeType: this.mime, videoBitsPerSecond: 7_000_000, audioBitsPerSecond: 128_000 });
    this.chunks = [];
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
  }

  start() { this.rec.start(500); }

  /** o: count, word, wordT(経過秒), end(締めカード 0〜1), stage */
  frame(src, o) {
    const { x } = this;
    const W = 720;
    const H = 1280;
    const k = Math.max(W / src.width, H / src.height);
    x.drawImage(src, (W - src.width * k) / 2, (H - src.height * k) / 2, src.width * k, src.height * k);
    outlined(x, '爆なわ!!', 34, 66, { size: 60, fill: '#ffd400', w: 20, align: 'left', rot: -0.03 });
    outlined(x, `#${HASHTAG}`, W - 34, 66, { size: 34, font: BODY, w: 11, align: 'right' });
    if (o.word && o.wordT < 1.1) {
      const s = o.wordT < 0.14 ? 3 - (o.wordT / 0.14) * 2 : 1;
      x.globalAlpha = Math.min(1, (1.1 - o.wordT) * 5);
      outlined(x, o.word, W / 2, 420, { size: Math.min(130, 640 / o.word.length) * s, w: 32 * s, stroke: '#ff2e63', rot: -0.14 });
      x.globalAlpha = 1;
    }
    if (o.end > 0) {
      const e = 1 - (1 - Math.min(1, o.end * 2.4)) ** 3;
      x.save();
      x.beginPath();
      x.arc(W / 2, H / 2, e * 800, 0, Math.PI * 2);
      x.clip();
      rays(x, W, H, W / 2, 560, o.stage, o.end * 0.6);
      outlined(x, String(o.count), W / 2 - 40, 520, { size: 330 * (0.7 + 0.3 * e), fill: '#ffd400', w: 56 });
      outlined(x, '回', W / 2 + (o.count > 99 ? 300 : o.count > 9 ? 235 : 130), 610, { size: 104, w: 28, font: BODY });
      outlined(x, rankOf(o.count), W / 2, 780, { size: Math.min(58, 640 / rankOf(o.count).length), w: 18 });
      outlined(x, 'キミは何回跳べる?', W / 2, 960, { size: 60, w: 20, stroke: '#ff2e63', rot: -0.03 });
      x.restore();
    }
  }

  stop() {
    return new Promise((resolve) => {
      this.rec.onstop = () => {
        if (this.audioTap) this.audioTap.stop();
        resolve(new Blob(this.chunks, { type: this.mime.split(';')[0] }));
      };
      this.rec.stop();
    });
  }
}

/** 端末の共有シートを開く。使えなければ false */
export async function nativeShare({ blob, name, text, url }) {
  const file = blob && new File([blob], name, { type: blob.type });
  const data = { text: url ? `${text}\n${url}` : text };
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) data.files = [file];
  if (!navigator.share) return false;
  try { await navigator.share(data); return true; } catch (e) { return e.name === 'AbortError'; }
}
