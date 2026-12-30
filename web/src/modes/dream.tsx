/** Dream Team: a private hand of cards, one slot at a time. */
import { useState } from 'react';
import type { DreamView } from '../../../shared/api.ts';
import type { Player } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { slotPos, SLOTS } from '../../../shared/roster.ts';
import { activeSynergies } from '../../../shared/synergy.ts';
import { Crest, Portrait } from '../art.tsx';
import { TeamCourt } from '../court.tsx';
import type { RunApi } from '../pages/run.tsx';
import { ActiveList, Bar, plural, PlayerDialog, POS, school, Section, statRows, tint } from '../ui.tsx';
import { CoachCard, gains, Hints } from './shared.tsx';

export default function Dream({ run, act, busy }: RunApi) {
  const v = run.view as DreamView, [open, setOpen] = useState<Player | null>(null), left = plural(v.rerollsLeft, 'reroll');
  if (run.step === 'coach') return <div className="floor"><div className="floor-in wide"><h2>{v.coachDeal.length} coaches want this job</h2><p className="floor-help">Your choice is final and also decides the colours you wear. You have {left} for the player slots that follow.</p><div className="hand">{v.coachDeal.map(id => <CoachCard key={id} id={id} busy={busy} onPick={() => act({ type: 'coach', coachId: id })} />)}</div></div></div>;
  const n = v.lineup.length + 1, slot = v.slot, role = slot === 'SUB' ? 'substitute' : slot ? POS[slotPos(slot)!].toLowerCase() : 'player';
  return <><div className="floor"><div className="floor-in wide"><div className="clock-row"><div><h2>Choose your {role}</h2><p>Slot {n} of {SLOTS.length}. These {v.pool.length} were dealt only to you{slot === 'SUB' ? '. One is a libero, who covers the back row for your middles all match' : ''}. A choice is final.</p></div><button className="btn" disabled={busy || !v.rerollsLeft} onClick={() => act({ type: 'reroll' })}>{v.rerollsLeft ? `Deal ${v.pool.length} new players, ${left} left` : 'No rerolls left'}</button></div>
      <ul className="hand players" key={v.pool.join()}>{v.pool.map(id => { const p = db.players.get(id); if (!p) return null; const g = gains(v.lineup, p, v.coachId), s = school(p.schoolId); return <li key={id} style={tint(p.schoolId)}><header><Crest school={s} size={34} /><span>{s?.short}</span><b>{p.total}</b></header><div className="hand-id"><Portrait player={p} size={104} /><div><h3>{p.name}</h3><p>{POS[p.pos]}, {p.height} cm</p></div></div>
        <button className="btn primary" disabled={busy} onClick={() => act({ type: 'pick', playerId: id })}>Choose {p.name}</button>
        <dl className="bars mini">{statRows(p.stats, p.sense).map(([k, n, v]) => <div key={k}><dt>{n}</dt><dd><Bar value={v} /><b>{v}</b></dd></div>)}</dl>{g.length > 0 && <p className="good">Switches on {g.map(x => x.name).join(', ')}</p>}
        <button className="btn quiet" onClick={() => setOpen(p)}>Full details</button></li>; })}</ul></div></div>
    <div className="page wide"><div className="two"><Section title={v.teamName}><TeamCourt small lineup={v.lineup} active={slot} colors={school(v.schoolId)?.colors} /></Section><div><Section title="Active synergies"><ActiveList list={activeSynergies(v.lineup.map(l => l.player), v.coachId)} /></Section><Section title="Partners to look for"><Hints lineup={v.lineup} where={() => null} /></Section></div></div></div>
    {open && <PlayerDialog p={open} onClose={() => setOpen(null)} />}</>;
}
