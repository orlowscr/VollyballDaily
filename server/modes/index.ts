import type { Action, ModeId, RunView } from '../../shared/api.ts';
import { userFixture } from '../../shared/tournament.ts';
import { abandon, hideSeed, type Base, type Ctx, type Mode, type Out } from './common.ts';
import { auction } from './auction.ts';
import { create } from './create.ts';
import { draft } from './draft.ts';
import { dream } from './dream.ts';
import { spin } from './spin.ts';

const modes = { auction, create, draft, dream, spin } as unknown as Record<ModeId, Mode<Base>>;
export const initRun = (mode: ModeId, ctx: Ctx): Base => modes[mode].init(ctx);
/** state + action -> new state. The input is never changed; an illegal action throws GameError. */
export function reduce(state: Base, action: Action, ctx: Ctx): Out {
  const s = structuredClone(state); s.n++;
  if (action.type === 'abandon') { abandon(s); return { state: s }; }
  return { ...(modes[s.mode].act(s, action, ctx) ?? {}), state: s };
}
export const statusOf = (s: Base): RunView['status'] => s.result ? 'done' : s.tournament ? 'tournament' : 'building';
export function runView(meta: { id: string; day: string; ranked: boolean }, s: Base, ctx: Ctx): Omit<RunView, 'rev'> {
  const t = s.tournament;
  return { ...meta, mode: s.mode, status: statusOf(s), step: s.step, view: modes[s.mode].view(s, ctx), ...(t ? { tournament: hideSeed(t), userFixture: userFixture(t) } : {}), matchIds: s.matchIds, lastMatchId: s.matchIds.at(-1), result: s.result };
}
