import { NextRequest } from 'next/server';
import { db, audit } from '@/lib/db';
import { handle, bad, param } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import type { ChartWithJoins, Dashboard } from '@/lib/types';

export async function GET(_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    await requireUser();
    const id = await param(ctx.params, 'id');
    const d  = db();
    const dash = d.prepare<[string], Dashboard>(`SELECT * FROM dashboards WHERE id = ?`).get(id);
    if (!dash) bad(404, 'dashboard not found');

    // Eagerly resolve embedded chart ids so the page can render in one shot.
    const layout = JSON.parse(dash.layout || '[]') as Array<{ chart_id: string; x?: number; y?: number; w?: number; h?: number }>;
    const chartIds = [...new Set(layout.map((l) => l.chart_id))].filter(Boolean);
    let charts: ChartWithJoins[] = [];
    if (chartIds.length > 0) {
      const placeholders = chartIds.map(() => '?').join(',');
      charts = d.prepare<string[], ChartWithJoins>(`
        SELECT c.*, q.name AS query_name, ds.name AS dataset_name
          FROM charts c
          LEFT JOIN queries  q  ON q.id = c.query_id
          LEFT JOIN datasets ds ON ds.id = q.dataset_id
         WHERE c.id IN (${placeholders})
      `).all(...chartIds);
    }
    return { dashboard: dash, charts };
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot edit dashboards');
    const id = await param(ctx.params, 'id');
    const body = await req.json();
    const sets: string[] = [];
    const values: Record<string, any> = { id };
    if (body.name !== undefined)        { sets.push(`name = @name`);               values.name = body.name; }
    if (body.description !== undefined) { sets.push(`description = @description`); values.description = body.description; }
    if (body.layout !== undefined)      { sets.push(`layout = @layout`);           values.layout = JSON.stringify(body.layout); }
    if (!sets.length) return { ok: true };
    sets.push(`updated_at = datetime('now')`);
    db().prepare(`UPDATE dashboards SET ${sets.join(', ')} WHERE id = @id`).run(values);
    audit({ userId: user.id, action: 'dashboard.update', entityKind: 'dashboard', entityId: id });
    return { ok: true };
  });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot delete dashboards');
    const id = await param(ctx.params, 'id');
    db().prepare(`DELETE FROM dashboards WHERE id = ?`).run(id);
    audit({ userId: user.id, action: 'dashboard.delete', entityKind: 'dashboard', entityId: id });
    return { ok: true };
  });
}
