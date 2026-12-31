/** Online rooms: what both players' browsers and the server agree on. */
import type { Place } from './board.ts';
import type { StandingRow, Tournament } from './types.ts';
export type GameId = 'volleyball' | 'blue-lock';
/** duel: two people, one match. league: a draft for many people, bots on every free team, then a tournament. */
export type RoomKind = 'duel' | 'league';
export const METHODS = ['manual', 'draft', 'auction', 'dream', 'spin'] as const;
export type Method = typeof METHODS[number];
export const OPTIONS = {
  /** sets, Haikyuu only */ bestOf: [1, 3, 5], /** points a set is played to, Haikyuu only */ points: [15, 25], /** a level match, Blue Lock only */ level: ['extra', 'draw'],
  method: METHODS, duplicates: [false, true], /** who can be chosen */ pool: ['all', 'half', 'nostars'], /** seconds for one pick */ turn: [15, 30, 60], /** seconds without a bid before a player is sold */ lot: [10, 15, 20], /** share of the usual budget, percent */ budget: [50, 100, 200], /** minutes to build a team */ limit: [3, 5, 10],
} as const;
export type Settings = { -readonly [K in keyof typeof OPTIONS]: typeof OPTIONS[K][number] };
export const DEFAULTS: Settings = { bestOf: 3, points: 25, level: 'extra', method: 'draft', duplicates: false, pool: 'all', turn: 30, lot: 15, budget: 100, limit: 5 };
/** How a finished team lines up. Haikyuu: ids by slot, coach, gameplan, captain, ace. Blue Lock: ids by place, formation, tactic. */
export interface Setup { ids: string[]; coachId?: string; plan?: string; captainId?: string; aceId?: string; formation?: string; tactic?: string }
export type Phase = 'lobby' | 'select' | 'setup' | 'match' | 'cup';
export interface SeatView {
  id: string; name: string; host: boolean; you: boolean; bot: boolean; online: boolean; ready: boolean;
  /** hidden while a Dream Team is still private */ ids: string[]; count: number; rating?: number;
  /** auction */ money?: number; most?: number; passed?: boolean; prices?: Record<string, number>;
  /** your own only */ board?: Place[]; rerolls?: number; setup?: Setup;
}
export interface PickView { seat: string; id: string; /** the clock ran out, or a bot chose */ auto?: boolean }
export interface SpinView { seat: string; id: string; group: string; groups: string[]; names: string[] }
export interface AuctionView { lot: number; of: number; id: string; price: number; min: number; steps: number[]; leader?: string; log: { seat: string; amount: number }[]; /** the hammer has fallen */ over?: boolean; sold: { id: string; seat?: string; price: number }[] }
/** Where the match is for everybody: at server time `at` it stood at `pos` milliseconds, and it runs at `speed`. */
export interface Playback { id: string; at: number; pos: number; speed: Speed; /** who wants to go straight to the result */ skip: string[] }
export const SPEEDS = [1, 2, 4] as const;
export type Speed = typeof SPEEDS[number];
export const playhead = (p: Playback, now: number) => p.pos + (now - p.at) * p.speed;
export interface RoomView {
  code: string; game: GameId; kind: RoomKind; phase: Phase; tag: string; you: string; seats: SeatView[]; places: number; size: number; settings: Settings; notice?: string;
  /** when the clock runs out, and how long it ran, in milliseconds */ deadline?: number; span?: number;
  /** players that can be chosen */ pool?: string[]; order?: string[]; turn?: string; picks?: PickView[]; auction?: AuctionView; spins?: SpinView[]; /** nobody can spin before this moment */ from?: number;
  match?: Playback; last?: { names: [string, string]; score: [number, number]; winner: 0 | 1 | null };
  /** league: Haikyuu's tournament or Blue Lock's cup */ cup?: Tournament | object; played?: { round: number; matchId?: string };
}
export type RoomAction =
  | { type: 'settings'; set: Partial<Settings> } | { type: 'ready'; on: boolean } | { type: 'start' } | { type: 'kick'; seat: string }
  | { type: 'add' | 'remove'; id: string } | { type: 'pick'; id: string; n?: number } | { type: 'reroll'; id: string } | { type: 'confirm'; on: boolean }
  | { type: 'bid'; lot: number; amount: number } | { type: 'pass'; lot: number } | { type: 'spin'; n: number }
  | { type: 'setup'; setup: Setup } | { type: 'speed'; speed: Speed } | { type: 'skip' } | { type: 'next'; all?: boolean } | { type: 'again' };
export interface RoomCard { code: string; game: GameId; kind: RoomKind; phase: Phase; names: string[] }
export type { StandingRow };
/** Seat on the clock for a 0-based pick: A, B, B, A, A, B ... */
export const snakeAt = <T>(order: T[], n: number): T => { const r = Math.floor(n / order.length), i = n % order.length; return order[r % 2 ? order.length - 1 - i : i]!; };
/** ABCD-EFGH, without letters and digits that look alike. */
export const CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const cleanCode = (s: string) => { const c = s.toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length === 8 && [...c].every(x => CODE.includes(x)) ? `${c.slice(0, 4)}-${c.slice(4)}` : null; };
