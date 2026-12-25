/**
 * EpiControl AI: epidemic engine (JavaScript).
 *
 * Deterministic compartmental model S → E → I → R/D with a vaccinated
 * compartment V. Runs in the browser (instant, live updates) and in the
 * Next.js API routes. Ported from services/python-api/simulate.py and
 * extended with:
 *   - ICU overflow that raises mortality for patients who cannot get a bed
 *   - a look-ahead planner (model-predictive control) for AI mode
 *   - a model-based forecast with an R₀ uncertainty band
 *   - intervention start day, cost-of-delay and Pareto analyses
 */

// ==================== PATHOGENS ====================
// R₀, incubation and infectious periods (days), case fatality rate and
// hospitalisation rate. Values follow data/virus_configs.py and
// data/who_params.json.
export const PATHOGENS = [
  { id: 'covid19', name: 'COVID-19',         R0: 2.5,  incubation: 5,  infectious: 7,  cfr: 0.023,  hosp: 0.15, family: 'Coronavirus',   note: 'Airborne respiratory virus with high transmissibility and moderate mortality.' },
  { id: 'h1n1',    name: 'Influenza H1N1',   R0: 1.5,  incubation: 2,  infectious: 5,  cfr: 0.0002, hosp: 0.05, family: 'Orthomyxovirus', note: 'Fast generation time, low mortality, hits younger people hardest.' },
  { id: 'sars',    name: 'SARS-like',        R0: 3.5,  incubation: 6,  infectious: 10, cfr: 0.096,  hosp: 0.30, family: 'Coronavirus',   note: 'Hypothetical SARS-class virus: severe respiratory illness, high mortality.' },
  { id: 'mpox',    name: 'Mpox',             R0: 1.8,  incubation: 12, infectious: 14, cfr: 0.035,  hosp: 0.10, family: 'Orthopoxvirus', note: 'Close-contact spread with a long incubation period.' },
  { id: 'mers',    name: 'MERS',             R0: 0.7,  incubation: 5,  infectious: 11, cfr: 0.344,  hosp: 0.60, family: 'Coronavirus',   note: 'Very deadly but limited human-to-human transmission (R₀ below 1).' },
  { id: 'ebola',   name: 'Ebola',            R0: 2.0,  incubation: 8,  infectious: 10, cfr: 0.50,   hosp: 0.80, family: 'Filovirus',     note: 'Body-fluid transmission, half of cases are fatal without treatment.' },
  { id: 'nipah',   name: 'Nipah',            R0: 0.5,  incubation: 14, infectious: 9,  cfr: 0.75,   hosp: 0.90, family: 'Henipavirus',   note: 'Zoonotic, recurrent outbreaks in Kerala; extremely lethal.' },
  { id: 'measles', name: 'Measles',          R0: 15,   incubation: 10, infectious: 8,  cfr: 0.002,  hosp: 0.10, family: 'Paramyxovirus', note: 'The most contagious virus known; one case infects 12–18 others.' },
];

export function getPathogen(id) {
  return PATHOGENS.find(p => p.id === id) || PATHOGENS[0];
}

// ==================== INTERVENTIONS ====================
// beta: multiplier on transmission while active. vacc: share of susceptible
// people immunised per day. cost: economic cost in ₹ per person per day
// (lost activity, learning loss, testing and campaign costs).
export const INTERVENTIONS = [
  { key: 'mask',    label: 'Mask mandate',      effect: 'Cuts transmission by 40%',              beta: 0.60, cost: 2 },
  { key: 'school',  label: 'School closure',    effect: 'Cuts transmission by 28%',              beta: 0.72, cost: 45 },
  { key: 'isolate', label: 'Test and isolate',  effect: 'Cuts transmission by 30%',              beta: 0.70, cost: 12 },
  { key: 'vaccine', label: 'Vaccination drive', effect: 'Immunises 1.2% of susceptible people a day', vacc: 0.012, cost: 8 },
];

