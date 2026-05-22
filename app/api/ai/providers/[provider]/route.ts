import { NextRequest } from 'next/server';
import { handle, bad, param } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import { db, audit } from '@/lib/db';

export async function DELETE(_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot manage AI keys');

    const provider = await param(ctx.params, 'provider');
    if (provider !== 'openai' && provider !== 'anthropic') bad(400, 'unknown provider');

    db().prepare(`DELETE FROM ai_provider_keys WHERE user_id = ? AND provider = ?`)
      .run(user.id, provider);
    audit({ userId: user.id, action: 'ai_key.delete', entityKind: 'ai_provider_key', entityId: provider });
    return { ok: true };
  });
}
