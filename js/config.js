// ゲームバランスと文言の設定。数値をいじるならまずここ。

/** 縄の1周にかかる秒数。跳んだ回数 i が増えるほど短くなる。 */
export function periodAt(i) {
  const base = 0.46 + 0.54 * Math.exp(-i / 36);
  // 100回を超えたあたりからは際限なく速くなり、達人にも必ず終わりが来る
  return Math.max(0.27, base - Math.max(0, i - 80) * 0.0011);
}

export const TUNING = {
  clear: 0.17, // 縄が足元を通る瞬間に必要な足の高さ(m)
  grace: 0.045, // 縄が通った後でもこの秒数以内のタップなら救済する
  buffer: 0.13, // 着地の少し前のタップを着地と同時のジャンプとして扱う
  perfect: 0.17, // ジャンプの頂点と縄の通過のズレ(0〜0.5)
  great: 0.31,
  feverCombo: 10, // PERFECT がこの回数続くとフィーバー
};

/**
 * 特殊技。from は登場し始める回数。
 * hint は「次に何をすればいいか」だけを書く(1通過=1タップは全技共通)。
 */
export const TRICKS = {
  reverse: { from: 7, name: '逆まわし', hint: '縄がもどってくる', color: '#38e1ff' },
  wave: { from: 13, name: '大波小波', hint: 'ゆらゆら いったりきたり', color: '#5dff9b' },
  double: { from: 21, name: '二重跳び', hint: '空中でもう1回タップ', color: '#ffd400' },
  fake: { from: 29, name: 'フェイント', hint: '止まる… まだ跳ぶな', color: '#ff7ad9' },
  dutch: { from: 39, name: 'ダブルダッチ', hint: '縄が2本くる', color: '#ff9a3d' },
  rush: { from: 51, name: '超高速ラッシュ', hint: '連打でついていけ', color: '#ff4b4b' },
  ghost: { from: 63, name: '透明縄', hint: 'リズムで跳べ', color: '#c9b6ff' },
};

/** ステージ。from 回跳ぶと世界が切り替わる。 */
export const STAGES = [
  { from: 0, name: '朝の校庭' },
  { from: 15, name: '夕焼け校庭' },
  { from: 30, name: '夏祭りの夜' },
  { from: 50, name: '校庭、離陸' },
  { from: 75, name: '宇宙' },
  { from: 100, name: '神の領域' },
];

export function stageAt(count) {
  let s = 0;
  for (let i = 0; i < STAGES.length; i++) if (count >= STAGES[i].from) s = i;
  return s;
}

/** 称号 */
export const RANKS = [
  [0, '縄にきらわれし者'],
  [5, 'なわとび見習い'],
  [10, '休み時間のルーキー'],
  [15, '夕焼けジャンパー'],
  [22, '体育の申し子'],
  [30, '祭りの主役'],
  [40, '重力に反抗期'],
  [50, '校庭ごと飛んだ人'],
  [62, '残像のほうが本体'],
  [75, '宇宙に出た小学生'],
  [88, '人間やめました'],
  [100, '縄の神'],
  [130, '縄そのもの'],
  [170, '宇宙の法則'],
];

export function rankOf(count) {
  let name = RANKS[0][1];
  for (const [from, n] of RANKS) if (count >= from) name = n;
  return name;
}

/** キャラクター。need は解放に必要な累計ジャンプ数。 */
export const SKINS = [
  { id: 'kid', name: 'キッズ', need: 0 },
  { id: 'cat', name: 'ねこ', need: 40 },
  { id: 'ninja', name: '忍者', need: 120 },
  { id: 'robot', name: 'ロボ', need: 250 },
  { id: 'astro', name: '宇宙飛行士', need: 450 },
  { id: 'king', name: '黄金キング', need: 800 },
];

export const HASHTAG = '爆なわ';
