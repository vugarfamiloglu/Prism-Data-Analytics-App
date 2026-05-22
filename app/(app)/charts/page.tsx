'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BarChart3 } from 'lucide-react';
import { api } from '@/lib/client-api';
import { relTime } from '@/lib/format';
import type { ChartWithJoins } from '@/lib/types';

export default function ChartsList() {
  const [rows, setRows] = useState<ChartWithJoins[] | null>(null);
  useEffect(() => { api.get<ChartWithJoins[]>('/api/charts').then(setRows).catch(console.error); }, []);

  return (
    <main className="px-8 py-8 max-w-[1300px] mx-auto">
      <div className="mb-6">
        <h1 className="page-title">Charts</h1>
        <p className="page-subtitle">A chart is a query + a viz config. Build them from the query editor's "Save as chart" button.</p>
      </div>

      {rows === null ? (
        <div className="grid grid-cols-3 gap-3">{[0,1,2].map((i) => <div key={i} className="skeleton h-36" />)}</div>
      ) : rows.length === 0 ? (
        <div className="panel p-12 text-center">
          <BarChart3 className="mx-auto h-10 w-10 text-chalk-500" />
          <p className="mt-3 text-[13px] text-chalk-400">No charts yet — run a query and click "Save as chart".</p>
        </div>
      ) : (
        <ul className="grid grid-cols-3 gap-3">
          {rows.map((c) => (
            <li key={c.id} className="panel-hover">
              <Link href={`/charts/${c.id}`} className="block p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="pill-violet">{c.kind}</span>
                  <span className="num text-[10.5px] text-chalk-500">{relTime(c.updated_at)}</span>
                </div>
                <h3 className="display text-[15px] font-semibold text-chalk-50">{c.name}</h3>
                <div className="text-[11.5px] text-chalk-500 mt-1 truncate">
                  {c.dataset_name ?? <span>— no dataset —</span>}
                  {c.query_name && <span> · {c.query_name}</span>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