// Every combination of the four interventions: the AI planner's action space,
// ordered from least to most costly.
export const POLICY_SPACE = (() => {
  const out = [];
  for (let m = 0; m < 1 << INTERVENTIONS.length; m++) {
    const policy = {};
    let cost = 0;
    INTERVENTIONS.forEach((iv, i) => { if (m & (1 << i)) { policy[iv.key] = true; cost += iv.cost; } });
    out.push({ policy, cost });
  }
  return out.sort((a, b) => a.cost - b.cost).map((o, idx) => ({ ...o, idx }));
})();

export const NAMED_POLICIES = [
  { name: 'No intervention',   policy: {} },
  { name: 'Masks only',        policy: { mask: true } },
  { name: 'School closure',    policy: { school: true } },
  { name: 'Vaccination only',  policy: { vaccine: true } },
  { name: 'Full intervention', policy: { mask: true, school: true, isolate: true, vaccine: true } },
];

// ==================== ECONOMIC CONSTANTS (₹) ====================
const WARD_DAY = 4_000;       // hospital ward bed per day
const ICU_DAY = 15_000;       // ICU bed per day
const WARD_STAY = 7;          // days
const ICU_STAY = 10;          // days
const SICK_DAYS = 10;         // working days lost per infection
const WAGE_DAY = 350;         // average daily earnings
const OVERFLOW_CFR_MULT = 1.0; // patients without an ICU bed die at (1 + mult) × CFR

const SUBSTEPS = 4;           // Euler sub-steps per day (stable even for measles)

// ==================== CORE MODEL ====================
export function buildParams({ pathogen, custom, N = 10_000, icuPerThousand = 1.2 }) {
  const src = custom?.enabled ? custom : getPathogen(pathogen);
  const R0 = Number(src.R0);
  const incubation = Math.max(0.5, Number(src.incubation));
  const infectious = Math.max(0.5, Number(src.infectious));
  const cfr = Math.min(0.95, Math.max(0, Number(src.cfr)));
  const hosp = Math.min(1, Math.max(0.01, Number(src.hosp ?? 0.15)));
  const gamma = 1 / infectious;
  return {
    N,
    R0,
    incubation,
    infectious,
    cfr,
    hosp,
    beta: R0 * gamma,
    sigma: 1 / incubation,
    gamma,
    icuShare: hosp / 3,                                    // share of active cases needing ICU
    icuCap: Math.max(5, Math.round((N * icuPerThousand) / 1000)),
  };
}

export function initialState(N, seedFraction = 0.001) {
  const seed = Math.max(1, N * seedFraction);
  return { S: N - 2 * seed, E: seed, I: seed, R: 0, V: 0, D: 0, cumInf: 0, overflowD: 0 };
}

function policyMultipliers(policy) {
  let bm = 1;
  let vacc = 0;
  let cost = 0;
  for (const iv of INTERVENTIONS) {
    if (!policy?.[iv.key]) continue;
    if (iv.beta) bm *= iv.beta;
    if (iv.vacc) vacc += iv.vacc;
    cost += iv.cost;
  }
  return { bm, vacc, cost };
}

/** Advance `st` (mutated) by one day under `policy`. Returns ₹ policy cost for the day. */
function stepDay(st, p, policy, betaScale = 1) {
  const { bm, vacc, cost } = policyMultipliers(policy);
  const beta = p.beta * bm * betaScale;
  const dt = 1 / SUBSTEPS;
  for (let k = 0; k < SUBSTEPS; k++) {
    const inf = Math.min(st.S, beta * st.S * st.I / p.N * dt);
    const vac = Math.min(st.S - inf, vacc * st.S * dt);
    const prog = p.sigma * st.E * dt;
    const res = p.gamma * st.I * dt;
    const demand = st.I * p.icuShare;
    const over = demand > p.icuCap ? (demand - p.icuCap) / demand : 0;
    const cfrEff = Math.min(0.95, p.cfr * (1 + OVERFLOW_CFR_MULT * over));
    const dead = res * cfrEff;
    st.S -= inf + vac;
    st.E += inf - prog;
    st.I += prog - res;
    st.R += res - dead;
    st.V += vac;
    st.D += dead;
    st.cumInf += inf;
    st.overflowD += res * (cfrEff - p.cfr);
  }
  return cost * p.N;
}

