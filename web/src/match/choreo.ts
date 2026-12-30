/** Turns one rally's events into movement: ball flights, player tracks and jumps on one clock. Nothing here decides a point. */
import type { MatchEvent, Rally, Side } from '../../../shared/types.ts';
export type XY = readonly [number, number];
export interface Flight { t0: number; t1: number; a: readonly [number, number, number]; b: readonly [number, number, number]; arc: number }
interface Key { t: number; x: number; y: number }
interface Jump { t: number; len: number; h: number; pose: Pose }
export type Pose = 'stand' | 'reach' | 'pass';
export interface Timeline { dur: number; /** time at which each event is revealed */ beats: number[]; flights: Flight[]; tracks: Map<string, Key[]>; jumps: Map<string, Jump[]> }
export const key = (s: Side, id: string) => s + id;
const mirror = (s: Side, x: number, y: number): XY => s ? [18 - x, 9 - y] : [x, y];
/** Rotation spots 1..6 (index 0..5) from each side's own view. */
export const spot = (s: Side, i: number): XY => mirror(s, i >= 1 && i <= 3 ? 7 : 2.8, [7.7, 7.6, 4.5, 1.4, 1.3, 4.5][i]!);

export function choreograph(r: Rally, from?: Map<string, XY>): Timeline {
  const tracks = new Map<string, Key[]>(), jumps = new Map<string, Jump[]>(), flights: Flight[] = [], beats: number[] = [], ev = r.events;
  const place = (s: Side, i: number): XY => i === 0 && s === r.server ? mirror(s, -.9, 7) : spot(s, i);
  ([0, 1] as Side[]).forEach(s => r.on[s].forEach((id, i) => { const p = from?.get(key(s, id)) ?? place(s, i); tracks.set(key(s, id), [{ t: 0, x: p[0], y: p[1] }]); }));
  const move = (s: Side, id: string | undefined, to: XY, start: number, end: number) => {
    const tr = id && tracks.get(key(s, id)); if (!tr) return; const last = tr.at(-1)!; start = Math.max(start, last.t);
    if (start > last.t) tr.push({ t: start, x: last.x, y: last.y }); tr.push({ t: Math.max(end, start + 140), x: to[0], y: to[1] });
  };
  const jump = (s: Side, id: string | undefined, t: number, h: number, pose: Pose, len = 620) => { if (id) { const k = key(s, id); jumps.set(k, [...(jumps.get(k) ?? []), { t, len, h, pose }]); } };
  const home = (s: Side, start: number, end: number, skip: (string | undefined)[] = []) => r.on[s].forEach((id, i) => { if (!skip.includes(id)) move(s, id, spot(s, i), start, end); });
  ([0, 1] as Side[]).forEach(s => r.on[s].forEach((id, i) => move(s, id, place(s, i), 0, 600)));
  let T = 250, b: readonly [number, number, number] = [...mirror(r.server, -.6, 7.2), 1.5] as unknown as [number, number, number];
  const fly = (x: number, y: number, z: number, ms: number, arc: number) => { flights.push({ t0: T, t1: T + ms, a: b, b: [x, y, z], arc }); b = [x, y, z]; T += ms; };
  const next = (i: number, t: MatchEvent['t']) => { for (let k = i + 1; k < Math.min(ev.length, i + 4); k++) if (ev[k]!.t === t) return ev[k]; return undefined; };
  /** Sends a first touch to the setting spot and starts everyone else's approach. */
  const toSetter = (s: Side, i: number, poor: boolean, ms: number) => {
    const set = next(i, 'set'), at = mirror(s, poor ? 6 : 7.9, poor ? 4 : 5.6); if (set) { move(s, set.p, at, T, T + ms - 80); if (set.p2 && set.to) { const back = s ? 2.6 : -2.6; move(s, set.p2, [set.to[0] + back, set.to[1]], T, T + ms); } }
    fly(at[0], at[1], 2.05, ms, 2.6);
  };
  ev.forEach((e, i) => {
    const s = e.side, o = (1 - s) as Side, to = e.to ?? [b[0], b[1]] as [number, number];
    switch (e.t) {
      case 'timeout': beats.push(T); T += 1500; return;
      case 'sub': beats.push(T); T += 1100; return;
      case 'serve': {
        T += 650; beats.push(T); jump(s, e.p, T, .45, 'reach');
        if (e.r === 'error' && Math.abs(to[0] - 9) < .2) { fly(9, to[1], 1.6, 480, 1); fly(s ? 9.4 : 8.6, to[1], 0, 260, 0); }
        else { const rec = next(i, 'receive'); if (rec?.t === 'receive') move(o, rec.p, to, T + 120, T + 820); fly(to[0], to[1], e.r === 'error' ? 0 : .7, 900, 1.9); }
        move(s, e.p, spot(s, 0), T - 700, T + 300); return;
      }
      case 'receive': case 'dig': {
        beats.push(T); jump(s, e.p, T, 0, 'pass', 700);
        if (e.r === 'fail') { fly(Math.max(-1.5, Math.min(19.5, to[0] + (s ? 2.2 : -2.2))), Math.max(-1, Math.min(10, to[1] + (to[1] > 4.5 ? 1.6 : -1.6))), 0, 520, 1); return; }
        toSetter(s, i, e.r === 'poor', e.t === 'dig' ? 950 : 850); return;
      }
      case 'set': {
        beats.push(T); jump(s, e.p, T, .12, 'reach', 420); const quick = e.style === 'quick', ms = quick ? 400 : e.style === 'pipe' ? 760 : 940, hit = T + ms, gap = s ? .45 : -.45;
        move(s, e.p2, [to[0] + gap, to[1]], hit - Math.min(ms, 560), hit); jump(s, e.p2, hit, .75, 'reach', 700);
        const blk = next(i, 'block'), front = r.on[o].slice(1, 4).map((id, k) => ({ id, d: Math.abs(spot(o, k + 1)[1] - to[1]) })).sort((x, y) => (y.id === blk?.p ? 9 : 0) - (x.id === blk?.p ? 9 : 0) || x.d - y.d).slice(0, quick ? 1 : 2);
        front.forEach((f, k) => { const near = to[1] + (k ? (to[1] > 4.5 ? -.95 : .95) : 0); move(o, f.id, [s ? 8.45 : 9.55, near], T + ms * .15, hit - 60); jump(o, f.id, hit + 90, .6, 'reach', 640); });
        fly(to[0], to[1], 3.05, ms, quick ? .35 : 1.9); return;
      }
      case 'attack': {
        beats.push(T); const blk = ev[i + 1]?.t === 'block' ? ev[i + 1] : undefined, dig = next(i, 'dig'), y = (b[1] + to[1]) / 2;
        home(s, T + 380, T + 1000, []);
        if (e.r === 'error' && Math.abs(to[0] - 9) < .2) { fly(9, to[1], 1.9, 170, 0); fly(s ? 9.5 : 8.5, to[1], 0, 320, 0); return; }
        if (blk) { fly(9, e.r === 'blocked' ? b[1] : y * .3 + b[1] * .7, 2.75, 140, 0); if (dig) move(o, dig.p, dig.to ?? to, T, T + 640); return; }
        const soft = e.style === 'tip'; if (e.r === 'play' && dig) move(o, dig.p, to, T - 160, T + (soft ? 640 : 420));
        fly(to[0], to[1], e.r === 'play' ? .45 : 0, soft ? 700 : e.r === 'error' ? 480 : e.r === 'kill' ? 340 : 430, soft ? .9 : 0); return;
      }
      case 'block': beats.push(T); if (e.r === 'point') fly(to[0], to[1], 0, 400, .1); else fly(to[0], to[1], .5, 680, .9); return;
      case 'point': {
        T += 60; beats.push(T); r.on[s].forEach((id, k) => jump(s, id, T + 260 + k * 60, .28, 'reach', 460));
        const dx = (b[0] - (flights.at(-1)?.a[0] ?? b[0])) * .18; fly(b[0] + Math.max(-1.4, Math.min(1.4, dx)), b[1], 0, 520, .6); T += 900; return;
      }
    }
  });
  return { dur: T, beats, flights, tracks, jumps };
}
const ease = (u: number) => u < .5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2;
export function playerAt(tl: Timeline, k: string, t: number): { x: number; y: number; z: number; pose: Pose } {
  const tr = tl.tracks.get(k)!; let i = 0; while (i + 1 < tr.length && tr[i + 1]!.t <= t) i++;
  const a = tr[i]!, b = tr[i + 1], u = b ? ease(Math.max(0, Math.min(1, (t - a.t) / Math.max(1, b.t - a.t)))) : 0; let z = 0, pose: Pose = 'stand';
  for (const j of tl.jumps.get(k) ?? []) { const v = (t - j.t) / j.len + .5; if (v > 0 && v < 1) { z = Math.max(z, j.h * 4 * v * (1 - v)); pose = j.pose; } }
  return { x: b ? a.x + (b.x - a.x) * u : a.x, y: b ? a.y + (b.y - a.y) * u : a.y, z, pose };
}
export function ballAt(tl: Timeline, t: number): { p: [number, number, number]; f: Flight; u: number } | null {
  const f = tl.flights.findLast(x => x.t0 <= t) ?? tl.flights[0]; if (!f) return null; const u = Math.max(0, Math.min(1, (t - f.t0) / (f.t1 - f.t0))); return { p: along(f, u), f, u };
}
export const along = (f: Flight, u: number): [number, number, number] => [f.a[0] + (f.b[0] - f.a[0]) * u, f.a[1] + (f.b[1] - f.a[1]) * u, f.a[2] + (f.b[2] - f.a[2]) * u + f.arc * 4 * u * (1 - u)];
