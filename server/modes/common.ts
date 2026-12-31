/** What every mode shares: lineup step, tournament step and the result. Reducers are pure: no clock, SQL or HTTP. */
import type { Action, ActionResponse, BuildStep, FieldSquad, ModeId, RivalView, RunView, SquadView } from '../../shared/api.ts';
import type { LineupPlayer, MatchResult, PlanId, Player, Slot, TeamSetup, Tournament } from '../../shared/types.ts';
import { db } from '../../shared/db.ts';
import { makeRng, type Rng } from '../../shared/rng.ts';
import { addPlayer, openPositions, swapSub, teamErrors } from '../../shared/roster.ts';
import { PLACEMENT_LABEL, playOut, playRound, userAlive, userFixture } from '../../shared/tournament.ts';
import { finishTeam } from '../../shared/ai.ts';
import { teamStrength } from '../../shared/synergy.ts';

/** An illegal action. Becomes a 400 and changes nothing. */
export class GameError extends Error {}
export function need(ok: unknown, message: string): asserts ok { if (!ok) throw new GameError(message); }

export const USER = 'user';
export interface Ctx { seed: string; now: number; runId: string; userName: string; ranked: boolean; /** today's shared field, spin only */ field: FieldSquad[]; /** set while the computer builds one opponent */ bot?: Entrant }
/** An opponent: the scouting view plus, once finished, everything the engine needs. */
export type Rival = RivalView & Partial<TeamSetup>;
export interface Base {
  mode: ModeId; step: string; /** actions so far; gives each action its own random stream */ n: number;
  teamName: string; schoolId?: string; coachId?: string; lineup: LineupPlayer[];
  captainId?: string; aceId?: string; plan?: PlanId; rivals: Rival[];
  /** every step of the build, in order */ steps: BuildStep[];
  tournament?: Tournament; matchIds: string[];
  tally: { wins: number; losses: number; giant: boolean; marathon: boolean; finalSweep: boolean };
  result?: RunView['result'];
}
export interface Out<S extends Base = Base> {
  state: S; log?: ActionResponse['log'];
  match?: { id: string; stage: string; side: 0 | 1; result: MatchResult };
  /** matches played by a skip, in order */ skipped?: NonNullable<Out['match']>[];
  /** side effects for the store */ custom?: Player; submit?: boolean;
}
export interface Mode<S extends Base> {
  init(ctx: Ctx): S;
  /** Receives a private copy of the state and may mutate it. */
  act(s: S, a: Action, ctx: Ctx): Omit<Out<S>, 'state'> | void;
  view(s: S, ctx: Ctx): RunView['view'];
}
export const base = (mode: ModeId, step: string): Base => ({ mode, step, n: 0, teamName: '', lineup: [], rivals: [], steps: [], matchIds: [], tally: { wins: 0, losses: 0, giant: false, marathon: false, finalSweep: false } });
export const rngFor = (s: Base, ctx: Ctx, label: string): Rng => makeRng(`${ctx.seed}:${label}:${s.n}`);
export const allPlayers = () => [...db.players.values()];
export const allCoaches = () => [...db.coaches.values()];
export const getPlayer = (id: unknown): Player => { const p = db.players.get(id as string); need(p, 'Unknown player'); return p; };
export const wrongStep = (s: Base): never => { throw new GameError(s.step === 'done' ? 'This run is finished' : `That is not possible in the ${s.step} step`); };

/** Coach and school belong together in modes where the user does not choose a school. */
export function signCoach(s: Base, coachId: string) { const c = db.coaches.get(coachId)!; s.coachId = c.id; s.schoolId = c.schoolId; s.steps.push({ kind: 'coach', id: c.id }); }
/** Adds a player to a squad and to its build log. */
export function signPlayer(s: { lineup: LineupPlayer[] }, log: BuildStep[], p: Player, price?: number) { s.lineup = addPlayer(s.lineup, p); log.push({ kind: 'player', id: p.id, ...(price === undefined ? {} : { price }) }); }
/** Enter the lineup step with sensible defaults for captain, ace and plan. */
export function toLineup(s: Base, ctx: Ctx) {
  const t = finishTeam({ id: USER, name: s.teamName, schoolId: s.schoolId!, coachId: s.coachId!, lineup: s.lineup }, rngFor(s, ctx, 'defaults'));
  s.captainId = t.captainId; s.aceId = t.aceId; s.plan = t.plan; s.step = 'lineup';
}
export const userTeam = (s: Base, ctx: Ctx): TeamSetup => ({ id: USER, name: s.teamName, schoolId: s.schoolId!, colors: db.schools.get(s.schoolId!)!.colors, coachId: s.coachId!, captainId: s.captainId!, aceId: s.aceId!, plan: s.plan!, lineup: s.lineup, owner: 'user', ownerName: ctx.userName });
export const bySeed = (teams: TeamSetup[]) => teams.map(t => ({ t, v: teamStrength(t) })).sort((a, b) => b.v - a.v).map(x => x.t);

