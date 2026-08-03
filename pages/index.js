import Head from 'next/head';
import { useState, useEffect, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';

// ---- Dynamic imports (no SSR) ----
const SeirChart    = dynamic(() => import('../components/SeirChart'),    { ssr: false });
const HospitalChart= dynamic(() => import('../components/HospitalChart'),{ ssr: false });
const ForecastChart= dynamic(() => import('../components/ForecastChart'),{ ssr: false });
const CompareChart = dynamic(() => import('../components/CompareChart'), { ssr: false });

// ==================== CONSTANTS ====================
const VIRUSES = [
  { name: 'COVID-19',         emoji: '🦠', desc: 'R₀=2.5 | CFR 2.3%' },
  { name: 'Influenza (H1N1)', emoji: '🤧', desc: 'R₀=1.5 | CFR 0.02%' },
  { name: 'SARS-like',        emoji: '🫁', desc: 'R₀=3.5 | CFR 9.6%' },
  { name: 'Monkeypox',        emoji: '🔴', desc: 'R₀=1.8 | CFR 3.5%' },
  { name: 'MERS',             emoji: '🐪', desc: 'R₀=0.7 | CFR 34%' },
  { name: 'Ebola',            emoji: '💀', desc: 'R₀=2.0 | CFR 50%' },
  { name: 'Nipah',            emoji: '🦇', desc: 'R₀=0.5 | CFR 75%' },
  { name: 'Measles',          emoji: '⚡', desc: 'R₀=15  | CFR 0.2%' },
];

const PRESETS = [
  { label: '— None —', value: null },
  { label: '🏙️ Wuhan Outbreak',      value: { virus: 'COVID-19',       pop: 20000, days: 90, masks: false, school: false, vaccine: false } },
  { label: '🌿 Kerala Containment',   value: { virus: 'COVID-19',       pop: 15000, days: 90, masks: true,  school: true,  vaccine: true  } },
  { label: '💥 Uncontrolled Measles', value: { virus: 'Measles',        pop: 10000, days: 60, masks: false, school: false, vaccine: false } },
  { label: '💉 Vaccine Success',      value: { virus: 'COVID-19',       pop: 10000, days: 60, masks: false, school: false, vaccine: true  } },
  { label: '💀 Ebola Worst Case',     value: { virus: 'Ebola',          pop: 5000,  days: 90, masks: false, school: false, vaccine: false } },
];

const ACTION_CLASS = ['act-0','act-1','act-2','act-3','act-4'];

// ==================== HELPERS ====================
function fmt(n) {
  if (n == null) return '—';
  if (n >= 1_000_000) return (n/1_000_000).toFixed(1)+'M';
  if (n >= 1_000)     return (n/1_000).toFixed(1)+'k';
  return Math.round(n).toLocaleString();
}
function fmtCost(n) {
  if (n == null) return '—';
  if (n >= 10_000_000) return '₹' + (n/10_00_000).toFixed(1) + 'Cr';
  return '₹' + (n/1_00_000).toFixed(1) + 'L';
}
function hospitalClass(status) {
  if (!status) return 'normal';
  if (status.includes('Collapsed'))   return 'collapsed';
  if (status.includes('Overwhelmed')) return 'overwhelmed';
  if (status.includes('Stressed'))    return 'stressed';
  return 'normal';
}


// ==================== CHATBOT ====================
function ChatBot({ simContext }) {
  const [open, setOpen]   = useState(false);
  const [msgs, setMsgs]   = useState([{ role: 'bot', content: '👋 Hi! I\'m EpiBot. Ask me anything about the simulation, viruses, or epidemic policies.' }]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const endRef = useRef(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);

  async function send() {
    const msg = input.trim();
    if (!msg || loading) return;
    setInput('');
    setMsgs(m => [...m, { role: 'user', content: msg }]);
    setLoading(true);
    try {
      const res  = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: msg,
          context: simContext || {},
          history: msgs.slice(-6).map(m => ({ role: m.role === 'bot' ? 'assistant' : 'user', content: m.content })),
        }),
      });
      const data = await res.json();
      setMsgs(m => [...m, { role: 'bot', content: data.reply || data.error || 'Sorry, I had a problem.' }]);
    } catch {
      setMsgs(m => [...m, { role: 'bot', content: '⚠️ Connection error. Please try again.' }]);
    } finally { setLoading(false); }
  }

  return (
    <div className="chat-wrap">
      {open && (
        <div className="chat-panel">
          <div className="chat-header">🤖 EpiBot <span style={{fontSize:11,opacity:0.6,marginLeft:'auto'}}>Powered by Groq × Llama3</span></div>
          <div className="chat-messages">
            {msgs.map((m, i) => (
              <div key={i} className={`chat-msg ${m.role}`}>
                <div className="chat-bubble">{m.content}</div>
              </div>
            ))}
            {loading && (
              <div className="chat-msg bot">
                <div className="chat-bubble">
                  <span className="loading-dot">●</span> <span className="loading-dot">●</span> <span className="loading-dot">●</span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
          <div className="chat-input-row">
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && send()}
              placeholder="Ask about epidemic control..."
            />
            <button className="chat-send" onClick={send} disabled={loading || !input.trim()}>➤</button>
          </div>
        </div>
      )}
      <button className="chat-toggle" onClick={() => setOpen(o => !o)} title="EpiBot AI Assistant">
        {open ? '✕' : '🤖'}
      </button>
    </div>
  );
}


