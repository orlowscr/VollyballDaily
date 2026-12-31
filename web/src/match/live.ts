/** Player numbers rebuilt from the rallies already watched, so the live table never gives the result away. */
import type { MatchEvent, MatchResult, Rally, Side } from '../../../shared/types.ts';
export interface Live { id: string; side: Side; points: number; kills: number; attempts: number; errors: number; blocks: number; aces: number; serves: number; serveErrors: number; digs: number; receptions: number; perfect: number; assists: number }
export function liveLines(m: MatchResult, upTo: number): Live[] {
  const by = new Map<string, Live>(); ([0, 1] as Side[]).forEach(side => m.teams[side].lineup.forEach(l => by.set(side + l.player.id, { id: l.player.id, side, points: 0, kills: 0, attempts: 0, errors: 0, blocks: 0, aces: 0, serves: 0, serveErrors: 0, digs: 0, receptions: 0, perfect: 0, assists: 0 })));
  for (const r of m.rallies.slice(0, upTo)) { let set: MatchEvent | undefined; for (const e of r.events) { const l = by.get(e.side + (e.p ?? '')); if (!l) continue;
    if (e.t === 'serve') { l.serves++; if (e.r === 'ace') { l.aces++; l.points++; } if (e.r === 'error') l.serveErrors++; }
    if (e.t === 'receive') { l.receptions++; if (e.r === 'perfect') l.perfect++; }
    if (e.t === 'set') set = e; if (e.t === 'dig') l.digs++; if (e.t === 'block' && e.r === 'point') { l.blocks++; l.points++; }
    if (e.t === 'attack') { l.attempts++; if (e.r === 'error') l.errors++; if (e.r === 'kill') { l.kills++; l.points++; const s = set && by.get(set.side + set.p!); if (s) s.assists++; } } } }
  return [...by.values()];
}
const REASON: Record<string, string> = { kill: 'Kill by', ace: 'Ace by', block: 'Block by', serveError: 'Service error by', attackError: 'Attack error by' };
export const pointText = (r: Rally, name: (id: string) => string) => { const e = r.events.at(-1)!; return `${REASON[e.r ?? ''] ?? 'Point'} ${e.p ? name(e.p) : ''}`.trim(); };
export const goal = (m: MatchResult, set: number) => m.bestOf === 5 && set === 4 ? 15 : m.points ?? 25;
/** What is at stake at a score, from sets and points already shown. */
export function stake(m: MatchResult, set: number, score: readonly [number, number], won: readonly [number, number]): { side: Side; match: boolean } | null {
  for (const s of [0, 1] as Side[]) if (score[s] >= goal(m, set) - 1 && score[s] > score[1 - s]!) return { side: s, match: won[s] === (m.bestOf - 1) / 2 }; return null;
}
