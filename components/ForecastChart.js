import { useEffect, useRef } from 'react';
import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);

export default function ForecastChart({ seir, forecast }) {
  const canvasRef = useRef(null);
  const chartRef  = useRef(null);

  useEffect(() => {
    if (!seir || !forecast || !canvasRef.current) return;
    if (chartRef.current) chartRef.current.destroy();

    const n            = seir.I.length;
    const histLabels   = Array.from({ length: n }, (_, i) => i);
    const futureLabels = forecast.future_days;
    const allLabels    = [...histLabels, ...futureLabels];

    // Pad historical with nulls for future positions
    const histPad = [...seir.I, ...Array(futureLabels.length).fill(null)];
    const fcPad   = [...Array(n).fill(null), ...forecast.forecast];
    const upPad   = [...Array(n).fill(null), ...forecast.upper];
    const loPad   = [...Array(n).fill(null), ...forecast.lower];

    chartRef.current = new Chart(canvasRef.current, {
      type: 'line',
      data: {
        labels: allLabels,
        datasets: [
          { label: 'Infected (Historical)', data: histPad, borderColor: '#ef4444', backgroundColor: 'rgba(239,68,68,0.08)', fill: true, tension: 0.4, pointRadius: 0, borderWidth: 3 },
          { label: 'Infected (Forecast)',   data: fcPad,   borderColor: '#ef4444', borderDash: [6,4], fill: false, tension: 0.4, pointRadius: 0, borderWidth: 2 },
          { label: 'Upper Bound',           data: upPad,   borderColor: 'rgba(239,68,68,0)',  backgroundColor: 'rgba(239,68,68,0.12)', fill: '+1', tension: 0.4, pointRadius: 0, borderWidth: 0 },
          { label: 'Lower Bound',           data: loPad,   borderColor: 'rgba(239,68,68,0)',  fill: false, tension: 0.4, pointRadius: 0, borderWidth: 0 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: '#94a3b8', filter: item => !['Upper Bound','Lower Bound'].includes(item.text) } },
          tooltip: { backgroundColor: '#1e293b', titleColor: '#f1f5f9', bodyColor: '#94a3b8' },
          annotation: { annotations: { fz: { type: 'box', xMin: n - 0.5, xMax: allLabels.length - 0.5, backgroundColor: 'rgba(167,139,250,0.05)', borderColor: 'rgba(167,139,250,0.2)', borderWidth: 1, label: { content: '📅 Forecast Zone', display: true, color: '#a78bfa', font: { size: 11 } } } } },
        },
        scales: {
          x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#475569', maxTicksLimit: 12 }, title: { display: true, text: 'Days', color: '#475569' } },
          y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#475569' }, title: { display: true, text: 'Infected', color: '#475569' }, min: 0 },
        },
      },
    });
    return () => { if (chartRef.current) chartRef.current.destroy(); };
  }, [seir, forecast]);

  return <canvas ref={canvasRef} />;
}
