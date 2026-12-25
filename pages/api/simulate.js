import {
  PATHOGENS, INTERVENTIONS, simulate, comparePolicies, costOfDelay, paretoSweep,
} from '../../lib/epi';

// Old request format used pathogen display names.
const LEGACY_NAMES = {
  'COVID-19': 'covid19', 'Influenza (H1N1)': 'h1n1', 'SARS-like': 'sars', Monkeypox: 'mpox',
  MERS: 'mers', Ebola: 'ebola', Nipah: 'nipah', Measles: 'measles',
};

function clamp(v, lo, hi, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
}

export function parseRequest(body = {}) {
  const pathogenRaw = body.pathogen ?? body.virus ?? 'covid19';
  const pathogen = LEGACY_NAMES[pathogenRaw] || pathogenRaw;
  const c = body.custom ?? body.custom_params ?? {};
  const custom = c.enabled ? {
    enabled: true,
    R0: clamp(c.R0, 0.1, 25, 2.5),
    incubation: clamp(c.incubation, 0.5, 30, 5),
    infectious: clamp(c.infectious, 0.5, 30, 7),
    cfr: clamp(c.cfr ?? c.mortality, 0, 0.95, 0.02),
    hosp: clamp(c.hosp, 0.01, 1, 0.15),
  } : undefined;
  const iv = body.policy ?? body.interventions ?? {};
  const policy = {};
  for (const { key } of INTERVENTIONS) if (iv[key] || (key === 'mask' && iv.masks)) policy[key] = true;
  return {
    pathogen,
    custom,
    N: Math.round(clamp(body.N ?? body.population, 100, 2e9, 10_000)),
    days: Math.round(clamp(body.days, 7, 730, 90)),
    mode: body.mode === 'ai' ? 'ai' : body.mode === 'compare' ? 'compare' : 'manual',
    policy,
    startDay: Math.round(clamp(body.startDay, 0, 730, 0)),
    icuPerThousand: clamp(body.icuPerThousand, 0.05, 20, 1.2),
    lifeValue: clamp(body.lifeValue, 0, 1e10, 1e7),
  };
}

export default function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();

  if (req.method === 'GET') {
    return res.status(200).json({
      name: 'EpiControl AI simulation API',
      usage: 'POST JSON to this endpoint.',
      example: { pathogen: 'covid19', N: 10000, days: 90, mode: 'manual', policy: { mask: true, school: false, isolate: false, vaccine: false } },
      modes: ['manual', 'ai', 'compare'],
      pathogens: PATHOGENS.map(({ id, name, R0, incubation, infectious, cfr }) => ({ id, name, R0, incubation, infectious, cfr })),
      interventions: INTERVENTIONS.map(({ key, label, effect }) => ({ key, label, effect })),
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return res.status(405).json({ error: 'Use GET for documentation or POST to run a simulation.' });
  }

  try {
    const o = parseRequest(req.body || {});
    if (o.mode === 'compare') {
      const rows = comparePolicies(o).map(r => ({
        name: r.name,
        deaths: r.run.summary.deaths,
        deathsAverted: r.deathsAverted,
        peakInfected: r.run.summary.peakI,
        peakIcuPct: r.run.summary.peakIcuPct,
        hospital: r.run.summary.hospital.label,
        totalCost: r.run.economics.total,
        infected: r.run.series.I,
      }));
      return res.status(200).json({ mode: 'compare', request: o, comparison: rows });
    }
    const run = simulate(o);
    return res.status(200).json({
      mode: o.mode,
      request: o,
      summary: run.summary,
      economics: run.economics,
      series: run.series,
      decisions: run.decisions.map(d => ({ day: d.day, label: d.label, policy: d.policy })),
      forecast: run.forecast,
      costOfDelay: o.mode === 'manual' ? costOfDelay(o, o.policy).rows : undefined,
      paretoFrontier: paretoSweep(o).filter(p => p.frontier),
    });
  } catch (err) {
    return res.status(400).json({ error: `Could not run the simulation: ${err.message}` });
  }
}
