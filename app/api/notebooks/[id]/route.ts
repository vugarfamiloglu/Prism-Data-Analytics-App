import { NextRequest } from 'next/server';
import { db, uuid, audit } from '@/lib/db';
import { handle, bad, param } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import type { Notebook, NotebookCell } from '@/lib/types';

export async function GET(_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    await requireUser();
    const id = await param(ctx.params, 'id');
    const d  = db();
    const notebook = d.prepare<[string], Notebook>(`SELECT * FROM notebooks WHERE id = ?`).get(id);
    if (!notebook) bad(404, 'notebook not found');
    const cells = d.prepare<[string], NotebookCell>(
      `SELECT * FROM notebook_cells WHERE notebook_id = ? ORDER BY position`,
    ).all(id);
    return { notebook, cells };
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot edit notebooks');
    const id = await param(ctx.params, 'id');
    const body = await req.json();
    const d = db();

    // Two modes: rename/dataset_id update, OR replace all cells.
    if (typeof body.name === 'string' || body.dataset_id !== undefined) {
      const sets: string[] = [];
      const values: Record<string, any> = { id };
      if (typeof body.name === 'string')    { sets.push(`name = @name`);             values.name = body.name; }
      if (body.dataset_id !== undefined)    { sets.push(`dataset_id = @dataset_id`); values.dataset_id = body.dataset_id; }
      sets.push(`updated_at = datetime('now')`);
      d.prepare(`UPDATE notebooks SET ${sets.join(', ')} WHERE id = @id`).run(values);
    }

    if (Array.isArray(body.cells)) {
      d.transaction(() => {
        d.prepare(`DELETE FROM notebook_cells WHERE notebook_id = ?`).run(id);
        const ins = d.prepare(`INSERT INTO notebook_cells(id, notebook_id, position, kind, body, output) VALUES(?, ?, ?, ?, ?, ?)`);
        body.cells.forEach((c: NotebookCell, i: number) => {
          if (!['sql','python','markdown','chart'].includes(c.kind)) return;
          ins.run(c.id || uuid(), id, i, c.kind, c.body ?? '', c.output ?? null);
        });
      })();
    }

    audit({ userId: user.id, action: 'notebook.update', entityKind: 'notebook', entityId: id });
    return { ok: true };
  });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot delete notebooks');
    const id = await param(ctx.params, 'id');
    db().prepare(`DELETE FROM notebooks WHERE id = ?`).run(id);
    audit({ userId: user.id, action: 'notebook.delete', entityKind: 'notebook', entityId: id });
    return { ok: true };
  });
}
