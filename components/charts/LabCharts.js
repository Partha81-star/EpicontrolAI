import { useEffect, useRef } from 'react';
import { Chart, registerables } from 'chart.js';
import annotationPlugin from 'chartjs-plugin-annotation';
import { fmtCount, fmtMoney } from '../../lib/format';

// ==================== THEME ====================
const C = {
  s: '#5B8CFF', e: '#F2C14E', i: '#FF4F6E', r: '#4BE39B', v: '#46D1E0', d: '#B9A7CC', orange: '#FF8A4C',
  ink: '#E6F0F1', ink2: '#A3BAC1', ink3: '#75929C', grid: 'rgba(148,200,212,0.09)',
};
const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0');

/** Vertical line marking the playback day. */
const dayCursor = {
  id: 'dayCursor',
  afterDatasetsDraw(chart, _args, opts) {
    if (opts?.day == null || !chart.scales.x) return;
    const x = chart.scales.x.getPixelForValue(opts.day);
    const { top, bottom, left, right } = chart.chartArea;
    if (x < left || x > right) return;
    const ctx = chart.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(230,240,241,0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    ctx.restore();
  },
};

let ready = false;
function setup() {
  if (ready) return;
  ready = true;
  Chart.register(...registerables, annotationPlugin, dayCursor);
  const font = getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim();
  Chart.defaults.font.family = font || 'Arial, sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.color = C.ink3;
  Chart.defaults.borderColor = C.grid;
  Chart.defaults.animation = false;
  Chart.defaults.maintainAspectRatio = false;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.pointStyle = 'circle';
  Chart.defaults.plugins.legend.labels.boxWidth = 8;
  Chart.defaults.plugins.legend.labels.boxHeight = 8;
  Chart.defaults.plugins.legend.labels.color = C.ink2;
  Chart.defaults.plugins.legend.labels.padding = 14;
  Object.assign(Chart.defaults.plugins.tooltip, {
    backgroundColor: 'rgba(12, 30, 39, 0.96)', borderColor: 'rgba(148,200,212,0.28)', borderWidth: 1,
    titleColor: C.ink, bodyColor: C.ink2, padding: 10, cornerRadius: 8, boxPadding: 4,
    titleFont: { weight: '600' }, usePointStyle: true,
  });
}

function useChart(build) {
  const canvasRef = useRef(null);
  const chartRef = useRef(null);
  useEffect(() => {
    setup();
    chartRef.current = new Chart(canvasRef.current, build());
    return () => { chartRef.current?.destroy(); chartRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return [canvasRef, chartRef];
}

const reveal = (arr, day) => (day == null ? arr : arr.map((v, i) => (i <= day ? v : null)));
const dayLabels = n => Array.from({ length: n }, (_, i) => i);
const dayAxis = (extra = {}) => ({
  grid: { display: false },
  ticks: { maxTicksLimit: 8, maxRotation: 0, callback(v) { return `Day ${this.getLabelForValue(v)}`; } },
  ...extra,
});
const countAxis = (extra = {}) => ({
  grid: { color: C.grid }, border: { display: false },
  ticks: { maxTicksLimit: 5, callback: v => fmtCount(v) },
  ...extra,
});

// ==================== COMPARTMENTS ====================
const STACK = [
  { key: 'I', label: 'Infected', color: C.i },
  { key: 'E', label: 'Exposed', color: C.e },
  { key: 'R', label: 'Recovered', color: C.r },
  { key: 'V', label: 'Vaccinated', color: C.v },
  { key: 'D', label: 'Died', color: C.d },
  { key: 'S', label: 'Susceptible', color: C.s },
];

/** Where everyone is: share of the population in each state, stacked to 100%. */
export function CompartmentChart({ series, N, day, hideSusceptible = false }) {
  const [ref, chart] = useChart(() => ({
    type: 'line',
    data: {
      labels: [],
      datasets: STACK.map((s, k) => ({
        label: s.label, data: [], borderColor: s.color, backgroundColor: alpha(s.color, s.key === 'S' ? 0.16 : 0.55),
        borderWidth: s.key === 'I' ? 2 : 1, pointRadius: 0, fill: k === 0 ? 'origin' : '-1', tension: 0.25,
      })),
    },
    options: {
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: dayAxis(),
        y: { stacked: true, min: 0, max: 100, grid: { color: C.grid }, border: { display: false }, ticks: { callback: v => `${v}%`, maxTicksLimit: 5 } },
      },
      plugins: {
        legend: { position: 'top', align: 'start' },
        tooltip: {
          itemSort: (a, b) => b.datasetIndex - a.datasetIndex,
          callbacks: {
            title: items => `Day ${items[0].label}`,
            label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y?.toFixed(1)}%`,
          },
        },
        dayCursor: { day: null },
      },
    },
  }));

  useEffect(() => {
    const c = chart.current;
    if (!c || !series) return;
    c.data.labels = dayLabels(series.S.length);
    STACK.forEach((s, k) => { c.data.datasets[k].data = reveal(series[s.key].map(v => (v / N) * 100), day); });
    // When most people are never infected, hide the susceptible band and zoom in on the rest.
    const sIdx = STACK.findIndex(x => x.key === 'S');
    c.data.datasets[sIdx].hidden = hideSusceptible;
    if (hideSusceptible) {
      let top = 0;
      for (let d = 0; d < series.S.length; d++) top = Math.max(top, (N - series.S[d]) / N * 100);
      c.options.scales.y.max = Math.min(100, Math.max(0.5, +(top * 1.15).toPrecision(2)));
    } else c.options.scales.y.max = 100;
    c.options.plugins.dayCursor.day = day;
    c.update('none');
  }, [series, N, day, hideSusceptible, chart]);

  return <canvas ref={ref} role="img" aria-label="Stacked chart of the share of the population susceptible, exposed, infected, recovered, vaccinated and dead over time" />;
}

// ==================== ACTIVE INFECTIONS + FORECAST ====================
export function InfectionChart({ series, forecast, day }) {
  const [ref, chart] = useChart(() => ({
    type: 'line',
    data: {
      labels: [],
      datasets: [
        { label: 'Infected', data: [], borderColor: C.i, backgroundColor: alpha(C.i, 0.14), fill: 'origin', borderWidth: 2.5, pointRadius: 0, tension: 0.3 },
        { label: 'Exposed', data: [], borderColor: C.e, borderWidth: 1.5, pointRadius: 0, tension: 0.3 },
        { label: 'Forecast', data: [], borderColor: C.i, borderDash: [6, 5], borderWidth: 2, pointRadius: 0, tension: 0.3 },
        { label: 'upper', data: [], borderColor: 'transparent', backgroundColor: alpha(C.i, 0.12), fill: '+1', pointRadius: 0, tension: 0.3 },
        { label: 'lower', data: [], borderColor: 'transparent', pointRadius: 0, tension: 0.3 },
      ],
    },
    options: {
      interaction: { mode: 'index', intersect: false },
      scales: { x: dayAxis(), y: countAxis({ min: 0 }) },
      plugins: {
        legend: { position: 'top', align: 'start', labels: { filter: it => !['upper', 'lower'].includes(it.text) } },
        tooltip: {
          filter: it => !['upper', 'lower'].includes(it.dataset.label) && it.parsed.y != null,
          callbacks: { title: items => `Day ${items[0].label}`, label: ctx => `${ctx.dataset.label}: ${fmtCount(ctx.parsed.y)}` },
        },
        annotation: { annotations: {} },
        dayCursor: { day: null },
      },
    },
  }));

  useEffect(() => {
    const c = chart.current;
    if (!c || !series) return;
    const n = series.I.length;
    const showFc = forecast && (day == null || day >= n - 1);
    const total = n + (forecast ? forecast.days.length : 0);
    const pad = arr => [...arr, ...Array(total - arr.length).fill(null)];
    c.data.labels = dayLabels(total);
    c.data.datasets[0].data = pad(reveal(series.I, day));
    c.data.datasets[1].data = pad(reveal(series.E, day));
    const lead = Array(n - 1).fill(null);
    c.data.datasets[2].data = showFc ? [...lead, series.I[n - 1], ...forecast.mid] : [];
    c.data.datasets[3].data = showFc ? [...lead, series.I[n - 1], ...forecast.upper] : [];
    c.data.datasets[4].data = showFc ? [...lead, series.I[n - 1], ...forecast.lower] : [];
    c.options.plugins.annotation.annotations = forecast ? {
      zone: {
        type: 'box', xMin: n - 1, xMax: total - 1, backgroundColor: 'rgba(230,240,241,0.03)', borderWidth: 0,
        label: { display: true, content: 'Next 14 days', position: { x: 'center', y: 'start' }, color: C.ink3, font: { size: 11, weight: '500' } },
      },
    } : {};
    c.options.plugins.dayCursor.day = day != null && day < n - 1 ? day : null;
    c.update('none');
  }, [series, forecast, day, chart]);

  return <canvas ref={ref} role="img" aria-label="Active infections over time with a 14-day forecast and uncertainty band" />;
}

// ==================== ICU ====================
export function IcuChart({ icuPct, day }) {
  const [ref, chart] = useChart(() => ({
    type: 'bar',
    data: { labels: [], datasets: [{ label: 'ICU demand', data: [], backgroundColor: [], borderRadius: 2, barPercentage: 1, categoryPercentage: 0.9 }] },
    options: {
      scales: {
        x: dayAxis(),
        y: { min: 0, grid: { color: C.grid }, border: { display: false }, ticks: { maxTicksLimit: 5, callback: v => `${v}%` } },
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { title: items => `Day ${items[0].label}`, label: ctx => `${ctx.parsed.y.toFixed(0)}% of ICU beds needed` } },
        annotation: {
          annotations: {
            cap: {
              type: 'line', yMin: 100, yMax: 100, borderColor: alpha(C.ink, 0.7), borderWidth: 1.5, borderDash: [5, 4],
              label: { display: true, content: 'All ICU beds full', position: 'start', backgroundColor: 'rgba(12,30,39,0.9)', color: C.ink, font: { size: 11, weight: '600' } },
            },
          },
        },
        dayCursor: { day: null },
      },
    },
  }));

  useEffect(() => {
    const c = chart.current;
    if (!c || !icuPct) return;
    c.data.labels = dayLabels(icuPct.length);
    c.data.datasets[0].data = reveal(icuPct, day);
    c.data.datasets[0].backgroundColor = icuPct.map(v => (v > 150 ? C.i : v > 100 ? C.orange : v > 70 ? C.e : alpha(C.r, 0.8)));
    c.options.scales.y.suggestedMax = Math.max(120, ...icuPct) * 1.05;
    c.options.plugins.dayCursor.day = day;
    c.update('none');
  }, [icuPct, day, chart]);

  return <canvas ref={ref} role="img" aria-label="ICU demand as a percentage of ICU capacity, by day" />;
}

// ==================== Rt ====================
export function RtChart({ Rt, day }) {
  const [ref, chart] = useChart(() => ({
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: 'Rt', data: [], borderWidth: 2.5, pointRadius: 0, tension: 0.3,
        segment: { borderColor: ctx => ((ctx.p0.parsed.y + ctx.p1.parsed.y) / 2 >= 1 ? C.i : C.r) },
      }],
    },
    options: {
      scales: { x: dayAxis(), y: { min: 0, grid: { color: C.grid }, border: { display: false }, ticks: { maxTicksLimit: 5 } } },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { title: items => `Day ${items[0].label}`, label: ctx => `Rt ${ctx.parsed.y.toFixed(2)}: ${ctx.parsed.y >= 1 ? 'growing' : 'shrinking'}` } },
        annotation: {
          annotations: {
            one: {
              type: 'line', yMin: 1, yMax: 1, borderColor: alpha(C.ink, 0.6), borderWidth: 1.5, borderDash: [5, 4],
              label: { display: true, content: 'Rt = 1', position: 'end', backgroundColor: 'rgba(12,30,39,0.9)', color: C.ink, font: { size: 11, weight: '600' } },
            },
          },
        },
        dayCursor: { day: null },
      },
    },
  }));

  useEffect(() => {
    const c = chart.current;
    if (!c || !Rt) return;
    c.data.labels = dayLabels(Rt.length);
    c.data.datasets[0].data = reveal(Rt, day);
    c.options.scales.y.suggestedMax = Math.max(1.5, ...Rt) * 1.1;
    c.options.plugins.dayCursor.day = day;
    c.update('none');
  }, [Rt, day, chart]);

  return <canvas ref={ref} role="img" aria-label="Effective reproduction number Rt over time; above 1 the outbreak grows, below 1 it shrinks" />;
}

// ==================== COMPARE ====================
const COMPARE_STYLE = {
  'No intervention': { color: C.i, width: 2.5, dash: [] },
  'AI planner': { color: C.v, width: 3, dash: [] },
  'Masks only': { color: alpha(C.ink, 0.8), width: 1.5, dash: [] },
  'School closure': { color: alpha(C.ink, 0.6), width: 1.5, dash: [6, 4] },
  'Vaccination only': { color: alpha(C.ink, 0.6), width: 1.5, dash: [2, 3] },
  'Full intervention': { color: alpha(C.ink, 0.95), width: 2, dash: [10, 4] },
};

export function CompareChart({ rows }) {
  const [ref, chart] = useChart(() => ({
    type: 'line',
    data: { labels: [], datasets: [] },
    options: {
      interaction: { mode: 'index', intersect: false },
      scales: { x: dayAxis(), y: countAxis({ min: 0 }) },
      plugins: {
        legend: { position: 'top', align: 'start', labels: { usePointStyle: false, boxWidth: 22, boxHeight: 2 } },
        tooltip: { callbacks: { title: items => `Day ${items[0].label}`, label: ctx => `${ctx.dataset.label}: ${fmtCount(ctx.parsed.y)} infected` } },
      },
    },
  }));

  useEffect(() => {
    const c = chart.current;
    if (!c || !rows) return;
    c.data.labels = dayLabels(rows[0].run.series.I.length);
    c.data.datasets = rows.map(r => {
      const st = COMPARE_STYLE[r.name] || { color: C.ink2, width: 1.5, dash: [] };
      return { label: r.name, data: r.run.series.I, borderColor: st.color, backgroundColor: st.color, borderWidth: st.width, borderDash: st.dash, pointRadius: 0, tension: 0.3 };
    });
    c.update('none');
  }, [rows, chart]);

  return <canvas ref={ref} role="img" aria-label="Active infections over time under each policy strategy" />;
}

// ==================== PARETO ====================
const frontierLabels = {
  id: 'frontierLabels',
  afterDatasetsDraw(chart) {
    const ds = chart.data.datasets[0];
    if (!ds) return;
    const meta = chart.getDatasetMeta(0);
    const ctx = chart.ctx;
    ctx.save();
    ctx.font = `600 11px ${Chart.defaults.font.family}`;
    ctx.fillStyle = C.ink2;
    meta.data.forEach((pt, k) => {
      const raw = ds.data[k];
      if (!raw?.frontier || !raw.short) return;
      const right = pt.x < chart.chartArea.right - 120;
      ctx.textAlign = right ? 'left' : 'right';
      ctx.fillText(raw.short, pt.x + (right ? 10 : -10), pt.y - 8);
    });
    ctx.restore();
  },
};

export function ParetoChart({ points, ai, current }) {
  const [ref, chart] = useChart(() => ({
    type: 'scatter',
    data: { datasets: [] },
    plugins: [frontierLabels],
    options: {
      scales: {
        x: { title: { display: true, text: 'Total cost', color: C.ink3 }, grid: { color: C.grid }, border: { display: false }, ticks: { maxTicksLimit: 6, callback: v => fmtMoney(v) } },
        y: {
          type: 'logarithmic', title: { display: true, text: 'Deaths (log scale)', color: C.ink3 }, grid: { color: C.grid }, border: { display: false },
          ticks: { callback: v => (Number.isInteger(Math.log10(v)) ? fmtCount(v) : '') },
        },
      },
      plugins: {
        legend: { position: 'top', align: 'start' },
        tooltip: {
          callbacks: {
            label: ctx => {
              const r = ctx.raw;
              return [`${r.label}`, `${fmtCount(r.deaths ?? r.y)} deaths, ${fmtMoney(r.x)}`];
            },
          },
        },
      },
    },
  }));

  useEffect(() => {
    const c = chart.current;
    if (!c || !points) return;
    const shortName = p => p.label
      .replace('Mask mandate', 'Masks').replace('School closure', 'Schools').replace('Test and isolate', 'Isolate').replace('Vaccination drive', 'Vaccines');
    // Log axis: plot zero deaths at 1 and keep the true count for the tooltip.
    const pts = points.map(p => ({ x: p.cost, y: Math.max(1, p.deaths), deaths: p.deaths, label: p.label, frontier: p.frontier, short: shortName(p) }));
    const frontier = pts.filter(p => p.frontier).sort((a, b) => a.x - b.x);
    c.data.datasets = [
      {
        label: 'Policy combinations', data: pts, pointRadius: pts.map(p => (p.frontier ? 6 : 4)),
        pointBackgroundColor: pts.map(p => (p.frontier ? C.ink : alpha(C.ink3, 0.6))), pointBorderWidth: 0, showLine: false,
      },
      { label: 'Efficient frontier', data: frontier, type: 'line', borderColor: alpha(C.ink, 0.5), borderWidth: 1.5, pointRadius: 0, tension: 0, borderDash: [4, 4] },
    ];
    if (ai) c.data.datasets.push({ label: 'AI planner', data: [{ x: ai.cost, y: Math.max(1, ai.deaths), deaths: ai.deaths, label: 'AI planner (adapts weekly)' }], pointStyle: 'rectRot', pointRadius: 9, pointBackgroundColor: C.v, pointBorderWidth: 0 });
    if (current) c.data.datasets.push({ label: 'Your policy', data: [{ x: current.cost, y: Math.max(1, current.deaths), deaths: current.deaths, label: `Your policy: ${current.label}` }], pointRadius: 11, pointBackgroundColor: 'transparent', pointBorderColor: C.e, pointBorderWidth: 2 });
    c.update('none');
  }, [points, ai, current, chart]);

  return <canvas ref={ref} role="img" aria-label="Scatter of every policy combination by total cost and deaths, with the efficient frontier" />;
}

// ==================== DELAY ====================
export function DelayChart({ rows }) {
  const [ref, chart] = useChart(() => ({
    type: 'bar',
    data: { labels: [], datasets: [{ label: 'Deaths', data: [], backgroundColor: [], borderRadius: 6, maxBarThickness: 64 }] },
    options: {
      scales: {
        x: { grid: { display: false }, ticks: { color: C.ink2 } },
        y: countAxis({ min: 0 }),
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => `${fmtCount(ctx.parsed.y)} deaths` } },
      },
    },
  }));

  useEffect(() => {
    const c = chart.current;
    if (!c || !rows) return;
    c.data.labels = rows.map(r => (r.delay === 0 ? 'Start now' : `Wait ${r.delay} days`));
    c.data.datasets[0].data = rows.map(r => r.deaths);
    c.data.datasets[0].backgroundColor = rows.map((_, k) => alpha(C.d, 0.35 + (k / Math.max(1, rows.length - 1)) * 0.65));
    c.update('none');
  }, [rows, chart]);

  return <canvas ref={ref} role="img" aria-label="Deaths when the same policy starts after different delays" />;
}
