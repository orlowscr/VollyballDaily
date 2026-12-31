/** Dream Team: a private deal of cards, one slot at a time. */
import { useState } from 'react';
import type { DreamView } from '../../../shared/api.ts';
import { db } from '../../../shared/db.ts';
import { slotPos, SLOTS } from '../../../shared/roster.ts';
import type { RunApi } from '../pages/run.tsx';
import { PlayerCard, POS, Reveal, STAR, teammatesIn } from '../ui.tsx';
import { boostLine, Boosts, CoachChoice, Court, Frame, squadOf } from './shared.tsx';

export default function Dream({ run, act, busy }: RunApi) {
  const v = run.view as DreamView, [sel, setSel] = useState<string | null>(null);
  if (run.step === 'coach') return <Frame title="Choose your coach" help="These were dealt only to you."><CoachChoice ids={v.coachDeal} busy={busy} onPick={id => act({ type: 'coach', coachId: id })} /></Frame>;
  const slot = v.slot, role = slot === 'SUB' ? 'substitute' : slot ? POS[slotPos(slot)!].toLowerCase() : 'player', ps = squadOf(v);
  return <Frame title={`Choose your ${role}`} help={`Player ${v.lineup.length + 1} of ${SLOTS.length}. Your choice is final.`} wide>
    <div className="cards four-up" key={v.pool.join()}>{v.pool.map((id, i) => { const p = db.players.get(id); return p && <Reveal key={id} at={500 + i * 170} star={p.total >= STAR}><PlayerCard player={p} selected={sel === id} onSelect={() => setSel(sel === id ? null : id)} teammates={teammatesIn(p, ps)} note={boostLine(v.lineup, p, v.coachId)}
      action={<button className="btn primary" disabled={busy} onClick={() => act({ type: 'pick', playerId: id })}>Choose {p.name}</button>} /></Reveal>; })}</div>
    <div className="row more center"><button className="btn" disabled={busy || !v.rerollsLeft} onClick={() => act({ type: 'reroll' })}>Reroll all {v.pool.length} ({v.rerollsLeft} left)</button></div>
    <h2 className="squad-h">Your seven</h2><Court lineup={v.lineup} active={slot} /><Boosts v={v} /></Frame>;
}
