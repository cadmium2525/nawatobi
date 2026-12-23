// Sim の状態とイベントを3Dの絵にする。ゲームの判定には一切関与しない。
import * as THREE from '../vendor/three.js';
import { World } from './world.js';
import { Rope, HALF, CRANK, AXIS_Y } from './rope.js';
import { makePlayer, makeNPC, FACE, HIP } from './characters.js';
import { Particles, Rings, BigCount, SP } from './fx.js';
import { Post } from './post.js';
import { ropeAngles, mulberry32 } from './sim.js';
import { damp, lerp, clamp, smooth } from './geo.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PI = Math.PI;
const TAU = PI * 2;
const YAW = 0.8; // 縄の向き。斜めに構えて縦長画面に収め、奥行きも出す

export const FAILS = ['star', 'splat', 'wrap', 'dive'];
/** 失敗の種類ごとの擬音と、いちばん面白い瞬間(秒) */
export const FAIL_INFO = {
  star: { word: 'ズボッ!!', at: 1.72, snap: 2.35 },
  splat: { word: 'ベチャッ!!', at: 0.46, snap: 0.62 },
  wrap: { word: 'ぐるぐるっ!!', at: 0.12, snap: 0.62 },
  dive: { word: 'ズコーッ!!', at: 0.34, snap: 0.6 },
};

