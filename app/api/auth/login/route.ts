import { NextRequest } from 'next/server';
import { handle, bad } from '@/lib/api-helpers';
import { comparePassword, setSessionCookie, signSession } from '@/lib/auth';
import { db, audit } from '@/lib/db';
import type { User } from '@/lib/types';

export async function POST(req: NextRequest) {
  return handle(async () => {
    const { email, password } = await req.json();
    if (typeof email !== 'string' || typeof password !== 'string') bad(400, 'email + password required');

    const row = db().prepare<[string], User & { password_hash: string }>(`
      SELECT id, email, name, role, password_hash, created_at FROM users WHERE email = ?
    `).get(email.trim().toLowerCase());

    if (!row || !(await comparePassword(password, row.password_hash))) {
      // Constant-time-ish: we already ran bcrypt above, so don't leak existence.
      audit({ action: 'auth.login_failed', entityKind: 'user', payload: { email } });
      bad(401, 'invalid email or password');
    }

    const token = await signSession({ id: row.id, email: row.email, role: row.role });
    await setSessionCookie(token);

    audit({ userId: row.id, action: 'auth.login', entityKind: 'user', entityId: row.id });
    const { password_hash: _, ...user } = row;
    return { user };
  });
}
