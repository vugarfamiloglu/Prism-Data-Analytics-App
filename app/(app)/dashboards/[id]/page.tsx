'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Filter, Plus, Trash2, X } from 'lucide-react';
import { api } from '@/lib/client-api';
import PrismChart, { type ChartClickEvent } from '@/components/charts/PrismChart';
import Modal from '@/components/Modal';
import ConfirmModal from '@/components/ConfirmModal';
import type { ChartWithJoins, Dashboard, QueryResult } from '@/lib/types';

interface Detail { dashboard: Dashboard; charts: ChartWithJoins[]; }

/**
 * Dashboard detail page — with cross-filter.
 *
 * Click any bar, slice, or point to set an active filter
 * { column, value }. All other charts on the dashboard re-run with that
 * predicate appended to their SQL via a WHERE wrapper. Clicking again
 * clears the filter. Clicking the same point twice toggles.
 */
export default function DashboardDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [resultsByChart, setResults] = useState<Record<string, QueryResult>>({});
  const [showAdd, setShowAdd] = useState(false);
  const [askDel, setAskDel] = useState(false);
  const [allCharts, setAllCharts] = useState<ChartWithJoins[]>([]);
  /** Active cross-filter — { column, value } or null. */
  const [filter, setFilter] = useState<{ column: string; value: any; sourceChartId: string } | null>(null);
  /** Per-chart loading state during cross-filter re-run. */
  const [loadingIds, setLoadingIds] = useState<Set<string>>(new Set());

  const loadCharts = useCallback(async (charts: ChartWithJoins[], appliedFilter: typeof filter, exceptId?: string) => {
    const ids = new Set(charts.map((c) => c.id).filter((id) => id !== exceptId));
    setLoadingIds(ids);
    const results: Record<string, QueryResult> = {};
    await Promise.all(charts.map(async (c) => {
      if (!c.query_id) return;
      try {
        results[c.id] = await api.post<QueryResult>(`/api/queries/${c.query_id}/run`, {
          // Apply cross-filter — server wraps the SQL with our WHERE predicate.
          ...(appliedFilter && c.id !== appliedFilter.sourceChartId ? { filter: { column: appliedFilter.column, value: appliedFilter.value } } : {}),
        });
      } catch { /* ignore */ }
    }));
    setResults(results);
    setLoadingIds(new Set());
  }, []);

  const load = useCallback(async () => {
    const d = await api.get<Detail>(`/api/dashboards/${id}`);
    setDetail(d);
    await loadCharts(d.charts, filter);
  }, [id, filter, loadCharts]);

  useEffect(() => { load().catch(console.error); }, [id]);              // initial
  useEffect(() => { api.get<ChartWithJoins[]>('/api/charts').then(setAllCharts).catch(() => {}); }, []);
  // Re-run only the affected charts when the cross-filter changes.
  useEffect(() => { if (detail) loadCharts(detail.charts, filter, filter?.sourceChartId); }, [filter]);

  async function onChartClick(chartId: string, e: ChartClickEvent) {
    if (e.xColumn == null) return;
    // Toggle: if user clicked the same point, clear the filter.
    if (filter && filter.column === e.xColumn && filter.value === e.xValue && filter.sourceChartId === chartId) {
      setFilter(null);
    } else {
      setFilter({ column: String(e.xColumn), value: e.xValue, sourceChartId: chartId });
    }
  }
  function clearFilter() { setFilter(null); }

  async function addChart(chartId: string) {
    if (!detail) return;
    const layout = JSON.parse(detail.dashboard.layout || '[]');
    if (layout.some((l: any) => l.chart_id === chartId)) { setShowAdd(false); return; }
    layout.push({ chart_id: chartId, w: 6, h: 4 });
    await api.patch(`/api/dashboards/${id}`, { layout });
    setShowAdd(false);
    await load();
  }
  async function removeChart(chartId: string) {
    if (!detail) return;
    const layout = JSON.parse(detail.dashboard.layout || '[]').filter((l: any) => l.chart_id !== chartId);
    await api.patch(`/api/dashboards/${id}`, { layout });
    await load();
  }
  async function doDelete() {
    setAskDel(false);
    await api.del(`/api/dashboards/${id}`);
    router.push('/dashboards');
  }

  if (!detail) return <main className="px-8 py-8"><div className="skeleton h-40" /></main>;

  return (
    <main className="px-8 py-8 max-w-[1400px] mx-auto">
      <Link href="/dashboards" className="btn-ghost mb-4"><ArrowLeft className="h-3.5 w-3.5" /> Back</Link>

      <div className="flex items-start justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h1 className="page-title">{detail.dashboard.name}</h1>
          {detail.dashboard.description && <p className="page-subtitle">{detail.dashboard.description}</p>}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowAdd(true)} className="btn-primary"><Plus className="h-4 w-4" /> Add chart</button>
          <button onClick={() => setAskDel(true)} className="btn-danger btn-xs"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      </div>

      {/* Active cross-filter pill */}
      {filter && (
        <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-violet-500/15 ring-1 ring-violet-500/40 px-3 py-1.5 text-[12px] text-violet-200">
          <Filter className="h-3 w-3" />
          <span>cross-filter:</span>
          <span className="num text-violet-100">{filter.column} = {String(filter.value)}</span>
          <button onClick={clearFilter} className="text-violet-300 hover:text-violet-100 ml-1"><X className="h-3 w-3" /></button>
        </div>
      )}

      {detail.charts.length === 0 ? (
        <div className="panel p-12 text-center">
          <p className="text-[13px] text-chalk-400">Empty dashboard — add a chart to begin.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {detail.charts.map((c) => {
            const res = resultsByChart[c.id];
            const cfg = JSON.parse(c.config || '{}');
            const loading = loadingIds.has(c.id);
            const sourceOfFilter = filter?.sourceChartId === c.id;
            return (
              <article key={c.id} className={
                'panel p-4 transition-all ' +
                (sourceOfFilter ? 'ring-2 ring-violet-400/50' : '')
              }>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="pill-violet">{c.kind.replace('_', ' ')}</span>
                    <Link href={`/charts/${c.id}`} className="display text-[14px] font-semibold text-chalk-50 hover:text-violet-300 truncate">{c.name}</Link>
                    {sourceOfFilter && <span className="pill-cyan text-[10px]">filter source</span>}
                  </div>
                  <button onClick={() => removeChart(c.id)} className="btn-ghost btn-xs" title="Remove from dashboard">
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
                {loading ? (
                  <div className="grid h-[280px] place-items-center text-[12.5px] text-chalk-500">
                    <div className="skeleton h-full w-full" />
                  </div>
                ) : !res?.ok ? (
                  <div className="grid h-[280px] place-items-center text-[12.5px] text-chalk-500">{res?.error ?? 'loading…'}</div>
                ) : (
                  <PrismChart
                    kind={c.kind}
                    columns={res.columns.map((x) => x.name)}
                    rows={res.rows}
                    config={cfg}
                    height={300}
                    width={620}
                    onPointClick={(e) => onChartClick(c.id, e)}
                    activeFilter={filter ? { column: filter.column, value: filter.value } : null}
                  />
                )}
              </article>
            );
          })}
        </div>
      )}

      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add a chart" size="md">
        {allCharts.length === 0 ? (
          <p className="text-[12.5px] text-chalk-400">No charts in this workspace yet.</p>
        ) : (
          <ul className="divide-y divide-rule max-h-[400px] overflow-y-auto">
            {allCharts.map((c) => (
              <li key={c.id}>
                <button onClick={() => addChart(c.id)} className="w-full flex items-center justify-between px-3 py-2 hover:bg-ink-700/60 text-left">
                  <span className="display text-[13.5px] text-chalk-100">{c.name}</span>
                  <span className="pill-violet">{c.kind.replace('_', ' ')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      <ConfirmModal open={askDel} destructive title="Delete dashboard"
        message="This removes the dashboard. Underlying charts and queries are kept."
        confirmLabel="Delete dashboard"
        onCancel={() => setAskDel(false)} onConfirm={doDelete} />
    </main>
  );
}
