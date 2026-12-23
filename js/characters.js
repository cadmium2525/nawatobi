// キャラクター。ソフビ人形風のパーツ + 2関節IKの手足 + 表情テクスチャ。
import * as THREE from '../vendor/three.js';
import { G, part, toyMesh, canvasTexture, damp } from './geo.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PI = Math.PI;

export const FACE = { smile: 0, blink: 1, happy: 2, effort: 3, shock: 4, dizzy: 5, fire: 6, star: 7 };

const HIP = 0.35;
const L1 = 0.165; // 腿・上腕
const L2 = 0.165;
const PIVOT = 0.62; // 宙返りの回転中心

/** 角の丸い箱 */
function roundBox(w, h, d, r, seg = 6) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const v = V();
  const c = V();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(
      THREE.MathUtils.clamp(v.x, -w / 2 + r, w / 2 - r),
      THREE.MathUtils.clamp(v.y, -h / 2 + r, h / 2 - r),
      THREE.MathUtils.clamp(v.z, -d / 2 + r, d / 2 - r),
    );
    v.sub(c).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r);
  }
  return g;
}

// ───────────── 表情 ─────────────
const CW = 420;
const CH = 320;

function drawFace(x, i, st) {
  const ox = (i % 4) * CW;
  const oy = Math.floor(i / 4) * CH;
  const cx = ox + CW / 2;
  const cy = oy + CH * 0.47;
  const ex = 78 * (st.wide || 1);
  const ink = st.ink || '#21142e';
  x.save();
  x.beginPath();
  x.rect(ox, oy, CW, CH);
  x.clip();
  x.lineCap = x.lineJoin = 'round';

  // ほっぺ
  if (st.cheek !== null) {
    for (const s of [-1, 1]) {
      const gx = cx + s * (ex + 42);
      const g = x.createRadialGradient(gx, cy + 50, 2, gx, cy + 50, 32);
      g.addColorStop(0, st.cheek || 'rgba(255,92,110,.62)');
      g.addColorStop(1, 'rgba(255,92,110,0)');
      x.fillStyle = g;
      x.fillRect(gx - 34, cy + 16, 68, 68);
    }
  }
  const stroke = (w, c = ink) => { x.lineWidth = w; x.strokeStyle = c; x.stroke(); };
  const line = (pts, w, c) => {
    x.beginPath();
    pts.forEach(([a, b], k) => (k ? x.lineTo(cx + a, cy + b) : x.moveTo(cx + a, cy + b)));
    stroke(w, c);
  };
  const oval = (px, py, rx, ry, c) => {
    x.beginPath();
    x.ellipse(cx + px, cy + py, rx, ry, 0, 0, PI * 2);
    x.fillStyle = c;
    x.fill();
  };
  const eye = (s, k = 1) => {
    if (st.led) { oval(s * ex, 0, 24, 36 * k, st.led); return; }
    oval(s * ex, 0, 31, 46 * k, ink);
    const g = x.createLinearGradient(0, cy, 0, cy + 38);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, st.iris || '#a5542f');
    x.beginPath();
    x.ellipse(cx + s * ex, cy + 11, 23, 31 * k, 0, 0, PI * 2);
    x.fillStyle = g;
    x.fill();
    oval(s * ex + 10, -18 * k, 12, 14 * k, '#fff');
    oval(s * ex - 11, 17, 6, 7, 'rgba(255,255,255,.85)');
  };
  const brow = (tilt, up = 0) => {
    if (st.led) return;
    const w = st.brow || 7;
    for (const s of [-1, 1]) line([[s * (ex - 24), -64 - up + tilt], [s * (ex + 24), -64 - up - tilt]], w);
  };
  const mouthFill = '#8c1d35';
  const openMouth = (w, h, y = 48) => {
    const trace = () => {
      x.beginPath();
      x.moveTo(cx - w, cy + y);
      x.quadraticCurveTo(cx, cy + y + 8, cx + w, cy + y);
      x.quadraticCurveTo(cx + w * 0.9, cy + y + h, cx, cy + y + h);
      x.quadraticCurveTo(cx - w * 0.9, cy + y + h, cx - w, cy + y);
      x.closePath();
    };
    trace();
    x.fillStyle = st.led || mouthFill;
    x.fill();
    if (st.led) return;
    x.save();
    x.clip();
    oval(0, y + h, w * 0.62, h * 0.42, '#ff7d8c');
    x.restore();
    trace();
    stroke(5);
  };
  const smileMouth = () => {
    x.beginPath();
    if (st.cat) {
      x.arc(cx - 14, cy + 48, 14, 0.1, PI * 0.95);
      x.moveTo(cx + 28, cy + 48);
      x.arc(cx + 14, cy + 48, 14, 0.05, PI * 0.95);
    } else x.arc(cx, cy + 36, 24, 0.25, PI - 0.25);
    stroke(7, st.led || ink);
  };
  if (st.cat) oval(0, 34, 11, 8, '#ff6f8e');

  switch (i) {
    case FACE.smile: brow(4); eye(-1); eye(1); smileMouth(); break;
    case FACE.blink:
      brow(4);
      for (const s of [-1, 1]) line([[s * ex - 24, 4], [s * ex, 10], [s * ex + 24, 4]], 9, st.led);
      smileMouth();
      break;
    case FACE.happy:
      brow(6, 8);
      for (const s of [-1, 1]) line([[s * ex - 27, 12], [s * ex, -18], [s * ex + 27, 12]], 12, st.led);
      openMouth(34, 44, 38);
      break;
    case FACE.effort:
      brow(-9, -6);
      for (const s of [-1, 1]) line([[s * (ex + 25), -22], [s * (ex - 20), 0], [s * (ex + 25), 22]], 12, st.led);
      line([[-26, 58], [-13, 48], [0, 58], [13, 48], [26, 58]], 8, st.led);
      break;
    case FACE.shock:
      brow(10, 16);
      for (const s of [-1, 1]) {
        oval(s * ex, -4, 40, 46, st.led || '#fff');
        x.beginPath();
        x.ellipse(cx + s * ex, cy - 4, 40, 46, 0, 0, PI * 2);
        stroke(6);
        oval(s * ex, -4, 9, 11, ink);
      }
      oval(0, 74, 26, 36, st.led || mouthFill);
      break;
    case FACE.dizzy:
      brow(12, 6);
      for (const s of [-1, 1]) {
        x.beginPath();
        for (let a = 0; a < PI * 5.2; a += 0.2) {
          const r = 3 + a * 2.2;
          x[a ? 'lineTo' : 'moveTo'](cx + s * ex + Math.cos(a * s) * r, cy + Math.sin(a) * r);
        }
        stroke(7, st.led);
      }
      x.beginPath();
      x.moveTo(cx - 34, cy + 60);
      x.bezierCurveTo(cx - 16, cy + 42, cx + 6, cy + 80, cx + 34, cy + 56);
      stroke(8, st.led);
      break;
    case FACE.fire:
      brow(-14, -2);
      for (const s of [-1, 1]) {
        const px = cx + s * ex;
        const g = x.createLinearGradient(0, cy - 44, 0, cy + 36);
        g.addColorStop(0, '#ff2b2b');
        g.addColorStop(0.6, '#ff8a00');
        g.addColorStop(1, '#ffe14a');
        x.beginPath();
        x.moveTo(px, cy + 38);
        x.bezierCurveTo(px - 44, cy + 34, px - 34, cy - 10, px - 18, cy - 22);
        x.quadraticCurveTo(px - 14, cy - 6, px - 6, cy - 10);
        x.quadraticCurveTo(px - 8, cy - 34, px + 8, cy - 50);
        x.quadraticCurveTo(px + 6, cy - 24, px + 20, cy - 16);
        x.quadraticCurveTo(px + 24, cy - 24, px + 22, cy - 32);
        x.bezierCurveTo(px + 46, cy - 4, px + 40, cy + 34, px, cy + 38);
        x.fillStyle = g;
        x.fill();
        stroke(5);
      }
      openMouth(40, 38, 46);
      break;
    case FACE.star:
      brow(8, 12);
      for (const s of [-1, 1]) {
        x.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = -PI / 2 + (k * PI) / 5;
          const r = k % 2 ? 17 : 40;
          x[k ? 'lineTo' : 'moveTo'](cx + s * ex + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
        x.closePath();
        x.fillStyle = '#ffd21f';
        x.fill();
        stroke(6);
      }
      openMouth(42, 52, 40);
      break;
    default:
  }
  if (st.extra) st.extra(x, cx, cy, line, oval);
  x.restore();
}

