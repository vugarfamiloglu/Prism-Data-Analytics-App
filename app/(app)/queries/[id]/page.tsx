'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import clsx from 'clsx';
import {
  ArrowLeft, BarChart3, Download, Loader2, Play, Save, Sparkles, Trash2, Wand2,
} from 'lucide-react';
import { api } from '@/lib/client-api';
import CodeEditor from '@/components/CodeEditor';
import DataTable from '@/components/DataTable';
import ConfirmModal from '@/components/ConfirmModal';
import Modal from '@/components/Modal';
import PrismChart from '@/components/charts/PrismChart';
import { fmtDuration, fmtNumber } from '@/lib/format';
import type { ChartKind, QueryResult, QueryWithJoins } from '@/lib/types';

const CHART_KINDS: ChartKind[] = ['bar', 'line', 'pie', 'scatter', 'heatmap', 'kpi'];

export default function QueryEditor() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [query, setQuery] = useState<QueryWithJoins | null>(null);
  const [body, setBody]   = useState('');
  const [dirty, setDirty] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [view, setView]   = useState<'table' | 'chart'>('table');
  const [chartKind, setChartKind] = useState<ChartKind>('bar');
  const [askDel, setAskDel] = useState(false);
  const [askAI, setAskAI]   = useState(false);
  const [askSave, setAskSave] = useState(false);

  const load = useCallback(async () => {
    const q = await api.get<QueryWithJoins>(`/api/queries/${id}`);
    setQuery(q);
    setBody(q.body);
    setDirty(false);
  }, [id]);
  useEffect(() => { load().catch(console.error); }, [load]);

  async function run() {
    if (!query) return;
    setRunning(true);
    try {
      const r = await api.post<QueryResult>(`/api/queries/${id}/run`, { body, language: query.language });
      setResult(r);
    } catch (e: any) {
      setResult({ ok: false, columns: [], rows: [], truncated: false, duration_ms: 0, error: e.message });
    } finally { setRunning(false); }
  }

  async function save() {
    if (!query) return;
    await api.patch(`/api/queries/${id}`, { body });
    setDirty(false);
    await load();
  }

  async function doDelete() {
    setAskDel(false);
    await api.del(`/api/queries/${id}`);
    router.push('/queries');
  }

  async function saveAsChart(name: string) {
    if (!query) return;
    const config: any = {};
    if (result?.columns?.length) {
      config.x = result.columns[0].name;
      config.y = result.columns.slice(1).find((c) => c.type === 'integer' || c.type === 'real')?.name
              ?? result.columns[1]?.name;
    }
    const r = await api.post<{ id: string }>('/api/charts', {
      name, query_id: query.id, kind: chartKind, config,
    });
    router.push(`/charts/${r.id}`);
  }

  if (!query) return <main className="px-8 py-8"><div className="skeleton h-64" /></main>;

  return (
    <main className="flex h-screen flex-col">
      {/* Header */}
      <header className="flex items-center gap-3 border-b border-rule bg-ink-950/70 backdrop-blur px-6 py-3 shrink-0">
        <Link href="/queries" className="btn-ghost btn-xs"><ArrowLeft className="h-3.5 w-3.5" /> Back</Link>
        <div className="min-w-0 flex items-center gap-2">
          <span className={query.language === 'sql' ? 'pill-violet' : 'pill-cyan'}>{query.language}</span>
          <h1 className="display text-[15px] font-semibold text-chalk-50 truncate">{query.name}</h1>
          {dirty && <span className="text-[10.5px] text-warn">● unsaved</span>}
          {query.dataset_name && <span className="text-[11.5px] text-chalk-500 truncate">· {query.dataset_name}</span>}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {query.dataset_id && (
            <button onClick={() => setAskAI(true)} className="btn-secondary btn-xs"><Wand2 className="h-3.5 w-3.5" /> Ask AI</button>
          )}
          <button onClick={save} className="btn-secondary btn-xs" disabled={!dirty}><Save className="h-3.5 w-3.5" /> Save</button>
          <button onClick={run} className="btn-primary btn-xs" disabled={running}>
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Run
          </button>
          <a href={`/api/queries/${query.id}/export?format=csv`} className="btn-ghost btn-xs"><Download className="h-3.5 w-3.5" /> CSV</a>
          <button onClick={() => setAskDel(true)} className="btn-ghost btn-xs text-err hover:text-err"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      </header>

      {/* Editor + results — split */}
      <div className="flex-1 grid grid-cols-2 gap-0 overflow-hidden">
        <div className="border-r border-rule overflow-hidden">
          <CodeEditor
            language={query.language === 'sql' ? 'sql' : 'python'}
            value={body}
            onChange={(v) => { setBody(v); setDirty(v !== query.body); }}
            onRun={run}
          />
        </div>

        <div className="flex flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-rule px-4 py-2.5 shrink-0 bg-ink-950/50">
            <div className="flex items-center gap-2 text-[12px] text-chalk-400">
              <span className="section-title">Results</span>
              {result && (
                <>
                  <span className="num">· {fmtDuration(result.duration_ms)}</span>
                  {result.ok && <span className="num">· {fmtNumber(result.rows.length)} rows{result.truncated ? ' (truncated)' : ''}</span>}
                </>
              )}
            </div>
            <div className="flex items-center gap-1">
              {(['table','chart'] as const).map((v) => (
                <button key={v} onClick={() => setView(v)}
                  className={clsx('btn-ghost btn-xs', view === v && 'bg-ink-700 text-chalk-100')}>
                  {v === 'table' ? 'Table' : 'Chart'}
                </button>
              ))}
              {view === 'chart' && (
                <select className="input num text-[11.5px] py-1 ml-2 max-w-[100px]"
                        value={chartKind} onChange={(e) => setChartKind(e.target.value as ChartKind)}>
                  {CHART_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              )}
              {view === 'chart' && result?.ok && (
                <button onClick={() => setAskSave(true)} className="btn-cyan btn-xs ml-2">
                  <BarChart3 className="h-3.5 w-3.5" /> Save as chart
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-auto p-4 bg-ink-900">
            {result === null ? (
              <div className="grid h-full place-items-center text-[12.5px] text-chalk-500">
                Press <span className="mono mx-1 px-1.5 rounded bg-ink-800 border border-rule">Ctrl/⌘+Enter</span> to run.
              </div>
            ) : !result.ok ? (
              <div className="panel border-err/40 p-4">
                <div className="text-[11px] uppercase tracking-wider text-err">Error</div>
                <pre className="mt-2 mono text-[12.5px] text-chalk-200 whitespace-pre-wrap">{result.error}</pre>
              </div>
            ) : view === 'table' ? (
              <DataTable columns={result.columns} rows={result.rows} compact />
            ) : (
              <div className="panel-flat p-4">
                <PrismChart kind={chartKind} columns={result.columns.map((c) => c.name)} rows={result.rows} config={{}} height={360} />
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        open={askDel} destructive
        title="Delete query"
        message="The query and its run history will be permanently removed."
        confirmLabel="Delete query"
        onCancel={() => setAskDel(false)}
        onConfirm={doDelete}
      />

      <AIQueryModal open={askAI} datasetId={query.dataset_id} onClose={() => setAskAI(false)}
        onApply={(sql) => { setBody(sql); setDirty(sql !== query.body); setAskAI(false); }} />

      <SaveChartModal open={askSave} defaultName={`Chart — ${query.name}`}
        onClose={() => setAskSave(false)} onSave={saveAsChart} />
    </main>
  );
}

function AIQueryModal({ open, datasetId, onClose, onApply }: { open: boolean; datasetId: string | null; onClose: () => void; onApply: (sql: string) => void }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ sql: string; explanation: string; model: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setQ(''); setOut(null); setErr(null); } }, [open]);

  async function go() {
    if (!datasetId || !q.trim()) return;
    setBusy(true); setErr(null); setOut(null);
    try {
      const r = await api.post<{ sql: string; explanation: string; model: string }>('/api/ai/sql', { dataset_id: datasetId, question: q });
      setOut(r);
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title="Ask AI — natural language → SQL" size="lg">
      <p className="text-[12.5px] text-chalk-400 mb-3">
        Describe what you want and we'll generate SQL bound to this dataset's schema.
      </p>
      <textarea className="input min-h-[100px]" autoFocus
                placeholder="e.g. Show the top 10 countries by revenue last month"
                value={q} onChange={(e) => setQ(e.target.value)} disabled={busy} />
      {err && <div className="mt-3 rounded-md border border-err/40 bg-err/10 px-3 py-2 text-[12.5px] text-err">{err}</div>}
      {out && (
        <div className="mt-3 panel-flat p-3">
          <div className="num text-[10.5px] text-chalk-500 mb-1.5">{out.model}</div>
          <pre className="mono text-[12.5px] text-chalk-100 whitespace-pre-wrap">{out.sql}</pre>
          {out.explanation && <p className="text-[11.5px] text-chalk-400 mt-2">{out.explanation}</p>}
        </div>
      )}
      <div className="flex justify-end gap-2 mt-4">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        {out
          ? <button className="btn-primary" onClick={() => onApply(out.sql)}><Sparkles className="h-3.5 w-3.5" /> Use this SQL</button>
          : <button className="btn-primary" onClick={go} disabled={busy || !q.trim()}>{busy ? 'Generating…' : 'Generate'}</button>}
      </div>
    </Modal>
  );
}

function SaveChartModal({ open, defaultName, onClose, onSave }: { open: boolean; defaultName: string; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(defaultName);
  useEffect(() => { if (open) setName(defaultName); }, [open, defaultName]);
  return (
    <Modal open={open} onClose={onClose} title="Save as chart" size="sm">
      <label className="label">Chart name</label>
      <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <div className="flex justify-end gap-2 mt-4">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-cyan" disabled={!name.trim()} onClick={() => onSave(name.trim())}>Save chart</button>
      </div>
    </Modal>
  );
}
