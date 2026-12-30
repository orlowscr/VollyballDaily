import { useCallback, useEffect, useRef, useState } from 'react';
export class ApiError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

/** Server clock, narrowed from the Date header of every response (that header has whole-second precision). */
let lo = -Infinity, hi = Infinity;
export const serverNow = () => Date.now() + (Number.isFinite(lo) && Number.isFinite(hi) ? (lo + hi) / 2 : 0);

export async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let r: Response; const sent = Date.now();
  try {
    r = await fetch('/api' + path, { method, credentials: 'same-origin', ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  } catch { throw new ApiError(0, 'The game server did not answer. Check your connection and try again.'); }
  const d = Date.parse(r.headers.get('date') ?? '');
  if (d) { const a = d - Date.now(), b = d + 1000 - sent; if (a > hi || b < lo) { lo = a; hi = b; } else { lo = Math.max(lo, a); hi = Math.min(hi, b); } }
  const data: unknown = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(r.status, (data as { error?: string } | null)?.error ?? (r.status >= 500 ? 'The game server is not responding right now. Try again in a moment.' : 'That request did not work.'));
  if (data === null) throw new ApiError(r.status, 'The game server sent an answer that could not be read.');
  return data as T;
}
export const get = <T,>(p: string) => call<T>('GET', p);
export const post = <T,>(p: string, body: unknown = {}) => call<T>('POST', p, body);
export const message = (e: unknown) => e instanceof Error ? e.message : 'Something went wrong.';

/** Loads a path and keeps the previous answer on screen while reloading. */
export function useLoad<T>(path: string | null) {
  const [s, set] = useState<{ path: string | null; data?: T; error?: ApiError }>({ path });
  const [n, bump] = useState(0), live = useRef(0);
  useEffect(() => {
    if (!path) return; const id = ++live.current;
    get<T>(path).then(data => { if (id === live.current) set({ path, data }); }, e => { if (id === live.current) set({ path, error: e as ApiError }); });
    return () => { live.current++; };
  }, [path, n]);
  const reload = useCallback(() => { set(x => ({ ...x, error: undefined })); bump(x => x + 1); }, []);
  const cur = s.path === path ? s : { path };
  return { data: cur.data as T | undefined, error: cur.error as ApiError | undefined, reload };
}