function snapshot(series, st, p, policy) {
  const { bm } = policyMultipliers(policy);
  const demand = st.I * p.icuShare;
  series.S.push(Math.round(st.S));
  series.E.push(Math.round(st.E));
  series.I.push(Math.round(st.I));
  series.R.push(Math.round(st.R));
  series.V.push(Math.round(st.V));
  series.D.push(Math.round(st.D));
  series.cumInf.push(Math.round(st.cumInf));
  series.Rt.push(+((p.beta * bm / p.gamma) * (st.S / p.N)).toFixed(3));
  series.icuPct.push(+((demand / p.icuCap) * 100).toFixed(1));
}

function emptySeries() {
  return { S: [], E: [], I: [], R: [], V: [], D: [], cumInf: [], Rt: [], icuPct: [], policy: [] };
}

// ==================== ECONOMICS ====================
export function economics({ infections, deaths, hosp, policyCost }) {
  const hospitalised = infections * hosp;
  const icuPatients = hospitalised / 3;
  const healthcare = hospitalised * WARD_STAY * WARD_DAY + icuPatients * ICU_STAY * ICU_DAY;
  const productivity = infections * SICK_DAYS * WAGE_DAY;
  return {
    infections: Math.round(infections),
    deaths: Math.round(deaths),
    hospitalised: Math.round(hospitalised),
    healthcare: Math.round(healthcare),
    productivity: Math.round(productivity),
    policy: Math.round(policyCost),
    total: Math.round(healthcare + productivity + policyCost),
  };
}

export function hospitalStatus(peakPct) {
  if (peakPct > 150) return { key: 'collapsed',   label: 'Collapsed' };
  if (peakPct > 100) return { key: 'overwhelmed', label: 'Overwhelmed' };
  if (peakPct > 70)  return { key: 'stressed',    label: 'Under strain' };
  return { key: 'normal', label: 'Coping' };
}

// ==================== AI PLANNER ====================
// Model-predictive control: every DECIDE_EVERY days the planner simulates each
// of the 16 policy combinations HORIZON days ahead from the current state and
// keeps the one with the lowest total cost, where cost = healthcare +
// lost productivity + policy cost + deaths × lifeValue + a switching penalty
// for every measure it turns on or off (frequent changes erode compliance).
const HORIZON = 28;
const DECIDE_EVERY = 7;
const SWITCH_COST = 25; // ₹ per person for each measure toggled

function cloneState(st) { return { ...st }; }

function toggles(a, b) {
  return INTERVENTIONS.reduce((n, iv) => n + (!!a?.[iv.key] !== !!b?.[iv.key] ? 1 : 0), 0);
}

function evaluatePolicy(st0, p, option, current, lifeValue) {
  const st = cloneState(st0);
  let policyCost = 0;
  for (let d = 0; d < HORIZON; d++) policyCost += stepDay(st, p, option.policy);
  const deaths = st.D - st0.D;
  const econ = economics({ infections: st.cumInf - st0.cumInf, deaths, hosp: p.hosp, policyCost });
  const switchCost = toggles(option.policy, current) * SWITCH_COST * p.N;
  return {
    idx: option.idx,
    policy: option.policy,
    deaths,
    cost: econ.total,
    score: econ.total + switchCost + deaths * lifeValue,
  };
}

function decide(st, p, current, lifeValue) {
  const candidates = POLICY_SPACE.map(opt => evaluatePolicy(st, p, opt, current, lifeValue));
  let best = candidates[0];
  for (const c of candidates) if (c.score < best.score - 1e-6) best = c;
  return { best, candidates };
}

