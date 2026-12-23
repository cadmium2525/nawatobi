// モデリング用の小道具。頂点カラー+頂点マテリアル(粗さ/金属/発光)で
// どんな形も1つの共有マテリアルで描けるようにし、ドローコールを抑える。
import * as THREE from '../vendor/three.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();

/** ステージごとに変わる共有ユニフォーム */
export const U = {
  rim: { value: new THREE.Color(0.5, 0.6, 0.8) },
  time: { value: 0 },
  beat: { value: 0 }, // 縄の周期に同期した 0→1
  hype: { value: 0 }, // 観客の盛り上がり
};

/**
 * 1パーツを作る。
 * o: p=位置 r=回転 s=拡縮 rough/metal/glow=質感
 */
export function part(geo, color, o = {}) {
  const g = geo.clone();
  const [px, py, pz] = o.p || [0, 0, 0];
  const [rx, ry, rz] = o.r || [0, 0, 0];
  const s = o.s === undefined ? [1, 1, 1] : typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s;
  _m.compose(
    new THREE.Vector3(px, py, pz),
    _q.setFromEuler(_e.set(rx, ry, rz)),
    new THREE.Vector3(...s),
  );
  g.applyMatrix4(_m);
  if (!g.index) {
    const n = g.attributes.position.count;
    g.setIndex(Array.from({ length: n }, (_, i) => i));
  }
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const mat = new Float32Array(n * 3);
  const pos = g.attributes.position;
  const pick = typeof color === 'function' ? color : null;
  if (!pick) _c.set(color);
  for (let i = 0; i < n; i++) {
    if (pick) _c.set(pick(pos.getX(i), pos.getY(i), pos.getZ(i)));
    col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    mat[i * 3] = o.rough ?? 0.55;
    mat[i * 3 + 1] = o.metal ?? 0;
    mat[i * 3 + 2] = o.glow ?? 0;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aMat', new THREE.BufferAttribute(mat, 3));
  return g;
}

export const merge = (parts) => THREE.mergeGeometries(parts, false);

/** 共有のトイ調マテリアル。リムライトとほんのり回り込む光を足している */
export function toyMaterial({ crowd = false, ...params } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...params });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = U.rim;
    sh.uniforms.uBeat = U.beat;
    sh.uniforms.uHype = U.hype;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aMat; varying vec3 vMat;
        ${crowd ? 'attribute vec4 iTint; uniform float uBeat; uniform float uHype;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vMat = aMat;
        ${crowd ? `
        if (aMat.z > 1.5) { vColor.rgb = iTint.rgb; vMat.z = 0.0; }
        float hop = abs(sin(3.14159 * (uBeat + step(0.5, iTint.a) * 0.5)));
        transformed.y += hop * (0.05 + 0.32 * uHype * fract(iTint.a * 7.3));
        if (aMat.z < -0.5) { transformed.y += 0.34 * uHype * step(0.35, fract(iTint.a * 3.7)); vMat.z = 0.0; }` : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMat; uniform vec3 uRim;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vMat.z;')
      .replace('#include <opaque_fragment>', `
        float fres = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        outgoingLight += uRim * fres * (0.55 + 0.45 * normal.y) * (1.0 - 0.6 * vMat.y);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (crowd ? 'toy-crowd' : 'toy');
  return m;
}

export const toy = toyMaterial();

export function toyMesh(parts, { shadow = true, receive = true } = {}) {
  const mesh = new THREE.Mesh(merge(parts), toy);
  mesh.castShadow = shadow;
  mesh.receiveShadow = receive;
  return mesh;
}

// よく使う原型(パーツごとに複製・変形される)
export const G = {
  sphere: new THREE.SphereGeometry(1, 28, 20),
  ball: new THREE.SphereGeometry(1, 16, 12),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 24),
  cone: new THREE.ConeGeometry(1, 1, 20),
  capsule: (r, l) => new THREE.CapsuleGeometry(r, l, 6, 16),
  dome: (theta, phiStart = 0, phiLen = Math.PI * 2) => new THREE.SphereGeometry(1, 32, 18, phiStart, phiLen, 0, theta),
  torus: (r, t, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 10, 36, arc),
  lathe: (pts) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 28),
};

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const backOut = (t) => { const c = 1.9; const x = clamp(t) - 1; return 1 + (c + 1) * x * x * x + c * x * x; };
