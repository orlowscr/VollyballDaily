/** A private slot-by-slot draft, a double-chance qualifier and then nationals. */
import type { DreamView } from '../../shared/api.ts';
import type { Player, Pos, TeamSetup, Tournament } from '../../shared/types.ts';
import { db, playSchools } from '../../shared/db.ts';
import { addPlayer, slotPos, SLOTS } from '../../shared/roster.ts';
import { roleValue } from '../../shared/ai.ts';
import { makeRng, type Rng } from '../../shared/rng.ts';
import { createTournament, team } from '../../shared/tournament.ts';
import { allCoaches, allPlayers, base, bySeed, CLUBS, getPlayer, hideSeed, need, rivalView, rngFor, scoutSquad, sharedAct, signCoach, squadView, toLineup, USER, wrongStep, type Base, type Ctx, type Mode } from './common.ts';

export interface DreamState extends Base { coachDeal: string[]; rerollsLeft: number; pool: string[]; /** already shown for this slot */ seen: string[]; qualifier?: Tournament; qualified?: boolean }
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
export const dream: Mode<DreamState> = {
  init: ctx => ({ ...base('dream', 'coach'), teamName: `${ctx.userName}'s Dream Six`, coachDeal: makeRng(ctx.seed + ':deal').shuffle(allCoaches()).slice(0, db.config.dream.coachDeal).map(c => c.id), rerollsLeft: db.config.dream.rerolls, pool: [], seen: [] }),
  act(s, a, ctx) {
    if (s.step === 'coach') {
      if (a.type !== 'coach') return wrongStep(s);
      need(s.coachDeal.includes(a.coachId), 'Choose one of the coaches you were dealt'); signCoach(s, a.coachId); s.step = 'draft'; return deal(s, ctx);
    }
    if (s.step === 'draft') {
      if (a.type === 'reroll') { need(s.rerollsLeft > 0, 'No rerolls left'); s.rerollsLeft--; return deal(s, ctx); }
      if (a.type !== 'pick') return wrongStep(s);
      need(s.pool.includes(a.playerId), 'That player is not in this pool'); s.lineup = addPlayer(s.lineup, getPlayer(a.playerId)); s.pool = []; s.seen = [];
      if (s.lineup.length < 7) return deal(s, ctx);
      const rng = rngFor(s, ctx, 'qualifier'), schools = rng.shuffle(playSchools().filter(x => x.id !== s.schoolId));
      s.rivals = [4, 3, 2].map((depth, i) => scoutSquad(`q${i + 1}`, schools[i]!.id, rng, depth, .6)); return toLineup(s, ctx);
    }
    return sharedAct(s, a, ctx, { step: 'qualifier', enter: (st, user, c) => createTournament('qualifier4', bySeed([user, ...st.rivals as TeamSetup[]]), USER, c.seed + ':qualifier'),
      next(st, c) {
        const t = st.tournament!; if (t.format !== 'qualifier4') return false;
        st.qualifier = t; st.qualified = t.qualified!.includes(USER); if (!st.qualified) return false;
        const rng = rngFor(st, c, 'nationals'), names = rng.shuffle(CLUBS), schools = playSchools().map(x => x.id), other = team(t, t.qualified!.find(x => x !== USER)!);
        const field = Array.from({ length: 14 }, (_, i) => scoutSquad(`n${i + 1}`, rng.pick(schools), rng, i < 4 ? 6 : 3.5, i < 4 ? .75 : .55, names[i]));
        st.rivals = [other, ...field]; st.tournament = createTournament('nationals16', bySeed([team(t, USER), other, ...field]), USER, c.seed + ':nationals'); st.step = 'nationals'; return true;
      } });
  },
  view: (s): DreamView & { rivals: ReturnType<typeof rivalView>[] } => ({ kind: 'dream', ...squadView(s), coachDeal: s.coachDeal, rerollsLeft: s.rerollsLeft, slot: slotNow(s), pool: s.pool, qualifier: s.qualifier && hideSeed(s.qualifier), qualified: s.qualified, rivals: s.rivals.map(rivalView) }),
};
