'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import clsx from 'clsx';
import { ArrowLeft, Code2, RefreshCcw, Sparkles, Trash2 } from 'lucide-react';
import { api } from '@/lib/client-api';
import ColumnTypeBadge from '@/components/ColumnTypeBadge';
import DataTable from '@/components/DataTable';
import ConfirmModal from '@/components/ConfirmModal';
import { fmtBytes, fmtNumber, relTime, tryJson } from '@/lib/format';
import type { ColumnMeta, ColumnType, DatasetWithJoins, Insight } from '@/lib/types';

interface Detail { dataset: DatasetWithJoins; columns: ColumnMeta[]; }
interface DataPage { columns: { name: string; type: ColumnType }[]; rows: Record<string, any>[]; total: number; page: number; pageSize: number; totalPages: number; }

export default function DatasetDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [detail, setDetail]     = useState<Detail | null>(null);
  const [dataPage, setDataPage] = useState<DataPage | null>(null);
  const [insights, setInsights] = useState<Insight[] | null>(null);
  const [tab, setTab]           = useState<'preview' | 'schema' | 'insights'>('preview');
  const [page, setPage]         = useState(1);
  const [search, setSearch]     = useState('');
  const [askDel, setAskDel]     = useState(false);
  const [aiBusy, setAiBusy]     = useState(false);

  const loadDetail = useCallback(async () => setDetail(await api.get<Detail>(`/api/datasets/${id}`)), [id]);
  const loadData   = useCallback(async (p = page, s = search) => {
    const sParam = s ? `&search=${encodeURIComponent(s)}` : '';
    setDataPage(await api.get<DataPage>(`/api/datasets/${id}/data?page=${p}&pageSize=25${sParam}`));
  }, [id, page, search]);
  const loadInsights = useCallback(async () => {
    setInsights(await api.get<Insight[]>(`/api/ai/insight?dataset_id=${id}`));
  }, [id]);

  useEffect(() => { loadDetail().catch(console.error); }, [loadDetail]);
  useEffect(() => { loadData().catch(console.error); }, [loadData]);
  useEffect(() => { loadInsights().catch(console.error); }, [loadInsights]);

  async function regenInsights() {
    setAiBusy(true);
    try {
      await api.post('/api/ai/insight', { dataset_id: id });
      await loadInsights();
    } finally { setAiBusy(false); }
  }
  async function refreshProfile() {
    await api.post(`/api/datasets/${id}/profile`);
    await loadDetail();
  }
  async function deleteDataset() {
    setAskDel(false);
    await api.del(`/api/datasets/${id}`);
    router.push('/datasets');
  }
  async function newQuery() {
    const r = await api.post<{ id: string }>('/api/queries', {
      name: `Query — ${detail?.dataset.name}`,
      language: 'sql',
      dataset_id: id,
      body: `SELECT * FROM ${detail?.dataset.table_name ?? 'ds_'} LIMIT 100;`,
    });
    router.push(`/queries/${r.id}`);
  }

  if (!detail) return <main className="px-8 py-8"><div className="skeleton h-40" /></main>;
  const { dataset, columns } = detail;

  return (
    <main className="px-8 py-8 max-w-[1400px] mx-auto">
      <Link href="/datasets" className="btn-ghost mb-4"><ArrowLeft className="h-3.5 w-3.5" /> Back to datasets</Link>

      <div className="flex items-start justify-between gap-3 mb-6">
        <div className="min-w-0">
          <h1 className="display text-[26px] font-semibold text-chalk-50 truncate">{dataset.name}</h1>
          <div className="num text-[11.5px] text-chalk-500 mt-1">
            {dataset.slug} · table {dataset.table_name}
          </div>
          {dataset.description && <p className="mt-2 text-[13px] text-chalk-300">{dataset.description}</p>}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={refreshProfile} className="btn-secondary" title="Recompute null/distinct/min/max"><RefreshCcw className="h-3.5 w-3.5" /> Refresh profile</button>
          <button onClick={newQuery} className="btn-cyan"><Code2 className="h-3.5 w-3.5" /> New query</button>
          <button onClick={() => setAskDel(true)} className="btn-danger btn-xs"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3 mb-6">
        <div className="kpi"><div className="kpi-label">Rows</div>      <div className="kpi-value">{fmtNumber(dataset.row_count)}</div></div>
        <div className="kpi"><div className="kpi-label">Columns</div>   <div className="kpi-value">{dataset.col_count}</div></div>
        <div className="kpi"><div className="kpi-label">Volume</div>    <div className="kpi-value">{fmtBytes(dataset.size_bytes)}</div></div>
        <div className="kpi"><div className="kpi-label">Last updated</div><div className="kpi-value text-[15px] mt-2">{relTime(dataset.updated_at)}</div></div>
      </div>

      {/* Tabs */}
      <div className="flex items-center border-b border-rule mb-4 -mt-2">
        {(['preview','schema','insights'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={clsx(
            'px-3 py-2.5 text-[12.5px] transition-colors -mb-px border-b-2',
            tab === t ? 'border-violet-400 text-violet-300' : 'border-transparent text-chalk-400 hover:text-chalk-200'
          )}>
            {t === 'preview' ? 'Preview' : t === 'schema' ? 'Schema' : 'AI insights'}
          </button>
        ))}
      </div>

      {tab === 'preview' && (
        <div>
          <div className="panel mb-3 p-3 flex items-center gap-3">
            <input className="input flex-1" placeholder="Search any text column…"
                   value={search}
                   onChange={(e) => setSearch(e.target.value)}
                   onKeyDown={(e) => { if (e.key === 'Enter') { setPage(1); loadData(1, search); } }} />
            <button className="btn-secondary" onClick={() => { setPage(1); loadData(1, search); }}>Search</button>
          </div>
          {dataPage === null ? <div className="skeleton h-64" /> : (
            <>
              <DataTable
                columns={dataPage.columns}
                rows={dataPage.rows}
                compact
                maxHeight={520}
              />
              <div className="flex items-center justify-between mt-3 text-[12px] text-chalk-400">
                <div className="num">Page {dataPage.page} of {dataPage.totalPages} · {fmtNumber(dataPage.total)} rows total</div>
                <div className="flex items-center gap-2">
                  <button className="btn-ghost btn-xs" disabled={page <= 1}
                          onClick={() => { setPage((p) => p - 1); loadData(page - 1); }}>
                    ← Prev
                  </button>
                  <button className="btn-ghost btn-xs" disabled={page >= dataPage.totalPages}
                          onClick={() => { setPage((p) => p + 1); loadData(page + 1); }}>
                    Next →
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'schema' && (
        <div className="panel overflow-hidden">
          <table className="p-table">
            <thead>
              <tr>
                <th>#</th><th>Name</th><th>Type</th>
                <th className="text-right">Nulls</th><th className="text-right">Distinct</th>
                <th>Min</th><th>Max</th><th>Sample</th>
              </tr>
            </thead>
            <tbody>
              {columns.map((c) => {
                const samples = tryJson<any[]>(c.sample_json) ?? [];
                return (
                  <tr key={c.id}>
                    <td className="num">{c.position + 1}</td>
                    <td className="mono">{c.name}</td>
                    <td><ColumnTypeBadge type={c.type} /></td>
                    <td className="num text-right">{fmtNumber(c.nulls)}</td>
                    <td className="num text-right">{c.distinct_count != null ? fmtNumber(c.distinct_count) : '—'}</td>
                    <td className="mono text-[11.5px] text-chalk-400 truncate max-w-[120px]">{c.min_val ?? '—'}</td>
                    <td className="mono text-[11.5px] text-chalk-400 truncate max-w-[120px]">{c.max_val ?? '—'}</td>
                    <td className="text-[11.5px] text-chalk-400 truncate max-w-[260px]">
                      {samples.length === 0 ? '—' : samples.slice(0, 3).map((s) => String(s)).join(' · ')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'insights' && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <p className="text-[12.5px] text-chalk-400">
              Data quality + AI summary + categorical & numeric findings.
            </p>
            <button onClick={regenInsights} disabled={aiBusy} className="btn-primary">
              <Sparkles className="h-3.5 w-3.5" /> {aiBusy ? 'Generating…' : 'Regenerate'}
            </button>
          </div>
          {insights === null ? <div className="skeleton h-32" /> :
           insights.length === 0 ? (
            <div className="panel p-12 text-center">
              <Sparkles className="mx-auto h-10 w-10 text-chalk-500" />
              <p className="mt-3 text-[13px] text-chalk-400">No insights generated yet — click Regenerate.</p>
            </div>
           ) : (
            <ul className="grid grid-cols-2 gap-3">
              {insights.map((i) => (
                <li key={i.id} className="panel p-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={clsx('pill',
                      i.kind === 'anomaly'      ? 'pill-warn' :
                      i.kind === 'data_quality' ? 'pill-err' :
                      i.kind === 'top_category' ? 'pill-cyan' :
                      i.kind === 'time_trend'   ? 'pill-cyan' : 'pill-violet')}>
                      {i.kind.replace('_', ' ')}
                    </span>
                    <span className="num text-[10.5px] text-chalk-500">score {(i.score * 100).toFixed(0)}%</span>
                  </div>
                  <h3 className="display text-[14.5px] font-semibold text-chalk-50 mt-2">{i.title}</h3>
                  <p className="mt-1.5 text-[12.5px] text-chalk-300 whitespace-pre-wrap">{i.body}</p>
                </li>
              ))}
            </ul>
           )}
        </div>
      )}

      <ConfirmModal
        open={askDel} destructive
        title="Delete dataset"
        message={`This permanently drops the table ${dataset.table_name} and removes ${dataset.row_count.toLocaleString()} rows. Queries bound to this dataset will fail.`}
        confirmLabel="Delete dataset"
        onCancel={() => setAskDel(false)}
        onConfirm={deleteDataset}
      />
    </main>
  );
}
