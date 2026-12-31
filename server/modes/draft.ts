/** Sixteen schools share one board: coaches in reverse order, then a seven-round snake. */
import type { DraftView } from '../../shared/api.ts';
import { db, playSchools } from '../../shared/db.ts';
import { canTake } from '../../shared/roster.ts';
import { pickPlayer } from '../../shared/ai.ts';
import { createTournament } from '../../shared/tournament.ts';
import { MISJUDGE } from './bots.ts';
import { allCoaches, allPlayers, asTeam, base, bySeed, closeRival, getPlayer, need, rivalView, rngFor, sharedAct, signPlayer, squadView, toLineup, USER, wrongStep, type Base, type Ctx, type Mode } from './common.ts';

const ROUNDS = 7;
export interface DraftState extends Base { order: string[]; coachTurn: number; picks: DraftView['picks'] }
/** Team on the clock for a 0-based overall pick. */
export const snake = (order: string[], n: number) => { const r = Math.floor(n / order.length), i = n % order.length; return order[r % 2 ? order.length - 1 - i : i]!; };

const board = (s: DraftState) => { const gone = new Set(s.picks.map(p => p.playerId)); return allPlayers().filter(p => !gone.has(p.id)); };
const lineupOf = (s: DraftState, id: string) => id === USER ? s.lineup : s.rivals.find(r => r.id === id)!.lineup;
const others = (s: DraftState, id: string) => s.order.filter(x => x !== id).map(x => lineupOf(s, x));
const freeCoaches = (s: DraftState) => { const used = new Set([s.coachId, ...s.rivals.map(r => r.coachId)]); return allCoaches().filter(c => !used.has(c.id)); };

/** The one way onto a roster, for the user and every rival alike. */
function take(s: DraftState, id: string, playerId: string) {
  const p = getPlayer(playerId), pool = board(s), n = s.picks.length, r = s.rivals.find(x => x.id === id);
  need(pool.includes(p), 'That player is already drafted'); need(canTake(p, lineupOf(s, id), others(s, id), pool), 'You cannot take that player: no open slot, or another team would be left short');
  signPlayer(r ?? s, r?.built ?? s.steps, p);
  s.picks.push({ overall: n + 1, round: Math.floor(n / s.order.length) + 1, teamId: id, playerId });
}
function runCoaches(s: DraftState, ctx: Ctx) {
  const rng = rngFor(s, ctx, 'coaches'), order = [...s.order].reverse();
  for (; s.coachTurn < order.length; s.coachTurn++) {
    const id = order[s.coachTurn]!; if (id === USER) { if (!s.coachId) return; continue; }
    const r = s.rivals.find(x => x.id === id)!; r.coachId = rng.weighted(freeCoaches(s), c => c.schoolId === r.schoolId ? 5 : 1).id; r.built!.push({ kind: 'coach', id: r.coachId });
  }
  s.step = 'draft'; runPicks(s, ctx);
}
function runPicks(s: DraftState, ctx: Ctx) {
  const rng = rngFor(s, ctx, 'picks'), total = s.order.length * ROUNDS;
  while (s.picks.length < total) {
    const id = snake(s.order, s.picks.length); if (id === USER) return;
    take(s, id, pickPlayer(board(s), lineupOf(s, id), others(s, id), s.rivals.find(r => r.id === id)!.coachId, rng, MISJUDGE.draft).id);
  }
  s.rivals = s.rivals.map(r => closeRival(r, rng));
  toLineup(s, ctx);
}
export const draft: Mode<DraftState> = {
  init: () => ({ ...base('draft', 'school'), order: [], coachTurn: 0, picks: [] }),
  act(s, a, ctx) {
    if (s.step === 'school') {
      if (a.type !== 'school') return wrongStep(s);
      const school = db.schools.get(a.schoolId); need(school && !school.partial, 'Unknown school');
      s.schoolId = school.id; s.teamName = school.name;
      s.rivals = playSchools().filter(x => x !== school).slice(0, db.config.draft.teams - 1).map(x => ({ id: `t-${x.id}`, name: x.name, schoolId: x.id, lineup: [], built: [] }));
      s.order = rngFor(s, ctx, 'order').shuffle([USER, ...s.rivals.map(r => r.id)]); s.step = 'coach'; return runCoaches(s, ctx);
    }
    if (s.step === 'coach') {
      if (a.type !== 'coach') return wrongStep(s);
      need(freeCoaches(s).some(c => c.id === a.coachId), 'That coach is not available'); s.coachId = a.coachId; s.steps.push({ kind: 'coach', id: a.coachId }); return runCoaches(s, ctx);
    }
    if (s.step === 'draft') {
      if (a.type !== 'pick') return wrongStep(s);
      take(s, USER, a.playerId); return runPicks(s, ctx);
    }
    return sharedAct(s, a, ctx, { enter: (st, user, c) => createTournament('draft16', bySeed([user, ...st.rivals.map(asTeam)]), USER, c.seed + ':cup') });
  },
  view(s): DraftView {
    const drafting = s.step === 'draft', pool = board(s), rest = drafting ? others(s, USER) : [];
    return { kind: 'draft', ...squadView(s), position: s.order.length ? s.order.indexOf(USER) + 1 : undefined, order: s.order, userTeamId: USER,
      coachPool: s.coachId ? [] : freeCoaches(s).map(c => c.id), rivals: s.rivals.map(rivalView), picks: s.picks, onClock: drafting ? s.picks.length + 1 : undefined,
      pool: pool.map(p => p.id), blocked: drafting ? pool.filter(p => !canTake(p, s.lineup, rest, pool)).map(p => p.id) : [] };
  },
};
