import { NextRequest } from 'next/server';
import { db, audit } from '@/lib/db';
import { handle, bad, param } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import type { QueryWithJoins } from '@/lib/types';

export async function GET(_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    await requireUser();
    const id = await param(ctx.params, 'id');
    const row = db().prepare<[string], QueryWithJoins>(`
      SELECT q.*,
             d.name AS dataset_name,
             u.name AS owner_name,
             (SELECT MAX(started_at) FROM query_runs WHERE query_id = q.id) AS last_run_at,
             (SELECT status FROM query_runs WHERE query_id = q.id ORDER BY started_at DESC LIMIT 1) AS last_run_status,
             (SELECT duration_ms FROM query_runs WHERE query_id = q.id ORDER BY started_at DESC LIMIT 1) AS last_run_ms,
             (SELECT rows FROM query_runs WHERE query_id = q.id ORDER BY started_at DESC LIMIT 1) AS last_run_rows
        FROM queries q
        LEFT JOIN datasets d ON d.id = q.dataset_id
        LEFT JOIN users    u ON u.id = q.owner_id
       WHERE q.id = ?
    `).get(id);
    if (!row) bad(404, 'query not found');
    return row;
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot edit queries');
    const id = await param(ctx.params, 'id');
    const body = await req.json();
    const sets: string[] = [];
    const values: Record<string, any> = { id };
    for (const k of ['name', 'language', 'body', 'dataset_id'] as const) {
      if (body[k] !== undefined) { sets.push(`${k} = @${k}`); values[k] = body[k]; }
    }
    if (!sets.length) return { ok: true };
    sets.push(`updated_at = datetime('now')`);
    db().prepare(`UPDATE queries SET ${sets.join(', ')} WHERE id = @id`).run(values);
    audit({ userId: user.id, action: 'query.update', entityKind: 'query', entityId: id });
    return { ok: true };
  });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot delete queries');
    const id = await param(ctx.params, 'id');
    db().prepare(`DELETE FROM queries WHERE id = ?`).run(id);
    audit({ userId: user.id, action: 'query.delete', entityKind: 'query', entityId: id });
    return { ok: true };
  });
}
