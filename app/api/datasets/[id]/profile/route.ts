import { NextRequest } from 'next/server';
import { handle, bad, param } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import { profileDataset } from '@/lib/profile';
import { db, audit } from '@/lib/db';

export async function POST(_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot refresh profiles');
    const id = await param(ctx.params, 'id');
    const exists = db().prepare(`SELECT id FROM datasets WHERE id = ?`).get(id);
    if (!exists) bad(404, 'dataset not found');
    profileDataset(id);
    audit({ userId: user.id, action: 'dataset.profile', entityKind: 'dataset', entityId: id });
    return { ok: true };
  });
}
