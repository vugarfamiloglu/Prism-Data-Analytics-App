'use client';
import { useState } from 'react';
import clsx from 'clsx';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, RefreshCcw, Sparkles, Trash2, XCircle } from 'lucide-react';
import { api } from '@/lib/client-api';
import ConfirmModal from './ConfirmModal';

interface ProviderKey {
  provider: 'openai' | 'anthropic';
  label: string | null;
  prefix: string;
  last_tested_at: string | null;
  last_test_ok: number | null;
  created_at: string;
  updated_at: string;
}

interface Props {
  provider: 'openai' | 'anthropic';
  saved?: ProviderKey;
  envAvailable: boolean;
  isActive: boolean;          // whether this provider is currently selected
  onChange: () => void;       // refetch parent state
}

const META = {
  openai:    { name: 'OpenAI',    docs: 'platform.openai.com/api-keys',  expect: 'sk-…',      tagline: 'gpt-4o · gpt-4o-mini' },
  anthropic: { name: 'Anthropic', docs: 'console.anthropic.com/settings/keys', expect: 'sk-ant-…', tagline: 'Sonnet · Haiku · Opus' },
} as const;

export default function AIProviderCard({ provider, saved, envAvailable, isActive, onChange }: Props) {
  const meta = META[provider];
  const [showForm, setShowForm] = useState(!saved);
  const [raw, setRaw] = useState('');
  const [label, setLabel] = useState(saved?.label ?? '');
  const [busy, setBusy] = useState<'save' | 'test' | null>(null);
  const [reveal, setReveal] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [askDelete, setAskDelete] = useState(false);

  async function save() {
    setBusy('save'); setMsg(null);
    try {
      await api.post('/api/ai/providers', {
        provider, raw_key: raw.trim(),
        label: label.trim() || null,
        verify_first: true,
      });
      setMsg({ kind: 'ok', text: 'Saved and verified.' });
      setRaw(''); setShowForm(false);
      onChange();
    } catch (e: any) {
      setMsg({ kind: 'err', text: e.message });
    } finally { setBusy(null); }
  }

  async function testSaved() {
    setBusy('test'); setMsg(null);
    try {
      const r = await api.post<{ ok: boolean; error?: string; sampleModel?: string }>(
        '/api/ai/providers/test', { provider },
      );
      setMsg(r.ok
        ? { kind: 'ok', text: `Key works${r.sampleModel ? ` · sample model ${r.sampleModel}` : ''}.` }
        : { kind: 'err', text: r.error || 'verification failed' });
      onChange();
    } catch (e: any) {
      setMsg({ kind: 'err', text: e.message });
    } finally { setBusy(null); }
  }

  async function doDelete() {
    setAskDelete(false);
    setBusy('save');
    try {
      await api.del(`/api/ai/providers/${provider}`);
      setShowForm(true); setRaw(''); setLabel(''); setMsg(null);
      onChange();
    } finally { setBusy(null); }
  }

  const lastTestPill = saved?.last_tested_at == null ? null :
    saved.last_test_ok
      ? <span className="pill-ok"><CheckCircle2 className="h-3 w-3" /> verified</span>
      : <span className="pill-err"><XCircle className="h-3 w-3" /> failed last test</span>;

  return (
    <article className="panel p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <KeyRound className={clsx('h-4 w-4', provider === 'openai' ? 'text-cyan-300' : 'text-violet-300')} />
          <h3 className="display text-[15px] font-semibold text-chalk-50">{meta.name}</h3>
          <span className="num text-[10.5px] text-chalk-500">{meta.tagline}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {isActive && <span className="pill-violet">active</span>}
          {!isActive && saved && <span className="pill-muted">configured</span>}
          {!saved && envAvailable && <span className="pill-cyan">via .env</span>}
          {!saved && !envAvailable && <span className="pill-muted">not set</span>}
          {lastTestPill}
        </div>
      </div>

      {saved && !showForm ? (
        <>
          <div className="flex items-center gap-2 text-[12.5px]">
            <code className="mono bg-ink-900 px-2 py-1 rounded text-chalk-200 flex-1">
              {saved.prefix}{'…'} <span className="text-chalk-500">(encrypted at rest)</span>
            </code>
            <button onClick={testSaved} className="btn-secondary btn-xs" disabled={busy !== null}>
              {busy === 'test' ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCcw className="h-3 w-3" />} Test
            </button>
            <button onClick={() => setShowForm(true)} className="btn-secondary btn-xs">Replace</button>
            <button onClick={() => setAskDelete(true)} className="btn-ghost btn-xs text-err"><Trash2 className="h-3 w-3" /></button>
          </div>
          {saved.label && <div className="text-[11px] text-chalk-500 mt-2">Label: {saved.label}</div>}
        </>
      ) : (
        <div className="space-y-2.5">
          <div>
            <label className="label">API key</label>
            <div className="relative">
              <input
                className="input mono pr-10"
                type={reveal ? 'text' : 'password'}
                placeholder={meta.expect}
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                autoComplete="off"
                disabled={busy !== null}
              />
              <button type="button" onClick={() => setReveal((r) => !r)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-chalk-500 hover:text-chalk-200">
                {reveal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="help">
              Get one at <a href={`https://${meta.docs}`} target="_blank" rel="noreferrer" className="text-cyan-300 hover:text-cyan-200">{meta.docs}</a>.
              Stored AES-256-GCM-encrypted; never shown again.
            </p>
          </div>
          <div>
            <label className="label">Label (optional)</label>
            <input className="input" placeholder="personal · prod · billing-team"
                   value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            {saved && <button onClick={() => { setShowForm(false); setRaw(''); setMsg(null); }} className="btn-ghost btn-xs">Cancel</button>}
            <div className="ml-auto flex gap-2">
              <button onClick={save}
                      disabled={busy !== null || !raw.trim() || raw.length < 10}
                      className="btn-primary">
                {busy === 'save'
                  ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</>
                  : <><Sparkles className="h-3.5 w-3.5" /> Save + verify</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {msg && (
        <div className={clsx('mt-3 rounded-md border px-3 py-2 text-[12px]',
          msg.kind === 'ok'
            ? 'border-ok/40 bg-ok/10 text-ok'
            : 'border-err/40 bg-err/10 text-err')}>
          {msg.text}
        </div>
      )}

      <ConfirmModal
        open={askDelete} destructive
        title={`Remove ${meta.name} key`}
        message="Prism will fall back to the next configured provider (or dry-run mode if none)."
        confirmLabel="Remove key"
        onCancel={() => setAskDelete(false)}
        onConfirm={doDelete}
      />
    </article>
  );
}
