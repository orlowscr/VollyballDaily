/** The user's squad by position: front row, back row, then the substitute. */
import type { ReactNode } from 'react';
import type { LineupPlayer, Slot } from '../../shared/types.ts';
import { slotPos } from '../../shared/roster.ts';
import { Headshot, POS, teamName, TeamText } from './ui.tsx';
const ORDER: Slot[] = ['OPP', 'MB1', 'OH1', 'OH2', 'MB2', 'S', 'SUB'];
export interface CourtProps { lineup: LineupPlayer[]; captainId?: string; aceId?: string; /** the slot being filled now */ active?: Slot; onPick?: (l: LineupPlayer) => void; selected?: string; aside?: ReactNode }
export function TeamCourt({ lineup, captainId, aceId, active, onPick, selected, aside }: CourtProps) {
  const cell = (s: Slot) => {
    const l = lineup.find(x => x.slot === s), role = s === 'SUB' ? 'Substitute' : POS[slotPos(s)!], bench = s === 'SUB' ? ' bench' : '';
    if (!l) return <div key={s} className={`spot open${bench}${active === s ? ' now' : ''}`}><span className="label">{role}</span><span className="muted">{active === s ? 'Choosing' : 'Open'}</span></div>;
    const p = l.player, marks = [s === 'SUB' && p.pos, p.id === captainId && 'captain', p.id === aceId && 'ace'].filter(Boolean).join(', ');
    const inner = <><span className="label">{role}{marks && `, ${marks}`}</span><Headshot player={p} /><span className="pname"><strong>{p.name}</strong><small><TeamText n={teamName(p)} /></small></span></>;
    return onPick ? <button key={s} type="button" className={'spot' + bench} aria-pressed={selected === p.id} onClick={() => onPick(l)}>{inner}</button> : <div key={s} className={'spot' + bench}>{inner}</div>;
  };
  return <div className="court">{ORDER.map(cell)}{aside}</div>;
}
