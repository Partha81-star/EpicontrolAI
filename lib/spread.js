/**
 * Metapopulation model: one SEIR model per city, coupled by travel.
 *
 * A share `m` of each city's contacts happen with visitors from, or trips to,
 * other cities. Which cities is set by a gravity model: bigger and closer
 * cities exchange more travellers (weight ∝ population^0.8 / distance^1.6).
 * Travel restrictions scale `m` down.
 */
import { CITIES } from './places';
import { INTERVENTIONS, buildParams } from './epi';

const BASE_MOBILITY = 0.004;
const ARRIVAL_CASES = 100; // a city counts as reached at 100 active cases
const SUBSTEPS = 4;

function haversineKm(a, b) {
  const R = 6371;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Row-normalised travel weights w[i][j] (share of city i's outside contacts with city j). */
export const TRAVEL = (() => {
  const n = CITIES.length;
  const w = CITIES.map(() => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const d = Math.max(80, haversineKm(CITIES[i], CITIES[j]));
      w[i][j] = Math.pow(CITIES[j].pop, 0.8) / Math.pow(d, 1.6);
      sum += w[i][j];
    }
    for (let j = 0; j < n; j++) w[i][j] /= sum;
  }
  return w;
})();

/** The strongest links, for drawing routes: each city's top 3 partners, deduplicated. */
export const ROUTES = (() => {
  const seen = new Set();
  const out = [];
  CITIES.forEach((_, i) => {
    TRAVEL[i]
      .map((v, j) => [v, j])
      .filter(([, j]) => j !== i)
      .sort((a, b) => b[0] - a[0])
      .slice(0, 3)
      .forEach(([v, j]) => {
        const key = i < j ? `${i}-${j}` : `${j}-${i}`;
        if (seen.has(key)) return;
        seen.add(key);
        out.push({ a: i, b: j, weight: v + TRAVEL[j][i] });
      });
  });
  return out;
})();

export function simulateSpread({ pathogen = 'covid19', custom, seed = 'mumbai', days = 150, travelCut = 0, policy = {} } = {}) {
  const n = CITIES.length;
  const p = buildParams({ pathogen, custom, N: 1 });
  let bm = 1;
  for (const iv of INTERVENTIONS) if (policy[iv.key] && iv.beta) bm *= iv.beta;
  const vacc = policy.vaccine ? 0.012 : 0;
  const beta = p.beta * bm;
  const m = BASE_MOBILITY * (1 - travelCut);
  const seedIdx = Math.max(0, CITIES.findIndex(c => c.id === seed));

  const N = CITIES.map(c => c.pop);
  const S = N.slice(), E = new Array(n).fill(0), I = new Array(n).fill(0), R = new Array(n).fill(0), D = new Array(n).fill(0), cum = new Array(n).fill(0);
  E[seedIdx] = 50; I[seedIdx] = 50; S[seedIdx] -= 100;

  const prev = new Array(n).fill(0);
  const out = CITIES.map(() => ({ I: [], cum: [] }));
  const arrival = new Array(n).fill(null);
  const dt = 1 / SUBSTEPS;

  for (let day = 0; day <= days; day++) {
    for (let i = 0; i < n; i++) {
      out[i].I.push(I[i]);
      out[i].cum.push(cum[i]);
      if (arrival[i] == null && I[i] >= ARRIVAL_CASES) arrival[i] = day;
    }
    if (day === days) break;
    for (let k = 0; k < SUBSTEPS; k++) {
      for (let i = 0; i < n; i++) prev[i] = I[i] / N[i];
      for (let i = 0; i < n; i++) {
        let outside = 0;
        const w = TRAVEL[i];
        for (let j = 0; j < n; j++) outside += w[j] * prev[j];
        // Local spread needs at least one whole infected person in the city;
        // until then only imported infections accumulate. This stands in for
        // the chance arrival of the first case.
        const local = E[i] + I[i] >= 1 ? prev[i] : 0;
        const lambda = beta * ((1 - m) * local + m * outside);
        const inf = Math.min(S[i], lambda * S[i] * dt);
        const vac = Math.min(S[i] - inf, vacc * S[i] * dt);
        const prog = p.sigma * E[i] * dt;
        const res = p.gamma * I[i] * dt;
        S[i] -= inf + vac;
        E[i] += inf - prog;
        I[i] += prog - res;
        R[i] += res * (1 - p.cfr);
        D[i] += res * p.cfr;
        cum[i] += inf;
      }
    }
  }

  const cities = CITIES.map((c, i) => {
    const peakI = Math.max(...out[i].I);
    return {
      ...c,
      I: out[i].I,
      cum: out[i].cum,
      arrival: arrival[i],
      peakI,
      peakDay: out[i].I.indexOf(peakI),
      attack: cum[i] / c.pop,
      deaths: D[i],
    };
  });
  const totalI = Array.from({ length: days + 1 }, (_, d) => cities.reduce((a, c) => a + c.I[d], 0));
  return { days, seed: CITIES[seedIdx].id, cities, totalI, deaths: D.reduce((a, b) => a + b, 0) };
}
