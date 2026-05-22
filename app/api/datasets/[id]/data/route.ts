import { NextRequest } from 'next/server';
import { db, datasetTable } from '@/lib/db';
import { handle, bad, param } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import type { ColumnMeta, Dataset } from '@/lib/types';

/**
 * Paginated + filterable + sortable preview of dataset rows.
 *
 *   ?page=1&pageSize=50&sort=col&dir=asc&search=term&col=country&val=AZ
 *
 * Filters are positional (operator = "="). Search is a substring match
 * against any text column.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    await requireUser();
    const id = await param(ctx.params, 'id');
    const d  = db();
    const ds = d.prepare<[string], Dataset>(`SELECT * FROM datasets WHERE id = ?`).get(id);
    if (!ds) bad(404, 'dataset not found');
    const table = datasetTable(id);

    const cols = d.prepare<[string], ColumnMeta>(
      `SELECT name, type FROM dataset_columns WHERE dataset_id = ? ORDER BY position`,
    ).all(id);
    const colSet = new Set(cols.map((c) => c.name));
    const textCols = cols.filter((c) => c.type === 'text').map((c) => c.name);

    const url = req.nextUrl;
    const page     = Math.max(1, parseInt(url.searchParams.get('page')     || '1', 10) || 1);
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize') || '50', 10) || 50));
    const sort     = url.searchParams.get('sort')   || '';
    const dir      = (url.searchParams.get('dir')    || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
    const search   = (url.searchParams.get('search') || '').trim();
    const filterCol = url.searchParams.get('col');
    const filterVal = url.searchParams.get('val');

    const where: string[] = [];
    const params: any[] = [];

    if (search && textCols.length > 0) {
      const parts = textCols.map((c) => `"${c}" LIKE ?`);
      where.push(`(${parts.join(' OR ')})`);
      for (const _ of textCols) params.push(`%${search}%`);
    }
    if (filterCol && filterVal != null && colSet.has(filterCol)) {
      where.push(`"${filterCol}" = ?`);
      params.push(filterVal);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const orderSql = sort && colSet.has(sort) ? `ORDER BY "${sort}" ${dir}` : '';

    const total = (d.prepare(`SELECT COUNT(*) AS n FROM ${table} ${whereSql}`).get(...params) as { n: number }).n;

    const rows = d.prepare(`
      SELECT * FROM ${table} ${whereSql} ${orderSql}
      LIMIT ? OFFSET ?
    `).all(...params, pageSize, (page - 1) * pageSize) as Record<string, any>[];

    return {
      columns: cols,
      rows,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize) || 1,
    };
  });
}
