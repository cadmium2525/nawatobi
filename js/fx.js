// エフェクト: パーティクル / 衝撃波リング / 風船の数字
import * as THREE from '../vendor/three.js';
import { canvasTexture, U, backOut, clamp } from './geo.js';

export const SP = { soft: 0, star: 1, puff: 2, square: 3, petal: 4, spark: 5, ring: 6, note: 7 };
const PI = Math.PI;
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));

function atlas() {
  return canvasTexture(512, 256, (x) => {
    const cell = (i, fn) => { x.save(); x.translate((i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 64); fn(); x.restore(); };
    const star = (r1, r2, n, rot = -PI / 2) => {
      x.beginPath();
      for (let k = 0; k < n * 2; k++) { const r = k % 2 ? r2 : r1; const a = rot + (k * PI) / n; x[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
      x.closePath();
    };
    x.fillStyle = '#fff';
    cell(0, () => { const g = x.createRadialGradient(0, 0, 0, 0, 0, 60); g.addColorStop(0, '#fff'); g.addColorStop(0.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(-62, -62, 124, 124); });
    cell(1, () => { x.lineJoin = 'round'; x.lineWidth = 14; x.strokeStyle = '#fff'; star(46, 21, 5); x.fill(); x.stroke(); });
    cell(2, () => { for (const [a, b, r] of [[0, 4, 36], [-24, 8, 26], [24, 8, 26], [-10, -16, 28], [14, -14, 24]]) { const g = x.createRadialGradient(a, b, r * 0.3, a, b, r); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.arc(a, b, r, 0, PI * 2); x.fill(); } });
    cell(3, () => { x.fillRect(-34, -50, 68, 100); });
    cell(4, () => { x.beginPath(); x.moveTo(0, 50); x.bezierCurveTo(-52, 18, -34, -42, -10, -48); x.lineTo(0, -36); x.lineTo(10, -48); x.bezierCurveTo(34, -42, 52, 18, 0, 50); x.fill(); });
    cell(5, () => { star(60, 9, 4); x.fill(); });
    cell(6, () => { x.lineWidth = 9; x.strokeStyle = '#fff'; x.beginPath(); x.arc(0, 0, 48, 0, PI * 2); x.stroke(); });
    cell(7, () => { x.beginPath(); x.ellipse(-14, 34, 22, 16, -0.4, 0, PI * 2); x.fill(); x.fillRect(3, -46, 9, 80); x.beginPath(); x.moveTo(3, -46); x.quadraticCurveTo(36, -34, 34, 2); x.quadraticCurveTo(26, -20, 3, -22); x.fill(); });
  });
}

const MAX = 1300;

export class Particles {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index;
    g.setAttribute('position', q.attributes.position);
    g.setAttribute('uv', q.attributes.uv);
    this.a = new Float32Array(MAX * 4); // xyz + size
    this.c = new Float32Array(MAX * 4); // rgb + alpha
    this.d = new Float32Array(MAX * 4); // rot, cell, additive, stretch(速度方向)
    this.v = new Float32Array(MAX * 3);
    for (const [k, arr] of [['iA', this.a], ['iC', this.c], ['iD', this.d]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(arr, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iV', new THREE.InstancedBufferAttribute(this.v, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.list = [];
    this.pool = Array.from({ length: MAX }, () => ({}));
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: atlas() } }, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 iA,iC,iD; attribute vec3 iV; varying vec2 vU; varying vec4 vC; varying float vAdd;
        void main(){ vec4 mv=viewMatrix*vec4(iA.xyz,1.); vec2 p=position.xy; float r=iD.x;
          if(iD.w>0.){ vec3 vv=mat3(viewMatrix)*iV; float l=length(vv.xy); r=atan(vv.y,vv.x)-1.5708; p.y*=1.+l*iD.w; p.x*=.55; }
          float flip=iD.w<0.?cos(iD.x*2.7):1.; p.x*=flip;
          float c=cos(r),s=sin(r); p=vec2(p.x*c-p.y*s,p.x*s+p.y*c)*iA.w; mv.xy+=p;
          gl_Position=projectionMatrix*mv; vC=iC*vec4(vec3(iD.w<0.?.72+.28*abs(flip):1.),1.); vAdd=iD.z;
          vU=(uv+vec2(mod(iD.y,4.),1.-floor(iD.y/4.)))/vec2(4.,2.); }`,
      fragmentShader: `uniform sampler2D map; varying vec2 vU; varying vec4 vC; varying float vAdd;
        void main(){ float a=texture2D(map,vU).a*vC.a; if(a<.004) discard; gl_FragColor=vec4(vC.rgb*a,a*(1.-vAdd)); }`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
    this._c = new THREE.Color();
    this.density = 1;
  }

  /** o: x,y,z, vx,vy,vz, size, grow, life, color, hdr, alpha, cell, add, g(重力), drag, rot, spin, stretch, flutter */
  emit(o) {
    if (this.list.length >= MAX) return null;
    const p = this.pool.pop();
    this._c.set(o.color ?? '#ffffff').multiplyScalar(o.hdr ?? 1);
    Object.assign(p, {
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0.1, grow: 0, life: 1, alpha: 1, cell: 0, add: 0, g: 0, drag: 0, rot: rnd(6.28), spin: 0, stretch: 0, flutter: 0, trail: null, floor: false, delay: 0,
    }, o, { t: 0, r: this._c.r, gg: this._c.g, b: this._c.b });
    this.list.push(p);
    return p;
  }

  update(dt) {
    let n = 0;
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.t += dt;
      if (p.t >= p.life) { L[i] = L[L.length - 1]; L.pop(); this.pool.push(p); continue; }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy = p.vy * k - p.g * dt; p.vz *= k;
      if (p.flutter) { p.vx += Math.sin(p.t * 5 + p.rot) * p.flutter * dt; p.vz += Math.cos(p.t * 4.1 + p.rot) * p.flutter * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.floor && p.y < 0.03) { p.y = 0.03; p.vx *= 0.8; p.vz *= 0.8; p.vy = 0; p.spin *= 0.9; }
      p.rot += p.spin * dt;
      p.size = Math.max(0, p.size + p.grow * dt);
      if (p.trail) p.trail(p, dt);
    }
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      if (p.delay > 0) continue;
      const u = p.t / p.life;
      const fade = Math.min(1, p.t * 18) * (1 - u * u * u);
      const o = n * 4;
      this.a[o] = p.x; this.a[o + 1] = p.y; this.a[o + 2] = p.z; this.a[o + 3] = p.size;
      this.c[o] = p.r; this.c[o + 1] = p.gg; this.c[o + 2] = p.b; this.c[o + 3] = p.alpha * fade;
      this.d[o] = p.rot; this.d[o + 1] = p.cell; this.d[o + 2] = p.add; this.d[o + 3] = p.stretch;
      this.v[n * 3] = p.vx; this.v[n * 3 + 1] = p.vy; this.v[n * 3 + 2] = p.vz;
      n++;
    }
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    for (const k of ['iA', 'iC', 'iD', 'iV']) this.geo.attributes[k].needsUpdate = true;
  }

  clear() {
    while (this.list.length) this.pool.push(this.list.pop());
  }

  many(n, fn) {
    const m = Math.round(n * this.density);
    for (let i = 0; i < m; i++) this.emit(fn(i, m));
  }

  // ───── 定番エフェクト ─────
  dust(x, z, power = 1, color = '#f3dcb4') {
    this.many(7 * power, (i, m) => {
      const a = (i / m) * PI * 2 + rnd(0.5);
      const v = rnd(0.7, 1.5) * power;
      return { x: x + Math.cos(a) * 0.12, y: 0.06, z: z + Math.sin(a) * 0.12, vx: Math.cos(a) * v, vy: rnd(0.2, 0.7), vz: Math.sin(a) * v, size: rnd(0.12, 0.22), grow: 0.45, life: rnd(0.3, 0.55), color, alpha: 0.6, cell: SP.puff, drag: 4, spin: rnd(-2, 2) };
    });
  }

  confetti(x, y, z, n = 60, power = 1) {
    const cols = ['#ff2e63', '#ffd400', '#2ee6ff', '#5dff9b', '#ff8a2a', '#b98cff', '#ffffff'];
    this.many(n, () => {
      const a = rnd(PI * 2);
      const v = rnd(1.2, 4.2) * power;
      return { x, y, z, vx: Math.cos(a) * v, vy: rnd(2.5, 6.2) * power, vz: Math.sin(a) * v * 0.7, size: rnd(0.07, 0.13), life: rnd(1.4, 2.6), color: cols[(Math.random() * cols.length) | 0], hdr: 1.15, cell: SP.square, g: 5.2, drag: 1.7, spin: rnd(-9, 9), stretch: -1, flutter: 7, floor: true };
    });
  }

  stars(x, y, z, n, color, power = 1) {
    this.many(n, (i, m) => {
      const a = (i / m) * PI * 2 + rnd(0.4);
      const v = rnd(1.6, 3.4) * power;
      return { x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8 + 0.8, vz: rnd(-1, 1), size: rnd(0.1, 0.2), grow: -0.18, life: rnd(0.4, 0.75), color, hdr: 1.7, cell: i % 3 ? SP.star : SP.spark, drag: 3, g: 2, spin: rnd(-6, 6) };
    });
  }

  sparks(x, y, z, n, color, power = 1) {
    this.many(n, () => {
      const a = rnd(PI * 2);
      const e = rnd(-0.2, 1.2);
      const v = rnd(2, 5.5) * power;
      return { x, y, z, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v, vz: Math.sin(a) * Math.cos(e) * v, size: rnd(0.035, 0.06), life: rnd(0.25, 0.55), color, hdr: 3.2, cell: SP.soft, add: 1, drag: 2.4, g: 6, stretch: 0.8 };
    });
  }

  /** 打ち上げ花火 */
  firework(x, y, z, color, size = 1) {
    const c2 = ['#ffffff', '#ffd400', '#ff5d8f', '#5ff4ff'][(Math.random() * 4) | 0];
    this.emit({ x, y, z, size: 5 * size, life: 0.35, color, hdr: 2, add: 1, cell: SP.soft, alpha: 0.55 });
    this.many(62, (i, m) => {
      const inner = i % 3 === 0;
      const t = i * 2.39996;
      const u = 1 - (2 * (i + 0.5)) / m;
      const s = Math.sqrt(1 - u * u);
      const v = (inner ? 4.6 : 8.6) * size;
      return { x, y, z, vx: Math.cos(t) * s * v, vy: u * v, vz: Math.sin(t) * s * v, size: 0.34 * size, grow: -0.1, life: rnd(1.1, 1.6), color: inner ? c2 : color, hdr: 3, add: 1, cell: SP.soft, drag: 1.9, g: 1.5, stretch: 0.28 };
    });
  }

  petals(n, spread = 9) {
    this.many(n, () => ({ x: rnd(-spread, spread), y: rnd(2.5, 6), z: rnd(-8, 3), vx: rnd(-0.9, -0.3), vy: rnd(-0.6, -0.3), vz: rnd(-0.1, 0.4), size: rnd(0.07, 0.12), life: rnd(5, 8), color: Math.random() < 0.5 ? '#ffc4da' : '#ff9fc4', cell: SP.petal, spin: rnd(-2, 2), stretch: -1, flutter: 1.1, floor: true }));
  }
}

/** 地面を広がる光の輪 */
export class Rings {
  constructor(scene, n = 7) {
    this.items = Array.from({ length: n }, () => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: { uC: { value: new THREE.Color() }, uT: { value: 1 }, uW: { value: 0.1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'varying vec2 vU; uniform vec3 uC; uniform float uT,uW; void main(){ float r=length(vU); float e=1.-uT; float a=smoothstep(uW,0.,abs(r-.86))+smoothstep(.86,.2,r)*step(r,.86)*0.; a+=smoothstep(.45,1.,r/.86)*step(r,.86)*.28; gl_FragColor=vec4(uC*a*e*e,1.); }',
      }));
      m.rotation.x = -PI / 2;
      m.visible = false;
      scene.add(m);
      return { m, t: 1, life: 1, r: 1 };
    });
    this.i = 0;
  }

  fire(x, z, color, r = 1.5, life = 0.5, hdr = 1.4, width = 0.12) {
    const it = this.items[this.i++ % this.items.length];
    it.t = 0; it.life = life; it.r = r;
    it.m.position.set(x, 0.02 + (this.i % 5) * 0.003, z);
    it.m.material.uniforms.uC.value.set(color).multiplyScalar(hdr);
    it.m.material.uniforms.uW.value = width;
    it.m.visible = true;
  }

  update(dt) {
    for (const it of this.items) {
      if (!it.m.visible) continue;
      it.t += dt / it.life;
      if (it.t >= 1) { it.m.visible = false; continue; }
      it.m.scale.setScalar(Math.max(0.01, it.r * (1 - (1 - it.t) ** 3)));
      it.m.material.uniforms.uT.value = it.t;
    }
  }
}

// ───────────── 風船の数字 ─────────────
// 数字の中心線だけを定義し、太いチューブにしてぷっくりさせる。
const arc = (cx, cy, rx, ry, a0, a1, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
const DIGITS = {
  0: [{ closed: true, pts: arc(0.3, 0.5, 0.24, 0.42, 0, PI * 2 * (23 / 24), 23) }],
  1: [{ pts: [[0.13, 0.74], [0.24, 0.82], [0.33, 0.92], [0.34, 0.8], [0.34, 0.5], [0.34, 0.08]] }],
  2: [{ pts: [...arc(0.3, 0.68, 0.22, 0.24, PI * 0.92, -PI * 0.12, 9), [0.42, 0.42], [0.24, 0.22], [0.09, 0.08], [0.24, 0.08], [0.4, 0.08], [0.54, 0.08]] }],
  3: [{ pts: [...arc(0.28, 0.71, 0.21, 0.21, PI * 0.82, -PI * 0.4, 9), [0.28, 0.52], ...arc(0.28, 0.28, 0.24, 0.23, PI * 0.4, -PI * 0.84, 10)] }],
  4: [{ pts: [[0.36, 0.92], [0.24, 0.68], [0.12, 0.46], [0.05, 0.31], [0.2, 0.3], [0.4, 0.3], [0.57, 0.3]] }, { pts: [[0.42, 0.56], [0.42, 0.34], [0.42, 0.08]] }],
  5: [{ pts: [[0.5, 0.91], [0.34, 0.91], [0.16, 0.91], [0.13, 0.75], [0.1, 0.56], [0.22, 0.6], ...arc(0.28, 0.34, 0.24, 0.27, PI * 0.42, -PI * 0.82, 11)] }],
  6: [{ pts: [[0.44, 0.92], [0.26, 0.78], [0.13, 0.58], ...arc(0.3, 0.32, 0.23, 0.25, PI * 0.96, PI * 2.93, 18)] }],
  7: [{ pts: [[0.07, 0.91], [0.22, 0.91], [0.38, 0.91], [0.53, 0.91], [0.45, 0.68], [0.34, 0.4], [0.25, 0.08]] }],
  8: [{ closed: true, pts: arc(0.3, 0.72, 0.19, 0.2, 0, PI * 2 * (15 / 16), 15) }, { closed: true, pts: arc(0.3, 0.29, 0.23, 0.22, 0, PI * 2 * (15 / 16), 15) }],
  9: [{ pts: [[0.16, 0.08], [0.34, 0.22], [0.47, 0.42], ...arc(0.3, 0.68, 0.23, 0.25, -PI * 0.04, PI * 1.93, 18)] }],
};

const TUBE = 0.118;

function digitGeo(d) {
  const geos = [];
  for (const { pts, closed } of DIGITS[d]) {
    const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x - 0.3, y - 0.5, 0)), !!closed, 'centripetal');
    geos.push(new THREE.TubeGeometry(c, closed ? 60 : 64, TUBE, 18, !!closed));
    if (!closed) {
      for (const p of [pts[0], pts[pts.length - 1]]) geos.push(new THREE.SphereGeometry(TUBE, 18, 14).translate(p[0] - 0.3, p[1] - 0.5, 0));
    }
  }
  for (const g of geos) g.deleteAttribute('uv');
  return THREE.mergeGeometries(geos);
}

const BALLOON = [ // ステージごとの風船の色 [下, 上]
  ['#ff1f57', '#ff7aa0'], ['#ff5a00', '#ffc83a'], ['#ff2bd6', '#5ff4ff'], ['#ff9d00', '#fff27a'], ['#2ee6ff', '#a56bff'], ['#ffb200', '#fff2a0'],
];

export class BigCount {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.geos = Array.from({ length: 10 }, (_, d) => digitGeo(d));
    this.uni = { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uGlow: { value: 0 }, uTime: U.time, uRb: { value: 0 } };
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0.45, envMapIntensity: 1.7 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ=position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vQ; uniform vec3 uA,uB; uniform float uGlow,uTime,uRb;')
        .replace('#include <color_fragment>', `vec3 bc=mix(uA,uB,smoothstep(-.6,.6,vQ.y));
          vec3 rb=.55+.45*cos(6.283*(vQ.y*.7+vQ.x*.4-uTime*.6+vec3(0.,.33,.67))); bc=mix(bc,rb,uRb); diffuseColor.rgb=bc;`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += bc*(.1+uGlow);');
    };
    this.slots = Array.from({ length: 4 }, () => {
      const m = new THREE.Mesh(this.geos[0], mat);
      m.castShadow = false;
      m.visible = false;
      this.group.add(m);
      return { m, d: -1, pop: 9 };
    });
    this.value = -1;
    this.pop = 9;
    this.glow = 0;
    this.scale = 1;
    this.show = 0;
    this.wantShow = 0;
    this.setStage(0);
  }

  setStage(s) { this.uni.uRb.value = s === 5 ? 1 : 0; this.uni.uA.value.set(BALLOON[s][0]); this.uni.uB.value.set(BALLOON[s][1]); }

  set(v, punch = 1) {
    if (v === this.value) return;
    this.value = v;
    const str = String(v);
    this.slots.forEach((s, i) => {
      const d = i < str.length ? +str[i] : -1;
      s.m.visible = d >= 0;
      if (d >= 0 && d !== s.d) { s.m.geometry = this.geos[d]; s.pop = 0; }
      s.d = d;
    });
    const w = 0.7;
    this.slots.forEach((s, i) => { s.x = (i - (str.length - 1) / 2) * w; });
    this.scale = str.length > 2 ? 0.76 : 1;
    this.pop = 0;
    this.punch = punch;
  }

  update(dt, camera) {
    this.pop += dt;
    this.show += (this.wantShow - this.show) * (1 - Math.exp(-dt * 9));
    this.glow *= Math.exp(-dt * 5);
    this.uni.uGlow.value = this.glow;
    const g = this.group;
    g.visible = this.show > 0.01 && this.value >= 0;
    g.quaternion.copy(camera.quaternion);
    const k = Math.exp(-this.pop * 9) * Math.cos(this.pop * 24) * 0.28 * (this.punch || 1);
    g.scale.setScalar((this.base || 1.5) * this.scale * this.show * (1 + k));
    const t = U.time.value;
    this.slots.forEach((s, i) => {
      if (!s.m.visible) return;
      s.pop += dt;
      const p = backOut(clamp(s.pop / 0.22));
      s.m.scale.set(0.55 + 0.45 * p, 0.3 + 0.7 * p, 1);
      s.m.position.set(s.x, Math.sin(t * 2.1 + i * 1.4) * 0.035, 0);
      s.m.rotation.set(0, Math.sin(t * 1.3 + i) * 0.16, Math.sin(t * 1.7 + i * 2) * 0.05);
    });
  }
}
