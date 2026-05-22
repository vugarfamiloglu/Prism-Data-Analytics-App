import { NextRequest } from 'next/server';
import { handle, bad } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import { db, uuid, audit } from '@/lib/db';
import { encryptString, keyPrefix } from '@/lib/crypto';
import { verifyKey, selectProvider, type ProviderName } from '@/lib/ai/provider';

/**
 * Per-user AI provider keys.
 *
 * GET   /api/ai/providers       — list this user's keys (no plaintext) + env fallback status
 * POST  /api/ai/providers       — save/update a key  { provider, raw_key, label? }
 * DELETE /api/ai/providers/:provider — remove
 *
 * The raw key never leaves the server once stored. The list endpoint
 * returns only the prefix + last-tested status.
 */

interface PublicKeyRow {
  provider: ProviderName;
  label: string | null;
  prefix: string;
  last_tested_at: string | null;
  last_test_ok: number | null;
  created_at: string;
  updated_at: string;
}

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    const keys = db().prepare<[string], PublicKeyRow>(`
      SELECT provider, label, prefix, last_tested_at, last_test_ok, created_at, updated_at
        FROM ai_provider_keys
       WHERE user_id = ?
       ORDER BY provider
    `).all(user.id);

    // Surface env fallbacks so the UI can show "available via server env"
    // even when the user hasn't added their own key.
    const envOpenAi    = !!(process.env.OPENAI_API_KEY    || '').trim();
    const envAnthropic = !!(process.env.ANTHROPIC_API_KEY || '').trim();

    // And the resolution Prism would currently pick for this user.
    const sel = selectProvider(user.id);

    return {
      keys,
      env: { openai: envOpenAi, anthropic: envAnthropic },
      active: sel.selected
        ? { provider: sel.selected.name, source: sel.selected.source, reason: sel.reason }
        : { provider: null, source: null, reason: sel.reason },
      // Default ordering: OpenAI is the preferred provider per project rules.
      default_order: ['openai', 'anthropic'] as ProviderName[],
    };
  });
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot manage AI keys');

    const { provider, raw_key, label, verify_first } = await req.json();
    if (provider !== 'openai' && provider !== 'anthropic') bad(400, 'provider: openai | anthropic');
    if (typeof raw_key !== 'string' || raw_key.length < 10) bad(400, 'raw_key looks invalid');

    // Light shape check — OpenAI keys begin with sk-, Anthropic with sk-ant-.
    if (provider === 'openai'    && !raw_key.startsWith('sk-')) {
      bad(400, 'OpenAI keys typically start with "sk-"');
    }
    if (provider === 'anthropic' && !raw_key.startsWith('sk-ant-')) {
      bad(400, 'Anthropic keys typically start with "sk-ant-"');
    }

    // Optionally verify by calling the provider before storing.
    let verifyResult: { ok: boolean; error?: string } | null = null;
    if (verify_first) {
      verifyResult = await verifyKey(provider, raw_key);
      if (!verifyResult.ok) bad(400, `key verification failed: ${verifyResult.error || 'unknown'}`);
    }

    const encrypted = encryptString(raw_key);
    const prefix = keyPrefix(raw_key);
    const id = uuid();
    db().prepare(`
      INSERT INTO ai_provider_keys(id, user_id, provider, label, encrypted, prefix, last_tested_at, last_test_ok)
      VALUES(?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, provider) DO UPDATE SET
        label          = excluded.label,
        encrypted      = excluded.encrypted,
        prefix         = excluded.prefix,
        last_tested_at = excluded.last_tested_at,
        last_test_ok   = excluded.last_test_ok,
        updated_at     = datetime('now')
    `).run(
      id, user.id, provider,
      (typeof label === 'string' && label.trim()) ? label.trim() : null,
      encrypted, prefix,
      verifyResult ? new Date().toISOString().replace('T', ' ').slice(0, 19) : null,
      verifyResult ? (verifyResult.ok ? 1 : 0) : null,
    );

    audit({
      userId: user.id, action: 'ai_key.upsert', entityKind: 'ai_provider_key',
      entityId: provider, payload: { provider, verified: !!verifyResult?.ok },
    });

    return { ok: true, provider, prefix, verified: !!verifyResult?.ok };
  });
}
