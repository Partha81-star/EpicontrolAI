import Head from 'next/head';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useMemo, useRef, useState } from 'react';
import SiteNav, { REPO_URL } from '../components/SiteNav';
import MiniCurve from '../components/MiniCurve';
import PathogenMap from '../components/PathogenMap';
import { Check } from '../components/Icons';
import { LazyFallback, LazyQuiet } from '../components/LazyFallback';
import { PATHOGENS, simulate } from '../lib/epi';
import { fmtCount, fmtPct, fmtShare } from '../lib/format';

const VirionHero = dynamic(() => import('../components/three/VirionHero'), { ssr: false, loading: LazyQuiet });
const PetriDish = dynamic(() => import('../components/PetriDish'), { ssr: false, loading: LazyFallback });

const DIAL_POP = 10_000;
const DIAL_DAYS = 120;

const MEASURES = [
  { key: 'mask', label: 'Masks' },
  { key: 'school', label: 'Close schools' },
  { key: 'isolate', label: 'Isolate cases' },
  { key: 'vaccine', label: 'Vaccinate' },
];

const STEPS = [
  { title: 'Pick a pathogen', body: 'Eight viruses with WHO-sourced parameters, or design your own by transmissibility, incubation and fatality.' },
  { title: 'Set the population', body: 'A town of ten thousand or all of Mumbai, and how many ICU beds it has per thousand people.' },
  { title: 'Choose the response', body: 'Switch measures on yourself, or hand control to the AI planner, which re-plans every week.' },
  { title: 'Read the outcome', body: 'Deaths, ICU overflow, cost and a 14-day forecast, set against what happens if nobody acts.' },
];

/** Infections in Pune with no action versus under the AI planner. */
function CompareSpark({ none, ai }) {
  const W = 640, H = 190;
  const a = none.series.I, b = ai.series.I;
  const max = Math.max(...a);
  const x = i => (i / (a.length - 1)) * W;
  const y = v => H - 24 - (v / max) * (H - 40);
  const line = arr => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const peak = a.indexOf(max);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" preserveAspectRatio="none" role="img"
      aria-label={`Pune, COVID-19: ${fmtCount(none.summary.deaths)} deaths with no action against ${fmtCount(ai.summary.deaths)} under the AI planner`}>
      <defs>
        <linearGradient id="cs-a" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#FF4F6E" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#FF4F6E" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" x2={W} y1={H - 24} y2={H - 24} stroke="rgba(148,200,212,0.18)" />
      <path d={`${line(a)}L${W},${H - 24}L0,${H - 24}Z`} fill="url(#cs-a)" />
      <path d={line(a)} fill="none" stroke="#FF4F6E" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <path d={line(b)} fill="none" stroke="#46D1E0" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      <text x={x(peak) + 10} y={y(max) + 14} fill="#FF4F6E" fontSize="13" fontWeight="600">No action: {fmtCount(none.summary.deaths)} deaths</text>
      <text x={W - 4} y={H - 32} fill="#46D1E0" fontSize="13" fontWeight="600" textAnchor="end">AI planner: {fmtCount(ai.summary.deaths)} deaths</text>
      <text x="0" y={H - 6} fill="#75929C" fontSize="12">COVID-19 in Pune, 150 days</text>
    </svg>
  );
}

function dialSentence(r0, run) {
  const s = run.summary;
  if (r0 < 1) {
    return <>At R₀ {r0.toFixed(1)}, each generation of cases is smaller than the last. The outbreak fades on its own, infecting <strong>{fmtPct(s.attackRate)}</strong> of people.</>;
  }
  return (
    <>
      At R₀ {r0.toFixed(1)}, <strong>{fmtShare(s.attackRate)}</strong> of a town of 10,000 is infected within {DIAL_DAYS} days if nobody acts.
      {' '}Cases peak on <strong>day {s.peakDay}</strong> and <strong>{fmtCount(s.deaths)}</strong> people die.
    </>
  );
}

