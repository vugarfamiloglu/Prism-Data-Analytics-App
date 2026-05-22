'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/client-api';
import Brand from '@/components/Brand';

export default function Register() {
  const router = useRouter();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr]   = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await api.post('/api/auth/register', form);
      router.replace('/home');
      router.refresh();
    } catch (e: any) { setErr(e.message); setBusy(false); }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-ink-900 p-6 relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 -left-40 h-[520px] w-[520px] rounded-full bg-cyan-500/[0.06]   blur-3xl" />
        <div className="absolute -bottom-40 -right-40 h-[520px] w-[520px] rounded-full bg-violet-500/[0.07] blur-3xl" />
      </div>

      <div className="relative w-full max-w-sm animate-pop-in">
        <div className="flex items-center justify-center mb-6"><Brand size="lg" /></div>

        <div className="panel p-6">
          <div className="gradient-stroke mb-4" />
          <h1 className="display text-[18px] font-semibold text-chalk-50">Create your account</h1>
          <p className="text-[12.5px] text-chalk-400 mb-5">
            The first account becomes the admin. Everyone else joins as an analyst.
          </p>

          <form onSubmit={submit} className="space-y-3">
            <div>
              <label className="label">Name</label>
              <input className="input" autoFocus value={form.name}
                     onChange={(e) => setForm({ ...form, name: e.target.value })} disabled={busy} />
            </div>
            <div>
              <label className="label">Email</label>
              <input className="input" type="email" value={form.email}
                     onChange={(e) => setForm({ ...form, email: e.target.value })} disabled={busy} />
            </div>
            <div>
              <label className="label">Password (8+ chars)</label>
              <input className="input" type="password" value={form.password}
                     onChange={(e) => setForm({ ...form, password: e.target.value })} disabled={busy} />
            </div>
            {err && <div className="rounded-md border border-err/40 bg-err/10 px-3 py-2 text-[12.5px] text-err">{err}</div>}
            <button type="submit" className="btn-primary w-full"
                    disabled={busy || !form.name || !form.email || form.password.length < 8}>
              {busy ? 'Creating…' : 'Create account'}
            </button>
          </form>

          <p className="mt-4 text-center text-[12px] text-chalk-400">
            Already have an account? <Link href="/login" className="text-violet-300 hover:text-violet-200">Sign in</Link>
          </p>
        </div>
      </div>
    </main>
  );
}
