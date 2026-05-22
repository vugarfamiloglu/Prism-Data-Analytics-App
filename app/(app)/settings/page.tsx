'use client';
import { useCallback, useEffect, useState } from 'react';
import clsx from 'clsx';
import { CheckCircle2, KeyRound, ShieldAlert, Sparkles } from 'lucide-react';
import { api } from '@/lib/client-api';
import AIProviderCard from '@/components/AIProviderCard';
import { ROLE_LABEL, type User } from '@/lib/types';

interface ProviderKey {
  provider: 'openai' | 'anthropic';
  label: string | null;
  prefix: string;
  last_tested_at: string | null;
  last_test_ok: number | null;
  created_at: string;
  updated_at: string;
}
interface ProvidersResponse {
  keys: ProviderKey[];
  env: { openai: boolean; anthropic: boolean };
  active: { provider: 'openai' | 'anthropic' | null; source: 'user' | 'env' | null; reason: string };
  default_order: Array<'openai' | 'anthropic'>;
}

export default function Settings() {
  const [user, setUser] = useState<User | null>(null);
  const [providers, setProviders] = useState<ProvidersResponse | null>(null);

  const loadProviders = useCallback(async () => {
    setProviders(await api.get<ProvidersResponse>('/api/ai/providers'));
  }, []);

  useEffect(() => {
    api.get<{ user: User | null }>('/api/auth/me').then((r) => setUser(r.user)).catch(() => {});
    loadProviders().catch(console.error);
  }, [loadProviders]);

  const byProvider = new Map((providers?.keys ?? []).map((k) => [k.provider, k] as const));
  const active = providers?.active;

  return (
    <main className="px-8 py-8 max-w-3xl mx-auto">
      <div className="mb-6">
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">Your account · AI providers · Prism maturity.</p>
      </div>

      {/* Account */}
      <section className="panel p-5 mb-4">
        <h2 className="display text-[16px] font-semibold text-chalk-50 mb-3">Account</h2>
        {!user ? <div className="skeleton h-20" /> : (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[13px]">
            <dt className="text-chalk-400">Name</dt>   <dd className="text-chalk-100">{user.name}</dd>
            <dt className="text-chalk-400">Email</dt>  <dd className="text-chalk-100 mono">{user.email}</dd>
            <dt className="text-chalk-400">Role</dt>   <dd><span className="pill-violet">{ROLE_LABEL[user.role]}</span></dd>
            <dt className="text-chalk-400">Joined</dt> <dd className="text-chalk-100 num text-[12px]">{user.created_at}</dd>
          </dl>
        )}
      </section>

      {/* AI providers — OpenAI is the primary; Anthropic is the alternative */}
      <section className="mb-4">
        <div className="flex items-center justify-between mb-2 px-1">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-300" />
            <h2 className="display text-[16px] font-semibold text-chalk-50">AI providers</h2>
          </div>
          {active?.provider ? (
            <div className="text-[11.5px] text-chalk-400">
              Active: <span className={active.provider === 'openai' ? 'text-cyan-300' : 'text-violet-300'}>{active.provider}</span>
              {' '}({active.source})
            </div>
          ) : (
            <span className="pill-warn">no provider configured</span>
          )}
        </div>
        <p className="text-[12px] text-chalk-500 mb-3 px-1">
          OpenAI is the primary; Anthropic is the alternative. If you've added both, OpenAI wins by default.
          Each key is stored encrypted (AES-256-GCM) and never shown again.
        </p>

        {providers === null ? (
          <div className="grid grid-cols-1 gap-3">
            <div className="skeleton h-32" /><div className="skeleton h-32" />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {(['openai', 'anthropic'] as const).map((p) => (
              <AIProviderCard
                key={p}
                provider={p}
                saved={byProvider.get(p)}
                envAvailable={providers.env[p]}
                isActive={active?.provider === p}
                onChange={loadProviders}
              />
            ))}
          </div>
        )}
      </section>

      {/* Maturity */}
      <section className="panel p-5">
        <div className="flex items-center gap-2 mb-3">
          <ShieldAlert className="h-4 w-4 text-warn" />
          <h2 className="display text-[16px] font-semibold text-chalk-50">Maturity</h2>
        </div>
        <ul className="text-[12.5px] space-y-1.5">
          <On>bcrypt password hashing</On>
          <On>JWT sessions in httpOnly cookies (7d)</On>
          <On>Role-based access — admin · analyst · viewer</On>
          <On>Bring-your-own AI keys (OpenAI + Anthropic) · encrypted at rest · UI-managed</On>
          <On>SQL injection guard (SELECT/WITH only, mutating keywords blocked, system tables hidden)</On>
          <On>50 MB upload cap, type inference, per-column profile</On>
          <On>Append-only audit log for every mutation</On>
          <Off>Real-time collaboration (multi-cursor)</Off>
          <Off>Cron scheduler (UI is in; runner is not wired)</Off>
          <Off>SSO / OAuth</Off>
        </ul>
      </section>
    </main>
  );
}

function On({ children }: { children: React.ReactNode }) {
  return <li className="flex items-center gap-2 text-chalk-200"><CheckCircle2 className="h-3.5 w-3.5 text-ok" /> {children}</li>;
}
function Off({ children }: { children: React.ReactNode }) {
  return <li className="flex items-center gap-2 text-chalk-500"><span className="inline-block h-3.5 w-3.5 rounded-full border border-chalk-500" /> {children}</li>;
}
