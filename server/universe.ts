/** The server side of an extra universe: its own runs, matches, points and board. Accounts and sessions are shared with volleyball. */
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { BestTeam, BoardRow, Card, Me, Profile, RunView, StoredMatch } from '../universes/blue-lock/api.ts';
import type { Match } from '../universes/blue-lock/engine.ts';
import { init, MODES, reduce, RuleError, sideOf, USER, view, type Action, type Ctx, type Entry, type ModeId, type State } from '../universes/blue-lock/modes.ts';
import { PLAYERS, upgrade } from '../universes/blue-lock/rules.ts';
import { weekStart, type Clock } from './clock.ts';
import { GameError } from './modes/common.ts';
import { BOARD_SIZE } from './sheet.ts';
import { newId, type SqlValue, type Store, type User } from './store.ts';

/** The rules of one universe. Another one plugs in by filling the same shape. */
export interface Rules { id: string; /** changes when the characters change */ cast: string }
export const BLUE_LOCK: Rules = { id: 'blue-lock', cast: createHash('sha256').update(PLAYERS.map(p => p.id).join()).digest('hex') };
interface Row { id: string; user_id: string; mode: ModeId; day: string; ranked: number; salt: string; state: string; rev: number; done: number; place: string | null; points: number }
const PLACES = ['champion', 'runnerUp', 'semi', 'groups', 'league'], best = `CASE place ${PLACES.map((p, i) => `WHEN '${p}' THEN ${i}`).join(' ')} ELSE 9 END`;

