import type { LineupPlayer, Player, Pos, Slot, TeamSetup } from './types.ts';
import { db } from './db.ts';
export const STARTERS: Slot[] = ['S', 'OH1', 'OH2', 'OPP', 'MB1', 'MB2'];
export const SLOTS: Slot[] = [...STARTERS, 'SUB'];
export const slotPos = (s: Slot): Pos | null => s === 'SUB' ? null : s.replace(/\d/, '') as Pos;
const NEED: Record<Pos, number> = { S: 1, OH: 2, OPP: 1, MB: 2, LI: 0 };
export const POSITIONS: Pos[] = ['S', 'OH', 'OPP', 'MB', 'LI'];

/** First open slot this position may take: its starting slot, else the bench. Liberos only ever go to SUB. */
export function openSlot(lineup: LineupPlayer[], pos: Pos): Slot | null {
  const used = new Set(lineup.map(l => l.slot));
  return STARTERS.find(s => !used.has(s) && slotPos(s) === pos) ?? (used.has('SUB') ? null : 'SUB');
}
export const openPositions = (lineup: LineupPlayer[]): Pos[] => POSITIONS.filter(p => openSlot(lineup, p));
export function addPlayer(lineup: LineupPlayer[], player: Player): LineupPlayer[] {
  if (lineup.some(l => l.player.id === player.id)) throw new Error('That player is already on the team');
  const slot = openSlot(lineup, player.pos); if (!slot) throw new Error(`No open slot for a ${player.pos}`);
  return [...lineup, { slot, player }];
}
const missing = (l: LineupPlayer[], pos: Pos) => NEED[pos] - l.filter(x => x.slot !== 'SUB' && x.player.pos === pos).length;
/**
 * Shared-pool safety: may this team take this player without leaving some team unable to field a legal six?
 * Used by the draft and the auction, for users and AI alike.
 */
export function canTake(player: Player, mine: LineupPlayer[], others: LineupPlayer[][], pool: Player[]): boolean {
  const slot = openSlot(mine, player.pos); if (!slot) return false;
  if (slot !== 'SUB') return true;
  if (player.pos === 'LI') return true;
  const left = pool.filter(p => p.pos === player.pos && p.id !== player.id).length;
  const owed = [mine, ...others].reduce((n, l) => n + Math.max(0, missing(l, player.pos)), 0);
  return left >= owed;
}
/** Every rule a line-up must satisfy before the engine will accept it. */
export function lineupErrors(lineup: LineupPlayer[]): string[] {
  const e: string[] = [], bySlot = new Map(lineup.map(l => [l.slot, l.player]));
  if (lineup.length !== 7 || bySlot.size !== 7) e.push('A team needs six starters and one substitute');
  if (new Set(lineup.map(l => l.player.id)).size !== lineup.length) e.push('A player appears twice');
  for (const s of STARTERS) { const p = bySlot.get(s); if (!p) e.push(`${s} is empty`); else if (p.pos !== slotPos(s)) e.push(`${p.name} (${p.pos}) cannot start at ${s}`); }
  const sub = bySlot.get('SUB'); if (!sub) e.push('The substitute is missing'); else if (!POSITIONS.includes(sub.pos)) e.push(`${sub.name} is not a player`);
  return e;
}
export function teamErrors(t: TeamSetup): string[] {
  const e = lineupErrors(t.lineup), ids = t.lineup.map(l => l.player.id);
  if (!db.coaches.has(t.coachId)) e.push('Unknown coach');
  if (!db.plans.has(t.plan)) e.push('Unknown gameplan');
  if (!ids.includes(t.captainId)) e.push('The captain must be on the team');
  if (!ids.includes(t.aceId)) e.push('The ace must be on the team');
  else if (t.lineup.find(l => l.player.id === t.aceId)!.slot === 'SUB') e.push('The ace must be a starter');
  return e;
}
/** Swap the bench player with a starter of the same position. */
export function swapSub(lineup: LineupPlayer[], starterSlot: Slot): LineupPlayer[] {
  const sub = lineup.find(l => l.slot === 'SUB'), st = lineup.find(l => l.slot === starterSlot);
  if (!sub || !st || st === sub) throw new Error('Nothing to swap');
  if (sub.player.pos !== st.player.pos) throw new Error('The substitute plays a different position');
  return lineup.map(l => l === sub ? { slot: starterSlot, player: sub.player } : l === st ? { slot: 'SUB' as Slot, player: st.player } : l);
}
