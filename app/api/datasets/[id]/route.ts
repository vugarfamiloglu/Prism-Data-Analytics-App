import { NextRequest } from 'next/server';
import { db, datasetTable, audit } from '@/lib/db';
import { handle, bad, param } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import type { ColumnMeta, Dataset, DatasetWithJoins } from '@/lib/types';

export async function GET(_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    await requireUser();
    const id = await param(ctx.params, 'id');
    const d  = db();

    const ds = d.prepare<[string], DatasetWithJoins>(`
      SELECT d.*, u.name AS owner_name,
             (SELECT COUNT(*) FROM queries q WHERE q.dataset_id = d.id) AS query_count,
             (SELECT COUNT(*) FROM charts c
                LEFT JOIN queries q ON q.id = c.query_id
               WHERE q.dataset_id = d.id) AS chart_count
        FROM datasets d
        LEFT JOIN users u ON u.id = d.owner_id
       WHERE d.id = ?
    `).get(id);
    if (!ds) bad(404, 'dataset not found');

    const columns = d.prepare<[string], ColumnMeta>(`
      SELECT * FROM dataset_columns WHERE dataset_id = ? ORDER BY position
    `).all(id);

    return { dataset: ds, columns };
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot edit datasets');

    const id = await param(ctx.params, 'id');
    const body = await req.json();
    const sets: string[] = [];
    const values: Record<string, any> = { id };
    for (const k of ['name', 'description'] as const) {
      if (body[k] !== undefined) { sets.push(`${k} = @${k}`); values[k] = body[k]; }
    }
    if (!sets.length) return { ok: true };
    sets.push(`updated_at = datetime('now')`);
    db().prepare(`UPDATE datasets SET ${sets.join(', ')} WHERE id = @id`).run(values);
    audit({ userId: user.id, action: 'dataset.update', entityKind: 'dataset', entityId: id, payload: body });
    return { ok: true };
  });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot delete datasets');

    const id = await param(ctx.params, 'id');
    const d  = db();
    const ds = d.prepare<[string], Dataset>(`SELECT * FROM datasets WHERE id = ?`).get(id);
    if (!ds) bad(404, 'dataset not found');

    // Drop the data table + metadata row in a single transaction so we
    // can't leave orphan rows pointing at a missing table.
    const tx = d.transaction(() => {
      d.prepare(`DROP TABLE IF EXISTS ${datasetTable(id)}`).run();
      d.prepare(`DELETE FROM datasets WHERE id = ?`).run(id);
    });
    tx();
    audit({ userId: user.id, action: 'dataset.delete', entityKind: 'dataset', entityId: id, payload: { name: ds.name } });
    return { ok: true };
  });
}
