import { NextResponse } from 'next/server';

/**
 * Tiny wrapper for API routes.
 *
 *   - Catches thrown errors with `__http` and returns JSON with that status.
 *   - JSON-encodes whatever the body returns.
 *
 * Auth is opt-in via `requireUser()` / `requireRole()` inside the body.
 */
export async function handle<T>(fn: () => Promise<T> | T): Promise<NextResponse> {
  try {
    const out = await fn();
    if (out instanceof NextResponse) return out;
    return NextResponse.json(out ?? { ok: true });
  } catch (e: any) {
    if (e && typeof e === 'object' && '__http' in e) {
      return NextResponse.json({ error: e.message || 'error' }, { status: e.__http });
    }
    console.error('[api]', e?.message, e?.stack?.split('\n').slice(0, 4).join('\n'));
    return NextResponse.json({ error: e?.message || 'internal error' }, { status: 500 });
  }
}

export function bad(status: number, message: string): never {
  const err: any = new Error(message);
  err.__http = status;
  throw err;
}

export async function param(p: Promise<Record<string, string>>, key: string): Promise<string> {
  const obj = await p;
  return obj[key];
}
