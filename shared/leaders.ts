/** Player numbers of a whole tournament, and who leads them. The same for every game: each one names its own columns. */
/** team -> player -> [matches played, sum of match ratings in tenths, the game's own columns...] */
export type Tally = Record<string, Record<string, number[]>>;
export interface Line { team: string; id: string; /** matches played */ m: number; /** average match rating, out of 10 */ rating: number; /** the game's own columns */ n: number[] }
/** Adds one player's match. */
export function count(t: Tally, team: string, id: string, rating: number, n: number[]) {
  const row = (t[team] ??= {})[id] ??= Array(n.length + 2).fill(0) as number[]; row[0]!++; row[1]! += Math.round(rating * 10); n.forEach((x, i) => { row[i + 2]! += x; });
}
export const linesOf = (t: Tally): Line[] => Object.entries(t).flatMap(([team, ps]) => Object.entries(ps).map(([id, [m, sum, ...n]]): Line => ({ team, id, m: m!, rating: sum! / m! / 10, n })));
/** Matches a player needs to be ranked ahead of those who played less: half of what the busiest played. */
export const enough = (all: Line[]) => Math.ceil(Math.max(0, ...all.map(l => l.m)) / 2);
/** Best average rating first. Somebody who went out early never stands above a player who kept it up. */
export function ranked(all: Line[]): Line[] { const min = enough(all); return [...all].sort((a, b) => Number(b.m >= min) - Number(a.m >= min) || b.rating - a.rating || b.m - a.m || (b.n[0] ?? 0) - (a.n[0] ?? 0) || (a.team + a.id).localeCompare(b.team + b.id)); }
/** Haikyuu's columns, in order. */
export const VOLLEY = ['points', 'kills', 'attempts', 'blocks', 'aces', 'digs', 'assists', 'receptions', 'goodReceptions'] as const;
/** Blue Lock's columns, in order. */
export const FOOTBALL = ['goals', 'assists', 'shots', 'onTarget', 'passes', 'completed', 'dribbles', 'tackles', 'intercepts', 'blocks'] as const;
export const values = <K extends string>(cols: readonly K[], l: Record<K, number>) => cols.map(k => l[k]);
