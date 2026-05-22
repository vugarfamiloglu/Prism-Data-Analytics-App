async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try { msg = (await res.json())?.error || msg; } catch { /* noop */ }
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  get:    <T>(url: string)               => call<T>('GET',    url),
  post:   <T>(url: string, body?: any)   => call<T>('POST',   url, body),
  patch:  <T>(url: string, body?: any)   => call<T>('PATCH',  url, body),
  put:    <T>(url: string, body?: any)   => call<T>('PUT',    url, body),
  del:    <T>(url: string)               => call<T>('DELETE', url),
};

/** Form-data POST helper for file uploads. */
export async function uploadFile<T>(url: string, file: File, extra?: Record<string, string>): Promise<T> {
  const fd = new FormData();
  fd.append('file', file);
  if (extra) for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  const res = await fetch(url, { method: 'POST', body: fd, cache: 'no-store' });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try { msg = (await res.json())?.error || msg; } catch { /* noop */ }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}
