'use client';
import { useEffect, useState } from 'react';
import { ScrollText } from 'lucide-react';
import { api } from '@/lib/client-api';
import { relTime } from '@/lib/format';

interface AuditRow {
  id: string; user_id: string | null; user_name: string | null; user_email: string | null;
  action: string; entity_kind: string; entity_id: string | null;
  payload: string | null; created_at: string;
}

export default function AuditLog() {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  useEffect(() => { api.get<AuditRow[]>('/api/audit?limit=200').then(setRows).catch(console.error); }, []);

  return (
    <main className="px-8 py-8 max-w-[1200px] mx-auto">
      <div className="mb-6">
        <h1 className="page-title">Audit log</h1>
        <p className="page-subtitle">Append-only log of every mutation. Last 200 events.</p>
      </div>

      {rows === null ? (
        <div className="panel p-3 space-y-1">{[0,1,2,3,4].map((i) => <div key={i} className="skeleton h-10" />)}</div>
      ) : rows.length === 0 ? (
        <div className="panel p-12 text-center">
          <ScrollText className="mx-auto h-10 w-10 text-chalk-500" />
          <p className="mt-3 text-[13px] text-chalk-400">No events yet.</p>
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <table className="p-table">
            <thead>
              <tr><th>Action</th><th>Entity</th><th>User</th><th>When</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="mono text-[12px] text-violet-300">{r.action}</td>
                  <td className="text-[12px] text-chalk-300">{r.entity_kind}{r.entity_id ? `:${r.entity_id.slice(0, 6)}` : ''}</td>
                  <td className="text-[12px]">{r.user_name ?? <span className="text-chalk-500">system</span>}</td>
                  <td className="num text-[11.5px] text-chalk-400">{relTime(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
