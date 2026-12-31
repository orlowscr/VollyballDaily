/** Haikyuu's Dream Team deal. The single-player mode and online matches use the same one. */
import type { Player, Pos, Slot } from './types.ts';
import type { Place } from './board.ts';
import { db } from './db.ts';
import { roleValue } from './ai.ts';
import { slotPos, SLOTS } from './roster.ts';
import type { Rng } from './rng.ts';

const free = (pos: Pos[], gone: Set<string>) => [...db.players.values()].filter(p => pos.includes(p.pos) && !gone.has(p.id));
/** One player from each quality band, so every place holds a gem, a gamble and something between. */
function spread(ps: Player[], n: number, rng: Rng) {
  const all = [...ps].sort((a, b) => roleValue(b) - roleValue(a));
  return Array.from({ length: Math.min(n, all.length) }, (_, i) => rng.pick(all.slice(Math.floor(i * all.length / n), Math.floor((i + 1) * all.length / n))));
}
/** The options for one place. The substitute may be a libero or a second player for another position. */
export function dealPlace(slot: Slot, gone: Set<string>, rng: Rng): Place<Slot> {
  const n = db.config.dream.poolSize, got = slot === 'SUB' ? [...spread(free(['LI'], gone), 1, rng), ...spread(free(['OH', 'OPP', 'MB'], gone), n - 1, rng)] : spread(free([slotPos(slot)!], gone), n, rng);
  const ids = rng.shuffle(got).map(p => p.id); for (const id of ids) gone.add(id); return { slot, ids };
}
/** A whole board. Nobody in `gone` is on it, and nobody is on it twice. */
export const dealBoard = (gone: Set<string>, rng: Rng) => SLOTS.map(s => dealPlace(s, gone, rng));
/** Somebody new for the same job. */
export function another(id: string, slot: string, gone: Set<string>, rng: Rng): string | undefined {
  const pos = db.players.get(id)!.pos, list = free(slot === 'SUB' && pos !== 'LI' ? ['OH', 'OPP', 'MB'] : [pos], gone); return list.length ? rng.pick(list).id : undefined;
}
