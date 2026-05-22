import { db } from './db';
import type { ColumnType, QueryResult } from './types';

/**
 * Run a user-supplied SQL string safely.
 *
 * Safety model: we use better-sqlite3's `prepare()` + `pluck:false` and call
 * `iterate()` to stream results. The query itself runs against the same DB
 * file that holds the data tables (ds_<id>), so SQL has direct access to
 * uploaded datasets but only the tables that exist.
 *
 * Constraints applied here:
 *   1. Only SELECT/WITH statements are allowed. INSERT/UPDATE/DELETE/CREATE/
 *      DROP/ATTACH/PRAGMA are all rejected. We check the leading keyword.
 *   2. Row limit clamped to MAX_ROWS (default 10_000). The SQL itself can
 *      use LIMIT; we additionally enforce it.
 *   3. Execution time is loosely bounded via `iterate()` — we stop once we
 *      hit the row cap.
 *
 * Not in here: per-user table allow-lists. The dataset tables live in the
 * same SQLite file as app tables; we reject queries that name `users`,
 * `api_keys`, `audit_log`, `password_hash`. For a real multi-tenant build
 * you'd split datasets into a separate attached file with `ATTACH DATABASE
 * 'datasets.db' AS data` and only expose `data.*` tables.
 */

const MAX_ROWS = 10_000;

const FORBIDDEN_KEYWORDS = /\b(insert|update|delete|drop|create|alter|attach|detach|pragma|vacuum|reindex|replace)\b/i;
const ALLOWED_FIRST = /^\s*(with|select|explain)\b/i;
const FORBIDDEN_TABLES = /\b(users|api_keys|password_hash|workspace_members|audit_log|schema_version)\b/i;

export function runSQL(sql: string): QueryResult {
  const started = Date.now();
  const trimmed = sql.trim();

  if (!ALLOWED_FIRST.test(trimmed))     return errResult('only SELECT / WITH queries are allowed', started);
  if (FORBIDDEN_KEYWORDS.test(trimmed)) return errResult('mutating statements are not allowed', started);
  if (FORBIDDEN_TABLES.test(trimmed))   return errResult('queries against system tables are blocked', started);

  try {
    const d = db();
    const stmt = d.prepare(trimmed);
    stmt.raw(true);            // get rows as arrays instead of objects → cheaper

    const columnsInfo = stmt.columns(); // [{ name, type, ... }]
    const columns = columnsInfo.map((c) => ({
      name: c.name,
      // better-sqlite3 declares column types as string|null; we coerce.
      type: sqliteTypeToColType(c.type),
    }));

    const out: any[][] = [];
    let truncated = false;
    for (const r of stmt.iterate() as IterableIterator<any[]>) {
      if (out.length >= MAX_ROWS) { truncated = true; break; }
      out.push(r);
    }

    return {
      ok: true,
      columns,
      rows: out,
      truncated,
      duration_ms: Date.now() - started,
    };
  } catch (e: any) {
    return errResult(e?.message || 'sql error', started);
  }
}

function errResult(error: string, started: number): QueryResult {
  return {
    ok: false,
    columns: [],
    rows: [],
    truncated: false,
    duration_ms: Date.now() - started,
    error,
  };
}

function sqliteTypeToColType(t: string | null): ColumnType {
  if (!t) return 'text';
  const lc = t.toLowerCase();
  if (lc.includes('int'))    return 'integer';
  if (lc.includes('real') || lc.includes('floa') || lc.includes('doub')) return 'real';
  if (lc.includes('date') || lc.includes('time')) return 'date';
  if (lc.includes('bool'))   return 'boolean';
  return 'text';
}
