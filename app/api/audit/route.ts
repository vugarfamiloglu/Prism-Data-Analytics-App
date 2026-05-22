import { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { handle } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';

export async function GET(req: NextRequest) {
  return handle(async () => {
    await requireUser();
    const limit = Math.min(500, parseInt(req.nextUrl.searchParams.get('limit') || '100', 10) || 100);
    return db().prepare<[number], any>(`
      SELECT a.*, u.name AS user_name, u.email AS user_email
        FROM audit_log a
        LEFT JOIN users u ON u.id = a.user_id
       ORDER BY a.created_at DESC
       LIMIT ?
    `).all(limit);
  });
}
