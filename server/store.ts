/** All SQL lives here. Calls are synchronous, so a transaction can never interleave with another request. */
import { createHash, randomBytes } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { BestTeam, BoardRow, BuildStep, FieldSquad, GlobalStats, Me, ModeId, Profile, RunCard, StoredMatch } from '../shared/api.ts';
import { MODES } from '../shared/api.ts';
import type { MatchResult, Player, TeamSetup } from '../shared/types.ts';
import { db as catalog, STATS } from '../shared/db.ts';
import { addDays } from './clock.ts';
import { BOARD_SIZE } from './sheet.ts';
import { statusOf } from './modes/index.ts';
import type { Base, Out } from './modes/common.ts';

/** The little that the game needs from a database: node:sqlite as it is, or Cloudflare's behind server/worker.ts. */
export type SqlValue = string | number | null | Uint8Array;
export interface Statement { all(...a: SqlValue[]): unknown[]; get(...a: SqlValue[]): unknown; run(...a: SqlValue[]): { changes: number | bigint } }
export interface Sql { exec(text: string): void; prepare(text: string): Statement; close(): void; /** for databases that refuse a plain BEGIN */ transaction?<T>(fn: () => T): T }
/** File name and text, in order. */
export type Migrations = (readonly [string, string])[];

export interface User { id: string; name: string; guest: number; pass: string | null }
export interface Run { id: string; user_id: string; mode: ModeId; day: string; ranked: number; status: string; salt: string; state: string; rev: number }
export const newId = (n = 9) => randomBytes(n).toString('hex');
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const SESSION_MS = 90 * 86400_000;
/** Best result first. Abandoned runs are never ranked against anything. */
const ORDER = ['champion', 'runnerUp', 'semi', 'quarter', 'r16', 'rumble', 'groups', 'league', 'qualifying', 'out'];
const rankSql = (col: string) => `CASE ${col} ${ORDER.map((p, i) => `WHEN '${p}' THEN ${i}`).join(' ')} ELSE 99 END`;
const DONE = `status = 'done' AND placement <> 'abandoned'`;
type Usage = { id: string; uses: number; wins: number };

