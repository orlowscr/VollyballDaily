/** Draft: a war room built around the sixteen-column board. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DraftView } from '../../../shared/api.ts';
import type { Player } from '../../../shared/types.ts';
import { db, playSchools } from '../../../shared/db.ts';
import { openSlot } from '../../../shared/roster.ts';
import { activeSynergies } from '../../../shared/synergy.ts';
import { Crest } from '../art.tsx';
import { TeamCourt } from '../court.tsx';
import type { RunApi } from '../pages/run.tsx';
import { ActiveList, plural, PlayerDialog, POS, reducedMotion, school, Section, SquadLine, tint } from '../ui.tsx';
import { CoachCard, Gains, Hints, PlayerTable, slotNote } from './shared.tsx';

const teamAt = (order: string[], n: number) => { const r = Math.floor(n / order.length), i = n % order.length; return order[r % 2 ? order.length - 1 - i : i]; };
export default function Draft({ run, act, busy }: RunApi) {
  const v = run.view as DraftView;
  if (run.step === 'school') return <Schools busy={busy} pick={id => act({ type: 'school', schoolId: id })} />;
  if (run.step === 'coach') return <div className="page wide"><Section title="Hire a coach"><p>Coaches are chosen in reverse draft order. You pick {v.position}{['th', 'st', 'nd', 'rd'][v.position! % 10 > 3 || Math.floor(v.position! / 10) === 1 ? 0 : v.position! % 10]} of {v.order.length} in the first round, so {plural(v.rivals.filter(r => r.coachId).length, 'school')} chose before you.</p><div className="coaches">{v.coachPool.map(id => <CoachCard key={id} id={id} busy={busy} onPick={() => act({ type: 'coach', coachId: id })} />)}</div></Section></div>;
  return <Room v={v} act={act} busy={busy} />;
}
function Schools({ busy, pick }: { busy: boolean; pick: (id: string) => void }) {
  return <div className="page wide"><Section title="Which school do you represent?"><p>Your school gives you its colours and name. Every player is still in one shared pool, so you are not tied to its roster.</p>
    <ul className="schools">{playSchools().map(s => <li key={s.id}><button type="button" style={tint(s.id)} disabled={busy} onClick={() => pick(s.id)}><Crest school={s} size={64} /><span><strong>{s.name}</strong>{s.style}</span></button></li>)}</ul></Section></div>;
}
function Room({ v, act, busy }: { v: DraftView; act: RunApi['act']; busy: boolean }) {
  const [shown, setShown] = useState(v.picks.length), [open, setOpen] = useState<Player | null>(null), n = v.picks.length, revealing = shown < n, N = v.order.length;
  useEffect(() => { if (shown >= n) return; if (reducedMotion()) { setShown(n); return; } const t = setTimeout(() => setShown(s => s + 1), Math.max(45, Math.min(130, 2400 / N))); return () => clearTimeout(t); }, [shown, n, N]);
  const pool = useMemo(() => v.pool.map(id => db.players.get(id)!).filter(Boolean), [v.pool]);
  const blocked = useMemo(() => new Map(v.blocked.map(id => { const p = db.players.get(id)!; return [id, openSlot(v.lineup, p.pos) ? `Reserved: another school still needs ${/^o/i.test(POS[p.pos]) ? 'an' : 'a'} ${POS[p.pos].toLowerCase()}` : `You have no open slot for ${/^o/i.test(POS[p.pos]) ? 'an' : 'a'} ${POS[p.pos].toLowerCase()}`]; })), [v.blocked, v.lineup]);
  const owner = (id: string) => { const k = v.picks.find(x => x.playerId === id); return !k || k.teamId === v.userTeamId ? null : k.teamId; };
  let next = n + 1; while (next < N * 7 && teamAt(v.order, next) !== v.userTeamId) next++;
  const players = v.lineup.map(l => l.player), round = Math.floor(n / N) + 1, why = open ? blocked.get(open.id) : undefined, mine = school(v.schoolId);
  return <><div className="floor war"><div className="floor-in wide"><div className="clock-row" aria-live="polite"><h2>{revealing ? 'The other schools are picking' : `You are on the clock, pick ${n + 1}`}</h2><p>Round {round} of 7. {next < N * 7 ? `After this you wait ${plural(next - n - 1, 'pick')}.` : 'This is your last pick.'} Still open: {v.openPositions.map(p => POS[p].toLowerCase()).join(', ')}.</p><button className="btn primary" disabled={revealing} onClick={() => document.getElementById('board-players')?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' })}>Choose a player</button></div>
      <Board v={v} shown={shown} /></div></div>
    <div className="page wide"><div className="two wideleft"><div id="board-players"><Section title="Players on the board"><PlayerTable players={pool} lineup={v.lineup} coachId={v.coachId} blocked={blocked} onOpen={setOpen} /></Section></div>
      <div><Section title={v.teamName}><TeamCourt small lineup={v.lineup} colors={mine?.colors} active={undefined} /></Section>
        <Section title="Active synergies"><ActiveList list={activeSynergies(players, v.coachId)} /></Section>
        <Section title="Partners to look for"><Hints lineup={v.lineup} where={id => owner(id)} /></Section>
        <Section title="Scout the other schools"><div className="stack">{v.order.filter(id => id !== v.userTeamId).map(id => { const r = v.rivals.find(x => x.id === id)!; return <SquadLine key={id} t={r} aside={<small>{r.lineup.length} of 7</small>} />; })}</div></Section></div></div></div>
    {open && <PlayerDialog p={open} onClose={() => setOpen(null)}>{why ? <p className="note-error">{why}.{why.startsWith('Reserved') && ' Every school must be able to field a legal six.'}</p> : <><p>{slotNote(v.lineup, open)}.</p><Gains lineup={v.lineup} p={open} coachId={v.coachId} /><button className="btn primary big" disabled={busy || revealing} onClick={async () => { if (await act({ type: 'pick', playerId: open.id })) setOpen(null); }}>Draft {open.name}</button></>}</PlayerDialog>}</>;
}
function Board({ v, shown }: { v: DraftView; shown: number }) {
  const N = v.order.length, box = useRef<HTMLDivElement>(null), by = new Map(v.picks.slice(0, shown).map(p => [(p.round - 1) + ':' + p.teamId, p])), at = shown < N * 7 ? { r: Math.floor(shown / N), id: teamAt(v.order, shown) } : null;
  useEffect(() => { const b = box.current, me = b?.querySelector<HTMLElement>('th.me'); if (b && me) b.scrollLeft = me.offsetLeft - b.clientWidth / 2; }, []);
  return <div className="board scroll" ref={box} tabIndex={0} role="region" aria-label="Draft board"><table><thead><tr><th scope="col">Round</th>{v.order.map((id, i) => { const r = v.rivals.find(x => x.id === id), s = school(r?.schoolId ?? v.schoolId); return <th key={id} scope="col" className={id === v.userTeamId ? 'me' : ''}><Crest school={s} size={26} /><span>{id === v.userTeamId ? 'You' : s?.short}</span><small>{i + 1}</small></th>; })}</tr></thead>
    <tbody>{Array.from({ length: 7 }, (_, r) => <tr key={r}><th scope="row">{r + 1}<svg viewBox="0 0 24 12" width="24" height="12" aria-label={r % 2 ? 'right to left' : 'left to right'}><path d={r % 2 ? 'M24 6H4M9 1L3 6 9 11' : 'M0 6H20M15 1L21 6 15 11'} fill="none" stroke="currentColor" strokeWidth="2" /></svg></th>
      {v.order.map(id => { const k = by.get(r + ':' + id), p = k && db.players.get(k.playerId), now = at?.r === r && at.id === id; return <td key={id} className={(id === v.userTeamId ? 'me' : '') + (now ? ' now' : '')} style={p ? tint(p.schoolId) : undefined}>{p ? <span className="pick"><b>{p.name.split(' ').slice(1).join(' ') || p.name}</b><small>{p.pos} {p.total}</small></span> : now ? <span className="pick">On the clock</span> : null}</td>; })}</tr>)}</tbody></table></div>;
}
