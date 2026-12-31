/** The live side of a room: one connection that always knows the latest state, and the clocks. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { RoomAction, RoomView } from '../../../shared/online.ts';
import { ApiError, get, message, post, serverNow } from '../api.ts';
/** For the match viewers: the shared position in milliseconds, and the buttons that move it. */
export interface Live { now: () => number; controls: ReactNode }
const revOf = (v: RoomView) => Number(v.tag.split('.')[0]);
export interface RoomApi { v: RoomView; busy: boolean; error: string | null; /** false after a refusal, with the reason in `error` */ act: (a: RoomAction) => Promise<boolean> }
export function useRoom(code: string) {
  const [v, setV] = useState<RoomView | null>(null), [gone, setGone] = useState<ApiError | null>(null), [lost, setLost] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [n, again] = useState(0), latest = useRef<RoomView | null>(null), sending = useRef(false);
  const take = useCallback((x: RoomView) => { if (latest.current && revOf(x) < revOf(latest.current)) return; latest.current = x; setV(x); }, []);
  useEffect(() => {
    let live = true, fails = 0; setGone(null); latest.current = null;
    void (async () => { while (live) {
      try { const x = await get<RoomView | { same: true }>(`/rooms/${encodeURIComponent(code)}${latest.current ? `?tag=${encodeURIComponent(latest.current.tag)}` : ''}`); if (!live) return; fails = 0; setLost(false); if (!('same' in x)) take(x); }
      catch (e) { if (!live) return; const s = e instanceof ApiError ? e.status : 0; if (s >= 400 && s < 500 && s !== 429) { setGone(e as ApiError); return; } fails++; if (fails > 1) setLost(true); await new Promise(r => setTimeout(r, Math.min(5000, 400 * 2 ** fails))); }
    } })();
    const away = () => { navigator.sendBeacon?.(`/api/rooms/${encodeURIComponent(code)}/away`); }, back = (e: PageTransitionEvent) => { if (e.persisted) again(x => x + 1); };
    addEventListener('pagehide', away); addEventListener('pageshow', back); return () => { live = false; removeEventListener('pagehide', away); removeEventListener('pageshow', back); if (latest.current) away(); };
  }, [code, n, take]);
  const act = useCallback(async (a: RoomAction) => {
    if (sending.current) return false; sending.current = true; setBusy(true); setError(null);
    try { take(await post<RoomView>(`/rooms/${encodeURIComponent(code)}/act`, a)); return true; } catch (e) { setError(message(e)); return false; } finally { sending.current = false; setBusy(false); }
  }, [code, take]);
  useEffect(() => setError(null), [v?.phase, v?.auction?.lot]);
  return { v, gone, lost, busy, error, act, retry: () => again(x => x + 1) };
}
/** Re-renders until a moment on the server's clock has passed. */
export function useUntil(at: number | undefined, every = 200): number {
  const [left, set] = useState(() => at === undefined ? 0 : at - serverNow());
  useEffect(() => { if (at === undefined) return; const f = () => { const x = at - serverNow(); set(x); if (x <= 0) clearInterval(t); }, t = setInterval(f, every); f(); return () => clearInterval(t); }, [at, every]);
  return at === undefined ? 0 : Math.max(0, left);
}
/** The time left for whatever is going on. The server acts when it runs out; this only shows it. */
export function Clock({ v, label = 'Time left' }: { v: Pick<RoomView, 'deadline' | 'span'>; label?: string }) {
  const left = useUntil(v.deadline), s = Math.ceil(Math.min(left, v.span ?? left) / 1000), text = s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s} s`;
  if (v.deadline === undefined) return null;
  return <div className="countdown" role="timer" aria-label={`${label}: ${text}`}><span className="bar"><i style={{ width: `${Math.min(100, left / (v.span ?? 1) * 100)}%` }} /></span><b className={s <= 5 ? 'bad' : ''}>{text}</b></div>;
}