// ==================== SIMULATION ====================
/**
 * @param {object} o
 * @param {string} o.pathogen      pathogen id
 * @param {object} [o.custom]      { enabled, R0, incubation, infectious, cfr, hosp }
 * @param {number} o.N             population
 * @param {number} o.days          days to simulate
 * @param {'manual'|'ai'} o.mode
 * @param {object} [o.policy]      { mask, school, isolate, vaccine } (manual)
 * @param {number} [o.startDay]    day the manual policy starts
 * @param {number} [o.icuPerThousand]
 * @param {number} [o.lifeValue]   ₹ the AI planner weighs one death at
 * @param {boolean} [o.withForecast]
 */
export function simulate(o) {
  const {
    N = 10_000, days = 90, mode = 'manual', policy = {}, startDay = 0,
    lifeValue = 1e7, withForecast = true,
  } = o;
  const p = buildParams(o);
  const st = initialState(N);
  const series = emptySeries();
  const decisions = [];
  let policyCost = 0;
  let active = {};

  for (let day = 0; day <= days; day++) {
    if (mode === 'ai') {
      if (day % DECIDE_EVERY === 0 && day < days) {
        const { best, candidates } = decide(st, p, active, lifeValue);
        const changed = toggles(best.policy, active) > 0;
        if (changed || day === 0) {
          const ranked = [...candidates].sort((a, b) => a.score - b.score);
          const doNothing = candidates.find(c => c.idx === 0);
          decisions.push({
            day,
            policy: best.policy,
            previous: active,
            label: policyLabel(best.policy),
            infectedShare: st.I / N,
            icuPct: (st.I * p.icuShare) / p.icuCap * 100,
            chosen: best,
            runnerUp: ranked[1],
            doNothing,
          });
          if (changed) policyCost += toggles(best.policy, active) * SWITCH_COST * N;
        }
        active = best.policy;
      }
      series.policy.push(active);
    } else {
      active = day >= startDay ? policy : {};
    }
    snapshot(series, st, p, active);
    if (day < days) policyCost += stepDay(st, p, active);
  }

  // Counterfactual: the same outbreak with no intervention at all.
  const baseline = mode === 'manual' && !hasAny(policy) ? null : quickRun(o, {});

  const peakI = Math.max(...series.I);
  const peakDay = series.I.indexOf(peakI);
  const peakIcuPct = Math.max(...series.icuPct);
  const econ = economics({ infections: st.cumInf, deaths: st.D, hosp: p.hosp, policyCost });
  const summary = {
    peakI,
    peakDay,
    peakShare: peakI / N,
    deaths: Math.round(st.D),
    overflowDeaths: Math.round(st.overflowD),
    infections: Math.round(st.cumInf),
    attackRate: st.cumInf / N,
    finalRt: series.Rt[series.Rt.length - 1],
    peakIcuPct,
    overflowDays: series.icuPct.filter(v => v > 100).length,
    icuCap: p.icuCap,
    hospital: hospitalStatus(peakIcuPct),
    livesSaved: baseline ? Math.max(0, Math.round(baseline.deaths - st.D)) : 0,
    baselineDeaths: baseline ? Math.round(baseline.deaths) : Math.round(st.D),
  };

  return {
    params: p,
    mode,
    days,
    series,
    decisions,
    summary,
    economics: econ,
    forecast: withForecast ? forecastFrom(st, p, active, 14, days) : null,
  };
}

function hasAny(policy) {
  return INTERVENTIONS.some(iv => policy?.[iv.key]);
}

