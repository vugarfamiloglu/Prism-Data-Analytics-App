import { NextRequest } from 'next/server';
import crypto from 'node:crypto';
import { db, uuid, audit } from '@/lib/db';
import { handle, bad } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import type { ApiKey } from '@/lib/types';

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    return db().prepare<[string], ApiKey>(
      `SELECT id, user_id, label, prefix, key_hash, last_used_at, created_at FROM api_keys WHERE user_id = ? ORDER BY created_at DESC`,
    ).all(user.id);
  });
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot mint keys');
    const { label } = await req.json();
    if (typeof label !== 'string' || !label.trim()) bad(400, 'label required');

    const raw = `prism_${crypto.randomBytes(24).toString('base64url')}`;
    const prefix = raw.slice(0, 12);
    const hash = crypto.createHash('sha256').update(raw).digest('hex');

    const id = uuid();
    db().prepare(`
      INSERT INTO api_keys(id, user_id, label, prefix, key_hash)
      VALUES(?, ?, ?, ?, ?)
    `).run(id, user.id, label.trim(), prefix, hash);
    audit({ userId: user.id, action: 'api_key.create', entityKind: 'api_key', entityId: id, payload: { label } });

    // The raw key is returned ONCE here and never persisted in plaintext.
    return { id, label, prefix, raw_key: raw };
  });
}
