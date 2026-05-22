import { db } from './db';
import type { ColumnType, QueryResult } from './types';

/**
 * A tiny "Pandas-like" DSL for analysts who'd rather write
 *
 *     df.filter(country == "AZ").groupby("region").count()
 *
 * than SQL. This is NOT real Python — there's no interpreter. We translate
 * a small grammar into SQL and run it through runSQL().
 *
 * Supported chains:
 *   df                              → SELECT * FROM ds_xxx
 *   df.head(n)                      → … LIMIT n
 *   df.filter(expr)                 → … WHERE expr
 *   df.select("a", "b")             → SELECT a, b FROM ds_xxx
 *   df.groupby("col").count()       → SELECT col, COUNT(*) AS count FROM ds_xxx GROUP BY col
 *   df.groupby("col").sum("amount") → SELECT col, SUM(amount) AS sum_amount FROM … GROUP BY col
 *   df.groupby("col").mean("amount")→ AVG(amount) AS mean_amount
 *   df.sort("col", desc=true)       → ORDER BY col DESC
 *   df.limit(n)                     → LIMIT n
 *
 * filter() expression syntax: simple infix comparators (==, !=, <, <=, >, >=)
 * combined with `and`/`or`. Strings double- or single-quoted. The expression
 * itself is rewritten to SQL (== → =).
 */

export interface PyRunOpts { table: string; }

export function runPython(src: string, opts: PyRunOpts): QueryResult {
  const started = Date.now();
  try {
    const plan = parseDsl(src);
    const sql = compile(plan, opts.table);
    const result = require('./sql-runner').runSQL(sql) as QueryResult;
    // Surface the compiled SQL as part of duration accounting for transparency.
    return { ...result, duration_ms: Date.now() - started };
  } catch (e: any) {
    return {
      ok: false, columns: [], rows: [], truncated: false,
      duration_ms: Date.now() - started,
      error: `pythonish: ${e?.message || e}`,
    };
  }
}

// ──────────────────────────────────────────────────────── parser

interface Plan {
  select?: string[];
  filter?: string;
  group?: string;
  agg?: { fn: 'count' | 'sum' | 'mean' | 'min' | 'max'; col?: string };
  sort?: { col: string; desc: boolean };
  limit?: number;
  head?: number;
}

function parseDsl(src: string): Plan {
  const trimmed = src.trim().replace(/\s+/g, ' ');
  if (!trimmed.startsWith('df')) throw new Error('expression must start with "df"');

  const plan: Plan = {};
  // Walk dot-chained method calls: df.foo(...).bar(...).baz()
  let s = trimmed.slice(2); // strip "df"
  while (s.length > 0) {
    if (s.startsWith('.')) s = s.slice(1);
    else if (s.length === 0) break;
    else throw new Error(`expected "." but saw "${s[0]}"`);

    const m = s.match(/^([a-z_][a-z0-9_]*)\(([^()]*)\)/i);
    if (!m) throw new Error(`could not parse a method call at "${s.slice(0, 30)}…"`);
    const [, method, argsRaw] = m;
    const args = parseArgs(argsRaw);
    applyMethod(plan, method, args);
    s = s.slice(m[0].length);
  }
  return plan;
}

