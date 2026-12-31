/** What travels between the Blue Lock pages and the server. */
import type { Side } from './rules.ts';
import type { Match } from './engine.ts';
import type { Action, ModeId, View } from './modes.ts';
export type { Action, ModeId, View };
export interface RunView { id: string; day: string; ranked: boolean; rev: number; view: View }
export interface ActionResponse { run: RunView; matchId?: string }
export interface StoredMatch { id: string; runId: string; stage: string; side: 0 | 1; mine: boolean; match: Match }
export interface Me { points: number; resetsAt: string; modes: Record<ModeId, { activeRunId?: string; rankedUsed: boolean; runsToday: number; best?: string }> }
export interface BoardRow { rank: number; userId: string; name: string; points: number; runs: number; titles: number; me?: boolean; /** the team of the best run counted here */ best?: BestTeam }
export interface BestTeam { mode: ModeId; day: string; points: number; team: Side }
export interface Card { id: string; mode: ModeId; day: string; ranked: boolean; place: string; points: number; matchIds: string[] }
export interface Profile { id: string; name: string; points: number; matches: number; wins: number; draws: number; goals: number; against: number; titles: number; runs: Card[] }
