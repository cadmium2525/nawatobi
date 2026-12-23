// ステージ。1つのシーンを保ったまま、空・光・地形・小道具を連続的に変化させる。
import * as THREE from '../vendor/three.js';
import { G, part, merge, toy, toyMesh, toyMaterial, canvasTexture, U, lerp, clamp, smooth, backOut } from './geo.js';
import { mulberry32 } from './sim.js';

const C = (h) => new THREE.Color(h);
const PI = Math.PI;

// 0:朝 1:夕焼け 2:夏祭り 3:離陸 4:宇宙 5:神の領域
const LOOKS = [
  { top: '#0a63e0', mid: '#4db8ff', low: '#d6f2ff', sun: '#fff4d0', sunPos: [0.55, 0.62, -0.75], key: '#fff0d8', keyI: 3.5, keyPos: [3.5, 7, 4.5], hemiS: '#cfe9ff', hemiG: '#ffd2a0', hemiI: 1.5, rim: [0.45, 0.55, 0.7], env: 0.55, stars: 0, rays: 0, nebula: 0, cloud: '#ffffff', cloudE: 0.62, ground: '#ffffff', bloom: 0.35, sat: 1.12, sunSize: 0.05 },
  { top: '#43307f', mid: '#ff6b57', low: '#ffd07a', sun: '#ffe9a8', sunPos: [0.24, 0.16, -1], key: '#ffab66', keyI: 3.3, keyPos: [5.5, 4.6, 2.2], hemiS: '#ffa9b8', hemiG: '#8a4a66', hemiI: 1.15, rim: [1.3, 0.62, 0.3], env: 0.42, stars: 0.05, rays: 0.25, nebula: 0, cloud: '#ff9f8a', cloudE: 0.75, ground: '#ffd9b8', bloom: 0.55, sat: 1.18, sunSize: 0.11 },
  { top: '#070b38', mid: '#1d2270', low: '#7a3a8a', sun: '#fff6dd', sunPos: [-0.32, 0.62, -1], key: '#aebcff', keyI: 1.7, keyPos: [-3, 7, 4], hemiS: '#6a78ff', hemiG: '#ff8a4a', hemiI: 1.05, rim: [1.4, 0.62, 0.3], env: 0.3, stars: 1, rays: 0, nebula: 0.15, cloud: '#3b3f86', cloudE: 0.1, ground: '#c9a5c8', bloom: 0.8, sat: 1.15, sunSize: 0.045 },
  { top: '#1b2fe0', mid: '#7c5cff', low: '#ff9fd6', sun: '#fff3d6', sunPos: [0.1, 0.3, -1], key: '#fff1e0', keyI: 3.0, keyPos: [3.5, 7, 4], hemiS: '#d9d4ff', hemiG: '#ffb9d6', hemiI: 1.3, rim: [1.0, 0.65, 0.95], env: 0.6, stars: 0.12, rays: 0.45, nebula: 0, cloud: '#fff0f8', cloudE: 0.42, ground: '#ffffff', bloom: 0.55, sat: 1.15, sunSize: 0.09 },
  { top: '#02010c', mid: '#0a0632', low: '#1d1070', sun: '#ffffff', sunPos: [0.7, 0.55, -0.7], key: '#dfe8ff', keyI: 3.0, keyPos: [4.5, 6, 3.2], hemiS: '#5a6cff', hemiG: '#8a3fd0', hemiI: 0.95, rim: [0.4, 0.9, 1.6], env: 0.45, stars: 1.6, rays: 0, nebula: 0.62, cloud: '#5a55b8', cloudE: 0.1, ground: '#b7b4ff', bloom: 0.85, sat: 1.15, sunSize: 0.035 },
  { top: '#b3127e', mid: '#ff4a2a', low: '#ffa51e', sun: '#ffffff', sunPos: [0, 0.4, -1], key: '#fff0c8', keyI: 3.2, keyPos: [3, 7, 4.5], hemiS: '#ffe08a', hemiG: '#ff7ac0', hemiI: 1.35, rim: [1.5, 1.1, 0.4], env: 0.75, stars: 0.5, rays: 1, nebula: 0, cloud: '#fff3d8', cloudE: 0.45, ground: '#ffffff', bloom: 0.55, sat: 1.2, sunSize: 0.12 },
].map((l) => ({
  ...l,
  ...Object.fromEntries(['top', 'mid', 'low', 'sun', 'key', 'hemiS', 'hemiG', 'cloud', 'ground'].map((k) => [k, C(l[k])])),
  sunPos: new THREE.Vector3(...l.sunPos).normalize(),
  keyPos: new THREE.Vector3(...l.keyPos),
  rim: new THREE.Color(...l.rim),
}));

