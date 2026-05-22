import { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { handle } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import type { DatasetWithJoins } from '@/lib/types';

export async function GET() {
  return handle(async () => {
    await requireUser();
    return db().prepare<[], DatasetWithJoins>(`
      SELECT d.*,
             u.name AS owner_name,
             (SELECT COUNT(*) FROM queries q WHERE q.dataset_id = d.id) AS query_count,
             (SELECT COUNT(*) FROM charts  c
                LEFT JOIN queries q ON q.id = c.query_id
               WHERE q.dataset_id = d.id) AS chart_count
        FROM datasets d
        LEFT JOIN users u ON u.id = d.owner_id
       ORDER BY d.updated_at DESC
    `).all();
  });
}
