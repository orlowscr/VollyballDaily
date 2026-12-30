/** The user's squad standing on its own half: net at the top, attack line below the front row, bench outside the lines. */
import type { ReactNode } from 'react';
import type { LineupPlayer, Slot } from '../../shared/types.ts';
import { slotPos } from '../../shared/roster.ts';
import { POS, tint } from './ui.tsx';
import { Portrait } from './art.tsx';
const FRONT: Slot[] = ['OPP', 'MB1', 'OH1'], BACK: Slot[] = ['OH2', 'MB2', 'S'];
export interface CourtProps { lineup: LineupPlayer[]; captainId?: string; aceId?: string; active?: Slot; onPick?: (l: LineupPlayer) => void; selected?: string; colors?: [string, string]; aside?: ReactNode; small?: boolean }
export function TeamCourt({ lineup, captainId, aceId, active, onPick, selected, colors, aside, small }: CourtProps) {
  const cell = (s: Slot) => {
    const l = lineup.find(x => x.slot === s), role = s === 'SUB' ? 'Substitute' : POS[slotPos(s)!];
    if (!l) return <div key={s} className={'spot open' + (active === s ? ' now' : '')}><span className="spot-ring" /><span className="spot-role">{active === s ? `Choosing ${role.toLowerCase()}` : role}</span></div>;
    const p = l.player, marks = [p.id === captainId && 'Captain', p.id === aceId && 'Ace'].filter(Boolean).join(', ');
    const inner = <><Portrait player={p} colors={colors} size={small ? 52 : 72} /><strong>{p.name}</strong><span className="spot-role">{s === 'SUB' ? `Substitute, ${POS[p.pos].toLowerCase()}` : role}</span>{marks && <span className="spot-mark">{marks}</span>}</>;
    return onPick ? <button key={s} type="button" className="spot" style={tint(p.schoolId)} aria-pressed={selected === p.id} onClick={() => onPick(l)}>{inner}</button> : <div key={s} className="spot" style={tint(p.schoolId)}>{inner}</div>;
  };
  return <div className={'team-court' + (small ? ' small' : '')}><div className="net" aria-hidden="true" /><div className="half"><div className="front">{FRONT.map(cell)}</div><div className="backrow">{BACK.map(cell)}</div></div><div className="bench">{cell('SUB')}{aside}</div></div>;
}