const skyVert = `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position,1.0); gl_Position = p.xyww; }`;
const skyFrag = `
varying vec3 vD;
uniform vec3 uTop,uMid,uLow,uSun,uSunDir; uniform float uStars,uRays,uNebula,uTime,uSunSize,uPulse,uRainbow;
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
void main(){
  vec3 d=normalize(vD);
  float y=d.y;
  vec3 c = mix(uLow,uMid,smoothstep(-.02,.22,y));
  c = mix(c,uTop,smoothstep(.16,.72,y));
  c = mix(c, uLow*.82, smoothstep(0.,-.35,y)*(1.-uNebula));
  float s=dot(d,uSunDir);
  c += uSun*(pow(max(s,0.),18.)*.22 + pow(max(s,0.),180.)*.35);
  float edge = 1.-uSunSize*uSunSize*.5;
  c = mix(c,uSun*2.2,smoothstep(edge-.0006,edge+.0004,s));
  // 太陽を中心に回る放射光(ポップアート風)
  if(uRays>0.01){
    vec3 u=normalize(cross(vec3(0,1,0),uSunDir)); vec3 v=cross(uSunDir,u);
    float a=atan(dot(d,v),dot(d,u));
    float r=smoothstep(-.12,.12,sin(a*9.+uTime*.35));
    float fall=smoothstep(1.7,.1,acos(clamp(s,-1.,1.)));
    c += (uSun*.12+uMid*.1)*r*fall*uRays*(1.+uPulse*.7);
  }
  if(uRainbow>0.01){
    float t=acos(clamp(s,-1.,1.))*3.-uTime*.5;
    vec3 rb=.5+.5*cos(6.283*(t+vec3(0.,.33,.67)));
    c=mix(c,c*.55+rb*.75,uRainbow*.42*smoothstep(-.1,.4,y));
  }
  if(uNebula>0.01){
    float n=n3(d*2.6+vec3(0,uTime*.01,0))*.55+n3(d*5.7+4.)*.3+n3(d*12.)*.15;
    float m=smoothstep(.42,.78,n);
    vec3 nb=mix(vec3(.55,.08,.75),vec3(.05,.55,.95),n3(d*1.7+9.));
    c += nb*m*uNebula*.85;
    c += vec3(1.,.35,.6)*pow(m,4.)*uNebula*.5;
  }
  if(uStars>0.01){
    for(int k=0;k<2;k++){
      vec3 q=d*(k==0?70.:150.); vec3 id=floor(q); vec3 f=fract(q)-.5;
      float r=h31(id+float(k)*17.);
      float on=step(k==0?.986:.975,r);
      float tw=.65+.35*sin(uTime*(2.+r*5.)+r*90.);
      float g=smoothstep(.34,.0,length(f));
      c += on*g*g*tw*uStars*mix(vec3(.7,.82,1.),vec3(1.,.85,.7),fract(r*57.))*(k==0?2.6:1.1)*smoothstep(-.35,.15,y+uNebula);
    }
  }
  gl_FragColor=vec4(c*1.3,1.);
}`;

