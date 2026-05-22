import type { ColumnType } from './types';

/**
 * Minimal RFC-4180-ish CSV parser. Handles:
 *   - quoted fields containing commas or newlines
 *   - escaped double-quotes ("")
 *   - CRLF or LF line endings
 *
 * Trade-off: streams the whole string in once. For the upload sizes we
 * target (under 50 MB) that's fine on the server. For 1 GB+ files you'd
 * want a streaming parser — left as a follow-up.
 */
export function parseCSV(input: string): { header: string[]; rows: string[][] } {
  const rows: string[][] = [];
  let i = 0;
  let field = '';
  let row: string[] = [];
  let inQuotes = false;

  const pushField = () => { row.push(field); field = ''; };
  const pushRow   = () => {
    if (row.length || field.length) pushField();
    if (row.length) rows.push(row);
    row = [];
  };

  while (i < input.length) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"' && input[i + 1] === '"') { field += '"'; i += 2; continue; }
      if (ch === '"')                          { inQuotes = false; i++; continue; }
      field += ch; i++;
    } else {
      if (ch === '"')                          { inQuotes = true; i++; continue; }
      if (ch === ',')                          { pushField(); i++; continue; }
      if (ch === '\r' && input[i + 1] === '\n') { pushRow(); i += 2; continue; }
      if (ch === '\n' || ch === '\r')          { pushRow(); i++; continue; }
      field += ch; i++;
    }
  }
  if (field.length || row.length) pushRow();

  if (rows.length === 0) return { header: [], rows: [] };
  const [header, ...rest] = rows;
  return { header, rows: rest };
}

/**
 * Infer a column type by sampling cell values. Order of strictness:
 *
 *   integer ⊂ real ⊂ text
 *   boolean (only if every value is true/false/0/1/yes/no)
 *   date    (ISO-ish or YYYY-MM-DD)
 *   text    (fallback)
 */
export function inferColumnType(values: string[]): ColumnType {
  let intCount = 0, realCount = 0, dateCount = 0, boolCount = 0, nonEmpty = 0;
  for (const v of values) {
    if (v == null || v === '') continue;
    nonEmpty++;
    if (BOOL_RE.test(v))    boolCount++;
    if (INT_RE.test(v))     intCount++;
    if (REAL_RE.test(v))    realCount++;
    if (DATE_RE.test(v))    dateCount++;
  }
  if (nonEmpty === 0) return 'text';
  if (boolCount === nonEmpty) return 'boolean';
  if (intCount  === nonEmpty) return 'integer';
  if (realCount === nonEmpty) return 'real';
  if (dateCount === nonEmpty) return 'date';
  return 'text';
}

const INT_RE  = /^-?\d+$/;
const REAL_RE = /^-?\d+(\.\d+)?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
const BOOL_RE = /^(true|false|0|1|yes|no)$/i;

/** Coerce a string to the inferred type. Returns null when missing. */
export function coerce(value: string | undefined, type: ColumnType): any {
  if (value == null || value === '') return null;
  switch (type) {
    case 'integer': { const n = parseInt(value, 10); return Number.isFinite(n) ? n : null; }
    case 'real':    { const n = parseFloat(value);   return Number.isFinite(n) ? n : null; }
    case 'boolean': return /^(true|1|yes)$/i.test(value) ? 1 : /^(false|0|no)$/i.test(value) ? 0 : null;
    case 'date':    return value;   // store as ISO string; SQLite has no native DATE type anyway
    case 'text':
    default:        return value;
  }
}

/** Detect/coerce a header → make valid SQLite column names. */
export function safeColName(s: string, fallback: number): string {
  let name = s.trim().toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!name || /^\d/.test(name)) name = `col_${fallback}`;
  // SQLite reserved words — quote-protect at the call site; this is just sanity.
  return name.slice(0, 60);
}