export interface Hooks<S> {
  /** builds the first tournament when the lineup is locked */ enter(s: S, user: TeamSetup, ctx: Ctx): Tournament; step?: string;
  /** called when a tournament ends; true when another one follows */ next?(s: S, ctx: Ctx): boolean;
  /** player who may not be benched */ mustStart?: string;
}
export function sharedAct<S extends Base>(s: S, a: Action, ctx: Ctx, h: Hooks<S>): Omit<Out<S>, 'state'> | void {
  if (s.step === 'lineup' && a.type === 'swap') {
    const out = s.lineup.find(l => l.slot === a.slot)?.player;
    need(!h.mustStart || out?.id !== h.mustStart, 'Your own player always starts');
    let next: LineupPlayer[]; try { next = swapSub(s.lineup, a.slot as Slot); } catch (e) { throw new GameError((e as Error).message); }
    s.lineup = next; if (s.aceId === out!.id) s.aceId = next.find(l => l.slot === a.slot)!.player.id; return;
  }
  if (s.step === 'lineup' && a.type === 'lock') {
    const t = { ...userTeam(s, ctx), captainId: a.captainId, aceId: a.aceId, plan: a.plan }, errs = teamErrors(t); need(!errs.length, errs.join('. '));
    s.captainId = a.captainId; s.aceId = a.aceId; s.plan = a.plan; s.tournament = h.enter(s, t, ctx); s.step = h.step ?? 'tournament'; return;
  }
  if (s.tournament && !s.result && a.type === 'play') return play(s, a.plan, ctx, h);
  if (s.tournament && !s.result && a.type === 'skip') {
    need(a.to === 'playoffs' || a.to === 'end', 'Skip to where?'); need(a.to === 'end' || !inPlayoffs(s.tournament), 'The playoffs have already started');
    const skipped: NonNullable<Out['match']>[] = []; while (!s.result && !(a.to === 'playoffs' && inPlayoffs(s.tournament))) skipped.push(play(s, undefined, ctx, h).match!);
    return { skipped };
  }
  wrongStep(s);
}
/** True from the first knockout round that leads to the title. */
export const inPlayoffs = (t: Tournament) => t.format !== 'qualifier4' && t.stages[t.stageIdx]!.kind === 'knockout';
function play<S extends Base>(s: S, plan: PlanId | undefined, ctx: Ctx, h: Hooks<S>): Omit<Out<S>, 'state'> {
  const t = s.tournament!;
  if (plan !== undefined) { need(db.plans.has(plan), 'Unknown gameplan'); s.plan = plan; t.teams.find(x => x.id === USER)!.plan = plan; }
  const stage = t.stages[t.stageIdx]!, { userMatch: m, fixture: f } = playRound(t); if (!m || !f) throw new Error('The user had no fixture');
  const id = `${ctx.runId}-${s.matchIds.length + 1}`, side = f.a === USER ? 0 : 1, won = m.winner === side, tl = s.tally;
  f.matchId = id; s.matchIds.push(id); tl[won ? 'wins' : 'losses']++;
  if (won && m.reports[1 - side]!.overall - m.reports[side].overall >= 4) tl.giant = true;
  if (m.sets.some(x => x[side] >= 30 && x[side] > x[1 - side]!)) tl.marathon = true;
  if (won && stage.id === 'final' && m.setsWon[1 - side] === 0) tl.finalSweep = true;
  while (userAlive(t) && !userFixture(t)) playRound(t);
  playOut(t);
  if (t.done && !h.next?.(s, ctx)) finish(s, ctx);
  return { match: { id, stage: stage.name, side, result: m } };
}
function finish(s: Base, ctx: Ctx) {
  const t = s.tournament!, tl = s.tally, placement = t.placements[USER]!, P = db.config.points, table = P[t.format] as Record<string, number>;
  const champion = placement === 'champion', schools = new Set(s.lineup.map(l => l.player.schoolId)).size;
  const ach = ([[champion && !tl.losses, 'Unbeaten champion', 25], [champion && schools === 7, 'Seven schools, one title', 20], [tl.finalSweep, 'Swept the final', 15], [tl.giant, 'Giant killer', 10], [tl.marathon, 'Won a 30-point set', 5]] as [boolean, string, number][]).filter(x => x[0]);
  const label = PLACEMENT_LABEL[placement] ?? placement;
  const breakdown = ctx.ranked ? [{ label: `Match wins (${tl.wins})`, points: tl.wins * P.matchWin }, { label, points: table[placement] ?? 0 }, ...ach.map(([, l, points]) => ({ label: l, points }))] : [{ label: 'Practice run, no Rally Points', points: 0 }];
  s.step = 'done'; s.result = { placement, label, points: breakdown.reduce((n, x) => n + x.points, 0), breakdown, achievements: ach.map(x => x[1]) };
}
export function abandon(s: Base) {
  need(s.step !== 'done', 'This run is finished');
  s.step = 'done'; s.result = { placement: 'abandoned', label: 'Abandoned', points: 0, breakdown: [], achievements: [] };
}

