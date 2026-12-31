/** Draft: the board, then the players still on it. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DraftView } from '../../../shared/api.ts';
import type { Player } from '../../../shared/types.ts';
import { db, playSchools } from '../../../shared/db.ts';
import { openSlot } from '../../../shared/roster.ts';
import type { RunApi } from '../pages/run.tsx';
import { coachOf, plural, PlayerDialog, POS, reducedMotion, school, teammatesIn, teamName } from '../ui.tsx';
import { ActBar, CoachChoice, Frame, Gains, ordinal, PlayerTable, slotNote, Squad, squadOf, surname } from './shared.tsx';

const teamAt = (order: string[], n: number) => { const r = Math.floor(n / order.length), i = n % order.length; return order[r % 2 ? order.length - 1 - i : i]; };
export default function Draft({ run, act, busy }: RunApi) {
  const v = run.view as DraftView;
  if (run.step === 'school') return <Schools busy={busy} pick={id => act({ type: 'school', schoolId: id })} />;
  if (run.step === 'coach') return <Frame title="Choose your coach" help={`You pick ${ordinal(v.position!)} of ${v.order.length} in round one.`}><CoachChoice ids={v.coachPool} busy={busy} onPick={id => act({ type: 'coach', coachId: id })} /></Frame>;
  return <Room v={v} act={act} busy={busy} />;
}
function Schools({ busy, pick }: { busy: boolean; pick: (id: string) => void }) {
  const [sel, setSel] = useState<string | null>(null), s = school(sel ?? undefined);
  return <Frame title="Choose your team" help="It gives you a name. You can draft players from any team."><div className="tiles">{playSchools().map(x => <button key={x.id} type="button" className={'choice-card' + (sel === x.id ? ' on' : '')} aria-pressed={sel === x.id} onClick={() => setSel(x.id)}><strong>{x.name}</strong><small>{coachOf(x.id)?.name}</small></button>)}</div>
    <ActBar action={<button className="btn primary" disabled={busy || !s} onClick={() => s && pick(s.id)}>{s ? `Play as ${s.short}` : 'Continue'}</button>}><span className="muted">{s ? s.name : 'Choose a team'}</span></ActBar></Frame>;
}
function Room({ v, act, busy }: { v: DraftView; act: RunApi['act']; busy: boolean }) {
  const [shown, setShown] = useState(v.picks.length), [open, setOpen] = useState<Player | null>(null), n = v.picks.length, revealing = shown < n, N = v.order.length;
  useEffect(() => { if (shown >= n) return; if (reducedMotion()) { setShown(n); return; } const t = setTimeout(() => setShown(s => s + 1), Math.max(45, Math.min(130, 2400 / N))); return () => clearTimeout(t); }, [shown, n, N]);
  const pool = useMemo(() => v.pool.map(id => db.players.get(id)!).filter(Boolean), [v.pool]);
  const blocked = useMemo(() => new Map(v.blocked.map(id => { const p = db.players.get(id)!; return [id, openSlot(v.lineup, p.pos) ? `Reserved: another team still needs a ${p.pos}` : `Your ${p.pos} slots are full`]; })), [v.blocked, v.lineup]);
  let next = n + 1; while (next < N * 7 && teamAt(v.order, next) !== v.userTeamId) next++;
  const why = open ? blocked.get(open.id) : undefined;
  return <Frame wide title={revealing ? 'Other teams are picking' : 'Your pick'} help={<>Round {Math.min(7, Math.floor(n / N) + 1)} of 7, pick {n + 1}. {next < N * 7 ? `Next turn after ${plural(next - n - 1, 'more pick')}.` : 'This is your last pick.'} Open: {v.openPositions.join(', ')}.</>}
    above={<Board v={v} shown={shown} />} side={<Squad v={v} />}>
    <PlayerTable players={pool} lineup={v.lineup} coachId={v.coachId} blocked={blocked} onOpen={setOpen} />
    {open && <PlayerDialog player={open} teammates={teammatesIn(open, squadOf(v))} onClose={() => setOpen(null)}>{why ? <p className="bad">{why}.</p> : <><Gains lineup={v.lineup} p={open} coachId={v.coachId} />
      <div className="dialog-act"><span className="muted">{slotNote(v.lineup, open)}</span><button className="btn primary" disabled={busy || revealing} onClick={async () => { if (await act({ type: 'pick', playerId: open.id })) setOpen(null); }}>Draft {open.name}</button></div></>}</PlayerDialog>}</Frame>;
}
/** Rounds down, teams across, only as far as the draft has gone. */
function Board({ v, shown }: { v: DraftView; shown: number }) {
  const N = v.order.length, box = useRef<HTMLDivElement>(null), by = new Map(v.picks.slice(0, shown).map(p => [(p.round - 1) + ':' + p.teamId, p])), at = shown < N * 7 ? { r: Math.floor(shown / N), id: teamAt(v.order, shown) } : null;
  useEffect(() => { const b = box.current, me = b?.querySelector<HTMLElement>('th.mine'); if (b && me) b.scrollLeft = me.offsetLeft - b.clientWidth / 2 + me.offsetWidth / 2; }, []);
  return <div className="board" ref={box} tabIndex={0} role="region" aria-label="Draft board"><table><thead><tr><th scope="col">Rd</th>{v.order.map(id => { const r = v.rivals.find(x => x.id === id), me = id === v.userTeamId; return <th key={id} scope="col" className={me ? 'mine' : ''}>{me ? 'You' : school(r?.schoolId)?.short}</th>; })}</tr></thead>
    <tbody>{Array.from({ length: Math.min(7, (at?.r ?? 6) + 1) }, (_, r) => <tr key={r}><th scope="row">{r + 1}</th>
      {v.order.map(id => { const k = by.get(r + ':' + id), p = k && db.players.get(k.playerId), now = at?.r === r && at.id === id; return <td key={id} className={(id === v.userTeamId ? 'mine' : '') + (now ? ' now' : '')}>{p ? <><b>{surname(p.name)}</b><small title={`${POS[p.pos]}, ${teamName(p)}`}>{p.pos}, {school(p.schoolId)?.short}</small></> : now ? <small>Picking</small> : null}</td>; })}</tr>)}</tbody></table></div>;
}
