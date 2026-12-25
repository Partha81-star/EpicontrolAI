import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { makeGlowTexture } from '../../lib/three/virion';
import { ROUTES } from '../../lib/spread';

const K = 0.42; // scene units per degree
const LON0 = 81.2;
const LAT0 = 21.2;
const H_MAX = 2.3; // column height at 15% of a city infected (square-root scale)

const proj = (lat, lon, y = 0) => new THREE.Vector3((lon - LON0) * K, y, -(lat - LAT0) * K);

const BLUE = new THREE.Color('#5B8CFF');
const AMBER = new THREE.Color('#F2C14E');
const RED = new THREE.Color('#FF4F6E');
const IDLE = new THREE.Color('#3A5866');

/** Prevalence → colour on a log ramp: blue (first cases) → amber → red (1 in 20 infected). */
export function rampColor(prev, out = new THREE.Color()) {
  if (prev <= 0) return out.copy(IDLE);
  const t = Math.min(1, Math.max(0, (Math.log10(prev) + 5) / (Math.log10(0.05) + 5)));
  return t < 0.5 ? out.copy(BLUE).lerp(AMBER, t * 2) : out.copy(AMBER).lerp(RED, (t - 0.5) * 2);
}

const gridVertex = /* glsl */ `
varying vec3 vWorld;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const gridFragment = /* glsl */ `
uniform float uK;
uniform vec2 uOrigin;
varying vec3 vWorld;
float line(float v, float step, float width){
  float f = abs(fract(v / step + 0.5) - 0.5) * step;
  float aa = fwidth(v) * 1.2;
  return 1.0 - smoothstep(width, width + aa, f);
}
void main(){
  float lon = vWorld.x / uK + uOrigin.x;
  float lat = -vWorld.z / uK + uOrigin.y;
  float minor = max(line(lon, 2.0, 0.015), line(lat, 2.0, 0.015));
  float major = max(line(lon, 10.0, 0.03), line(lat, 10.0, 0.03));
  float r = length(vWorld.xz - vec2(0.4, 0.4));
  float fade = 1.0 - smoothstep(3.5, 9.5, r);
  vec3 col = vec3(0.58, 0.78, 0.83);
  float a = (minor * 0.10 + major * 0.22) * fade;
  gl_FragColor = vec4(col, a);
}`;

/**
 * @param {object} props
 * @param {Array} props.cities   city records with lat, lon, pop
 * @param {number[]} props.prevalence  infected share per city for the shown day
 * @param {number[]} props.flows       per-city share used to colour travellers leaving it
 * @param {string} props.seedId
 * @param {(id: string) => void} props.onPick
 */
export default function SpreadMap3D({ cities, prevalence, seedId, onPick }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const labelRefs = useRef([]);
  const stateRef = useRef({ prevalence, seedId });
  stateRef.current.prevalence = prevalence;
  stateRef.current.seedId = seedId;
  const apiRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return undefined;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      return undefined;
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x06121a, 14, 30);
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(0.9, 10.4, 10.6);

    const controls = new OrbitControls(camera, canvas);
    controls.target.set(0.9, 0, 0.9);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 6;
    controls.maxDistance = 20;
    controls.maxPolarAngle = 1.2;
    controls.enablePan = false;
    controls.rotateSpeed = 0.6;
    controls.update();

    const disposables = [];
    const glow = makeGlowTexture();
    disposables.push(glow);

    // Lat/lon grid
    const gridGeo = new THREE.PlaneGeometry(30, 30, 1, 1);
    gridGeo.rotateX(-Math.PI / 2);
    const gridMat = new THREE.ShaderMaterial({
      vertexShader: gridVertex, fragmentShader: gridFragment, transparent: true, depthWrite: false,
      uniforms: { uK: { value: K }, uOrigin: { value: new THREE.Vector2(LON0, LAT0) } },
    });
    scene.add(new THREE.Mesh(gridGeo, gridMat));
    disposables.push(gridGeo, gridMat);

    // Cities
    const colGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 1);
    colGeo.translate(0, 0.5, 0);
    const ringGeo = new THREE.RingGeometry(0.85, 1, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const discGeo = new THREE.PlaneGeometry(1, 1);
    discGeo.rotateX(-Math.PI / 2);
    disposables.push(colGeo, ringGeo, discGeo);

    const nodes = cities.map(c => {
      const base = proj(c.lat, c.lon);
      const radius = 0.06 + 0.12 * Math.sqrt(c.pop / 32_000_000);
      const colMat = new THREE.MeshBasicMaterial({ color: IDLE.clone(), transparent: true, opacity: 0.92 });
      const col = new THREE.Mesh(colGeo, colMat);
      col.position.copy(base);
      col.scale.set(radius, 0.001, radius);
      const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#A3BAC1'), transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.copy(base).setY(0.005);
      ring.scale.setScalar(radius * 1.9);
      const discMat = new THREE.MeshBasicMaterial({ map: glow, color: IDLE.clone(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.copy(base).setY(0.01);
      const capMat = new THREE.SpriteMaterial({ map: glow, color: IDLE.clone(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const cap = new THREE.Sprite(capMat);
      cap.position.copy(base);
      scene.add(col, ring, disc, cap);
      disposables.push(colMat, ringMat, discMat, capMat);
      return { c, base, radius, col, ring, disc, cap, height: 0.001, target: 0.001, color: IDLE.clone(), targetColor: IDLE.clone() };
    });

    // Routes and travellers
    const routes = ROUTES.map(r => {
      const a = nodes[r.a].base;
      const b = nodes[r.b].base;
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.y = a.distanceTo(b) * 0.28;
      const curve = new THREE.QuadraticBezierCurve3(a.clone().setY(0.02), mid, b.clone().setY(0.02));
      const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(48));
      const mat = new THREE.LineBasicMaterial({ color: new THREE.Color('#94C8D4'), transparent: true, opacity: 0.1 + Math.min(0.25, r.weight * 0.6), depthWrite: false });
      scene.add(new THREE.Line(geo, mat));
      disposables.push(geo, mat);
      return { ...r, curve };
    });
    const PER_ROUTE = 4;
    const travellers = [];
    routes.forEach((r, k) => {
      for (let q = 0; q < PER_ROUTE; q++) {
        const forward = q % 2 === 0;
        travellers.push({ route: k, t: Math.random(), speed: 0.0025 + Math.random() * 0.002, from: forward ? r.a : r.b, forward });
      }
    });
    const tPos = new Float32Array(travellers.length * 3);
    const tCol = new Float32Array(travellers.length * 3);
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
    tGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
    const tMat = new THREE.PointsMaterial({ size: 0.22, map: glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    const tPoints = new THREE.Points(tGeo, tMat);
    tPoints.frustumCulled = false;
    scene.add(tPoints);
    disposables.push(tGeo, tMat);

    const layout = () => {
      const w = wrap.clientWidth || 1;
      const h = wrap.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = camera.aspect < 0.9 ? 50 : 36;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(layout);
    ro.observe(wrap);
    layout();

    const tmp = new THREE.Vector3();
    const tmpC = new THREE.Color();

    function applyData() {
      const { prevalence: prev, seedId: sid } = stateRef.current;
      nodes.forEach((n, i) => {
        const p = prev?.[i] || 0;
        // Square-root scale: early outbreaks are visible, peaks stay on screen.
        n.target = p > 0 ? 0.02 + H_MAX * Math.sqrt(Math.min(p, 0.25) / 0.15) : 0.001;
        rampColor(p, n.targetColor);
        n.isSeed = n.c.id === sid;
      });
    }
    applyData();

    let t0 = performance.now();
    function render(animate = true) {
      const now = performance.now();
      const t = (now - t0) / 1000;
      const k = animate ? 0.18 : 1;
      const prev = stateRef.current.prevalence || [];
      nodes.forEach((n, i) => {
        n.height += (n.target - n.height) * k;
        n.color.lerp(n.targetColor, k);
        n.col.scale.y = Math.max(0.001, n.height);
        n.col.material.color.copy(n.color);
        const p = prev[i] || 0;
        const lit = p > 0 ? Math.min(1, 0.35 + (Math.log10(p) + 5) / 5) : 0;
        n.disc.material.color.copy(n.color);
        n.disc.material.opacity = lit * 0.8;
        n.disc.scale.setScalar(n.radius * (6 + lit * 6));
        n.cap.material.color.copy(n.color);
        n.cap.material.opacity = lit * 0.9;
        n.cap.position.y = n.height + 0.02;
        n.cap.scale.setScalar(n.radius * (3 + lit * 3));
        if (n.isSeed) {
          const pulse = reduce ? 0.5 : (Math.sin(t * 3) + 1) / 2;
          n.ring.material.color.set('#FF4F6E');
          n.ring.material.opacity = 0.5 + pulse * 0.4;
          n.ring.scale.setScalar(n.radius * (2.2 + pulse * 0.8));
        } else {
          n.ring.material.color.set('#A3BAC1');
          n.ring.material.opacity = 0.3;
          n.ring.scale.setScalar(n.radius * 1.9);
        }
      });

      travellers.forEach((tr, q) => {
        if (animate && !reduce) tr.t = (tr.t + tr.speed) % 1;
        const r = routes[tr.route];
        r.curve.getPoint(tr.forward ? tr.t : 1 - tr.t, tmp);
        tPos[q * 3] = tmp.x; tPos[q * 3 + 1] = tmp.y; tPos[q * 3 + 2] = tmp.z;
        const p = prev[tr.from] || 0;
        if (p > 0) rampColor(p, tmpC); else tmpC.set('#7FA6B3').multiplyScalar(0.6);
        tCol[q * 3] = tmpC.r; tCol[q * 3 + 1] = tmpC.g; tCol[q * 3 + 2] = tmpC.b;
      });
      tGeo.attributes.position.needsUpdate = true;
      tGeo.attributes.color.needsUpdate = true;

      controls.update();
      renderer.render(scene, camera);

      // HTML labels follow the top of each column.
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      nodes.forEach((n, i) => {
        const el = labelRefs.current[i];
        if (!el) return;
        tmp.copy(n.base).setY(n.height + 0.12);
        tmp.project(camera);
        const x = (tmp.x * 0.5 + 0.5) * w;
        const y = (-tmp.y * 0.5 + 0.5) * h;
        const behind = tmp.z > 1;
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
        el.style.opacity = behind ? '0' : '1';
      });
    }

    let raf = 0;
    let visible = true;
    const frame = () => { raf = requestAnimationFrame(frame); render(true); };
    const start = () => { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame); };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; visible ? start() : stop(); });
    io.observe(canvas);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', onVis);
    if (reduce) {
      controls.addEventListener('change', () => render(false));
      render(false);
    } else start();

    apiRef.current = { update: () => { applyData(); if (reduce) render(false); } };

    return () => {
      stop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      controls.dispose();
      disposables.forEach(d => d.dispose());
      renderer.dispose();
      apiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { apiRef.current?.update(); }, [prevalence, seedId]);

  return (
    <div ref={wrapRef} style={{ position: 'absolute', inset: 0 }}>
      <canvas ref={canvasRef} aria-label="3D map of Indian cities. Column height shows the share of each city currently infected; arcs are the busiest travel routes. Drag to rotate, scroll to zoom." role="img" />
      <div className="city-labels">
        {cities.map((c, i) => {
          const p = prevalence?.[i] || 0;
          return (
            <button
              key={c.id}
              ref={el => { labelRefs.current[i] = el; }}
              className={`city-label ${c.id === seedId ? 'seed' : p > 0.001 ? 'hot' : ''}`}
              onClick={() => onPick?.(c.id)}
              title={`Start the outbreak in ${c.name}`}
              tabIndex={-1}
            >
              {c.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