/** 校庭の砂の地面。白線つき */
function yardTexture() {
  return canvasTexture(1024, 1024, (x, w) => {
    x.fillStyle = '#ffc97f';
    x.fillRect(0, 0, w, w);
    const r = mulberry32(7);
    for (let i = 0; i < 260; i++) {
      const g = 40 + r() * 130;
      const px = r() * w;
      const py = r() * w;
      const gr = x.createRadialGradient(px, py, 0, px, py, g);
      const dark = r() < 0.5;
      gr.addColorStop(0, dark ? 'rgba(232,168,98,.15)' : 'rgba(255,240,204,.2)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = gr;
      x.fillRect(px - g, py - g, g * 2, g * 2);
    }
    for (let i = 0; i < 15000; i++) {
      x.fillStyle = r() < 0.5 ? 'rgba(190,130,72,.2)' : 'rgba(255,248,226,.32)';
      x.fillRect(r() * w, r() * w, 1 + r() * 2, 1 + r() * 2);
    }
    const chalk = (fn, lw) => {
      for (let k = 0; k < 3; k++) {
        x.save();
        x.translate((r() - 0.5) * 3, (r() - 0.5) * 3);
        x.strokeStyle = 'rgba(255,255,255,.5)';
        x.lineWidth = lw * (0.75 + r() * 0.4);
        x.beginPath();
        fn();
        x.stroke();
        x.restore();
      }
    };
    const m = w / 10.4; // px per meter
    chalk(() => x.arc(w / 2, w / 2, m * 2.35, 0, PI * 2), 9);
    chalk(() => x.arc(w / 2, w / 2, m * 4.55, 0, PI * 2), 11);
    chalk(() => { x.moveTo(w / 2 - 22, w / 2); x.lineTo(w / 2 + 22, w / 2); x.moveTo(w / 2, w / 2 - 22); x.lineTo(w / 2, w / 2 + 22); }, 8);
  });
}

function schoolParts() {
  const cream = '#fff2d8';
  const p = [];
  const wall = { rough: 0.85 };
  p.push(
    part(G.box, cream, { ...wall, p: [0, 3, 0], s: [17, 6, 3.4] }),
    part(G.box, '#d9705c', { ...wall, p: [0, 6.12, 0], s: [17.6, 0.35, 4] }),
    part(G.box, '#cdb893', { ...wall, p: [0, 0.3, 0.05], s: [17.2, 0.6, 3.6] }),
    part(G.box, cream, { ...wall, p: [0, 4.6, 0.35], s: [3.8, 9.2, 3.8] }),
    part(new THREE.CylinderGeometry(0.2, 3.05, 1.9, 4, 1), '#d9705c', { ...wall, p: [0, 10.1, 0.35], r: [0, PI / 4, 0] }),
    part(G.cyl, '#ffffff', { ...wall, p: [0, 7.65, 2.28], r: [PI / 2, 0, 0], s: [1.08, 0.12, 1.08] }),
    part(G.torus(1.08, 0.11), '#c98a2e', { rough: 0.4, metal: 0.6, p: [0, 7.65, 2.34] }),
    part(G.box, '#2b2440', { ...wall, p: [0, 7.98, 2.37], s: [0.11, 0.68, 0.05] }),
    part(G.box, '#2b2440', { ...wall, p: [0.24, 7.58, 2.37], r: [0, 0, 1.25], s: [0.11, 0.5, 0.05] }),
    part(G.box, '#a8623c', { ...wall, p: [0, 0.95, 2.28], s: [1.9, 1.9, 0.12] }),
    part(G.box, '#d9705c', { ...wall, p: [0, 2.15, 2.75], s: [2.9, 0.22, 1.3] }),
  );
  for (let f = 0; f < 3; f++) p.push(part(G.box, '#e2cda6', { ...wall, p: [0, f * 1.85 + 0.78, 1.74], s: [17.1, 0.16, 0.16] }));
  return p;
}

function windowsMesh() {
  const g = [];
  const r = mulberry32(21);
  const w = new THREE.PlaneGeometry(1, 1);
  const add = (x, y, z, sx, sy) => {
    const lit = r() < 0.72 ? 0.7 + r() * 0.5 : 0.08;
    const geo = part(w, C('#ffffff'), { p: [x, y, z], s: [sx, sy, 1] });
    const c = geo.attributes.color;
    for (let i = 0; i < c.count; i++) c.setXYZ(i, lit, 0, 0);
    g.push(geo);
  };
  for (let f = 0; f < 3; f++) {
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) add(s * (2.75 + i * 1.1), f * 1.85 + 1.5, 1.72, 0.84, 1.06);
  }
  for (const y of [3.4, 5.25]) for (const x of [-0.95, 0, 0.95]) add(x, y, 2.27, 0.7, 1);
  const m = new THREE.ShaderMaterial({
    uniforms: { uNight: { value: 0 }, uSky: { value: C('#8fd0ff') } },
    vertexShader: 'attribute vec3 color; varying float vL; varying vec3 vP; void main(){ vL=color.r; vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float uNight; uniform vec3 uSky; varying float vL; varying vec3 vP;
      void main(){ float refl=.75+.35*sin(vP.x*1.7+vP.y*2.1); vec3 day=uSky*refl*.75;
      vec3 night=mix(vec3(.05,.06,.14),vec3(1.9,1.25,.5),vL); gl_FragColor=vec4(mix(day,night,uNight),1.); }`,
  });
  return new THREE.Mesh(merge(g), m);
}

function sakuraGeo(seed, petals) {
  const r = mulberry32(seed);
  const p = [
    part(new THREE.CylinderGeometry(0.13, 0.26, 2, 9), '#6e4632', { rough: 0.9, p: [0, 1, 0] }),
    part(new THREE.CylinderGeometry(0.07, 0.12, 1.3, 8), '#6e4632', { rough: 0.9, p: [0.36, 2.15, 0], r: [0, 0, -0.65] }),
    part(new THREE.CylinderGeometry(0.07, 0.12, 1.3, 8), '#6e4632', { rough: 0.9, p: [-0.36, 2.2, 0.1], r: [0.2, 0, 0.6] }),
  ];
  const ico = new THREE.IcosahedronGeometry(1, 3);
  const pos = ico.attributes.position;
  const nor = ico.attributes.normal;
  // でこぼこの綿菓子
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i);
    const k = 1 + 0.07 * Math.sin(v.x * 9) * Math.sin(v.y * 8 + 1) + 0.05 * Math.sin(v.z * 11 + v.x * 5);
    pos.setXYZ(i, v.x * k, v.y * k, v.z * k);
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  const blobs = [[0, 3.35, 0, 1.15], [0.95, 2.95, 0.15, 0.85], [-0.95, 3, 0.2, 0.88], [0.3, 2.75, 0.8, 0.78], [-0.35, 3.05, -0.75, 0.85], [0.45, 3.95, -0.1, 0.72], [-0.5, 3.85, 0.2, 0.7]];
  for (const [x, y, z, s] of blobs) {
    const base = C(petals[Math.floor(r() * petals.length)]);
    const top = base.clone().lerp(C('#ffffff'), 0.35);
    const bottom = base.clone().multiply(C('#d98fb4'));
    p.push(part(ico, (px, py) => bottom.clone().lerp(top, clamp((py - (y - s)) / (2 * s))), { rough: 0.95, p: [x, y, z], s, r: [r() * 3, r() * 3, 0] }));
  }
  return merge(p);
}

function fuji() {
  const pts = [];
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    pts.push(new THREE.Vector2(lerp(24, 2.4, 1 - (1 - t) ** 1.75), t * 14));
  }
  pts.push(new THREE.Vector2(0, 13.6));
  const g = new THREE.LatheGeometry(pts, 60);
  const snow = C('#ffffff');
  const blue = C('#5f8fd0');
  const deep = C('#7fb0a0');
  return merge([part(g, (x, y, z) => {
    const a = Math.atan2(z, x);
    const line = 8.6 + Math.sin(a * 9) * 0.85 + Math.sin(a * 23) * 0.5;
    return y > line ? snow : deep.clone().lerp(blue, clamp(y / 7));
  }, { rough: 1 })]);
}

function lanternTexture() {
  return canvasTexture(256, 256, (x) => {
    const g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#ff5a2a');
    g.addColorStop(0.5, '#ff8a3c');
    g.addColorStop(1, '#ff4a22');
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    x.strokeStyle = 'rgba(120,10,0,.35)';
    x.lineWidth = 3;
    for (let y = 14; y < 256; y += 20) { x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke(); }
    x.fillStyle = '#2a0b0b';
    x.font = "84px 'Dela Gothic One', sans-serif";
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    for (const cx of [64, 192]) { x.fillText('祭', cx, 132); }
  });
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.now = { ...LOOKS[0], top: C(0), mid: C(0), low: C(0), sun: C(0), key: C(0), hemiS: C(0), hemiG: C(0), cloud: C(0), ground: C(0), rim: C(0), sunPos: new THREE.Vector3(), keyPos: new THREE.Vector3() };
    this.w = [1, 0, 0, 0, 0, 0]; // 各ステージの混ざり具合
    this.target = 0;
    this.time = 0;
    this.sinceStage = 9;
    this.build();
    this.set(0, true);
  }

  build() {
    const { scene } = this;
    scene.fog = new THREE.Fog(0xffffff, 16, 90);

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), new THREE.ShaderMaterial({
      vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, depthTest: true,
      uniforms: {
        uTop: { value: C(0) }, uMid: { value: C(0) }, uLow: { value: C(0) }, uSun: { value: C(0) }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uStars: { value: 0 }, uRays: { value: 0 }, uNebula: { value: 0 }, uTime: U.time, uSunSize: { value: 0.05 }, uPulse: { value: 0 }, uRainbow: { value: 0 },
      },
    }));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);

    this.key = new THREE.DirectionalLight(0xffffff, 3);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    Object.assign(this.key.shadow.camera, { left: -4.6, right: 4.6, top: 4.6, bottom: -4.6, near: 1, far: 26 });
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.025;
    this.key.shadow.radius = 3.5;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
    scene.add(this.key, this.key.target, this.hemi);
    this.fest = new THREE.PointLight(0xff7a2a, 0, 16, 1.6);
    this.fest.position.set(0.5, 3.6, -1.2);
    scene.add(this.fest);

    // ── 浮遊島になる校庭 ──
    const yardTex = yardTexture();
    this.yardMat = new THREE.MeshStandardMaterial({ map: yardTex, roughness: 0.95 });
    const yard = new THREE.Mesh(new THREE.CircleGeometry(5.2, 72), this.yardMat);
    yard.rotation.x = -PI / 2;
    yard.receiveShadow = true;
    scene.add(yard);
    const rocks = [part(new THREE.CylinderGeometry(5.2, 5.05, 0.5, 48, 1, true), '#c79257', { rough: 0.95, p: [0, -0.25, 0] })];
    const rr = mulberry32(3);
    const icoR = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 46; i++) {
      const a = rr() * PI * 2;
      const q = Math.sqrt(rr()) * 4.5;
      const depth = (1 - q / 5.2) * 4.2;
      const sy = 0.8 + rr() * 1.1;
      rocks.push(part(icoR, rr() < 0.5 ? '#8f5f42' : '#a87350', { rough: 1, p: [Math.cos(a) * q, -0.12 - sy - rr() * depth, Math.sin(a) * q], s: [0.9 + rr() * 0.7, sy, 0.9 + rr() * 0.7], r: [0, rr() * 6, 0] }));
    }
    this.rock = toyMesh(rocks, { shadow: false, receive: false });
    this.rock.visible = false;
    scene.add(this.rock);

    // ── 地上の風景(離陸すると下へ落ちていく) ──
    const land = (this.land = new THREE.Group());
    scene.add(land);
    const field = new THREE.Mesh(new THREE.RingGeometry(5.15, 95, 72, 6), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    const fc = new Float32Array(field.geometry.attributes.position.count * 3);
    // 頂点の輪を校庭→芝の境目に寄せる
    const fp = field.geometry.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(fp, i);
      const d = v.length();
      const t = clamp((d - 5.15) / (95 - 5.15));
      const nd = 5.15 + (95 - 5.15) * t ** 2.2;
      v.multiplyScalar(nd / d);
      fp.setXYZ(i, v.x, v.y, 0);
      const c = C('#ffc67c').lerp(C('#93d166'), smooth(10, 14, nd)).lerp(C('#6fb85a'), smooth(24, 60, nd));
      fc.set([c.r, c.g, c.b], i * 3);
    }
    field.geometry.setAttribute('color', new THREE.BufferAttribute(fc, 3));
    field.rotation.x = -PI / 2;
    field.position.y = -0.012;
    field.receiveShadow = true;
    this.field = field;
    land.add(field);

    const school = (this.school = new THREE.Group());
    school.add(toyMesh(schoolParts(), { shadow: false }), (this.windows = windowsMesh()));
    school.position.set(-9.5, 0, -31);
    school.rotation.y = 0.26;
    land.add(school);

    this.fuji = new THREE.Mesh(fuji(), toy);
    this.fuji.position.set(15, -0.6, -66);
    land.add(this.fuji);

    const treeA = sakuraGeo(5, ['#ffb3cf', '#ffc4da', '#ff9fc4']);
    const treeB = sakuraGeo(11, ['#ffc0d8', '#ff9cc0', '#ffd3e4']);
    const spots = [[-4.6, -8.2, 1.15, 0], [4.7, -8.6, 1.2, 1], [7.6, -14, 1.3, 0], [-8.8, -12.5, 1.35, 1], [10.6, -9.5, 1.5, 0], [-6.9, 3.4, 1.2, 1], [7.2, 2.6, 1.25, 0], [13, -4, 1.5, 1], [-12.5, -4, 1.5, 0], [2.4, -20, 1.15, 1], [-2.2, -21, 1.2, 0], [13, -20, 1.4, 1]];
    for (const [k, geo] of [treeA, treeB].entries()) {
      const mine = spots.filter((s) => s[3] === k);
      const im = new THREE.InstancedMesh(geo, toy, mine.length);
      const o = new THREE.Object3D();
      mine.forEach(([x, z, s], i) => {
        o.position.set(x, 0, z);
        o.scale.setScalar(s);
        o.rotation.y = i * 2.1 + k;
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
      });
      im.castShadow = false;
      im.frustumCulled = false;
      land.add(im);
    }

    // 丘
    const hills = [];
    const hr = mulberry32(99);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * PI * 2;
      const d = 42 + hr() * 22;
      const s = 7 + hr() * 8;
      hills.push(part(G.dome(PI / 2), hr() < 0.5 ? '#69b35c' : '#7cc46a', { rough: 1, p: [Math.cos(a) * d, -0.8, Math.sin(a) * d], s: [s * 1.5, s * 0.42, s] }));
    }
    // 鉄棒
    for (const [x, h] of [[5.2, 1.15], [6.5, 1.45], [7.8, 1.75]]) {
      hills.push(part(G.capsule(0.045, h), '#3f8ee8', { rough: 0.35, metal: 0.2, p: [x, h / 2, -2.6 - (x - 5.2) * 0.35] }));
      hills.push(part(G.capsule(0.028, 1.2), '#e8edf5', { rough: 0.15, metal: 0.95, p: [x + 0.65, h - 0.05, -2.83 - (x - 5.2) * 0.35], r: [0, 0.26, PI / 2] }));
    }
    hills.push(part(G.capsule(0.045, 1.75), '#3f8ee8', { rough: 0.35, metal: 0.2, p: [9.1, 0.87, -3.95] }));
    land.add(toyMesh(hills, { shadow: false, receive: false }));

    // ── 観客 ──
    this.buildCrowd();
    // ── 夏祭り ──
    this.buildFestival();
    // ── 雲 ──
    this.buildClouds();
    // ── 宇宙 ──
    this.buildSpace();
  }

  buildCrowd() {
    const skin = '#ffc9a0';
    const TINT = 2;
    const base = merge([
      part(G.lathe([[0, 0], [0.17, 0], [0.2, 0.08], [0.19, 0.26], [0.12, 0.38], [0, 0.4]]), '#fff', { rough: 0.8, glow: TINT }),
      part(new THREE.SphereGeometry(1, 18, 14), skin, { p: [0, 0.6, 0], s: [0.25, 0.235, 0.24], rough: 0.5 }),
      part(new THREE.SphereGeometry(1, 18, 10, 0, PI * 2, 0, 1.75), '#2d1f22', { p: [0, 0.612, -0.008], r: [-0.62, 0, 0], s: [0.262, 0.247, 0.252], rough: 0.5 }),
      part(G.ball, '#1c1226', { p: [-0.083, 0.595, 0.222], s: [0.026, 0.04, 0.016], rough: 0.2 }),
      part(G.ball, '#1c1226', { p: [0.083, 0.595, 0.222], s: [0.026, 0.04, 0.016], rough: 0.2 }),
      part(G.ball, '#b0263f', { p: [0, 0.515, 0.215], s: [0.045, 0.034, 0.02], rough: 0.4 }),
      part(G.capsule(0.045, 0.16), skin, { p: [-0.23, 0.32, 0.03], r: [0, 0, 0.55], rough: 0.5, glow: -1 }),
      part(G.capsule(0.045, 0.16), skin, { p: [0.23, 0.32, 0.03], r: [0, 0, -0.55], rough: 0.5, glow: -1 }),
    ]);
    const spots = [];
    const r = mulberry32(17);
    for (const [rad, n, from, to] of [[4.05, 13, 1.1, 2.06], [4.75, 15, 1.06, 2.1]]) {
      for (let i = 0; i < n; i++) {
        const a = lerp(from, to, (i + 0.5 + (r() - 0.5) * 0.25) / n) * PI;
        spots.push([Math.cos(a) * rad, Math.sin(a) * rad * 0.99, 1 + r() * 0.22, r()]);
      }
    }
    // 見えやすい順に登場させる(正面奥から左右へ)
    spots.sort((p, q) => Math.abs(p[0]) - Math.abs(q[0]));
    const cols = ['#ff4f6d', '#ffd21f', '#2f8cff', '#35cf86', '#ff8a2a', '#a067ff', '#ffffff', '#17c4d6'].map(C);
    const mesh = new THREE.InstancedMesh(base, toyMaterial({ crowd: true }), spots.length);
    const tint = new Float32Array(spots.length * 4);
    spots.forEach((s, i) => { const c = cols[Math.floor(s[3] * cols.length)]; tint.set([c.r, c.g, c.b, s[3]], i * 4); });
    mesh.geometry.setAttribute('iTint', new THREE.InstancedBufferAttribute(tint, 4));
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    this.crowd = { mesh, spots, shown: new Float32Array(spots.length), want: 0 };
    this.scene.add(mesh);
    this.updateCrowd(0, true);
  }

  updateCrowd(dt, force) {
    const { mesh, spots, shown, want } = this.crowd;
    const o = this._o || (this._o = new THREE.Object3D());
    let dirty = force;
    for (let i = 0; i < spots.length; i++) {
      const to = i < want ? 1 : 0;
      if (shown[i] === to && !force) continue;
      dirty = true;
      shown[i] = clamp(shown[i] + Math.sign(to - shown[i]) * dt * (to ? 2.6 : 5));
      const [x, z, s] = spots[i];
      o.position.set(x, 0, z);
      o.rotation.y = Math.atan2(-x, -z);
      o.scale.setScalar(Math.max(0.0001, s * (to ? backOut(shown[i]) : shown[i])));
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    if (dirty) mesh.instanceMatrix.needsUpdate = true;
  }

  buildFestival() {
    const f = (this.festival = new THREE.Group());
    const wood = '#7a3f28';
    const poles = [[-4.6, -2.6], [-2.2, -4.6], [2.4, -4.6], [4.7, -2.6]];
    const parts = poles.flatMap(([x, z]) => [
      part(G.cyl, '#d8283a', { rough: 0.5, p: [x, 2.2, z], s: [0.055, 4.4, 0.055] }),
      part(G.ball, '#ffd21f', { rough: 0.2, metal: 0.9, p: [x, 4.45, z], s: 0.11 }),
    ]);
    // 屋台
    for (const [x, z, a, c] of [[-4.9, -6.4, 0.45, '#ff3f58'], [-1.2, -8.3, 0.1, '#2f8cff'], [3.4, -7.6, -0.3, '#ffb01f']]) {
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const at = (dx, y, dz) => [x + dx * ca + dz * sa, y, z - dx * sa + dz * ca];
      parts.push(part(G.box, wood, { p: at(0, 0.5, 0.35), r: [0, a, 0], s: [2.5, 1, 0.8] }));
      parts.push(part(G.box, '#ffe2a8', { glow: 0.9, p: at(0, 1.42, -0.5), r: [0, a, 0], s: [2.4, 1.1, 0.06] }));
      for (const s of [-1.2, 1.2]) parts.push(part(G.cyl, wood, { p: at(s, 1.2, 0.7), s: [0.05, 2.4, 0.05] }));
      for (let i = 0; i < 8; i++) parts.push(part(G.box, i % 2 ? '#ffffff' : c, { rough: 0.8, glow: 0.12, p: at(-1.225 + i * 0.35, 2.4, 0.32), r: [0.36, a, 0], s: [0.35, 0.07, 1.75] }));
      for (let i = 0; i < 6; i++) parts.push(part(G.ball, ['#ff5d8f', '#ffd21f', '#5dff9b'][i % 3], { rough: 0.3, p: at(-0.95 + i * 0.38, 1.08, 0.4), s: 0.12 }));
    }
    f.add(toyMesh(parts, { shadow: false }));

    const pts = [];
    const wires = [];
    const spans = [[poles[0], poles[1]], [poles[1], poles[2]], [poles[2], poles[3]], [poles[0], [-1, 0.4]], [poles[3], [1, 0.4]]];
    spans.slice(0, 3).forEach(([a, b], k) => {
      const n = k === 1 ? 7 : 5;
      const curve = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        curve.push(new THREE.Vector3(lerp(a[0], b[0], t), 4.35 - Math.sin(t * PI) * 0.6, lerp(a[1], b[1], t)));
      }
      const c3 = new THREE.CatmullRomCurve3(curve);
      wires.push(part(new THREE.TubeGeometry(c3, 24, 0.012, 5), '#1a1420', {}));
      for (let i = 0; i < n; i++) pts.push(c3.getPoint((i + 0.5) / n));
    });
    f.add(toyMesh(wires, { shadow: false }));
    const lg = new THREE.LatheGeometry([[0.1, -0.2], [0.17, -0.15], [0.205, 0], [0.17, 0.15], [0.1, 0.2]].map(([a, b]) => new THREE.Vector2(a, b)), 20);
    this.lanternMat = new THREE.MeshBasicMaterial({ map: lanternTexture() });
    this.lanterns = new THREE.InstancedMesh(lg, this.lanternMat, pts.length);
    this.lanternPts = pts;
    this.lanterns.frustumCulled = false;
    f.add(this.lanterns);
    const caps = pts.flatMap((p) => [
      part(G.cyl, '#1a1420', { p: [p.x, p.y - 0.06, p.z], s: [0.11, 0.05, 0.11] }),
      part(G.cyl, '#1a1420', { p: [p.x, p.y - 0.47, p.z], s: [0.11, 0.05, 0.11] }),
    ]);
    f.add(toyMesh(caps, { shadow: false }));
    f.visible = false;
    this.festGrow = 0;
    this.scene.add(f);
  }

  buildClouds() {
    const ico = new THREE.IcosahedronGeometry(1, 2);
    const geo = merge([[0, 0, 0, 1], [0.95, -0.14, 0.1, 0.74], [-0.98, -0.16, 0, 0.7], [0.44, 0.36, -0.15, 0.7], [-0.45, 0.28, 0.12, 0.68], [1.65, -0.32, 0, 0.44], [-1.65, -0.34, 0.05, 0.42]]
      .map(([x, y, z, s]) => part(ico, '#ffffff', { p: [x, y, z], s: [s, s * 0.8, s], rough: 1 })));
    this.cloudMat = new THREE.MeshStandardMaterial({ roughness: 1, color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.3 });
    const r = mulberry32(31);
    const items = (this.cloudItems = []);
    for (let i = 0; i < 16; i++) { // 高い空の雲
      const a = PI * (1.12 + (i / 15) * 0.76);
      items.push({ x: Math.cos(a) * (34 + r() * 20), y: 11 + r() * 15, z: Math.sin(a) * (36 + r() * 16), s: 2 + r() * 2.4, v: 0.15 + r() * 0.25, sea: 0 });
    }
    for (let i = 0; i < 44; i++) { // 離陸後の雲海
      const a = r() * PI * 2;
      const d = 9 + Math.sqrt(r()) * 46;
      items.push({ x: Math.cos(a) * d, y: -5.2 - r() * 2.4 - d * 0.035, z: Math.sin(a) * d - 6, s: 2.2 + r() * 3 + d * 0.04, v: 0.3 + r() * 0.3, sea: 1, r: r() * 6 });
    }
    for (let i = 0; i < 12; i++) { // 離陸中に後ろを流れ落ちる雲。手前を横切ると縄が隠れるので必ず奥に置く
      const a = r() * PI * 2;
      const d = 7 + r() * 7;
      items.push({ x: Math.cos(a) * d, y: 14 + i * 6.5, z: -6.5 - Math.abs(Math.sin(a)) * d, s: 1.1 + r() * 1.3, v: 0, sea: 2, r: r() * 6 });
    }
    this.clouds = new THREE.InstancedMesh(geo, this.cloudMat, items.length);
    this.clouds.frustumCulled = false;
    this.scene.add(this.clouds);
  }

  buildSpace() {
    const s = (this.space = new THREE.Group());
    const earth = new THREE.Mesh(new THREE.SphereGeometry(30, 72, 48), new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uL: { value: new THREE.Vector3(0.5, 0.75, 0.45).normalize() } },
      vertexShader: 'varying vec3 vN,vV,vP; void main(){ vP=normalize(position); vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec3 vN,vV,vP; uniform float uTime; uniform vec3 uL;
        float h(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float n(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
        float fb(vec3 p){ return n(p)*.5+n(p*2.1)*.27+n(p*4.3)*.15+n(p*8.9)*.08; }
        void main(){ float c=cos(uTime*.02),s=sin(uTime*.02); vec3 p=vec3(vP.x*c-vP.z*s,vP.y,vP.x*s+vP.z*c);
          float l=fb(p*3.1+2.); float land=smoothstep(.5,.54,l);
          vec3 sea=mix(vec3(.01,.1,.42),vec3(.03,.32,.75),fb(p*6.));
          vec3 gr=mix(vec3(.09,.4,.12),vec3(.62,.5,.25),smoothstep(.5,.72,fb(p*5.+7.)));
          vec3 col=mix(sea,gr,land); float cl=smoothstep(.48,.72,fb(p*4.2+vec3(uTime*.012,0,9.)));
          col=mix(col,vec3(1.),cl*.85);
          float d=max(dot(vN,uL),0.); float f=pow(1.-max(dot(vN,vV),0.),3.);
          vec3 o=col*(d*1.35+.12)+vec3(.25,.6,1.4)*f*(d+.25)*1.5; gl_FragColor=vec4(o,1.); }`,
    }));
    earth.position.set(-7, -19.5, -58);
    s.add(earth);
    const ring = part(new THREE.TorusGeometry(1.75, 0.3, 2, 72), '#ffe0a3', { rough: 0.7, r: [PI / 2 - 0.25, 0.3, 0], s: [1, 1, 0.12] });
    const planet = toyMesh([part(G.sphere, (x, y) => (Math.sin(y * 9) > 0.1 ? '#ff9a5a' : '#ffbf7d'), { rough: 0.8 }), ring], { shadow: false, receive: false });
    planet.position.set(9.5, 15, -34);
    planet.scale.setScalar(3);
    this.planet = planet;
    const moon = toyMesh([
      part(G.sphere, '#e9e6f5', { rough: 1 }),
      ...[[0.3, 0.4, 0.82, 0.24], [-0.45, 0.1, 0.86, 0.18], [0.1, -0.35, 0.9, 0.2], [-0.2, 0.62, 0.72, 0.13], [0.62, -0.05, 0.75, 0.13]].map(([x, y, z, k]) => part(G.ball, '#c2bcdc', { rough: 1, p: [x, y, z], s: [k, k, 0.09] })),
    ], { shadow: false, receive: false });
    moon.position.set(-9.5, 13, -27);
    moon.scale.setScalar(2.1);
    s.add(planet, moon);
    s.visible = false;
    this.spaceRise = 0;
    this.scene.add(s);
  }

  /** 目標ステージを設定。instant ならすぐ切り替える */
  set(stage, instant = false) {
    this.target = stage;
    this.sinceStage = instant ? 9 : 0;
    this.crowd.want = [7, 13, 20, 24, 28, 28][stage];
    if (instant) {
      this.w.fill(0);
      this.w[stage] = 1;
      this.lift = stage >= 3 ? 1 : 0;
      this.festGrow = stage === 2 ? 1 : 0;
      this.spaceRise = stage === 4 ? 1 : 0;
    }
  }

  get liftoff() { return this.target >= 3 && this.lift < 0.98; }

  update(dt, { beat = 0, hype = 0, pulse = 0 } = {}) {
    this.time += dt;
    this.sinceStage += dt;
    U.time.value = this.time;
    U.beat.value = beat;
    U.hype.value = hype;
    const k = 1 - Math.exp(-dt * 2.4);
    for (let i = 0; i < 6; i++) this.w[i] += ((i === this.target ? 1 : 0) - this.w[i]) * k;

    // ── パレットの加重平均 ──
    const n = this.now;
    const total = this.w.reduce((a, b) => a + b, 0);
    for (const key of ['top', 'mid', 'low', 'sun', 'key', 'hemiS', 'hemiG', 'cloud', 'ground', 'rim']) {
      n[key].setRGB(0, 0, 0);
      LOOKS.forEach((l, i) => { const w = this.w[i] / total; n[key].r += l[key].r * w; n[key].g += l[key].g * w; n[key].b += l[key].b * w; });
    }
    for (const key of ['keyI', 'hemiI', 'env', 'stars', 'rays', 'nebula', 'cloudE', 'bloom', 'sat', 'sunSize']) n[key] = LOOKS.reduce((a, l, i) => a + l[key] * (this.w[i] / total), 0);
    for (const key of ['sunPos', 'keyPos']) { n[key].set(0, 0, 0); LOOKS.forEach((l, i) => n[key].addScaledVector(l[key], this.w[i] / total)); }

    const u = this.sky.material.uniforms;
    u.uTop.value.copy(n.top); u.uMid.value.copy(n.mid); u.uLow.value.copy(n.low); u.uSun.value.copy(n.sun);
    u.uSunDir.value.copy(n.sunPos).normalize();
    u.uStars.value = n.stars; u.uRays.value = n.rays; u.uNebula.value = n.nebula; u.uSunSize.value = n.sunSize; u.uPulse.value = pulse;
    u.uRainbow.value = this.w[5] / total;
    this.key.color.copy(n.key);
    this.key.intensity = n.keyI;
    this.key.position.copy(n.keyPos);
    this.hemi.color.copy(n.hemiS);
    this.hemi.groundColor.copy(n.hemiG);
    this.hemi.intensity = n.hemiI;
    this.scene.environmentIntensity = n.env;
    this.scene.fog.color.copy(n.low);
    U.rim.value.copy(n.rim);
    this.yardMat.color.copy(n.ground);
    this.cloudMat.color.copy(n.cloud);
    this.cloudMat.emissive.copy(n.cloud);
    this.cloudMat.emissiveIntensity = n.cloudE;
    const night = clamp((this.w[1] * 0.35 + this.w[2]) / total);
    this.windows.material.uniforms.uNight.value = night;
    this.windows.material.uniforms.uSky.value.copy(n.mid);

    // ── 離陸 ──
    const wantLift = this.target >= 3 ? 1 : 0;
    this.lift = wantLift ? Math.min(1, (this.lift || 0) + dt / 4.2) : Math.max(0, (this.lift || 0) - dt * 2);
    const fall = this.lift ** 2.1 * 85;
    this.yardMat.emissive.setRGB(0.32, 0.2, 0.08).multiplyScalar(this.w[5]);
    this.land.position.y = -fall;
    this.land.visible = this.lift < 0.97;
    this.rock.visible = this.lift > 0;
    this.scene.fog.near = lerp(16, 40, this.lift);
    this.scene.fog.far = lerp(95, 190, this.lift);

    // ── 夏祭り ──
    this.festGrow = clamp(this.festGrow + (this.target === 2 ? dt * 1.1 : -dt * 2.4));
    this.festival.visible = this.festGrow > 0;
    this.fest.intensity = 26 * this.festGrow * (0.9 + 0.1 * Math.sin(this.time * 7)) * (1 + pulse * 0.35);
    if (this.festival.visible) {
      this.festival.scale.set(1, backOut(this.festGrow), 1);
      const o = this._o;
      this.lanternPts.forEach((p, i) => {
        const sw = Math.sin(this.time * 1.7 + i * 1.3) * 0.12;
        o.position.set(p.x + sw * 0.2, p.y - 0.265, p.z);
        o.rotation.set(sw * 0.5, i * 0.9, sw);
        o.scale.setScalar(1 + pulse * 0.06);
        o.updateMatrix();
        this.lanterns.setMatrixAt(i, o.matrix);
      });
      this.lanterns.instanceMatrix.needsUpdate = true;
      this.lanternMat.color.setScalar(1.55 + pulse * 1.1);
    }

    // ── 雲 ──
    {
      const o = this._o;
      const sea = smooth(0.45, 1, this.lift);
      const thin = 1 - 0.75 * clamp(this.w[4] / total);
      this.cloudItems.forEach((c, i) => {
        let { y } = c;
        let s = c.s;
        if (c.sea === 0) { y -= fall * 0.16; s *= 1 - 0.9 * this.lift; }
        else if (c.sea === 1) { y -= (1 - sea) * 40 + (this.target === 4 ? 6 * (this.w[4] / total) : 0); s *= sea * thin; }
        else { y -= fall * 1.25; s *= smooth(0, 0.08, this.lift) * (1 - smooth(0.9, 1, this.lift)); }
        o.position.set(c.x + Math.sin(this.time * 0.05 * c.v + i) * 4, y + Math.sin(this.time * 0.4 + i * 2) * 0.12, c.z);
        o.rotation.set(0, (c.r || 0), 0);
        o.scale.setScalar(Math.max(0.0001, s));
        o.updateMatrix();
        this.clouds.setMatrixAt(i, o.matrix);
      });
      this.clouds.count = this.lift > 0 ? this.cloudItems.length : 16; // 地上では高い空の雲だけ描く
      this.clouds.instanceMatrix.needsUpdate = true;
    }

    // ── 宇宙 ──
    this.spaceRise = clamp(this.spaceRise + (this.target === 4 ? dt * 0.55 : -dt * 1.2));
    this.space.visible = this.spaceRise > 0;
    this.space.position.y = -34 * (1 - backOut(this.spaceRise) * 0.98 - 0.02);
    this.planet.rotation.y = this.time * 0.1;
    this.updateCrowd(dt);
  }
}
