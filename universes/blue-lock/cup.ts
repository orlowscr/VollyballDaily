/** Tournaments: two groups of four or one league, then semi-finals and a final. Plain data in and out. */
import { simulate, type Match } from './engine.ts';
import { makeRng } from '../../shared/rng.ts';
import { count, FOOTBALL, values, type Tally } from '../../shared/leaders.ts';
import type { Formation, Side, TacticId } from './rules.ts';
export type Stage = 'groups' | 'league' | 'semi' | 'final';
export interface Fix { id: string; stage: Stage; round: number; group?: number; a: string; b: string; score?: [number, number]; extra?: boolean; decided?: boolean; win?: string | null; matchId?: string; /** formation and tactic of the two teams */ how?: [[Formation, TacticId], [Formation, TacticId]] }
export interface Row { id: string; w: number; d: number; l: number; gf: number; ga: number; pts: number }
export interface Cup { teams: Side[]; groups: string[][]; fixtures: Fix[]; stage: Stage; round: number; done: boolean; places: Record<string, string>; /** every player's numbers so far; absent in cups from before they were kept */ tally?: Tally }
export const STAGE: Record<Stage, string> = { groups: 'Group stage', league: 'League', semi: 'Semi-finals', final: 'Final' };
export const PLACE: Record<string, string> = { champion: 'Champion', runnerUp: 'Runner-up', semi: 'Semi-finalist', groups: 'Out in the group stage', league: 'Out in the league', abandoned: 'Ended early' };
function rounds(ids: string[]): [string, string][][] { const a = ids.length % 2 ? [...ids, ''] : [...ids], n = a.length, out: [string, string][][] = []; for (let r = 0; r < n - 1; r++) { const x: [string, string][] = []; for (let i = 0; i < n / 2; i++) { const p = a[i]!, q = a[n - 1 - i]!; if (p && q) x.push(r % 2 ? [q, p] : [p, q]); } out.push(x); a.splice(1, 0, a.pop()!); } return out; }
export function makeCup(teams: Side[], seed: string): Cup {
  const ids = makeRng(seed + ':draw').shuffle(teams.map(t => t.id)), two = teams.length === 8, groups = two ? [ids.slice(0, 4), ids.slice(4)] : [ids], stage: Stage = two ? 'groups' : 'league';
  return { teams, groups, stage, round: 0, done: false, places: {}, tally: {}, fixtures: groups.flatMap((g, k) => rounds(g).flatMap((r, i) => r.map(([a, b], j): Fix => ({ id: `${stage}-${k}-${i}-${j}`, stage, round: i, group: k, a, b })))) };
}
export function table(c: Cup, g: number): Row[] {
  const rows = new Map(c.groups[g]!.map(id => [id, { id, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }]));
  for (const f of c.fixtures) if (f.group === g && f.score) for (const [id, x, y] of [[f.a, f.score[0], f.score[1]], [f.b, f.score[1], f.score[0]]] as const) { const r = rows.get(id)!; r.gf += x; r.ga += y; if (x > y) { r.w++; r.pts += 3; } else if (x === y) { r.d++; r.pts++; } else r.l++; }
  return [...rows.values()].sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || c.groups[g]!.indexOf(a.id) - c.groups[g]!.indexOf(b.id));
}
export const current = (c: Cup) => c.done ? [] : c.fixtures.filter(f => f.stage === c.stage && f.round === c.round);
export const fixtureOf = (c: Cup, id: string) => current(c).find(f => f.a === id || f.b === id);
export const inPlayoffs = (c: Cup) => c.stage === 'semi' || c.stage === 'final';
export const through = (c: Cup) => c.groups.length === 2 ? 2 : 4;
/** Plays the current round. The match of `user` comes back in full. */
export function playRound(c: Cup, seed: string, user: string | string[], /** sees the matches of `user` */ each?: (m: Match, f: Fix) => void): { match?: Match; fix?: Fix } {
  let out: { match?: Match; fix?: Fix } = {}; const ko = inPlayoffs(c), team = (id: string) => c.teams.find(t => t.id === id)!;
  for (const f of current(c)) {
    const mine = Array.isArray(user) ? user.includes(f.a) || user.includes(f.b) : f.a === user || f.b === user, m = simulate([team(f.a), team(f.b)], `${seed}:${f.id}`, { knockout: ko, record: mine });
    f.how = [[m.teams[0].formation, m.teams[0].tactic], [m.teams[1].formation, m.teams[1].tactic]]; if (c.tally) for (const [i, l] of m.lines.entries()) { const t = m.teams[i < 5 ? 0 : 1]; count(c.tally, t.id, t.players[i % 5]!.id, l.rating, values(FOOTBALL, l)); }
    f.score = m.score; f.win = m.winner === null ? null : m.winner ? f.b : f.a; if (m.extra) f.extra = true; if (m.decided) f.decided = true; if (mine) { out = { match: m, fix: f }; each?.(m, f); }
  }
  const fx = current(c), lost = (f: Fix) => f.win === f.a ? f.b : f.a, tie = (stage: Stage, pairs: [string, string][]) => { c.stage = stage; c.round = 0; c.fixtures.push(...pairs.map(([a, b], i): Fix => ({ id: `${stage}-${i}`, stage, round: 0, a, b }))); };
  if (!ko) {
    if (c.fixtures.some(f => f.stage === c.stage && f.round > c.round)) { c.round++; return out; }
    const t = c.groups.map((_, g) => table(c, g)), n = through(c); for (const g of t) for (const r of g.slice(n)) c.places[r.id] = c.stage;
    tie('semi', t.length === 2 ? [[t[0]![0]!.id, t[1]![1]!.id], [t[1]![0]!.id, t[0]![1]!.id]] : [[t[0]![0]!.id, t[0]![3]!.id], [t[0]![1]!.id, t[0]![2]!.id]]);
  } else if (c.stage === 'semi') { for (const f of fx) c.places[lost(f)] = 'semi'; tie('final', [[fx[0]!.win!, fx[1]!.win!]]); }
  else { c.places[fx[0]!.win!] = 'champion'; c.places[lost(fx[0]!)] = 'runnerUp'; c.done = true; }
  return out;
}
