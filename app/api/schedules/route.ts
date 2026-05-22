import { NextRequest } from 'next/server';
import { db, uuid, audit } from '@/lib/db';
import { handle, bad } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import type { ScheduleWithJoins } from '@/lib/types';

export async function GET() {
  return handle(async () => {
    await requireUser();
    return db().prepare<[], ScheduleWithJoins>(`
      SELECT s.*, q.name AS query_name
        FROM schedules s
        LEFT JOIN queries q ON q.id = s.query_id
       ORDER BY s.created_at DESC
    `).all();
  });
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot create schedules');
    const body = await req.json();
    if (!body.query_id) bad(400, 'query_id required');
    if (!isLikelyCron(body.cron)) bad(400, 'cron expression must have 5 fields');

    const ws = db().prepare<[], { id: string }>(`SELECT id FROM workspaces LIMIT 1`).get();
    if (!ws) bad(500, 'no workspace configured');

    const id = uuid();
    db().prepare(`
      INSERT INTO schedules(id, workspace_id, query_id, cron, enabled, owner_id)
      VALUES(?, ?, ?, ?, ?, ?)
    `).run(id, ws.id, body.query_id, body.cron, body.enabled === false ? 0 : 1, user.id);
    audit({ userId: user.id, action: 'schedule.create', entityKind: 'schedule', entityId: id, payload: { cron: body.cron } });
    return { id };
  });
}

function isLikelyCron(s: string): boolean {
  if (typeof s !== 'string') return false;
  return s.trim().split(/\s+/).length === 5;
}
