'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { Sparkles } from 'lucide-react';
import { api } from '@/lib/client-api';
import type { DatasetWithJoins, Insight } from '@/lib/types';

export default function InsightsList() {
  const [datasets, setDatasets] = useState<DatasetWithJoins[] | null>(null);
  const [byDs, setByDs] = useState<Record<string, Insight[]>>({});

  useEffect(() => {
    api.get<DatasetWithJoins[]>('/api/datasets').then(async (rows) => {
      setDatasets(rows);
      const all: Record<string, Insight[]> = {};
      await Promise.all(rows.map(async (d) => {
        try { all[d.id] = await api.get<Insight[]>(`/api/ai/insight?dataset_id=${d.id}`); }
        catch { all[d.id] = []; }
      }));
      setByDs(all);
    });
  }, []);

  const flat = useMemo(() => {
    const out: Array<{ ds: DatasetWithJoins; insight: Insight }> = [];
    if (!datasets) return out;
    for (const d of datasets) for (const i of (byDs[d.id] ?? [])) out.push({ ds: d, insight: i });
    out.sort((a, b) => b.insight.score - a.insight.score);
    return out;
  }, [datasets, byDs]);

  return (
    <main className="px-8 py-8 max-w-[1200px] mx-auto">
      <div className="mb-6">
        <h1 className="page-title">Auto-insights</h1>
        <p className="page-subtitle">Data-quality flags, anomalies, top categories, and AI summaries across every dataset.</p>
      </div>

      {datasets === null ? (
        <div className="grid grid-cols-2 gap-3">{[0,1,2,3].map((i) => <div key={i} className="skeleton h-24" />)}</div>
      ) : flat.length === 0 ? (
        <div className="panel p-12 text-center">
          <Sparkles className="mx-auto h-10 w-10 text-chalk-500" />
          <p className="mt-3 text-[13px] text-chalk-400">No insights yet. Open a dataset and click "Regenerate" on the Insights tab.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3">
          {flat.map(({ ds, insight: i }) => (
            <li key={i.id} className="panel p-4">
              <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                <Link href={`/datasets/${ds.id}`} className="text-[11px] text-cyan-300 hover:text-cyan-200 truncate max-w-[200px]">
                  {ds.name}
                </Link>
                <span className={clsx('pill',
                  i.kind === 'anomaly'      ? 'pill-warn' :
                  i.kind === 'data_quality' ? 'pill-err' :
                  i.kind === 'top_category' ? 'pill-cyan' :
                  i.kind === 'time_trend'   ? 'pill-cyan' : 'pill-violet')}>
                  {i.kind.replace('_', ' ')}
                </span>
                <span className="num text-[10.5px] text-chalk-500">score {(i.score * 100).toFixed(0)}%</span>
              </div>
              <h3 className="display text-[14.5px] font-semibold text-chalk-50">{i.title}</h3>
              <p className="mt-1 text-[12.5px] text-chalk-300 whitespace-pre-wrap line-clamp-4">{i.body}</p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
