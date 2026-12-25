import { useEffect, useRef, useState } from 'react';

const COLORS = ['#5B8CFF', '#F2C14E', '#FF4F6E', '#4BE39B', '#46D1E0'];
const S = 0, E = 1, I = 2, R = 3, V = 4;
const N = 420;
const SEED = 4;
const RADIUS = 0.022;      // infection radius, as a share of dish diameter
const SPEED = 0.0016;      // per tick, share of dish diameter
const P_INFECT = 0.06;     // per contact per tick
const E_TICKS = [50, 90];
const I_TICKS = [150, 230];

function rand(a, b) { return a + Math.random() * (b - a); }

function makeSprite(color, size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, '#ffffff');
  grd.addColorStop(0.18, color);
  grd.addColorStop(0.45, color + '66');
  grd.addColorStop(1, color + '00');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return c;
}

function createAgents() {
  const agents = [];
  for (let k = 0; k < N; k++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 0.47;
    const dir = Math.random() * Math.PI * 2;
    agents.push({
      x: 0.5 + Math.cos(a) * r, y: 0.5 + Math.sin(a) * r,
      dir, child: Math.random() < 0.25, state: S, t: 0,
    });
  }
  for (let k = 0; k < SEED; k++) {
    agents[k].state = I;
    agents[k].t = Math.round(rand(...I_TICKS));
  }
  return agents;
}

/**
 * Agent-based outbreak in a petri dish. Each dot is a person; red dots are
 * contagious. Interventions change behaviour live:
 *   mask: −40% chance of infection per contact
 *   school: children (a quarter of dots) almost stop moving
 *   isolate: contagious people stop moving and transmit far less
 *   vaccine: susceptible people are steadily immunised
 */
