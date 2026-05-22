'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { NotebookPen, Plus } from 'lucide-react';
import { api } from '@/lib/client-api';
import Modal from '@/components/Modal';
import { relTime } from '@/lib/format';
import type { DatasetWithJoins, Notebook } from '@/lib/types';

export default function NotebooksList() {
  const [rows, setRows] = useState<Notebook[] | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [datasets, setDatasets] = useState<DatasetWithJoins[]>([]);

  useEffect(() => {
    api.get<Notebook[]>('/api/notebooks').then(setRows).catch(console.error);
    api.get<DatasetWithJoins[]>('/api/datasets').then(setDatasets).catch(() => {});
  }, []);

  return (
    <main className="px-8 py-8 max-w-[1200px] mx-auto">
      <div className="flex items-end justify-between mb-6">
        <div>
          <h1 className="page-title">Notebooks</h1>
          <p className="page-subtitle">A Jupyter-style sequence of cells. SQL · Python-ish · markdown · chart.</p>
        </div>
        <button onClick={() => setShowNew(true)} className="btn-primary"><Plus className="h-4 w-4" /> New notebook</button>
      </div>

      {rows === null ? (
        <div className="grid grid-cols-3 gap-3">{[0,1,2].map((i) => <div key={i} className="skeleton h-32" />)}</div>
      ) : rows.length === 0 ? (
        <div className="panel p-12 text-center">
          <NotebookPen className="mx-auto h-10 w-10 text-chalk-500" />
          <p className="mt-3 text-[13px] text-chalk-400">No notebooks yet.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-3 gap-3">
          {rows.map((n) => (
            <li key={n.id} className="panel-hover">
              <Link href={`/notebooks/${n.id}`} className="block p-4">
                <NotebookPen className="h-4 w-4 text-cyan-300" />
                <h3 className="display text-[15px] font-semibold text-chalk-50 mt-2">{n.name}</h3>
                <div className="text-[10.5px] text-chalk-500 num mt-1">updated {relTime(n.updated_at)}</div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <NewNotebookModal open={showNew} datasets={datasets} onClose={() => setShowNew(false)}
        onCreated={(id) => { setShowNew(false); location.href = `/notebooks/${id}`; }} />
    </main>
  );
}

function NewNotebookModal({ open, datasets, onClose, onCreated }: {
  open: boolean; datasets: DatasetWithJoins[]; onClose: () => void; onCreated: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const [dsId, setDsId] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      const r = await api.post<{ id: string }>('/api/notebooks', { name: name.trim(), dataset_id: dsId || null });
      onCreated(r.id);
    } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title="New notebook" size="sm">
      <div className="space-y-3">
        <div><label className="label">Name</label><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div>
          <label className="label">Dataset</label>
          <select className="input" value={dsId} onChange={(e) => setDsId(e.target.value)}>
            <option value="">— none —</option>
            {datasets.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!name.trim() || busy} onClick={go}>Create</button>
        </div>
      </div>
    </Modal>
  );
}
