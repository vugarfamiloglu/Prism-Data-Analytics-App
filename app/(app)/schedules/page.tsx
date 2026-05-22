'use client';
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Activity, Plus } from 'lucide-react';
import { api } from '@/lib/client-api';
import Modal from '@/components/Modal';
import { relTime } from '@/lib/format';
import type { QueryWithJoins, ScheduleWithJoins } from '@/lib/types';

export default function SchedulesList() {
  const [rows, setRows] = useState<ScheduleWithJoins[] | null>(null);
  const [queries, setQueries] = useState<QueryWithJoins[]>([]);
  const [showNew, setShowNew] = useState(false);

  async function load() { setRows(await api.get<ScheduleWithJoins[]>('/api/schedules')); }
  useEffect(() => {
    load().catch(console.error);
    api.get<QueryWithJoins[]>('/api/queries').then(setQueries).catch(() => {});
  }, []);

  return (
    <main className="px-8 py-8 max-w-[1100px] mx-auto">
      <div className="flex items-end justify-between mb-6">
        <div>
          <h1 className="page-title">Schedules</h1>
          <p className="page-subtitle">Cron-style automation — run a saved query on a recurring schedule.</p>
        </div>
        <button onClick={() => setShowNew(true)} className="btn-primary"><Plus className="h-4 w-4" /> New schedule</button>
      </div>

      {rows === null ? (
        <div className="panel p-3 space-y-2">{[0,1,2].map((i) => <div key={i} className="skeleton h-14" />)}</div>
      ) : rows.length === 0 ? (
        <div className="panel p-12 text-center">
          <Activity className="mx-auto h-10 w-10 text-chalk-500" />
          <p className="mt-3 text-[13px] text-chalk-400">No schedules yet.</p>
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <table className="p-table">
            <thead>
              <tr><th>Query</th><th>Cron</th><th>Enabled</th><th>Last run</th><th>Status</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.query_name ?? <span className="text-chalk-500">—</span>}</td>
                  <td className="mono text-[12px]">{r.cron}</td>
                  <td><span className={r.enabled ? 'pill-ok' : 'pill-muted'}>{r.enabled ? 'on' : 'off'}</span></td>
                  <td className="num text-[11.5px] text-chalk-400">{r.last_run_at ? relTime(r.last_run_at) : '—'}</td>
                  <td>{r.last_run_status ? <span className={clsx('pill', r.last_run_status === 'ok' ? 'pill-ok' : 'pill-err')}>{r.last_run_status}</span> : <span className="text-chalk-500">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <NewScheduleModal open={showNew} queries={queries} onClose={() => setShowNew(false)}
        onCreated={() => { setShowNew(false); load(); }} />
    </main>
  );
}

function NewScheduleModal({ open, queries, onClose, onCreated }: {
  open: boolean; queries: QueryWithJoins[]; onClose: () => void; onCreated: () => void;
}) {
  const [qid, setQid] = useState('');
  const [cron, setCron] = useState('0 9 * * *');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go() {
    setBusy(true); setErr(null);
    try {
      await api.post('/api/schedules', { query_id: qid, cron });
      onCreated();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title="New schedule" size="md">
      <div className="space-y-3">
        <div>
          <label className="label">Query</label>
          <select className="input" value={qid} onChange={(e) => setQid(e.target.value)}>
            <option value="">— pick —</option>
            {queries.map((q) => <option key={q.id} value={q.id}>{q.name} {q.dataset_name ? `· ${q.dataset_name}` : ''}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Cron (5 fields)</label>
          <input className="input mono" value={cron} onChange={(e) => setCron(e.target.value)} />
          <p className="help">Examples: <span className="mono">*/5 * * * *</span> (every 5m) · <span className="mono">0 9 * * *</span> (every day at 9am)</p>
        </div>
        {err && <div className="rounded-md border border-err/40 bg-err/10 px-3 py-2 text-[12.5px] text-err">{err}</div>}
        <div className="flex justify-end gap-2 pt-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!qid || busy} onClick={go}>Create</button>
        </div>
      </div>
    </Modal>
  );
}
