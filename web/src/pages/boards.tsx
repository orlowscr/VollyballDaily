import { useState } from 'react';
import { MODES, type BestTeam, type BoardRow, type ModeId } from '../../../shared/api.ts';
import { db } from '../../../shared/db.ts';
import { useLoad } from '../api.ts';
import { Court } from '../modes/shared.tsx';
import { Link } from '../router.tsx';
import { MODE, useSession } from '../session.tsx';
import { Choice, day, Dialog, Empty, Failure, Initials, Loading, nf, Page, plural, Tabs, You } from '../ui.tsx';
type Period = 'daily' | 'all';
export const BoardTabs = ({ at }: { at: 'board' | 'stats' }) => <Tabs label="Leaderboard" value={at} options={[{ id: 'board', name: 'Leaderboard', to: '/leaderboard' }, { id: 'stats', name: 'Statistics', to: '/statistics' }]} />;
export default function Boards() {
  const { me } = useSession(), [period, setPeriod] = useState<Period>('daily'), [mode, setMode] = useState<ModeId | 'all'>('all'), [seen, setSeen] = useState<BoardRow | null>(null);
  const { data, error, reload } = useLoad<{ rows: BoardRow[]; me?: BoardRow; day: string }>(`/leaderboard?period=${period}&mode=${mode}`);
  const podium = (data?.rows.length ?? 0) >= 3, rest = data?.rows.slice(podium ? 3 : 0) ?? [];
  const row = (r: BoardRow) => <tr key={r.userId} className={r.me ? 'me' : ''}><td className="rank">{r.rank}</td><th scope="row"><Link className="person" to={`/profile/${r.userId}`}><Initials name={r.name} /><span className="pname"><strong>{r.name}{r.me && <> <You /></>}</strong><small>{plural(r.runs, 'run')}{r.titles > 0 && `, ${plural(r.titles, 'title')}`}</small>{r.best && <small>{db.plans.get(r.best.team.plan)?.name}</small>}</span></Link></th><td className="see">{r.best && <button type="button" className="btn" aria-label={`${r.name}'s team`} onClick={() => setSeen(r)}>Team</button>}</td><td className="num"><b>{nf(r.points)}</b></td></tr>;
  return <Page title="Leaderboard" intro="Your first run in each mode every day counts here." actions={!me || me.guest ? <Link className="btn primary" to="/signup">Sign up to rank</Link> : undefined}><BoardTabs at="board" />
    <div className="board-switch"><Choice<Period> label="Daily or all time" value={period} onChange={setPeriod} options={[{ id: 'daily', name: 'Daily' }, { id: 'all', name: 'All time' }]} /></div>
    <div className="filters"><label className="short">Mode<select value={mode} onChange={e => setMode(e.target.value as ModeId | 'all')}><option value="all">All modes</option>{MODES.map(m => <option key={m} value={m}>{MODE[m].name}</option>)}</select></label></div>
    {error ? <Failure what="the leaderboard" error={error} retry={reload} /> : !data ? <Loading what="the leaderboard" /> : data.rows.length ? <>{podium && <ol className="podium">{[1, 0, 2].map(i => { const r = data.rows[i]!; return <li key={r.userId}><b className={r.me ? 'you' : undefined}>{r.rank}</b><Link to={`/profile/${r.userId}`}>{r.name}</Link>{r.me && <You />}<strong>{nf(r.points)}</strong><span className="label">Points</span>{r.best && <button type="button" className="btn" aria-label={`${r.name}'s team`} onClick={() => setSeen(r)}>Team</button>}</li>; })}</ol>}
      {(!podium || rest.length > 0) && <table><thead><tr><th scope="col" className="rank"><span className="sr">Rank</span>#</th><th scope="col">Player</th><th scope="col" className="see"><span className="sr">Team</span></th><th scope="col" className="num">Points</th></tr></thead><tbody>{rest.map(row)}{data.me && !data.rows.some(r => r.userId === data.me!.userId) && row({ ...data.me, me: true })}</tbody></table>}</>
      : <Empty action={<Link className="btn" to={mode === 'all' ? '/' : `/play/${mode}`}>Play{mode !== 'all' && ` ${MODE[mode].name}`}</Link>}>No ranked run has finished {period === 'daily' ? 'today' : 'yet'}.</Empty>}
    {seen?.best && <TeamDialog name={seen.name} best={seen.best} onClose={() => setSeen(null)} />}
  </Page>;
}
/** Who played for that place on the board, and how. */
function TeamDialog({ name, best: { team: t, ...run }, onClose }: { name: string; best: BestTeam; onClose: () => void }) {
  return <Dialog wide title={`${name}'s team`} onClose={onClose}><p className="muted">Best run: {MODE[run.mode].name}, {day(run.day)}, {plural(run.points, 'point')}</p>
    <dl className="facts"><div><dt>Gameplan</dt><dd>{db.plans.get(t.plan)?.name}</dd></div><div><dt>Coach</dt><dd>{db.coaches.get(t.coachId)?.name ?? 'None'}</dd></div></dl>
    <Court lineup={t.lineup} captainId={t.captainId} aceId={t.aceId} /></Dialog>;
}
