import { NextRequest } from 'next/server';
import { handle, bad } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import { db, audit } from '@/lib/db';
import { decryptString } from '@/lib/crypto';
import { verifyKey } from '@/lib/ai/provider';

/**
 * POST /api/ai/providers/test
 *
 *   { provider, raw_key? }
 *
 * If raw_key is omitted, we test the user's saved key for that provider.
 * Updates the persisted last_tested_at / last_test_ok columns on success
 * (saved-key path only).
 */
export async function POST(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot test AI keys');

    const { provider, raw_key } = await req.json();
    if (provider !== 'openai' && provider !== 'anthropic') bad(400, 'unknown provider');

    let key = raw_key;
    let saved = false;
    if (!key) {
      const row = db().prepare<[string, string], { encrypted: string }>(
        `SELECT encrypted FROM ai_provider_keys WHERE user_id = ? AND provider = ?`,
      ).get(user.id, provider);
      if (!row) bad(404, 'no saved key for that provider — pass raw_key to test before saving');
      try { key = decryptString(row.encrypted); }
      catch { bad(500, 'stored key could not be decrypted (JWT_SECRET may have changed)'); }
      saved = true;
    }

    const r = await verifyKey(provider, key!);
    if (saved) {
      db().prepare(`
        UPDATE ai_provider_keys
           SET last_tested_at = datetime('now'), last_test_ok = ?, updated_at = datetime('now')
         WHERE user_id = ? AND provider = ?
      `).run(r.ok ? 1 : 0, user.id, provider);
    }
    audit({ userId: user.id, action: 'ai_key.test', entityKind: 'ai_provider_key', entityId: provider,
      payload: { ok: r.ok, saved } });
    return r;
  });
}