// ==================== MAIN PAGE ====================
export default function Home() {
  // --- Simulation Controls ---
  const [virus,   setVirus]   = useState('COVID-19');
  const [pop,     setPop]     = useState(10000);
  const [days,    setDays]    = useState(60);
  const [mode,    setMode]    = useState('manual');   // manual | ai | compare
  const [masks,   setMasks]   = useState(false);
  const [school,  setSchool]  = useState(false);
  const [vaccine, setVaccine] = useState(false);
  const [preset,  setPreset]  = useState('');
  const [customVirus, setCustomVirus] = useState({ enabled: false, R0: 2.5, incubation: 5, infectious: 7, mortality: 2.0, name: 'Custom-Alpha' });
  const [useCustom, setUseCustom] = useState(false);

  // --- Results ---
  const [results,  setResults]  = useState(null);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState(null);

  // --- Derived context for chatbot ---
  const simContext = results ? {
    virus:           results.virus || virus,
    N:               results.N || pop,
    days:            results.days || days,
    R0:              results.R0,
    peak_infected:   results.seir ? Math.max(...results.seir.I) : null,
    deaths:          results.seir ? results.seir.deaths.at(-1) : null,
    hospital_status: results.hospital?.status,
    forecast_trend:  results.forecast?.trend,
  } : null;

  // --- Apply preset ---
  function applyPreset(val) {
    if (!val) return;
    const p = PRESETS.find(x => x.label === val)?.value;
    if (!p) return;
    setVirus(p.virus); setPop(p.pop); setDays(p.days);
    setMasks(p.masks); setSchool(p.school); setVaccine(p.vaccine);
    setUseCustom(false);
  }

  // --- Run simulation ---
  async function runSimulation() {
    setLoading(true);
    setError(null);
    setResults(null);
    try {
      const body = {
        virus: useCustom ? customVirus.name : virus,
        population: pop,
        days,
        mode,
        interventions: { mask: masks, school, vaccine },
        custom_params: useCustom ? {
          enabled: true,
          R0:          customVirus.R0,
          incubation:  customVirus.incubation,
          infectious:  customVirus.infectious,
          mortality:   customVirus.mortality / 100,
        } : {},
      };

      const res  = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || `HTTP ${res.status}`);
      }

      const data = await res.json();
      setResults(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  // --- Export CSV ---
  function exportCSV() {
    if (!results?.seir) return;
    const seir = results.seir;
    const rows = [['Day','S','E','I','R','Rt','Deaths']];
    for (let i = 0; i < seir.S.length; i++) {
      rows.push([i, seir.S[i], seir.E[i], seir.I[i], seir.R[i], seir.Rt[i], seir.deaths[i]]);
    }
    const csv = rows.map(r => r.join(',')).join('\n');
    const a = document.createElement('a');
    a.href = 'data:text/csv,' + encodeURIComponent(csv);
    a.download = `epicontrol_${virus}_${mode}.csv`;
    a.click();
  }

  // ---- SIDEBAR ----
  const sidebar = (
    <aside className="sidebar">
      {/* Logo */}
      <div className="logo-wrap">
        <div className="logo-icon">🦠</div>
        <div>
          <div className="logo-text">EpiControl AI</div>
          <div className="logo-sub">EPIDEMIC DECISION PLATFORM</div>
        </div>
      </div>

      {/* Preset */}
      <div>
        <div className="section-label">⚡ Quick Presets</div>
        <div className="control-group">
          <select value={preset} onChange={e => { setPreset(e.target.value); applyPreset(e.target.value); }}>
            {PRESETS.map(p => <option key={p.label}>{p.label}</option>)}
          </select>
        </div>
      </div>

      {/* Pathogen */}
      <div>
        <div className="section-label">🦠 Pathogen</div>
        <div className="control-group">
          <label>
            <input type="checkbox" checked={useCustom} onChange={e => setUseCustom(e.target.checked)} />
            {' '}🔬 Use Custom Virus Designer
          </label>
        </div>

        {!useCustom ? (
          <div className="control-group" style={{marginTop:8}}>
            <select value={virus} onChange={e => setVirus(e.target.value)}>
              {VIRUSES.map(v => <option key={v.name} value={v.name}>{v.emoji} {v.name} — {v.desc}</option>)}
            </select>
          </div>
        ) : (
          <div style={{marginTop:10, display:'flex', flexDirection:'column', gap:10}}>
            <div className="control-group">
              <label>Virus Name</label>
              <input type="text" value={customVirus.name} onChange={e => setCustomVirus(v => ({...v, name: e.target.value}))} placeholder="Custom-Alpha" />
            </div>
            <div className="control-group">
              <label>R₀ (Infectivity): <span style={{color:'var(--violet-light)',fontWeight:700}}>{customVirus.R0}</span></label>
              <div className="range-row">
                <input type="range" min={0.3} max={18} step={0.1} value={customVirus.R0} onChange={e => setCustomVirus(v => ({...v, R0: parseFloat(e.target.value)}))} />
                <span className="range-val">{customVirus.R0}</span>
              </div>
            </div>
            <div className="control-group">
              <label>CFR % (Mortality): <span style={{color:'var(--rose)',fontWeight:700}}>{customVirus.mortality}%</span></label>
              <div className="range-row">
                <input type="range" min={0.01} max={80} step={0.1} value={customVirus.mortality} onChange={e => setCustomVirus(v => ({...v, mortality: parseFloat(e.target.value)}))} />
                <span className="range-val">{customVirus.mortality}%</span>
              </div>
            </div>
            <div className="control-group">
              <label>Incubation (days)</label>
              <div className="range-row">
                <input type="range" min={1} max={21} step={1} value={customVirus.incubation} onChange={e => setCustomVirus(v => ({...v, incubation: parseInt(e.target.value)}))} />
                <span className="range-val">{customVirus.incubation}d</span>
              </div>
            </div>
            <div className="control-group">
              <label>Infectious Period (days)</label>
              <div className="range-row">
                <input type="range" min={2} max={21} step={1} value={customVirus.infectious} onChange={e => setCustomVirus(v => ({...v, infectious: parseInt(e.target.value)}))} />
                <span className="range-val">{customVirus.infectious}d</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Population */}
      <div>
        <div className="section-label">👥 Simulation Parameters</div>
        <div className="control-group">
          <label>Population: <strong style={{color:'var(--violet-light)'}}>{pop.toLocaleString()}</strong></label>
          <div className="range-row">
            <input type="range" min={1000} max={100000} step={1000} value={pop} onChange={e => setPop(parseInt(e.target.value))} />
            <span className="range-val">{(pop/1000).toFixed(0)}k</span>
          </div>
        </div>
        <div className="control-group" style={{marginTop:10}}>
          <label>Simulation Days: <strong style={{color:'var(--violet-light)'}}>{days}</strong></label>
          <div className="range-row">
            <input type="range" min={14} max={365} step={7} value={days} onChange={e => setDays(parseInt(e.target.value))} />
            <span className="range-val">{days}d</span>
          </div>
        </div>
      </div>

      {/* Mode */}
      <div>
        <div className="section-label">🎯 Control Mode</div>
        <div className="mode-tabs">
          {['manual','ai','compare'].map(m => (
            <button key={m} className={`mode-tab ${mode===m?'active':''}`} onClick={() => setMode(m)}>
              {m === 'manual' ? '🖐 Manual' : m === 'ai' ? '🤖 AI' : '📊 Compare'}
            </button>
          ))}
        </div>
        {mode === 'ai'      && <p className="tip" style={{marginTop:6}}>AI rule-based agent decides policy each day based on outbreak severity.</p>}
        {mode === 'compare' && <p className="tip" style={{marginTop:6}}>Runs 5 policy strategies simultaneously for side-by-side analysis.</p>}
      </div>

      {/* Interventions */}
      {mode !== 'ai' && mode !== 'compare' && (
        <div>
          <div className="section-label">🛡 Interventions</div>
          <div style={{display:'flex',flexDirection:'column',gap:6}}>
            {[
              { key: 'masks', val: masks, set: setMasks, label: 'Mask Mandate', badge: '−40% β', emoji: '😷' },
              { key: 'school', val: school, set: setSchool, label: 'School Closure', badge: '−28% β', emoji: '🏫' },
              { key: 'vaccine', val: vaccine, set: setVaccine, label: 'Vaccination Drive', badge: '1.2%/day', emoji: '💉' },
            ].map(({ key, val, set, label, badge, emoji }) => (
              <label key={key} className={`check-row ${val?'active':''}`} onClick={() => set(v => !v)}>
                <div className="check-box">{val ? '✓' : ''}</div>
                <span className="check-label">{emoji} {label}</span>
                <span className="check-badge">{badge}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Run */}
      <button className={`run-btn ${loading?'loading':''}`} onClick={runSimulation} disabled={loading}>
        {loading ? '⏳ Simulating...' : '▶  Run Simulation'}
      </button>

      {error && <div style={{background:'rgba(239,68,68,0.1)',border:'1px solid rgba(239,68,68,0.3)',borderRadius:8,padding:'10px 12px',fontSize:12,color:'#fca5a5'}}>
        ⚠️ {error}
      </div>}
    </aside>
  );

  // ---- RESULTS ----
  let body;

  if (loading) {
    body = (
      <div className="empty-state">
        <div style={{fontSize:48}}>⚙️</div>
        <h2 style={{fontSize:20}}>Running Simulation</h2>
        <p>SEIR model is processing {pop.toLocaleString()} agents × {days} days…</p>
        <div className="progress-wrap" style={{width:340}}>
          <div className="progress-bar"><div className="progress-fill" /></div>
        </div>
      </div>
    );

  } else if (!results) {
    body = (
      <div className="empty-state">
        <div className="empty-icon">🔬</div>
        <h2>EpiControl AI</h2>
        <p>Configure your epidemic parameters in the sidebar and click <strong>Run Simulation</strong> to generate a full analysis — SEIR dynamics, hospital capacity, AI decisions, economic impact, and 14-day forecast.</p>
        <div style={{display:'flex',gap:10,flexWrap:'wrap',justifyContent:'center',marginTop:8}}>
          {['🦠 8 Pathogens','🤖 AI Policy Agent','🏥 Hospital Model','💰 Economic Impact','📈 14-Day Forecast','📄 PDF Export'].map(f => (
            <span key={f} style={{background:'rgba(124,58,237,0.12)',border:'1px solid rgba(124,58,237,0.25)',borderRadius:20,padding:'4px 14px',fontSize:12,color:'var(--violet-light)'}}>{f}</span>
          ))}
        </div>
      </div>
    );

  } else if (results.mode === 'compare') {
    // ---- COMPARE RESULTS ----
    const comp   = results.comparison;
    const names  = Object.keys(comp);
    const bestDead = Math.min(...names.map(n => comp[n].economic.deaths));
    const worstDead= Math.max(...names.map(n => comp[n].economic.deaths));

    body = (
      <>
        <div className="page-header">
          <h1>📊 Policy Comparison Analysis</h1>
          <p>{results.virus} · {results.N?.toLocaleString()} population · {results.days} days</p>
        </div>

        {/* Summary Table */}
        <div className="section-card">
          <h2>🏆 All Policies vs Outcomes</h2>
          <table className="econ-table">
            <thead>
              <tr><th>Policy</th><th>Peak Infected</th><th>Deaths</th><th>ICU Status</th><th>Economic Cost</th><th>Deaths Averted</th></tr>
            </thead>
            <tbody>
              {names.map(name => {
                const d = comp[name];
                const peak = Math.max(...d.seir.I);
                const deaths = d.economic.deaths;
                const isBest  = deaths === bestDead;
                const isWorst = deaths === worstDead;
                return (
                  <tr key={name}>
                    <td>
                      <span className={`policy-badge ${isBest?'badge-best':isWorst?'badge-worst':'badge-default'}`}>
                        {isBest ? '✅ ' : isWorst ? '❌ ' : ''}{name}
                      </span>
                    </td>
                    <td style={{fontFamily:'monospace'}}>{fmt(peak)}</td>
                    <td style={{color: deaths === worstDead ? 'var(--rose)' : deaths === bestDead ? 'var(--emerald)' : 'inherit', fontWeight: 700}}>
                      {deaths.toLocaleString()}
                    </td>
                    <td>{d.hospital.status}</td>
                    <td style={{fontFamily:'monospace'}}>{fmtCost(d.economic.total_cost)}</td>
                    <td style={{color:'var(--emerald)', fontWeight:700}}>{(d.economic.deaths_averted || 0).toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Comparison Chart */}
        <div className="section-card">
          <h2>📈 Infection Curves — All Strategies</h2>
          <div className="chart-wrap">
            <CompareChart comparison={comp} />
          </div>
        </div>
      </>
    );

  } else {
    // ---- SINGLE MODE RESULTS ----
    const seir   = results.seir;
    const hosp   = results.hospital;
    const fore   = results.forecast;
    const econ   = results.economic;
    const acts   = results.action_history;
    const peakI  = seir ? Math.max(...seir.I) : 0;
    const finalD = seir ? seir.deaths.at(-1) : 0;
    const finalR = seir ? seir.R.at(-1) : 0;
    const atRate = seir ? ((peakI + finalR) / (results.N || pop) * 100).toFixed(1) : 0;
    const lastRt = seir ? seir.Rt.at(-1) : 0;

    body = (
      <>
        {/* Page Header */}
        <div className="page-header">
          <h1>
            {results.mode === 'ai' ? '🤖 AI Policy Results' : '📊 Simulation Results'}
          </h1>
          <p>{results.virus} · {(results.N||pop).toLocaleString()} population · {results.days} days · R₀ = {results.R0?.toFixed(2)} · CFR = {((results.mortality||0.02)*100).toFixed(2)}%</p>
        </div>

        {/* Hospital Alert Banner */}
        {hosp && (
          <div className={`alert-banner ${hospitalClass(hosp.status)}`}>
            <div className="alert-status">{hosp.status?.split(' ')[0]}</div>
            <div className="alert-text">
              <h4>Healthcare System: {hosp.status?.replace(/^[^\s]+\s/, '')}</h4>
              <p>Peak ICU load: {hosp.peak_icu_pct}% of {hosp.icu_capacity} beds · {hosp.overflow_days} overflow days · {hosp.collapse_days} collapse days</p>
            </div>
          </div>
        )}

        {/* Key Metrics */}
        <div className="metrics-grid">
          <div className="metric-card">
            <div className="metric-label">Peak Infected</div>
            <div className="metric-value violet">{fmt(peakI)}</div>
            <div className="metric-sub">{((peakI/(results.N||pop))*100).toFixed(1)}% of population</div>
          </div>
          <div className="metric-card">
            <div className="metric-label">Est. Deaths</div>
            <div className="metric-value rose">{fmt(finalD)}</div>
            <div className="metric-sub">{((finalD/(results.N||pop))*100).toFixed(2)}% mortality</div>
          </div>
          <div className="metric-card">
            <div className="metric-label">Attack Rate</div>
            <div className="metric-value amber">{atRate}%</div>
            <div className="metric-sub">Population affected</div>
          </div>
          <div className="metric-card">
            <div className="metric-label">Final Rt</div>
            <div className={`metric-value ${lastRt >= 1 ? 'rose' : 'emerald'}`}>{lastRt?.toFixed(2)}</div>
            <div className="metric-sub">{lastRt >= 1 ? 'Still spreading' : 'Epidemic controlled'}</div>
          </div>
          {hosp && <div className="metric-card">
            <div className="metric-label">Peak ICU Load</div>
            <div className={`metric-value ${hosp.peak_icu_pct > 100 ? 'rose' : hosp.peak_icu_pct > 70 ? 'amber' : 'emerald'}`}>{hosp.peak_icu_pct}%</div>
            <div className="metric-sub">of {hosp.icu_capacity} ICU beds</div>
          </div>}
          {econ && <div className="metric-card">
            <div className="metric-label">Economic Cost</div>
            <div className="metric-value blue">{fmtCost(econ.total_cost)}</div>
            <div className="metric-sub">Healthcare + Productivity</div>
          </div>}
        </div>

        {/* SEIR Chart */}
        <div className="section-card">
          <h2>📈 SEIR Epidemic Dynamics</h2>
          <div className="chart-wrap">
            <SeirChart seir={seir} days={results.days} />
          </div>
        </div>

        {/* Two Column: Hospital + Rt */}
        <div className="two-col">
          {hosp && (
            <div className="section-card">
              <h2>🏥 ICU Occupancy Timeline</h2>
              <div className="chart-wrap-sm">
                <HospitalChart daily={hosp.daily_icu_pct} />
              </div>
            </div>
          )}
          {seir && (
            <div className="section-card">
              <h2>🔢 Effective Rt (Reproduction Number)</h2>
              <div className="chart-wrap-sm">
                <SeirChart seir={seir} days={results.days} rtOnly={true} />
              </div>
            </div>
          )}
        </div>

        {/* 14-Day Forecast */}
        {fore && (
          <div className="section-card">
            <h2>🔮 14-Day Epidemic Forecast</h2>
            <div className="three-col" style={{marginBottom:16}}>
              <div><div className="metric-label">Trend</div><div style={{fontSize:18,fontWeight:700,marginTop:4,color:fore.trend==='declining'?'var(--emerald)':'var(--rose)'}}>{fore.trend === 'declining' ? '📉 Declining' : '📈 Rising'}</div></div>
              <div><div className="metric-label">Peak Forecast</div><div style={{fontSize:18,fontWeight:700,marginTop:4,color:'var(--violet-light)'}}>{fmt(fore.peak_forecast)}</div></div>
              <div><div className="metric-label">Days Ahead</div><div style={{fontSize:18,fontWeight:700,marginTop:4}}>{fore.days_ahead}</div></div>
            </div>
            <div className="chart-wrap">
              <ForecastChart seir={seir} forecast={fore} />
            </div>
            <p className="tip" style={{marginTop:8}}>📌 Dotted = forecast · Shaded = 90% confidence interval · Based on recent trend extrapolation</p>
          </div>
        )}

        {/* AI Decision Section */}
        {results.mode === 'ai' && acts && (
          <div className="section-card">
            <h2>🤖 AI Policy Decisions</h2>
            <div className="three-col" style={{marginBottom:16}}>
              <div>
                <div className="metric-label">Most Used Policy</div>
                <div style={{fontWeight:700,marginTop:6,fontSize:15}}>{acts.reduce((a,b,_,arr) => arr.filter(x=>x===a).length>=arr.filter(x=>x===b).length?a:b, acts[0])}</div>
              </div>
              <div>
                <div className="metric-label">Strategy Diversity</div>
                <div style={{fontWeight:700,marginTop:6,fontSize:15}}>{new Set(acts).size} / 5 actions</div>
              </div>
              <div>
                <div className="metric-label">Total Decisions</div>
                <div style={{fontWeight:700,marginTop:6,fontSize:15}}>{acts.length}</div>
              </div>
            </div>
            <div className="metric-label" style={{marginBottom:8}}>Day-by-day policy timeline</div>
            <div className="action-strip">
              {acts.map((a, i) => {
                const idx = ['No Action','Mask Mandate','School Closure','Mask + School','Vaccination Drive'].indexOf(a);
                return <span key={i} className={`action-pill ${ACTION_CLASS[idx] || 'act-0'}`} title={`Day ${i}: ${a}`}>{i+1}</span>;
              })}
            </div>
            <div style={{display:'flex',gap:12,flexWrap:'wrap',marginTop:12}}>
              {[['act-0','No Action'],['act-1','Masks'],['act-2','School'],['act-3','Mask+School'],['act-4','Vaccination']].map(([cls,lbl]) => (
                <span key={cls} className={`action-pill ${cls}`}>{lbl}</span>
              ))}
            </div>
          </div>
        )}

        {/* Economic Impact */}
        {econ && (
          <div className="section-card">
            <h2>💰 Economic Impact Analysis</h2>
            <div className="three-col">
              <div className="metric-card" style={{background:'rgba(239,68,68,0.06)',borderColor:'rgba(239,68,68,0.2)'}}>
                <div className="metric-label">Healthcare Cost</div>
                <div className="metric-value rose" style={{fontSize:22}}>{fmtCost(econ.healthcare_cost)}</div>
                <div className="metric-sub">ICU + Ward beds</div>
              </div>
              <div className="metric-card" style={{background:'rgba(245,158,11,0.06)',borderColor:'rgba(245,158,11,0.2)'}}>
                <div className="metric-label">Productivity Loss</div>
                <div className="metric-value amber" style={{fontSize:22}}>{fmtCost(econ.productivity_loss)}</div>
                <div className="metric-sub">Lost working days</div>
              </div>
              <div className="metric-card" style={{background:'rgba(59,130,246,0.06)',borderColor:'rgba(59,130,246,0.2)'}}>
                <div className="metric-label">Policy Overhead</div>
                <div className="metric-value blue" style={{fontSize:22}}>{fmtCost(econ.policy_cost)}</div>
                <div className="metric-sub">Intervention costs</div>
              </div>
            </div>
            <div style={{marginTop:16, padding:'14px 18px', background:'rgba(124,58,237,0.08)', border:'1px solid rgba(124,58,237,0.2)', borderRadius:10}}>
              <span style={{color:'var(--text-muted)',fontSize:12}}>TOTAL ECONOMIC BURDEN</span>
              <div style={{fontSize:26,fontWeight:800,color:'var(--violet-light)',marginTop:4}}>{fmtCost(econ.total_cost)}</div>
            </div>
          </div>
        )}

        {/* Export */}
        <div className="section-card">
          <h2>📤 Export Results</h2>
          <div className="export-row">
            <button className="export-btn" onClick={exportCSV}>📊 Download CSV</button>
            <button className="export-btn" onClick={() => alert('For PDF reports, use the Streamlit version at apicontrolai.streamlit.app')}>📄 PDF Report</button>
          </div>
          <p className="tip" style={{marginTop:10}}>CSV contains day-by-day SEIR data: Susceptible, Exposed, Infected, Recovered, Rt, Deaths</p>
        </div>
      </>
    );
  }

  return (
    <>
      <Head>
        <title>EpiControl AI — Epidemic Simulation Platform</title>
        <meta name="description" content="Real-time AI-powered epidemic simulation and control decision platform. SEIR modeling, hospital capacity, economic impact, and AI policy optimization." />
        <meta property="og:title" content="EpiControl AI" />
        <meta property="og:description" content="AI-powered epidemic simulation and control decision platform" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🦠</text></svg>" />
      </Head>

      <div className="app-layout">
        {sidebar}
        <main className="main-content">{body}</main>
      </div>

      <ChatBot simContext={simContext} />
    </>
  );
}
