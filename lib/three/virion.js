/**
 * Procedural 3D virion and particle field, rendered like a dark-field
 * fluorescence image: a noise-displaced membrane with a rim glow, instanced
 * spike proteins, an additive halo, and drifting "cells" coloured by SEIR state.
 */
import * as THREE from 'three';

export const STATE_COLORS = {
  s: new THREE.Color('#5B8CFF'),
  e: new THREE.Color('#F2C14E'),
  i: new THREE.Color('#FF4F6E'),
  r: new THREE.Color('#4BE39B'),
  v: new THREE.Color('#46D1E0'),
};

// 3D simplex noise: Ian McEwan, Ashima Arts (MIT).
const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;
  vec3 x2=x0-i2+C.yyy;
  vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);
  vec3 p1=vec3(a0.zw,h.y);
  vec3 p2=vec3(a1.xy,h.z);
  vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

const coreVertex = /* glsl */ `
${NOISE}
uniform float uTime;
uniform float uAmp;
varying vec3 vNormal;
varying vec3 vView;
varying float vNoise;
void main(){
  float n = snoise(position * 1.35 + vec3(uTime * 0.22));
  float n2 = snoise(position * 4.0 - vec3(uTime * 0.12));
  vNoise = n * 0.7 + n2 * 0.3;
  vec3 p = position + normal * (n * uAmp + n2 * uAmp * 0.25);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

const coreFragment = /* glsl */ `
uniform vec3 uCore;
uniform vec3 uRim;
uniform float uFade;
varying vec3 vNormal;
varying vec3 vView;
varying float vNoise;
void main(){
  float fres = pow(1.0 - max(dot(normalize(vNormal), normalize(vView)), 0.0), 2.4);
  vec3 deep = uCore * 0.16;
  vec3 base = mix(deep, uCore * 0.62, smoothstep(-0.6, 0.9, vNoise));
  float speck = smoothstep(0.55, 0.75, vNoise);
  vec3 col = base + uRim * fres * 1.7 + uCore * speck * 0.35;
  gl_FragColor = vec4(col * uFade, 1.0);
}`;

const spikeVertex = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
varying float vY;
void main(){
  vY = position.y;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

const spikeFragment = /* glsl */ `
uniform vec3 uBase;
uniform vec3 uTip;
uniform float uFade;
uniform float uIsHead;
varying vec3 vNormal;
varying vec3 vView;
varying float vY;
void main(){
  float fres = pow(1.0 - max(dot(normalize(vNormal), normalize(vView)), 0.0), 1.8);
  vec3 c = mix(uBase * 0.5, uTip * 0.8, uIsHead > 0.5 ? 1.0 : clamp(vY / 0.3, 0.0, 1.0));
  c += uTip * fres * (uIsHead > 0.5 ? 1.2 : 0.6);
  gl_FragColor = vec4(c * uFade, 1.0);
}`;

function fibonacciSphere(n) {
  const pts = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / Math.max(1, n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    pts.push(new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r));
  }
  return pts;
}

export function makeGlowTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.35)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.08)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * @returns {{ group: THREE.Group, update: (t:number)=>void, setHeat: (h:number)=>void, setSpikes: (n:number)=>void, dispose: ()=>void }}
 */
export function createVirion({ radius = 1.6, maxSpikes = 160, detail = 40, spikes = 80, fade = 1, glowTexture } = {}) {
  const group = new THREE.Group();
  const disposables = [];

  const coreGeo = new THREE.IcosahedronGeometry(radius, detail);
  const coreMat = new THREE.ShaderMaterial({
    vertexShader: coreVertex,
    fragmentShader: coreFragment,
    uniforms: {
      uTime: { value: 0 },
      uAmp: { value: radius * 0.045 },
      uCore: { value: STATE_COLORS.i.clone() },
      uRim: { value: STATE_COLORS.s.clone() },
      uFade: { value: fade },
    },
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  group.add(core);
  disposables.push(coreGeo, coreMat);

  // Spike proteins: stem + club-shaped head, as two instanced meshes.
  const stemLen = 0.3 * (radius / 1.6);
  const stemGeo = new THREE.CylinderGeometry(0.028 * radius / 1.6, 0.04 * radius / 1.6, stemLen, 6, 1);
  stemGeo.translate(0, stemLen / 2, 0);
  const headGeo = new THREE.SphereGeometry(0.105 * radius / 1.6, 12, 8);
  headGeo.scale(1, 0.72, 1);
  const spikeUniforms = (isHead) => ({
    uBase: { value: STATE_COLORS.i.clone() },
    uTip: { value: STATE_COLORS.e.clone() },
    uFade: { value: fade },
    uIsHead: { value: isHead ? 1 : 0 },
  });
  const stemMat = new THREE.ShaderMaterial({ vertexShader: spikeVertex, fragmentShader: spikeFragment, uniforms: spikeUniforms(false) });
  const headMat = new THREE.ShaderMaterial({ vertexShader: spikeVertex, fragmentShader: spikeFragment, uniforms: spikeUniforms(true) });
  const stems = new THREE.InstancedMesh(stemGeo, stemMat, maxSpikes);
  const heads = new THREE.InstancedMesh(headGeo, headMat, maxSpikes);
  stems.frustumCulled = false;
  heads.frustumCulled = false;
  group.add(stems, heads);
  disposables.push(stemGeo, headGeo, stemMat, headMat);

  let dirs = [];
  let phases = [];
  let count = 0;
  let grow = 1;
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  function setSpikes(n) {
    n = Math.max(6, Math.min(maxSpikes, Math.round(n)));
    if (n === count) return;
    count = n;
    dirs = fibonacciSphere(n);
    phases = dirs.map(() => Math.random() * Math.PI * 2);
    stems.count = n;
    heads.count = n;
    grow = 0.55;
  }
  setSpikes(spikes);

  // Halo
  let halo = null;
  if (glowTexture) {
    const haloMat = new THREE.SpriteMaterial({
      map: glowTexture, color: STATE_COLORS.i.clone(), transparent: true, opacity: 0.55 * fade,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    halo = new THREE.Sprite(haloMat);
    halo.scale.setScalar(radius * 5.2);
    halo.renderOrder = -1;
    group.add(halo);
    disposables.push(haloMat);
  }

  function update(t) {
    coreMat.uniforms.uTime.value = t;
    grow += (1 - grow) * 0.08;
    for (let k = 0; k < count; k++) {
      const d = dirs[k];
      const breathe = 1 + 0.09 * Math.sin(t * 1.6 + phases[k]);
      const len = breathe * grow;
      q.setFromUnitVectors(up, d);
      pos.copy(d).multiplyScalar(radius * 0.97);
      scl.set(1, len, 1);
      m.compose(pos, q, scl);
      stems.setMatrixAt(k, m);
      pos.copy(d).multiplyScalar(radius * 0.97 + stemLen * len + 0.03 * radius / 1.6);
      scl.set(grow, grow, grow);
      m.compose(pos, q, scl);
      heads.setMatrixAt(k, m);
    }
    stems.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
  }

  const TIP_COOL = new THREE.Color('#A9D4FF');
  const TIP_HOT = new THREE.Color('#FFD584');
  function setHeat(h) {
    // h in [0, 1]: low transmissibility glows blue at the rim, high glows red-amber.
    h = Math.min(1, Math.max(0, h));
    coreMat.uniforms.uRim.value.copy(STATE_COLORS.s).lerp(STATE_COLORS.e, h * 0.85);
    coreMat.uniforms.uCore.value.copy(STATE_COLORS.i).multiplyScalar(0.55 + h * 0.45);
    stemMat.uniforms.uBase.value.copy(STATE_COLORS.i);
    headMat.uniforms.uBase.value.copy(STATE_COLORS.i);
    headMat.uniforms.uTip.value.copy(TIP_COOL).lerp(TIP_HOT, h);
    stemMat.uniforms.uTip.value.copy(headMat.uniforms.uTip.value);
    coreMat.uniforms.uAmp.value = radius * (0.03 + h * 0.05);
    if (halo) {
      halo.material.color.copy(STATE_COLORS.s).lerp(STATE_COLORS.i, 0.4 + h * 0.6);
      halo.material.opacity = (0.3 + h * 0.35) * fade;
    }
  }
  setHeat(0.4);

  function dispose() {
    disposables.forEach(d => d.dispose());
    stems.dispose();
    heads.dispose();
  }

  return { group, update, setHeat, setSpikes, dispose };
}

const fieldVertex = /* glsl */ `
uniform float uTime;
uniform float uSize;
uniform float uPixelRatio;
attribute vec3 aSeed;
attribute vec3 aColor;
varying vec3 vColor;
varying float vDepth;
void main(){
  vec3 p = position;
  p.x += sin(uTime * (0.08 + aSeed.x * 0.12) + aSeed.y * 6.28) * (0.25 + aSeed.z * 0.6);
  p.y += cos(uTime * (0.06 + aSeed.y * 0.1) + aSeed.z * 6.28) * (0.25 + aSeed.x * 0.6);
  p.z += sin(uTime * (0.05 + aSeed.z * 0.08) + aSeed.x * 6.28) * 0.4;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float s = uSize * (0.5 + aSeed.z);
  gl_PointSize = s * uPixelRatio * (12.0 / -mv.z);
  vColor = aColor;
  vDepth = clamp((-mv.z - 3.0) / 22.0, 0.0, 1.0);
}`;

const fieldFragment = /* glsl */ `
uniform float uOpacity;
varying vec3 vColor;
varying float vDepth;
void main(){
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv);
  if (d > 0.5) discard;
  float core = smoothstep(0.5, 0.0, d);
  float ring = smoothstep(0.5, 0.38, d) - smoothstep(0.38, 0.26, d);
  float a = (core * core * 0.9 + ring * 0.35) * uOpacity * (1.0 - vDepth * 0.75);
  gl_FragColor = vec4(vColor * (0.7 + core * 0.6), a);
}`;

/** Drifting cells: mostly susceptible blue, some exposed, infected and recovered. */
export function createParticleField({ count = 1500, spread = [26, 16, 18], size = 6, opacity = 0.85, mix = [0.68, 0.08, 0.1, 0.14], pixelRatio = 1 } = {}) {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [STATE_COLORS.s, STATE_COLORS.e, STATE_COLORS.i, STATE_COLORS.r];
  const cum = mix.reduce((acc, v, i) => { acc.push((acc[i - 1] || 0) + v); return acc; }, []);
  for (let k = 0; k < count; k++) {
    positions[k * 3] = (Math.random() - 0.5) * spread[0];
    positions[k * 3 + 1] = (Math.random() - 0.5) * spread[1];
    positions[k * 3 + 2] = -Math.random() * spread[2] + 2;
    seeds[k * 3] = Math.random();
    seeds[k * 3 + 1] = Math.random();
    seeds[k * 3 + 2] = Math.random();
    const r = Math.random() * cum[cum.length - 1];
    const c = palette[cum.findIndex(v => r <= v)];
    colors[k * 3] = c.r; colors[k * 3 + 1] = c.g; colors[k * 3 + 2] = c.b;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.ShaderMaterial({
    vertexShader: fieldVertex,
    fragmentShader: fieldFragment,
    uniforms: {
      uTime: { value: 0 }, uSize: { value: size }, uOpacity: { value: opacity }, uPixelRatio: { value: pixelRatio },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {
    points,
    update: t => { mat.uniforms.uTime.value = t; },
    dispose: () => { geo.dispose(); mat.dispose(); },
  };
}

/**
 * Shared render loop: pauses when the canvas is off screen or the tab is
 * hidden, caps the frame rate, and renders a single still frame when the
 * user prefers reduced motion.
 */
export function runLoop({ canvas, render, fps = 60 }) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0;
  let visible = true;
  let last = 0;
  let t = 0;
  const minDt = 1000 / fps;
  const clockStart = performance.now();

  const frame = now => {
    raf = requestAnimationFrame(frame);
    if (now - last < minDt - 1) return;
    last = now;
    t = (now - clockStart) / 1000;
    render(t);
  };
  const start = () => { if (!raf && visible && !document.hidden && !reduce) raf = requestAnimationFrame(frame); };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };

  const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; visible ? start() : stop(); });
  io.observe(canvas);
  const onVis = () => (document.hidden ? stop() : start());
  document.addEventListener('visibilitychange', onVis);

  render(reduce ? 2.0 : 0);
  start();

  return {
    reduce,
    renderOnce: () => render(t || 2.0),
    dispose: () => { stop(); io.disconnect(); document.removeEventListener('visibilitychange', onVis); },
  };
}
