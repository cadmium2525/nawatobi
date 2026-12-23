# 爆なわ!! — 3D大縄跳び

先生と女の子が回す縄を、タップだけで跳び続けるスマホ向け3Dゲームです。
跳ぶほど縄が速くなり、特殊技が混ざり、校庭は夕焼け → 夏祭り → 空 → 宇宙へと変わっていきます。

![爆なわ!!](assets/og.jpg)

## 動かす

ビルドは不要です。静的ファイルを配信するだけで動きます。

```sh
npm start        # http://localhost:8080
npm test         # ゲームロジックのテスト
npm run balance  # 腕前別に自動プレイさせて難易度カーブを表示
```

## 無料で公開する (GitHub Pages)

1. GitHub の **Settings → Pages** を開く
2. **Source** を `Deploy from a branch`、ブランチを公開したいもの、フォルダを `/ (root)` にして保存
3. 数分後に `https://<ユーザー名>.github.io/nawatobi/` で遊べる

別のURLで公開するときは、`index.html` の `og:image` のURLも書き換えてください(SNSに貼ったときのカード画像です)。

## 遊び方

- 縄が足元に来る直前に画面をタップ。**縄が1回通るごとに1タップ**、これは全ての技で共通です
- ジャンプの頂点と縄の通過が合うと PERFECT。10連続でフィーバー
- PCではスペースキーでも遊べます

| 登場 | 技 | 内容 |
|---|---|---|
| 7回〜 | 逆まわし | 真上で引き返し、以後は逆回転 |
| 13回〜 | 大波小波 | 回さずに振り子のように往復 |
| 21回〜 | 二重跳び | 1ジャンプで2回通る。空中でもう1タップ |
| 29回〜 | フェイント | 真上で止まる。止まる長さは毎回違う |
| 39回〜 | ダブルダッチ | 逆向きの2本が交互に来る |
| 51回〜 | 超高速ラッシュ | 短い間隔で5連続 |
| 63回〜 | 透明縄 | 縄が見えない。リズムで跳ぶ |

## 調整したいとき

ほとんどの数値と文言は [`js/config.js`](js/config.js) にあります(速度カーブ、判定の甘さ、技の登場回数、ステージ、称号、キャラの解放条件)。
変更したら `npm run balance` で難易度を、`npm test` で「理論上跳べない譜面」がないことを確認できます。
画面に新しい漢字を足したときは `npm run fonts` でフォントを作り直してください。

## 構成

| ファイル | 役割 |
|---|---|
| `js/sim.js` | 縄の進行・ジャンプ・判定。描画に依存せず、同じ種とタップ列なら必ず同じ結果になる(リプレイはこれを利用) |
| `js/view.js` | 状態を3Dの絵にする。カメラ、演技、失敗リアクション |
| `js/world.js` / `js/rope.js` / `js/characters.js` / `js/fx.js` / `js/post.js` | ステージ / 縄 / キャラ / エフェクト / 後処理 |
| `js/audio.js` | BGMと効果音の合成。縄が足元を通る瞬間とキックが一致する |
| `js/share.js` | シェア画像とリプレイ動画。端末内で作り、どこにも送信しない |
| `js/main.js` | 画面遷移、入力、HUD |

URLに `?c=37` を付けると「37回を超えろ」という挑戦状つきで始まります(シェア時に自動で付きます)。

## 使用素材

3Dモデル・音楽・効果音・画像はすべてコードで生成しています。外部素材は次の3つで、いずれも無料・商用可です。

- [three.js](https://threejs.org/) (MIT) — `vendor/three.LICENSE`
- [Dela Gothic One](https://fonts.google.com/specimen/Dela+Gothic+One) (SIL OFL 1.1) — `assets/fonts/OFL.txt`
- [M PLUS Rounded 1c](https://fonts.google.com/specimen/M+PLUS+Rounded+1c) (SIL OFL 1.1) — `assets/fonts/OFL.txt`