function makeFace(style, c, r, s) {
  const tex = canvasTexture(CW * 4, CH * 2, (x) => { for (let i = 0; i < 8; i++) drawFace(x, i, style); });
  tex.repeat.set(0.25, 0.5);
  const geo = style.flat
    ? new THREE.PlaneGeometry(...style.flat)
    : new THREE.SphereGeometry(r * 1.008, 30, 20, PI / 2 - 0.95, 1.9, 0.94, 1.42);
  const mat = new THREE.MeshStandardMaterial({
    map: tex, transparent: true, roughness: style.gloss ?? 0.35, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false,
    emissive: style.led ? 0xffffff : 0x000000, emissiveMap: style.led ? tex : null, emissiveIntensity: 1.6,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...c);
  if (!style.flat) m.scale.set(...s);
  m.receiveShadow = false;
  m.renderOrder = 1;
  return m;
}

// ───────────── パーツ定義 ─────────────
const HC = [0, 0.3, 0]; // 頭の中心(首元が原点)
const HR = 0.345;
const HS = [1, 0.93, 0.95];
const headS = (k) => HS.map((v) => v * HR * k);

const torsoShape = [[0, -0.02], [0.13, -0.02], [0.175, 0.03], [0.185, 0.11], [0.172, 0.22], [0.15, 0.32], [0.11, 0.385], [0.06, 0.41], [0, 0.415]];
const shortsShape = [[0, -0.09], [0.13, -0.09], [0.186, -0.04], [0.196, 0.03], [0.192, 0.09], [0.18, 0.1], [0, 0.1]];

function clothed(o) {
  const skin = { rough: 0.5 };
  const cloth = { rough: 0.78 };
  const sleeve = o.longSleeve ? o.shirt : null;
  return {
    torso: [
      part(G.lathe(torsoShape), o.shirt, cloth),
      part(G.lathe(shortsShape), o.shorts, cloth),
      part(G.torus(0.082, 0.02), o.collar || o.shirt, { ...cloth, p: [0, 0.375, 0], r: [PI / 2, 0, 0] }),
      ...(o.torso || []),
    ],
    head: [
      part(G.sphere, o.skin, { ...skin, p: HC, s: headS(1) }),
      part(G.ball, o.skin, { ...skin, p: [-0.342, 0.27, -0.01], s: [0.055, 0.08, 0.06] }),
      part(G.ball, o.skin, { ...skin, p: [0.342, 0.27, -0.01], s: [0.055, 0.08, 0.06] }),
      ...(o.nose === false ? [] : [part(G.ball, o.skin, { ...skin, p: [0, 0.262, 0.325], s: [0.026, 0.021, 0.024] })]),
      ...(o.head || []),
    ],
    upperArm: [
      part(G.capsule(0.052, L1), o.skin, { ...skin, p: [0, -L1 / 2, 0] }),
      part(G.capsule(0.07, sleeve ? L1 : 0.05), o.shirt, { ...cloth, p: [0, sleeve ? -L1 / 2 : -0.03, 0] }),
      ...(o.stripe ? [part(G.capsule(0.02, L1 * 0.9), o.stripe, { ...cloth, p: [0, -L1 / 2, -0.055] })] : []),
    ],
    lowerArm: [
      part(G.capsule(sleeve ? 0.066 : 0.05, L2 * (sleeve ? 0.8 : 1)), sleeve || o.skin, { ...(sleeve ? cloth : skin), p: [0, -L2 * (sleeve ? 0.4 : 0.5), 0] }),
      part(G.sphere, o.hand || o.skin, { ...skin, p: [0, -L2 - 0.035, 0], s: [0.075, 0.08, 0.075] }),
      part(G.ball, o.hand || o.skin, { ...skin, p: [0.05, -L2 - 0.01, 0.045], s: [0.028, 0.04, 0.03] }),
    ],
    thigh: [
      part(G.capsule(0.068, L1), o.longPants ? o.shorts : o.skin, { ...(o.longPants ? cloth : skin), p: [0, -L1 / 2, 0] }),
      ...(o.longPants ? [] : [part(G.cyl, o.shorts, { ...cloth, p: [0, -0.035, 0], s: [0.098, 0.13, 0.098] })]),
    ],
    shin: [
      part(G.capsule(0.06, L2 * 0.9), o.longPants ? o.shorts : o.skin, { ...(o.longPants ? cloth : skin), p: [0, -L2 / 2, 0] }),
      ...(o.longPants ? [] : [part(G.capsule(0.064, 0.05), o.sock || '#ffffff', { ...cloth, p: [0, -L2 + 0.03, 0] })]),
    ],
    foot: [
      part(G.sphere, o.shoe, { rough: 0.4, p: [0, -0.005, 0.045], s: [0.082, 0.066, 0.125] }),
      part(G.sphere, o.sole || '#ffffff', { rough: 0.5, p: [0, -0.042, 0.045], s: [0.088, 0.03, 0.132] }),
      part(G.ball, o.toe || '#ffffff', { rough: 0.4, p: [0, 0.004, 0.128], s: [0.06, 0.042, 0.05] }),
    ],
    faceAt: { c: HC, r: HR, s: HS },
  };
}

/** 後頭部から頭頂を覆う髪 */
const hairCap = (color, k = 1.055, tilt = -0.62, theta = 1.78) =>
  part(G.dome(theta), color, { rough: 0.45, p: HC, r: [tilt, 0, 0], s: headS(k) });

const SKIN_TONE = '#ffc9a0';

const SKIN_DEFS = {
  kid() {
    const cap = '#f0232f';
    const bangs = [-0.2, -0.1, 0.02, 0.13, 0.22].map((x, i) =>
      part(G.ball, '#2b1a17', { rough: 0.45, p: [x, 0.455 - Math.abs(x) * 0.25, 0.265 - Math.abs(x) * 0.25], r: [0.4, 0, x * 1.6], s: [0.066, 0.085 + (i % 2) * 0.02, 0.05] }));
    return {
      ...clothed({
        skin: SKIN_TONE, shirt: '#ffffff', collar: '#1f4fd8', shorts: '#1f3fae', shoe: '#ff3b4e', sock: '#ffffff',
        head: [
          hairCap('#2b1a17', 1.04),
          ...bangs,
          part(G.dome(1.32), cap, { rough: 0.7, p: [0, 0.36, -0.02], r: [-0.24, 0, 0], s: [0.372, 0.36, 0.365] }),
          part(G.sphere, cap, { rough: 0.7, p: [0, 0.492, 0.3], r: [0.02, 0, 0], s: [0.235, 0.024, 0.17] }),
          part(G.ball, '#ffffff', { rough: 0.6, p: [0, 0.716, -0.105], s: 0.034 }),
        ],
      }),
      face: { iris: '#a5542f' },
      bib: true,
    };
  },
  cat() {
    const fur = '#ff9a34';
    const cream = '#fff1dc';
    const f = { rough: 0.85 };
    const base = clothed({ skin: fur, shirt: fur, shorts: fur, shoe: cream, sole: cream, toe: cream, sock: cream, hand: cream, nose: false });
    base.torso.push(
      part(G.sphere, cream, { ...f, p: [0, 0.15, 0.075], s: [0.125, 0.17, 0.12] }),
      part(G.torus(0.105, 0.024), '#e8223a', { rough: 0.5, p: [0, 0.36, 0], r: [PI / 2, 0, 0] }),
      part(G.sphere, '#ffd400', { rough: 0.2, metal: 1, p: [0, 0.325, 0.125], s: 0.042 }),
    );
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      base.torso.push(part(G.ball, i % 3 === 2 ? '#d96a12' : fur, { ...f, p: [Math.sin(t * 3.4) * 0.12, 0.02 + t * 0.44, -0.2 - Math.sin(t * 2.6) * 0.17], s: 0.052 - t * 0.012 }));
    }
    for (const s of [-1, 1]) {
      base.head.push(
        part(G.cone, fur, { ...f, p: [s * 0.215, 0.6, -0.02], r: [0, 0, -s * 0.42], s: [0.125, 0.24, 0.09] }),
        part(G.cone, '#ffb3bd', { ...f, p: [s * 0.212, 0.588, 0.03], r: [0.1, 0, -s * 0.42], s: [0.075, 0.16, 0.05] }),
        part(G.sphere, cream, { ...f, p: [s * 0.062, 0.218, 0.27], s: [0.095, 0.07, 0.075] }),
      );
      for (const k of [-1, 0, 1]) {
        base.head.push(part(G.cyl, '#ffffff', { ...f, p: [s * 0.29, 0.225 + k * 0.03, 0.24], r: [0, -s * 0.5, PI / 2 + s * k * 0.16], s: [0.0045, 0.2, 0.0045] }));
      }
    }
    for (const k of [-1, 0, 1]) base.head.push(part(G.capsule(0.022, 0.1), '#d96a12', { ...f, p: [k * 0.085, 0.585 - Math.abs(k) * 0.02, 0.135], r: [-0.85, 0, -k * 0.1] }));
    return { ...base, face: { iris: '#4fa83a', cat: true, brow: 5 } };
  },
  ninja() {
    const navy = '#232a5c';
    const red = '#ff2947';
    const h = { rough: 0.8, p: HC, s: headS(1.05) };
    const base = clothed({
      skin: SKIN_TONE, shirt: navy, shorts: navy, longSleeve: true, longPants: true, shoe: '#1a1f45', sole: '#c9a26a', toe: '#1a1f45', hand: navy, nose: false, collar: red,
      torso: [
        part(G.lathe([[0.19, 0.06], [0.2, 0.08], [0.2, 0.125], [0.187, 0.14]]), red, { rough: 0.7 }),
        part(G.capsule(0.014, 0.52), '#3a3f55', { rough: 0.3, metal: 0.8, p: [0.02, 0.27, -0.2], r: [0, 0, 0.75] }),
        part(G.capsule(0.022, 0.15), '#8c1d35', { rough: 0.6, p: [-0.22, 0.47, -0.2], r: [0, 0, 0.75] }),
        part(G.torus(0.11, 0.05), red, { rough: 0.8, p: [0, 0.37, 0], r: [PI / 2, 0, 0] }),
      ],
      head: [
        part(new THREE.SphereGeometry(1, 32, 14, 0, PI * 2, 0, 1.17), navy, h),
        part(new THREE.SphereGeometry(1, 32, 14, 0, PI * 2, 1.86, PI - 1.86), navy, h),
        part(new THREE.SphereGeometry(1, 24, 8, PI * 0.94, PI * 1.12, 1.15, 0.73), navy, h),
        part(G.torus(0.336, 0.034), red, { rough: 0.7, p: [0, 0.445, -0.01], r: [PI / 2 + 0.06, 0, 0], s: [1, 0.97, 1.5] }),
        part(G.sphere, '#dfe6ff', { rough: 0.2, metal: 1, p: [0, 0.452, 0.312], r: [-0.3, 0, 0], s: [0.105, 0.042, 0.03] }),
      ],
    });
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) base.head.push(part(G.sphere, red, { rough: 0.7, p: [s * (0.03 + i * 0.028), 0.42 - i * 0.034 + (s > 0 ? 0.02 : 0), -0.36 - i * 0.05], r: [0.5, 0, 0], s: [0.034, 0.024, 0.05] }));
    return { ...base, face: { iris: '#37508f', brow: 11 } };
  },
  robot() {
    const w = '#e9f1fb';
    const teal = '#16b8c9';
    const dark = '#26304a';
    const m = { rough: 0.28, metal: 0.45 };
    const joint = { rough: 0.35, metal: 0.9 };
    return {
      torso: [
        part(roundBox(0.36, 0.38, 0.3, 0.09), w, { ...m, p: [0, 0.19, 0] }),
        part(roundBox(0.3, 0.1, 0.26, 0.05), dark, { ...joint, p: [0, -0.03, 0] }),
        part(roundBox(0.2, 0.13, 0.04, 0.018), dark, { ...m, p: [0, 0.23, 0.145] }),
        part(G.ball, '#ff4460', { glow: 1.4, p: [-0.055, 0.23, 0.165], s: 0.022 }),
        part(G.ball, '#ffd400', { glow: 1.4, p: [0, 0.23, 0.165], s: 0.022 }),
        part(G.ball, '#3dff9e', { glow: 1.4, p: [0.055, 0.23, 0.165], s: 0.022 }),
        part(G.cyl, dark, { ...joint, p: [0, 0.4, 0], s: [0.07, 0.08, 0.07] }),
      ],
      head: [
        part(roundBox(0.68, 0.54, 0.56, 0.16, 10), w, { ...m, p: [0, 0.3, 0] }),
        part(roundBox(0.56, 0.39, 0.06, 0.028, 8), '#101a33', { rough: 0.15, metal: 0.3, p: [0, 0.3, 0.262] }),
        part(G.cyl, teal, { ...m, p: [-0.355, 0.3, 0], r: [0, 0, PI / 2], s: [0.11, 0.07, 0.11] }),
        part(G.cyl, teal, { ...m, p: [0.355, 0.3, 0], r: [0, 0, PI / 2], s: [0.11, 0.07, 0.11] }),
        part(G.cyl, dark, { ...joint, p: [0, 0.64, 0], s: [0.012, 0.16, 0.012] }),
        part(G.sphere, '#ff4460', { glow: 1.8, p: [0, 0.74, 0], s: 0.05 }),
        part(roundBox(0.24, 0.06, 0.4, 0.028), teal, { ...m, p: [0, 0.57, 0] }),
      ],
      upperArm: [part(G.capsule(0.04, L1), dark, { ...joint, p: [0, -L1 / 2, 0] }), part(G.sphere, teal, { ...m, s: 0.082 })],
      lowerArm: [part(G.capsule(0.066, L2 * 0.7), w, { ...m, p: [0, -L2 / 2, 0] }), part(G.sphere, teal, { ...m, p: [0, -L2 - 0.03, 0], s: 0.078 })],
      thigh: [part(G.capsule(0.045, L1), dark, { ...joint, p: [0, -L1 / 2, 0] })],
      shin: [part(G.capsule(0.07, L2 * 0.6), w, { ...m, p: [0, -L2 / 2, 0] })],
      foot: [part(roundBox(0.17, 0.1, 0.25, 0.045), teal, { ...m, p: [0, -0.018, 0.04] })],
      faceAt: { c: [0, 0.3, 0.2945] },
      face: { led: '#5ff4ff', flat: [0.54, 0.41], cheek: null },
    };
  },
  astro() {
    const w = '#f7f8ff';
    const org = '#ff7a1a';
    const base = clothed({
      skin: SKIN_TONE, shirt: w, shorts: w, longSleeve: true, longPants: true, shoe: '#d6dcec', sole: org, toe: '#d6dcec', hand: org, collar: org,
      head: [hairCap('#6b3a1e', 1.04), ...[-0.18, -0.06, 0.07, 0.19].map((x) => part(G.ball, '#6b3a1e', { rough: 0.45, p: [x, 0.5 - Math.abs(x) * 0.3, 0.25 - Math.abs(x) * 0.2], r: [0.5, 0, x * 2], s: [0.075, 0.08, 0.05] }))],
      torso: [
        part(roundBox(0.32, 0.36, 0.16, 0.05), '#c7cfe3', { rough: 0.4, p: [0, 0.2, -0.21] }),
        part(roundBox(0.18, 0.1, 0.05, 0.02), '#39425e', { rough: 0.4, p: [0, 0.2, 0.175] }),
        part(G.ball, '#ff4460', { glow: 1.2, p: [-0.045, 0.2, 0.203], s: 0.017 }),
        part(G.ball, '#4dff9e', { glow: 1.2, p: [0.045, 0.2, 0.203], s: 0.017 }),
        part(G.torus(0.2, 0.034), org, { rough: 0.4, p: [0, 0.39, 0], r: [PI / 2, 0, 0] }),
      ],
    });
    return { ...base, face: { iris: '#2f77c8' }, helmet: true };
  },
  king() {
    const gold = '#ffc62e';
    const m = { rough: 0.27, metal: 0.72 };
    const base = clothed({ skin: gold, shirt: gold, shorts: gold, shoe: gold, sole: gold, toe: gold, sock: gold });
    for (const k of ['torso', 'head', 'upperArm', 'lowerArm', 'thigh', 'shin', 'foot']) {
      for (const g of base[k]) {
        const a = g.attributes.aMat;
        for (let i = 0; i < a.count; i++) a.setXYZ(i, m.rough, m.metal, 0.2);
      }
    }
    base.head.push(part(G.lathe([[0.25, 0], [0.262, 0.02], [0.262, 0.07], [0.25, 0.09]]), '#ffdc5a', { ...m, rough: 0.18, glow: 0.3, p: [0, 0.56, -0.02] }));
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * PI * 2 + PI / 2;
      base.head.push(
        part(G.cone, '#ffdc5a', { ...m, rough: 0.18, glow: 0.3, p: [Math.cos(a) * 0.255, 0.69, Math.sin(a) * 0.255 - 0.02], s: [0.075, 0.16, 0.045], r: [0, -a + PI / 2, 0] }),
        part(G.ball, ['#ff2e63', '#2ee6ff', '#5dff9b'][i % 3], { rough: 0.05, glow: 0.7, p: [Math.cos(a) * 0.262, 0.605, Math.sin(a) * 0.262 - 0.02], s: 0.026 }),
      );
    }
    base.torso.push(
      part(new THREE.SphereGeometry(1, 24, 12, PI * 1.08, PI * 0.84, 0.35, 1.7), '#d4142e', { rough: 0.6, p: [0, 0.05, 0.02], s: [0.3, 0.36, 0.28] }),
      part(G.torus(0.13, 0.05), '#ffffff', { rough: 0.9, p: [0, 0.36, -0.01], r: [PI / 2, 0, 0] }),
    );
    return { ...base, face: { cheek: 'rgba(255,70,60,.4)', gloss: 0.2, iris: '#d4142e' } };
  },
};

