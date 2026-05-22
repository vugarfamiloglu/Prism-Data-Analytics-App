import { handle } from '@/lib/api-helpers';
import { clearSessionCookie, currentUser } from '@/lib/auth';
import { audit } from '@/lib/db';

export async function POST() {
  return handle(async () => {
    const u = await currentUser();
    await clearSessionCookie();
    audit({ userId: u?.id ?? null, action: 'auth.logout', entityKind: 'user', entityId: u?.id ?? null });
    return { ok: true };
  });
}