export function openUniverse(u: Rules, store: Store, clock: Clock, secret: (label: string) => string, fail: (status: number, message: string) => never) {
  const sql = store.raw, all = <T>(q: string, ...a: SqlValue[]) => sql.prepare(q).all(...a) as T[], one = <T>(q: string, ...a: SqlValue[]) => sql.prepare(q).get(...a) as T | undefined, run = (q: string, ...a: SqlValue[]) => sql.prepare(q).run(...a);
  store.tx(() => { const key = `cast:${u.id}`, old = one<{ value: string }>('SELECT value FROM meta WHERE key = ?', key)?.value; if (old === u.cast) return; if (old) run(`UPDATE u_runs SET done = 1, place = 'abandoned', finished_at = ? WHERE universe = ? AND done = 0`, clock.now(), u.id); run('INSERT INTO meta VALUES (?, ?) ON CONFLICT DO UPDATE SET value = excluded.value', key, u.cast); });
  const ctx = (r: Pick<Row, 'id' | 'salt' | 'ranked'>): Ctx => ({ seed: secret(`${u.id}:${r.id}:${r.salt}`), runId: r.id, ranked: !!r.ranked });
  const get = (id: string) => one<Row>('SELECT * FROM u_runs WHERE id = ? AND universe = ?', id, u.id);
  const show = (r: Row): RunView => ({ id: r.id, day: r.day, ranked: !!r.ranked, rev: r.rev, view: view(JSON.parse(r.state, upgrade) as State) });
  const own = (r: Row | undefined, who: User): Row => { if (!r) return fail(404, 'No such run'); if (r.user_id !== who.id) return fail(403, 'That run belongs to someone else'); return r; };
  const revOf = (id: string) => one<{ rev: number }>('SELECT rev FROM u_runs WHERE id = ? AND universe = ?', id, u.id)?.rev;

  function start(who: User, mode: ModeId): RunView {
    return store.tx(() => {
      const open = one<Row>('SELECT * FROM u_runs WHERE universe = ? AND user_id = ? AND mode = ? AND done = 0', u.id, who.id, mode); if (open) return show(open);
      const day = clock.day(), used = one('SELECT 1 FROM u_runs WHERE universe = ? AND user_id = ? AND mode = ? AND day = ? AND ranked = 1', u.id, who.id, mode, day), r = { id: newId(), salt: newId(16), ranked: who.guest || used ? 0 : 1 };
      run('INSERT INTO u_runs (id, universe, user_id, mode, day, ranked, salt, state, started_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', r.id, u.id, who.id, mode, day, r.ranked, r.salt, JSON.stringify(init(mode, ctx(r))), clock.now()); return show(get(r.id)!);
    });
  }
  function act(who: User, id: string, body: Record<string, unknown>, rev: number | undefined) {
    return store.tx(() => {
      const r = own(get(id), who); if (rev !== r.rev || (body.rev !== undefined && body.rev !== r.rev)) return fail(409, 'This run has already moved on');
      let out; try { out = reduce(JSON.parse(r.state, upgrade) as State, body as unknown as Action, ctx(r)); } catch (e) { if (e instanceof RuleError) throw new GameError(e.message); throw e; }
      const s = out.state, now = clock.now(); run('UPDATE u_runs SET state = ?, rev = rev + 1, done = ?, place = ?, points = ?, finished_at = ? WHERE id = ?', JSON.stringify(s), s.result ? 1 : 0, s.result?.place ?? null, r.ranked ? s.result?.points ?? 0 : 0, s.result ? now : null, r.id);
      for (const p of out.played) run('INSERT INTO u_matches VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', p.id, r.id, who.id, u.id, p.stage, p.match.winner === null ? null : p.match.winner === p.side ? 1 : 0, p.match.score[p.side], p.match.score[1 - p.side]!, gzipSync(JSON.stringify({ ...p.match, seed: p.id })), now); // the real seed stays here
      return { run: show(get(id)!), ...(out.played.length === 1 ? { matchId: out.played[0]!.id } : {}) };
    });
  }
  function match(id: string, viewer?: string): StoredMatch {
    const m = one<{ run_id: string; user_id: string; stage: string; done: number; log: Uint8Array }>('SELECT m.run_id, m.user_id, m.stage, r.done, m.log FROM u_matches m JOIN u_runs r ON r.id = m.run_id WHERE m.id = ? AND m.universe = ?', id, u.id);
    if (!m) return fail(404, 'No such match'); if (!m.done && m.user_id !== viewer) return fail(403, 'That run is still being played');
    const x = JSON.parse(gunzipSync(m.log).toString(), upgrade) as Match; return { id, runId: m.run_id, stage: m.stage, side: x.teams[0].id === USER ? 0 : 1, mine: m.user_id === viewer, match: x };
  }
  function me(who: User): Me {
    const day = clock.day(), rows = all<{ mode: ModeId; n: number; ranked: number; best: number }>(`SELECT mode, COUNT(*) n, SUM(ranked) ranked, MIN(${best}) best FROM u_runs WHERE universe = ? AND user_id = ? AND day = ? GROUP BY mode`, u.id, who.id, day), open = all<{ id: string; mode: ModeId }>('SELECT id, mode FROM u_runs WHERE universe = ? AND user_id = ? AND done = 0', u.id, who.id);
    return { points: points(who.id), resetsAt: clock.nextReset(), modes: Object.fromEntries(MODES.map(m => { const r = rows.find(x => x.mode === m); return [m, { activeRunId: open.find(x => x.mode === m)?.id, rankedUsed: !!r?.ranked, runsToday: r?.n ?? 0, best: PLACES[r?.best ?? 9] }]; })) as Me['modes'] };
  }
  const points = (id: string) => one<{ n: number }>('SELECT COALESCE(SUM(points), 0) n FROM u_runs WHERE universe = ? AND user_id = ? AND ranked = 1', u.id, id)!.n;
  /** The team of an account's best ranked run that got as far as naming one. */
  function bestTeam(userId: string, from: string, to: string, mode: string): BestTeam | undefined {
    const r = one<{ mode: ModeId; day: string; points: number; me: string }>(`SELECT mode, day, points, json_extract(state, '$.me') me FROM u_runs WHERE universe = ? AND user_id = ? AND day BETWEEN ? AND ? AND ranked = 1 AND done = 1 AND place <> 'abandoned' AND (? = 'all' OR mode = ?) AND json_extract(state, '$.me.formation') IS NOT NULL ORDER BY points DESC, finished_at DESC, id LIMIT 1`, u.id, userId, from, to, mode, mode); if (!r) return;
    const e = JSON.parse(r.me, upgrade) as Entry, team = sideOf({ me: e, rivals: [] }, e); return team.players.length === 5 && team.players.every(Boolean) ? { mode: r.mode, day: r.day, points: r.points, team } : undefined; // somebody may have left the cast
  }
  function board(period: string, mode: string, viewer?: string) {
    const day = clock.day(), from = period === 'daily' ? day : period === 'weekly' ? weekStart(day) : '0000';
    const rows = all<{ userId: string; name: string; points: number; runs: number; titles: number }>(`SELECT r.user_id userId, a.name, SUM(r.points) points, COUNT(*) runs, SUM(r.place = 'champion') titles FROM u_runs r JOIN users a ON a.id = r.user_id WHERE r.universe = ? AND r.day BETWEEN ? AND ? AND r.ranked = 1 AND r.done = 1 AND r.place <> 'abandoned' AND a.guest = 0 AND (? = 'all' OR r.mode = ?) GROUP BY r.user_id ORDER BY points DESC, titles DESC, runs, MAX(r.finished_at), r.user_id`, u.id, from, day, mode, mode).map((r, i): BoardRow => ({ rank: i + 1, ...r, ...(r.userId === viewer ? { me: true } : {}) }));
    const full = (r: BoardRow): BoardRow => ({ ...r, best: bestTeam(r.userId, from, day, mode) }), mine = rows.find(r => r.me);
    return { rows: rows.slice(0, BOARD_SIZE).map(full), me: mine && full(mine), day };
  }
  function profile(id: string): Profile {
    const a = store.user(id); if (!a) return fail(404, 'No such player');
    const m = one<{ n: number; w: number; d: number; g: number; x: number }>('SELECT COUNT(*) n, COALESCE(SUM(won = 1), 0) w, COALESCE(SUM(won IS NULL), 0) d, COALESCE(SUM(goals), 0) g, COALESCE(SUM(against), 0) x FROM u_matches WHERE universe = ? AND user_id = ?', u.id, id)!;
    const runs = all<Row>(`SELECT * FROM u_runs WHERE universe = ? AND user_id = ? AND done = 1 AND place <> 'abandoned' ORDER BY finished_at DESC LIMIT 12`, u.id, id).map((r): Card => ({ id: r.id, mode: r.mode, day: r.day, ranked: !!r.ranked, place: r.place!, points: r.points, matchIds: all<{ id: string }>('SELECT id FROM u_matches WHERE run_id = ? ORDER BY rowid', r.id).map(x => x.id) }));
    return { id, name: a.name, points: points(id), matches: m.n, wins: m.w, draws: m.d, goals: m.g, against: m.x, titles: one<{ n: number }>(`SELECT COUNT(*) n FROM u_runs WHERE universe = ? AND user_id = ? AND place = 'champion'`, u.id, id)!.n, runs };
  }
  return { id: u.id, revOf, board,
    get(p: string[], url: URL, who: User | undefined, signedIn: () => User): unknown {
      if (p.length === 1 && p[0] === 'me') return me(signedIn());
      if (p.length === 1 && p[0] === 'leaderboard') { const period = url.searchParams.get('period') ?? 'daily', mode = url.searchParams.get('mode') ?? 'all'; if (!['daily', 'weekly', 'all'].includes(period) || !['all', ...MODES].includes(mode)) return fail(400, 'Unknown leaderboard'); return board(period, mode, who?.id); }
      if (p.length === 2 && p[0] === 'runs') return show(own(get(p[1]!), signedIn()));
      if (p.length === 2 && p[0] === 'matches') return match(p[1]!, who?.id);
      if (p.length === 2 && p[0] === 'profile') return profile(p[1] === 'me' ? signedIn().id : p[1]!);
      return fail(404, 'Not found');
    },
    start: (who: User, mode: unknown) => MODES.includes(mode as ModeId) ? start(who, mode as ModeId) : fail(400, 'Unknown mode'), act };
}
