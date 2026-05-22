import OpenAI from 'openai';

/**
 * OpenAI client wrapper — mirrors the shape of lib/ai/claude.ts so
 * provider.ts can call either interchangeably.
 *
 * One client per (process, api_key). Re-instantiated when a user changes
 * their key — the wrapper takes the raw key as an argument and caches
 * client instances on a small in-memory map.
 */

const cache = new Map<string, OpenAI>();

function client(apiKey: string): OpenAI {
  let c = cache.get(apiKey);
  if (!c) { c = new OpenAI({ apiKey }); cache.set(apiKey, c); }
  return c;
}

export interface OpenAICompletion {
  text: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  model: string;
}

export async function openaiComplete(opts: {
  apiKey: string;
  model?: string;
  system: string;
  prompt: string;
  maxTokens?: number;
}): Promise<OpenAICompletion> {
  const model = opts.model || process.env.PRISM_OPENAI_MODEL || 'gpt-4o-mini';
  const res = await client(opts.apiKey).chat.completions.create({
    model,
    max_completion_tokens: opts.maxTokens ?? 600,
    messages: [
      { role: 'system', content: opts.system },
      { role: 'user',   content: opts.prompt },
    ],
  });

  const text = (res.choices[0]?.message?.content ?? '').trim();
  const usage = res.usage ?? { prompt_tokens: 0, completion_tokens: 0 };
  return {
    text,
    inputTokens:  usage.prompt_tokens,
    outputTokens: usage.completion_tokens,
    costUsd:      estimateCost(model, usage.prompt_tokens, usage.completion_tokens),
    model:        res.model,
  };
}

/**
 * Cheap "is this key valid?" probe. Uses `models.list` which is free
 * and confirms the key has at least minimal permissions.
 */
export async function openaiVerify(apiKey: string): Promise<{ ok: boolean; error?: string; sampleModel?: string }> {
  try {
    const r = await client(apiKey).models.list();
    const first = r.data[0]?.id;
    return { ok: true, sampleModel: first };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

// Rough per-1M-token costs in USD (Nov 2024 published rates).
// Update as needed; this only powers the cost column in the audit log.
function estimateCost(model: string, inp: number, out: number): number {
  const lc = (model || '').toLowerCase();
  let i = 0.15, o = 0.6; // gpt-4o-mini default
  if (lc.includes('gpt-4o') && !lc.includes('mini')) { i = 2.5;  o = 10; }
  if (lc.includes('gpt-4-turbo'))                    { i = 10;   o = 30; }
  if (lc.includes('gpt-3.5'))                        { i = 0.5;  o = 1.5; }
  if (lc.startsWith('o1') || lc.startsWith('o3'))    { i = 15;   o = 60; }
  return +((inp * i + out * o) / 1_000_000).toFixed(6);
}
