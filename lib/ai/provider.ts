import { db } from '../db';
import { decryptString } from '../crypto';
import { claudeComplete, claudeVerify } from './claude';
import { openaiComplete, openaiVerify } from './openai';

/**
 * Provider abstraction.
 *
 * Selection order (highest priority first):
 *   1. user's saved OpenAI key
 *   2. user's saved Anthropic key
 *   3. process.env.OPENAI_API_KEY
 *   4. process.env.ANTHROPIC_API_KEY
 *   5. dry-run stub (UI still works)
 *
 * Override per-call by passing `prefer` to selectProvider().
 */

export type ProviderName = 'openai' | 'anthropic';
export type ProviderSource = 'user' | 'env';

export interface SelectedProvider {
  name: ProviderName;
  source: ProviderSource;
  apiKey: string;
  model?: string;
}
export interface ProviderResolution {
  selected: SelectedProvider | null;
  /** Why the chosen provider was chosen — surfaced in API responses. */
  reason: string;
}

interface DBKeyRow {
  encrypted: string; provider: ProviderName;
}

/**
 * Resolve the provider Prism should use for `userId`.
 *
 *   - `prefer`  forces a specific provider if it's available; otherwise we
 *     fall back through the chain.
 */
export function selectProvider(userId: string, prefer?: ProviderName): ProviderResolution {
  const d = db();
  const userKeys = d.prepare<[string], DBKeyRow>(
    `SELECT encrypted, provider FROM ai_provider_keys WHERE user_id = ?`,
  ).all(userId);
  const userByProvider: Partial<Record<ProviderName, string>> = {};
  for (const r of userKeys) {
    try { userByProvider[r.provider] = decryptString(r.encrypted); } catch { /* skip */ }
  }

  const envOpenAI = (process.env.OPENAI_API_KEY    || '').trim();
  const envClaude = (process.env.ANTHROPIC_API_KEY || '').trim();

  const order: Array<{ name: ProviderName; source: ProviderSource; key: string }> = [];
  if (prefer === 'anthropic') {
    if (userByProvider.anthropic) order.push({ name: 'anthropic', source: 'user', key: userByProvider.anthropic });
    if (envClaude)                order.push({ name: 'anthropic', source: 'env',  key: envClaude });
  } else if (prefer === 'openai') {
    if (userByProvider.openai)    order.push({ name: 'openai',    source: 'user', key: userByProvider.openai });
    if (envOpenAI)                order.push({ name: 'openai',    source: 'env',  key: envOpenAI });
  }
  // Default chain — OpenAI before Anthropic (user preference).
  if (userByProvider.openai)    order.push({ name: 'openai',    source: 'user', key: userByProvider.openai });
  if (userByProvider.anthropic) order.push({ name: 'anthropic', source: 'user', key: userByProvider.anthropic });
  if (envOpenAI)                order.push({ name: 'openai',    source: 'env',  key: envOpenAI });
  if (envClaude)                order.push({ name: 'anthropic', source: 'env',  key: envClaude });

  if (order.length === 0) return { selected: null, reason: 'no AI key configured (Settings → AI providers)' };

  const pick = order[0];
  return {
    selected: { name: pick.name, source: pick.source, apiKey: pick.key },
    reason:
      pick.source === 'user'
        ? `using your saved ${pick.name} key`
        : `using the ${pick.name} key from the server env`,
  };
}

export interface UnifiedCompletion {
  text: string;
  costUsd: number;
  model: string;
  provider: ProviderName | 'dry-run';
  source: ProviderSource | 'dry-run';
  reason: string;
}

/**
 * Unified completion that picks a provider for `userId` and runs it.
 * If no provider is available, returns a dry-run stub — the UI shape is
 * preserved so demos still render correctly.
 */
export async function complete(args: {
  userId: string;
  prefer?: ProviderName;
  system: string;
  prompt: string;
  maxTokens?: number;
}): Promise<UnifiedCompletion> {
  const resolution = selectProvider(args.userId, args.prefer);
  if (!resolution.selected) {
    return {
      text: `[dry-run · ${resolution.reason}]\n\nA real call would have processed:\n  ${truncate(args.prompt, 220)}`,
      costUsd: 0,
      model: 'dry-run',
      provider: 'dry-run',
      source: 'dry-run',
      reason: resolution.reason,
    };
  }
  const { name, apiKey, source } = resolution.selected;
  if (name === 'openai') {
    const r = await openaiComplete({ apiKey, system: args.system, prompt: args.prompt, maxTokens: args.maxTokens });
    return { text: r.text, costUsd: r.costUsd, model: r.model, provider: 'openai', source, reason: resolution.reason };
  } else {
    const r = await claudeComplete({ apiKey, system: args.system, prompt: args.prompt, maxTokens: args.maxTokens });
    return { text: r.text, costUsd: r.costUsd, model: r.model, provider: 'anthropic', source, reason: resolution.reason };
  }
}

export async function verifyKey(provider: ProviderName, apiKey: string) {
  return provider === 'openai' ? openaiVerify(apiKey) : claudeVerify(apiKey);
}

function truncate(s: string, n: number) { return s.length <= n ? s : s.slice(0, n - 1) + '…'; }