const NPC_DEFS = {
  teacher() {
    const red = '#e3202f';
    const hair = '#231a1a';
    const spikes = [];
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * PI * 2;
      const r = i % 2 ? 0.2 : 0.26;
      spikes.push(part(G.cone, hair, { rough: 0.5, p: [Math.cos(a) * r, 0.575, Math.sin(a) * r * 0.9 - 0.03], r: [Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8], s: [0.085, 0.2, 0.085] }));
    }
    return {
      ...clothed({
        skin: '#f2ad7d', shirt: red, shorts: red, longSleeve: true, longPants: true, stripe: '#ffffff', shoe: '#ffffff', sole: '#222222', collar: '#ffffff',
        head: [hairCap(hair, 1.035, -0.72, 1.6), ...spikes, part(G.cone, hair, { rough: 0.5, p: [0, 0.65, -0.03], s: [0.12, 0.22, 0.12] })],
        torso: [
          part(G.capsule(0.011, 0.33), '#ffffff', { rough: 0.7, p: [0, 0.18, 0.176], r: [-0.05, 0, 0] }),
          part(G.torus(0.125, 0.009), '#2447d8', { rough: 0.5, p: [0, 0.29, 0.055], r: [PI / 2 + 0.85, 0, 0] }),
          part(G.capsule(0.026, 0.035), '#ffd21f', { rough: 0.2, metal: 0.7, p: [0.012, 0.195, 0.2], r: [0, 0, PI / 2] }),
        ],
      }),
      face: {
        brow: 17, wide: 0.92, cheek: null, iris: '#4b2a1c',
        extra: (x, cx, cy) => { // 青ひげ
          const g = x.createRadialGradient(cx, cy + 92, 14, cx, cy + 92, 92);
          g.addColorStop(0, 'rgba(70,88,120,.3)');
          g.addColorStop(1, 'rgba(70,88,120,0)');
          x.globalCompositeOperation = 'destination-over';
          x.fillStyle = g;
          x.fillRect(cx - 100, cy + 10, 200, 130);
          x.globalCompositeOperation = 'source-over';
        },
      },
    };
  },
  girl() {
    const hair = '#5a2f1f';
    const teal = '#12b5a6';
    const head = [hairCap(hair, 1.05, -0.55, 1.75)];
    [-0.2, -0.09, 0.03, 0.14, 0.24].forEach((x, i) => head.push(
      part(G.ball, hair, { rough: 0.4, p: [x, 0.475 - Math.abs(x) * 0.28, 0.268 - Math.abs(x) * 0.28], r: [0.35, 0, x * 1.8], s: [0.075, 0.1 + (i % 2) * 0.015, 0.052] })));
    for (const s of [-1, 1]) {
      head.push(part(G.torus(0.055, 0.028), '#ff3d7f', { rough: 0.4, p: [s * 0.335, 0.47, -0.08], r: [0, PI / 2 - s * 0.3, 0] }));
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        head.push(part(G.ball, hair, { rough: 0.4, p: [s * (0.385 + Math.sin(t * 2.4) * 0.09), 0.46 - t * 0.42, -0.1 - t * 0.03], s: [0.085 - t * 0.045, 0.082, 0.085 - t * 0.045] }));
      }
    }
    return {
      ...clothed({
        skin: '#ffd3b0', shirt: '#ffffff', shorts: teal, longPants: true, shoe: '#ff5d8f', collar: teal, head,
        torso: [part(G.torus(0.176, 0.016), teal, { rough: 0.7, p: [0, 0.2, 0], r: [PI / 2, 0, 0] })],
      }),
      face: { iris: '#7a3fb0', brow: 5, wide: 1.02 },
    };
  },
};

