'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import clsx from 'clsx';
import { ArrowLeft, FileText, Loader2, Play, Plus, Save, Trash2 } from 'lucide-react';
import { api } from '@/lib/client-api';
import CodeEditor from '@/components/CodeEditor';
import DataTable from '@/components/DataTable';
import { datasetTable } from '@/lib/types-helpers';
import type { Notebook, NotebookCell, NotebookCellKind, QueryResult } from '@/lib/types';

interface Detail { notebook: Notebook; cells: NotebookCell[]; }

interface LocalCell extends NotebookCell { running?: boolean; parsedOutput?: QueryResult | null; }

export default function NotebookDetail() {
  const { id } = useParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [cells,  setCells]  = useState<LocalCell[]>([]);
  const [name,   setName]   = useState('');
  const [busy,   setBusy]   = useState(false);

  const load = useCallback(async () => {
    const d = await api.get<Detail>(`/api/notebooks/${id}`);
    setDetail(d);
    setName(d.notebook.name);
    setCells(d.cells.map((c) => ({ ...c, parsedOutput: tryParse(c.output) })));
  }, [id]);
  useEffect(() => { load().catch(console.error); }, [load]);

  function tryParse(s: string | null): QueryResult | null {
    if (!s) return null;
    try { return JSON.parse(s); } catch { return null; }
  }

  function addCell(kind: NotebookCellKind) {
    setCells([...cells, {
      id: 'tmp_' + Math.random().toString(36).slice(2, 10),
      notebook_id: id, position: cells.length,
      kind,
      body: kind === 'markdown' ? '## New section\n\nMarkdown here.' :
            kind === 'sql' ? '-- New query\nSELECT 1 AS hello;' :
            kind === 'python' ? 'df.head(20)' : '',
      output: null, parsedOutput: null,
    }]);
  }
  function setCell(idx: number, patch: Partial<LocalCell>) {
    setCells((cur) => cur.map((c, i) => i === idx ? { ...c, ...patch } : c));
  }
  function removeCell(idx: number) {
    setCells((cur) => cur.filter((_, i) => i !== idx));
  }

  async function runCell(idx: number) {
    const cell = cells[idx];
    if (!cell || (cell.kind !== 'sql' && cell.kind !== 'python')) return;
    setCell(idx, { running: true });
    // Use the workspace's "scratch" query — we POST run with an ad-hoc body.
    // For convenience here, we create+destroy a temp query if there's no dataset binding.
    // Simpler: hit the SQL runner directly by creating a query if needed.
    const datasetId = detail?.notebook.dataset_id ?? null;

    // Create a transient query so we can hit /api/queries/:id/run.
    try {
      const tmp = await api.post<{ id: string }>('/api/queries', {
        name: '(notebook)', language: cell.kind, dataset_id: datasetId, body: cell.body,
      });
      const result = await api.post<QueryResult>(`/api/queries/${tmp.id}/run`, { body: cell.body, language: cell.kind });
      // Persist the result on the cell so it survives page reload.
      setCell(idx, { running: false, parsedOutput: result, output: JSON.stringify(result) });
      // Clean up the transient query — best-effort.
      api.del(`/api/queries/${tmp.id}`).catch(() => {});
    } catch (e: any) {
      setCell(idx, { running: false, parsedOutput: { ok: false, columns: [], rows: [], truncated: false, duration_ms: 0, error: e.message }, output: null });
    }
  }

  async function saveAll() {
    setBusy(true);
    try {
      await api.patch(`/api/notebooks/${id}`, {
        name,
        cells: cells.map((c, i) => ({ id: c.id.startsWith('tmp_') ? undefined : c.id, kind: c.kind, body: c.body, output: c.output, position: i })),
      });
      await load();
    } finally { setBusy(false); }
  }

  if (!detail) return <main className="px-8 py-8"><div className="skeleton h-64" /></main>;

  return (
    <main className="px-8 py-6 max-w-[1100px] mx-auto">
      <Link href="/notebooks" className="btn-ghost mb-3"><ArrowLeft className="h-3.5 w-3.5" /> Back to notebooks</Link>

      <div className="flex items-center gap-3 mb-6">
        <input className="display text-[24px] font-semibold text-chalk-50 bg-transparent border-0 outline-none flex-1 min-w-0"
               value={name} onChange={(e) => setName(e.target.value)} />
        <button onClick={saveAll} disabled={busy} className="btn-primary"><Save className="h-3.5 w-3.5" /> {busy ? 'Saving…' : 'Save'}</button>
      </div>

      <ol className="space-y-4">
        {cells.map((c, i) => (
          <li key={c.id} className="panel">
            <div className="flex items-center justify-between border-b border-rule px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="num text-[10.5px] text-chalk-500">[{i + 1}]</span>
                <select className="input num text-[11.5px] py-1 max-w-[110px]" value={c.kind}
                        onChange={(e) => setCell(i, { kind: e.target.value as NotebookCellKind })}>
                  <option value="sql">SQL</option>
                  <option value="python">Python-ish</option>
                  <option value="markdown">Markdown</option>
                </select>
              </div>
              <div className="flex items-center gap-1">
                {(c.kind === 'sql' || c.kind === 'python') && (
                  <button onClick={() => runCell(i)} className="btn-ghost btn-xs" disabled={c.running}>
                    {c.running ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />} Run
                  </button>
                )}
                <button onClick={() => removeCell(i)} className="btn-ghost btn-xs text-err"><Trash2 className="h-3 w-3" /></button>
              </div>
            </div>

            {c.kind === 'markdown' ? (
              <div className="grid grid-cols-2 divide-x divide-rule">
                <textarea className="bg-ink-900 mono text-[13px] text-chalk-100 px-3 py-3 min-h-[120px] outline-none resize-none"
                          value={c.body} onChange={(e) => setCell(i, { body: e.target.value })} />
                <div className="p-3 text-[13px] text-chalk-200 leading-relaxed">
                  <RenderMarkdown text={c.body} />
                </div>
              </div>
            ) : (
              <>
                <div className="h-[180px]">
                  <CodeEditor
                    language={c.kind === 'sql' ? 'sql' : 'python'}
                    value={c.body}
                    onChange={(v) => setCell(i, { body: v })}
                    onRun={() => runCell(i)}
                  />
                </div>
                {c.parsedOutput && (
                  <div className="border-t border-rule p-3 bg-ink-900/60">
                    {c.parsedOutput.ok ? (
                      <DataTable columns={c.parsedOutput.columns} rows={c.parsedOutput.rows} compact maxHeight={260} />
                    ) : (
                      <div className="text-[12px] text-err mono whitespace-pre-wrap">{c.parsedOutput.error}</div>
                    )}
                  </div>
                )}
              </>
            )}
          </li>
        ))}
      </ol>

      <div className="mt-4 flex items-center gap-2">
        <span className="text-[11.5px] text-chalk-500 mr-1">Add cell:</span>
        <button onClick={() => addCell('sql')} className="btn-secondary btn-xs">+ SQL</button>
        <button onClick={() => addCell('python')} className="btn-secondary btn-xs">+ Python-ish</button>
        <button onClick={() => addCell('markdown')} className="btn-secondary btn-xs"><FileText className="h-3.5 w-3.5" /> Markdown</button>
      </div>
    </main>
  );
}

/** A tiny markdown renderer — enough for ## headings, **bold**, _italic_, lists. */
function RenderMarkdown({ text }: { text: string }) {
  const html = text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/^### (.+)$/gm, '<h3 class="display text-[15px] font-semibold text-chalk-50 mt-3">$1</h3>')
    .replace(/^## (.+)$/gm,  '<h2 class="display text-[17px] font-semibold text-chalk-50 mt-3">$1</h2>')
    .replace(/^# (.+)$/gm,   '<h1 class="display text-[20px] font-semibold text-chalk-50 mt-3">$1</h1>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/_([^_]+)_/g, '<em class="text-chalk-300">$1</em>')
    .replace(/`([^`]+)`/g, '<code class="mono bg-ink-800 px-1 py-0.5 rounded">$1</code>')
    .replace(/^- (.+)$/gm, '<li class="ml-4 list-disc">$1</li>')
    .replace(/\n\n/g, '<br/><br/>');
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
