/** The Dream Team board of both games: every place with its options on one page. Each option can be swapped on its own. */
import { useEffect, useRef, type ReactNode } from 'react';
import type { Place } from '../../shared/board.ts';
import { plural, Reveal } from './ui.tsx';

export interface Option { name: string; /** what the card shows, top to bottom */ face: ReactNode; title: ReactNode; total: ReactNode; stats: ReactNode; note?: ReactNode; star?: boolean }
export function DreamBoard({ board, label, option, left, busy, onPick, onReroll, onOpen }: { board: Place[]; label: (slot: string) => string; option: (id: string, p: Place) => Option | undefined; left: number; busy: boolean; onPick: (id: string) => void; onReroll: (id: string) => void; onOpen: (id: string) => void }) {
  const first = useRef(true); useEffect(() => { first.current = false; }, []); let n = 0;
  return <div className="dream-board">{board.map((p, i) => <section key={i} className="dream-place"><h3>{label(p.slot)} <small>{p.pick ? 'Chosen' : 'Choose one'}</small></h3><div className="dream-options">{p.ids.map(id => { const o = option(id, p), on = p.pick === id; return o && <Reveal key={id} at={first.current ? 300 + n++ * 35 : 550} star={o.star}>
    <article className={'pcard' + (on ? ' on' : '')}><button type="button" className="pcard-main" aria-pressed={on} disabled={busy} onClick={() => onPick(id)}>{o.face}{o.title}<span className="total">{o.total}</span>{o.stats}</button>{o.note && <p className="fine">{o.note}</p>}
      <div className="dream-act"><button type="button" className="btn" disabled={busy || left < 1} onClick={() => onReroll(id)} aria-label={`Reroll ${o.name}`}>Reroll</button><button type="button" className="btn quiet" onClick={() => onOpen(id)} aria-label={`Details of ${o.name}`}>Details</button></div></article></Reveal>; })}</div></section>)}</div>;
}
/** The one counter for the whole team. */
export const Rerolls = ({ left, chosen, of }: { left: number; chosen: number; of: number }) => <p className={'rerolls' + (left ? '' : ' none')} role="status"><b>{left}</b><span>{left ? `${left === 1 ? 'reroll' : 'rerolls'} left for the whole team` : 'No rerolls left'}<small>{chosen} of {plural(of, 'place')} chosen</small></span></p>;
