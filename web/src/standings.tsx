/** The leaderboard itself, the same for every game: one block per person, with the numbers named and the team written out. */
import { useState, type ReactNode } from 'react';
import { Link } from './router.tsx';
import { Choice, day, Initials, nf, plural, TeamText, You } from './ui.tsx';
interface Row<B> { rank: number; userId: string; name: string; points: number; runs: number; titles: number; me?: boolean; best?: B }
export interface Member { id: string; face: ReactNode; name: string; pos: string; team: string }
export type Period = 'daily' | 'all';
export function BoardPick<M extends string>({ period, onPeriod, mode, onMode, modes }: { period: Period; onPeriod: (p: Period) => void; mode: M | 'all'; onMode: (m: M | 'all') => void; modes: { id: M; name: string }[] }) {
  return <><div className="board-switch"><Choice<Period> label="Daily or all time" value={period} onChange={onPeriod} options={[{ id: 'daily', name: 'Daily' }, { id: 'all', name: 'All time' }]} /></div>
    <div className="board-modes"><Choice<M | 'all'> label="Mode" value={mode} onChange={onMode} options={[{ id: 'all', name: 'All modes' }, ...modes]} /></div></>;
}
export function Standings<B extends { day: string; points: number }>({ rows, me, mode, how, team, view, onView }: { rows: Row<B>[]; /** you, when you are below the last row */ me?: Row<B>; mode: (b: B) => string; how: (b: B) => [string, string][]; team: (b: B) => Member[]; view: string; onView: (r: Row<B>) => void }) {
  const [open, setOpen] = useState<Record<string, boolean>>({}), list = me && !rows.some(r => r.userId === me.userId) ? [...rows, { ...me, me: true }] : rows;
  return <ol className="standings">{list.map(r => { const b = r.best, on = open[r.userId] ?? (r.rank <= 3 || !!r.me); return <li key={r.userId} className={r.me ? 'mine' : undefined}>
    <div className="st-head"><span className={r.rank <= 3 ? 'st-rank lead3' : 'st-rank'}>{r.rank}</span>
      <Link className="person" to={`/profile/${r.userId}`}><Initials name={r.name} size={44} /><span className="st-name"><strong>{r.name}</strong>{r.me && <You />}</span></Link>
      <dl><div><dt>Runs</dt><dd>{nf(r.runs)}</dd></div><div><dt>Titles</dt><dd>{nf(r.titles)}</dd></div><div className="st-points"><dt>Points</dt><dd>{nf(r.points)}</dd></div></dl></div>
    {b && <><div className="st-bar"><p>Best run: <b>{mode(b)}</b>, {day(b.day)}, {plural(b.points, 'point')}</p><button type="button" className="btn" aria-expanded={on} aria-label={`${on ? 'Hide' : 'Show'} ${r.name}'s team`} onClick={() => setOpen({ ...open, [r.userId]: !on })}>{on ? 'Hide team' : 'Show team'}</button></div>
      {on && <div className="st-team"><ul className={team(b).length === 5 ? 'five' : undefined}>{team(b).map(p => <li key={p.id}>{p.face}<span className="pname"><strong>{p.name}</strong><small>{p.pos}, <TeamText n={p.team} /></small></span></li>)}</ul>
        <div className="st-how"><dl>{how(b).map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl><button type="button" className="btn" aria-label={`${view}: ${r.name}'s team`} onClick={() => onView(r)}>{view}</button></div></div>}</>}
  </li>; })}</ol>;
}
