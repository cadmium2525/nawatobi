// three.js から使う分だけを抜き出して vendor/three.js を作る。
// 使うクラスを増やしたら NAMES に足して `npm run vendor`。
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const NAMES = `ACESFilmicToneMapping AddEquation AdditiveBlending BackSide BoxGeometry BufferAttribute BufferGeometry
CanvasTexture CapsuleGeometry CatmullRomCurve3 CircleGeometry Color ConeGeometry CustomBlending CylinderGeometry
DataTexture DirectionalLight DoubleSide DynamicDrawUsage ExtrudeGeometry Euler Fog Group HalfFloatType HemisphereLight
IcosahedronGeometry InstancedBufferAttribute InstancedBufferGeometry InstancedMesh LatheGeometry LinearFilter
LinearMipmapLinearFilter LinearSRGBColorSpace MathUtils Matrix4 Mesh MeshBasicMaterial MeshStandardMaterial NoBlending
NoToneMapping Object3D OneFactor OneMinusSrcAlphaFactor OrthographicCamera PCFShadowMap PerspectiveCamera
PlaneGeometry PMREMGenerator PointLight Quaternion RepeatWrapping RGBAFormat RingGeometry Scene ShaderMaterial Shape
SphereGeometry SRGBColorSpace TorusGeometry TubeGeometry UnsignedByteType Vector2 Vector3 Vector4 WebGLRenderer
WebGLRenderTarget`.split(/\s+/);

const { version } = JSON.parse(readFileSync('node_modules/three/package.json', 'utf8'));
await build({
  stdin: {
    contents: `export { ${NAMES.join(', ')} } from 'three';
      export { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2020',
  outfile: 'vendor/three.js',
  legalComments: 'none',
  banner: { js: `/* three.js r${version} (MIT License, Copyright 2010-2026 three.js authors) - tree-shaken build, see tools/vendor-three.mjs */` },
});
