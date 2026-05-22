import { NextRequest } from 'next/server';
import { db, audit } from '@/lib/db';
import { handle, bad, param } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import type { ChartWithJoins } from '@/lib/types';

export async function GET(_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    await requireUser();
    const id = await param(ctx.params, 'id');
    const row = db().prepare<[string], ChartWithJoins>(`
      SELECT c.*, q.name AS query_name, d.name AS dataset_name
        FROM charts c
        LEFT JOIN queries  q ON q.id = c.query_id
        LEFT JOIN datasets d ON d.id = q.dataset_id
       WHERE c.id = ?
    `).get(id);
    if (!row) bad(404, 'chart not found');
    return row;
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot edit charts');
    const id = await param(ctx.params, 'id');
    const body = await req.json();
    const sets: string[] = [];
    const values: Record<string, any> = { id };
    if (body.name !== undefined)     { sets.push(`name = @name`);         values.name = body.name; }
    if (body.query_id !== undefined) { sets.push(`query_id = @query_id`); values.query_id = body.query_id; }
    if (body.kind !== undefined)     { sets.push(`kind = @kind`);         values.kind = body.kind; }
    if (body.config !== undefined)   { sets.push(`config = @config`);     values.config = JSON.stringify(body.config); }
    if (!sets.length) return { ok: true };
    sets.push(`updated_at = datetime('now')`);
    db().prepare(`UPDATE charts SET ${sets.join(', ')} WHERE id = @id`).run(values);
    audit({ userId: user.id, action: 'chart.update', entityKind: 'chart', entityId: id });
    return { ok: true };
  });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot delete charts');
    const id = await param(ctx.params, 'id');
    db().prepare(`DELETE FROM charts WHERE id = ?`).run(id);
    audit({ userId: user.id, action: 'chart.delete', entityKind: 'chart', entityId: id });
    return { ok: true };
  });
}
