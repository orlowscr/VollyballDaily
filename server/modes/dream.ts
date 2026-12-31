/** A private slot-by-slot draft, a double-chance qualifier and then nationals. */
import type { DreamView } from '../../shared/api.ts';
import type { Player, Pos, Tournament } from '../../shared/types.ts';
import { db } from '../../shared/db.ts';
import { slotPos, SLOTS } from '../../shared/roster.ts';
import { roleValue } from '../../shared/ai.ts';
import { makeRng, type Rng } from '../../shared/rng.ts';
import { createTournament, team } from '../../shared/tournament.ts';
import { decideDream } from './bots.ts';
import { allCoaches, allPlayers, asTeam, base, buildRival, bySeed, getPlayer, hideSeed, need, rivalView, rngFor, sharedAct, signCoach, signPlayer, squadView, toLineup, USER, wrongStep, type Base, type Ctx, type Mode } from './common.ts';

export interface DreamState extends Base { coachDeal: string[]; rerollsLeft: number; pool: string[]; /** already shown for this slot */ seen: string[]; /** every opponent's school: three in the qualifier, the rest at nationals */ schools: string[]; qualifier?: Tournament; qualified?: boolean }
const slotNow = (s: DreamState) => s.step === 'draft' ? SLOTS[s.lineup.length] : undefined;

/** One player from each quality band, so every pool holds a gem, a gamble and something between. */
function spread(ps: Player[], n: number, rng: Rng) {
  const all = [...ps].sort((a, b) => roleValue(b) - roleValue(a));
  return Array.from({ length: Math.min(n, all.length) }, (_, i) => rng.pick(all.slice(Math.floor(i * all.length / n), Math.floor((i + 1) * all.length / n))));
}
function deal(s: DreamState, ctx: Ctx) {
  const rng = rngFor(s, ctx, 'pool'), slot = slotNow(s)!, n = db.config.dream.poolSize, free = (pos: Pos[]) => allPlayers().filter(p => pos.includes(p.pos) && !s.seen.includes(p.id) && !s.lineup.some(l => l.player.id === p.id));
  const got = slot === 'SUB' ? [...spread(free(['LI']), 1, rng), ...spread(free(['OH', 'OPP', 'MB']), n - 1, rng)] : spread(free([slotPos(slot)!]), n, rng);
  s.pool = rng.shuffle(got).map(p => p.id); s.seen.push(...s.pool);
}
/** Each opponent plays this same mode up to its line-up: three coaches, four candidates a slot, three rerolls. */
const opponents = (s: DreamState, ctx: Ctx, from: number, to: number) => s.schools.slice(from, to).map(id => buildRival(dream, ctx, { id: `t-${id}`, schoolId: id }, decideDream));
export const dream: Mode<DreamState> = {
  init: ctx => ({ ...base('dream', 'coach'), teamName: ctx.userName, coachDeal: makeRng(ctx.seed + ':deal').shuffle(allCoaches()).slice(0, db.config.dream.coachDeal).map(c => c.id), rerollsLeft: db.config.dream.rerolls, pool: [], seen: [], schools: makeRng(ctx.seed + ':schools').shuffle([...db.schools.keys()]) }),
  act(s, a, ctx) {
    if (s.step === 'coach') {
      if (a.type !== 'coach') return wrongStep(s);
      need(s.coachDeal.includes(a.coachId), 'Choose one of the coaches you were dealt'); signCoach(s, a.coachId); s.step = 'draft'; return deal(s, ctx);
    }
    if (s.step === 'draft') {
      if (a.type === 'reroll') { need(s.rerollsLeft > 0, 'No rerolls left'); s.rerollsLeft--; return deal(s, ctx); }
      if (a.type !== 'pick') return wrongStep(s);
      need(s.pool.includes(a.playerId), 'That player is not in this pool'); signPlayer(s, s.steps, getPlayer(a.playerId)); s.pool = []; s.seen = [];
      if (s.lineup.length < 7) return deal(s, ctx);
      if (!ctx.bot) s.rivals = opponents(s, ctx, 0, 3); return toLineup(s, ctx);
    }
    return sharedAct(s, a, ctx, { step: 'qualifier', enter: (st, user, c) => createTournament('qualifier4', bySeed([user, ...st.rivals.map(asTeam)]), USER, c.seed + ':qualifier'),
      next(st, c) {
        const t = st.tournament!; if (t.format !== 'qualifier4') return false;
        st.qualifier = t; st.qualified = t.qualified!.includes(USER); if (!st.qualified) return false;
        const other = t.qualified!.find(x => x !== USER)!; st.rivals = [st.rivals.find(r => r.id === other)!, ...opponents(st, c, 3, 17)];
        st.tournament = createTournament('nationals16', bySeed([team(t, USER), ...st.rivals.map(asTeam)]), USER, c.seed + ':nationals'); st.step = 'nationals'; return true;
      } });
  },
  view: (s): DreamView => ({ kind: 'dream', ...squadView(s), coachDeal: s.coachDeal, rerollsLeft: s.rerollsLeft, slot: slotNow(s), pool: s.pool, qualifier: s.qualifier && hideSeed(s.qualifier), qualified: s.qualified, rivals: s.rivals.map(rivalView) }),
};
