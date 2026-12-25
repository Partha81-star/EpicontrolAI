import { offlineAnswer } from '../../lib/epibot';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = 'llama-3.3-70b-versatile';

const SYSTEM_PROMPT = `You are EpiBot, the assistant inside EpiControl AI, an epidemic simulation and decision-support platform built for Indian public health teams.

You explain:
- SEIR simulation results (R₀, Rt, attack rate, peak timing)
- interventions: mask mandate (−40% transmission, ₹2/person/day), school closure (−28%, ₹45), test and isolate (−30%, ₹12), vaccination drive (1.2% of susceptible people immunised per day, ₹8)
- ICU capacity: patients without a bed die at twice the normal fatality rate in this model
- the AI planner, which tests all 16 policy combinations every 7 days, 42 days ahead, and picks the lowest total cost when deaths are weighed at a set value
- the 14-day forecast and the outbreak map linking 20 Indian cities by travel

Answer in under 120 words, plainly, and cite the user's simulation numbers when they are given. When discussing a policy, mention both the health and the economic trade-off. Use Indian units (lakh, crore, ₹).`;

// The page sends a summary of the current run. Only these fields reach the
// model, as numbers or short single-line strings, so a caller cannot add
// instructions to the system prompt through the context.
const NUMBER_FIELDS = ['R0', 'N', 'days', 'startDay', 'peakI', 'peakDay', 'deaths', 'overflowDeaths', 'livesSaved', 'peakIcuPct', 'icuBeds', 'finalRt', 'totalCost'];
const TEXT_FIELDS = { pathogen: 60, place: 60, mode: 20, policy: 80, attackRate: 12, hospital: 20, forecastTrend: 12, aiDecisions: 600 };

const cleanText = (v, max) => (typeof v === 'string' ? v.replace(/[\r\n]+/g, ' ').replace(/[\[\]]/g, '').trim().slice(0, max) : undefined);
const cleanNumber = v => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : undefined);

function cleanContext(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  NUMBER_FIELDS.forEach(k => { const v = cleanNumber(c[k]); if (v !== undefined) out[k] = v; });
  Object.entries(TEXT_FIELDS).forEach(([k, max]) => { const v = cleanText(c[k], max); if (v) out[k] = v; });
  if (c.best && typeof c.best === 'object') {
    const name = cleanText(c.best.name, 40);
    if (name) out.best = { name, deaths: cleanNumber(c.best.deaths) ?? 0, cost: cleanNumber(c.best.cost) ?? 0 };
  }
  return out;
}

function contextBlock(c) {
  if (!c.pathogen) return '';
  const lines = Object.entries(c)
    .filter(([, v]) => typeof v !== 'object')
    .map(([k, v]) => `${k}: ${v}`);
  if (c.best) lines.push(`best policy in comparison: ${c.best.name} (${c.best.deaths} deaths, ₹${c.best.cost})`);
  return `\n\n[Current simulation]\n${lines.join('\n')}`;
}

// Best-effort limit on language-model calls per client, per server instance.
// Over the limit, EpiBot still answers from the built-in guide.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_CALLS = 20;
const calls = new Map();

function allowModelCall(ip) {
  const now = Date.now();
  const recent = (calls.get(ip) || []).filter(t => now - t < WINDOW_MS);
  if (recent.length >= MAX_CALLS) { calls.set(ip, recent); return false; }
  recent.push(now);
  calls.set(ip, recent);
  if (calls.size > 5000) calls.delete(calls.keys().next().value);
  return true;
}

function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  return (typeof fwd === 'string' && fwd.split(',')[0].trim()) || req.socket?.remoteAddress || 'unknown';
}

// Browsers send Origin on cross-site requests. Only this site's own pages may
// spend the model quota.
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Send a POST request with { message }.' });
  }

  const { message = '', history = [] } = req.body || {};
  const context = cleanContext(req.body?.context);
  const text = String(message).slice(0, 2000).trim();
  if (!text) return res.status(400).json({ error: 'Type a question first.' });

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return res.status(200).json({ reply: offlineAnswer(text, context), source: 'offline' });
  }
  if (!sameOrigin(req)) {
    return res.status(403).json({ error: 'EpiBot only answers requests from the EpiControl AI site.' });
  }
  if (!allowModelCall(clientIp(req))) {
    return res.status(200).json({ reply: offlineAnswer(text, context), source: 'offline', note: 'You have asked a lot of questions in the last few minutes, so this answer comes from the built-in guide.' });
  }

  const model = process.env.GROQ_MODEL || DEFAULT_MODEL;
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT + contextBlock(context) },
    ...(Array.isArray(history) ? history.slice(-6) : [])
      .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map(m => ({ role: m.role, content: m.content.slice(0, 2000) })),
    { role: 'user', content: text },
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const r = await fetch(GROQ_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages, max_tokens: 400, temperature: 0.5 }),
      signal: controller.signal,
    });
    if (!r.ok) throw new Error(`Groq returned ${r.status}`);
    const data = await r.json();
    const reply = data?.choices?.[0]?.message?.content?.trim();
    if (!reply) throw new Error('Groq returned an empty reply');
    return res.status(200).json({ reply, source: 'groq', model });
  } catch (err) {
    console.error('EpiBot LLM call failed, using offline answer:', err.message);
    return res.status(200).json({ reply: offlineAnswer(text, context), source: 'offline', note: 'The language model is unreachable, so this answer comes from the built-in guide.' });
  } finally {
    clearTimeout(timer);
  }
}
