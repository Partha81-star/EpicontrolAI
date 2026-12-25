import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { createVirion, createParticleField, makeGlowTexture, runLoop } from '../../lib/three/virion';

export function heatFromR0(r0) {
  const lo = Math.log(0.5);
  const hi = Math.log(8);
  return Math.min(1, Math.max(0, (Math.log(Math.max(0.5, r0)) - lo) / (hi - lo)));
}

export default function VirionHero({ r0 = 2.5, className }) {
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

    const drifters = Array.from({ length: 5 }, (_, k) => {
      // Drifters stay in the right half and far back, clear of the headline.
      const v = createVirion({ radius: 0.35 + Math.random() * 0.25, detail: 6, maxSpikes: 40, spikes: 32, fade: 0.35 + Math.random() * 0.2, glowTexture: glow });
      v.setHeat(0.25 + Math.random() * 0.5);
      const spots = [[2, 4.2], [9, 3.5], [11, -2], [4, -4.6], [13, 5]];
      v.base = new THREE.Vector3(spots[k][0], spots[k][1], -6 - Math.random() * 7);
      v.phase = k * 1.7;
      v.group.position.copy(v.base);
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
    const layout = () => {
      const w = canvas.clientWidth || 1;
      const h = canvas.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const viewH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const viewW = viewH * camera.aspect;
      if (camera.aspect > 1.15) {
        rig.position.set(viewW * 0.25, viewH * 0.1, 0);
        rig.scale.setScalar(Math.min(1.15, viewH / 7.8));
      } else {
        rig.position.set(viewW * 0.14, viewH * 0.31, -1);
        rig.scale.setScalar(Math.min(0.9, viewW / 7.5));
      }
    };
    const ro = new ResizeObserver(layout);
    ro.observe(canvas);
    layout();

    const render = t => {
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;
      hero.update(t);
      hero.group.rotation.y = t * (0.08 + heat * 0.14) + pointer.x * 0.35;
      hero.group.rotation.x = Math.sin(t * 0.21) * 0.12 + pointer.y * 0.22;
      rig.position.y += (Math.sin(t * 0.6) * 0.06 - (rig.userData.bob || 0));
      rig.userData.bob = Math.sin(t * 0.6) * 0.06;
      field.update(t);
      field.points.rotation.y = pointer.x * 0.05;
      field.points.rotation.x = pointer.y * 0.03;
      for (const d of drifters) {
        d.update(t * 0.8 + d.phase);
        d.group.position.set(
          d.base.x + Math.sin(t * 0.13 + d.phase) * 1.2,
          d.base.y + Math.cos(t * 0.11 + d.phase) * 0.8,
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