/* ---------- views ---------- */
export const squadView = (s: Base): SquadView => ({ teamName: s.teamName, schoolId: s.schoolId, coachId: s.coachId, lineup: s.lineup, openPositions: openPositions(s.lineup), captainId: s.captainId, aceId: s.aceId, plan: s.plan });
export const rivalView = (r: RivalView): RivalView => ({ id: r.id, name: r.name, schoolId: r.schoolId, coachId: r.coachId, lineup: r.lineup, captainId: r.captainId, aceId: r.aceId, plan: r.plan, built: r.built });
/** Tournament without the seed, which would reveal every future result. */
export const hideSeed = <T extends { seed: string }>(t: T): T => ({ ...t, seed: '' });

/* ---------- opponents ---------- */
/** What a bot may look at: exactly the step and view the API would show a user in its place. */
export type Decide = (step: string, view: RunView['view'], rng: Rng) => Action;
export interface Entrant { id: string; schoolId: string; /** Create: the character being rebuilt and the six dealt to his team */ heroId?: string; mates?: string[] }
export const rivalCtx = (ctx: Ctx, who: Entrant): Ctx => ({ ...ctx, seed: `${ctx.seed}:rival:${who.id}`, runId: `${ctx.runId}-${who.id}`, userName: db.schools.get(who.schoolId)!.name, ranked: false, field: [], bot: who });
/** Builds one opponent by playing the mode's own build steps, so every limit the user has applies to it as well. */
export function buildRival<S extends Base>(mode: Mode<S>, ctx: Ctx, who: Entrant, decide: Decide, onAction?: (a: Action) => void): Rival {
  const school = db.schools.get(who.schoolId)!, c = rivalCtx(ctx, who), rng = makeRng(c.seed + ':mind'), s = mode.init(c);
  while (s.step !== 'lineup') { const a = decide(s.step, mode.view(s, c), rng); onAction?.(a); s.n++; mode.act(s, a, c); }
  return { ...userTeam(s, c), id: who.id, name: school.name, schoolId: school.id, colors: school.colors, owner: 'ai', ownerName: undefined, built: s.steps };
}
/** The engine's view of a finished opponent. */
export function asTeam(r: Rival): TeamSetup { const { built: _, ...t } = r; return t as TeamSetup; }
/** Completes a shared-pool rival (draft, auction) once its seven are signed. */
export const closeRival = (r: Rival, rng: Rng): Rival => ({ ...finishTeam({ id: r.id, name: r.name, schoolId: r.schoolId, coachId: r.coachId!, lineup: r.lineup }, rng), built: r.built });
