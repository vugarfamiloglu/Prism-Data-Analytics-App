import { NextRequest } from 'next/server';
import { handle, bad } from '@/lib/api-helpers';
import { createUser, setSessionCookie, signSession } from '@/lib/auth';
import { audit, db, uuid } from '@/lib/db';
import { slugify } from '@/lib/format';

export async function POST(req: NextRequest) {
  return handle(async () => {
    const { email, password, name } = await req.json();
    if (typeof email !== 'string' || typeof password !== 'string' || typeof name !== 'string') {
      bad(400, 'email, password, name required');
    }

    // First user becomes admin. Everyone else defaults to analyst.
    const userCount = (db().prepare(`SELECT COUNT(*) AS n FROM users`).get() as { n: number }).n;
    const role = userCount === 0 ? 'admin' : 'analyst';

    const user = await createUser({ email, password, name, role });

    // Make sure they have a workspace to land in. Single seeded workspace
    // for now — the first user (admin) creates it; everyone else joins it.
    let ws = db().prepare<[], { id: string }>(`SELECT id FROM workspaces LIMIT 1`).get();
    if (!ws) {
      const wsId = uuid();
      db().prepare(`
        INSERT INTO workspaces(id, name, slug, owner_id)
        VALUES(?, ?, ?, ?)
      `).run(wsId, `${user.name}'s workspace`, slugify(user.name + '-workspace'), user.id);
      ws = { id: wsId };
    }
    db().prepare(`
      INSERT OR IGNORE INTO workspace_members(workspace_id, user_id, role)
      VALUES(?, ?, ?)
    `).run(ws.id, user.id, user.role);

    const token = await signSession({ id: user.id, email: user.email, role: user.role });
    await setSessionCookie(token);

    audit({ userId: user.id, action: 'auth.register', entityKind: 'user', entityId: user.id });
    return { user };
  });
}
