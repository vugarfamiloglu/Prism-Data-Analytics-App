'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { Code2, Plus } from 'lucide-react';
import { api } from '@/lib/client-api';
import { fmtDuration, fmtNumber, relTime } from '@/lib/format';
import type { QueryWithJoins } from '@/lib/types';

export default function QueriesList() {
  const [rows, setRows] = useState<QueryWithJoins[] | null>(null);
  useEffect(() => { api.get<QueryWithJoins[]>('/api/queries').then(setRows).catch(console.error); }, []);

  return (
    <main className="px-8 py-8 max-w-[1300px] mx-auto">
      <div className="flex items-end justify-between mb-6">
        <div>
          <h1 className="page-title">Queries</h1>
          <p className="page-subtitle">Saved SQL or Python-like snippets. Ctrl/Cmd+Enter to run.</p>
        </div>
        <Link href="/queries/new" className="btn-primary"><Plus className="h-4 w-4" /> New query</Link>
      </div>

      {rows === null ? (
        <div className="panel p-3 space-y-2">{[0,1,2,3].map((i) => <div key={i} className="skeleton h-14" />)}</div>
      ) : rows.length === 0 ? (
        <div className="panel p-12 text-center">
          <Code2 className="mx-auto h-10 w-10 text-chalk-500" />
          <p className="mt-3 text-[13px] text-chalk-400">No queries yet.</p>
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <table className="p-table">
            <thead>
              <tr>
                <th>Name</th><th>Dataset</th><th>Lang</th>
                <th className="text-right">Last rows</th><th className="text-right">Last time</th><th>Last run</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((q) => (
                <tr key={q.id} className="cursor-pointer" onClick={() => location.href = `/queries/${q.id}`}>
                  <td>
                    <Link href={`/queries/${q.id}`} className="display text-[14px] font-semibold text-chalk-50 hover:text-violet-300">
                      {q.name}
                    </Link>
                  </td>
                  <td className="text-[12px] text-chalk-300">{q.dataset_name ?? <span className="text-chalk-500">—</span>}</td>
                  <td><span className={q.language === 'sql' ? 'pill-violet' : 'pill-cyan'}>{q.language}</span></td>
                  <td className="num text-right">{q.last_run_rows != null ? fmtNumber(q.last_run_rows) : '—'}</td>
                  <td className="num text-right">{fmtDuration(q.last_run_ms)}</td>
                  <td className="text-[11.5px] num text-chalk-400">
                    {q.last_run_at ? (
                      <span className="flex items-center gap-1.5">
                        <span className={clsx('h-1.5 w-1.5 rounded-full', q.last_run_status === 'ok' ? 'bg-ok' : 'bg-err')} />
                        {relTime(q.last_run_at)}
                      </span>
                    ) : <span className="text-chalk-500">never</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
