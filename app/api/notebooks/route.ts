import { NextRequest } from 'next/server';
import { db, uuid, audit } from '@/lib/db';
import { handle, bad } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import type { Notebook } from '@/lib/types';

export async function GET() {
  return handle(async () => {
    await requireUser();
    return db().prepare<[], Notebook>(`SELECT * FROM notebooks ORDER BY updated_at DESC`).all();
  });
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot create notebooks');
    const body = await req.json();
    if (!body.name?.trim()) bad(400, 'name required');

    const ws = db().prepare<[], { id: string }>(`SELECT id FROM workspaces LIMIT 1`).get();
    if (!ws) bad(500, 'no workspace configured');

    const id = uuid();
    db().prepare(`
      INSERT INTO notebooks(id, workspace_id, name, dataset_id, owner_id)
      VALUES(?, ?, ?, ?, ?)
    `).run(id, ws.id, body.name.trim(), body.dataset_id ?? null, user.id);

    // Seed a markdown + sql cell so the empty state is friendly.
    const c1 = uuid(), c2 = uuid();
    db().prepare(`INSERT INTO notebook_cells(id, notebook_id, position, kind, body) VALUES(?, ?, ?, ?, ?)`)
      .run(c1, id, 0, 'markdown', `# ${body.name.trim()}\n\nA Jupyter-style notebook.`);
    db().prepare(`INSERT INTO notebook_cells(id, notebook_id, position, kind, body) VALUES(?, ?, ?, ?, ?)`)
      .run(c2, id, 1, 'sql', `-- Try a query against your data:\nSELECT 1 AS hello;`);

    audit({ userId: user.id, action: 'notebook.create', entityKind: 'notebook', entityId: id });
    return { id };
  });
}
