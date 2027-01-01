/** HTTP contract between server/ and web/. Both sides import these types; neither redefines them. */
import type { Place } from './board.ts';
import type { Body, BodyKey } from './body.ts';
import type { Fixture, LineupPlayer, MatchResult, PlanId, Player, Pos, Slot, StatKey, TeamSetup, Tournament } from './types.ts';
export type ModeId = 'auction' | 'draft' | 'spin' | 'create' | 'dream';
export const MODES: ModeId[] = ['draft', 'auction', 'spin', 'create', 'dream'];

/* ---------- account ---------- */
export interface Me {
  id: string; name: string; guest: boolean; points: number; streak: number; bestStreak: number;
  /** Attempts are unlimited. `rankedUsed` tells whether today's leaderboard run has been started. */
  today: { day: string; resetsAt: string; timezone: string; modes: Record<ModeId, { rankedUsed: boolean; runsToday: number; activeRunId?: string; bestPlacement?: string }> };
}
/* ---------- runs ---------- */
export interface RunView {
  /** Revision. Send it back in the action body; a stale one gets 409, so a late double click cannot act twice. */
  rev: number;
  id: string; mode: ModeId; day: string; ranked: boolean; status: 'building' | 'tournament' | 'done';
  /** Current step of the mode, see each view below. Shared last steps: 'lineup' then 'tournament' then 'done'. */
  step: string;
  view: DraftView | AuctionView | SpinView | CreateView | DreamView;
  /** Present from the 'tournament' step. `seed` is always blanked while it could reveal future results. */
  tournament?: Tournament; userFixture?: Fixture | null;
  matchIds: string[]; lastMatchId?: string;
  result?: { placement: string; label: string; points: number; breakdown: { label: string; points: number }[]; achievements: string[] };
}
/** Fields every mode exposes for the user's squad. */
export interface SquadView {
  teamName: string; schoolId?: string; coachId?: string; lineup: LineupPlayer[]; openPositions: Pos[];
  captainId?: string; aceId?: string; plan?: PlanId;
}
export interface RivalView { id: string; name: string; schoolId: string; coachId?: string; lineup: LineupPlayer[]; captainId?: string; aceId?: string; plan?: PlanId;
  /** How this opponent was built, in order, by the same rules as the user. Shown when scouting. */ built?: BuildStep[] }
/** One step of a build: a drafted, bought, spun or chosen player; a coach; or, in Create, a stat, height or weight taken from a character. */
export interface BuildStep { kind: 'player' | 'coach' | 'stat'; id: string; price?: number; stat?: StatKey | BodyKey; value?: number }

/** steps: school -> coach -> draft -> lineup -> tournament -> done */
export interface DraftView extends SquadView {
  kind: 'draft'; position?: number; /** team ids in first-round order */ order: string[]; userTeamId: string;
  coachPool: string[]; rivals: RivalView[];
  picks: { overall: number; round: number; teamId: string; playerId: string }[];
  /** overall pick number now on the clock (1-based) and players still on the board, with whether the user may take them */
  onClock?: number; pool: string[]; blocked: string[];
}
/** steps: coach -> auction -> freeAgents -> lineup -> tournament -> done */
export interface AuctionView extends SquadView {
  kind: 'auction'; coachPool: string[]; budget: number; userTeamId: string; /** most the user may bid and still fill the roster */ maxBid: number;
  rivals: (RivalView & { budget: number; personality: string; personalityNote: string })[];
  lot?: { index: number; total: number; playerId: string; high: number; highTeamId: string | null; minNext: number; canBid: boolean; reason?: string; deadline: string; history: { teamId: string; amount: number }[] };
  upcoming: Record<Pos, number>; sold: { playerId: string; teamId: string; price: number }[]; unsold: string[]; freeAgents: string[];
}
/** steps: school (pull) -> wheel (spin) -> ... -> coachPull? -> lineup -> tournament -> done */
export interface SpinView extends SquadView {
  kind: 'spin'; round: number; schoolSpun?: string;
  /** everything on the current wheel, in wheel order */ wheel: { type: 'player' | 'coach'; id: string }[];
  /** last landings, so the UI can animate to a result the server already decided */
  lastSchool?: { schoolId: string; reel: string[] }; lastSpin?: { type: 'player' | 'coach'; id: string; wheel: { type: 'player' | 'coach'; id: string }[] };
  field: FieldSquad[]; submitted: boolean; ranking?: { rank: number; of: number; seedChance: 'locked' | 'strong' | 'possible' | 'unlikely' };
}
export interface FieldSquad { teamId: string; seed: number | null; team: TeamSetup; owner: string; placement: string; /** true when the computer spun it */ house: boolean; built?: BuildStep[] }
export type TakeKey = StatKey | BodyKey;
/** steps: setup -> spin -> take -> ... -> sign -> lineup -> tournament -> done */
export interface CreateView extends SquadView {
  kind: 'create'; rivals: RivalView[]; name?: string; pos?: Pos; body?: Body; spinsTotal: number; spinsUsed: number; rerollsLeft: number;
  landed?: string; /** height and weight of the landed player */ landedBody?: Body; /** the reel shown while spinning, landed player last */ reel?: string[];
  taken: { key: TakeKey; value: number; fromId: string }[]; remaining: TakeKey[];
  built?: Player; potential?: number; /** teams of random characters; `squad` is everybody but the user's player */ offers?: { schoolId: string; coachId: string; squad: string[]; pitch: string; strength: number }[];
}
/** steps: coach -> draft -> lineup -> qualifier -> nationals -> done (qualifier and nationals both use `tournament`) */
export interface DreamView extends SquadView {
  kind: 'dream'; rivals: RivalView[]; coachDeal: string[]; rerollsLeft: number; /** every place with its options and the choice so far */ board: Place<Slot>[];
  qualifier?: Tournament; qualified?: boolean;
}
/**
 * POST /api/runs/:id/action body. Illegal actions return 400 {error} and change nothing.
 * Every action returns ActionResponse.
 */