export default function PetriDish({ measures, resetKey, onStats }) {
  const dishRef = useRef(null);
  const chartRef = useRef(null);
  const measuresRef = useRef(measures);
  const statsCb = useRef(onStats);
  const [over, setOver] = useState(null);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);

  measuresRef.current = measures;
  statsCb.current = onStats;

  useEffect(() => {
    const dish = dishRef.current;
    const chart = chartRef.current;
    if (!dish || !chart) return undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctx = dish.getContext('2d');
    const cctx = chart.getContext('2d');
    const sprites = COLORS.map(c => makeSprite(c, 32));
    let agents = createAgents();
    let history = [];
    let tick = 0;
    let raf = 0;
    let visible = true;
    let finished = false;
    setOver(null);
    pausedRef.current = reduce;
    setPaused(reduce);

    let size = 0;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      size = dish.clientWidth;
      dish.width = size * dpr;
      dish.height = size * dpr;
      chart.width = chart.clientWidth * dpr;
      chart.height = chart.clientHeight * dpr;
      draw();
      drawChart();
    };

    const grid = new Map();
    const cell = RADIUS;
    const key = (cx, cy) => cx * 1000 + cy;

    function step() {
      const m = measuresRef.current || {};
      const pInf = P_INFECT * (m.mask ? 0.6 : 1);
      grid.clear();
      for (let k = 0; k < agents.length; k++) {
        const a = agents[k];
        if (a.state !== S) continue;
        const kk = key(Math.floor(a.x / cell), Math.floor(a.y / cell));
        const list = grid.get(kk);
        if (list) list.push(k); else grid.set(kk, [k]);
      }
      for (const a of agents) {
        // movement
        let sp = SPEED;
        if (m.school && a.child) sp *= 0.08;
        if (m.isolate && a.state === I && a.t < I_TICKS[0] * 0.85) sp *= 0.05;
        a.dir += (Math.random() - 0.5) * 0.5;
        a.x += Math.cos(a.dir) * sp;
        a.y += Math.sin(a.dir) * sp;
        const dx = a.x - 0.5, dy = a.y - 0.5;
        const d = Math.hypot(dx, dy);
        if (d > 0.475) {
          a.x = 0.5 + (dx / d) * 0.475;
          a.y = 0.5 + (dy / d) * 0.475;
          a.dir = Math.atan2(-dy, -dx) + (Math.random() - 0.5) * 1.2;
        }
        // disease progression
        if (a.state === E && --a.t <= 0) { a.state = I; a.t = Math.round(rand(...I_TICKS)); }
        else if (a.state === I && --a.t <= 0) { a.state = R; }
        else if (a.state === S && m.vaccine && Math.random() < 0.0035) { a.state = V; }
      }
      // transmission
      for (const a of agents) {
        if (a.state !== I) continue;
        const isolated = m.isolate && a.t < I_TICKS[0] * 0.85;
        const p = pInf * (isolated ? 0.25 : 1);
        const cx = Math.floor(a.x / cell), cy = Math.floor(a.y / cell);
        for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
          const list = grid.get(key(cx + ox, cy + oy));
          if (!list) continue;
          for (const idx of list) {
            const b = agents[idx];
            if (b.state !== S) continue;
            if ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 < RADIUS * RADIUS && Math.random() < p) {
              b.state = E;
              b.t = Math.round(rand(...E_TICKS));
            }
          }
        }
      }
      tick++;
      if (tick % 6 === 0) {
        const c = [0, 0, 0, 0, 0];
        for (const a of agents) c[a.state]++;
        history.push(c);
        if (history.length > 400) history.shift();
        if (tick % 12 === 0) statsCb.current?.({ s: c[S], e: c[E], i: c[I], r: c[R], v: c[V], n: N });
        if (c[E] + c[I] === 0 && !finished) {
          finished = true;
          // Nobody dies in the dish, so everyone recovered is everyone ever infected.
          setOver({ infected: c[R], share: c[R] / N, vaccinated: c[V] });
        }
      }
    }

    function draw() {
      const W = dish.width;
      ctx.clearRect(0, 0, W, W);
      // dish: glass rim and faint agar glow
      const g = ctx.createRadialGradient(W / 2, W / 2, W * 0.1, W / 2, W / 2, W * 0.5);
      g.addColorStop(0, 'rgba(91,140,255,0.06)');
      g.addColorStop(1, 'rgba(91,140,255,0.015)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(W / 2, W / 2, W * 0.495, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(148,200,212,0.28)';
      ctx.lineWidth = 1.5 * dpr;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(148,200,212,0.10)';
      ctx.beginPath(); ctx.arc(W / 2, W / 2, W * 0.47, 0, Math.PI * 2); ctx.stroke();

      const m = measuresRef.current || {};
      const dot = W * 0.032;
      // infection zones
      ctx.fillStyle = 'rgba(255,79,110,0.07)';
      for (const a of agents) {
        if (a.state !== I) continue;
        ctx.beginPath(); ctx.arc(a.x * W, a.y * W, RADIUS * W, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalCompositeOperation = 'lighter';
      for (const a of agents) {
        const s = a.state === I ? dot * 1.35 : dot;
        ctx.drawImage(sprites[a.state], a.x * W - s / 2, a.y * W - s / 2, s, s);
      }
      ctx.globalCompositeOperation = 'source-over';
      // isolated cases get a ring
      if (m.isolate) {
        ctx.strokeStyle = 'rgba(230,240,241,0.5)';
        ctx.lineWidth = 1 * dpr;
        for (const a of agents) {
          if (a.state === I && a.t < I_TICKS[0] * 0.85) {
            ctx.beginPath(); ctx.arc(a.x * W, a.y * W, dot * 0.55, 0, Math.PI * 2); ctx.stroke();
          }
        }
      }
    }

    function drawChart() {
      const W = chart.width, H = chart.height;
      cctx.clearRect(0, 0, W, H);
      // Faint track for the part of the timeline still to come.
      cctx.fillStyle = 'rgba(148, 200, 212, 0.07)';
      cctx.fillRect(0, 0, W, H);
      if (!history.length) return;
      const n = Math.max(history.length, 120);
      const bw = W / n;
      const order = [I, E, R, V, S];
      for (let k = 0; k < history.length; k++) {
        let y = H;
        for (const st of order) {
          const h = (history[k][st] / N) * H;
          cctx.fillStyle = COLORS[st] + (st === S ? '55' : 'dd');
          cctx.fillRect(k * bw, y - h, Math.ceil(bw) + 0.5, h);
          y -= h;
        }
      }
    }

    const frame = () => {
      raf = requestAnimationFrame(frame);
      if (pausedRef.current || finished) return;
      step();
      draw();
      if (tick % 6 === 0) drawChart();
    };
    const start = () => { if (!raf && visible) raf = requestAnimationFrame(frame); };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; visible ? start() : stop(); });
    io.observe(dish);
    const ro = new ResizeObserver(resize);
    ro.observe(dish);
    resize();
    start();

    return () => { stop(); io.disconnect(); ro.disconnect(); };
  }, [resetKey]);

  const togglePause = () => { pausedRef.current = !pausedRef.current; setPaused(pausedRef.current); };

  return (
    <div className="petri-stage">
      <div className="dish-wrap">
        <canvas ref={dishRef} className="dish-canvas" role="img" aria-label="Animated simulation of 420 people moving in a dish; infected people turn red and spread the disease to those nearby." />
        {(over || paused) && (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
            <div style={{ background: 'rgba(6,18,26,0.82)', border: '1px solid var(--line-2)', borderRadius: 14, padding: '16px 20px', maxWidth: 280, textAlign: 'left', pointerEvents: 'auto' }}>
              {over ? (
                <>
                  <div className="num" style={{ fontSize: '2rem', fontWeight: 700, lineHeight: 1 }}>{Math.round(over.share * 100)}%</div>
                  <p className="small muted" style={{ marginTop: 6 }}>
                    of people caught it before the outbreak burned out ({over.infected} of {N}
                    {over.vaccinated ? `; ${over.vaccinated} were vaccinated first` : ''}).
                  </p>
                </>
              ) : (
                <>
                  <p className="small muted" style={{ marginBottom: 10 }}>The simulation is paused.</p>
                  <button className="btn btn-primary btn-sm" onClick={togglePause}>Start the outbreak</button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="dish-foot">
        <canvas ref={chartRef} className="dish-chart" style={{ width: '100%' }} aria-hidden="true" />
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
          <span className="xsmall dim">Share of people in each state over time</span>
          {!over && <button className="xsmall muted" onClick={togglePause} style={{ textDecoration: 'underline' }}>{paused ? 'Resume' : 'Pause'}</button>}
        </div>
      </div>
    </div>
  );
}
