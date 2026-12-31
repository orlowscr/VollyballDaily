/** A private board of options for every place, three single rerolls, a double-chance qualifier and then nationals. */
import type { DreamView } from '../../shared/api.ts';
import type { LineupPlayer, Slot, Tournament } from '../../shared/types.ts';
import { mark, replace, shown, type Place } from '../../shared/board.ts';
import { db } from '../../shared/db.ts';
import { another, dealBoard, dealPlace } from '../../shared/dream.ts';
import { SLOTS } from '../../shared/roster.ts';
import { makeRng } from '../../shared/rng.ts';
import { createTournament, team } from '../../shared/tournament.ts';
import { decideDream } from './bots.ts';
import { allCoaches, asTeam, base, buildRival, bySeed, getPlayer, hideSeed, need, rivalView, rngFor, sharedAct, signCoach, squadView, toLineup, USER, wrongStep, type Base, type Ctx, type Mode } from './common.ts';

export interface DreamState extends Base { coachDeal: string[]; rerollsLeft: number; /** every place with its options and the choices so far */ board?: Place<Slot>[]; /** everybody shown so far; nobody comes back */ seen: string[]; /** runs from before the board: the options for one place */ pool?: string[]; /** every opponent's school: three in the qualifier, the rest at nationals */ schools: string[]; qualifier?: Tournament; qualified?: boolean }
/** The board. Runs from before it existed get one that keeps the players already chosen. */
function boardOf(s: DreamState, ctx: Ctx): Place<Slot>[] | undefined {
  if (s.board || s.step !== 'draft') return s.board;
  const gone = new Set([...s.lineup.map(l => l.player.id), ...s.pool ?? []]), rng = makeRng(ctx.seed + ':board');
  return SLOTS.map((slot, i) => { const own = s.lineup.find(l => l.slot === slot)?.player.id; return own ? { slot, ids: [own], pick: own } : i === s.lineup.length && s.pool?.length ? { slot, ids: s.pool } : dealPlace(slot, gone, rng); });
}
const chosen = (board: Place<Slot>[]): LineupPlayer[] => board.flatMap(p => p.pick ? [{ slot: p.slot, player: getPlayer(p.pick) }] : []);
/** Each opponent plays this same mode up to its line-up: three coaches, four options a place, three single rerolls. */
const opponents = (s: DreamState, ctx: Ctx, from: number, to: number) => s.schools.slice(from, to).map(id => buildRival(dream, ctx, { id: `t-${id}`, schoolId: id }, decideDream));
export const dream: Mode<DreamState> = {
  init: ctx => ({ ...base('dream', 'coach'), teamName: ctx.userName, coachDeal: makeRng(ctx.seed + ':deal').shuffle(allCoaches()).slice(0, db.config.dream.coachDeal).map(c => c.id), rerollsLeft: db.config.dream.rerolls, seen: [], schools: makeRng(ctx.seed + ':schools').shuffle([...db.schools.keys()]) }),
  act(s, a, ctx) {
    if (s.step === 'coach') {
      if (a.type !== 'coach') return wrongStep(s);
      need(s.coachDeal.includes(a.coachId), 'Choose one of the coaches you were dealt'); signCoach(s, a.coachId); s.step = 'draft'; s.board = dealBoard(new Set(), rngFor(s, ctx, 'pool')); s.seen = shown(s.board); return;
    }
    if (s.step === 'draft') {
      const board = s.board = boardOf(s, ctx)!; delete s.pool;
      if (a.type === 'pick') { need(mark(board, a.playerId), 'That player is not on your board'); return; }
      if (a.type === 'reroll') {
        need(s.rerollsLeft > 0, 'No rerolls left'); const place = board.find(p => p.ids.includes(a.playerId!)); need(place, 'Choose one player on your board to reroll');
        const next = another(a.playerId!, place.slot, new Set([...s.seen, ...shown(board)]), rngFor(s, ctx, 'reroll')); need(next, 'Nobody else is left for that place'); s.rerollsLeft--; s.seen.push(next); replace(board, a.playerId!, next); return;
      }
      if (a.type !== 'confirm') return wrongStep(s);
      need(board.every(p => p.pick), 'Choose one player for every place'); s.lineup = chosen(board); s.steps = [...s.steps.filter(x => x.kind === 'coach'), ...board.map(p => ({ kind: 'player' as const, id: p.pick! }))];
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
  view(s, ctx): DreamView { const board = s.step === 'draft' ? boardOf(s, ctx)! : []; return { kind: 'dream', ...squadView(board.length ? { ...s, lineup: chosen(board) } : s), coachDeal: s.coachDeal, rerollsLeft: s.rerollsLeft, board, qualifier: s.qualifier && hideSeed(s.qualifier), qualified: s.qualified, rivals: s.rivals.map(rivalView) }; },
};