function parseArgs(raw: string): any[] {
  raw = raw.trim();
  if (raw === '') return [];
  // Very simple split — args can be quoted strings, numbers, identifiers, or
  // a single expression (filter). For multi-arg cases like `("a", "b")`
  // we split on commas not inside quotes.
  const out: any[] = [];
  let cur = '';
  let q: string | null = null;
  for (const ch of raw) {
    if (q) {
      cur += ch;
      if (ch === q) q = null;
    } else if (ch === '"' || ch === "'") {
      q = ch;
      cur += ch;
    } else if (ch === ',') {
      out.push(coerce(cur.trim()));
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(coerce(cur.trim()));
  return out;
}

function coerce(v: string): any {
  if (/^-?\d+$/.test(v))                     return parseInt(v, 10);
  if (/^-?\d+\.\d+$/.test(v))                return parseFloat(v);
  if (/^"(.*)"$/.test(v))                    return v.slice(1, -1);
  if (/^'(.*)'$/.test(v))                    return v.slice(1, -1);
  if (v === 'true')                          return true;
  if (v === 'false')                         return false;
  // keyword arg, e.g. desc=true
  const m = v.match(/^([a-z_][a-z0-9_]*)\s*=\s*(.+)$/i);
  if (m) return { __kw: m[1], value: coerce(m[2]) };
  return v; // identifier or expression
}

function applyMethod(plan: Plan, method: string, args: any[]) {
  switch (method) {
    case 'select':
      plan.select = args.map(String);
      return;
    case 'filter':
      plan.filter = String(args[0] ?? '');
      return;
    case 'head':
      plan.head = parseInt(String(args[0] ?? '50'), 10);
      return;
    case 'limit':
      plan.limit = parseInt(String(args[0] ?? '100'), 10);
      return;
    case 'sort': {
      plan.sort = { col: String(args[0]), desc: false };
      for (const a of args.slice(1)) {
        if (typeof a === 'object' && a?.__kw === 'desc') plan.sort.desc = !!a.value;
      }
      return;
    }
    case 'groupby':
      plan.group = String(args[0]);
      return;
    case 'count':
      plan.agg = { fn: 'count' };
      return;
    case 'sum':
      plan.agg = { fn: 'sum',  col: String(args[0]) };
      return;
    case 'mean':
    case 'avg':
      plan.agg = { fn: 'mean', col: String(args[0]) };
      return;
    case 'min':
      plan.agg = { fn: 'min',  col: String(args[0]) };
      return;
    case 'max':
      plan.agg = { fn: 'max',  col: String(args[0]) };
      return;
    default:
      throw new Error(`unknown method: ${method}`);
  }
}

// ──────────────────────────────────────────────────────── compiler → SQL

function compile(plan: Plan, table: string): string {
  let select: string;
  let group = '';
  if (plan.agg && plan.group) {
    const { fn, col } = plan.agg;
    const aggSql = fn === 'count'
      ? `COUNT(*) AS count`
      : `${fn === 'mean' ? 'AVG' : fn.toUpperCase()}(${ident(col!)}) AS ${fn}_${col}`;
    select = `${ident(plan.group)}, ${aggSql}`;
    group  = ` GROUP BY ${ident(plan.group)}`;
  } else if (plan.agg) {
    const { fn, col } = plan.agg;
    select = fn === 'count'
      ? `COUNT(*) AS count`
      : `${fn === 'mean' ? 'AVG' : fn.toUpperCase()}(${ident(col!)}) AS ${fn}_${col}`;
  } else if (plan.select) {
    select = plan.select.map(ident).join(', ');
  } else {
    select = '*';
  }

  let sql = `SELECT ${select} FROM ${ident(table)}`;
  if (plan.filter) sql += ` WHERE ${rewriteFilter(plan.filter)}`;
  sql += group;
  if (plan.sort)  sql += ` ORDER BY ${ident(plan.sort.col)}${plan.sort.desc ? ' DESC' : ''}`;
  const limit = plan.head ?? plan.limit;
  if (limit != null) sql += ` LIMIT ${Math.max(1, Math.min(10_000, limit))}`;
  return sql;
}

function ident(name: string): string {
  // Whitelist identifiers — letters/digits/underscores.
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw new Error(`invalid identifier: ${name}`);
  return `"${name}"`;
}

function rewriteFilter(expr: string): string {
  // Rewrite Python-ish operators to SQL.
  //   ==  →  =
  //   !=  →  <>
  //   and →  AND
  //   or  →  OR
  //   not →  NOT
  //
  // We don't actually parse it — just substitute. The expression itself is
  // then handed to SQLite which validates syntax for us.
  let r = expr
    .replace(/==/g, '=')
    .replace(/!=/g, '<>')
    .replace(/\band\b/gi, 'AND')
    .replace(/\bor\b/gi, 'OR')
    .replace(/\bnot\b/gi, 'NOT')
    .replace(/\bin\s*\[/gi, 'IN (')
    .replace(/\]/g, ')')
    .replace(/\btrue\b/gi, '1')
    .replace(/\bfalse\b/gi, '0');
  // Reject anything that looks like a separate statement.
  if (/[;]/.test(r)) throw new Error('semicolons not allowed in filter');
  if (/\b(insert|update|delete|drop|create|alter|attach|pragma)\b/i.test(r)) {
    throw new Error('mutating keywords not allowed in filter');
  }
  return r;
}
