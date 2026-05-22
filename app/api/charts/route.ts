import { NextRequest } from 'next/server';
import { db, uuid, audit } from '@/lib/db';
import { handle, bad } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import type { ChartWithJoins } from '@/lib/types';

export async function GET() {
  return handle(async () => {
    await requireUser();
    return db().prepare<[], ChartWithJoins>(`
      SELECT c.*,
             q.name AS query_name,
             d.name AS dataset_name
        FROM charts c
        LEFT JOIN queries  q ON q.id = c.query_id
        LEFT JOIN datasets d ON d.id = q.dataset_id
       ORDER BY c.updated_at DESC
    `).all();
  });
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot create charts');
    const body = await req.json();
    if (!body.name?.trim()) bad(400, 'name required');
    if (!['bar','line','pie','scatter','heatmap','kpi'].includes(body.kind)) bad(400, 'invalid kind');

    const ws = db().prepare<[], { id: string }>(`SELECT id FROM workspaces LIMIT 1`).get();
    if (!ws) bad(500, 'no workspace configured');

    const id = uuid();
    db().prepare(`
      INSERT INTO charts(id, workspace_id, name, query_id, kind, config, owner_id)
      VALUES(?, ?, ?, ?, ?, ?, ?)
    `).run(id, ws.id, body.name.trim(), body.query_id ?? null, body.kind,
           JSON.stringify(body.config ?? {}), user.id);
    audit({ userId: user.id, action: 'chart.create', entityKind: 'chart', entityId: id });
    return { id };
  });
}
