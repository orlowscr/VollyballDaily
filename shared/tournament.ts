/** Tournament formats, shared by every mode. Plain data in, plain data out; all matches go through simulateMatch. */
import type { Fixture, FormatId, MatchResult, PlanId, Stage, StandingRow, TeamSetup, Tournament } from './types.ts';
import { db } from './db.ts';
import { makeRng } from './rng.ts';
import { simulateMatch } from './engine.ts';
import { bestPlan } from './ai.ts';
import { count, values, VOLLEY } from './leaders.ts';

export const PLACEMENT_LABEL: Record<string, string> = { champion: 'Champion', runnerUp: 'Runner-up', semi: 'Semi-finalist', quarter: 'Quarter-finalist', r16: 'Round of 16', rumble: 'Rumble Stage', groups: 'Group Stage', qualifying: 'Qualifying', league: 'League Stage', qualified: 'Qualified', out: 'Did not qualify' };

const row = (teamId: string): StandingRow => ({ teamId, w: 0, l: 0, sw: 0, sl: 0, pf: 0, pa: 0 });
export function roundRobin(ids: string[]): [string, string][][] {
  const a = ids.length % 2 ? [...ids, ''] : [...ids], n = a.length, out: [string, string][][] = [];
  for (let r = 0; r < n - 1; r++) { const rd: [string, string][] = []; for (let i = 0; i < n / 2; i++) { const x = a[i]!, y = a[n - 1 - i]!; if (x && y) rd.push(r % 2 ? [y, x] : [x, y]); } out.push(rd); a.splice(1, 0, a.pop()!); }
  return out;
}
/** Wins, then set ratio, then point ratio; seed order settles exact ties. */
export function sortTable(t: StandingRow[], seedOrder: string[]): StandingRow[] {
  const ratio = (a: number, b: number) => b ? a / b : a ? 99 : 0;
  return [...t].sort((a, b) => b.w - a.w || ratio(b.sw, b.sl) - ratio(a.sw, a.sl) || ratio(b.pf, b.pa) - ratio(a.pf, a.pa) || seedOrder.indexOf(a.teamId) - seedOrder.indexOf(b.teamId));
}
function tableStage(id: string, name: string, groups: string[][], advance: number, maxRounds = 99): Stage {
  const rr = groups.map(g => roundRobin(g).slice(0, maxRounds)), n = Math.max(...rr.map(r => r.length));
  return { id, name, kind: 'table', groups: groups.map((g, i) => ({ name: groups.length > 1 ? `Group ${'ABCD'[i]}` : name, teamIds: g, advance, table: g.map(row) })),
    rounds: Array.from({ length: n }, (_, r) => ({ name: `Round ${r + 1}`, fixtures: rr.flatMap((x, gi) => (x[r] ?? []).map(([a, b], i): Fixture => ({ id: `${id}-${gi}-${r}-${i}`, a, b, bestOf: 3, ...(groups.length > 1 ? { label: `Group ${'ABCD'[gi]}` } : {}) }))) })) };
}
const koStage = (id: string, name: string, pairs: [string, string][], bestOf: 3 | 5 = 3): Stage => ({ id, name, kind: 'knockout', rounds: [{ name, fixtures: pairs.map(([a, b], i) => ({ id: `${id}-${i}`, a, b, bestOf })) }] });
/** Standard bracket order so seeds 1 and 2 can only meet in the final. */
export function bracketPairs(seeds: string[]): [string, string][] {
  let o = [0, 1]; while (o.length < seeds.length) { const n = o.length * 2; o = o.flatMap(i => [i, n - 1 - i]); }
  const p: [string, string][] = []; for (let i = 0; i < o.length; i += 2) p.push([seeds[o[i]!]!, seeds[o[i + 1]!]!]); return p;
}
/** `teams` must be in seed order. For spin20 the first eight are the seeds and the other twelve play qualifying. */
export function createTournament(format: FormatId, teams: TeamSetup[], userTeamId: string, seed: string, /** teams led by people in an online draft */ people?: string[]): Tournament {
  const size: Record<FormatId, number> = { draft16: 16, auction6: teams.length, spin20: 20, schools16: 16, qualifier4: 4, nationals16: 16 };
  if (teams.length < 4 || teams.length !== size[format] || new Set(teams.map(t => t.id)).size !== teams.length) throw new Error(`${format} needs ${Math.max(4, size[format])} different teams`);
  if (!teams.some(t => t.id === userTeamId)) throw new Error('The user team must take part');
  const ids = teams.map(t => t.id), rng = makeRng(seed + ':draw'); let first: Stage;
  const pots = (list: string[], g: number) => { const out: string[][] = Array.from({ length: g }, () => []); for (let i = 0; i < list.length; i += g) rng.shuffle(list.slice(i, i + g)).forEach((t, j) => out[j]!.push(t)); return out; };
  if (format === 'draft16' || format === 'schools16') first = tableStage('groups', 'Group Stage', pots(ids, 4), 2);
  else if (format === 'auction6') first = tableStage('league', 'League Stage', [ids], 4);
  else if (format === 'spin20') first = tableStage('qualifying', 'Qualifying', pots(ids.slice(8), 2), 4);
  else if (format === 'qualifier4') first = koStage('q1', 'Opening Round', [[ids[0]!, ids[3]!], [ids[1]!, ids[2]!]]);
  else first = koStage('r16', 'Round of 16', bracketPairs(ids));
  const t: Tournament = { format, seed, teams, userTeamId, stages: [first], stageIdx: 0, roundIdx: 0, done: false, placements: {}, tally: {}, ...(people ? { people } : {}) }; choosePlans(t); return t;
}
/**
 * Some computer teams adapt to the opponent's last gameplan as soon as a round is drawn, so the plan shown before a match is the plan played.
 * The user always chooses last, knowing it.
 */
