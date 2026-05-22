import Anthropic from '@anthropic-ai/sdk';

/**
 * Anthropic client wrapper — symmetric with lib/ai/openai.ts so the
 * provider abstraction (lib/ai/provider.ts) can call either.
 *
 * Takes the raw API key as an argument because keys can now come from
 * the per-user `ai_provider_keys` table — different users may have
 * different keys.
 */

const cache = new Map<string, Anthropic>();

function client(apiKey: string): Anthropic {
  let c = cache.get(apiKey);
  if (!c) { c = new Anthropic({ apiKey }); cache.set(apiKey, c); }
  return c;
}

export interface ClaudeCompletion {
  text: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  model: string;
}

export async function claudeComplete(opts: {
  apiKey: string;
  model?: string;
  system: string;
  prompt: string;
  maxTokens?: number;
}): Promise<ClaudeCompletion> {
  const model = opts.model || process.env.PRISM_ANTHROPIC_MODEL || 'claude-sonnet-4-5';
  const res = await client(opts.apiKey).messages.create({
    model,
    max_tokens: opts.maxTokens ?? 600,
    system: opts.system,
    messages: [{ role: 'user', content: opts.prompt }],
  });
  const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
  return {
    text,
    inputTokens:  res.usage.input_tokens,
    outputTokens: res.usage.output_tokens,
    costUsd:      estimateCost(model, res.usage.input_tokens, res.usage.output_tokens),
    model:        res.model,
  };
}

/** Cheap "is this key valid?" probe. */
export async function claudeVerify(apiKey: string): Promise<{ ok: boolean; error?: string; sampleModel?: string }> {
  try {
    // Smallest possible call — 1 output token.
    const res = await client(apiKey).messages.create({
      model: 'claude-haiku-3-5',
      max_tokens: 1,
      messages: [{ role: 'user', content: 'ping' }],
    });
    return { ok: true, sampleModel: res.model };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

function estimateCost(model: string, inp: number, out: number): number {
  const lc = (model || '').toLowerCase();
  let i = 3, o = 15;                       // sonnet default
  if (lc.includes('opus'))  { i = 15; o = 75; }
  if (lc.includes('haiku')) { i = 0.8; o = 4; }
  return +((inp * i + out * o) / 1_000_000).toFixed(6);
}
