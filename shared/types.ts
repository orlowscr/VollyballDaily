/** Shared data contracts. Everything here is plain JSON-serialisable data. */
import type { Body } from './body.ts';
import type { Tally } from './leaders.ts';
export type Pos = 'S' | 'OH' | 'OPP' | 'MB' | 'LI';
/** Six starters plus one substitute. A libero may only occupy SUB. */
export type Slot = 'S' | 'OH1' | 'OH2' | 'OPP' | 'MB1' | 'MB2' | 'SUB';
/** The six stats of the sheet, and the only ones in the game. gs = game sense. */
export type StatKey = 'pwr' | 'jmp' | 'sta' | 'gs' | 'tec' | 'spd';
export type Stats = Record<StatKey, number>; // 1-5, exactly as on the sheet
export type Skill = 'attack' | 'quick' | 'set' | 'block' | 'receive' | 'dig' | 'serve' | 'stamina';
export type PlanId = 'balanced' | 'aggressive' | 'wall' | 'fast' | 'serve' | 'reception' | 'power' | 'technical';

export interface School {
  id: string; name: string; short: string;
  /** The same neutral pair for every school; the UI has no school colours. */
  colors: [string, string];
  /** Too few players to enter as a school. Its players can still be drafted, bought and spun. */
  partial?: boolean;
}
export interface Player {
  id: string; name: string; schoolId: string; pos: Pos; stats: Stats;
  /** Sum of the six stats, 6-30, as on the sheet. */
  total: number;
  custom?: boolean; /** created players only */ body?: Body;
}

/** all | members (characters who triggered a synergy) | a position | captain | ace */
export type Scope = 'all' | 'members' | 'captain' | 'ace' | Pos;
export interface Effect { skill: Skill; pct: number; scope: Scope }

export interface Coach {
  id: string; name: string; schoolId: string;
  /** What this coach is known for, from the sheet. */
  specialty?: string;
  strengths: string[]; weaknesses: string[]; preferred: PlanId[];
  effects: Effect[];
  passive: { name: string; description: string; kind: PassiveKind; value: number };
}
export type PassiveKind =
  | 'timeoutReset'   // timeouts swing momentum toward us by value
  | 'lateSet'        // skill bonus once either side reaches 20 (13 in a decider)
  | 'comeback'       // skill bonus while trailing by 3+
  | 'freshLegs'      // less fatigue
  | 'steadyServe'    // fewer service errors
  | 'adapt'          // skill bonus grows with each completed set
  | 'planFit'        // gameplan fit is increased
  | 'chemistry'      // synergy bonuses are worth more (inside the cap)
  | 'underdog'       // skill bonus when the other side is rated higher
  | 'frontrunner';   // skill bonus while leading

export type SynergyCategory = 'school' | 'bond' | 'connection' | 'coach' | 'defense' | 'offense' | 'position' | 'special';
export type Condition =
  | { type: 'players'; ids: string[]; min?: number }      // named characters, min defaults to all
  | { type: 'sameSchool'; count: number; /** one schoolmate for each of these positions */ roles?: Pos[] }                 // any one school
  | { type: 'school'; schoolId: string; count: number }
  | { type: 'coachSchool'; count: number }                // players from the coach's school
  | { type: 'coach'; id: string }
  | { type: 'stat'; stat: StatKey; pos?: Pos[]; atLeast: number; count: number }
  | { type: 'distinctSchools'; count: number }
  | { type: 'plan'; ids: PlanId[] };
export interface Synergy {
  id: string; name: string; category: SynergyCategory; description: string;
  /** Every condition must hold. */
  conditions: Condition[]; effects: Effect[];
  /** Only the first active synergy of a group counts (tiers of one idea). */
  group?: string; icon: string;
}
export interface Gameplan {
  id: PlanId; name: string; summary: string; strengths: string[]; weaknesses: string[];
  effects: Effect[];
  serveRisk: number;   // -1..1
  attackRisk: number;  // -1..1
  quickShare: number;  // multiplies how often the middle is used
  fatigue: number;     // multiplies energy cost
  /** Stats this plan leans on; a poor fit weakens its strengths. */
  fit: { stat: StatKey; pos?: Pos[] }[];
  beats: PlanId[];
}