// ───────────── リグ ─────────────
const Y = V(0, -1, 0);
const _a = V();
const _b = V();
const _c = V();
const _d = V();
const _o = V();

/** 2関節IK。root から target へ、pole 方向に肘/膝を曲げる */
function solveLimb(up, low, root, target, pole, stretch) {
  _d.subVectors(target, root);
  const max = (L1 + L2) * 0.999;
  let len = _d.length();
  let k = 1;
  if (len > max) {
    if (stretch) k = len / max; // 漫画的に腕が伸びる(縄を握る手が離れないように)
    else _d.multiplyScalar(max / len);
    len = max;
  }
  if (len < 0.03) { _d.set(0, -0.03, 0); len = 0.03; }
  _a.copy(_d).normalize();
  const along = (len * len + L1 * L1 - L2 * L2) / (2 * len);
  const off = Math.sqrt(Math.max(0, L1 * L1 - along * along));
  _b.copy(pole).addScaledVector(_a, -pole.dot(_a)).normalize();
  _c.copy(root).addScaledVector(_a, along * k).addScaledVector(_b, off); // 関節
  up.scale.y = low.scale.y = k;
  up.position.copy(root);
  up.quaternion.setFromUnitVectors(Y, _b.subVectors(_c, root).normalize());
  low.position.copy(_c);
  _o.copy(root).add(_d); // 実際に届く位置
  low.quaternion.setFromUnitVectors(Y, _b.subVectors(_o, _c).normalize());
  return _o;
}

