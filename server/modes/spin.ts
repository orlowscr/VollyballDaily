/** Pure luck: a school reel, then that school's wheel, until seven players are signed. */
import type { FieldSquad, SpinView } from '../../shared/api.ts';
import type { TeamSetup } from '../../shared/types.ts';
import { db, playSchools } from '../../shared/db.ts';
import { addPlayer, openSlot } from '../../shared/roster.ts';
import { makeRng, type Rng } from '../../shared/rng.ts';
import { createTournament } from '../../shared/tournament.ts';
import { allCoaches, allPlayers, base, bySeed, CLUBS, getPlayer, need, rngFor, scoutSquad, sharedAct, signCoach, squadView, toLineup, USER, wrongStep, type Base, type Mode } from './common.ts';

type Item = { type: 'player' | 'coach'; id: string };
export interface SpinState extends Base { round: number; schoolSpun?: string; lastSchool?: SpinView['lastSchool']; lastSpin?: SpinView['lastSpin']; submitted: boolean }

const coachOf = (schoolId: string) => allCoaches().find(c => c.schoolId === schoolId); // tiny schools have none
const wheelFor = (s: SpinState, schoolId: string): Item[] => [
  ...allPlayers().filter(p => p.schoolId === schoolId && openSlot(s.lineup, p.pos) && !s.lineup.some(l => l.player.id === p.id)).map((p): Item => ({ type: 'player', id: p.id })),
  ...(!s.coachId && coachOf(schoolId) ? [{ type: 'coach' as const, id: coachOf(schoolId)!.id }] : [])];
const wheelNow = (s: SpinState): Item[] => s.step === 'wheel' ? wheelFor(s, s.schoolSpun!) : s.step === 'coachPull' ? allCoaches().map(c => ({ type: 'coach', id: c.id })) : [];
/** A strip of names that ends on the result, for the animation only. */
export const reel = (ids: string[], landed: string, rng: Rng, n = 14) => [...Array.from({ length: n - 1 }, () => rng.pick(ids)), landed];

export const spin: Mode<SpinState> = {
  init: ctx => ({ ...base('spin', 'school'), teamName: `Team ${ctx.userName}`, round: 1, submitted: false }),
  act(s, a, ctx) {
    if (s.step === 'school') {
      if (a.type !== 'pull') return wrongStep(s);
      const rng = rngFor(s, ctx, 'school'), legal = [...db.schools.keys()].filter(id => wheelFor(s, id).length), id = rng.pick(legal);
      s.schoolSpun = id; s.lastSchool = { schoolId: id, reel: reel(legal, id, rng) }; s.step = 'wheel'; return;
    }
    if (s.step === 'wheel' || s.step === 'coachPull') {
      if (a.type !== 'spin') return wrongStep(s);
      const wheel = wheelNow(s), hit = rngFor(s, ctx, 'wheel').pick(wheel); s.lastSpin = { ...hit, wheel }; s.schoolSpun = undefined;
      if (hit.type === 'coach') signCoach(s, hit.id); else s.lineup = addPlayer(s.lineup, getPlayer(hit.id));
      if (s.lineup.length < 7) { s.round++; s.step = 'school'; } else if (!s.coachId) { s.round++; s.step = 'coachPull'; } else toLineup(s, ctx);
      return;
    }
    if (s.step === 'done' && a.type === 'submit') {
      need(ctx.ranked, 'Only a ranked run can enter tomorrow\'s field'); need(s.result!.placement !== 'abandoned', 'An abandoned run cannot be submitted'); need(!s.submitted, 'This squad is already submitted');
      s.submitted = true; return { submit: true };
    }
    return sharedAct(s, a, ctx, { enter: (_, user, c) => createTournament('spin20', [...c.field.map(f => f.team), user], USER, c.seed + ':cup') });
  },
  view: (s, ctx): SpinView => ({ kind: 'spin', ...squadView(s), round: s.round, schoolSpun: s.schoolSpun, wheel: wheelNow(s), lastSchool: s.lastSchool, lastSpin: s.lastSpin, field: ctx.field, submitted: s.submitted }),
};

/** Yesterday's best real squads first, then clearly labelled house squads: 8 seeds and 11 qualifiers. */
export function buildField(entries: { runId: string; owner: string; placement: string; team: TeamSetup }[], seed: string): FieldSquad[] {
  const rng = makeRng(seed), names = rng.shuffle(CLUBS), schools = playSchools().map(x => x.id);
  const real = entries.slice(0, 19).map((e): FieldSquad => ({ teamId: `sq-${e.runId}`, seed: null, owner: e.owner, placement: e.placement, house: false, team: { ...e.team, id: `sq-${e.runId}`, owner: 'community', ownerName: e.owner } }));
  const house = bySeed(Array.from({ length: 19 - real.length }, (_, i) => scoutSquad(`house-${i + 1}`, rng.pick(schools), rng, i + real.length < 8 ? 2 : 1.15, i + real.length < 8 ? .7 : .45, names[i])))
    .map((t): FieldSquad => ({ teamId: t.id, seed: null, owner: 'House squad', placement: '', house: true, team: { ...t, ownerName: 'House squad' } }));
  return [...real, ...house].map((f, i) => ({ ...f, seed: i < 8 ? i + 1 : null }));
}
