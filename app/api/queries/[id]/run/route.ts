import { NextRequest } from 'next/server';
import { db, datasetTable, uuid, audit } from '@/lib/db';
import { handle, bad, param } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import { runSQL } from '@/lib/sql-runner';
import { runPython } from '@/lib/py-runner';
import type { Query, QueryResult } from '@/lib/types';

/**
 * POST /api/queries/:id/run
 *
 * Body (optional):
 *   { body?: string, language?: 'sql' | 'python' }
 *
 * If body/language are passed in we use them instead of the stored query —
 * lets the editor run unsaved changes. The persisted run row + audit record
 * use the actual saved version's id.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    const user = await requireUser();
    const id = await param(ctx.params, 'id');
    const stored = db().prepare<[string], Query>(`SELECT * FROM queries WHERE id = ?`).get(id);
    if (!stored) bad(404, 'query not found');

    const body = await req.json().catch(() => ({}));
    let src    = typeof body.body === 'string' ? body.body : stored.body;
    const lang = body.language === 'python' || body.language === 'sql' ? body.language : stored.language;

    // Cross-filter support: dashboard passes { filter: { column, value } } so
    // every other chart on the page narrows on the clicked dimension. We
    // wrap the original SQL in a subquery to filter without breaking
    // GROUP BY / ORDER BY semantics.
    if (lang === 'sql' && body.filter && typeof body.filter === 'object'
        && typeof body.filter.column === 'string'
        && /^[a-z_][a-z0-9_]*$/i.test(body.filter.column)) {
      const safeCol = body.filter.column;
      const val = body.filter.value;
      const stripped = src.trim().replace(/;+\s*$/, '');
      // Wrap so we can filter on any column name the inner query selects.
      // Using "= ?" via a parameter would be safer but better-sqlite3 doesn't
      // mix params across the safe-sql runner cleanly; we instead serialize
      // values defensively (strings escape, numbers/bools coerce).
      const litVal =
        typeof val === 'number' || typeof val === 'boolean'
          ? String(val)
          : `'${String(val).replace(/'/g, "''")}'`;
      src = `SELECT * FROM (${stripped}) AS _src WHERE "${safeCol}" = ${litVal}`;
    }

    let result: QueryResult;
    if (lang === 'sql') {
      result = runSQL(src);
    } else {
      if (!stored.dataset_id) bad(400, 'python queries require a bound dataset');
      const table = datasetTable(stored.dataset_id);
      result = runPython(src, { table });
    }

    // Persist the run row + a slim audit entry.
    db().prepare(`
      INSERT INTO query_runs(id, query_id, status, rows, duration_ms, error, ended_at)
      VALUES(?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(uuid(), id, result.ok ? 'ok' : 'error',
           result.ok ? result.rows.length : null,
           result.duration_ms,
           result.ok ? null : (result.error ?? null));
    audit({ userId: user.id, action: 'query.run', entityKind: 'query', entityId: id,
      payload: { ok: result.ok, rows: result.rows.length, ms: result.duration_ms, language: lang } });

    return result;
  });
}
