'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Mail, KeyRound } from 'lucide-react';
import { api } from '@/lib/client-api';
import Brand from '@/components/Brand';

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr]   = useState<string | null>(null);

  useEffect(() => {
    // bounce out if already authed
    api.get<{ user: any }>('/api/auth/me').then((r) => { if (r.user) router.replace('/home'); }).catch(() => {});
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await api.post('/api/auth/login', { email, password });
      router.replace('/home');
      router.refresh();
    } catch (e: any) { setErr(e.message); setBusy(false); }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-ink-900 p-6 relative overflow-hidden">
      {/* Background — faint chromatic glow */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 -left-40 h-[520px] w-[520px] rounded-full bg-violet-500/[0.07] blur-3xl" />
        <div className="absolute -bottom-40 -right-40 h-[520px] w-[520px] rounded-full bg-cyan-500/[0.06]   blur-3xl" />
      </div>

      <div className="relative w-full max-w-sm animate-pop-in">
        <div className="flex items-center justify-center mb-6"><Brand size="lg" /></div>

        <div className="panel p-6">
          <div className="gradient-stroke mb-4" />
          <h1 className="display text-[18px] font-semibold text-chalk-50">Sign in to Prism</h1>
          <p className="text-[12.5px] text-chalk-400 mb-5">
            Code + dashboard analytics. Bring your data; we'll bring the prism.
          </p>

          <form onSubmit={submit} className="space-y-3">
            <div>
              <label className="label">Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-chalk-500" />
                <input className="input pl-9" type="email" autoFocus
                       value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} />
              </div>
            </div>
            <div>
              <label className="label">Password</label>
              <div className="relative">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-chalk-500" />
                <input className="input pl-9" type="password"
                       value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
              </div>
            </div>
            {err && <div className="rounded-md border border-err/40 bg-err/10 px-3 py-2 text-[12.5px] text-err">{err}</div>}
            <button type="submit" className="btn-primary w-full" disabled={busy || !email || !password}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <p className="mt-4 text-center text-[12px] text-chalk-400">
            No account? <Link href="/register" className="text-violet-300 hover:text-violet-200">Create one</Link>
          </p>
        </div>

        <p className="mt-4 text-center text-[10.5px] text-chalk-500">
          Prism · code + dashboard data analytics
        </p>
      </div>
    </main>
  );
}
