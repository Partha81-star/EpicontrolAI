import { useEffect, useRef } from 'react';
import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);

const PALETTE = [
  '#ef4444', // Red (No Intervention)
  '#3b82f6', // Blue (Masks Only)
  '#f59e0b', // Amber (School Closure)
  '#8b5cf6', // Purple (Vaccination Only)
  '#10b981', // Emerald (Full Intervention)
];

export default function CompareChart({ comparison }) {
  const canvasRef = useRef(null);
  const chartRef  = useRef(null);

  useEffect(() => {
    if (!comparison || !canvasRef.current) return;
    if (chartRef.current) chartRef.current.destroy();

    const names = Object.keys(comparison);
    if (names.length === 0) return;

    // Use the length of infected series from the first policy
    const dataLen = comparison[names[0]].seir.I.length;
    const labels = Array.from({ length: dataLen }, (_, i) => i);

    const datasets = names.map((name, i) => ({
      label: name,
      data: comparison[name].seir.I,
      borderColor: PALETTE[i % PALETTE.length],
      backgroundColor: 'transparent',
      borderWidth: name.includes('Full') || name.includes('No') ? 3 : 1.5,
      borderDash: name.includes('No') ? [6, 4] : [],
      pointRadius: 0,
      tension: 0.4,
    }));

    chartRef.current = new Chart(canvasRef.current, {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: '#94a3b8', font: { size: 11 } } },
          tooltip: { backgroundColor: '#1e293b', titleColor: '#f1f5f9', bodyColor: '#94a3b8' },
        },
        scales: {
          x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#475569', maxTicksLimit: 10 }, title: { display: true, text: 'Days', color: '#475569' } },
          y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#475569' }, title: { display: true, text: 'Active Infections', color: '#475569' } },
        },
      },
    });
    return () => { if (chartRef.current) chartRef.current.destroy(); };
  }, [comparison]);

  return <canvas ref={canvasRef} />;
}
