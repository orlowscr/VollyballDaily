/** Draft: choose a team and a coach, then the draft room. */
import { useMemo, useState } from 'react';
import type { DraftView } from '../../../shared/api.ts';
import type { Player } from '../../../shared/types.ts';
import { db, playSchools } from '../../../shared/db.ts';
import { openSlot, slotPos, SLOTS } from '../../../shared/roster.ts';
import { activeSynergies } from '../../../shared/synergy.ts';
import { DraftRoom, RoomTeamList, type RoomPick } from '../draftroom.tsx';
import { Link } from '../router.tsx';
import type { RunApi } from '../pages/run.tsx';
import { ActiveList, coachOf, Headshot, PlayerDialog, POS, school, StatRow, teammatesIn, teamName, TeamText } from '../ui.tsx';
import { ActBar, CoachChoice, Frame, Gains, ordinal, PlayerTable, slotNote, squadOf } from './shared.tsx';

export default function Draft({ run, act, busy }: RunApi) {
  const v = run.view as DraftView;
  if (run.step === 'school') return <Schools busy={busy} pick={id => act({ type: 'school', schoolId: id })} />;
  if (run.step === 'coach') return <Frame title="Choose your coach" help={`You pick ${ordinal(v.position!)} of ${v.order.length} in round one.`}><CoachChoice ids={v.coachPool} busy={busy} onPick={id => act({ type: 'coach', coachId: id })} /></Frame>;
  return <Room v={v} act={act} busy={busy} />;
}
function Schools({ busy, pick }: { busy: boolean; pick: (id: string) => void }) {
  const [sel, setSel] = useState<string | null>(null), s = school(sel ?? undefined);
  return <Frame title="Choose your team" help="It gives you a name. You can draft players from any team."><div className="tiles">{playSchools().map(x => <button key={x.id} type="button" className={'choice-card' + (sel === x.id ? ' on' : '')} aria-pressed={sel === x.id} onClick={() => setSel(x.id)}><strong><TeamText n={x.name} /></strong><small>{coachOf(x.id)?.name}</small></button>)}</div>
    <ActBar action={<button className="btn primary" disabled={busy || !s} onClick={() => s && pick(s.id)}>{s ? `Play as ${s.short}` : 'Continue'}</button>}><span className="muted">{s ? s.name : 'Choose a team'}</span></ActBar></Frame>;
}
function Room({ v, act, busy }: { v: DraftView; act: RunApi['act']; busy: boolean }) {
  const [open, setOpen] = useState<Player | null>(null), coach = v.coachId ? db.coaches.get(v.coachId) : undefined, mates = squadOf(v);
  const pool = useMemo(() => v.pool.map(id => db.players.get(id)!).filter(Boolean), [v.pool]);
  const blocked = useMemo(() => new Map(v.blocked.map(id => { const p = db.players.get(id)!; return [id, openSlot(v.lineup, p.pos) ? `Reserved: another team still needs a ${p.pos}` : `Your ${p.pos} slots are full`]; })), [v.blocked, v.lineup]);
  const picks = useMemo(() => v.picks.map((k): RoomPick => { const p = db.players.get(k.playerId)!; return { overall: k.overall, teamId: k.teamId, id: p.id, name: p.name, code: p.pos, from: teamName(p), face: size => <Headshot player={p} size={size} />, stats: <div className="hero-stats"><StatRow stats={p.stats} /><span className="stats one"><span><i>TOT</i><b className="hi">{p.total}</b></span></span></div> }; }), [v.picks]);
  const team = (id: string) => { const s = school(id === v.userTeamId ? v.schoolId : v.rivals.find(r => r.id === id)?.schoolId)!; return { name: s.name, short: s.short }; }, why = open ? blocked.get(open.id) : undefined;
  return <DraftRoom picks={picks} order={v.order} rounds={7} userId={v.userTeamId} team={team}
    head={<><div className="room-you"><span className="label">Your team</span><strong><TeamText n={v.teamName} /></strong></div>{coach && <div className="room-coach"><Headshot player={coach} size={40} /><div><span className="label">Your coach</span><strong>{coach.name}</strong></div></div>}</>}
    side={<><RoomTeamList count={`${v.lineup.length} / 7`} slots={SLOTS.map(s => { const p = v.lineup.find(l => l.slot === s)?.player, pos = slotPos(s); return { key: s, code: p?.pos ?? pos ?? 'SUB', label: pos ? POS[pos] : 'Substitute or libero', player: p && { name: p.name, from: teamName(p), face: <Headshot player={p} size={36} />, onOpen: () => setOpen(p) } }; })} />
      <section className="room-panel"><h2 className="label">Boosts</h2><ActiveList list={activeSynergies(mates, v.coachId)} /><Link className="btn" to="/boosts">See all boosts</Link></section></>}
    browse={ready => <><PlayerTable simple players={pool} lineup={v.lineup} coachId={v.coachId} blocked={blocked} onOpen={setOpen} />
      {open && !mates.includes(open) && <PlayerDialog player={open} teammates={teammatesIn(open, mates)} onClose={() => setOpen(null)}>{why ? <p className="bad">{why}.</p> : <><Gains lineup={v.lineup} p={open} coachId={v.coachId} />
        <div className="dialog-act"><span className="muted">{ready ? slotNote(v.lineup, open) : 'Other teams are still picking.'}</span><button className="btn primary" disabled={busy || !ready} onClick={async () => { if (await act({ type: 'pick', playerId: open.id })) setOpen(null); }}>Draft {open.name}</button></div></>}</PlayerDialog>}</>}
    >{open && mates.includes(open) && <PlayerDialog player={open} teammates={teammatesIn(open, mates)} onClose={() => setOpen(null)} />}</DraftRoom>;
}
