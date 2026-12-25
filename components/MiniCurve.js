import { useMemo } from 'react';

/**
 * Compact SVG epidemic curve: susceptible, infected and recovered shares over
 * time. Infected is filled; the axis is implicit (0 to 100% of population).
 */
export default function MiniCurve({ series, height = 92, width = 420, label }) {
  const paths = useMemo(() => {
    if (!series) return null;
    const n = series.S.length;
    const N = series.S[0] + series.E[0] + series.I[0] + series.R[0] + series.V[0];
    const peakI = Math.max(...series.I);
    // Infected is drawn on its own scale (up to 60% of height) so it stays visible.
    const iScale = Math.max(peakI / N, 0.02);
    const x = i => (i / (n - 1)) * width;
    const yShare = v => height - (v / N) * (height - 4) - 2;
    const yI = v => height - (v / N / iScale) * (height * 0.62) - 2;
    const line = (arr, y) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const rec = series.R.map((r, i) => r + series.V[i]);
    const iLine = line(series.I, yI);
    return {
      s: line(series.S, yShare),
      r: line(rec, yShare),
      i: iLine,
      iArea: `${iLine}L${width},${height}L0,${height}Z`,
      peak: { x: x(series.I.indexOf(peakI)), y: yI(peakI) },
    };
  }, [series, height, width]);

  if (!paths) return null;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" role="img" aria-label={label}>
      <defs>
        <linearGradient id="mc-i" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#FF4F6E" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#FF4F6E" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={paths.s} fill="none" stroke="#5B8CFF" strokeWidth="1.6" vectorEffect="non-scaling-stroke" opacity="0.9" />
      <path d={paths.r} fill="none" stroke="#4BE39B" strokeWidth="1.6" vectorEffect="non-scaling-stroke" opacity="0.9" />
      <path d={paths.iArea} fill="url(#mc-i)" />
      <path d={paths.i} fill="none" stroke="#FF4F6E" strokeWidth="2.2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
