/** Keeps the online rooms in the database, tells everybody in a room as soon as something changes, and clears away empty ones. */
import { randomInt } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { cleanCode, CODE, type GameId, type RoomAction, type RoomCard, type RoomKind, type RoomView } from '../../shared/online.ts';
import { upgrade } from '../../universes/blue-lock/rules.ts';
import type { Clock } from '../clock.ts';
import { newId, type SqlValue, type Store, type User } from '../store.ts';
import { blueLock } from './blue-lock.ts';
import { act, join, leave, newRoom, tick, view, type Ctx, type Room } from './engine.ts';
import { haikyuu } from './haikyuu.ts';

const GAMES = { volleyball: haikyuu, 'blue-lock': blueLock }, HOLD = 15_000, ONLINE = 8000, GONE = 25_000, STALE = 30 * 60_000;
interface Row { code: string; state: string; rev: number; touched_at: number }
interface Here { open: number; last: number }

export function openRooms(store: Store, clock: Clock, secret: (label: string) => string, fail: (status: number, message: string) => never) {
  const sql = store.raw, one = <T>(q: string, ...a: SqlValue[]) => sql.prepare(q).get(...a) as T | undefined, all = <T>(q: string, ...a: SqlValue[]) => sql.prepare(q).all(...a) as T[], run = (q: string, ...a: SqlValue[]) => { sql.prepare(q).run(...a); };
  /** Who is looking at a room right now. Only in memory: after a restart everybody reports back within seconds. */
  const here = new Map<string, Here>(), waiting = new Map<string, Set<() => void>>(), key = (code: string, user: string) => `${code} ${user}`; let closed = false;
  const been = (code: string, user: string) => { const h = here.get(key(code, user)); return !h ? 0 : h.open > 0 ? clock.now() : h.last; };
  const online = (code: string, user: string) => clock.now() - been(code, user) < ONLINE;
  const wake = (code: string) => { const w = waiting.get(code); waiting.delete(code); w?.forEach(f => f()); };
  const load = (code: string): [Row, Room] => { const row = one<Row>('SELECT * FROM rooms WHERE code = ?', code); return row ? [row, JSON.parse(row.state, upgrade) as Room] : fail(404, 'There is no room with this code. It may have been closed.'); };
  const ctx = (code: string, r: Room): Ctx => ({ now: clock.now(), game: GAMES[r.game], seed: label => secret(`room:${label}`), online: u => online(code, u), gone: u => clock.now() - been(code, u) > GONE,
    save: m => { const id = `r-${newId()}`; run('INSERT INTO room_matches VALUES (?, ?, ?, ?)', id, code, m.stage, gzipSync(JSON.stringify(m.log))); return id; } });
  const save = (code: string, r: Room) => { run('UPDATE rooms SET state = ?, rev = rev + 1, touched_at = ? WHERE code = ?', JSON.stringify(r), clock.now(), code); };
  const drop = (code: string) => { for (const t of ['room_matches', 'room_members', 'rooms']) run(`DELETE FROM ${t} WHERE code = ?`, code); for (const k of here.keys()) if (k.startsWith(code + ' ')) here.delete(k); };
  /** Rooms nobody has looked at for half an hour are gone. */
  const sweep = () => store.tx(() => { for (const { code } of all<{ code: string }>('SELECT code FROM rooms WHERE touched_at < ?', clock.now() - STALE)) drop(code); });
  /** The room as it is now, with everything that was due. The clock stands still while nobody at all is here. */
  function current(code: string): [Row, Room] {
    const [row, r] = load(code), now = clock.now(); if (r.deadline === undefined || r.deadline > now) return [row, r];
    const last = Math.max(...r.seats.map(s => s.user ? been(code, s.user) : 0)); if (last + ONLINE < r.deadline) { r.deadline = now + Math.min(r.span ?? 0, 10_000); if (r.from) r.from = now; save(code, r); return load(code); }
    if (tick(r, ctx(code, r))) { save(code, r); return load(code); } return [row, r];
  }
  /** One change, all or nothing. */
  function change<T>(code: string, f: (r: Room, c: Ctx) => T): T { const out = store.tx(() => { const [, r] = current(code), v = f(r, ctx(code, r)); save(code, r); return v; }); wake(code); return out; }
  const mine = (r: Room, u: User) => { if (!r.seats.some(s => s.user === u.id)) fail(403, 'You are not in this room'); };
  const code = (s: string) => cleanCode(s) ?? fail(404, 'A room code has eight letters and digits, like ABCD-EFGH.');
  const touch = (c: string, u: User) => { const k = key(c, u.id); let h = here.get(k); if (!h) here.set(k, h = { open: 0, last: 0 }); return h; };

  function create(u: User, game: unknown, kind: unknown): { code: string } {
    if (typeof game !== 'string' || !Object.hasOwn(GAMES, game) || (kind !== 'duel' && kind !== 'league')) fail(400, 'Unknown game'); sweep();
    if (one<{ n: number }>('SELECT COUNT(*) n FROM room_members WHERE user_id = ?', u.id)!.n >= 5) fail(400, 'You are in five rooms already. Leave one first.');
    return store.tx(() => {
      let c: string; do { const s = Array.from({ length: 8 }, () => CODE[randomInt(CODE.length)]).join(''); c = `${s.slice(0, 4)}-${s.slice(4)}`; } while (one('SELECT 1 FROM rooms WHERE code = ?', c));
      run('INSERT INTO rooms (code, state, created_at, touched_at) VALUES (?, ?, ?, ?)', c, JSON.stringify(newRoom(game as GameId, GAMES[game as GameId].size, kind as RoomKind, newId(16), u)), clock.now(), clock.now()); run('INSERT INTO room_members VALUES (?, ?)', u.id, c); touch(c, u).last = clock.now(); return { code: c };
    });
  }
  function enter(u: User, raw: string): { code: string; game: GameId; kind: RoomKind } {
    const c = code(raw); sweep(); touch(c, u).last = clock.now();
    try { return change(c, r => { const was = r.seats.some(s => s.user === u.id); join(r, GAMES[r.game], u); if (!was) run('INSERT INTO room_members VALUES (?, ?)', u.id, c); return { code: c, game: r.game, kind: r.kind }; }); } catch (e) { here.delete(key(c, u.id)); throw e; }
  }
  function quit(u: User, raw: string) {
    const c = code(raw); store.tx(() => { const [, r] = current(c); mine(r, u); run('DELETE FROM room_members WHERE user_id = ? AND code = ?', u.id, c); if (leave(r, ctx(c, r), u.id)) save(c, r); else drop(c); }); here.delete(key(c, u.id)); wake(c); return { ok: true };
  }
  function doAct(u: User, raw: string, a: RoomAction): RoomView {
    const c = code(raw); show(c, u); touch(c, u).last = clock.now(); if (typeof a.type !== 'string') fail(400, 'Unknown action');
    change(c, (r, x) => { mine(r, u); const before = r.seats.flatMap(s => s.user ?? []); act(r, x, u.id, a); for (const id of before) if (!r.seats.some(s => s.user === id)) run('DELETE FROM room_members WHERE user_id = ? AND code = ?', id, c); });
    return show(c, u);
  }
  const tagOf = (row: Row, r: Room, c: string) => `${row.rev}.${r.seats.map(s => s.user ? Number(online(c, s.user)) : '-').join('')}`;
  function show(c: string, u: User): RoomView { const [row, r] = store.tx(() => current(c)); mine(r, u); return view(r, ctx(c, r), u.id, c, tagOf(row, r, c)); }
  /** Answers at once when something is new since `tag`. Otherwise holds the request until something happens, 15 seconds at most. */
  async function look(u: User, raw: string, tag: string | null): Promise<RoomView | { tag: string; same: true }> {
    const c = code(raw), until = Date.now() + HOLD; show(c, u); // first, so a room that stood still while everybody was away knows it did
    const h = touch(c, u), fresh = !online(c, u.id); h.open++; h.last = clock.now(); if (fresh) wake(c);
    try {
      const [row] = load(c); if (clock.now() - row.touched_at > 60_000) run('UPDATE rooms SET touched_at = ? WHERE code = ?', clock.now(), c);
      for (;;) {
        const v = show(c, u); if (!tag || v.tag !== tag) return v; const left = until - Date.now(); if (left <= 0 || closed) return { tag, same: true };
        const [, r] = load(c), now = clock.now(), soon = [left]; if (r.deadline !== undefined) soon.push(r.deadline - now + 5);
        for (const s of r.seats) if (s.user && online(c, s.user) && !(here.get(key(c, s.user))?.open)) soon.push(been(c, s.user) + ONLINE - now + 20); // somebody may be about to count as gone
        await new Promise<void>(done => { const set = waiting.get(c) ?? new Set(); waiting.set(c, set); const end = () => { clearTimeout(t); set.delete(end); done(); }, t = setTimeout(end, Math.max(10, Math.min(...soon))); set.add(end); });
        if (closed) return { tag, same: true };
      }
    } finally { h.open = Math.max(0, h.open - 1); h.last = here.get(key(c, u.id)) === h ? clock.now() : 0; }
  }
  /** The page was closed. Whoever stays sees it at once. */
  function away(u: User, raw: string) { const c = code(raw); if (here.has(key(c, u.id))) { here.set(key(c, u.id), { open: 0, last: 0 }); wake(c); } return { ok: true }; }
  /** Rooms this account is in. */
  function list(u: User): RoomCard[] { sweep(); return all<Row>('SELECT r.* FROM rooms r JOIN room_members m ON m.code = r.code WHERE m.user_id = ? ORDER BY r.touched_at DESC', u.id).map(row => { const r = JSON.parse(row.state) as Room; return { code: row.code, game: r.game, kind: r.kind, phase: r.phase, names: r.seats.filter(s => s.user && s.user !== u.id).map(s => s.name) }; }); }
  /** A finished match, for the people in its room only. */
  function match(id: string, u: User) {
    const m = one<{ code: string; stage: string; log: Uint8Array }>('SELECT code, stage, log FROM room_matches WHERE id = ?', id) ?? fail(404, 'This match is no longer stored'), [, r] = load(m.code); mine(r, u);
    const x = GAMES[r.game].matchFor(JSON.parse(gunzipSync(m.log).toString(), upgrade), r.seats.find(s => s.user === u.id)!.id); return { id, code: m.code, game: r.game, stage: m.stage, side: x.side, log: x.log };
  }
  return { create, enter, quit, act: doAct, look, away, list, match, close: () => { closed = true; for (const c of [...waiting.keys()]) wake(c); } };
}
export type Rooms = ReturnType<typeof openRooms>;
