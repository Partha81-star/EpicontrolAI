import Head from 'next/head';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import SiteNav from '../components/SiteNav';
import Controls from '../components/lab/Controls';
import AiPanel from '../components/lab/AiPanel';
import EpiBot from '../components/EpiBot';
import Range from '../components/Range';
import { Play, Pause, Replay, LinkIcon, Printer, Download, Sliders } from '../components/Icons';
import { LazyFallback, LazyQuiet } from '../components/LazyFallback';
import {
  INTERVENTIONS, getPathogen, simulate, comparePolicies, paretoSweep, costOfDelay, policyLabel, quickRun,
} from '../lib/epi';
import { getPlace } from '../lib/places';
import { fmtCount, fmtMoney, fmtPct, fmtPopulation, fmtShare } from '../lib/format';

const chart = name => dynamic(() => import('../components/charts/LabCharts').then(m => m[name]), { ssr: false, loading: LazyFallback });
const CompartmentChart = chart('CompartmentChart');
const InfectionChart = chart('InfectionChart');
const IcuChart = chart('IcuChart');
const RtChart = chart('RtChart');
const CompareChart = chart('CompareChart');
const ParetoChart = chart('ParetoChart');
const DelayChart = chart('DelayChart');
const FieldBackground = dynamic(() => import('../components/three/FieldBackground'), { ssr: false, loading: LazyQuiet });

// ==================== STATE <-> URL ====================
const DEFAULTS = {
  pathogen: 'covid19',
  custom: { enabled: false, name: 'Pathogen X', R0: 3, incubation: 5, infectious: 7, cfr: 0.02, hosp: 0.15 },
  place: 'pune',
  customN: 1_000_000,
  days: 180,
  icu: 1.2,
  mode: 'manual',
  policy: {},
  startDay: 0,
  lifeValue: 1e7,
};

const num = (v, lo, hi, d) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

function fromQuery(q) {
  const cfg = parseQuery(q);
  // Same bound as the "Measures start on" slider: at least five days of measures.
  cfg.startDay = Math.round(num(q.start, 0, Math.min(90, cfg.days - 5), 0));
  return cfg;
}

function parseQuery(q) {
  const policy = {};
  String(q.pol || '').split(',').forEach(k => { if (INTERVENTIONS.some(iv => iv.key === k)) policy[k] = true; });
  const c = DEFAULTS.custom;
  return {
    pathogen: typeof q.pathogen === 'string' ? q.pathogen : DEFAULTS.pathogen,
    custom: q.c === '1' ? {
      enabled: true,
      name: typeof q.cn === 'string' ? q.cn.slice(0, 40) : c.name,
      R0: num(q.cr0, 0.3, 18, c.R0),
      incubation: num(q.ci, 1, 21, c.incubation),
      infectious: num(q.cf, 1, 21, c.infectious),
      cfr: num(q.cc, 0.0001, 0.8, c.cfr),
      hosp: num(q.ch, 0.01, 0.9, c.hosp),
    } : c,
    place: typeof q.place === 'string' ? q.place : DEFAULTS.place,
    customN: Math.round(num(q.n, 1000, 5e7, DEFAULTS.customN)),
    days: Math.round(num(q.days, 30, 365, DEFAULTS.days)),
    icu: num(q.icu, 0.1, 5, DEFAULTS.icu),
    mode: q.mode === 'ai' ? 'ai' : 'manual',
    policy,
    startDay: 0,
    lifeValue: num(q.lv, 1e5, 1e8, DEFAULTS.lifeValue),
  };
}