/** Fast run returning only totals (used for baselines, comparisons, sweeps). */
export function quickRun(o, policy, startDay = 0) {
  const p = buildParams(o);
  const st = initialState(p.N);
  let policyCost = 0;
  let peakI = 0;
  let peakIcu = 0;
  const days = o.days ?? 90;
  for (let day = 0; day < days; day++) {
    const active = day >= startDay ? policy : {};
    policyCost += stepDay(st, p, active);
    if (st.I > peakI) peakI = st.I;
  }
  peakIcu = (peakI * p.icuShare) / p.icuCap * 100;
  const econ = economics({ infections: st.cumInf, deaths: st.D, hosp: p.hosp, policyCost });
  return { deaths: st.D, peakI, peakIcuPct: peakIcu, cost: econ.total, econ, infections: st.cumInf };
}

// ==================== FORECAST ====================
/** Continue the epidemic for `ahead` days under the current policy, with an R₀ ±15% band. */
export function forecastFrom(st, p, policy, ahead, lastDay) {
  const run = scale => {
    const s = cloneState(st);
    const out = [];
    for (let d = 0; d < ahead; d++) {
      stepDay(s, p, policy, scale);
      out.push(Math.round(s.I));
    }
    return out;
  };
  const mid = run(1);
  const lo = run(0.85);
  const hi = run(1.15);
  const last = Math.round(st.I);
  const end = mid[mid.length - 1];
  return {
    days: Array.from({ length: ahead }, (_, i) => lastDay + i + 1),
    mid,
    lower: mid.map((_, i) => Math.min(lo[i], hi[i])),
    upper: mid.map((_, i) => Math.max(lo[i], hi[i])),
    trend: end < last * 0.97 ? 'falling' : end > last * 1.03 ? 'rising' : 'flat',
    change: last > 0 ? (end - last) / last : 0,
  };
}

// ==================== ANALYSES ====================
export function comparePolicies(o) {
  const rows = NAMED_POLICIES.map(({ name, policy }) => {
    const r = simulate({ ...o, mode: 'manual', policy, startDay: 0, withForecast: false });
    return { name, policy, run: r };
  });
  const ai = simulate({ ...o, mode: 'ai', withForecast: false });
  rows.push({ name: 'AI planner', policy: null, run: ai });
  const baseDeaths = rows[0].run.summary.deaths;
  for (const row of rows) row.deathsAverted = Math.max(0, baseDeaths - row.run.summary.deaths);
  return rows;
}

/** Deaths and peak when the same policy starts on later days. */
export function costOfDelay(o, policy, delays = [0, 7, 14, 21, 28, 42]) {
  const usePolicy = hasAny(policy) ? policy : POLICY_SPACE[POLICY_SPACE.length - 1].policy;
  return {
    policy: usePolicy,
    rows: delays
      .filter(d => d < (o.days ?? 90))
      .map(d => {
        const r = quickRun(o, usePolicy, d);
        return { delay: d, deaths: Math.round(r.deaths), peakI: Math.round(r.peakI), cost: r.cost, peakIcuPct: r.peakIcuPct };
      }),
  };
}

/** Every combination of the four interventions, with its Pareto frontier. */
export function paretoSweep(o) {
  const keys = INTERVENTIONS.map(iv => iv.key);
  const points = [];
  for (let mask = 0; mask < 1 << keys.length; mask++) {
    const policy = {};
    keys.forEach((k, i) => { if (mask & (1 << i)) policy[k] = true; });
    const r = quickRun(o, policy);
    points.push({
      policy,
      label: policyLabel(policy),
      deaths: Math.round(r.deaths),
      cost: r.cost,
      peakIcuPct: r.peakIcuPct,
    });
  }
  // A point is on the frontier if no other point has both fewer deaths and lower cost.
  for (const pt of points) {
    pt.frontier = !points.some(q =>
      q !== pt && q.deaths <= pt.deaths && q.cost <= pt.cost && (q.deaths < pt.deaths || q.cost < pt.cost));
  }
  return points;
}

export function policyLabel(policy) {
  const on = INTERVENTIONS.filter(iv => policy?.[iv.key]).map(iv => iv.label);
  if (on.length === 0) return 'No intervention';
  if (on.length === INTERVENTIONS.length) return 'All four measures';
  return on.join(' + ');
}
