'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, BarChart3, Code2, Database, NotebookPen, Plus, Sparkles, Upload } from 'lucide-react';
import { api } from '@/lib/client-api';
import { fmtBytes, fmtNumber, relTime } from '@/lib/format';
import type {
  ChartWithJoins, DatasetWithJoins, Notebook, QueryWithJoins, User,
} from '@/lib/types';

export default function Home() {
  const [me, setMe]             = useState<User | null>(null);
  const [datasets, setDatasets] = useState<DatasetWithJoins[] | null>(null);
  const [queries,  setQueries]  = useState<QueryWithJoins[] | null>(null);
  const [charts,   setCharts]   = useState<ChartWithJoins[] | null>(null);
  const [notebooks, setNotebooks] = useState<Notebook[] | null>(null);

  useEffect(() => {
    api.get<{ user: User | null }>('/api/auth/me').then((r) => setMe(r.user)).catch(() => {});
    api.get<DatasetWithJoins[]>('/api/datasets').then(setDatasets).catch(() => {});
    api.get<QueryWithJoins[]>('/api/queries').then(setQueries).catch(() => {});
    api.get<ChartWithJoins[]>('/api/charts').then(setCharts).catch(() => {});
    api.get<Notebook[]>('/api/notebooks').then(setNotebooks).catch(() => {});
  }, []);

  const kpis = useMemo(() => {
    if (!datasets || !queries || !charts) return null;
    const totalRows = datasets.reduce((a, d) => a + d.row_count, 0);
    const totalSize = datasets.reduce((a, d) => a + d.size_bytes, 0);
    return { datasets: datasets.length, queries: queries.length, charts: charts.length,
             totalRows, totalSize };
  }, [datasets, queries, charts]);

  return (
    <main className="px-8 py-8 max-w-[1500px] mx-auto">
      <div className="flex items-end justify-between mb-7">
        <div>
          <div className="text-[12px] text-chalk-500">Welcome back{me ? `, ${me.name.split(' ')[0]}` : ''}</div>
          <h1 className="page-title mt-1">
            <span className="gradient-text">Prism</span> · code + dashboard data analytics
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/datasets/upload" className="btn-primary"><Upload className="h-4 w-4" /> Upload data</Link>
          <Link href="/queries/new" className="btn-secondary"><Code2 className="h-4 w-4" /> New query</Link>
        </div>
      </div>

      <div className="grid grid-cols-5 gap-3 mb-8">
        <KPI label="Datasets"      value={kpis?.datasets ?? '—'}      icon={<Database className="h-3.5 w-3.5" />} href="/datasets" />
        <KPI label="Total rows"    value={kpis ? fmtNumber(kpis.totalRows) : '—'} icon={<Sparkles className="h-3.5 w-3.5" />} />
        <KPI label="Total volume"  value={kpis ? fmtBytes(kpis.totalSize) : '—'}  icon={<Sparkles className="h-3.5 w-3.5" />} />
        <KPI label="Saved queries" value={kpis?.queries ?? '—'}        icon={<Code2 className="h-3.5 w-3.5" />} href="/queries" />
        <KPI label="Charts"        value={kpis?.charts ?? '—'}         icon={<BarChart3 className="h-3.5 w-3.5" />} href="/charts" />
      </div>

      <div className="grid grid-cols-12 gap-6">
        <section className="col-span-7">
          <Section title="Datasets" href="/datasets" addHref="/datasets/upload" />
          <div className="panel p-2">
            {datasets === null
              ? <SkeletonRows count={3} h={16} />
              : datasets.length === 0
                ? <Empty msg="No datasets yet. Upload your first CSV." cta={<Link href="/datasets/upload" className="btn-primary"><Upload className="h-4 w-4" /> Upload</Link>} />
                : (
                  <ul className="divide-y divide-rule">
                    {datasets.slice(0, 6).map((d) => (
                      <li key={d.id} className="px-3 py-3">
                        <Link href={`/datasets/${d.id}`} className="block group">
                          <div className="flex items-center gap-2">
                            <Database className="h-3.5 w-3.5 text-violet-300" />
                            <span className="display text-[14.5px] font-semibold text-chalk-50 group-hover:text-violet-300 truncate">
                              {d.name}
                            </span>
                            <span className="pill-muted num text-[10px]">{d.slug}</span>
                            <span className="ml-auto text-[10.5px] text-chalk-500 num">{relTime(d.updated_at)}</span>
                          </div>
                          <div className="mt-1 text-[11.5px] text-chalk-400 num">
                            {fmtNumber(d.row_count)} rows · {d.col_count} cols · {fmtBytes(d.size_bytes)}
                            <span className="ml-3 text-chalk-500">queries: {d.query_count} · charts: {d.chart_count}</span>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )
            }
          </div>
        </section>

        <section className="col-span-5">
          <Section title="Recent queries" href="/queries" addHref="/queries/new" />
          <div className="panel p-2">
            {queries === null
              ? <SkeletonRows count={4} h={12} />
              : queries.length === 0
                ? <Empty msg="No queries yet. Write your first SELECT." />
                : (
                  <ul className="divide-y divide-rule">
                    {queries.slice(0, 6).map((q) => (
                      <li key={q.id} className="px-3 py-2.5">
                        <Link href={`/queries/${q.id}`} className="block group">
                          <div className="flex items-center gap-2">
                            <span className={q.language === 'sql' ? 'pill-violet' : 'pill-cyan'}>{q.language}</span>
                            <span className="text-[13px] text-chalk-100 group-hover:text-violet-300 truncate flex-1">{q.name}</span>
                            <span className="ml-auto text-[10.5px] text-chalk-500 num">{q.last_run_at ? relTime(q.last_run_at) : 'never run'}</span>
                          </div>
                          {q.dataset_name && (
                            <div className="text-[11px] text-chalk-500 mt-0.5 truncate">{q.dataset_name}</div>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )
            }
          </div>

          <Section title="Notebooks" href="/notebooks" addHref="/notebooks" className="mt-6" />
          <div className="panel p-2">
            {notebooks === null
              ? <SkeletonRows count={2} h={10} />
              : notebooks.length === 0
                ? <Empty msg="No notebooks yet." />
                : (
                  <ul className="divide-y divide-rule">
                    {notebooks.slice(0, 4).map((n) => (
                      <li key={n.id} className="px-3 py-2">
                        <Link href={`/notebooks/${n.id}`} className="block group flex items-center gap-2">
                          <NotebookPen className="h-3.5 w-3.5 text-cyan-300" />
                          <span className="text-[13px] text-chalk-100 group-hover:text-violet-300 truncate flex-1">{n.name}</span>
                          <span className="ml-auto text-[10.5px] text-chalk-500 num">{relTime(n.updated_at)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )
            }
          </div>
        </section>
      </div>
    </main>
  );
}

function KPI({ label, value, icon, href }: { label: string; value: number | string; icon?: React.ReactNode; href?: string }) {
  const Inner = (
    <div className="kpi flex items-center justify-between">
      <div>
        <div className="kpi-label flex items-center gap-1.5">{icon}{label}</div>
        <div className="kpi-value">{value}</div>
      </div>
      {href && <ArrowUpRight className="h-3.5 w-3.5 text-chalk-500" />}
    </div>
  );
  return href ? <Link href={href} className="block hover:bg-ink-800 rounded-xl transition-colors">{Inner}</Link> : Inner;
}

function Section({ title, href, addHref, className }: { title: string; href: string; addHref?: string; className?: string }) {
  return (
    <div className={`flex items-end justify-between mb-2 px-1 ${className ?? ''}`}>
      <h2 className="section-title">{title}</h2>
      <div className="flex gap-2 text-[11.5px]">
        {addHref && <Link href={addHref} className="text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1"><Plus className="h-3 w-3" /> Add</Link>}
        <Link href={href} className="text-violet-300 hover:text-violet-200 inline-flex items-center gap-1">View all <ArrowUpRight className="h-3 w-3" /></Link>
      </div>
    </div>
  );
}

function SkeletonRows({ count, h }: { count: number; h?: number }) {
  return <div className="space-y-1 p-1">{Array.from({ length: count }).map((_, i) => <div key={i} className="skeleton h-14" />)}</div>;
}

function Empty({ msg, cta }: { msg: string; cta?: React.ReactNode }) {
  return (
    <div className="px-3 py-6 text-center text-[12.5px] text-chalk-500">
      <div>{msg}</div>
      {cta && <div className="mt-3">{cta}</div>}
    </div>
  );
}
