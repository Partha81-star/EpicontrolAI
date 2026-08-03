import { useEffect, useRef } from 'react';
import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);

const COLORS = {
  S: '#3b82f6',
  E: '#f59e0b',
  I: '#ef4444',
  R: '#10b981',
  Rt: '#a78bfa',
};

export default function SeirChart({ seir, days, rtOnly = false }) {
  const canvasRef = useRef(null);
  const chartRef  = useRef(null);

  useEffect(() => {
    if (!seir || !canvasRef.current) return;
    if (chartRef.current) chartRef.current.destroy();

    const labels = Array.from({ length: seir.S.length }, (_, i) => i);

    const datasets = rtOnly
      ? [{ label: 'Effective Rt', data: seir.Rt, borderColor: COLORS.Rt, backgroundColor: 'rgba(167,139,250,0.08)', fill: true, tension: 0.4, pointRadius: 0, borderWidth: 2 }]
      : [
          { label: 'Susceptible', data: seir.S, borderColor: COLORS.S, backgroundColor: 'rgba(59,130,246,0.05)', fill: false, tension: 0.4, pointRadius: 0, borderWidth: 2 },
          { label: 'Exposed',     data: seir.E, borderColor: COLORS.E, backgroundColor: 'rgba(245,158,11,0.05)', fill: false, tension: 0.4, pointRadius: 0, borderWidth: 2 },
          { label: 'Infected',    data: seir.I, borderColor: COLORS.I, backgroundColor: 'rgba(239,68,68,0.12)',  fill: true,  tension: 0.4, pointRadius: 0, borderWidth: 3 },
          { label: 'Recovered',   data: seir.R, borderColor: COLORS.R, backgroundColor: 'rgba(16,185,129,0.05)', fill: false, tension: 0.4, pointRadius: 0, borderWidth: 2 },
        ];

    chartRef.current = new Chart(canvasRef.current, {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: '#94a3b8', font: { size: 12 } } },
          tooltip: { backgroundColor: '#1e293b', titleColor: '#f1f5f9', bodyColor: '#94a3b8', borderColor: 'rgba(255,255,255,0.1)', borderWidth: 1 },
          ...(rtOnly && {
            annotation: {
              annotations: {
                threshold: { type: 'line', yMin: 1, yMax: 1, borderColor: 'rgba(239,68,68,0.6)', borderWidth: 2, borderDash: [6,3], label: { content: 'Rt = 1.0', enabled: true, color: '#ef4444', font: { size: 11 } } }
              }
            }
          })
        },
        scales: {
          x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#475569', maxTicksLimit: 10 }, title: { display: true, text: 'Days', color: '#475569' } },
          y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#475569' }, title: { display: true, text: rtOnly ? 'Rt' : 'Population', color: '#475569' }, min: rtOnly ? 0 : undefined },
        },
      },
    });
    return () => { if (chartRef.current) chartRef.current.destroy(); };
  }, [seir, rtOnly]);

  return <canvas ref={canvasRef} />;
}
