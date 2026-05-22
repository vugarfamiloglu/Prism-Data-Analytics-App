import { NextRequest } from 'next/server';
import { db, datasetTable } from '@/lib/db';
import { handle, bad, param } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import { runSQL } from '@/lib/sql-runner';
import { runPython } from '@/lib/py-runner';
import type { Query, QueryResult } from '@/lib/types';

/**
 * GET /api/queries/:id/export?format=csv  →  text/csv attachment
 */
export async function GET(req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  await requireUser();
  const id = await param(ctx.params, 'id');
  const format = (req.nextUrl.searchParams.get('format') || 'csv').toLowerCase();

  const q = db().prepare<[string], Query>(`SELECT * FROM queries WHERE id = ?`).get(id);
  if (!q) return new Response('not found', { status: 404 });

  let result: QueryResult;
  if (q.language === 'sql') result = runSQL(q.body);
  else if (q.dataset_id)    result = runPython(q.body, { table: datasetTable(q.dataset_id) });
  else                      return new Response('python query has no dataset', { status: 400 });

  if (!result.ok) return new Response(`error: ${result.error}`, { status: 400 });

  if (format === 'csv') {
    const csv = toCSV(result.columns.map((c) => c.name), result.rows);
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${(q.name || 'query').replace(/[^a-z0-9_-]+/gi, '_')}.csv"`,
      },
    });
  }

  return new Response(JSON.stringify({ columns: result.columns, rows: result.rows }, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="${(q.name || 'query')}.json"`,
    },
  });
}

function toCSV(header: string[], rows: any[][]): string {
  const escape = (v: any) => {
    if (v == null) return '';
    const s = String(v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  };
  const lines = [header.map(escape).join(',')];
  for (const r of rows) lines.push(r.map(escape).join(','));
  return lines.join('\r\n');
}
