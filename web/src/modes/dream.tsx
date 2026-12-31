/** Dream Team: choose a coach, then one player for every place, all on one page. */
import { useState } from 'react';
import type { DreamView } from '../../../shared/api.ts';
import type { Slot } from '../../../shared/types.ts';
import { picks } from '../../../shared/board.ts';
import { db } from '../../../shared/db.ts';
import { slotPos } from '../../../shared/roster.ts';
import type { RunApi } from '../pages/run.tsx';
import { DreamBoard, Rerolls, type Option } from '../dreamboard.tsx';
import { Headshot, PlayerDialog, PlayerName, POS, STAR, StatRow, teammatesIn } from '../ui.tsx';
import { ActBar, boostLine, Boosts, CoachChoice, Court, Frame, squadOf } from './shared.tsx';

export const placeName = (s: string) => s === 'SUB' ? 'Substitute' : `${POS[slotPos(s as Slot)!]}${/[12]$/.test(s) ? ` ${s.at(-1)}` : ''}`;
/** One option as this game shows a player. */
export function optionOf(id: string, slot: string, v: Pick<DreamView, 'lineup' | 'coachId'>): Option | undefined {
  const p = db.players.get(id); return p && { name: p.name, face: <Headshot player={p} size={40} />, title: <PlayerName player={p} />, total: <>{p.total}<small>/30</small></>, stats: <StatRow stats={p.stats} />, star: p.total >= STAR, note: boostLine(v.lineup.filter(l => l.slot !== slot), p, v.coachId) };
}
export default function Dream({ run, act, busy }: RunApi) {
  const v = run.view as DreamView, [open, setOpen] = useState<string | null>(null), p = open ? db.players.get(open) : undefined;
  if (run.step === 'coach') return <Frame title="Choose your coach" help="These were dealt only to you."><CoachChoice ids={v.coachDeal} busy={busy} onPick={id => act({ type: 'coach', coachId: id })} /></Frame>;
  const n = picks(v.board).length, all = v.board.length;
  return <Frame title="Choose your seven" help="One player for each place. A reroll swaps only that player." wide>
    <DreamBoard board={v.board} label={placeName} option={(id, x) => optionOf(id, x.slot, v)} left={v.rerollsLeft} busy={busy} onPick={id => act({ type: 'pick', playerId: id })} onReroll={id => act({ type: 'reroll', playerId: id })} onOpen={setOpen} />
    <h2 className="squad-h">Your seven</h2><Court lineup={v.lineup} /><Boosts v={v} />
    <ActBar action={<button className="btn primary" disabled={busy || n < all} onClick={() => act({ type: 'confirm' })}>Confirm team</button>}><Rerolls left={v.rerollsLeft} chosen={n} of={all} /></ActBar>
    {p && <PlayerDialog player={p} teammates={teammatesIn(p, squadOf(v))} onClose={() => setOpen(null)} />}</Frame>;
}
