'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import {
  Activity, BarChart3, Code2, Database, Gauge, Key, LayoutDashboard,
  LogOut, MessageSquare, NotebookPen, ScrollText, Settings as SettingsIcon, Sparkles,
} from 'lucide-react';
import Brand from './Brand';
import ConfirmModal from './ConfirmModal';
import { api } from '@/lib/client-api';
import type { User } from '@/lib/types';

interface NavItem { href: string; label: string; icon: any; }

const SECTIONS: Array<{ heading?: string; items: NavItem[] }> = [
  { items: [{ href: '/home', label: 'Home', icon: Gauge }] },
  { heading: 'Data',
    items: [
      { href: '/datasets',  label: 'Datasets',  icon: Database },
      { href: '/insights',  label: 'Insights',  icon: Sparkles },
    ] },
  { heading: 'Build',
    items: [
      { href: '/queries',    label: 'Queries',    icon: Code2 },
      { href: '/notebooks',  label: 'Notebooks',  icon: NotebookPen },
      { href: '/charts',     label: 'Charts',     icon: BarChart3 },
      { href: '/dashboards', label: 'Dashboards', icon: LayoutDashboard },
    ] },
  { heading: 'Automation',
    items: [
      { href: '/schedules', label: 'Schedules', icon: Activity },
    ] },
  { heading: 'System',
    items: [
      { href: '/api-keys',  label: 'API keys',  icon: Key },
      { href: '/audit',     label: 'Audit log', icon: ScrollText },
      { href: '/settings',  label: 'Settings',  icon: SettingsIcon },
    ] },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router   = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [askLogout, setAskLogout] = useState(false);

  useEffect(() => { api.get<{ user: User | null }>('/api/auth/me').then((r) => setUser(r.user)).catch(() => {}); }, []);

  async function doLogout() {
    setAskLogout(false);
    await api.post('/api/auth/logout');
    router.push('/login');
    router.refresh();
  }

  return (
    <aside className="flex h-screen w-60 shrink-0 flex-col border-r border-rule bg-ink-950/70">
      <div className="border-b border-rule px-4 py-4">
        <Link href="/home" className="block">
          <Brand size="md" />
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        {SECTIONS.map((s, i) => (
          <div key={i} className={clsx(i > 0 && 'mt-4')}>
            {s.heading && <div className="section-title px-2 mb-1.5">{s.heading}</div>}
            <ul className="space-y-0.5">
              {s.items.map((it) => {
                const active = pathname === it.href || pathname.startsWith(it.href + '/');
                const Icon = it.icon;
                return (
                  <li key={it.href}>
                    <Link
                      href={it.href}
                      className={clsx(
                        'group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition-colors',
                        active
                          ? 'bg-violet-500/10 text-violet-300'
                          : 'text-chalk-300 hover:bg-ink-800 hover:text-chalk-100',
                      )}
                    >
                      <Icon className={clsx('h-4 w-4 shrink-0', active && 'text-violet-300')} />
                      <span className="truncate">{it.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-rule p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[12px] text-chalk-200 truncate">{user?.name ?? '—'}</div>
            <div className="text-[10.5px] text-chalk-500 truncate">
              {user?.email}{user ? ` · ${user.role}` : ''}
            </div>
          </div>
          <button onClick={() => setAskLogout(true)} className="btn-ghost" title="Sign out">
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <ConfirmModal
        open={askLogout}
        title="Sign out"
        message="Sign out of Prism? You can sign back in at any time."
        confirmLabel="Sign out"
        onCancel={() => setAskLogout(false)}
        onConfirm={doLogout}
      />
    </aside>
  );
}
