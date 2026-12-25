/** Range input that paints its filled track (WebKit needs a CSS variable for that). */
export default function Range({ value, min, max, step = 1, onChange, className, scale, ...rest }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      className={className}
      style={{ '--pct': `${Math.min(100, Math.max(0, pct))}%` }}
      onChange={e => onChange(parseFloat(e.target.value))}
      {...rest}
    />
  );
}

/** Map a log-scaled slider position (0..1000) to a value and back. */
export const logScale = (lo, hi) => ({
  toValue: pos => Math.round(Math.exp(Math.log(lo) + (pos / 1000) * (Math.log(hi) - Math.log(lo)))),
  toPos: v => Math.round(((Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * 1000),
});
