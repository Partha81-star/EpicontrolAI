import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { createVirion, createParticleField, makeGlowTexture, runLoop } from '../../lib/three/virion';

export function heatFromR0(r0) {
  const lo = Math.log(0.5);
  const hi = Math.log(8);
  return Math.min(1, Math.max(0, (Math.log(Math.max(0.5, r0)) - lo) / (hi - lo)));
}

// Silhouette radius of the hero virion (core, stems and heads) at scale 1.
const VIRION_EXTENT = 2.25;
// Share of the stage the virion fills, leaving air around the spikes.
const STAGE_FILL = 0.86;
// Background virions as [x, y, z]: x and y are fractions of the half-view at
// that depth, so they land in the same gaps at every screen size.
const DRIFT_WIDE = [[0.1, 0.62, -7], [0.12, -0.64, -9], [-0.42, -0.82, -12]];
// Narrow screens have one free corner above the headline; the rest wait off screen.
const DRIFT_NARROW = [[-0.68, 0.5, -9], [1.8, 0, -12], [1.8, 0.5, -12]];

/**
 * The hero virion is fitted inside `stageRef`, an empty element the page lays
 * out with CSS, so the 3D scene never overlaps the text or the R₀ card.
 */
export default function VirionHero({ r0 = 2.5, className, stageRef }) {
  const canvasRef = useRef(null);
  const apiRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return undefined; // no WebGL: the hero still reads well on its gradient
    }
    const pr = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(pr);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(0, 0, 11);

    const glow = makeGlowTexture();
    const hero = createVirion({ radius: 1.6, detail: 40, maxSpikes: 220, spikes: 90, glowTexture: glow });
    const rig = new THREE.Group();
    rig.add(hero.group);
    scene.add(rig);

    const field = createParticleField({ count: 1400, spread: [30, 18, 20], size: 7, pixelRatio: pr });
    scene.add(field.points);

    const drifters = DRIFT_WIDE.map((_, k) => {
      const v = createVirion({ radius: 0.4 + k * 0.08, detail: 6, maxSpikes: 40, spikes: 32, fade: 0.32 + k * 0.06, glowTexture: glow });
      v.setHeat(0.3 + k * 0.2);
      v.base = new THREE.Vector3();
      v.phase = k * 1.7;
      scene.add(v.group);
      return v;
    });

    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointer = e => {
      pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointer, { passive: true });

    let heat = heatFromR0(r0);
    const base = new THREE.Vector3();
    const layout = () => {
      const w = canvas.clientWidth || 1;
      const h = canvas.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const viewH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const viewW = viewH * camera.aspect;
      const stage = stageRef?.current?.getBoundingClientRect();
      if (stage && stage.width > 0 && stage.height > 0) {
        const pxPerUnit = h / viewH;
        const box = canvas.getBoundingClientRect();
        const cx = stage.left + stage.width / 2 - box.left;
        const cy = stage.top + stage.height / 2 - box.top;
        base.set((cx - w / 2) / pxPerUnit, (h / 2 - cy) / pxPerUnit, 0);
        const radius = (Math.min(stage.width, stage.height) / 2) * STAGE_FILL / pxPerUnit;
        rig.scale.setScalar(radius / VIRION_EXTENT);
      } else {
        base.set(viewW * 0.25, viewH * 0.1, 0);
        rig.scale.setScalar(Math.min(0.9, viewH / 9));
      }
      rig.position.copy(base);
      const spots = w <= 1080 ? DRIFT_NARROW : DRIFT_WIDE;
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      drifters.forEach((d, k) => {
        const [nx, ny, z] = spots[k];
        const halfH = (camera.position.z - z) * tanHalf;
        d.base.set(nx * halfH * camera.aspect, ny * halfH, z);
      });
    };
    const ro = new ResizeObserver(layout);
    ro.observe(canvas);
    if (stageRef?.current) ro.observe(stageRef.current);
    layout();

    const render = t => {
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;
      hero.update(t);
      hero.group.rotation.y = t * (0.08 + heat * 0.14) + pointer.x * 0.35;
      hero.group.rotation.x = Math.sin(t * 0.21) * 0.12 + pointer.y * 0.22;
      rig.position.set(base.x, base.y + Math.sin(t * 0.6) * 0.06, base.z);
      field.update(t);
      field.points.rotation.y = pointer.x * 0.05;
      field.points.rotation.x = pointer.y * 0.03;
      for (const d of drifters) {
        d.update(t * 0.8 + d.phase);
        d.group.position.set(
          d.base.x + Math.sin(t * 0.13 + d.phase) * 0.5,
          d.base.y + Math.cos(t * 0.11 + d.phase) * 0.35,
          d.base.z,
        );
        d.group.rotation.y = t * 0.2 + d.phase;
        d.group.rotation.z = t * 0.07;
      }
      renderer.render(scene, camera);
    };
    const loop = runLoop({ canvas, render, fps: 60 });

    apiRef.current = {
      setR0: value => {
        heat = heatFromR0(value);
        hero.setHeat(heat);
        hero.setSpikes(46 + value * 20);
        if (loop.reduce) loop.renderOnce();
      },
    };
    apiRef.current.setR0(r0);

    return () => {
      loop.dispose();
      ro.disconnect();
      window.removeEventListener('pointermove', onPointer);
      hero.dispose();
      drifters.forEach(d => d.dispose());
      field.dispose();
      glow.dispose();
      renderer.dispose();
      apiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { apiRef.current?.setR0(r0); }, [r0]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