function choosePlans(t: Tournament) {
  const rd = currentRound(t); if (!rd) return; const plan = new Map(t.teams.map(x => [x.id, x.plan]));
  for (const f of rd.fixtures) for (const [id, oid] of [[f.a, f.b], [f.b, f.a]] as const) if (id !== t.userTeamId && !t.people?.includes(id) && makeRng(`${t.seed}:${f.id}:${id}`)() <= .35) { const i = t.teams.findIndex(x => x.id === id); t.teams[i] = { ...t.teams[i]!, plan: bestPlan(t.teams[i]!, plan.get(oid)!) as PlanId }; }
}
export const team = (t: Tournament, id: string) => t.teams.find(x => x.id === id)!;
export const currentRound = (t: Tournament) => t.done ? null : t.stages[t.stageIdx]!.rounds[t.roundIdx]!;
export const userFixture = (t: Tournament) => currentRound(t)?.fixtures.find(f => f.a === t.userTeamId || f.b === t.userTeamId) ?? null;
export const userAlive = (t: Tournament) => !t.done && !(t.userTeamId in t.placements);

const loser = (f: Fixture) => f.result!.winner === 0 ? f.b : f.a, winner = (f: Fixture) => f.result!.winner === 0 ? f.a : f.b;
/**
 * Plays every fixture of the current round and moves on.
 * Returns the full result of the user's match, if they had one.
 */
export function playRound(t: Tournament, /** sees every match */ each?: (m: MatchResult, f: Fixture) => void): { userMatch?: MatchResult; fixture?: Fixture } {
  const rd = currentRound(t); if (!rd) throw new Error('This tournament is over');
  const st = t.stages[t.stageIdx]!; let out: { userMatch?: MatchResult; fixture?: Fixture } = {};
  for (const f of rd.fixtures) {
    const m = simulateMatch(team(t, f.a), team(t, f.b), f.bestOf, `${t.seed}:${f.id}`);
    f.result = { winner: m.winner, sets: m.sets, setsWon: m.setsWon, mvpId: m.mvpId };
    f.plans = [m.teams[0].plan, m.teams[1].plan]; if (t.tally) for (const l of m.lines) if (l.rating) count(t.tally, l.side ? f.b : f.a, l.id, l.rating, values(VOLLEY, l)); // no rating: he never touched the ball
    each?.(m, f); if (f.a === t.userTeamId || f.b === t.userTeamId) out = { userMatch: m, fixture: f };
    for (const g of st.groups ?? []) { if (!g.teamIds.includes(f.a)) continue; [f.a, f.b].forEach((id, s) => { const r = g.table.find(x => x.teamId === id)!, won = m.winner === s; r[won ? 'w' : 'l']++; r.sw += m.setsWon[s]!; r.sl += m.setsWon[1 - s]!; for (const p of m.sets) { r.pf += p[s]!; r.pa += p[1 - s]!; } }); g.table = sortTable(g.table, t.teams.map(x => x.id)); }
  }
  if (++t.roundIdx >= st.rounds.length) { t.roundIdx = 0; advance(t, st); }
  choosePlans(t); return out;
}
/** Plays the remaining rounds once the user is out, so the bracket and champion are complete. */
export function playOut(t: Tournament) { while (!t.done && !userAlive(t)) playRound(t); }

