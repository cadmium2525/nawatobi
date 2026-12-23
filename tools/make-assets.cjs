// OGP画像とアイコンをゲーム画面から撮影する。
// 使い方: npm start で起動した状態で `node tools/make-assets.cjs` (要 playwright)
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:8080/?debug=1';

const shoot = async (browser, { w, h, out, css, code, type }) => {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  await p.goto(URL);
  await p.waitForFunction(() => window.__game);
  await p.addStyleTag({ content: `#hud,section,#word,#crack{display:none!important}*{animation:none!important}${css}` });
  await p.evaluate(code);
  await p.waitForTimeout(300);
  await p.evaluate(() => __game.view.render());
  await p.screenshot({ path: out, type, quality: type === 'jpeg' ? 88 : undefined });
  await p.close();
};

/** 指定回数まで自動で跳び、ちょうど縄の真上にいる瞬間で止める */
const jumpTo = (n) => `
  const g = __game; g.manual(true); window.__skip = 1;
  g.startRun(); g.autopilot(true); g.audio.setMuted(true);
  while (g.sim.count < ${n}) g.step(1 / 60);
  const c = g.sim.count; while (g.sim.count === c || g.sim.seg.trick) g.step(1 / 120, 120);
  window.__skip = 0;`;

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  await Promise.all([
    shoot(b, {
      w: 1200, h: 630, out: 'assets/og.jpg', type: 'jpeg',
      css: `#og{position:fixed;left:44px;top:60px;width:620px}#og h1{font-size:172px;transform:rotate(-4deg);letter-spacing:-.07em}#og h1 span{-webkit-text-stroke-width:30px!important;transform:rotate(var(--r))}
        #og p{margin-top:36px;display:inline-block;background:#fff;border:6px solid var(--ink);border-radius:22px;box-shadow:0 8px 0 var(--ink);padding:12px 28px 14px;font:400 46px/1.1 var(--disp);transform:rotate(-2deg)}`,
      code: `${jumpTo(34)}
        const v = g.view, u = v.updateCamera;
        v.updateCamera = function (dt, s, d) { u.call(v, dt, s, d); const c = v.camera; c.fov = 38; c.position.set(-0.75, 1.15, 5.7); c.lookAt(-0.95, 1.4, 0); c.updateProjectionMatrix(); c.updateMatrixWorld(); v.big.group.visible = false; v.big.wantShow = 0; v.big.show = 0; };
        g.step(1 / 120, 120);
        const o = document.createElement('div'); o.id = 'og';
        o.innerHTML = document.querySelector('.logo h1').outerHTML + '<p>キミは何回跳べる?</p>'; document.body.append(o);`,
    }),
    shoot(b, {
      w: 512, h: 512, out: 'assets/icon-512.png', type: 'png', css: '',
      code: `${jumpTo(3)}
        const v = g.view, u = v.updateCamera; v.fx.clear();
        v.updateCamera = function (dt, s, d) { u.call(v, dt, s, d); const c = v.camera; const y = v.player.root.position.y; v.player.spin.rotation.set(0, 0, 0); v.player.setFace(2); c.fov = 30; c.position.set(0.25, y + 0.9, 3.05); c.lookAt(0, y + 0.95, 0); c.updateProjectionMatrix(); c.updateMatrixWorld(); v.big.show = 0; v.big.wantShow = 0; };
        g.step(1 / 120, 120);`,
    }),
  ]);
  await b.close();
})();
