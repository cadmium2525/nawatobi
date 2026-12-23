// 描画パイプライン: HDR(MSAA) → ブルーム(段階縮小/拡大) → 合成
// 合成でトーンマップ・集中線・放射ブラー・色収差・ビネットをまとめて1パスで行う。
import * as THREE from '../vendor/three.js';

const vert = 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }';

const pass = (uniforms, frag, extra = {}) => new THREE.ShaderMaterial({
  uniforms, vertexShader: vert, fragmentShader: frag, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...extra,
});

export class Post {
  constructor(renderer) {
    this.r = renderer;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.levels = 5;
    this.samples = 4;

    this.mBright = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, `
      varying vec2 vU; uniform sampler2D t; uniform vec2 px;
      vec3 g(vec2 o){ return min(texture2D(t,vU+o*px).rgb,vec3(12.)); }
      void main(){ vec3 c=(g(vec2(-1,-1))+g(vec2(1,-1))+g(vec2(-1,1))+g(vec2(1,1)))*.25;
        float l=max(c.r,max(c.g,c.b)); float k=max(l-1.05,0.); k=k/(l+.0001); gl_FragColor=vec4(c*k,1.); }`);
    this.mDown = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, `
      varying vec2 vU; uniform sampler2D t; uniform vec2 px;
      void main(){ vec3 c=texture2D(t,vU).rgb*4.; c+=texture2D(t,vU+px*vec2(-1,-1)).rgb; c+=texture2D(t,vU+px*vec2(1,-1)).rgb;
        c+=texture2D(t,vU+px*vec2(-1,1)).rgb; c+=texture2D(t,vU+px*vec2(1,1)).rgb; gl_FragColor=vec4(c/8.,1.); }`);
    this.mUp = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, `
      varying vec2 vU; uniform sampler2D t; uniform vec2 px; uniform float k;
      void main(){ vec3 c=vec3(0.); vec2 h=px*.5;
        c+=texture2D(t,vU+vec2(-h.x*2.,0.)).rgb; c+=texture2D(t,vU+vec2(-h.x,h.y)).rgb*2.; c+=texture2D(t,vU+vec2(0.,h.y*2.)).rgb;
        c+=texture2D(t,vU+vec2(h.x,h.y)).rgb*2.; c+=texture2D(t,vU+vec2(h.x*2.,0.)).rgb; c+=texture2D(t,vU+vec2(h.x,-h.y)).rgb*2.;
        c+=texture2D(t,vU+vec2(0.,-h.y*2.)).rgb; c+=texture2D(t,vU+vec2(-h.x,-h.y)).rgb*2.; gl_FragColor=vec4(c/12.*k,1.); }`,
    { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });

    this.u = {
      t: { value: null }, b: { value: null }, uBloom: { value: 0.5 }, uSat: { value: 1.1 }, uAspect: { value: 1 }, uTime: { value: 0 },
      uCenter: { value: new THREE.Vector2(0.5, 0.45) }, uBlur: { value: 0 }, uCA: { value: 0 }, uLines: { value: 0 }, uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
      uVig: { value: 0.2 }, uMono: { value: 0 }, uExp: { value: 1 }, uCrack: { value: 0 },
    };
    this.mFinal = pass(this.u, `
      varying vec2 vU; uniform sampler2D t,b; uniform float uBloom,uSat,uAspect,uTime,uBlur,uCA,uLines,uVig,uMono,uExp,uCrack; uniform vec2 uCenter; uniform vec4 uFlash;
      float h(float n){ return fract(sin(n*91.345)*47453.5453); }
      vec3 cv(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      vec3 tm(vec3 x){ // フィルミック。明るい所でも色が白く飛ばないよう、色相を保つ版を混ぜる
        x*=.74; float m=max(x.r,max(x.g,x.b))+1e-5;
        vec3 keep=x/m*cv(vec3(m)).r; keep=mix(keep,vec3(1.),smoothstep(2.2,9.,m)*.8);
        return mix(cv(x),keep,.68); }
      void main(){
        vec2 uv=vU; vec2 d=uv-uCenter; vec2 da=d*vec2(uAspect,1.);
        float r=length(da);
        vec3 c;
        if(uBlur>.004||uCA>.0004){
          c=vec3(0.); float w=0.;
          for(int i=0;i<8;i++){ float f=float(i)/7.; vec2 o=d*(-f*uBlur*smoothstep(.05,.6,r));
            vec2 ca=d*uCA*(1.+f);
            c.r+=texture2D(t,uv+o+ca).r; c.g+=texture2D(t,uv+o).g; c.b+=texture2D(t,uv+o-ca).b; w+=1.; }
          c/=w;
        } else c=texture2D(t,uv).rgb;
        c+=texture2D(b,uv).rgb*uBloom;
        c=tm(c*uExp);
        float l=dot(c,vec3(.3,.59,.11));
        c=mix(vec3(l),c,uSat*(1.-uMono));
        c=clamp(c,0.,1.);
        c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
        // 漫画の集中線
        if(uLines>.01){
          float a=atan(da.y,da.x)/6.2831853+.5; float tick=floor(uTime*16.);
          float k=0.;
          for(int j=0;j<2;j++){ float n=j==0?74.:131.; float id=floor(a*n); float f=abs(fract(a*n)-.5)*2.;
            float q=h(id+tick*7.+float(j)*31.); float start=.34+q*.4; float on=step(.52,h(id*3.1+tick+float(j)));
            k=max(k,on*smoothstep(start,start+.35,r)*smoothstep(.75*smoothstep(start,start+.8,r)+.05,0.,f)); }
          c=mix(c,vec3(1.),k*uLines);
        }
        c*=1.-uVig*smoothstep(.35,1.05,length((vU-.5)*vec2(mix(uAspect,1.,.6),1.))*1.25);
        c=mix(c,uFlash.rgb,uFlash.a);
        gl_FragColor=vec4(c,1.);
      }`);
    this.setSize(2, 2);
  }

  setSize(w, h) {
    this.dispose();
    const type = THREE.HalfFloatType;
    const opt = { type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(w, h, { ...opt, depthBuffer: true, samples: this.samples });
    this.mips = [];
    let mw = w;
    let mh = h;
    for (let i = 0; i < this.levels; i++) {
      mw = Math.max(2, Math.round(mw / (i === 0 ? 3 : 2)));
      mh = Math.max(2, Math.round(mh / (i === 0 ? 3 : 2)));
      this.mips.push(new THREE.WebGLRenderTarget(mw, mh, opt));
    }
    this.u.uAspect.value = w / h;
  }

  dispose() {
    if (this.main) this.main.dispose();
    for (const m of this.mips || []) m.dispose();
  }

  draw(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.scene, this.cam);
  }

  render(scene, camera) {
    const { r, mips } = this;
    r.setRenderTarget(this.main);
    r.clear();
    r.render(scene, camera);
    const auto = r.autoClear;
    r.autoClear = false;
    if (this.u.uBloom.value > 0.01) {
      this.mBright.uniforms.t.value = this.main.texture;
      this.mBright.uniforms.px.value.set(1 / this.main.width, 1 / this.main.height);
      this.draw(this.mBright, mips[0]);
      for (let i = 1; i < mips.length; i++) {
        this.mDown.uniforms.t.value = mips[i - 1].texture;
        this.mDown.uniforms.px.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height);
        this.draw(this.mDown, mips[i]);
      }
      for (let i = mips.length - 1; i > 0; i--) {
        this.mUp.uniforms.t.value = mips[i].texture;
        this.mUp.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height);
        this.mUp.uniforms.k.value = 0.85;
        this.draw(this.mUp, mips[i - 1]);
      }
    }
    this.u.t.value = this.main.texture;
    this.u.b.value = mips[0].texture;
    this.draw(this.mFinal, null);
    r.autoClear = auto;
  }
}