export type Action =
  | { type: 'school'; schoolId: string }            // draft
  | { type: 'coach'; coachId: string }              // draft, auction, dream
  | { type: 'pick'; playerId: string }              // draft; dream: marks him for his place, or takes the mark off
  | { type: 'bid'; amount: number }                 // auction
  | { type: 'limit'; amount: number }               // auction: bid for the user in the smallest steps, up to this amount
  | { type: 'pass' }                                // auction: let the rivals finish this lot
  | { type: 'sign'; playerId: string }              // auction freeAgents, at the minimum bid
  | { type: 'pull' }                                // spin: school reel
  | { type: 'spin' }                                // spin: player wheel (and the bonus coach pull); create: character reel
  | { type: 'reroll'; playerId?: string }           // create; dream: swaps this one player, never the others
  | { type: 'confirm' }                             // dream: the seven are final
  | { type: 'setup'; name: string; pos: Pos } // create
  | { type: 'take'; key: TakeKey }                  // create
  | { type: 'offer'; schoolId: string }             // create
  | { type: 'swap'; slot: Slot }                    // lineup step: swap the substitute in
  | { type: 'lock'; captainId: string; aceId: string; plan: PlanId } // lineup step
  | { type: 'play'; plan?: PlanId }                 // next match, optionally with a new gameplan
  | { type: 'skip'; to: 'playoffs' | 'end' }         // play every match up to the knockout rounds, or to the end
  | { type: 'submit' }                              // spin, done step: enter tomorrow's field
  | { type: 'abandon' };                            // ends the run; a ranked run stays used
export interface ActionResponse { run: RunView; /** set by 'play' */ matchId?: string; /** auction: what just happened, in order, for animation */ log?: { teamId: string; kind: 'bid' | 'pass' | 'sold' | 'unsold'; amount?: number; playerId?: string }[] }

/* ---------- everything else ---------- */
export interface BoardRow { rank: number; userId: string; name: string; points: number; runs: number; titles: number; me?: boolean; /** the team of the best run counted here */ best?: BestTeam }
export interface BestTeam { mode: ModeId; day: string; points: number; team: TeamSetup }
export interface RunCard { id: string; mode: ModeId; day: string; ranked: boolean; placement: string; label: string; points: number; team?: TeamSetup; at: string; matchIds: string[] }
export interface Profile {
  id: string; name: string; points: number; streak: number; bestStreak: number;
  matches: number; wins: number; losses: number; titles: number; placements: Record<string, number>;
  byMode: Record<ModeId, { runs: number; titles: number; best?: string }>;
  topPlayers: { id: string; uses: number; wins: number }[]; topSynergies: { id: string; uses: number; wins: number }[];
  records: { label: string; value: string; /** how much stronger the beaten side was, internal 0-100 scale */ rating?: number }[]; bestRuns: RunCard[]; recentRuns: RunCard[]; customPlayers: Player[];
}
export interface GlobalStats {
  matches: number; players: { id: string; uses: number; wins: number }[]; synergies: { id: string; uses: number; wins: number }[];
  coaches: { id: string; uses: number; wins: number }[]; plans: { id: string; uses: number; wins: number }[];
}
export interface Home { me: Me; featured: { mode: ModeId; line: string }; featuredPlayerId: string; featuredSchoolId: string; recent: RunCard[]; board: BoardRow[]; champions: RunCard[] }
export interface StoredMatch { id: string; runId: string; stage: string; result: MatchResult }
/**
 * Routes (JSON, cookie session):
 *  GET  /api/catalog -> Catalog (shared/db.ts)          GET  /api/home -> Home
 *  POST /api/auth/guest | signup {name,password} | login {name,password} | logout -> Me | {ok}
 *       signup while a guest upgrades that guest account and keeps its history
 *  GET  /api/me -> Me (401 when there is no session)
 *  POST /api/runs {mode} -> RunView   returns the unfinished run of that mode if there is one, otherwise starts a new one (unlimited)
 *  GET  /api/runs/:id -> RunView      POST /api/runs/:id/action Action -> ActionResponse
 *  GET  /api/matches/:id -> StoredMatch
 *  GET  /api/leaderboard?period=daily|weekly|all&mode=<ModeId|all> -> { rows: BoardRow[]; me?: BoardRow; day: string }
 *  GET  /api/profile/:id -> Profile   (id "me" allowed)
 *  GET  /api/stats -> GlobalStats     GET /api/field -> { day: string; squads: FieldSquad[] }
 *  GET  /api/headshots -> { [playerId]: url }   only characters with a picture file
 *  GET  /headshots/:playerId -> the picture, 404 when there is none
 * Errors: { error: string } with 400/401/403/404/409/429.
 */
