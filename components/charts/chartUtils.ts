/**
 * Shared chart utilities — palette, number formatting, axis ticks.
 *
 * Charts in Prism use one extended palette derived from the brand violet/
 * cyan, then warm and cool accents. Up to 12 distinct series.
 */

export const PALETTE = [
  '#a78bfa', // violet-400
  '#22d3ee', // cyan-400
  '#34d399', // emerald
  '#f59e0b', // amber
  '#f472b6', // pink
  '#fb923c', // orange
  '#60a5fa', // blue-400
  '#facc15', // yellow
  '#4ade80', // green-400
  '#e879f9', // fuchsia
  '#fb7185', // rose
  '#7dd3fc', // sky
];

/** Try-parse to number. Returns NaN on failure. */
export function num(v: any): number {
  if (v == null || v === '') return NaN;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : NaN;
}

/** Short numeric display (1.2k / 3.4M / 5B). */
export function shortNum(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(digits) + 'B';
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(digits) + 'M';
  if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(digits) + 'k';
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(2);
}

/** Locale-grouped display ("1,234,567.89"). */
export function fullNum(n: number): string {
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

/** Approximate nice-ticks. */
export function ticks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
  if (min === max) return [min];
  const span = max - min;
  const step = niceStep(span / count);
  const start = Math.floor(min / step) * step;
  const out: number[] = [];
  for (let v = start; v <= max + step * 0.5; v += step) out.push(+v.toFixed(8));
  return out;
}

function niceStep(raw: number): number {
  if (raw === 0) return 1;
  const exp = Math.floor(Math.log10(Math.abs(raw)));
  const base = Math.pow(10, exp);
  const norm = raw / base;
  let step = 1;
  if (norm < 1.5)      step = 1;
  else if (norm < 3.5) step = 2;
  else if (norm < 7.5) step = 5;
  else                 step = 10;
  return step * base;
}

/** Best-effort numeric-column detector — looks at the first 50 rows. */
export function isNumericCol(rows: any[][], idx: number): boolean {
  if (idx < 0) return false;
  let okay = 0, total = 0;
  for (const r of rows.slice(0, 50)) {
    const v = r[idx];
    if (v == null) continue;
    total++;
    if (typeof v === 'number' || !isNaN(parseFloat(v as any))) okay++;
  }
  return total > 0 && okay / total >= 0.8;
}
