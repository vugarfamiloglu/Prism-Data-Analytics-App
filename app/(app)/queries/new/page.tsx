'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { api } from '@/lib/client-api';
import type { DatasetWithJoins, QueryLanguage } from '@/lib/types';

export default function NewQuery() {
  const router = useRouter();
  const [datasets, setDatasets] = useState<DatasetWithJoins[]>([]);
  const [name, setName]   = useState('Untitled query');
  const [lang, setLang]   = useState<QueryLanguage>('sql');
  const [dsId, setDsId]   = useState('');
  const [busy, setBusy]   = useState(false);
  const [err, setErr]     = useState<string | null>(null);

  useEffect(() => { api.get<DatasetWithJoins[]>('/api/datasets').then((r) => { setDatasets(r); if (r.length) setDsId(r[0].id); }); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const ds = datasets.find((d) => d.id === dsId);
      const starter = lang === 'sql'
        ? `SELECT *\n  FROM ${ds?.table_name ?? 'ds_'}\n LIMIT 100;`
        : `df.head(20)`;
      const { id } = await api.post<{ id: string }>('/api/queries', {
        name: name.trim(), language: lang, dataset_id: dsId || null, body: starter,
      });
      router.push(`/queries/${id}`);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  }

  return (
    <main className="px-8 py-8 max-w-xl mx-auto">
      <Link href="/queries" className="btn-ghost mb-4"><ArrowLeft className="h-3.5 w-3.5" /> Back to queries</Link>

      <h1 className="page-title mb-1">New query</h1>
      <p className="page-subtitle mb-6">Pick a dataset + language. We'll seed a starter snippet.</p>

      <form onSubmit={submit} className="panel p-6 space-y-4">
        <div>
          <label className="label">Name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>

        <div>
          <label className="label">Language</label>
          <div className="flex gap-2">
            {(['sql','python'] as const).map((l) => (
              <button key={l} type="button" onClick={() => setLang(l)}
                className={`flex-1 rounded-lg border px-3 py-2 text-[13px] mono transition-colors ${
                  lang === l ? 'border-violet-400 bg-violet-500/10 text-violet-300' : 'border-ink-600 text-chalk-300 hover:border-violet-400'
                }`}>
                {l === 'sql' ? 'SQL' : 'Python-ish'}
              </button>
            ))}
          </div>
          <p className="help">
            Python mode supports a tiny pandas-style DSL — <span className="mono">df.groupby("x").count()</span> — translated to SQL.
          </p>
        </div>

        <div>
          <label className="label">Bind to dataset</label>
          <select className="input" value={dsId} onChange={(e) => setDsId(e.target.value)}>
            <option value="">— none —</option>
            {datasets.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>

        {err && <div className="rounded-md border border-err/40 bg-err/10 px-3 py-2 text-[12.5px] text-err">{err}</div>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Link href="/queries" className="btn-secondary">Cancel</Link>
          <button type="submit" className="btn-primary" disabled={busy || !name.trim()}>
            {busy ? 'Creating…' : 'Create query'}
          </button>
        </div>
      </form>
    </main>
  );
}
