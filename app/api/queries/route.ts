import { NextRequest } from 'next/server';
import { db, uuid, audit } from '@/lib/db';
import { handle, bad } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import type { QueryWithJoins } from '@/lib/types';

export async function GET() {
  return handle(async () => {
    await requireUser();
    return db().prepare<[], QueryWithJoins>(`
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
       ORDER BY q.updated_at DESC
    `).all();
  });
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot create queries');
    const body = await req.json();
    if (!body.name?.trim()) bad(400, 'name required');
    if (!['sql', 'python'].includes(body.language)) bad(400, 'language must be sql | python');

    const ws = db().prepare<[], { id: string }>(`SELECT id FROM workspaces LIMIT 1`).get();
    if (!ws) bad(500, 'no workspace configured');

    const id = uuid();
    db().prepare(`
      INSERT INTO queries(id, workspace_id, dataset_id, name, language, body, owner_id)
      VALUES(?, ?, ?, ?, ?, ?, ?)
    `).run(id, ws.id, body.dataset_id ?? null, body.name.trim(), body.language, body.body ?? '', user.id);
    audit({ userId: user.id, action: 'query.create', entityKind: 'query', entityId: id, payload: { name: body.name } });
    return { id };
  });
}
