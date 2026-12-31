/** Drives online rooms the way two browsers would: it only looks at what the server shows each person. */
import { db } from '../../shared/db.ts'; import { openSlot, addPlayer } from '../../shared/roster.ts'; import type { LineupPlayer } from '../../shared/types.ts';
import type { GameId, RoomAction, RoomKind, RoomView, Settings } from '../../shared/online.ts'; import type { Client } from './helpers.ts';
export const url = (code: string, rest = '') => `/api/rooms/${code}${rest}`;
export async function ok<T = RoomView>(c: Client, method: string, p: string, body?: unknown): Promise<T> { const r = await c.req<T>(method, p, body); if (r.status !== 200) throw new Error(`${method} ${p} ${JSON.stringify(body)} -> ${r.status} ${JSON.stringify(r.body)}`); return r.body; }
export const see = (c: Client, code: string) => ok(c, 'GET', url(code));
export const act = (c: Client, code: string, a: RoomAction) => ok(c, 'POST', url(code, '/act'), a);
export async function refused(c: Client, code: string, a: unknown, status = 400): Promise<string> { const before = JSON.stringify({ ...await see(c, code), tag: 0 }), r = await c.req('POST', url(code, '/act'), a); if (r.status !== status) throw new Error(`expected ${status}, got ${r.status} for ${JSON.stringify(a)}`); if (JSON.stringify({ ...await see(c, code), tag: 0 }) !== before) throw new Error('a refused action changed the room: ' + JSON.stringify(a)); return r.body.error; }
export async function room(cs: Client[], game: GameId, kind: RoomKind, set?: Partial<Settings>) {
  const { code } = await ok<{ code: string }>(cs[0]!, 'POST', '/api/rooms', { game, kind }); for (const c of cs.slice(1)) await ok(c, 'POST', url(code, '/join')); if (set) await act(cs[0]!, code, { type: 'settings', set });
  return code;
}
export async function start(cs: Client[], code: string) { for (const c of cs) await see(c, code); for (const c of cs) await act(c, code, { type: 'ready', on: true }); return act(cs[0]!, code, { type: 'start' }); }
export const mine = (v: RoomView) => v.seats.find(s => s.you)!;
/** The next thing this person would do, or null while it is somebody else's turn. */
export function next(v: RoomView, now = Infinity): RoomAction | null {
  const s = mine(v), full = s.count === v.size, lineup = (ids: string[]) => ids.map(id => db.players.get(id)!).reduce(addPlayer, [] as LineupPlayer[]), fits = (id: string) => v.game === 'blue-lock' || !!openSlot(lineup(s.ids), db.players.get(id)!.pos) && (s.ids.length < 6 || db.players.get(id)!.pos !== 'S');
  if (v.phase === 'setup') return s.ready ? null : { type: 'setup', setup: s.setup! }; if (v.phase !== 'select') return null;
  switch (v.settings.method) {
    case 'manual': { if (s.ready) return null; if (full) return { type: 'confirm', on: true }; const gone = new Set(v.settings.duplicates ? s.ids : v.seats.flatMap(x => x.ids)); return { type: 'add', id: v.pool!.find(id => !gone.has(id) && fits(id))! }; }
    case 'draft': return v.turn === s.id ? { type: 'pick', id: v.pool!.find(fits)!, n: v.picks!.length } : null;
    case 'dream': { if (s.ready) return null; const p = s.board!.find(x => !x.pick); return p ? { type: 'pick', id: p.ids[0]! } : { type: 'confirm', on: true }; }
    case 'spin': return v.turn === s.id && now >= v.from! ? { type: 'spin', n: v.spins!.length } : null;
    case 'auction': { const a = v.auction!; if (a.over || a.leader === s.id || s.passed) return null; return a.min <= s.most! && a.price < v.auction!.steps[0]! * 6 ? { type: 'bid', lot: a.lot, amount: a.min } : { type: 'pass', lot: a.lot }; }
  }
}