export type Store = ReturnType<typeof openStore>;
export function openStore(sql: Sql, migrations: Migrations) {
  const cache = new Map<string, Statement>();
  const q = (text: string) => { let s = cache.get(text); if (!s) cache.set(text, s = sql.prepare(text)); return s; };
  const all = <T>(text: string, ...a: SqlValue[]) => q(text).all(...a) as T[];
  const one = <T>(text: string, ...a: SqlValue[]) => q(text).get(...a) as T | undefined;
  const run = (text: string, ...a: SqlValue[]) => q(text).run(...a);
  const tx = <T>(fn: () => T): T => { if (sql.transaction) return sql.transaction(fn); sql.exec('BEGIN IMMEDIATE'); try { const r = fn(); sql.exec('COMMIT'); return r; } catch (e) { sql.exec('ROLLBACK'); throw e; } };

  sql.exec('CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)');
  for (const [name, text] of migrations) tx(() => {
    if (one('SELECT 1 FROM migrations WHERE name = ?', name)) return; sql.exec(text); run('INSERT INTO migrations VALUES (?, ?)', name, Date.now()); });
  // Another cast than last time: runs in progress may refer to people who are gone, so they are closed. Everything finished stays.
  const cast = createHash('sha256').update(JSON.stringify([[...catalog.players.values()].map(p => [p.id, p.schoolId, p.pos, STATS.map(k => p.stats[k])]), [...catalog.coaches.keys()], [...catalog.schools.keys()]])).digest('hex');
  tx(() => { const before = one<{ value: string }>(`SELECT value FROM meta WHERE key = 'cast'`)?.value; if (before === cast) return;
    if (before) { run(`UPDATE runs SET status = 'done', placement = 'abandoned', finished_at = ?, old = 1 WHERE status <> 'done'`, Date.now()); run('DELETE FROM daily_field'); }
    run(`INSERT INTO meta VALUES ('cast', ?) ON CONFLICT DO UPDATE SET value = excluded.value`, cast); });

  /* ---------- accounts ---------- */
  const user = (id: string) => one<User>('SELECT id, name, guest, pass FROM users WHERE id = ?', id);
  const userByName = (name: string) => one<User>('SELECT id, name, guest, pass FROM users WHERE name_key = ?', name.toLowerCase());
  const createUser = (name: string, pass: string | null, now: number) => { const id = newId(); run('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?)', id, name, name.toLowerCase(), pass ? 0 : 1, pass, now); return id; };
  const upgradeGuest = (id: string, name: string, pass: string) => run('UPDATE users SET name = ?, name_key = ?, pass = ?, guest = 0 WHERE id = ? AND guest = 1', name, name.toLowerCase(), pass, id).changes === 1;
  const openSession = (userId: string, now: number) => { const token = randomBytes(32).toString('base64url'); run('DELETE FROM sessions WHERE expires_at < ?', now); run('INSERT INTO sessions VALUES (?, ?, ?)', hash(token), userId, now + SESSION_MS); return token; };
  const sessionUser = (token: string, now: number) => one<User>('SELECT u.id, u.name, u.guest, u.pass FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?', hash(token), now);
  const closeSession = (token: string) => run('DELETE FROM sessions WHERE token_hash = ?', hash(token));

  function streaks(userId: string, today: string) {
    const days = all<{ day: string }>(`SELECT DISTINCT day FROM runs WHERE user_id = ? AND ranked = 1 AND ${DONE} ORDER BY day`, userId).map(r => r.day);
    let n = 0, best = 0, prev = ''; for (const d of days) { n = prev && addDays(prev, 1) === d ? n + 1 : 1; best = Math.max(best, n); prev = d; }
    return { streak: prev === today || prev === addDays(today, -1) ? n : 0, bestStreak: best };
  }
  const pointsOf = (userId: string) => one<{ n: number }>('SELECT COALESCE(SUM(points), 0) n FROM rewards WHERE user_id = ?', userId)!.n;
  function me(userId: string, today: string, resetsAt: string, timezone: string): Me {
    const u = user(userId)!, rows = all<{ mode: ModeId; ranked: number; n: number }>('SELECT mode, SUM(ranked) ranked, COUNT(*) n FROM runs WHERE user_id = ? AND day = ? GROUP BY mode', userId, today);
    const active = all<{ id: string; mode: ModeId }>(`SELECT id, mode FROM runs WHERE user_id = ? AND status <> 'done'`, userId);
    const best = all<{ mode: ModeId; p: number }>(`SELECT mode, MIN(${rankSql('placement')}) p FROM runs WHERE user_id = ? AND day = ? AND ${DONE} GROUP BY mode`, userId, today);
    return { id: u.id, name: u.name, guest: !!u.guest, points: pointsOf(userId), ...streaks(userId, today), today: { day: today, resetsAt, timezone,
      modes: Object.fromEntries(MODES.map(m => { const r = rows.find(x => x.mode === m); return [m, { rankedUsed: (r?.ranked ?? 0) >= catalog.config.rankedRunsPerDay, runsToday: r?.n ?? 0, activeRunId: active.find(x => x.mode === m)?.id, bestPlacement: ORDER[best.find(x => x.mode === m)?.p ?? 99] }]; })) as Me['today']['modes'] } };
  }

  /* ---------- runs ---------- */
  /** Runs from before the current cast count for points and boards but can no longer be opened. */
  const getRun = (id: string) => one<Run>('SELECT id, user_id, mode, day, ranked, status, salt, state, rev FROM runs WHERE id = ? AND old = 0', id);
  const revOf = (id: string) => one<{ rev: number }>('SELECT rev FROM runs WHERE id = ?', id)?.rev;
  const activeRun = (userId: string, mode: ModeId) => one<Run>(`SELECT id, user_id, mode, day, ranked, status, salt, state, rev FROM runs WHERE user_id = ? AND mode = ? AND status <> 'done'`, userId, mode);
  /** Attempts are unlimited; only the first ones started by an account that day are ranked, whatever became of them. */
  const rankedLeft = (u: User, mode: ModeId, day: string) => !u.guest && one<{ n: number }>('SELECT COUNT(*) n FROM runs WHERE user_id = ? AND mode = ? AND day = ? AND ranked = 1', u.id, mode, day)!.n < catalog.config.rankedRunsPerDay;
  const insertRun = (r: Omit<Run, 'status' | 'rev' | 'state'>, state: Base, now: number) => run(`INSERT INTO runs (id, user_id, mode, day, ranked, status, salt, state, started_at) VALUES (?, ?, ?, ?, ?, 'building', ?, ?, ?)`, r.id, r.user_id, r.mode, r.day, r.ranked, r.salt, JSON.stringify(state), now);
  /** Writes everything one action caused. Must run inside `tx`. Returns false when someone else changed the run first. */
  function saveAction(r: Run, out: Out, today: string, now: number): boolean {
    const s = out.state, done = s.result, team = s.tournament?.teams.find(t => t.id === s.tournament!.userTeamId);
    if (run('UPDATE runs SET state = ?, status = ?, rev = rev + 1 WHERE id = ? AND rev = ?', JSON.stringify(s), statusOf(s), r.id, r.rev).changes !== 1) return false;
    if (out.custom) run('INSERT INTO custom_players VALUES (?, ?, ?, ?)', out.custom.id, r.user_id, JSON.stringify(out.custom), now);
    for (const m of [...out.match ? [out.match] : [], ...out.skipped ?? []]) saveMatch(r, m, now);
    if (done && r.status !== 'done') {
      run('UPDATE runs SET finished_at = ?, placement = ?, points = ?, team = ? WHERE id = ?', now, done.placement, done.points, team ? JSON.stringify(team) : null, r.id);
      if (r.ranked) for (const b of done.breakdown) run('INSERT INTO rewards VALUES (?, ?, ?, ?, ?, ?)', r.id, b.label, r.user_id, r.mode, r.day, b.points);
    }
    if (out.submit) run('INSERT INTO submissions VALUES (?, ?, ?, ?, ?, ?, ?)', r.id, r.user_id, today, done!.placement, done!.points, JSON.stringify({ ...team, built: s.steps }), now);
    return true;
  }
  function saveMatch(r: Run, m: NonNullable<Out['match']>, now: number) {
    const x = m.result, won = x.winner === m.side ? 1 : 0, t = x.teams[m.side], rep = x.reports[m.side], top = x.lines.filter(l => l.side === m.side).sort((a, b) => b.points - a.points)[0]!;
    run('INSERT INTO matches VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)', m.id, r.id, r.user_id, m.stage, won, now, x.longestRally, x.reports[1 - m.side]!.overall - rep.overall, t.lineup.find(l => l.player.id === top.id)!.player.name, top.points, gzipSync(JSON.stringify(x)));
    const use = (kind: string, id: string) => run('INSERT INTO usage VALUES (?, ?, ?, 1, ?) ON CONFLICT DO UPDATE SET uses = uses + 1, wins = wins + excluded.wins', r.user_id, kind, id, won);
    for (const l of t.lineup) if (!l.player.custom) use('player', l.player.id); for (const y of rep.synergies) use('synergy', y.id); use('coach', t.coachId); use('plan', t.plan);
  }
  /** Replays of an unfinished run belong to its owner; afterwards anyone may watch them. */
  function getMatch(id: string, viewer?: string): StoredMatch | 'private' | undefined {
    const m = one<{ run_id: string; stage: string; user_id: string; status: string; log: Uint8Array }>('SELECT m.run_id, m.stage, m.user_id, r.status, m.log FROM matches m JOIN runs r ON r.id = m.run_id WHERE m.id = ? AND m.old = 0', id);
    if (!m) return; if (m.status !== 'done' && m.user_id !== viewer) return 'private';
    return { id, runId: m.run_id, stage: m.stage, result: { ...JSON.parse(gunzipSync(m.log).toString()) as MatchResult, seed: '' } };
  }

  /* ---------- shared daily field ---------- */
  const fields = new Map<string, FieldSquad[]>();
  const savedField = (day: string) => { const hit = fields.get(day); if (hit) return hit; const r = one<{ squads: string }>('SELECT squads FROM daily_field WHERE day = ?', day); if (!r) return; const f = JSON.parse(r.squads) as FieldSquad[]; if (fields.size > 8) fields.clear(); fields.set(day, f); return f; };
  const saveField = (day: string, f: FieldSquad[], now: number) => { run('INSERT OR IGNORE INTO daily_field VALUES (?, ?, ?)', day, JSON.stringify(f), now); };
  /** Best submission per account for a day, best first. */
  function submissions(day: string) {
    const seen = new Set<string>();
    return all<{ run_id: string; user_id: string; name: string; placement: string; team: string }>(`SELECT s.run_id, s.user_id, u.name, s.placement, s.team FROM submissions s JOIN users u ON u.id = s.user_id WHERE s.day = ? AND u.guest = 0 AND (SELECT old FROM runs WHERE id = s.run_id) = 0 ORDER BY ${rankSql('s.placement')}, s.points DESC, s.created_at, s.run_id`, day)
      .filter(r => !seen.has(r.user_id) && seen.add(r.user_id)).map(r => { const { built, ...team } = JSON.parse(r.team) as TeamSetup & { built?: BuildStep[] }; return { runId: r.run_id, owner: r.name, placement: r.placement, team: team as TeamSetup, built }; });
  }
  function ranking(r: Run) {
    const rows = all<{ id: string }>(`SELECT id FROM runs WHERE mode = 'spin' AND day = ? AND ranked = 1 AND ${DONE} ORDER BY ${rankSql('placement')}, points DESC, finished_at, id`, r.day), i = rows.findIndex(x => x.id === r.id); if (i < 0) return;
    const sub = one<{ day: string }>('SELECT day FROM submissions WHERE run_id = ?', r.id), next = sub && savedField(addDays(sub.day, 1));
    const seedChance = next?.some(f => f.teamId === `sq-${r.id}` && f.seed) ? 'locked' as const : i < 8 ? 'strong' as const : i < 19 ? 'possible' as const : 'unlikely' as const;
    return { rank: i + 1, of: rows.length, seedChance };
  }

  /* ---------- boards, profiles, stats ---------- */
  /** The team of an account's best ranked run. Runs from before the current cast have none to show. */
  function bestTeam(userId: string, from: string, to: string, mode: ModeId | 'all'): BestTeam | undefined {
    const r = one<{ mode: ModeId; day: string; points: number; team: string }>(`SELECT mode, day, points, team FROM runs WHERE user_id = ? AND day BETWEEN ? AND ? AND (? = 'all' OR mode = ?) AND ranked = 1 AND old = 0 AND team IS NOT NULL AND ${DONE} ORDER BY points DESC, finished_at DESC, id LIMIT 1`, userId, from, to, mode, mode);
    return r && { ...r, team: JSON.parse(r.team) as TeamSetup };
  }
  function leaderboard(from: string, to: string, mode: ModeId | 'all', meId?: string, limit = BOARD_SIZE) {
    const rows = all<{ userId: string; name: string; points: number; runs: number; titles: number }>(`WITH p AS (SELECT run_id, SUM(points) pts FROM rewards WHERE day BETWEEN ?1 AND ?2 GROUP BY run_id)
      SELECT r.user_id userId, u.name, SUM(COALESCE(p.pts, 0)) points, COUNT(*) runs, SUM(r.placement = 'champion') titles FROM runs r JOIN users u ON u.id = r.user_id LEFT JOIN p ON p.run_id = r.id
      WHERE r.day BETWEEN ?1 AND ?2 AND (?3 = 'all' OR r.mode = ?3) AND r.ranked = 1 AND r.${DONE.replace('placement', 'r.placement')} AND u.guest = 0
      GROUP BY r.user_id ORDER BY points DESC, titles DESC, runs, MAX(r.finished_at), r.user_id`, from, to, mode).map((r, i): BoardRow => ({ rank: i + 1, ...r, ...(r.userId === meId ? { me: true } : {}) }));
    const full = (r: BoardRow): BoardRow => ({ ...r, best: bestTeam(r.userId, from, to, mode) }), mine = rows.find(r => r.me);
    return { rows: rows.slice(0, limit).map(full), me: mine && full(mine) };
  }
  type CardRow = { id: string; mode: ModeId; day: string; ranked: number; placement: string; label: string; points: number; team: string | null; finished_at: number };
  const cards = (where: string, order: string, limit: number, ...a: SqlValue[]) => all<CardRow>(`SELECT r.id, r.mode, r.day, r.ranked, r.placement, json_extract(r.state, '$.result.label') label, r.points, r.team, r.finished_at FROM runs r JOIN users u ON u.id = r.user_id WHERE r.old = 0 AND r.status = 'done' AND r.placement <> 'abandoned' AND ${where} ORDER BY ${order} LIMIT ${limit}`, ...a)
    .map((r): RunCard => ({ id: r.id, mode: r.mode, day: r.day, ranked: !!r.ranked, placement: r.placement, label: r.label, points: r.points, team: r.team ? JSON.parse(r.team) as TeamSetup : undefined, at: new Date(r.finished_at).toISOString(), matchIds: all<{ id: string }>('SELECT id FROM matches WHERE run_id = ? ORDER BY rowid', r.id).map(m => m.id) }));
  const recentRuns = (userId: string, n = 6) => cards('r.user_id = ?', 'r.finished_at DESC', n, userId);
  const champions = (n = 6) => cards(`r.ranked = 1 AND r.placement = 'champion' AND u.guest = 0`, 'r.finished_at DESC', n);
  const listed = (kind: string, id: string) => kind === 'player' ? catalog.players.has(id) : kind === 'coach' ? catalog.coaches.has(id) : kind === 'plan' ? catalog.plans.has(id as never) : catalog.synergies.some(s => s.id === id);
  const sound = (p: Player) => STATS.every(k => p.stats?.[k] >= 1 && p.stats[k] <= 5);
  function profile(id: string, today: string): Profile | undefined {
    const u = user(id); if (!u) return;
    const w = one<{ n: number; w: number; rally: number | null; gap: number | null }>('SELECT COUNT(*) n, COALESCE(SUM(won), 0) w, MAX(longest_rally) rally, MAX(CASE WHEN won THEN rating_gap END) gap FROM matches WHERE user_id = ?', id)!;
    const top = one<{ top_scorer: string; top_points: number }>('SELECT top_scorer, top_points FROM matches WHERE user_id = ? AND old = 0 ORDER BY top_points DESC LIMIT 1', id), high = one<{ n: number | null }>('SELECT MAX(points) n FROM runs WHERE user_id = ?', id)!.n;
    const rows = all<{ mode: ModeId; placement: string; n: number }>(`SELECT mode, placement, COUNT(*) n FROM runs WHERE user_id = ? AND ${DONE} GROUP BY mode, placement`, id), placements: Record<string, number> = {}; for (const r of rows) placements[r.placement] = (placements[r.placement] ?? 0) + r.n;
    const uses = (kind: string) => all<Usage>('SELECT item_id id, uses, wins FROM usage WHERE user_id = ? AND kind = ? ORDER BY uses DESC, wins DESC, item_id', id, kind).filter(x => listed(kind, x.id)).slice(0, 8), records: Profile['records'] = [];
    if (top) records.push({ label: 'Most points in a match', value: `${top.top_points} by ${top.top_scorer}` }, { label: 'Longest rally', value: `${w.rally} touches` });
    if (w.gap && w.gap > 0) records.push({ label: 'Biggest upset', value: 'Beat a stronger team', rating: w.gap }); if (high) records.push({ label: 'Best ranked run', value: `${high} Rally Points` });
    return { id, name: u.name, points: pointsOf(id), ...streaks(id, today), matches: w.n, wins: w.w, losses: w.n - w.w, titles: placements.champion ?? 0, placements,
      byMode: Object.fromEntries(MODES.map(m => { const x = rows.filter(r => r.mode === m); return [m, { runs: x.reduce((a, r) => a + r.n, 0), titles: x.find(r => r.placement === 'champion')?.n ?? 0, best: ORDER.find(p => x.some(r => r.placement === p)) }]; })) as Profile['byMode'],
      topPlayers: uses('player'), topSynergies: uses('synergy'), records, bestRuns: cards('r.user_id = ?', `${rankSql('r.placement')}, r.points DESC, r.finished_at DESC`, 5, id), recentRuns: recentRuns(id, 10),
      customPlayers: all<{ player: string }>('SELECT player FROM custom_players WHERE user_id = ? ORDER BY created_at DESC LIMIT 50', id).map(r => JSON.parse(r.player) as Player).filter(sound) };
  }
  function stats(): GlobalStats {
    const uses = (kind: string) => all<Usage>('SELECT item_id id, SUM(uses) uses, SUM(wins) wins FROM usage WHERE kind = ? GROUP BY item_id ORDER BY uses DESC, item_id', kind).filter(x => listed(kind, x.id));
    return { matches: one<{ n: number }>('SELECT COUNT(*) n FROM matches')!.n, players: uses('player'), synergies: uses('synergy'), coaches: uses('coach'), plans: uses('plan') };
  }
  return { tx, user, userByName, createUser, upgradeGuest, openSession, sessionUser, closeSession, me, getRun, revOf, activeRun, rankedLeft, insertRun, saveAction, getMatch, savedField, saveField, submissions, ranking, leaderboard, recentRuns, champions, profile, stats, raw: sql, close: () => { cache.clear(); sql.close(); } };
}