const KNEE = V(0, 0.15, 1).normalize();

export class Character {
  constructor(def, { scale = 1 } = {}) {
    const d = def();
    this.root = new THREE.Group();
    this.spin = new THREE.Group();
    this.body = new THREE.Group();
    this.hips = new THREE.Group();
    this.head = new THREE.Group();
    this.root.scale.setScalar(scale);
    this.spin.position.y = PIVOT;
    this.body.position.y = -PIVOT;
    this.root.add(this.spin);
    this.spin.add(this.body);
    this.body.add(this.hips);
    this.hips.add(toyMesh(d.torso), this.head);
    this.head.add(toyMesh(d.head));
    this.face = makeFace(d.face, d.faceAt.c, d.faceAt.r, d.faceAt.s);
    this.head.add(this.face);
    this.head.position.y = 0.4;

    if (d.bib) {
      // 背中と胸のゼッケン
      const tex = canvasTexture(256, 180, (x) => {
        x.fillStyle = '#fff';
        x.fillRect(0, 0, 256, 180);
        x.strokeStyle = '#c9cfe0';
        x.setLineDash([10, 7]);
        x.lineWidth = 4;
        x.strokeRect(8, 8, 240, 164);
        x.fillStyle = '#161a3a';
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.font = "62px 'Dela Gothic One', sans-serif";
        x.fillText('3-2', 128, 52);
        x.font = "72px 'Dela Gothic One', sans-serif";
        x.fillText('ばく', 128, 124);
      });
      const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
      for (const front of [true, false]) {
        const g = new THREE.CylinderGeometry(0.178, 0.188, 0.15, 14, 1, true, front ? -0.62 : PI - 0.62, 1.24);
        const p = new THREE.Mesh(g, m);
        p.position.set(0, 0.21, 0);
        p.receiveShadow = true;
        this.hips.add(p);
      }
    }
    if (d.helmet) {
      const glass = new THREE.Mesh(G.sphere, new THREE.MeshStandardMaterial({
        color: 0xbfe6ff, transparent: true, opacity: 0.2, roughness: 0.04, metalness: 0.2, depthWrite: false,
      }));
      glass.position.set(0, 0.3, 0);
      glass.scale.setScalar(0.45);
      glass.renderOrder = 2;
      this.head.add(glass);
    }

    this.limbs = {};
    for (const side of ['L', 'R']) {
      this.limbs[side] = {
        ua: toyMesh(d.upperArm), la: toyMesh(d.lowerArm), th: toyMesh(d.thigh), sh: toyMesh(d.shin), ft: toyMesh(d.foot),
      };
      this.body.add(...Object.values(this.limbs[side]));
    }
    // ポーズ(body座標)。外から書き換えて apply() する
    this.pose = {
      hip: V(0, HIP, 0), lean: V(), head: V(),
      handL: V(-0.3, 0.45, 0.1), handR: V(0.3, 0.45, 0.1),
      footL: V(-0.1, 0.07, 0), footR: V(0.1, 0.07, 0), footPitch: 0,
      elbowL: V(-1, -0.3, -0.4), elbowR: V(1, -0.3, -0.4), squash: 1,
    };
    this.expr = -1;
    this.blinkT = 1 + Math.random() * 3;
    this.setFace(FACE.smile);
  }

