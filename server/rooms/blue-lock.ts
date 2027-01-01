import { makeRng } from '../../shared/rng.ts';
import { makeCup, playRound, STAGE, type Cup } from '../../universes/blue-lock/cup.ts';
import { simulate, type Match } from '../../universes/blue-lock/engine.ts';
import { another, CFG, choose, CLUBS, dealBoard, USER } from '../../universes/blue-lock/modes.ts';
import { bestFormation, bestTactic, BY_ID, FORMATIONS, overall, PLAYERS, rate, seatColor, TACTICS, type Formation, type Side, type TacticId } from '../../universes/blue-lock/rules.ts';
import { need } from '../modes/common.ts';
import type { Game, Ready } from './game.ts';

const P = (id: string) => BY_ID.get(id)!, LOTS = { FWD: 6, MID: 4, DEF: 5 };
const teamOf = (t: Ready): Side => ({ id: t.id, name: t.name, color: seatColor(t.id), players: t.setup.ids.map(P), formation: t.setup.formation as Formation, tactic: t.setup.tactic as TacticId });
export const blueLock: Game = {
  size: 5, teams: 8, botNames: () => CLUBS.map(c => c[0]), money: { budget: CFG.auction.budget, min: 1, steps: [CFG.auction.step, 5, 10] },
  all: () => PLAYERS.map(p => p.id), position: id => P(id).pos, value: id => overall(P(id)),
  canTake: (id, mine) => mine.length < 5 && !mine.includes(id),
  choose: (pool, mine, _, rng, bot) => choose(pool.map(P), mine.map(P), rng, bot ? 2.2 : .8).id,
  lots: (pool, rng) => rng.shuffle(Object.entries(LOTS).flatMap(([pos, n]) => rng.shuffle(pool.filter(id => P(id).pos === pos)).slice(0, n))),
  spin(pool, rng) { const groups = [...new Set(pool.map(id => P(id).group))], group = rng.pick(groups), names = pool.filter(id => P(id).group === group); return { group, groups, id: rng.pick(names), names }; },
  deal: (gone, rng) => dealBoard(gone, rng), another: (_, slot, gone, rng) => another(slot, gone, rng),
  rating: ids => ids.length ? rate({ players: ids.length === 5 ? bestFormation(ids.map(P)).players : ids.map(P), formation: '2-1-2' }).overall : 0,
  setup(ids) { const b = bestFormation(ids.map(P)); return { ids: b.players.map(p => p.id), formation: b.f, tactic: bestTactic(b.players) }; },
  check(ids, s) {
    need(Array.isArray(s?.ids) && s.ids.length === 5 && [...s.ids].sort().join() === [...ids].sort().join(), 'Line up exactly the five on your team');
    need(typeof s.formation === 'string' && Object.hasOwn(FORMATIONS, s.formation), 'Unknown formation'); need(typeof s.tactic === 'string' && Object.hasOwn(TACTICS, s.tactic), 'Unknown tactic'); return { ids: s.ids, formation: s.formation, tactic: s.tactic };
  },
  play(teams, s, seed) { const m = simulate([teamOf(teams[0]), teamOf(teams[1])], seed, { knockout: s.level === 'extra' }); return { log: m, score: m.score, winner: m.winner }; },
  startCup: (teams, seed) => makeCup(makeRng(seed + ':order').shuffle(teams).map(teamOf), seed),
  round(cup, seed, people, save) { const c = cup as Cup, stage = STAGE[c.stage]; playRound(c, seed, people, (m, f) => { f.matchId = save({ stage, sides: [f.a, f.b], log: m }); }); },
  over: cup => (cup as Cup).done,
  setTeam(cup, r) { const c = cup as Cup, i = c.teams.findIndex(x => x.id === r.id); c.teams[i] = teamOf(r); },
  /** The screens know the viewer's team by one fixed name. */
  cupFor(cup, me) { const c = cup as Cup, as = (id: string) => id === me ? USER : id; return { ...c, teams: c.teams.map(t => ({ ...t, id: as(t.id) })), groups: c.groups.map(g => g.map(as)), fixtures: c.fixtures.map(f => ({ ...f, a: as(f.a), b: as(f.b), ...(f.win ? { win: as(f.win) } : {}) })), places: Object.fromEntries(Object.entries(c.places).map(([k, v]) => [as(k), v])), ...(c.tally ? { tally: Object.fromEntries(Object.entries(c.tally).map(([k, v]) => [as(k), v])) } : {}) }; },
  matchFor(log, me) { const m = log as Match; return { side: m.teams[0].id === me ? 0 : m.teams[1].id === me ? 1 : null, log: { ...m, seed: '' } }; },
};