function toQuery(cfg) {
  const q = new URLSearchParams();
  if (cfg.custom.enabled) {
    q.set('c', '1'); q.set('cn', cfg.custom.name); q.set('cr0', cfg.custom.R0); q.set('ci', cfg.custom.incubation);
    q.set('cf', cfg.custom.infectious); q.set('cc', +cfg.custom.cfr.toFixed(5)); q.set('ch', +cfg.custom.hosp.toFixed(3));
  } else q.set('pathogen', cfg.pathogen);
  q.set('place', cfg.place);
  if (cfg.place === 'custom') q.set('n', cfg.customN);
  q.set('days', cfg.days);
  q.set('icu', cfg.icu);
  q.set('mode', cfg.mode);
  if (cfg.mode === 'manual') {
    const pol = INTERVENTIONS.filter(iv => cfg.policy[iv.key]).map(iv => iv.key);
    if (pol.length) q.set('pol', pol.join(','));
    if (cfg.startDay) q.set('start', cfg.startDay);
  } else q.set('lv', Math.round(cfg.lifeValue));
  return q.toString();
}

const SPEEDS = [1, 2, 4];
const DAYS_PER_SECOND = 7;

// ==================== PAGE ====================
export default function Lab() {
  const router = useRouter();
  const [cfg, setCfg] = useState(DEFAULTS);
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState('outbreak');
  const [day, setDay] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const dayRef = useRef(null);
  dayRef.current = day;
  // Playback position in fractional days. The rAF loop advances it; playFrom
  // resets it, which also restarts a loop that is already running.
  const posRef = useRef(0);
  const playFrom = useCallback(d => { posRef.current = d; setDay(d); setPlaying(true); }, []);
  const [today, setToday] = useState('');

  const set = useCallback(patch => setCfg(c => ({ ...c, ...patch })), []);

  // Read the scenario from the URL once, then auto-play the outbreak.
  useEffect(() => {
    if (!router.isReady || hydrated) return;
    setCfg(fromQuery(router.query));
    setHydrated(true);
    setToday(new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }));
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) playFrom(0);
  }, [router.isReady, router.query, hydrated, playFrom]);

  // Keep the URL shareable.
  useEffect(() => {
    if (!hydrated) return;
    const url = `${window.location.pathname}?${toQuery(cfg)}`;
    window.history.replaceState({ ...window.history.state, as: url, url }, '', url);
  }, [cfg, hydrated]);

  const place = getPlace(cfg.place);
  const N = place.id === 'custom' ? cfg.customN : place.N;
  const pathogenName = cfg.custom.enabled ? (cfg.custom.name || 'Custom pathogen') : getPathogen(cfg.pathogen).name;

  const args = useMemo(() => ({
    pathogen: cfg.pathogen,
    custom: cfg.custom.enabled ? cfg.custom : undefined,
    N,
    days: cfg.days,
    icuPerThousand: cfg.icu,
    mode: cfg.mode,
    policy: cfg.policy,
    startDay: cfg.startDay,
    lifeValue: cfg.lifeValue,
  }), [cfg, N]);
  const deferred = useDeferredValue(args);
  const run = useMemo(() => simulate(deferred), [deferred]);
  const s = run.summary;

  const compare = useMemo(() => {
    if (tab !== 'compare') return null;
    const rows = comparePolicies(deferred);
    const points = paretoSweep(deferred);
    const ai = rows.find(r => r.name === 'AI planner');
    const ranked = [...rows].sort((a, b) => a.run.summary.deaths - b.run.summary.deaths || a.run.economics.total - b.run.economics.total);
    let current = null;
    if (deferred.mode === 'manual') {
      const q = quickRun(deferred, deferred.policy, deferred.startDay);
      current = { deaths: Math.round(q.deaths), cost: q.cost, label: policyLabel(deferred.policy) };
    }
    return { rows, points, ai: { deaths: ai.run.summary.deaths, cost: ai.run.economics.total }, best: ranked[0], current };
  }, [tab, deferred]);

  const delay = useMemo(() => (tab === 'delay' ? costOfDelay(deferred, deferred.mode === 'manual' ? deferred.policy : {}) : null), [tab, deferred]);

  // Clamp the playhead if the run got shorter.
  useEffect(() => { if (day != null && day > run.days) setDay(null); }, [run.days, day]);

  // Playback loop.
  useEffect(() => {
    if (!playing) return undefined;
    let raf;
    let last = performance.now();
    posRef.current = dayRef.current ?? 0;
    const tick = now => {
      // A frame's timestamp marks when the frame began, which can be a few ms
      // before this loop started: never let time run backwards past day 0.
      posRef.current += (Math.max(0, now - last) / 1000) * DAYS_PER_SECOND * speed;
      last = now;
      if (posRef.current >= run.days) { setDay(null); setPlaying(false); return; }
      setDay(Math.floor(posRef.current));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, run.days]);

  const togglePlay = () => {
    if (playing) { setPlaying(false); return; }
    playFrom(day == null || day >= run.days ? 0 : day);
  };

  const flash = msg => { setToast(msg); setTimeout(() => setToast(null), 2200); };

  // The run is deferred, so it can be shorter than the playhead for a render.
  const cursorDay = day == null ? null : Math.max(0, Math.min(day, run.days));
  const shownDay = cursorDay ?? run.days;
  const ser = run.series;
  const runN = run.params.N;
  const policyText = cfg.mode === 'ai' ? 'AI planner' : policyLabel(cfg.policy);
  const heat = Math.min(1, Math.max(0, (Math.log(Math.max(0.5, run.params.R0)) - Math.log(0.5)) / (Math.log(8) - Math.log(0.5))));

  const botContext = useMemo(() => ({
    pathogen: pathogenName,
    R0: run.params.R0,
    N: runN,
    place: place.id === 'custom' ? 'custom population' : place.name,
    days: run.days,
    mode: cfg.mode === 'ai' ? 'AI planner' : 'manual',
    policy: policyText,
    startDay: cfg.mode === 'manual' ? cfg.startDay : undefined,
    peakI: s.peakI,
    peakDay: s.peakDay,
    deaths: s.deaths,
    overflowDeaths: s.overflowDeaths,
    livesSaved: s.livesSaved,
    attackRate: fmtPct(s.attackRate),
    peakIcuPct: Math.round(s.peakIcuPct),
    icuBeds: s.icuCap,
    hospital: s.hospital.label,
    finalRt: s.finalRt,
    forecastTrend: run.forecast?.trend,
    totalCost: run.economics.total,
    aiDecisions: run.decisions.map(d => `day ${d.day}: ${d.label}`).join('; ') || undefined,
    best: compare ? { name: compare.best.name, deaths: compare.best.run.summary.deaths, cost: compare.best.run.economics.total } : undefined,
  }), [pathogenName, run, runN, place, cfg.mode, cfg.startDay, policyText, s, compare]);

  function exportCSV() {
    const head = ['day', 'susceptible', 'exposed', 'infected', 'recovered', 'vaccinated', 'deaths', 'cumulative_infections', 'rt', 'icu_demand_pct'];
    if (cfg.mode === 'ai') head.push('ai_policy');
    const rows = [head.join(',')];
    for (let d = 0; d < ser.S.length; d++) {
      const r = [d, ser.S[d], ser.E[d], ser.I[d], ser.R[d], ser.V[d], ser.D[d], ser.cumInf[d], ser.Rt[d], ser.icuPct[d]];
      if (cfg.mode === 'ai') r.push(`"${policyLabel(ser.policy[d])}"`);
      rows.push(r.join(','));
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `epicontrol_${pathogenName.replace(/\W+/g, '-').toLowerCase()}_${cfg.place}_${cfg.mode}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    flash('CSV downloaded');
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      flash('Link copied');
    } catch {
      flash('Copy the address bar to share this scenario');
    }
  }

  function printReport() {
    setPlaying(false);
    setDay(null);
    setTimeout(() => window.print(), 150);
  }

  const status = s.hospital;
  const statusText = {
    normal: `ICU demand peaks at ${Math.round(s.peakIcuPct)}% of ${s.icuCap.toLocaleString('en-IN')} beds. Everyone who needs a bed gets one.`,
    stressed: `ICU demand peaks at ${Math.round(s.peakIcuPct)}% of ${s.icuCap.toLocaleString('en-IN')} beds. Hospitals cope, with little room to spare.`,
    overwhelmed: `ICU demand peaks at ${Math.round(s.peakIcuPct)}% of capacity on ${s.overflowDays} days. ${fmtCount(s.overflowDeaths)} deaths come from patients who could not get a bed.`,
    collapsed: `ICU demand reaches ${Math.round(s.peakIcuPct)}% of capacity and stays over 100% for ${s.overflowDays} days. ${fmtCount(s.overflowDeaths)} deaths come from patients who could not get a bed.`,
  }[status.key];

  const noPolicy = cfg.mode === 'manual' && !INTERVENTIONS.some(iv => cfg.policy[iv.key]);
  const hideS = Math.min(...ser.S) / runN > 0.7;
  const econ = run.economics;

  return (
    <>
      <Head>
        <title>{`${pathogenName} in ${place.id === 'custom' ? fmtPopulation(N) + ' people' : place.name}: EpiControl AI Lab`}</title>
        <meta name="description" content="Run an outbreak, replay it day by day, and compare every policy by deaths and cost." />
      </Head>
      <a className="skip-link" href="#lab-main">Skip to results</a>
      <FieldBackground heat={heat} />
      <SiteNav compact />

      <div className="lab">
        <Controls cfg={cfg} set={set} N={N} icuCap={s.icuCap} open={controlsOpen} onScenario={scn => {
          setCfg(c => ({ ...c, ...scn.cfg, custom: { ...c.custom, enabled: false } }));
          setControlsOpen(false);
          setTab('outbreak');
          playFrom(0);
        }} />

        <main id="lab-main" className="lab-main">
          <div className="print-only">
            <p className="small">EpiControl AI scenario report{today && `, ${today}`}</p>
          </div>

          <div className="lab-head">
            <div>
              <h1>{pathogenName} in {place.id === 'custom' ? `${fmtPopulation(N)} people` : place.name}</h1>
              <p className="lab-sub">
                {fmtPopulation(N)} people over {run.days} days. R₀ {run.params.R0}, {fmtPct(run.params.cfr, run.params.cfr < 0.01 ? 2 : 1)} of cases fatal.
                {' '}Response: {cfg.mode === 'ai' ? 'AI planner' : policyText.toLowerCase()}
                {cfg.mode === 'manual' && cfg.startDay > 0 && !noPolicy ? `, starting day ${cfg.startDay}` : ''}.
              </p>
            </div>
            <div className="lab-actions">
              <button className="btn btn-ghost btn-sm controls-toggle" onClick={() => setControlsOpen(o => !o)} aria-expanded={controlsOpen} aria-controls="lab-controls">
                <Sliders /> Adjust scenario
              </button>
              <button className="btn btn-ghost btn-sm" onClick={copyLink}><LinkIcon /> Copy link</button>
              <button className="btn btn-ghost btn-sm" onClick={printReport}><Printer /> Print report</button>
              <button className="btn btn-ghost btn-sm" onClick={exportCSV}><Download /> Download CSV</button>
            </div>
          </div>

          <div className="tabs" role="tablist" aria-label="Views">
            {[['outbreak', 'Outbreak'], ['compare', 'Compare policies'], ['delay', 'Cost of delay']].map(([id, label]) => (
              <button key={id} role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>

          {tab === 'outbreak' && (
            <div id="panel-outbreak" role="tabpanel" aria-labelledby="tab-outbreak" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div className={`status status-${status.key}`} role="status">
                <span className="pulse" aria-hidden="true" />
                <span className="txt"><strong>Hospitals: {status.label}.</strong> {statusText}</span>
              </div>

              <div className="kpis" aria-live="off">
                <div className="kpi">
                  <div className="kpi-label">Infected on day {shownDay}</div>
                  <div className="kpi-value num c-i">{fmtCount(ser.I[shownDay])}</div>
                  <div className="kpi-sub">Peak {fmtCount(s.peakI)} on day {s.peakDay}</div>
                </div>
                <div className="kpi">
                  <div className="kpi-label">Deaths so far</div>
                  <div className="kpi-value num c-d">{fmtCount(ser.D[shownDay])}</div>
                  <div className="kpi-sub">{fmtCount(s.deaths)} by day {run.days}</div>
                </div>
                <div className="kpi">
                  <div className="kpi-label">Lives saved</div>
                  <div className="kpi-value num c-r">{noPolicy ? '–' : fmtCount(s.livesSaved)}</div>
                  <div className="kpi-sub">{noPolicy ? 'Turn on a measure to compare' : `Against ${fmtCount(s.baselineDeaths)} if nobody acts`}</div>
                </div>
                <div className="kpi">
                  <div className="kpi-label">Ever infected</div>
                  <div className="kpi-value num">{fmtShare(ser.cumInf[shownDay] / runN)}</div>
                  <div className="kpi-sub">{fmtCount(ser.cumInf[shownDay])} people</div>
                </div>
                <div className="kpi">
                  <div className="kpi-label">ICU demand</div>
                  <div className={`kpi-value num ${ser.icuPct[shownDay] > 100 ? 'c-i' : ser.icuPct[shownDay] > 70 ? 'c-e' : ''}`}>{Math.round(ser.icuPct[shownDay])}%</div>
                  <div className="kpi-sub">of {s.icuCap.toLocaleString('en-IN')} beds</div>
                </div>
                <div className="kpi">
                  <div className="kpi-label">Total cost</div>
                  <div className="kpi-value num">{fmtMoney(econ.total)}</div>
                  <div className="kpi-sub">Care, lost work and measures</div>
                </div>
              </div>

              <div className="panel playback" role="group" aria-label="Playback">
                <button className="play" onClick={togglePlay} aria-label={playing ? 'Pause' : day == null ? 'Replay the outbreak' : 'Play'}>
                  {playing ? <Pause /> : day == null ? <Replay /> : <Play />}
                </button>
                <label htmlFor="scrub" className="sr-only">Day</label>
                <Range id="scrub" value={shownDay} min={0} max={run.days} step={1} onChange={v => { setPlaying(false); setDay(v >= run.days ? null : v); }} />
                <span className="playback-day num">Day <b>{shownDay}</b> of {run.days}</span>
                <div className="speed" role="group" aria-label="Playback speed">
                  {SPEEDS.map(x => <button key={x} aria-pressed={speed === x} onClick={() => setSpeed(x)}>{x}×</button>)}
                </div>
              </div>

              <section className="panel" aria-labelledby="where-title">
                <div className="panel-head">
                  <h2 id="where-title">Where everyone is</h2>
                  <p>{hideS ? 'Zoomed in: susceptible people, over 70% throughout, are hidden' : 'Share of the population in each state'}</p>
                </div>
                <div className="chart-lg"><CompartmentChart series={ser} N={runN} day={cursorDay} hideSusceptible={hideS} /></div>
              </section>

              {cfg.mode === 'ai' && <AiPanel run={run} day={cursorDay} />}

              <section className="panel" aria-labelledby="inf-title">
                <div className="panel-head">
                  <h2 id="inf-title">Active infections and the next 14 days</h2>
                  {run.forecast && (
                    <p>
                      Forecast: {run.forecast.trend === 'rising' ? 'still rising' : run.forecast.trend === 'falling' ? 'falling' : 'flat'},
                      {' '}{run.forecast.change >= 0 ? '+' : ''}{(run.forecast.change * 100).toFixed(0)}% in two weeks
                    </p>
                  )}
                </div>
                <div className="chart-md"><InfectionChart series={ser} forecast={run.forecast} day={cursorDay} /></div>
                <p className="panel-note">The forecast continues the current policy for 14 days past the last simulated day. The band shows the range if transmission is 15% lower or higher than assumed.</p>
              </section>

              <div className="grid-2">
                <section className="panel" aria-labelledby="icu-title">
                  <div className="panel-head">
                    <h2 id="icu-title">ICU beds needed</h2>
                    <p>{s.overflowDays ? `${s.overflowDays} days over capacity` : 'Never over capacity'}</p>
                  </div>
                  <div className="chart-sm"><IcuChart icuPct={ser.icuPct} day={cursorDay} /></div>
                </section>
                <section className="panel" aria-labelledby="rt-title">
                  <div className="panel-head">
                    <h2 id="rt-title">Is it still spreading?</h2>
                    <p>Rt on day {shownDay}: {ser.Rt[shownDay].toFixed(2)}</p>
                  </div>
                  <div className="chart-sm"><RtChart Rt={ser.Rt} day={cursorDay} /></div>
                </section>
              </div>

              <section className="panel" aria-labelledby="econ-title">
                <div className="panel-head">
                  <h2 id="econ-title">What it costs</h2>
                  <p>{fmtMoney(econ.total)} over {run.days} days</p>
                </div>
                <div className="econ-bar" role="img" aria-label={`Healthcare ${fmtMoney(econ.healthcare)}, lost earnings ${fmtMoney(econ.productivity)}, measures ${fmtMoney(econ.policy)}`}>
                  <span style={{ width: `${(econ.healthcare / Math.max(1, econ.total)) * 100}%`, background: 'rgba(230,240,241,0.9)' }} />
                  <span style={{ width: `${(econ.productivity / Math.max(1, econ.total)) * 100}%`, background: 'rgba(230,240,241,0.5)' }} />
                  <span style={{ width: `${(econ.policy / Math.max(1, econ.total)) * 100}%`, background: 'rgba(230,240,241,0.22)' }} />
                </div>
                <div className="econ-rows">
                  <div><div className="k"><i className="swatch" style={{ background: 'rgba(230,240,241,0.9)' }} />Hospital care</div><div className="v num">{fmtMoney(econ.healthcare)}</div><div className="kpi-sub">{fmtCount(econ.hospitalised)} people hospitalised</div></div>
                  <div><div className="k"><i className="swatch" style={{ background: 'rgba(230,240,241,0.5)' }} />Lost earnings</div><div className="v num">{fmtMoney(econ.productivity)}</div><div className="kpi-sub">10 working days per infection</div></div>
                  <div><div className="k"><i className="swatch" style={{ background: 'rgba(230,240,241,0.22)' }} />Measures</div><div className="v num">{fmtMoney(econ.policy)}</div><div className="kpi-sub">{noPolicy ? 'No measures in force' : 'Lost activity, testing, campaigns'}</div></div>
                </div>
              </section>
            </div>
          )}

          {tab === 'compare' && compare && (
            <div id="panel-compare" role="tabpanel" aria-labelledby="tab-compare" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div className="callout">
                <span className="big num c-r">{compare.best.name}</span>
                <p>
                  has the fewest deaths for {pathogenName} in {place.id === 'custom' ? 'this population' : place.name}: {fmtCount(compare.best.run.summary.deaths)},
                  {' '}against {fmtCount(compare.rows[0].run.summary.deaths)} with no intervention, at {fmtMoney(compare.best.run.economics.total)} in total.
                  {compare.best.name !== 'AI planner' && compare.ai.cost < compare.best.run.economics.total && (
                    <> The AI planner gets to {fmtCount(compare.ai.deaths)} deaths for {Math.round((compare.ai.cost / compare.best.run.economics.total) * 100)}% of that cost.</>
                  )}
                </p>
              </div>
              <section className="panel" aria-labelledby="cmp-table">
                <div className="panel-head"><h2 id="cmp-table">Six strategies, same outbreak</h2><p>All start on day 0</p></div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">Strategy</th>
                        <th scope="col" className="r">Deaths</th>
                        <th scope="col" className="r">Lives saved</th>
                        <th scope="col" className="r">Peak infected</th>
                        <th scope="col" className="r">Peak ICU demand</th>
                        <th scope="col">Hospitals</th>
                        <th scope="col" className="r">Total cost</th>
                      </tr>
                    </thead>
                    <tbody>
                      {compare.rows.map(r => (
                        <tr key={r.name} className={r === compare.best ? 'best' : undefined}>
                          <td>
                            {r.name}
                            {r === compare.best && <span className="tag tag-best">Fewest deaths</span>}
                            {r.name === 'AI planner' && <span className="tag tag-ai">Adapts weekly</span>}
                          </td>
                          <td className="r num">{fmtCount(r.run.summary.deaths)}</td>
                          <td className="r num c-r">{r.deathsAverted ? fmtCount(r.deathsAverted) : '–'}</td>
                          <td className="r num">{fmtCount(r.run.summary.peakI)}</td>
                          <td className="r num">{Math.round(r.run.summary.peakIcuPct)}%</td>
                          <td>{r.run.summary.hospital.label}</td>
                          <td className="r num">{fmtMoney(r.run.economics.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel" aria-labelledby="cmp-curves">
                <div className="panel-head"><h2 id="cmp-curves">Active infections under each strategy</h2></div>
                <div className="chart-lg"><CompareChart rows={compare.rows} /></div>
              </section>
              <section className="panel" aria-labelledby="cmp-pareto">
                <div className="panel-head">
                  <h2 id="cmp-pareto">Every combination, by deaths and cost</h2>
                  <p>All 16 combinations of the four measures</p>
                </div>
                <div className="chart-lg"><ParetoChart points={compare.points} ai={compare.ai} current={compare.current} /></div>
                <p className="panel-note">
                  Points on the dashed frontier are efficient: no other combination has both fewer deaths and a lower cost. Anything
                  above the line costs more lives or more money for no gain. The diamond is the AI planner, which switches measures as
                  the outbreak moves instead of holding one combination for the whole run.
                </p>
              </section>
            </div>
          )}

          {tab === 'delay' && delay && (() => {
            const r0 = delay.rows[0];
            const r14 = delay.rows.find(r => r.delay === 14) || delay.rows[delay.rows.length - 1];
            const perWeek = r14 && r14.delay ? (r14.deaths - r0.deaths) / (r14.delay / 7) : 0;
            const last = delay.rows[delay.rows.length - 1];
            return (
              <div id="panel-delay" role="tabpanel" aria-labelledby="tab-delay" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div className="callout">
                  <span className="big num c-d">{fmtCount(Math.max(0, perWeek))}</span>
                  <p>
                    more deaths for each week of delay, averaged over the first two weeks, with {policyLabel(delay.policy).toLowerCase()}.
                    {last.delay > 0 && ` Waiting ${last.delay} days instead of acting now costs ${fmtCount(last.deaths - r0.deaths)} lives.`}
                  </p>
                </div>
                <section className="panel" aria-labelledby="delay-title">
                  <div className="panel-head">
                    <h2 id="delay-title">Same policy, different start days</h2>
                    <p>{policyLabel(delay.policy)}</p>
                  </div>
                  <div className="chart-lg"><DelayChart rows={delay.rows} /></div>
                  <p className="panel-note">
                    {cfg.mode === 'manual' && !noPolicy
                      ? 'Uses the measures you selected.'
                      : 'No measures are selected, so this uses all four. Pick measures under “You” to test your own policy.'}
                    {' '}Outbreaks grow exponentially, so each week of waiting makes the same measures less effective.
                  </p>
                </section>
                <section className="panel" aria-labelledby="delay-table">
                  <div className="panel-head"><h2 id="delay-table">The numbers</h2></div>
                  <div className="table-wrap">
                    <table className="table">
                      <thead><tr><th scope="col">Start</th><th scope="col" className="r">Deaths</th><th scope="col" className="r">Extra deaths</th><th scope="col" className="r">Peak infected</th><th scope="col" className="r">Peak ICU demand</th><th scope="col" className="r">Total cost</th></tr></thead>
                      <tbody>
                        {delay.rows.map(r => (
                          <tr key={r.delay}>
                            <td>{r.delay === 0 ? 'Day 0' : `Day ${r.delay}`}</td>
                            <td className="r num">{fmtCount(r.deaths)}</td>
                            <td className="r num c-d">{r.delay ? `+${fmtCount(r.deaths - r0.deaths)}` : '–'}</td>
                            <td className="r num">{fmtCount(r.peakI)}</td>
                            <td className="r num">{Math.round(r.peakIcuPct)}%</td>
                            <td className="r num">{fmtMoney(r.cost)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            );
          })()}
        </main>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}
      <EpiBot context={botContext} defaultOpen={router.query.bot === '1'} />
    </>
  );
}
