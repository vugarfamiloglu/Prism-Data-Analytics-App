import { NextRequest } from 'next/server';
import { db, uuid, audit } from '@/lib/db';
import { handle, bad } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import type { Dashboard } from '@/lib/types';

export async function GET() {
  return handle(async () => {
    await requireUser();
    return db().prepare<[], Dashboard>(`SELECT * FROM dashboards ORDER BY updated_at DESC`).all();
  });
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot create dashboards');
    const body = await req.json();
    if (!body.name?.trim()) bad(400, 'name required');

    const ws = db().prepare<[], { id: string }>(`SELECT id FROM workspaces LIMIT 1`).get();
    if (!ws) bad(500, 'no workspace configured');

    const id = uuid();
    db().prepare(`
      INSERT INTO dashboards(id, workspace_id, name, description, layout, owner_id)
      VALUES(?, ?, ?, ?, ?, ?)
    `).run(id, ws.id, body.name.trim(), body.description ?? null,
           JSON.stringify(body.layout ?? []), user.id);
    audit({ userId: user.id, action: 'dashboard.create', entityKind: 'dashboard', entityId: id });
    return { id };
  });
}
