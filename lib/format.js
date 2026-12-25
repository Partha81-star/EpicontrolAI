// Number formatting in Indian units (lakh, crore), used across the UI.

export function fmtCount(n) {
  if (n == null || Number.isNaN(n)) return '–';
  const a = Math.abs(n);
  if (a >= 1e8) return Math.round(n / 1e7).toLocaleString('en-IN') + ' Cr';
  if (a >= 1e7) return (n / 1e7).toFixed(1) + ' Cr';
  if (a >= 1e5) return (n / 1e5).toFixed(a >= 1e6 ? 0 : 1) + ' L';
  return Math.round(n).toLocaleString('en-IN');
}

export function fmtMoney(n) {
  if (n == null || Number.isNaN(n)) return '–';
  const a = Math.abs(n);
  if (a >= 1e9) return '₹' + Math.round(n / 1e7).toLocaleString('en-IN') + ' Cr';
  if (a >= 1e7) return '₹' + (n / 1e7).toFixed(1) + ' Cr';
  if (a >= 1e5) return '₹' + (n / 1e5).toFixed(1) + ' L';
  return '₹' + Math.round(n).toLocaleString('en-IN');
}

export function fmtPct(x, digits = 1) {
  if (x == null || Number.isNaN(x)) return '–';
  const v = x * 100;
  if (v > 0 && v < 0.1) return '<0.1%';
  return v.toFixed(digits) + '%';
}

// A share shown as a headline number: whole percent once it is large, one
// decimal below 10% so a small outbreak does not read as "0%".
export function fmtShare(x) {
  return fmtPct(x, x != null && x < 0.1 ? 1 : 0);
}

export function fmtPopulation(n) {
  if (n >= 1e7) return (n / 1e7).toFixed(2).replace(/\.?0+$/, '') + ' crore';
  if (n >= 1e5) return (n / 1e5).toFixed(1).replace(/\.0$/, '') + ' lakh';
  return n.toLocaleString('en-IN');
}
