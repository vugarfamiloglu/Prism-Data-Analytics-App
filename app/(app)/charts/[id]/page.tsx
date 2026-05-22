'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, ArrowUpDown, BarChart2, Eye, EyeOff, Loader2, Play, Save, Trash2,
} from 'lucide-react';
import { api } from '@/lib/client-api';
import PrismChart, { type PrismChartConfig } from '@/components/charts/PrismChart';
import ConfirmModal from '@/components/ConfirmModal';
import { CHART_KIND_LABEL, type ChartKind, type ChartWithJoins, type QueryResult } from '@/lib/types';

const CHART_KINDS: ChartKind[] = [
  'bar','stacked_bar','grouped_bar','line','area','pie','donut','scatter','heatmap','combo','kpi',
];

export default function ChartDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [chart, setChart] = useState<ChartWithJoins | null>(null);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [kind, setKind] = useState<ChartKind>('bar');
  const [config, setConfig] = useState<PrismChartConfig>({});
  const [busy, setBusy] = useState(false);
  const [askDel, setAskDel] = useState(false);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    const c = await api.get<ChartWithJoins>(`/api/charts/${id}`);
    setChart(c);
    setKind(c.kind);
    setConfig(JSON.parse(c.config || '{}'));
    setDirty(false);
    if (c.query_id) {
      setBusy(true);
      try { setResult(await api.post<QueryResult>(`/api/queries/${c.query_id}/run`, {})); }
      finally { setBusy(false); }
    }
  }, [id]);
  useEffect(() => { load().catch(console.error); }, [load]);

  async function rerun() {
    if (!chart?.query_id) return;
    setBusy(true);
    try { setResult(await api.post<QueryResult>(`/api/queries/${chart.query_id}/run`, {})); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!chart) return;
    await api.patch(`/api/charts/${id}`, { kind, config });
    setDirty(false);
    await load();
  }

  async function doDelete() {
    setAskDel(false);
    await api.del(`/api/charts/${id}`);
    router.push('/charts');
  }

  function update<K extends keyof PrismChartConfig>(k: K, v: PrismChartConfig[K]) {
    setConfig((c) => ({ ...c, [k]: v }));
    setDirty(true);
  }

  if (!chart) return <main className="px-8 py-8"><div className="skeleton h-40" /></main>;
  const columns = result?.columns.map((c) => c.name) ?? [];
  // For multi-y selectors. Allow comma-separated free entry too.
  const ySelection = Array.isArray(config.y) ? config.y : config.y ? [config.y] : [];

  return (
    <main className="px-8 py-8 max-w-[1500px] mx-auto">
      <Link href="/charts" className="btn-ghost mb-4"><ArrowLeft className="h-3.5 w-3.5" /> Back to charts</Link>

      <div className="flex items-start justify-between gap-4 mb-6">
        <div className="min-w-0">
          <span className="pill-violet mb-2 inline-block">{CHART_KIND_LABEL[chart.kind]}</span>
          <h1 className="display text-[24px] font-semibold text-chalk-50">{chart.name}</h1>
          {chart.query_id && (
            <Link href={`/queries/${chart.query_id}`} className="text-[12px] text-cyan-300 hover:text-cyan-200">
              ↳ source query · {chart.query_name}
            </Link>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={rerun} className="btn-secondary" disabled={busy || !chart.query_id}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} Re-run
          </button>
          <button onClick={save} className="btn-primary" disabled={!dirty}><Save className="h-3.5 w-3.5" /> Save</button>
          <button onClick={() => setAskDel(true)} className="btn-danger btn-xs"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6">
        <section className="col-span-9">
          <div className="panel p-4">
            {!result || !result.ok ? (
              <div className="grid h-[420px] place-items-center text-[12.5px] text-chalk-500">
                {busy ? 'Running…' : (result?.error ?? 'No data')}
              </div>
            ) : (
              <PrismChart
                kind={kind}
                columns={columns}
                rows={result.rows}
                config={config}
                height={440}
                width={920}
                onPointClick={(e) =>
                  // For the standalone chart page we just log; only dashboards cross-filter.
                  console.debug('chart click:', e)}
              />
            )}
          </div>
        </section>

        <aside className="col-span-3 space-y-3">
          {/* Type */}
          <div className="panel p-4 space-y-3">
            <div>
              <label className="label flex items-center gap-1.5"><BarChart2 className="h-3 w-3" /> Type</label>
              <select className="input" value={kind} onChange={(e) => { setKind(e.target.value as ChartKind); setDirty(true); }}>
                {CHART_KINDS.map((k) => <option key={k} value={k}>{CHART_KIND_LABEL[k]}</option>)}
              </select>
              <p className="help">{HINT[kind]}</p>
            </div>

            <div>
              <label className="label">X / category</label>
              <select className="input" value={config.x ?? ''} onChange={(e) => update('x', e.target.value || undefined)}>
                <option value="">(first column)</option>
                {columns.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            {/* Y axis — multi select for the variants that use it */}
            <div>
              <label className="label">Y / measure(s)</label>
              {(kind === 'pie' || kind === 'donut' || kind === 'kpi' || kind === 'scatter') ? (
                <select
                  className="input"
                  value={typeof config.y === 'string' ? config.y : (ySelection[0] ?? '')}
                  onChange={(e) => update('y', e.target.value || undefined)}>
                  <option value="">(auto)</option>
                  {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {columns.map((c) => {
                    const on = ySelection.includes(c);
                    return (
                      <button key={c} type="button"
                        onClick={() => {
                          const next = on ? ySelection.filter((y) => y !== c) : [...ySelection, c];
                          update('y', next.length === 0 ? undefined : (next.length === 1 ? next[0] : next));
                        }}
                        className={
                          'rounded-md border px-2 py-1 text-[11px] mono text-left truncate transition-colors ' +
                          (on
                            ? 'border-violet-400 bg-violet-500/15 text-violet-200'
                            : 'border-ink-600 bg-ink-900 text-chalk-300 hover:border-violet-400')
                        }>
                        {c}
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="help">
                Multi-select for bar / line / area / stacked / grouped / combo.
              </p>
            </div>

            <div>
              <label className="label">Title</label>
              <input className="input" value={config.title ?? ''} onChange={(e) => update('title', e.target.value)} />
            </div>
          </div>

          {/* Display options */}
          <div className="panel p-4 space-y-3">
            <div className="section-title">Display</div>

            <label className="flex items-center justify-between cursor-pointer">
              <span className="flex items-center gap-2 text-[12.5px] text-chalk-200">
                {config.data_labels ? <Eye className="h-3.5 w-3.5 text-violet-300" /> : <EyeOff className="h-3.5 w-3.5 text-chalk-500" />}
                Data labels
              </span>
              <input
                type="checkbox"
                checked={!!config.data_labels}
                onChange={(e) => update('data_labels', e.target.checked)}
                className="accent-violet-500"
              />
            </label>

            <div>
              <label className="label flex items-center gap-1.5"><ArrowUpDown className="h-3 w-3" /> Sort by total</label>
              <div className="flex gap-1">
                {([null, 'desc', 'asc'] as const).map((s) => (
                  <button key={s ?? 'off'} type="button"
                    onClick={() => update('sort', s)}
                    className={
                      'flex-1 rounded-md border px-2 py-1 text-[11px] transition-colors ' +
                      ((config.sort ?? null) === s
                        ? 'border-violet-400 bg-violet-500/15 text-violet-200'
                        : 'border-ink-600 bg-ink-900 text-chalk-300 hover:border-violet-400')
                    }>
                    {s == null ? 'Off' : s === 'desc' ? 'Highest first' : 'Lowest first'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="label">Color offset</label>
              <input className="input num" type="number" min={0} max={11} step={1}
                     value={config.color_offset ?? 0}
                     onChange={(e) => update('color_offset', parseInt(e.target.value, 10) || 0)} />
              <p className="help">Shift the palette so a chart picks a different leading color.</p>
            </div>
          </div>

          <div className="panel p-3 text-[11px] text-chalk-500 leading-relaxed">
            <strong className="text-chalk-300 block mb-1">Tip</strong>
            Hover any point to see exact values. Click a bar or slice on a dashboard
            to cross-filter every other chart on the page.
          </div>
        </aside>
      </div>

      <ConfirmModal
        open={askDel} destructive
        title="Delete chart"
        message="This removes the chart. The underlying query is kept."
        confirmLabel="Delete chart"
        onCancel={() => setAskDel(false)}
        onConfirm={doDelete}
      />
    </main>
  );
}

const HINT: Record<ChartKind, string> = {
  bar:         'Categorical x, numeric y (one or many series side-by-side).',
  stacked_bar: 'Categorical x, multiple y stacked into a single column.',
  grouped_bar: 'Categorical x, multiple y as separate side-by-side groups.',
  line:        'Time or ordered x, one or more numeric y series.',
  area:        'Line + filled area under the curve.',
  pie:         'Categorical labels, one numeric value (share of whole).',
  donut:       'Pie + a hole with the total in the center.',
  scatter:     'Two numerics — one point per row.',
  heatmap:     'Matrix of values; one row per category, one column per measure.',
  combo:       'First Y as bar, additional Y series as lines on top.',
  kpi:         'Single big number — the first value from your query.',
};
