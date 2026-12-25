import { useRouter } from 'next/router';
import { PATHOGENS } from '../lib/epi';

const W = 640, H = 420;
const M = { l: 58, r: 24, t: 18, b: 48 };
const R0_MIN = 0.35, R0_MAX = 22;
const CFR_MIN = 0.0001, CFR_MAX = 1;

const lx = v => M.l + ((Math.log10(v) - Math.log10(R0_MIN)) / (Math.log10(R0_MAX) - Math.log10(R0_MIN))) * (W - M.l - M.r);
const ly = v => H - M.b - ((Math.log10(v) - Math.log10(CFR_MIN)) / (Math.log10(CFR_MAX) - Math.log10(CFR_MIN))) * (H - M.t - M.b);

// Label offsets so names do not collide.
const LABEL_POS = {
  covid19: [12, 4], h1n1: [12, 4], sars: [12, 4], mpox: [-12, 16, 'end'], mers: [12, 4],
  ebola: [12, 4], nipah: [12, 4], measles: [-12, -10, 'end'],
};

function danger(p) {
  // Rough severity: spread × lethality, on a log scale, mapped to 0..1.
  const v = Math.log10(Math.max(1e-4, p.R0 * p.cfr));
  return Math.min(1, Math.max(0, (v + 3.5) / 3.5));
}

function mixColor(t) {
  const a = [91, 140, 255], b = [255, 79, 110];
  return `rgb(${a.map((c, i) => Math.round(c + (b[i] - c) * t)).join(',')})`;
}

export default function PathogenMap({ hot, onHover }) {
  const router = useRouter();
  const open = id => router.push(`/lab?pathogen=${id}`);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="pmap" role="group" aria-label="Pathogens plotted by transmissibility (R₀, horizontal) and case fatality rate (vertical), both on log scales">
      {/* grid */}
      {[0.5, 1, 2, 5, 10, 20].map(v => (
        <g key={`x${v}`}>
          <line x1={lx(v)} x2={lx(v)} y1={M.t} y2={H - M.b} stroke="rgba(148,200,212,0.10)" />
          <text x={lx(v)} y={H - M.b + 20} fill="#75929C" fontSize="12" textAnchor="middle">{v}</text>
        </g>
      ))}
      {[0.0001, 0.001, 0.01, 0.1, 1].map(v => (
        <g key={`y${v}`}>
          <line x1={M.l} x2={W - M.r} y1={ly(v)} y2={ly(v)} stroke="rgba(148,200,212,0.10)" />
          <text x={M.l - 10} y={ly(v) + 4} fill="#75929C" fontSize="12" textAnchor="end">{v * 100 >= 1 ? `${v * 100}%` : `${+(v * 100).toPrecision(1)}%`}</text>
        </g>
      ))}
      <text x={(M.l + W - M.r) / 2} y={H - 8} fill="#A3BAC1" fontSize="13" textAnchor="middle">How many people one case infects (R₀)</text>
      <text x={14} y={(M.t + H - M.b) / 2} fill="#A3BAC1" fontSize="13" textAnchor="middle" transform={`rotate(-90 14 ${(M.t + H - M.b) / 2})`}>Share of cases that die</text>

      {/* R0 = 1 threshold */}
      <line x1={lx(1)} x2={lx(1)} y1={M.t} y2={H - M.b} stroke="rgba(230,240,241,0.45)" strokeDasharray="4 5" />
      <text x={lx(1) - 8} y={H - M.b - 26} fill="#A3BAC1" fontSize="12" textAnchor="end">Below R₀ 1,</text>
      <text x={lx(1) - 8} y={H - M.b - 10} fill="#A3BAC1" fontSize="12" textAnchor="end">outbreaks fade</text>

      {PATHOGENS.map(p => {
        const x = lx(p.R0), y = ly(p.cfr);
        const [dx, dy, anchor] = LABEL_POS[p.id] || [12, 4];
        const c = mixColor(danger(p));
        const isHot = hot === p.id;
        return (
          <g
            key={p.id}
            className="pmap-dot"
            tabIndex={0}
            role="link"
            aria-label={`${p.name}: R₀ ${p.R0}, case fatality ${(p.cfr * 100).toFixed(p.cfr < 0.01 ? 2 : 1)}%. Open in the Lab.`}
            onMouseEnter={() => onHover?.(p.id)}
            onMouseLeave={() => onHover?.(null)}
            onFocus={() => onHover?.(p.id)}
            onBlur={() => onHover?.(null)}
            onClick={() => open(p.id)}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(p.id); } }}
          >
            <circle className="ring" cx={x} cy={y} r={isHot ? 18 : 14} fill={c} opacity={isHot ? 0.22 : 0.12} stroke="transparent" />
            <circle className="core" cx={x} cy={y} r={isHot ? 9 : 6.5} fill={c} />
            <text x={x + dx} y={y + dy} fill={isHot ? '#E6F0F1' : '#A3BAC1'} fontSize="13" fontWeight="600" textAnchor={anchor || 'start'}>{p.name}</text>
          </g>
        );
      })}
    </svg>
  );
}
