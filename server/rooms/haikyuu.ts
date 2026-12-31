import type { LineupPlayer, MatchResult, PlanId, TeamSetup, Tournament } from '../../shared/types.ts';
import { bestPlan, finishTeam, pickPlayer, roleValue } from '../../shared/ai.ts';
import { db, playSchools } from '../../shared/db.ts';
import { another, dealBoard } from '../../shared/dream.ts';
import { simulateMatch } from '../../shared/engine.ts';
import { makeRng } from '../../shared/rng.ts';
import { addPlayer, canTake, SLOTS, teamErrors } from '../../shared/roster.ts';
import { prepareTeam, teamStrength } from '../../shared/synergy.ts';
import { createTournament, playRound } from '../../shared/tournament.ts';
import { MISJUDGE } from '../modes/bots.ts';
import { bySeed, hideSeed, need } from '../modes/common.ts';
import type { Game, Ready } from './game.ts';

const P = (id: string) => db.players.get(id)!, lineup = (ids: string[]) => ids.map(P).reduce(addPlayer, [] as LineupPlayer[]), bySlot = (ids: string[]): LineupPlayer[] => ids.map((id, i) => ({ slot: SLOTS[i]!, player: P(id) }));
const rated = new Map<string, number>();
const LOTS = { S: 3, OH: 6, OPP: 3, MB: 6, LI: 3 };
const teamOf = (t: Ready): TeamSetup => { const c = db.coaches.get(t.setup.coachId!)!; return { id: t.id, name: t.name, schoolId: c.schoolId, colors: db.schools.get(c.schoolId)!.colors, coachId: c.id, captainId: t.setup.captainId!, aceId: t.setup.aceId!, plan: t.setup.plan as PlanId, lineup: bySlot(t.setup.ids), owner: t.bot ? 'ai' : 'community', ...(t.bot ? {} : { ownerName: t.name }) }; };
/** The viewer's own team is the one marked as the user's. */
const seenBy = <T extends TeamSetup>(t: T, me: string): T => t.id === me ? { ...t, owner: 'user' } : t;
export const haikyuu: Game = {
  size: 7, teams: 16, botNames: () => playSchools().map(s => s.name),
  get money() { const a = db.config.auction; return { budget: a.budget, min: a.minBid, steps: [...a.increments] }; },
  all: () => [...db.players.keys()], position: id => P(id).pos, value: id => roleValue(P(id)),
  canTake: (id, mine, others, pool) => canTake(P(id), lineup(mine), others.map(lineup), pool.map(P)),
  choose: (pool, mine, others, rng, bot) => pickPlayer(pool.map(P), lineup(mine), others.map(lineup), undefined, rng, bot ? MISJUDGE.draft : 3).id,
  lots: (pool, rng) => rng.shuffle(Object.entries(LOTS).flatMap(([pos, n]) => rng.shuffle(pool.filter(id => P(id).pos === pos)).slice(0, n))),
  spin(pool, rng) { const groups = [...new Set(pool.map(id => P(id).schoolId))], group = rng.pick(groups), names = pool.filter(id => P(id).schoolId === group); return { group, groups, id: rng.pick(names), names }; },
  deal: dealBoard, another,
  /** The average of the players so far. A full seven is rated as a team, with its boosts. */
  rating(ids) {
    if (ids.length < 7) return ids.length ? ids.reduce((a, id) => a + roleValue(P(id)), 0) / ids.length : 0;
    const k = [...ids].sort().join(); let v = rated.get(k); if (v === undefined) { if (rated.size > 500) rated.clear(); rated.set(k, v = teamStrength(teamOf({ id: 'x', name: '', ids, setup: this.setup(ids), bot: false }))); } return v;
  },
  /** Tries every coach and keeps the one this seven is strongest under. */
  setup(ids, bot) {
    const l = lineup(ids), all = [...db.coaches.values()], own = bot ? all.filter(c => db.schools.get(c.schoolId)?.name === bot) : [], t = (own.length ? own : all).map(c => { const x = finishTeam({ id: 'x', name: '', schoolId: c.schoolId, coachId: c.id, lineup: l }, makeRng('setup')); x.plan = bestPlan(x); return { x, v: prepareTeam(x).report.overall }; }).sort((a, b) => b.v - a.v)[0]!.x;
    return { ids: SLOTS.map(s => l.find(x => x.slot === s)!.player.id), coachId: t.coachId, plan: t.plan, captainId: t.captainId, aceId: t.aceId };
  },
  check(ids, s) {
    need(Array.isArray(s?.ids) && s.ids.length === 7 && [...s.ids].sort().join() === [...ids].sort().join(), 'Line up exactly the seven on your team'); need(typeof s.coachId === 'string' && db.coaches.has(s.coachId), 'Unknown coach');
    const out = { ids: s.ids, coachId: s.coachId, plan: s.plan, captainId: s.captainId, aceId: s.aceId }, e = teamErrors(teamOf({ id: 'x', name: '', ids, setup: out, bot: false })); need(!e.length, e.join('. ')); return out;
  },
  play([a, b], s, seed) { const m = simulateMatch(teamOf(a), teamOf(b), s.bestOf, seed, s.points); return { log: m, score: m.setsWon, winner: m.winner }; },
  startCup(teams, seed) { const t = bySeed(teams.map(teamOf)), people = teams.filter(x => !x.bot).map(x => x.id); return createTournament('draft16', t, people[0] ?? t[0]!.id, seed, people); },
  round(cup, _, people, save) {
    const t = cup as Tournament, stage = t.stages[t.stageIdx]!.name;
    playRound(t, (m, f) => { if (people.includes(f.a) || people.includes(f.b)) f.matchId = save({ stage, sides: [f.a, f.b], log: m }); });
  },
  over: cup => (cup as Tournament).done,
  setTeam(cup, r) { const t = cup as Tournament, i = t.teams.findIndex(x => x.id === r.id); t.teams[i] = teamOf(r); },
  cupFor(cup, me) { const t = cup as Tournament; return { ...hideSeed(t), people: undefined, userTeamId: me, teams: t.teams.map(x => seenBy(x, me)) }; },
  matchFor(log, me) { const m = log as MatchResult, side = m.teams[0].id === me ? 0 : m.teams[1].id === me ? 1 : null; return { side, log: { ...m, seed: '', teams: m.teams.map(t => seenBy(t, me)) } }; },
};
