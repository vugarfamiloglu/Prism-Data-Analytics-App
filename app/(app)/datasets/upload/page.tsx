'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, FileSpreadsheet, Upload } from 'lucide-react';
import { uploadFile } from '@/lib/client-api';
import { fmtBytes } from '@/lib/format';

export default function UploadDataset() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr]   = useState<string | null>(null);

  function onSelect(f: File | null) {
    setErr(null);
    if (!f) return;
    if (!/\.(csv|txt|tsv)$/i.test(f.name)) { setErr('Pick a .csv / .tsv / .txt file.'); return; }
    setFile(f);
    if (!name) setName(f.name.replace(/\.[^.]+$/, ''));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true); setErr(null);
    try {
      const r = await uploadFile<{ id: string }>('/api/datasets/upload', file, { name });
      router.push(`/datasets/${r.id}`);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  }

  return (
    <main className="px-8 py-8 max-w-2xl mx-auto">
      <Link href="/datasets" className="btn-ghost mb-4"><ArrowLeft className="h-3.5 w-3.5" /> Back to datasets</Link>

      <h1 className="page-title mb-1">Upload a dataset</h1>
      <p className="page-subtitle mb-6">CSV, TSV, or plain-text. Up to 50 MB. We'll infer column types automatically.</p>

      <form onSubmit={submit} className="panel p-6 space-y-4">
        {/* Drag + drop zone */}
        <label
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); onSelect(e.dataTransfer.files[0] ?? null); }}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 cursor-pointer transition-colors ${
            drag ? 'border-violet-400 bg-violet-500/5' : 'border-ink-600 hover:border-violet-400/60'
          }`}
        >
          <input type="file" accept=".csv,.tsv,.txt" className="sr-only"
                 onChange={(e) => onSelect(e.target.files?.[0] ?? null)} />
          <FileSpreadsheet className="h-8 w-8 text-chalk-400 mb-2" />
          {file ? (
            <div className="text-center">
              <div className="text-[13.5px] text-chalk-100">{file.name}</div>
              <div className="text-[11.5px] text-chalk-500 num">{fmtBytes(file.size)}</div>
            </div>
          ) : (
            <>
              <div className="text-[13.5px] text-chalk-200">Drop a CSV here, or click to pick one</div>
              <div className="text-[11.5px] text-chalk-500 mt-1">Max 50 MB</div>
            </>
          )}
        </label>

        <div>
          <label className="label">Dataset name</label>
          <input className="input" placeholder="Sales — Q1 2026"
                 value={name} onChange={(e) => setName(e.target.value)} />
        </div>

        {err && <div className="rounded-md border border-err/40 bg-err/10 px-3 py-2 text-[12.5px] text-err">{err}</div>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Link href="/datasets" className="btn-secondary">Cancel</Link>
          <button type="submit" className="btn-primary" disabled={!file || !name.trim() || busy}>
            <Upload className="h-3.5 w-3.5" /> {busy ? 'Uploading…' : 'Upload + ingest'}
          </button>
        </div>
      </form>
    </main>
  );
}
