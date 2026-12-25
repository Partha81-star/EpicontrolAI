import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { createVirion, createParticleField, makeGlowTexture, runLoop } from '../../lib/three/virion';

/**
 * Quiet ambient scene behind the Lab and other tool pages: drifting cells and
 * a few distant virions. Capped at 30 fps and pixel ratio 1 so it never
 * competes with the charts for the GPU.
 */
export default function FieldBackground({ heat = 0.4 }) {
  const canvasRef = useRef(null);
  const heatRef = useRef(heat);
  const apiRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'low-power' });
    } catch {
      return undefined;
    }
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(0, 0, 12);

    const glow = makeGlowTexture();
    const field = createParticleField({ count: 650, spread: [36, 22, 22], size: 6, opacity: 0.55 });
    scene.add(field.points);

    const virions = [
      // Kept to the corners and far back so they never sit behind controls.
      { pos: [12, -7, -12], r: 1.2 },
      { pos: [-13, 6, -16], r: 1.4 },
      { pos: [3, -11, -18], r: 1.0 },
    ].map(({ pos, r }, k) => {
      const v = createVirion({ radius: r, detail: 10, maxSpikes: 50, spikes: 40, fade: 0.34, glowTexture: glow });
      v.setHeat(heatRef.current);
      v.base = new THREE.Vector3(...pos);
      v.phase = k * 2.1;
      scene.add(v.group);
      return v;
    });

    const layout = () => {
      const w = canvas.clientWidth || 1;
      const h = canvas.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(layout);
    ro.observe(canvas);
    layout();

    const render = t => {
      field.update(t);
      for (const v of virions) {
        v.update(t + v.phase);
        v.group.position.set(v.base.x + Math.sin(t * 0.07 + v.phase) * 1.4, v.base.y + Math.cos(t * 0.05 + v.phase) * 1.0, v.base.z);
        v.group.rotation.y = t * 0.1 + v.phase;
        v.group.rotation.x = t * 0.04;
      }
      renderer.render(scene, camera);
    };
    const loop = runLoop({ canvas, render, fps: 30 });
    apiRef.current = {
      setHeat: h => { virions.forEach(v => v.setHeat(h)); if (loop.reduce) loop.renderOnce(); },
    };

    return () => {
      loop.dispose();
      ro.disconnect();
      virions.forEach(v => v.dispose());
      field.dispose();
      glow.dispose();
      renderer.dispose();
      apiRef.current = null;
    };
  }, []);

  useEffect(() => { heatRef.current = heat; apiRef.current?.setHeat(heat); }, [heat]);

  return (
    <div className="field-bg" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
