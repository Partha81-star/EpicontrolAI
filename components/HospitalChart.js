import { useEffect, useRef } from 'react';
import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);

export default function HospitalChart({ daily }) {
  const canvasRef = useRef(null);
  const chartRef  = useRef(null);

  useEffect(() => {
    if (!daily || !canvasRef.current) return;
    if (chartRef.current) chartRef.current.destroy();

    const labels = Array.from({ length: daily.length }, (_, i) => i);
    const colors = daily.map(v => v > 150 ? '#ef4444' : v > 100 ? '#f97316' : v > 70 ? '#f59e0b' : '#10b981');

    chartRef.current = new Chart(canvasRef.current, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'ICU Occupancy %',
          data: daily,
          backgroundColor: colors,
          borderRadius: 2,
          barPercentage: 0.95,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { backgroundColor: '#1e293b', titleColor: '#f1f5f9', bodyColor: '#94a3b8', callbacks: { label: ctx => `${ctx.parsed.y.toFixed(1)}% of ICU capacity` } },
          annotation: { annotations: { line100: { type: 'line', yMin: 100, yMax: 100, borderColor: 'rgba(239,68,68,0.8)', borderWidth: 2, borderDash: [5,3], label: { content: '100% Capacity', enabled: true, color: '#ef4444', font: { size: 10 } } } } },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#475569', maxTicksLimit: 8 }, title: { display: true, text: 'Days', color: '#475569' } },
          y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#475569', callback: v => v + '%' }, title: { display: true, text: 'ICU Load %', color: '#475569' }, min: 0 },
        },
      },
    });
    return () => { if (chartRef.current) chartRef.current.destroy(); };
  }, [daily]);

  return <canvas ref={canvasRef} />;
}
