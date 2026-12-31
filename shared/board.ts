/** The Dream Team board: every place of a team with its options, all on the table at once. One player can be swapped at a time, a few times for the whole team. */
export interface Place<S extends string = string> { slot: S; /** the options, always in the same order on screen */ ids: string[]; pick?: string }
export const shown = (board: Place[]) => board.flatMap(p => p.ids);
export const picks = (board: Place[]) => board.flatMap(p => p.pick ? [p.pick] : []);
/** Marks an option as the choice for its place, or takes the mark off again. */
export function mark(board: Place[], id: string): boolean { const p = board.find(x => x.ids.includes(id)); if (!p) return false; if (p.pick === id) delete p.pick; else p.pick = id; return true; }
/** Puts somebody else exactly where `id` stood. Nothing else on the board moves. */
export function replace(board: Place[], id: string, next: string) { const p = board.find(x => x.ids.includes(id))!; p.ids[p.ids.indexOf(id)] = next; if (p.pick === id) delete p.pick; }
