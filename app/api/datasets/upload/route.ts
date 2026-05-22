import { NextRequest } from 'next/server';
import { handle, bad } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import { audit, db } from '@/lib/db';
import { ingest } from '@/lib/ingest';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot upload datasets');

    const form = await req.formData();
    const file = form.get('file');
    const name = (form.get('name') as string | null)?.trim();
    if (!(file instanceof Blob)) bad(400, 'file required');
    if ((file as File).size > 50 * 1024 * 1024) bad(413, 'file too large (max 50 MB)');

    const text = await (file as Blob).text();
    if (!text.trim()) bad(400, 'file is empty');

    const ws = db().prepare<[], { id: string }>(`SELECT id FROM workspaces LIMIT 1`).get();
    if (!ws) bad(500, 'no workspace configured');

    const fileName = (file as File).name || 'dataset.csv';
    const ds = ingest({
      workspaceId: ws.id,
      ownerId: user.id,
      name: name || fileName.replace(/\.csv$|\.txt$/i, ''),
      source: 'csv',
      csvText: text,
    });

    audit({ userId: user.id, action: 'dataset.upload', entityKind: 'dataset', entityId: ds.dataset.id,
      payload: { name: ds.dataset.name, rows: ds.dataset.row_count, cols: ds.dataset.col_count } });

    return { id: ds.dataset.id, dataset: ds.dataset, columns: ds.columns };
  });
}
