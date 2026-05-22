'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Database, Search, Upload } from 'lucide-react';
import { api } from '@/lib/client-api';
import { fmtBytes, fmtNumber, relTime } from '@/lib/format';
import type { DatasetWithJoins } from '@/lib/types';

export default function DatasetsList() {
  const [rows, setRows] = useState<DatasetWithJoins[] | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => { api.get<DatasetWithJoins[]>('/api/datasets').then(setRows).catch(console.error); }, []);

  const shown = useMemo(() => {
    if (!rows) return [];
    const t = q.trim().toLowerCase();
    return rows.filter((r) => !t || r.name.toLowerCase().includes(t) || r.slug.toLowerCase().includes(t));
  }, [rows, q]);

  return (
    <main className="px-8 py-8 max-w-[1400px] mx-auto">
      <div className="flex items-end justify-between mb-6">
        <div>
          <h1 className="page-title">Datasets</h1>
          <p className="page-subtitle">CSV in. SQL out. Profile + AI insights for every upload.</p>
        </div>
        <Link href="/datasets/upload" className="btn-primary"><Upload className="h-4 w-4" /> Upload</Link>
      </div>

      <div className="panel mb-4 p-3 flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-chalk-500" />
          <input className="input pl-9" placeholder="Search datasets…"
                 value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <div className="panel overflow-hidden">
        {rows === null ? (
          <div className="space-y-1 p-3">{[0,1,2,3].map((i) => <div key={i} className="skeleton h-14" />)}</div>
        ) : shown.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Database className="mx-auto h-8 w-8 text-chalk-500" />
            <p className="mt-3 text-[13px] text-chalk-400">
              {rows.length === 0 ? 'No datasets yet — upload your first CSV.' : 'No datasets match your search.'}
            </p>
            {rows.length === 0 && <Link href="/datasets/upload" className="btn-primary mt-4 inline-flex"><Upload className="h-4 w-4" /> Upload</Link>}
          </div>
        ) : (
          <table className="p-table">
            <thead>
              <tr>
                <th>Name</th>
                <th className="text-right">Rows</th>
                <th className="text-right">Cols</th>
                <th className="text-right">Size</th>
                <th>Owner</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="cursor-pointer" onClick={() => location.href = `/datasets/${r.id}`}>
                  <td>
                    <Link href={`/datasets/${r.id}`} className="display text-[14px] font-semibold text-chalk-50 hover:text-violet-300">
                      {r.name}
                    </Link>
                    <div className="text-[10.5px] num text-chalk-500 mt-0.5">{r.slug} · {r.query_count} queries · {r.chart_count} charts</div>
                  </td>
                  <td className="num text-right">{fmtNumber(r.row_count)}</td>
                  <td className="num text-right">{r.col_count}</td>
                  <td className="num text-right">{fmtBytes(r.size_bytes)}</td>
                  <td>{r.owner_name ?? <span className="text-chalk-500">—</span>}</td>
                  <td className="num text-[11.5px] text-chalk-400 whitespace-nowrap">{relTime(r.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </main>
  );
}
