// 縄。たわみと遅れのあるチューブ + 通った跡に残る光の軌跡。
import * as THREE from '../vendor/three.js';
import { U, clamp } from './geo.js';

const N = 64; // 長さ方向の分割
const R = 8; // 断面の分割
export const CRANK = 0.17; // 手が描く円の半径
export const HALF = 1.42; // 中心から持ち手までの距離
export const AXIS_Y = 0.98; // 回転軸の高さ

const shape = (s) => Math.sin(Math.PI * s) ** 0.72;

export class Rope {
  constructor(hue) {
    this.group = new THREE.Group();
    this.z = 0; // 軸の前後位置(ダブルダッチで少しずらす)
    this.sag = AXIS_Y - CRANK - 0.035;
    this.open = 1;
    this.wrap = 0;
    this.wrapCenter = new THREE.Vector3();
    this.pos = new Float32Array((N + 1) * R * 3);
    this.nor = new Float32Array((N + 1) * R * 3);
    const sAttr = new Float32Array((N + 1) * R);
    const idx = [];
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j < R; j++) {
        sAttr[i * R + j] = i / N;
        if (i < N) {
          const a = i * R + j;
          const b = i * R + ((j + 1) % R);
          idx.push(a, a + R, b, b, a + R, b + R);
        }
      }
    }
    const g = (this.geo = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aS', new THREE.BufferAttribute(sAttr, 1));
    g.setIndex(idx);
    this.uni = {
      uA: { value: new THREE.Color(hue[0]) }, uB: { value: new THREE.Color(hue[1]) },
      uGlow: { value: 0 }, uRainbow: { value: 0 }, uFade: { value: 1 }, uTime: U.time,
    };
    const m = (this.mat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0, transparent: true }));
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aS; varying float vS;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=aS;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vS; uniform vec3 uA,uB; uniform float uGlow,uRainbow,uFade,uTime;
          vec3 hue(float h){ return clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.); }`)
        .replace('#include <color_fragment>', `
          float st=step(.5,fract(vS*17.));
          vec3 rc=mix(uA,uB,st);
          rc=mix(rc,hue(vS*1.5-uTime*.9),uRainbow);
          diffuseColor.rgb=rc; diffuseColor.a=uFade;`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += rc*(uGlow+uRainbow*1.1);');
    };
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);

    // 軌跡: 角度を少しずつ戻しながら縄を並べた帯
    const TN = 40;
    const TK = 14;
    const tg = new THREE.PlaneGeometry(1, 1, TN, TK);
    this.trailUni = {
      uAng: { value: 0 }, uSweep: { value: 0 }, uLag: { value: 0 }, uSag: { value: 0 }, uCol: { value: new THREE.Color(1, 1, 1) },
      uPow: { value: 0.5 }, uRainbow: this.uni.uRainbow, uTime: U.time, uZ: { value: 0 }, uHalf: { value: HALF },
    };
    this.trail = new THREE.Mesh(tg, new THREE.ShaderMaterial({
      uniforms: this.trailUni, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uAng,uSweep,uLag,uSag,uZ,uHalf; varying vec2 vU;
        void main(){ float s=position.x+.5; float k=position.y+.5; vU=vec2(s,k);
          float sh=pow(max(sin(3.14159*s),0.),.72); float th=uAng-uSweep*k-uLag*sin(3.14159*s);
          float r=${CRANK.toFixed(3)}+uSag*sh;
          vec3 p=vec3(mix(-uHalf,uHalf,s),${AXIS_Y.toFixed(3)}-cos(th)*r,-sin(th)*r+uZ); p.y=max(p.y,.03);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader: `uniform vec3 uCol; uniform float uPow,uRainbow,uTime; varying vec2 vU;
        vec3 hue(float h){ return clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.); }
        void main(){ float a=pow(1.-vU.y,2.2)*smoothstep(0.,.16,vU.x)*smoothstep(1.,.84,vU.x);
          vec3 c=mix(uCol,hue(vU.x*1.5-uTime*.9+vU.y*.25)*1.3,uRainbow); gl_FragColor=vec4(c*a*uPow,1.); }`,
    }));
    this.trail.frustumCulled = false;
    this.group.add(this.trail);
    this._v = Array.from({ length: N + 1 }, () => new THREE.Vector3());
    this._d = Array.from({ length: N + 1 }, () => new THREE.Vector3());
  }

  /** 角度 ang のときの手の位置(縄ローカル座標) */
  hand(side, ang, out) {
    return out.set(side * HALF, AXIS_Y - Math.cos(ang) * CRANK, -Math.sin(ang) * CRANK + this.z);
  }

  update(ang, omega, { trail = 0.5, limp = 0 } = {}) {
    const lag = clamp(omega * 0.03, -0.42, 0.42);
    const sag = this.sag * this.open;
    const P = this._v;
    const D = this._d;
    const c = this.wrapCenter;
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      const sh = shape(s);
      const th = ang - lag * Math.sin(Math.PI * s);
      const r = CRANK + sag * sh;
      const p = P[i];
      p.set(-HALF + 2 * HALF * s, AXIS_Y - Math.cos(th) * r, -Math.sin(th) * r + this.z);
      if (limp) { // 力が抜けて地面に落ちる
        const floor = 0.03 + (1 - sh) ** 2 * (AXIS_Y - 0.25);
        p.y += (floor - p.y) * limp;
        p.z += (Math.sin(s * 9) * 0.12 * sh - p.z) * limp;
      }
      if (this.wrap > 0) { // 体にぐるぐる巻き
        const w = this.wrap;
        const q = clamp((s - 0.27) / 0.46);
        const a = q * Math.PI * 2 * 5 + 0.4;
        const near = clamp(1 - Math.abs(s - 0.5) / 0.5) ** 0.5;
        const hx = c.x + Math.cos(a) * 0.285;
        const hz = c.z + Math.sin(a) * 0.265;
        const hy = c.y + (q - 0.5) * 0.55;
        const k = w * (s > 0.27 && s < 0.73 ? 1 : near * 0.85);
        p.x += (hx - p.x) * k;
        p.y += (hy - p.y) * k;
        p.z += (hz - p.z) * k;
      }
      if (p.y < 0.03) p.y = 0.03;
      D[i].set(0, Math.sin(th), -Math.cos(th));
    }
    const t = this._t || (this._t = new THREE.Vector3());
    const n = this._n || (this._n = new THREE.Vector3());
    const b = this._b || (this._b = new THREE.Vector3());
    const rad = 0.026;
    for (let i = 0; i <= N; i++) {
      t.subVectors(P[Math.min(N, i + 1)], P[Math.max(0, i - 1)]).normalize();
      n.copy(D[i]).addScaledVector(t, -D[i].dot(t)).normalize();
      b.crossVectors(t, n);
      for (let j = 0; j < R; j++) {
        const a = (j / R) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const o = (i * R + j) * 3;
        for (const [k, ax] of ['x', 'y', 'z'].entries()) {
          const nn = n[ax] * ca + b[ax] * sa;
          this.nor[o + k] = nn;
          this.pos[o + k] = P[i][ax] + nn * rad;
        }
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;

    const u = this.trailUni;
    u.uAng.value = ang;
    u.uLag.value = lag;
    u.uSag.value = sag;
    u.uZ.value = this.z;
    u.uSweep.value = clamp(omega * 0.11, -2.3, 2.3);
    u.uPow.value = trail;
    this.trail.visible = trail > 0.01 && this.wrap === 0 && !limp;
  }
}