  setFace(i) {
    if (i === this.expr) return;
    this.expr = i;
    this.showFace(i);
  }

  showFace(i) {
    this.face.material.map.offset.set((i % 4) * 0.25, i < 4 ? 0.5 : 0);
  }

  /** 笑顔のときだけ、ときどきまばたき */
  blink(dt) {
    if (this.expr !== FACE.smile) return;
    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blinkT = 1.6 + Math.random() * 3; this.showFace(FACE.smile); }
    else if (this.blinkT < 0.12) this.showFace(FACE.blink);
  }

  apply() {
    const p = this.pose;
    this.hips.position.copy(p.hip);
    this.hips.rotation.set(p.lean.x, p.lean.y, p.lean.z);
    this.head.rotation.set(p.head.x, p.head.y, p.head.z);
    this.body.scale.set(1 / Math.sqrt(p.squash), p.squash, 1 / Math.sqrt(p.squash));
    for (const [side, s] of [['L', -1], ['R', 1]]) {
      const l = this.limbs[side];
      const shoulder = V(s * 0.165, 0.315, 0).applyEuler(this.hips.rotation).add(p.hip);
      solveLimb(l.ua, l.la, shoulder, p[`hand${side}`], p[`elbow${side}`], this.stretch);
      const hip = V(s * 0.09, -0.02, 0).applyEuler(this.hips.rotation).add(p.hip);
      const ankle = solveLimb(l.th, l.sh, hip, p[`foot${side}`], KNEE);
      l.ft.position.copy(ankle);
      l.ft.rotation.set(p.footPitch, s * 0.18, 0);
    }
  }

  reset() {
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.spin.rotation.set(0, 0, 0);
    this.spin.scale.set(1, 1, 1);
    this.pose.lean.set(0, 0, 0);
    this.pose.head.set(0, 0, 0);
    this.pose.squash = 1;
    this.pose.footPitch = 0;
    this.root.visible = true;
  }

  dispose() {
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      if (o.geometry !== G.sphere) o.geometry.dispose();
      if (o.material.map) { o.material.map.dispose(); o.material.dispose(); }
    });
    this.root.removeFromParent();
  }
}

export const makePlayer = (id) => new Character(SKIN_DEFS[id] || SKIN_DEFS.kid);
export const makeNPC = (id, scale) => new Character(NPC_DEFS[id], { scale });

/** 地上での標準姿勢へなめらかに戻す */
export function relax(pose, dt, k = 14) {
  pose.lean.x = damp(pose.lean.x, 0, k, dt);
  pose.lean.y = damp(pose.lean.y, 0, k, dt);
  pose.lean.z = damp(pose.lean.z, 0, k, dt);
}

export { HIP, PIVOT };