export default function Home() {
  const [r0, setR0] = useState(2.5);
  const [measures, setMeasures] = useState({});
  const [resetKey, setResetKey] = useState(0);
  const [stats, setStats] = useState({ s: 416, e: 0, i: 4, r: 0, v: 0 });
  const [hot, setHot] = useState(null);
  const stageRef = useRef(null);

  const dialRun = useMemo(() => simulate({
    custom: { enabled: true, R0: r0, incubation: 5, infectious: 7, cfr: 0.01, hosp: 0.1 },
    N: DIAL_POP, days: DIAL_DAYS, mode: 'manual', policy: {}, withForecast: false,
  }), [r0]);

  const labPreview = useMemo(() => {
    const o = { pathogen: 'covid19', N: 7_200_000, days: 150, withForecast: false };
    return { none: simulate({ ...o, mode: 'manual', policy: {} }), ai: simulate({ ...o, mode: 'ai' }) };
  }, []);

  const pct = ((r0 - 0.5) / (8 - 0.5)) * 100;

  return (
    <>
      <Head>
        <title>EpiControl AI: see the outbreak before it happens</title>
        <meta name="description" content="Simulate how a virus spreads through an Indian city, test masks, school closures, isolation and vaccines, and let an AI planner find the response that saves the most lives for the money." />
        <meta property="og:title" content="EpiControl AI" />
        <meta property="og:description" content="Epidemic simulation and AI policy planning for Indian cities." />
      </Head>
      <a className="skip-link" href="#main">Skip to content</a>
      <SiteNav />

      <header className="hero">
        <VirionHero r0={r0} className="hero-canvas" stageRef={stageRef} />
        <div className="hero-copy">
          <h1 className="display">See the outbreak before it happens</h1>
          <p className="lede">
            EpiControl AI simulates how a virus moves through an Indian city, tests masks, school closures,
            isolation and vaccines against it, and lets an AI planner find the response that saves the most
            lives for the money.
          </p>
          <div className="hero-actions">
            <Link href="/lab" className="btn btn-primary">Open the Lab</Link>
            <Link href="/spread" className="btn btn-ghost">Watch it spread across India</Link>
          </div>
        </div>
        <div className="hero-stage" ref={stageRef} aria-hidden="true" />
        <div className="dial">
          <div className="dial-head">
            <label htmlFor="r0-dial">How contagious is it? Drag to change R₀</label>
            <output htmlFor="r0-dial" className="dial-value num">{r0.toFixed(1)}</output>
          </div>
          <input
            id="r0-dial"
            type="range"
            className="r-i"
            min={0.5}
            max={8}
            step={0.1}
            value={r0}
            style={{ '--pct': `${pct}%` }}
            onChange={e => setR0(parseFloat(e.target.value))}
          />
          <div className="dial-curve">
            <MiniCurve series={dialRun.series} height={80} label={`Epidemic curve at R₀ ${r0.toFixed(1)}`} />
          </div>
          <div className="legend" style={{ marginBottom: 8 }}>
            <span><i className="swatch" style={{ background: 'var(--s)' }} />Susceptible</span>
            <span><i className="swatch" style={{ background: 'var(--i)' }} />Infected</span>
            <span><i className="swatch" style={{ background: 'var(--r)' }} />Recovered</span>
          </div>
          <p className="dial-read" aria-live="polite">{dialSentence(r0, dialRun)}</p>
        </div>
      </header>

      <main id="main">
        <section className="section" aria-labelledby="petri-title">
          <div className="section-inner petri">
            <div className="petri-copy">
              <h2 id="petri-title">Every dot is a person</h2>
              <div className="prose">
                <p>
                  Four hundred and twenty people wander a dish. Red dots are contagious and infect anyone who
                  comes close. Switch on a measure and the outbreak changes in front of you.
                </p>
              </div>
              <div className="toggle-grid" role="group" aria-label="Measures">
                {MEASURES.map(m => (
                  <button
                    key={m.key}
                    className="toggle"
                    aria-pressed={!!measures[m.key]}
                    onClick={() => setMeasures(x => ({ ...x, [m.key]: !x[m.key] }))}
                  >
                    <span className="toggle-box"><Check /></span>
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="legend" style={{ marginBottom: 24 }} aria-live="off">
                <span><i className="swatch" style={{ background: 'var(--s)' }} />Susceptible <b className="num">{stats.s}</b></span>
                <span><i className="swatch" style={{ background: 'var(--e)' }} />Exposed <b className="num">{stats.e}</b></span>
                <span><i className="swatch" style={{ background: 'var(--i)' }} />Infected <b className="num">{stats.i}</b></span>
                <span><i className="swatch" style={{ background: 'var(--r)' }} />Recovered <b className="num">{stats.r}</b></span>
                <span><i className="swatch" style={{ background: 'var(--v)' }} />Vaccinated <b className="num">{stats.v}</b></span>
              </div>
              <button className="btn btn-ghost" onClick={() => setResetKey(k => k + 1)}>Restart the outbreak</button>
            </div>
            <PetriDish measures={measures} resetKey={resetKey} onStats={setStats} />
          </div>
        </section>

        <section className="section" id="how" aria-labelledby="how-title">
          <div className="section-inner">
            <div className="section-head">
              <h2 id="how-title">From a pathogen to a policy in four steps</h2>
            </div>
            <ol className="steps" style={{ listStyle: 'none' }}>
              {STEPS.map((s, i) => (
                <li key={s.title} className="step">
                  <span className="step-n num" aria-hidden="true">{i + 1}</span>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="section" aria-labelledby="pathogen-title">
          <div className="section-inner">
            <div className="section-head">
              <h2 id="pathogen-title">Where each pathogen sits</h2>
              <p className="prose">
                Measles spreads fastest. Nipah kills most of the people it infects but rarely passes between them.
                The outbreaks that worry planners sit up and to the right. Select a pathogen to simulate it.
              </p>
            </div>
            <div className="pathogen-grid">
              <PathogenMap hot={hot} onHover={setHot} />
              <ul className="pathogen-list">
                {PATHOGENS.map(p => (
                  <li key={p.id}>
                    <Link
                      href={`/lab?pathogen=${p.id}`}
                      className={hot === p.id ? 'hot' : undefined}
                      onMouseEnter={() => setHot(p.id)}
                      onMouseLeave={() => setHot(null)}
                    >
                      <span className="pname">{p.name}</span>
                      <span className="num muted">R₀ {p.R0}</span>
                      <span className="num dim">{fmtPct(p.cfr, p.cfr < 0.01 ? 2 : 1)} fatal</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="section" aria-labelledby="tools-title">
          <div className="section-inner">
            <div className="section-head">
              <h2 id="tools-title">Three ways in</h2>
            </div>
            <div className="tools">
              <Link href="/lab" className="tool tool-lab">
                <h3>The Lab</h3>
                <p>
                  Run a full outbreak for any population, replay it day by day, and compare every policy by deaths
                  and cost. Each AI decision comes with the numbers behind it.
                </p>
                <ul>
                  {['Live SEIR model', 'AI planner', 'Cost of delay', 'Policy frontier', '14-day forecast', 'CSV and printable report'].map(t => <li key={t}>{t}</li>)}
                </ul>
                <div className="tool-preview">
                  <CompareSpark none={labPreview.none} ai={labPreview.ai} />
                </div>
                <span className="tool-cta">Open the Lab</span>
              </Link>
              <Link href="/spread" className="tool">
                <h3>Outbreak map</h3>
                <p>
                  Seed an outbreak in any of 20 Indian cities and watch travel carry it to the rest. See the day it
                  reaches each city, and how many days a travel restriction buys.
                </p>
                <span className="tool-cta">Open the map</span>
              </Link>
              <Link href="/lab?bot=1" className="tool">
                <h3>EpiBot</h3>
                <p>
                  Ask why the curve did what it did. EpiBot reads your current simulation and answers in plain
                  language, with the numbers from your run.
                </p>
                <span className="tool-cta">Ask EpiBot in the Lab</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <p>
          Built by Team Neural Mavericks for PRAKALP 2026, Hope Foundation&rsquo;s I²IT, Pune. The model is for
          education and planning exercises, not clinical decisions.
        </p>
        <a href={REPO_URL} target="_blank" rel="noreferrer">Source code on GitHub</a>
      </footer>
    </>
  );
}
