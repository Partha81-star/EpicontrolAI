// EpiBot offline answers: used when no LLM key is configured or the LLM call
// fails. Answers are built from the user's live simulation context, so they
// stay specific even without a model.
import { PATHOGENS, INTERVENTIONS } from './epi';
import { fmtCount, fmtMoney, fmtPct } from './format';

function scenarioLine(c) {
  if (!c?.pathogen) return '';
  return `In your current run, ${c.pathogen} (R₀ ${c.R0}) spreads through ${fmtCount(c.N)} people over ${c.days} days with ${c.policy || 'no intervention'}.`;
}

const INTENTS = [
  {
    test: /best|recommend|should|which policy|optimal|strategy/,
    answer: c => {
      if (c?.best) {
        return `${c.best.name} gives the best result in the comparison: ${fmtCount(c.best.deaths)} deaths at ${fmtMoney(c.best.cost)}. ` +
          'Open the Compare tab to see every option on the deaths-versus-cost chart. Points on the frontier line are the efficient choices; everything above it costs more lives or more money for nothing.';
      }
      return 'Switch the Lab to AI mode: the planner tests all 16 combinations of masks, school closure, test-and-isolate and vaccination every week, six weeks ahead, and keeps the cheapest once lives and money are weighed. ' +
        'The Compare tab then plots every option by deaths and cost, so you can see which ones are efficient.';
    },
  },
  {
    test: /\br0\b|r₀|\brt\b|reproduction|r naught|r-naught/,
    answer: c => `R₀ is how many people one case infects in a fully susceptible population. Rt is the same number today, after immunity and interventions. When Rt stays below 1, each generation of cases is smaller than the last and the outbreak shrinks.` +
      (c?.finalRt != null ? ` Your run ends with Rt = ${Number(c.finalRt).toFixed(2)}, so the outbreak is ${c.finalRt < 1 ? 'shrinking' : 'still growing'}.` : ''),
  },
  {
    test: /icu|hospital|bed|capacity|overflow/,
    answer: c => (c?.peakIcuPct != null
      ? `ICU demand peaks at ${Math.round(c.peakIcuPct)}% of capacity (${c.hospital}). `
      : '') + 'When demand passes 100%, patients who cannot get an ICU bed die at twice the normal fatality rate in this model. That is why flattening the curve saves lives even when the total number of infections barely changes. Raise ICU beds per 1,000 people in the Lab to see the effect.',
  },
  {
    test: /vaccin|vaccine|immuni[sz]/,
    answer: () => 'The vaccination drive immunises 1.2% of the remaining susceptible people every day. It works slowly, so it is strongest when combined early with a measure that slows transmission, such as masks. Try the Cost of delay panel to see how much each week of waiting costs.',
  },
  {
    test: /forecast|predict|next (two|14|fortnight|weeks?)|future|trend/,
    answer: c => (c?.forecastTrend
      ? `The 14-day forecast is ${c.forecastTrend}. `
      : '') + 'It continues your scenario two weeks past the last simulated day under the current policy. The shaded band shows the range if transmission is 15% lower or higher than assumed.',
  },
  {
    test: /cost|econom|money|gdp|rupee|₹|budget/,
    answer: c => (c?.totalCost != null ? `Your run's total economic burden is ${fmtMoney(c.totalCost)}. ` : '') +
      'That adds hospital care (₹4,000 a day per ward bed, ₹15,000 per ICU bed), lost earnings of sick people, and the daily cost of each measure: school closure is the most expensive at ₹45 per person per day, masks the cheapest at ₹2.',
  },
  {
    test: /delay|late|early|wait/,
    answer: () => 'Interventions compound: an outbreak doubling every few days is many times larger after two weeks. The Cost of delay panel in the Lab reruns your policy starting on day 0, 7, 14, 21 and later, and shows the extra deaths from each week of waiting.',
  },
  {
    test: /seir|model|how does|how it works|method|compartment/,
    answer: () => 'EpiControl uses an SEIR model: people move from Susceptible to Exposed (infected, not yet contagious) to Infected to Recovered or Dead. Each intervention cuts the transmission rate, vaccination moves people straight to immune, and ICU overflow raises the death rate. The outbreak map links 20 Indian cities by travel so you can watch it spread between them.',
  },
  {
    test: /mask|school|isolat|quarantin|lockdown/,
    answer: () => 'Each measure in the Lab: ' + INTERVENTIONS.map(iv => `${iv.label} (${iv.effect.toLowerCase()}, ₹${iv.cost} per person per day)`).join('; ') + '. Measures that cut transmission multiply together, so masks plus isolation cuts it by 58%.',
  },
];

const escapeRe = str => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Whole-word match, so "customers" does not mean MERS.
const mentions = (text, word) => new RegExp(`(^|[^a-z0-9])${escapeRe(word)}(?![a-z0-9])`).test(text);

export function offlineAnswer(message, context) {
  const text = String(message || '').toLowerCase();
  const pathogen = PATHOGENS.find(p => mentions(text, p.name.toLowerCase()) || mentions(text, p.id) || (p.id === 'covid19' && mentions(text, 'covid')));
  if (pathogen) {
    return `${pathogen.name} (${pathogen.family}): R₀ ${pathogen.R0}, incubation ${pathogen.incubation} days, infectious for ${pathogen.infectious} days, case fatality ${fmtPct(pathogen.cfr)}. ${pathogen.note} Pick it in the Lab to simulate an outbreak.`;
  }
  for (const intent of INTENTS) {
    if (intent.test.test(text)) return intent.answer(context);
  }
  const line = scenarioLine(context);
  if (line) {
    return `${line} It peaks around day ${context.peakDay} with ${fmtCount(context.peakI)} people infected at once, and ${fmtCount(context.deaths)} deaths in total` +
      (context.livesSaved ? `, ${fmtCount(context.livesSaved)} fewer than doing nothing.` : '.') +
      ' Ask me about the best policy, ICU capacity, the forecast, or the cost of delay.';
  }
  return 'Ask me about R₀ and Rt, which policy works best, ICU capacity, vaccination, the 14-day forecast, or any of the eight pathogens in the library.';
}