export class View {
  constructor(canvas) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }));
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 0.5, 0.1, 400);
    this.post = new Post(r);
    this.buildEnv();
    this.world = new World(this.scene);

    this.stageG = new THREE.Group(); // 縄・持ち手・プレイヤーの座標系
    this.stageG.rotation.y = YAW;
    this.scene.add(this.stageG);
    this.ropeA = new Rope(['#ff2e4d', '#ffffff']);
    this.ropeB = new Rope(['#00c2ff', '#ffe14a']);
    this.stageG.add(this.ropeA.group, this.ropeB.group);
    this.npcL = makeNPC('teacher', 1.24);
    this.npcR = makeNPC('girl', 1.1);
    for (const n of [this.npcL, this.npcR]) { n.stretch = true; this.stageG.add(n.root); }
    this.fx = new Particles(this.scene);
    this.rings = new Rings(this.scene);
    this.big = new BigCount(this.scene);
    this.buildGuide();
    this.buildBlobs();
    this.setSkin('kid');

    this.cam = { az: 0, el: 0.16, d: 7, ty: 1.4, tx: 0, tz: 0, fov: 50, roll: 0 };
    this.mode = 'title';
    this.dbOpen = 0;
    this.shake = 0;
    this.kick = 0;
    this.pulse = 0;
    this.time = 0;
    this.lines = 0;
    this.flash = 0;
    this.fever = 0;
    this.quality = 3;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.onFailWord = null;
    this.onSnap = null;
    this.audio = null;
    this.reset();
  }

  buildEnv() {
    // 反射用の簡易スタジオ(上面と左右のソフトボックス)
    const s = new THREE.Scene();
    const add = (geo, col, k, pos, look = true) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(...pos);
      if (look) m.lookAt(0, 0, 0);
      s.add(m);
    };
    add(new THREE.SphereGeometry(20, 24, 16), '#7fa8d8', 0.55, [0, 0, 0], false);
    add(new THREE.PlaneGeometry(26, 26), '#c89a72', 0.55, [0, -7, 0]);
    add(new THREE.PlaneGeometry(9, 5), '#ffffff', 7, [3, 11, 5]);
    add(new THREE.PlaneGeometry(3, 9), '#fff1dd', 5, [-11, 4, 5]);
    add(new THREE.PlaneGeometry(3, 9), '#dff0ff', 4, [11, 3, -3]);
    add(new THREE.PlaneGeometry(6, 2), '#ffd1f0', 4, [0, 3, -12]);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(s, 0.02).texture;
  }

  buildGuide() {
    const m = new THREE.ShaderMaterial({
      uniforms: { uR: { value: 1 }, uA: { value: 0 }, uHit: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vU; void main(){ vU=(uv*2.-1.)*1.7; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vU; uniform float uR,uA,uHit; void main(){ float r=length(vU);
        float t=smoothstep(.055,.02,abs(r-.42)); float k=smoothstep(.05,.015,abs(r-uR));
        float f=smoothstep(.42,.0,r)*uHit; vec3 c=mix(vec3(1.),vec3(1.6,1.25,.1),uHit); gl_FragColor=vec4(c*(t*.75+k*1.1+f*.9)*uA,1.); }`,
    });
    this.guide = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), m);
    this.guide.rotation.x = -PI / 2;
    this.guide.position.y = 0.03;
    this.guide.renderOrder = 3;
    this.scene.add(this.guide);
  }

  /** 足元の接地影。影マップだけでは浮いて見えるのを防ぐ */
  buildBlobs() {
    const g = new THREE.PlaneGeometry(1, 1);
    this.blobs = [0, 1, 2].map(() => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        uniforms: { uA: { value: 0.5 } }, transparent: true, depthWrite: false,
        vertexShader: 'varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'varying vec2 vU; uniform float uA; void main(){ float r=length(vU); gl_FragColor=vec4(.1,.04,.09,smoothstep(1.,.1,r)*uA); }',
      }));
      m.rotation.x = -PI / 2;
      m.position.y = 0.012;
      m.renderOrder = 1;
      this.stageG.add(m);
      return m;
    });
  }

  updateBlobs() {
    const put = (m, o, size, h) => {
      m.position.x = o.position.x;
      m.position.z = o.position.z;
      const k = clamp(1 - h * 0.75);
      m.scale.setScalar(size * (1.25 - 0.25 * k));
      m.material.uniforms.uA.value = 0.62 * k * (o.visible ? 1 : 0);
    };
    put(this.blobs[0], this.player.root, 0.85, Math.max(0, this.player.root.position.y));
    put(this.blobs[1], this.npcL.root, 1.0, 0);
    put(this.blobs[2], this.npcR.root, 0.9, 0);
  }

  setSkin(id) {
    if (this.skin === id) return;
    this.skin = id;
    if (this.player) this.player.dispose();
    this.player = makePlayer(id);
    this.stageG.add(this.player.root);
  }

  resize(w, h, dpr) {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.post.setSize(Math.round(w * dpr), Math.round(h * dpr));
  }

  setQuality(q) {
    this.quality = q;
    this.post.samples = q >= 3 ? 4 : q === 2 ? 2 : 0;
    this.fx.density = q >= 3 ? 1 : q === 2 ? 0.75 : 0.5;
    const s = q >= 2 ? 1024 : 512;
    const sh = this.world.key.shadow;
    if (sh.mapSize.x !== s) { sh.mapSize.set(s, s); if (sh.map) { sh.map.dispose(); sh.map = null; } }
  }

  // ───────────── 進行 ─────────────
  reset(stage = 0) {
    this.failT = -1;
    this.failReal = 0;
    this.failDone = {};
    this.trick = null;
    this.air = 0;
    this.landT = 9;
    this.jumpT = 9;
    this.combo = 0;
    this.period = 1;
    this.limp = 0;
    this.stageN = stage;
    this.world.set(stage, true);
    this.big.setStage(stage);
    this.big.group.visible = false;
    this.big.value = -1;
    this.player.reset();
    this.ropeA.wrap = 0;
    this.ropeA.open = 1;
    this.fx.clear();
    this.shake = this.kick = this.lines = this.flash = 0;
    this.fireT = 1;
    this.spin0 = 0;
    this.player.setFace(FACE.smile);
    this.npcCheer = 0;
    this.camSwing = 0;
    this.camSwingTo = 0;
  }

  /** タイトルのお手本が一巡したら、朝の校庭へゆっくり戻す */
  toMorning() {
    this.stageN = 0;
    this.combo = 0;
    this.period = 1;
    this.camSwingTo = 0;
    this.world.set(0);
  }

  playerWorld(out = V()) { return this.player.root.getWorldPosition(out); }

  on(e, sim) {
    const { fx, rings } = this;
    const a = this.audio;
    switch (e.type) {
      case 'jump': {
        this.jumpT = 0;
        this.airLen = e.A;
        if (a) a.jump(e.air);
        fx.dust(0, 0, e.air ? 0 : 0.7, this.dustColor());
        // このジャンプがPERFECTになるなら、ごほうびのアクロバット
        const seg = sim.seg;
        const good = Math.abs(sim.airPhase(seg.t1) - 0.5) < 0.17;
        if (e.air) this.trick = 'flip';
        else if (good && this.combo >= 1) {
          const list = e.A > 0.33 ? ['spin', 'star', 'flip', 'tuck', 'split'] : ['star', 'spin', 'split'];
          this.trick = list[(sim.count * 7 + sim.seed) % list.length];
        } else this.trick = null;
        if (e.air) { const p = V(0, sim.heightAt(sim.t) + 0.1, 0); fx.sparks(p.x, p.y, p.z, 16, '#5ff4ff'); rings.fire(0, 0, '#5ff4ff', 1.4, 0.4); }
        break;
      }
      case 'land':
        this.landT = 0;
        if (a) a.land();
        fx.dust(0, 0, 1, this.dustColor());
        this.shake = Math.max(this.shake, 0.05);
        break;
      case 'pass': this.onPass(e, sim); break;
      case 'announce': if (a) a.announce(); this.npcCheer = 0.6; break;
      case 'stage':
        this.stageN = e.stage;
        this.world.set(e.stage);
        this.big.setStage(e.stage);
        this.big.glow = 2.2;
        this.flash = 0.5;
        this.shake = 0.5;
        this.kick = 1;
        this.lines = 1;
        this.camSwingTo = e.stage % 2 ? 0.34 : -0.1;
        if (a) a.stage();
        for (let i = 0; i < 3; i++) rings.fire(0, 0, ['#ffffff', '#ffd400', '#ff5d8f'][i], 3 + i * 1.6, 0.7 + i * 0.2, 1.6, 0.16);
        fx.confetti(0, 0.6, 0, 90, 1.25);
        break;
      case 'miss': this.onMiss(e, sim); break;
      default:
    }
  }

  dustColor() { return this.stageN === 4 ? '#b9a8ff' : this.stageN === 2 ? '#d9a9c9' : this.stageN === 5 ? '#fff0b0' : '#f7e3bf'; }

  onPass(e, sim) {
    const { fx, rings } = this;
    const a = this.audio;
    const y = sim.heightAt(sim.t);
    this.period = e.seg.p;
    this.combo = e.combo;
    this.pulse = 1;
    const perfect = e.verdict === 'perfect';
    if (a) { a.pass(e.seg.dur); a.verdict(e.verdict, e.combo); }
    this.big.set(e.count, perfect ? 1.25 : 0.8);
    this.big.wantShow = this.mode === 'title' ? 0 : 1;
    this.big.glow = Math.max(this.big.glow, perfect ? 0.9 : 0.25);
    this.kick = Math.max(this.kick, perfect ? 0.5 : 0.25);
    const dir = e.seg.dir || 1;
    // 縄が地面をこする火花・砂ぼこり
    fx.dust(0, -0.15 * dir, 0.6, this.dustColor());
    if (perfect) {
      const col = ['#ffd400', '#ff5d8f', '#5ff4ff', '#5dff9b'][e.combo % 4];
      rings.fire(0, 0, col, 1.5 + Math.min(1.6, e.combo * 0.09), 0.45, 1.5);
      fx.stars(0, 0.5 + y, 0.3, 7 + Math.min(12, e.combo), col, 1 + Math.min(0.6, e.combo * 0.04));
      fx.sparks(0, 0.08, 0, 8 + Math.min(18, e.combo * 2), '#ffb02e');
    } else if (e.verdict === 'great') rings.fire(0, 0, '#ffffff', 1.1, 0.35, 0.7);
    else fx.many(4, () => ({ x: (Math.random() - 0.5) * 0.4, y: 1.35, z: 0.3, vx: (Math.random() - 0.5) * 2, vy: 1.6, vz: 0.3, size: 0.09, life: 0.5, color: '#8fd8ff', g: 7, cell: SP.soft }));
    if (e.combo === 10) { this.flash = 0.35; this.lines = 1; fx.confetti(0, 0.6, 0, 60, 1.1); if (a) a.fever(); }
    if (e.count % 10 === 0) {
      fx.confetti(-1.2, 0.3, 0.4, 34, 1.1);
      fx.confetti(1.2, 0.3, 0.4, 34, 1.1);
      this.camSwingTo = this.camSwingTo > 0 ? -0.1 : 0.34;
      if (a) a.cheer(0.7);
      this.npcCheer = 1;
    }
    if (this.stageN === 2 && e.count % 2 === 0) this.launch();
    this.npcCheer = Math.max(this.npcCheer, perfect ? 0.5 : 0);
  }

  launch() {
    const x = (Math.random() - 0.5) * 17;
    const cols = ['#ff4f6d', '#ffd21f', '#5ff4ff', '#5dff9b', '#ff7ad9', '#ffffff'];
    this.fx.firework(x, 9.5 + Math.random() * 8, -24 - Math.random() * 6, cols[(Math.random() * cols.length) | 0], 0.8 + Math.random() * 0.5);
  }

  onMiss(e, sim) {
    const rand = mulberry32(sim.seed ^ 0x5f3a);
    this.failKind = this.forceFail || FAILS[Math.floor(rand() * FAILS.length)];
    this.failT = 0;
    this.failReal = 0;
    this.failDone = {};
    this.failSeg = e.seg;
    this.failY = 0;
    this.trick = null;
    this.flash = 0.6;
    this.shake = 0.7;
    this.lines = 1;
    this.camSwingTo = 0;
    this.combo = 0;
    if (this.audio) { this.audio.tapeStop(); this.audio.hit(); }
    this.fx.sparks(0, 0.12, 0.1, 26, '#ffffff');
    this.fx.stars(0, 0.25, 0.3, 10, '#ffd400', 1.2);
    this.player.setFace(FACE.shock);
    for (const n of [this.npcL, this.npcR]) n.setFace(FACE.shock);
  }

  once(key, fn) { if (!this.failDone[key]) { this.failDone[key] = true; fn(); } }

  // ───────────── 毎フレーム ─────────────
  update(dt, sim) {
    this.time += dt;
    const seg = sim.seg;
    const dead = this.failT >= 0;
    this.pulse *= Math.exp(-dt * 7);
    this.fever = damp(this.fever, !dead && this.combo >= 10 ? 1 : 0, 5, dt);
    this.npcCheer = Math.max(0, this.npcCheer - dt * 1.6);

    if (dead) {
      this.failReal += dt;
      const rate = this.failReal < 0.1 ? 0.05 : this.failT < 0.3 ? 0.42 : 1;
      this.failT += dt * rate;
      this.updateFail(dt * rate, dt, sim);
    } else {
      this.updateRopes(dt, sim, seg);
      this.updatePlayer(dt, sim);
    }
    this.updateNPCs(dt, sim, dead);
    this.updateGuide(dt, sim, dead);
    this.updateBlobs();

    const beat = clamp((sim.t - seg.t0) / seg.dur);
    const hype = dead ? 0 : clamp(0.22 + this.combo * 0.06 + this.stageN * 0.08, 0, 1);
    this.hype = damp(this.hype || 0, hype, 4, dt);
    this.world.update(dt, { beat: dead ? 0 : beat, hype: this.hype, pulse: this.pulse });
    this.ambient(dt);
    this.fx.update(dt);
    this.rings.update(dt);
    this.updateCamera(dt, sim, dead);
    this.big.update(dt, this.camera);
  }

  ropeOpts(seg, omega) {
    const ghost = seg.ghost ? 1 : 0;
    this.ghost = damp(this.ghost || 0, ghost, 12, 1 / 60);
    const base = [0.24, 0.34, 0.6, 0.3, 0.8, 0.3][this.stageN];
    return { trail: (base + this.fever * 0.45) * smooth(3, 13, Math.abs(omega)) * (1 - this.ghost) };
  }

  updateRopes(dt, sim, seg) {
    const [a, b] = ropeAngles(seg, sim.t);
    const e = 0.004;
    const t0 = Math.max(seg.t0, sim.t - e);
    const [a0, b0] = ropeAngles(seg, t0);
    const span = sim.t - t0;
    const wa = span > 1e-5 ? (a - a0) / span : this.wA || 0;
    this.wA = wa;
    this.angA = a;
    const dutch = b !== null;
    const next = sim.segs[1];
    this.dbOpen = damp(this.dbOpen, dutch && !(seg.trickLast && next.kind !== 'dutch') ? 1 : 0, dutch ? 16 : 11, dt);
    this.ropeA.z = 0;
    const opt = this.ropeOpts(seg, wa);
    this.ropeA.uni.uFade.value = 1 - this.ghost * 0.96;
    this.ropeA.mesh.castShadow = this.ghost < 0.5;
    this.ropeA.uni.uRainbow.value = this.fever;
    const glow = [0.05, 0.12, 0.55, 0.2, 0.85, 0.6][this.stageN];
    this.ropeA.uni.uGlow.value = damp(this.ropeA.uni.uGlow.value, glow, 3, dt);
    this.ropeA.trailUni.uCol.value.set(['#ffffff', '#ffd9a8', '#ff6ad0', '#ffd0ea', '#5ff4ff', '#ffe27a'][this.stageN]);
    this.ropeA.update(a, wa, opt);

    this.ropeB.group.visible = this.dbOpen > 0.02;
    if (this.ropeB.group.visible) {
      if (dutch) { this.angB = b; this.wB = span > 1e-5 ? (b - b0) / span : this.wB || 0; } else this.angB += (this.wB || 0) * dt;
      this.ropeB.open = this.dbOpen;
      this.ropeB.uni.uGlow.value = 0.35 + glow;
      this.ropeB.uni.uRainbow.value = this.fever;
      this.ropeB.trailUni.uCol.value.set('#5ff4ff');
      this.ropeB.update(this.angB, this.wB, { trail: (this.stageN === 5 ? 0.3 : 0.5) * this.dbOpen });
    }
  }

  updatePlayer(dt, sim) {
    const p = this.player;
    const q = p.pose;
    const y = sim.heightAt(sim.t);
    const u = sim.airPhase();
    const air = u >= 0;
    this.jumpT += dt;
    this.landT += dt;
    const root = p.root;
    root.position.set(0, y, 0);
    root.rotation.y = -YAW * 0.72;

    // 伸び縮み
    let sq = 1;
    if (air) sq = 1 + 0.2 * Math.exp(-this.jumpT * 11) - 0.03;
    else sq = 1 - 0.26 * Math.exp(-this.landT * 13) * Math.cos(this.landT * 26);
    if (!air && this.landT > 0.15) sq += Math.sin(this.time * 5) * 0.012;
    q.squash = sq;

    let tuck = 0;
    p.spin.rotation.set(0, 0, 0);
    const h = air ? Math.sin(PI * clamp(u)) : 0;
    q.hip.set(0, HIP - (air ? 0 : 0.035), 0);
    const bob = Math.sin(this.time * 6) * 0.015;
    if (air) {
      const e = u * u * (3 - 2 * u);
      const tr = this.trick;
      tuck = tr === 'star' || tr === 'split' ? 0.1 : 0.62;
      if (tr === 'flip') p.spin.rotation.x = -TAU * e;
      else if (tr === 'spin') p.spin.rotation.y = TAU * e * (sim.count % 2 ? 1 : -1);
      else if (tr === 'tuck') p.spin.rotation.z = Math.sin(e * TAU) * 0.35;
      if (tr === 'star') {
        q.handL.set(-0.46, 0.92, 0.05); q.handR.set(0.46, 0.92, 0.05);
        q.footL.set(-0.1 - 0.2 * h, 0.07 + 0.05 * h, 0); q.footR.set(0.1 + 0.2 * h, 0.07 + 0.05 * h, 0);
      } else if (tr === 'split') {
        q.handL.set(-0.44, 0.62, 0.12); q.handR.set(0.44, 0.62, 0.12);
        q.footL.set(-0.1 - 0.23 * h, 0.07 + 0.2 * h, 0.06 * h); q.footR.set(0.1 + 0.23 * h, 0.07 + 0.2 * h, 0.06 * h);
      } else {
        const up = 0.55 + 0.34 * h;
        q.handL.set(-0.4, up, 0.1); q.handR.set(0.4, up, 0.1);
        q.footL.set(-0.1, 0.07 + tuck * 0.26 * h, -0.1 * h); q.footR.set(0.1, 0.07 + tuck * 0.26 * h, 0.02 * h);
      }
      q.footPitch = damp(q.footPitch, 0.5, 14, dt);
      q.lean.x = damp(q.lean.x, tr === 'flip' ? 0.35 : -0.05, 12, dt);
      q.head.x = damp(q.head.x, -0.12, 12, dt);
      q.lean.z = damp(q.lean.z, 0, 12, dt);
    } else {
      const c = Math.exp(-this.landT * 9);
      q.handL.set(-0.34, 0.45 + bob + c * 0.14, 0.12); q.handR.set(0.34, 0.45 + bob + c * 0.14, 0.12);
      q.footL.set(-0.1, 0.07, 0); q.footR.set(0.1, 0.07, 0);
      q.footPitch = 0;
      q.lean.x = damp(q.lean.x, 0.08 + c * 0.2, 16, dt);
      q.lean.z = damp(q.lean.z, Math.sin(this.time * 3) * 0.02, 10, dt);
      q.head.x = damp(q.head.x, 0, 12, dt);
      q.head.z = Math.sin(this.time * 3) * 0.03;
    }
    // 表情
    const face = this.fever > 0.5 ? FACE.star : air ? (this.trick ? FACE.happy : FACE.smile) : this.period < 0.62 && !this.combo ? FACE.effort : FACE.smile;
    p.setFace(face);
    p.blink(dt);
    p.apply();
    if (this.fever > 0.3 && air && Math.random() < dt * 40) {
      this.fx.emit({ x: (Math.random() - 0.5) * 0.5, y: y + 0.3 + Math.random() * 0.8, z: 0, size: 0.12, life: 0.5, color: ['#ffd400', '#ff5d8f', '#5ff4ff'][(Math.random() * 3) | 0], hdr: 2, cell: SP.spark, spin: 3 });
    }
  }

  updateNPCs(dt, sim, dead) {
    const ang = this.angA || 0;
    const tmp = this._tmp || (this._tmp = V());
    const speed = clamp((1 - this.period) / 0.55);
    const laugh = dead && this.failReal > 0.75;
    for (const [n, side, i] of [[this.npcL, -1, 0], [this.npcR, 1, 1]]) {
      const q = n.pose;
      const t = this.time * (laugh ? 11 : 4) + i;
      const face = dead ? (laugh ? FACE.happy : FACE.shock) : this.npcCheer > 0.55 ? FACE.happy : this.fever > 0.5 ? FACE.star : speed > 0.8 ? FACE.dizzy : speed > 0.55 ? FACE.fire : speed > 0.38 ? FACE.effort : FACE.smile;
      n.setFace(face);
      n.blink(dt);
      n.root.position.set(side * (HALF + 0.3), 0, -0.13);
      n.root.rotation.y = i ? -PI * 0.5 + 0.12 : PI * 0.5 - 1.12; // 2人ともカメラに顔を向ける
      const hop = laugh ? Math.abs(Math.sin(t)) * 0.1 : 0;
      const w = Math.cos(ang);
      const work = dead ? 0 : 1;
      q.hip.set(0, HIP - 0.03 + (1 - w) * 0.013 * work + hop, 0);
      q.lean.x = damp(q.lean.x, laugh ? -0.22 + Math.sin(t * 1.3) * 0.12 : 0.05 + Math.sin(ang) * 0.09, 14, dt);
      q.lean.z = damp(q.lean.z, laugh ? 0 : -side * w * 0.04, 14, dt);
      q.head.x = damp(q.head.x, laugh ? -0.25 : 0.05 - w * 0.05, 14, dt);
      q.head.y = damp(q.head.y, side * -0.18, 8, dt);
      q.squash = 1 + (1 - w) * 0.012 * work + this.pulse * -0.03;
      q.footL.set(-0.13, 0.07 + hop, 0.03); q.footR.set(0.13, 0.07 + hop, -0.03);

      const ropeHand = side < 0 ? 'handR' : 'handL';
      const freeHand = side < 0 ? 'handL' : 'handR';
      const fs = side < 0 ? -1 : 1;
      // 縄を握る手: 縄の端の位置をキャラの座標に直して IK
      this.ropeA.hand(side, ang, tmp);
      n.root.updateMatrix();
      this.toBody(n, tmp);
      if (dead) {
        const k = smooth(0.1, 0.5, this.failReal);
        tmp.lerp(V(-fs * 0.3, 0.42, 0.14), k);
      }
      q[ropeHand].copy(tmp);
      q[side < 0 ? 'elbowR' : 'elbowL'].set(-fs * 0.7, -1, -0.3);
      const free = q[freeHand];
      if (dead && !laugh) free.lerp(V(fs * 0.24, 0.86, 0.26), 1 - Math.exp(-dt * 18)); // 口に手を当てる
      else if (laugh) free.lerp(V(fs * 0.1, 0.5, 0.26), 1 - Math.exp(-dt * 14)); // 腹を抱える
      else if (this.dbOpen > 0.05) {
        this.ropeB.hand(side, this.angB || 0, tmp);
        this.toBody(n, tmp);
        free.lerp(tmp, clamp(this.dbOpen * 1.4));
      } else if (this.npcCheer > 0.05) free.lerp(V(fs * 0.36, 0.98 + Math.sin(this.time * 22) * 0.05, 0.1), 1 - Math.exp(-dt * 16));
      else free.lerp(V(fs * 0.25, 0.42, 0.06), 1 - Math.exp(-dt * 10)); // 腰に手
      n.apply();
      // 汗
      if (!dead && speed > 0.42 && Math.random() < dt * speed * 7) {
        n.head.getWorldPosition(tmp);
        this.fx.emit({ x: tmp.x, y: tmp.y + 0.45, z: tmp.z + 0.1, vx: (Math.random() - 0.5) * 2.4, vy: 1.8, vz: Math.random() * 0.8, size: 0.075, life: 0.6, color: '#9fe2ff', hdr: 1.2, g: 8, cell: SP.soft });
      }
    }
  }

  /** stageG 座標 → キャラの body 座標 */
  toBody(n, v) {
    v.sub(n.root.position).applyAxisAngle(V(0, 1, 0), -n.root.rotation.y).divideScalar(n.root.scale.x);
    v.y /= n.pose.squash;
    return v;
  }

  updateGuide(dt, sim, dead) {
    const u = this.guide.material.uniforms;
    const on = !dead && this.guideOn;
    u.uA.value = damp(u.uA.value, on ? 1 : 0, 10, dt);
    this.guide.visible = u.uA.value > 0.02;
    if (!this.guide.visible) return;
    const d = sim.idealTap() - sim.t;
    u.uHit.value = damp(u.uHit.value, Math.abs(d) < 0.07 ? 1 : 0, 22, dt);
    u.uR.value = d > 0 ? 0.42 + d * 2 : 0.42;
  }

  // ───────────── 失敗リアクション ─────────────
  updateFail(dt, real, sim) {
    const t = this.failT;
    const p = this.player;
    const q = p.pose;
    const root = p.root;
    const { fx, audio: a, ropeA } = this;
    const kind = this.failKind;
    const dir = this.failSeg.dir || 1;
    const face = -YAW * 0.72;
    if (this.onSnap && t >= FAIL_INFO[kind].snap) this.once('snap', () => { this.snapNow = true; });
    if (t >= FAIL_INFO[kind].at) this.once('word', () => this.onFailWord && this.onFailWord(FAIL_INFO[kind].word));

    this.dbOpen = damp(this.dbOpen, 0, 14, dt);
    this.ropeB.group.visible = this.dbOpen > 0.02;
    if (this.ropeB.group.visible) { this.ropeB.open = this.dbOpen; this.ropeB.update(this.angB, 0, { trail: 0 }); }
    ropeA.uni.uFade.value = damp(ropeA.uni.uFade.value, 1, 10, dt);
    this.ghost = 0;
    ropeA.uni.uRainbow.value = this.fever;
    // 縄は足に引っかかって少し行きすぎ、力を失う
    const over = 0.34 * dir * Math.exp(-t * 4) * Math.sin(Math.min(1, t * 9) * PI * 0.5);
    this.angA = over;
    this.limp = kind === 'wrap' ? 0 : smooth(0.2, 0.75, t);
    root.rotation.set(0, face, 0);
    p.spin.rotation.set(0, 0, 0);
    q.squash = 1;

    if (kind === 'star') this.failStar(t, dt, root, p, q, fx, a);
    else if (kind === 'splat') this.failSplat(t, dt, root, p, q, fx, a);
    else if (kind === 'wrap') this.failWrap(t, dt, root, p, q, fx, a);
    else this.failDive(t, dt, root, p, q, fx, a);
    ropeA.update(over, 0, { trail: 0, limp: this.limp });
    p.apply();
  }

  flail(q, t, k = 1) {
    const s = Math.sin(t * 34);
    const c = Math.cos(t * 29);
    q.handL.set(-0.42, 0.72 + s * 0.2 * k, 0.12 + c * 0.12); q.handR.set(0.42, 0.72 - s * 0.2 * k, 0.12 - c * 0.12);
    q.footL.set(-0.17, 0.12 + c * 0.1 * k, 0.12 * s); q.footR.set(0.17, 0.12 - c * 0.1 * k, -0.12 * s);
  }

  /** 空へ吹っ飛んで星になり、頭から落ちて地面に刺さる */
  failStar(t, dt, root, p, q, fx, a) {
    if (t < 1.0) {
      const k = Math.max(0, t - 0.1);
      this.once('up', () => a && a.slideUp());
      root.position.set(-0.3 * k, 17 * k ** 1.5, -5 * k * k);
      p.spin.rotation.set(-k * 13, 0, k * 9);
      this.flail(q, t);
      if (Math.random() < dt * 60 && t > 0.1) {
        const w = this.playerWorld();
        fx.emit({ x: w.x, y: w.y + 0.5, z: w.z, size: 0.35, grow: 0.5, life: 0.6, color: '#ffffff', alpha: 0.55, cell: SP.puff });
      }
    } else if (t < 1.5) {
      this.once('twinkle', () => {
        const w = this.playerWorld();
        fx.emit({ x: w.x, y: w.y + 0.5, z: w.z, size: 0.4, grow: 7, life: 0.45, color: '#fff6c0', hdr: 3, cell: SP.spark, spin: 4 });
        fx.emit({ x: w.x, y: w.y + 0.5, z: w.z, size: 2, life: 0.5, color: '#ffffff', hdr: 1.4, add: 1, cell: SP.soft });
        if (a) a.twinkle();
      });
      root.visible = false;
    } else {
      root.visible = true;
      const f = clamp((t - 1.5) / 0.22);
      root.position.set(0.1, lerp(9, -0.52, f * f), 0.35);
      p.spin.rotation.x = PI;
      this.once('down', () => a && a.slideDown());
      if (f >= 1) {
        this.once('stuck', () => {
          if (a) { a.thud(1.2); setTimeout(() => this.failT >= 0 && a.whine(), 500); }
          this.shake = 0.8;
          const w = this.playerWorld();
          fx.dust(w.x, w.z, 2.6, this.dustColor());
          fx.dust(w.x, w.z, 1.6, this.dustColor());
          this.rings.fire(w.x, w.z, '#ffffff', 2.4, 0.5);
        });
      }
      const w = Math.exp(-(t - 1.72) * 1.4) * Math.sin(t * 24) * 0.1;
      q.hip.set(0, HIP, 0);
      q.lean.set(0, 0, 0);
      q.handL.set(-0.2, 0.6, 0); q.handR.set(0.2, 0.6, 0);
      const twitch = Math.sin(t * 3.1) > 0.93 ? 0.05 : 0;
      q.footL.set(-0.24 + w, 0.05 + twitch, 0.03); q.footR.set(0.24 + w, 0.05, -0.03);
      q.footPitch = 0.25;
      p.spin.rotation.z = w;
    }
  }

  /** 画面に激突してずり落ちる */
  failSplat(t, dt, root, p, q, fx, a) {
    const cam = this.camera;
    const HIT = 0.46;
    const from = V(0, 0.1, 0);
    const front = V(0, 0, -(cam.aspect < 0.8 ? 1.95 : 1.5)).applyQuaternion(cam.quaternion).add(cam.position);
    const down = V(0, -1, 0).applyQuaternion(cam.quaternion);
    if (t < 2.3) {
      const k = clamp((t - 0.06) / (HIT - 0.06));
      const slide = t > HIT + 0.35 ? ((t - HIT - 0.35) ** 2) * 1.3 : 0;
      const target = front.clone().addScaledVector(down, 1.02 + slide);
      this.stageG.worldToLocal(target);
      root.position.lerpVectors(from, target, k * k);
      root.position.y += Math.sin(k * PI) * 0.7;
      // カメラの正面を向かせる
      const e = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ');
      root.rotation.set(0, e.y - YAW, 0);
      p.spin.rotation.set(k < 1 ? -k * TAU * 2 : e.x, 0, k < 1 ? k * 1.5 : Math.sin(slide * 5) * 0.12);
      if (k < 1) this.flail(q, t);
      else {
        this.once('splat', () => {
          if (a) a.splat();
          this.shake = 1.1;
          this.flash = 0.45;
          this.post.u.uCrack.value = 1;
          if (this.onSplat) this.onSplat(true);
          p.setFace(FACE.effort);
        });
        if (t > HIT + 0.35) this.once('squeak', () => a && a.squeak());
        const j = Math.exp(-(t - HIT) * 9) * Math.cos((t - HIT) * 30);
        q.squash = 1 + 0.12 * j;
        p.spin.scale.z = 0.55 - 0.2 * j; // ガラスに押しつけられて平たくなる
        q.handL.set(-0.36, 0.72, 0.24); q.handR.set(0.36, 0.64, 0.24);
        q.footL.set(-0.24, 0.12, 0.1); q.footR.set(0.24, 0.05, 0.1);
        q.hip.set(0, HIP, 0);
      }
    } else {
      this.once('drop', () => { if (this.onSplat) this.onSplat(false); if (a) a.thud(0.7); this.shake = 0.4; fx.dust(0, 0.3, 1.8, this.dustColor()); });
      root.position.set(0, 0.0, 0.35);
      p.spin.scale.z = 1;
      this.lieBack(t - 2.3, p, q);
    }
  }

  /** 大の字で寝転がって目を回す */
  lieBack(t, p, q) {
    const b = Math.exp(-t * 6) * Math.abs(Math.cos(t * 13)) * 0.3;
    p.setFace(FACE.dizzy);
    p.spin.rotation.x = -PI / 2 + 0.12;
    p.root.position.y = -0.42 + b;
    p.root.position.z = 0.5;
    q.handL.set(-0.44, 0.78, -0.08); q.handR.set(0.44, 0.78, -0.08);
    q.footL.set(-0.22, 0.05, 0); q.footR.set(0.22, 0.05, 0);
    q.head.x = 0.5;
    q.footPitch = 0.4;
    this.dizzyStars();
  }

  dizzyStars() {
    const h = this.player.head.localToWorld(V(0, 0.75, 0));
    for (let i = 0; i < 3; i++) {
      const a = this.time * 5 + (i * TAU) / 3;
      this.fx.emit({ x: h.x + Math.cos(a) * 0.34, y: h.y + 0.12 + Math.sin(a * 2) * 0.03, z: h.z + Math.sin(a) * 0.34, size: 0.13, life: 0.06, color: '#ffd400', hdr: 1.4, cell: SP.star, rot: a });
    }
  }

  /** 縄でぐるぐる巻きになって倒れ、いも虫になる */
  failWrap(t, dt, root, p, q, fx, a) {
    const w = smooth(0.05, 0.5, t);
    this.ropeA.wrap = w;
    if (t > 0.05) this.once('wrap', () => a && a.wrap());
    const fall = smooth(0.95, 1.22, t);
    root.position.y = 0.25 * Math.sin(clamp(t / 0.5) * PI);
    if (t < 0.95) p.spin.rotation.y = smooth(0.05, 0.9, t) * TAU * 3;
    else p.setFace(FACE.dizzy);
    if (t > 0.3 && t < 0.95) p.setFace(FACE.effort);
    q.handL.set(-0.19, 0.4, 0.05); q.handR.set(0.19, 0.4, 0.05);
    q.footL.set(-0.05, 0.07, 0); q.footR.set(0.05, 0.07, 0);
    q.hip.set(0, HIP, 0);
    const sway = t < 0.95 ? Math.sin(t * 16) * 0.1 : 0;
    p.spin.rotation.z = -fall * (PI / 2) + sway;
    root.position.y += -0.4 * fall;
    root.position.x = 0.1 * fall;
    root.position.z = 0.25 * fall;
    if (fall >= 1) {
      this.once('fall', () => { if (a) a.thud(0.9); this.shake = 0.4; const g = this.playerWorld(); fx.dust(g.x, g.z, 2, this.dustColor()); });
      const wig = Math.abs(Math.sin((t - 1.22) * 5));
      q.lean.z = Math.sin((t - 1.22) * 10) * 0.16;
      root.position.y += wig * 0.05;
      this.dizzyStars();
    }
    // 巻き付く中心を体に合わせる
    p.root.updateMatrixWorld(true);
    const c = p.hips.localToWorld(V(0, 0.16, 0));
    this.stageG.worldToLocal(c);
    this.ropeA.wrapCenter.copy(c);
  }

  /** 顔面からすべり込む */
  failDive(t, dt, root, p, q, fx, a) {
    const f = smooth(0.06, 0.36, t);
    const slide = 1 - Math.exp(-Math.max(0, t - 0.3) * 4.2);
    root.position.set(0, 0.32 * Math.sin(f * PI) - 0.33 * f, 0.35 * f + 0.55 * slide);
    root.position.applyAxisAngle(V(0, 1, 0), face0());
    p.spin.rotation.x = f * (PI / 2 + 0.14);
    q.hip.set(0, HIP, 0);
    q.lean.x = -0.42 * f;
    q.head.x = -0.35 * f;
    if (t < 0.34) this.flail(q, t);
    else {
      this.once('land', () => { if (a) { a.thud(1); a.squeak(); } this.shake = 0.7; });
      p.setFace(FACE.dizzy);
      q.handL.set(-0.3, 0.98, 0.1); q.handR.set(0.3, 0.98, 0.1);
      const tw = Math.exp(-(t - 0.34) * 1.2) * Math.sin(t * 22) * 0.07;
      q.footL.set(-0.13, 0.12 + tw, -0.16); q.footR.set(0.13, 0.12 - tw, -0.1);
      q.footPitch = 0.6;
      if (slide < 0.93 && Math.random() < 0.8) { const w = this.playerWorld(); fx.dust(w.x, w.z + 0.45, 0.5, this.dustColor()); }
      if (t > 1.0) this.dizzyStars();
    }
  }

  // ───────────── 環境エフェクト ─────────────
  ambient(dt) {
    const fx = this.fx;
    const s = this.stageN;
    if (s <= 1 && Math.random() < dt * 5) fx.petals(1);
    if (s === 2) {
      this.fireT -= dt;
      if (this.fireT < 0) { this.fireT = 1.1 + Math.random() * 1.2; this.launch(); }
      if (Math.random() < dt * 5) fx.emit({ x: (Math.random() - 0.5) * 7, y: 0.3 + Math.random() * 1.5, z: -3 + Math.random() * 5, vy: 0.25, size: 0.07, life: 2.4, color: '#ffe27a', hdr: 2.6, add: 1, cell: SP.soft, flutter: 1.4 });
    }
    if (this.world.liftoff) { // 離陸中は風と瓦礫が下へ流れる
      this.shake = Math.max(this.shake, 0.12);
      if (Math.random() < dt * 60) { const a = Math.random() * TAU; const r = 3 + Math.random() * 6; fx.emit({ x: Math.cos(a) * r, y: 9, z: Math.sin(a) * r - 1, vy: -26, size: 0.05, life: 0.6, color: '#ffffff', hdr: 1.2, add: 1, cell: SP.soft, stretch: 0.7, alpha: 0.7 }); }
      if (Math.random() < dt * 26) { const a = Math.random() * TAU; fx.emit({ x: Math.cos(a) * 5.1, y: -0.1, z: Math.sin(a) * 5.1, vx: Math.cos(a) * 1.5, vy: -4, vz: Math.sin(a) * 1.5, size: 0.4, grow: 0.8, life: 0.8, color: '#e8c9a0', alpha: 0.5, cell: SP.puff }); }
    }
    if (s === 4 && Math.random() < dt * 1.6) {
      const x = -12 + Math.random() * 24;
      fx.emit({ x, y: 12 + Math.random() * 6, z: -22, vx: -13, vy: -7, size: 0.16, life: 1, color: '#dff4ff', hdr: 4, add: 1, cell: SP.soft, stretch: 0.55 });
    }
    if (s === 5 && Math.random() < dt * 26) {
      fx.emit({ x: (Math.random() - 0.5) * 8, y: 6.5, z: -4 + Math.random() * 6, vy: -1.4, size: 0.13, life: 4, color: ['#ffd400', '#ffffff', '#ff9ad0'][(Math.random() * 3) | 0], hdr: 1.6, cell: SP.star, spin: 2, flutter: 1 });
    }
  }

  // ───────────── カメラ ─────────────
  updateCamera(dt, sim, dead) {
    const c = this.cam;
    const cam = this.camera;
    const aspect = this.camera.aspect;
    const tall = aspect < 0.8;
    const t = this.time;
    const speed = clamp((1 - this.period) / 0.55);
    this.camSwing = damp(this.camSwing, this.camSwingTo, 1.1, dt);
    let az = Math.sin(t * 0.33) * 0.07 + this.camSwing;
    let el = 0.13 + Math.sin(t * 0.27) * 0.02;
    let fov = tall ? 48 : 40;
    let ty = tall ? 1.62 : 1.75;
    let half = 1.52;
    let tx = -0.13;
    let tz = 0;
    let k = 3.2;
    if (this.mode === 'title') {
      ty = tall ? 1.45 : 1.5;
      az = Math.sin(t * 0.25) * 0.16;
      el = 0.1;
      if (this.showcase) { half = 1.05; ty = tall ? 0.45 : 0.8; k = 6; } // キャラ選択中は主役に寄る
    }
    if (this.mode === 'replay' && !dead) { az = 0.35 + Math.sin(t * 0.5) * 0.4; el = 0.1; half = 1.4; }
    if (this.world.lift > 0.1 && !dead) { half += 0.12; el += 0.03; }
    if (dead) {
      k = 7;
      tx = 0;
      const f = this.failT;
      az = this.failKind === 'dive' ? 0.18 : 0.02;
      if (this.failKind === 'star') {
        if (f < 1.45) { ty = 1.6 + Math.min(12.5, this.player.root.position.y * 0.82); half = 2.5; el = -0.12; k = 9; } else { half = 1.15; ty = 0.72; el = 0.1; k = 12; }
      } else if (this.failKind === 'splat') {
        if (f < 2.3) { half = 1.5; ty = 1.4; } else { half = 1.15; ty = 0.85; el = 0.36; }
      } else if (this.failKind === 'wrap') { half = f < 0.95 ? 0.95 : 1.1; ty = f < 0.95 ? 1.02 : 0.72; el = 0.14; } else { half = 1.12; ty = 0.7; el = 0.2; tz = 0.35; }
      if (this.mode === 'result') {
        half *= 1.12;
        az += Math.sin(t * 0.4) * 0.22;
        // 結果カードに隠れないよう、被写体を画面の上側へ
        ty -= tall ? 0.95 : 0.2;
        if (aspect > 1.2) tx = 1.1;
      }
    }
    // 縦長でも横長でも、持ち手2人が収まる距離をとる
    const tan = Math.tan((fov * PI) / 360);
    const d = Math.max(half / (tan * aspect), (half * 1.55) / tan) + 0.35;
    c.az = damp(c.az, az, k, dt);
    c.el = damp(c.el, el, k, dt);
    c.d = damp(c.d, d, k, dt);
    c.tx = damp(c.tx, tx, k, dt);
    c.ty = damp(c.ty, ty, k, dt);
    c.tz = damp(c.tz, tz, k, dt);
    c.fov = damp(c.fov, fov, k, dt);

    this.kick *= Math.exp(-dt * 8);
    this.shake *= Math.exp(-dt * 6);
    const amp = this.reduced ? 0.15 : 1;
    const sh = this.shake * this.shake * 0.35 * amp + (dead ? 0 : speed * 0.004);
    cam.position.set(c.tx + Math.sin(c.az) * Math.cos(c.el) * c.d, c.ty + Math.sin(c.el) * c.d, c.tz + Math.cos(c.az) * Math.cos(c.el) * c.d);
    if (cam.position.y < 0.25) cam.position.y = 0.25;
    cam.position.x += (Math.random() - 0.5) * sh;
    cam.position.y += (Math.random() - 0.5) * sh;
    cam.lookAt(c.tx, c.ty, c.tz);
    cam.rotateZ((Math.sin(t * 0.6) * 0.012 + (Math.random() - 0.5) * sh * 0.25) * amp - this.camSwing * 0.05);
    cam.fov = c.fov - this.kick * 2.6 * amp + this.fever * 3;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    // 数字は画面上部の空に固定サイズで見えるように置く
    const bg = this.big;
    const depth = c.d + 1.7;
    const hh = Math.tan((cam.fov * PI) / 360) * depth;
    const hw = hh * aspect;
    bg.base = Math.min(hw * 0.84, hh * 0.4);
    const up = tall ? 0.53 : 0.56;
    bg.group.position.set(0, hh * up, -depth).applyQuaternion(cam.quaternion).add(cam.position);
    if (dead && this.mode !== 'replay') bg.wantShow = this.mode === 'result' ? 0 : 1;

    // 後処理
    const u = this.post.u;
    this.lines = Math.max(0, this.lines - dt * (dead ? 0.8 : 1.6));
    this.flash = Math.max(0, this.flash - dt * 3.2);
    u.uTime.value = t;
    u.uBloom.value = this.world.now.bloom;
    u.uSat.value = this.world.now.sat;
    u.uLines.value = (Math.min(0.85, this.lines) + this.fever * 0.16 + (dead ? 0 : smooth(0.55, 1, speed) * 0.13)) * (this.reduced ? 0.3 : 1);
    u.uBlur.value = (this.kick * 0.045 + (dead && this.failT < 0.25 ? 0.09 : 0) + (this.world.liftoff ? 0.04 : 0)) * amp;
    u.uCA.value = (this.kick * 0.004 + (dead && this.failT < 0.3 ? 0.014 : 0) + this.fever * 0.0015) * amp;
    u.uFlash.value.w = this.flash * (this.reduced ? 0.3 : 0.8);
    const v = V(0, 0.7, 0).project(cam);
    u.uCenter.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
  }

  /** プレイヤーの頭上の画面座標(0〜1) */
  headScreen() {
    const v = V(0, 2.12, 0).project(this.camera);
    return [v.x * 0.5 + 0.5, 0.5 - v.y * 0.5];
  }

  /**
   * 遊んでいる間に縄が通る範囲の、画面上の上端と下端(0〜1)。文字をこの外に置いて縄を隠さないために使う。
   * カメラは揺れたり寄ったりするので、動く幅の端どうしで一番広い値をとる。
   */
  ropeSpan() {
    const { aspect } = this.camera;
    const tall = aspect < 0.8;
    const cam = this.camera.clone();
    const p = V();
    let top = 1;
    let bottom = 0;
    for (const half of [1.52, 1.64]) for (const az of [-0.17, 0.12, 0.41]) for (const el of half > 1.6 ? [0.14, 0.18] : [0.11, 0.15]) {
      const fov = tall ? 48 : 40;
      const tan = Math.tan((fov * PI) / 360);
      const d = Math.max(half / (tan * aspect), (half * 1.55) / tan) + 0.35;
      const ty = tall ? 1.62 : 1.75;
      cam.position.set(-0.13 + Math.sin(az) * Math.cos(el) * d, ty + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
      cam.lookAt(-0.13, ty, 0);
      cam.fov = fov - 1.5;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      for (let i = 1; i < 12; i++) for (let j = 0; j < 24; j++) {
        const r = CRANK + 0.8 * Math.sin((PI * i) / 12) ** 0.72;
        const a = (j / 24) * TAU;
        p.set(HALF * (i / 6 - 1), Math.max(0, AXIS_Y - Math.cos(a) * r), -Math.sin(a) * r).project(cam);
        const y = 0.5 - p.y * 0.5;
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    return [top, bottom];
  }

  /** 転んだプレイヤーの画面座標(0〜1)。シェア画像の切り抜きに使う */
  subjectScreen() {
    const v = this.player.hips.getWorldPosition(V());
    if (this.failKind === 'star') v.y = Math.max(v.y, 0.4);
    v.project(this.camera);
    return [clamp(v.x * 0.5 + 0.5), clamp(0.5 - v.y * 0.5)];
  }

  /** 普段は隠れている物も一度描いて、シェーダーのコンパイルを済ませておく */
  warmup() {
    const hidden = [];
    this.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    this.fx.emit({ size: 0.01, life: 0.01 });
    this.post.render(this.scene, this.camera);
    for (const o of hidden) o.visible = false;
  }

  render() {
    this.post.render(this.scene, this.camera);
    if (this.snapNow) {
      this.snapNow = false;
      if (this.onSnap) this.onSnap(this.canvas);
    }
  }
}

function face0() { return -YAW * 0.72; }
