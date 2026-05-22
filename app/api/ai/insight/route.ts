import { NextRequest } from 'next/server';
import { handle, bad } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import { buildInsights } from '@/lib/ai/insights';
import { db, audit } from '@/lib/db';
import type { Insight } from '@/lib/types';

/**
 * POST /api/ai/insight  body: { dataset_id }
 *   - regenerates the insights for that dataset (overwrites prior)
 *
 * GET /api/ai/insight?dataset_id=…
 *   - reads the persisted insights for a dataset
 */
export async function POST(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot regenerate insights');

    const { dataset_id, prefer } = await req.json();
    if (typeof dataset_id !== 'string') bad(400, 'dataset_id required');
    if (prefer && prefer !== 'openai' && prefer !== 'anthropic') bad(400, 'prefer: openai | anthropic');

    const built = await buildInsights({ datasetId: dataset_id, userId: user.id, prefer });
    audit({ userId: user.id, action: 'ai.insight', entityKind: 'dataset', entityId: dataset_id,
      payload: { count: built.length } });
    return { insights: built };
  });
}

export async function GET(req: NextRequest) {
  return handle(async () => {
    await requireUser();
    const dataset_id = req.nextUrl.searchParams.get('dataset_id');
    if (!dataset_id) bad(400, 'dataset_id required');

    const rows = db().prepare<[string], Insight>(`
      SELECT * FROM insights WHERE dataset_id = ? ORDER BY score DESC, created_at DESC
    `).all(dataset_id);
    return rows;
  });
}
