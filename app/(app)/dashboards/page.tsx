'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LayoutDashboard, Plus } from 'lucide-react';
import { api } from '@/lib/client-api';
import Modal from '@/components/Modal';
import { relTime } from '@/lib/format';
import type { Dashboard } from '@/lib/types';

export default function DashboardsList() {
  const [rows, setRows] = useState<Dashboard[] | null>(null);
  const [showNew, setShowNew] = useState(false);

  async function load() { setRows(await api.get<Dashboard[]>('/api/dashboards')); }
  useEffect(() => { load().catch(console.error); }, []);

  return (
    <main className="px-8 py-8 max-w-[1200px] mx-auto">
      <div className="flex items-end justify-between mb-6">
        <div>
          <h1 className="page-title">Dashboards</h1>
          <p className="page-subtitle">Bundles of charts you can present in one screen.</p>
        </div>
        <button onClick={() => setShowNew(true)} className="btn-primary"><Plus className="h-4 w-4" /> New dashboard</button>
      </div>

      {rows === null ? (
        <div className="grid grid-cols-3 gap-3">{[0,1,2].map((i) => <div key={i} className="skeleton h-32" />)}</div>
      ) : rows.length === 0 ? (
        <div className="panel p-12 text-center">
          <LayoutDashboard className="mx-auto h-10 w-10 text-chalk-500" />
          <p className="mt-3 text-[13px] text-chalk-400">No dashboards yet.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-3 gap-3">
          {rows.map((d) => (
            <li key={d.id} className="panel-hover">
              <Link href={`/dashboards/${d.id}`} className="block p-4">
                <h3 className="display text-[15px] font-semibold text-chalk-50">{d.name}</h3>
                {d.description && <p className="text-[12.5px] text-chalk-400 mt-1 line-clamp-2">{d.description}</p>}
                <div className="text-[10.5px] text-chalk-500 num mt-2">updated {relTime(d.updated_at)}</div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <NewDashboardModal open={showNew} onClose={() => setShowNew(false)}
        onCreated={(id) => { setShowNew(false); location.href = `/dashboards/${id}`; }} />
    </main>
  );
}

function NewDashboardModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      const r = await api.post<{ id: string }>('/api/dashboards', { name: name.trim(), description: desc.trim() || null, layout: [] });
      onCreated(r.id);
    } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title="New dashboard" size="sm">
      <div className="space-y-3">
        <div><label className="label">Name</label><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className="label">Description</label><textarea className="input min-h-[80px]" value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
        <div className="flex justify-end gap-2 pt-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!name.trim() || busy} onClick={go}>Create</button>
        </div>
      </div>
    </Modal>
  );
}
