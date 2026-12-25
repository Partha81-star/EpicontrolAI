import Head from 'next/head';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import SiteNav from '../components/SiteNav';
import Range from '../components/Range';
import { Play, Pause, Replay } from '../components/Icons';
import { LazyFallback } from '../components/LazyFallback';
import { PATHOGENS, getPathogen } from '../lib/epi';
import { CITIES } from '../lib/places';
import { simulateSpread } from '../lib/spread';
import { fmtCount, fmtPct } from '../lib/format';

const SpreadMap3D = dynamic(() => import('../components/three/SpreadMap3D'), { ssr: false, loading: LazyFallback });

const DAYS_PER_SECOND = 8;
const MEASURES = [
  { key: 'mask', label: 'Masks everywhere' },
  { key: 'isolate', label: 'Test and isolate' },
];

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export default function Spread() {
  const router = useRouter();
  const [pathogen, setPathogen] = useState('covid19');
  const [seed, setSeed] = useState('mumbai');
  const [cut, setCut] = useState(0);
  const [days, setDays] = useState(240);
  const [policy, setPolicy] = useState({});
  const [day, setDay] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const dayRef = useRef(0);
  dayRef.current = day;
  // Playback position in fractional days; playFrom resets it, which also
  // restarts a loop that is already running.
  const posRef = useRef(0);
  const playFrom = useCallback(d => { posRef.current = d; setDay(d); setPlaying(true); }, []);

  useEffect(() => {
    if (!router.isReady || hydrated) return;
    const q = router.query;
    if (PATHOGENS.some(p => p.id === q.pathogen)) setPathogen(q.pathogen);
    if (CITIES.some(c => c.id === q.seed)) setSeed(q.seed);
    if (q.cut) setCut(Math.min(0.9, Math.max(0, parseFloat(q.cut) || 0)));
    if (q.days) setDays(Math.min(365, Math.max(90, parseInt(q.days, 10) || 240)));
    setHydrated(true);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) playFrom(0);
    else setDay(null);
  }, [router.isReady, router.query, hydrated, playFrom]);

  useEffect(() => {
    if (!hydrated) return;
    const qs = new URLSearchParams({ pathogen, seed, cut: String(cut), days: String(days) }).toString();
    const url = `${window.location.pathname}?${qs}`;
    window.history.replaceState({ ...window.history.state, as: url, url }, '', url);
  }, [pathogen, seed, cut, days, hydrated]);

  const args = useMemo(() => ({ pathogen, seed, travelCut: cut, days, policy }), [pathogen, seed, cut, days, policy]);
  const deferred = useDeferredValue(args);
  const run = useMemo(() => simulateSpread(deferred), [deferred]);
  const open = useMemo(() => (deferred.travelCut > 0 ? simulateSpread({ ...deferred, travelCut: 0 }) : null), [deferred]);

  useEffect(() => {
    if (!playing) return undefined;
    let raf;
    let last = performance.now();
    posRef.current = dayRef.current ?? 0;
    const tick = now => {
      // Frame timestamps can precede the loop's start: never go below day 0.
      posRef.current += (Math.max(0, now - last) / 1000) * DAYS_PER_SECOND;
      last = now;
      if (posRef.current >= run.days) { setDay(null); setPlaying(false); return; }
      setDay(Math.floor(posRef.current));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, run.days]);

  const shown = Math.max(0, Math.min(day ?? run.days, run.days));
  const prevalence = useMemo(() => run.cities.map(c => (c.I[shown] >= 1 ? c.I[shown] / c.pop : 0)), [run, shown]);
  const reached = run.cities.filter(c => c.arrival != null && c.arrival <= shown).length;
  const ranked = useMemo(() => [...run.cities].sort((a, b) => (a.arrival ?? 1e9) - (b.arrival ?? 1e9)), [run]);
  const seedCity = run.cities.find(c => c.id === run.seed);
  const maxPrev = Math.max(0.0001, ...run.cities.map(c => c.peakI / c.pop));

  // What restricting travel changes, measured against the cities open travel
  // reaches: some are spared for the whole window, the rest are reached later.
  const travel = useMemo(() => {
    if (!open) return null;
    const reachedOpen = open.cities.filter(c => c.id !== open.seed && c.arrival != null);
    const delays = [];
    let spared = 0;
    reachedOpen.forEach(o => {
      const r = run.cities.find(c => c.id === o.id);
      if (r.arrival == null) spared++;
      else delays.push(r.arrival - o.arrival);
    });
    return { total: reachedOpen.length, delays, spared };
  }, [open, run]);
  const firstOther = ranked.find(c => c.id !== run.seed && c.arrival != null);

  const togglePlay = () => {
    if (playing) { setPlaying(false); return; }
    playFrom(day == null || day >= run.days ? 0 : day);
  };
  const pickSeed = id => { setSeed(id); playFrom(0); };

  return (
    <>
      <Head>
        <title>Outbreak map: EpiControl AI</title>
        <meta name="description" content="Seed an outbreak in any of 20 Indian cities and watch travel carry it across the country." />
      </Head>
      <a className="skip-link" href="#spread-panel">Skip to map controls</a>
      <SiteNav compact />

      <div className="spread">
        <div className="spread-stage">
          <SpreadMap3D cities={CITIES} prevalence={prevalence} seedId={run.seed} onPick={pickSeed} />
          <div className="spread-overlay">
            <div className="spread-day num" aria-live="off">
              <small>Reached {reached} of {CITIES.length} cities</small>
              Day {shown}
            </div>
            <div className="map-legend">
              <span>First cases</span>
              <span className="ramp" aria-hidden="true" />
              <span>1 in 20 infected</span>
            </div>
          </div>
        </div>

        <aside id="spread-panel" className="spread-panel" aria-label="Outbreak map controls">
          <div>
            <h1>Outbreak map</h1>
            <p className="small muted" style={{ marginTop: 10 }}>
              One infected traveller is enough to start a new outbreak. Pick where it begins and watch the busiest travel
              routes carry it to the rest of India. Column height is the share of each city infected that day.
            </p>
          </div>

          <div className="ctl-group">
            <div className="ctl-row">
              <label htmlFor="sp-path" className="ctl-row-head">Pathogen</label>
              <select id="sp-path" className="select" value={pathogen} onChange={e => { setPathogen(e.target.value); playFrom(0); }}>
                {PATHOGENS.map(p => <option key={p.id} value={p.id}>{p.name} (R₀ {p.R0})</option>)}
              </select>
            </div>
            <div className="ctl-row">
              <label htmlFor="sp-seed" className="ctl-row-head">Outbreak starts in</label>
              <select id="sp-seed" className="select" value={seed} onChange={e => pickSeed(e.target.value)}>
                {CITIES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="ctl-row">
              <div className="ctl-row-head">
                <label htmlFor="sp-cut">Restrict travel between cities</label>
                <output htmlFor="sp-cut" className="num">{cut === 0 ? 'Open' : `−${Math.round(cut * 100)}%`}</output>
              </div>
              <Range id="sp-cut" value={cut} min={0} max={0.9} step={0.05} onChange={setCut} />
            </div>
            <div className="ctl-row">
              <div className="ctl-row-head">
                <label htmlFor="sp-days">Days</label>
                <output htmlFor="sp-days" className="num">{days}</output>
              </div>
              <Range id="sp-days" value={days} min={90} max={365} step={5} onChange={setDays} />
            </div>
            <div className="toggle-grid" role="group" aria-label="Measures in every city" style={{ marginBottom: 0 }}>
              {MEASURES.map(m => (
                <button key={m.key} className="toggle" aria-pressed={!!policy[m.key]} onClick={() => setPolicy(p => ({ ...p, [m.key]: !p[m.key] }))}>
                  <span className="toggle-box" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.5 6.2l2.3 2.3 4.7-4.9" stroke="#0B1D26" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </span>
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="panel playback" style={{ padding: '8px 12px 8px 8px' }} role="group" aria-label="Playback">
            <button className="play" onClick={togglePlay} aria-label={playing ? 'Pause' : day == null ? 'Replay' : 'Play'}>
              {playing ? <Pause /> : day == null ? <Replay /> : <Play />}
            </button>
            <label htmlFor="sp-scrub" className="sr-only">Day</label>
            <Range id="sp-scrub" value={shown} min={0} max={run.days} step={1} onChange={v => { setPlaying(false); setDay(v >= run.days ? null : v); }} />
          </div>

          <div className="callout" style={{ padding: '14px 16px' }}>
            {travel && travel.total ? (
              travel.spared ? (
                <p>
                  Cutting travel by {Math.round(cut * 100)}% keeps
                  {' '}<strong className="c-r">{travel.spared} of the {travel.total} cities</strong> that open travel would reach
                  {' '}free of the outbreak for all {run.days} days
                  {travel.delays.length === 1
                    ? <>, and delays the other one by <strong className="c-e">{travel.delays[0]} days</strong></>
                    : travel.delays.length > 1
                      ? <>, and delays the other {travel.delays.length} by a median of <strong className="c-e">{median(travel.delays)} days</strong></>
                      : null}.
                </p>
              ) : (
                <p>
                  Cutting travel by {Math.round(cut * 100)}% delays the outbreak by a median of
                  {' '}<strong className="c-e">{median(travel.delays)} days</strong> per city. It slows the spread; it does not stop it.
                </p>
              )
            ) : firstOther ? (
              <p>
                {getPathogen(pathogen).name} leaves {seedCity.name} and reaches {firstOther.name} on day {firstOther.arrival}.
                {' '}Restrict travel to see how many days that buys.
              </p>
            ) : (
              <p>The outbreak never leaves {seedCity.name} in {run.days} days.</p>
            )}
          </div>

          <div className="table-wrap">
            <table className="city-table">
              <caption className="sr-only">Cities ordered by the day the outbreak reaches them</caption>
              <thead>
                <tr>
                  <th scope="col">City</th>
                  <th scope="col" className="r">Reached</th>
                  {open && <th scope="col" className="r">Delay</th>}
                  <th scope="col" className="r">Infected now</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map(c => {
                  const isReached = c.arrival != null && c.arrival <= shown;
                  const now = c.I[shown] >= 1 ? c.I[shown] : 0;
                  const o = open?.cities.find(x => x.id === c.id);
                  return (
                    <tr key={c.id} className={isReached ? 'reached' : undefined}>
                      <td>
                        <button onClick={() => pickSeed(c.id)} aria-label={`Start the outbreak in ${c.name}`}>{c.name}</button>
                        {c.id === run.seed && <span className="xsmall c-i" style={{ marginLeft: 6 }}>start</span>}
                      </td>
                      <td className="r num">{c.arrival == null ? '–' : `Day ${c.arrival}`}</td>
                      {open && <td className="r num c-e">{c.id === run.seed || c.arrival == null || o?.arrival == null ? '–' : `+${c.arrival - o.arrival}`}</td>}
                      <td className="r num">
                        {now ? fmtCount(now) : '–'}
                        <span className="prev-bar" style={{ width: `${Math.min(100, ((now / c.pop) / maxPrev) * 100)}%`, opacity: now ? 1 : 0 }} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="xsmall dim">
            {fmtCount(run.totalI[shown])} people infected across all 20 cities on day {shown}; {fmtPct(run.cities.reduce((a, c) => a + c.cum[shown], 0) / CITIES.reduce((a, c) => a + c.pop, 0))} of their combined population infected so far.
            {' '}A city counts as reached at 100 active cases. For a single city in depth, open it in the <Link href={`/lab?pathogen=${pathogen}&place=${seed}`} style={{ textDecoration: 'underline' }}>Lab</Link>.
          </p>
        </aside>
      </div>
    </>
  );
}