function advance(t: Tournament, st: Stage) {
  const next = (s: Stage) => { t.stages.push(s); t.stageIdx++; }, seeds = t.teams.map(x => x.id);
  if (st.kind === 'table') {
    const gs = st.groups!; for (const g of gs) g.table.slice(g.advance).forEach(r => { t.placements[r.teamId] = st.id; });
    const at = (g: number, i: number) => gs[g]!.table[i]!.teamId;
    if (t.format === 'draft16' && st.id === 'groups') return next(tableStage('rumble', 'Rumble Stage', [sortTable(gs.flatMap(g => g.table.slice(0, 2)), seeds).map(r => r.teamId)], 4, db.config.draft.rumbleRounds));
    if (t.format === 'schools16') return next(koStage('quarter', 'Quarter-finals', [[at(0, 0), at(1, 1)], [at(2, 0), at(3, 1)], [at(1, 0), at(0, 1)], [at(3, 0), at(2, 1)]]));
    if (t.format === 'spin20') { const q = [0, 1, 2, 3].flatMap(i => [at(0, i), at(1, i)]); return next(koStage('r16', 'Round of 16', bracketPairs([...seeds.slice(0, 8), ...q]))); }
    return next(koStage('semi', 'Semi-finals', [[at(0, 0), at(0, 3)], [at(0, 1), at(0, 2)]]));
  }
  const fx = st.rounds[0]!.fixtures;
  if (t.format === 'qualifier4') {
    if (st.id === 'q1') return next({ id: 'q2', name: 'Winners and Second Chance', kind: 'knockout', rounds: [{ name: 'Winners and Second Chance', fixtures: [{ id: 'q2-w', a: winner(fx[0]!), b: winner(fx[1]!), bestOf: 3, label: 'Winner qualifies' }, { id: 'q2-l', a: loser(fx[0]!), b: loser(fx[1]!), bestOf: 3, label: 'Loser is out' }] }] });
    if (st.id === 'q2') { t.qualified = [winner(fx[0]!)]; t.placements[t.qualified[0]!] = 'qualified'; t.placements[loser(fx[1]!)] = 'out'; return next({ ...koStage('q3', 'Last Ticket', [[loser(fx[0]!), winner(fx[1]!)]]), rounds: [{ name: 'Last Ticket', fixtures: [{ id: 'q3-0', a: loser(fx[0]!), b: winner(fx[1]!), bestOf: 3, label: 'Winner qualifies' }] }] }); }
    t.qualified!.push(winner(fx[0]!)); t.placements[winner(fx[0]!)] = 'qualified'; t.placements[loser(fx[0]!)] = 'out'; t.done = true; return;
  }
  if (st.id === 'final') { t.placements[winner(fx[0]!)] = 'champion'; t.placements[loser(fx[0]!)] = 'runnerUp'; t.done = true; return; }
  fx.forEach(f => { t.placements[loser(f)] = st.id; }); const w = fx.map(winner), pairs: [string, string][] = []; for (let i = 0; i < w.length; i += 2) pairs.push([w[i]!, w[i + 1]!]);
  const after = { r16: ['quarter', 'Quarter-finals'], quarter: ['semi', 'Semi-finals'], semi: ['final', 'Final'] }[st.id as 'r16']!;
  next(koStage(after[0]!, after[1]!, pairs, after[0] === 'final' ? 5 : 3));
}