export interface LineupPlayer { slot: Slot; player: Player }
/** Everything the engine needs. Self-contained, so a stored setup can always be re-simulated. */
export interface TeamSetup {
  id: string; name: string; schoolId: string; colors: [string, string];
  coachId: string; captainId: string; aceId: string; plan: PlanId;
  lineup: LineupPlayer[];
  /** Who controls it, for display. */
  owner: 'user' | 'ai' | 'community';
  ownerName?: string;
}

/* ---------- match output ---------- */
export type Side = 0 | 1;
export type EventType = 'serve' | 'receive' | 'set' | 'attack' | 'block' | 'dig' | 'sub' | 'timeout' | 'point';
export interface MatchEvent {
  t: EventType; side: Side; p?: string; // acting player
  /** serve: in|ace|error. receive: perfect|ok|poor|fail. set: great|ok|poor. attack: kill|error|play|blocked.
   *  block: point|touch. dig: up. point: reason (kill|ace|block|serveError|attackError). sub: libero|sub|return */
  r?: string;
  /** set/attack style: quick|outside|opposite|pipe|tip */
  style?: string;
  /** ball lands or is contacted here: x 0-18 (side 0 is x<9), y 0-9 */
  to?: [number, number];
  p2?: string; // the player replaced, or the hitter being set / blocked
}
export interface Rally {
  set: number;           // 0-based
  score: [number, number]; // after the rally
  server: Side; serverId: string;
  /** player ids by rotation spot 1..6 (index 0..5) at the serve, liberos already in */
  on: [string[], string[]];
  events: MatchEvent[];
  winner: Side;
  momentum: number;      // -1..1, positive favours side 0
}
export interface PlayerLine {
  id: string; side: Side; points: number; kills: number; attempts: number; attackErrors: number;
  blocks: number; aces: number; serves: number; serveErrors: number; digs: number;
  receptions: number; goodReceptions: number; receptionErrors: number; assists: number;
  rating: number; energy: number;
}
export interface ActiveSynergy { id: string; name: string; icon: string; category: SynergyCategory; memberIds: string[]; effects: Effect[] }
export interface BonusLine { source: string; label: string; skill: Skill; pct: number; scope: string }
export interface TeamReport {
  /** 0-100 team ratings after every bonus */
  ratings: Record<'serve' | 'reception' | 'setting' | 'attack' | 'block' | 'defense', number>;
  overall: number; synergies: ActiveSynergy[]; bonuses: BonusLine[];
  planFit: number; // 0..1.2
}
export interface MatchSummary {
  winner: Side; sets: [number, number][]; setsWon: [number, number]; mvpId: string;
  lines: PlayerLine[]; longestRally: number;
}
export interface MatchResult extends MatchSummary {
  seed: string; bestOf: 1 | 3 | 5; /** points a set is played to, 25 when absent */ points?: 15; teams: [TeamSetup, TeamSetup];
  reports: [TeamReport, TeamReport]; rallies: Rally[];
}

/* ---------- tournaments ---------- */
export type FormatId = 'draft16' | 'auction6' | 'spin20' | 'schools16' | 'qualifier4' | 'nationals16';
export interface Fixture {
  id: string; a: string; b: string; bestOf: 3 | 5; label?: string;
  result?: { winner: Side; sets: [number, number][]; setsWon: [number, number]; mvpId: string };
  matchId?: string; // set when a full replay is stored
  /** gameplans the two teams played */ plans?: [PlanId, PlanId];
}
export interface StandingRow { teamId: string; w: number; l: number; sw: number; sl: number; pf: number; pa: number }
export interface Stage {
  id: string; name: string; kind: 'table' | 'knockout';
  /** table stages: one or more groups with how many advance */
  groups?: { name: string; teamIds: string[]; advance: number; table: StandingRow[] }[];
  rounds: { name: string; fixtures: Fixture[] }[];
}
export interface Tournament {
  /** online draft: the teams led by people, whose gameplans nobody else changes */ people?: string[];
  format: FormatId; seed: string; teams: TeamSetup[]; userTeamId: string;
  stages: Stage[]; stageIdx: number; roundIdx: number; done: boolean;
  /** stage id where each eliminated team stopped; champion -> 'champion', runner-up -> 'runnerUp' */
  placements: Record<string, string>;
  /** every player's numbers so far; absent in tournaments from before they were kept */ tally?: Tally;
  /** teams that qualified (qualifier4 only) */
  qualified?: string[];
}
