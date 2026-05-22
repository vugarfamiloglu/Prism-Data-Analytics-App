'use client';
import { useEffect, useState } from 'react';
import { Copy, Key, Plus } from 'lucide-react';
import { api } from '@/lib/client-api';
import Modal from '@/components/Modal';
import { relTime } from '@/lib/format';
import type { ApiKey } from '@/lib/types';

export default function ApiKeysList() {
  const [rows, setRows] = useState<ApiKey[] | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [created, setCreated] = useState<{ label: string; raw_key: string } | null>(null);

  async function load() { setRows(await api.get<ApiKey[]>('/api/api-keys')); }
  useEffect(() => { load().catch(console.error); }, []);

  return (
    <main className="px-8 py-8 max-w-[1000px] mx-auto">
      <div className="flex items-end justify-between mb-6">
        <div>
          <h1 className="page-title">API keys</h1>
          <p className="page-subtitle">Authenticate scripts and CI pipelines to Prism's read APIs. The raw key is shown once.</p>
        </div>
        <button onClick={() => setShowNew(true)} className="btn-primary"><Plus className="h-4 w-4" /> New key</button>
      </div>

      {rows === null ? (
        <div className="panel p-3 space-y-2">{[0,1].map((i) => <div key={i} className="skeleton h-14" />)}</div>
      ) : rows.length === 0 ? (
        <div className="panel p-12 text-center">
          <Key className="mx-auto h-10 w-10 text-chalk-500" />
          <p className="mt-3 text-[13px] text-chalk-400">No API keys yet.</p>
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <table className="p-table">
            <thead>
              <tr><th>Label</th><th>Prefix</th><th>Last used</th><th>Created</th></tr>
            </thead>
            <tbody>
              {rows.map((k) => (
                <tr key={k.id}>
                  <td>{k.label}</td>
                  <td className="mono text-[11.5px] text-chalk-400">{k.prefix}…</td>
                  <td className="num text-[11.5px] text-chalk-400">{k.last_used_at ? relTime(k.last_used_at) : '—'}</td>
                  <td className="num text-[11.5px] text-chalk-400">{relTime(k.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={showNew} onClose={() => setShowNew(false)} title="New API key" size="md">
        <NewKeyForm onCreated={async (r) => { setCreated(r); setShowNew(false); await load(); }} />
      </Modal>

      <Modal open={!!created} onClose={() => setCreated(null)} title="Save your API key" size="md">
        <p className="text-[12.5px] text-chalk-400 mb-3">
          We won't show this key again — copy it now.
        </p>
        <div className="panel-flat p-3 flex items-center gap-2">
          <code className="mono text-[12px] text-violet-300 flex-1 break-all">{created?.raw_key}</code>
          <button onClick={() => created && navigator.clipboard.writeText(created.raw_key)} className="btn-ghost btn-xs">
            <Copy className="h-3 w-3" /> Copy
          </button>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <button className="btn-primary" onClick={() => setCreated(null)}>Done</button>
        </div>
      </Modal>
    </main>
  );
}

function NewKeyForm({ onCreated }: { onCreated: (r: { label: string; raw_key: string }) => void }) {
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      const r = await api.post<{ label: string; raw_key: string }>('/api/api-keys', { label: label.trim() });
      onCreated(r);
    } finally { setBusy(false); }
  }
  return (
    <div className="space-y-3">
      <div><label className="label">Label</label>
      <input className="input" placeholder="prod-export-script" autoFocus value={label} onChange={(e) => setLabel(e.target.value)} /></div>
      <div className="flex justify-end">
        <button className="btn-primary" disabled={!label.trim() || busy} onClick={go}>{busy ? 'Creating…' : 'Create key'}</button>
      </div>
    </div>
  );
}
