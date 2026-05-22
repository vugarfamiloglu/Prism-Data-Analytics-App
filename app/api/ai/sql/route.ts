import { NextRequest } from 'next/server';
import { handle, bad } from '@/lib/api-helpers';
import { requireUser } from '@/lib/auth';
import { nl2sql } from '@/lib/ai/nl2sql';
import { audit } from '@/lib/db';

export async function POST(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser();
    if (user.role === 'viewer') bad(403, 'viewers cannot use AI generation');

    const { dataset_id, question, prefer } = await req.json();
    if (typeof dataset_id !== 'string') bad(400, 'dataset_id required');
    if (typeof question   !== 'string' || !question.trim()) bad(400, 'question required');
    if (prefer && prefer !== 'openai' && prefer !== 'anthropic') bad(400, 'prefer: openai | anthropic');

    const out = await nl2sql({ userId: user.id, datasetId: dataset_id, question, prefer });
    audit({ userId: user.id, action: 'ai.sql', entityKind: 'dataset', entityId: dataset_id,
      payload: { question, provider: out.provider, source: out.source, model: out.model, costUsd: out.costUsd } });
    return out;
  });
}
