import { useState } from 'react';
import { MODES, type BoardRow, type ModeId } from '../../../shared/api.ts';
import { useLoad } from '../api.ts';
import { Link } from '../router.tsx';
import { MODE, useSession } from '../session.tsx';
import { Choice, Empty, Failure, Initials, Loading, nf, Page, plural, Tabs, You } from '../ui.tsx';
type Period = 'daily' | 'weekly' | 'all';
export const BoardTabs = ({ at }: { at: 'board' | 'stats' }) => <Tabs label="Leaderboard" value={at} options={[{ id: 'board', name: 'Leaderboard', to: '/leaderboard' }, { id: 'stats', name: 'Statistics', to: '/statistics' }]} />;
export default function Boards() {
  const { me } = useSession(), [period, setPeriod] = useState<Period>('daily'), [mode, setMode] = useState<ModeId | 'all'>('all');
  const { data, error, reload } = useLoad<{ rows: BoardRow[]; me?: BoardRow; day: string }>(`/leaderboard?period=${period}&mode=${mode}`);
  const podium = (data?.rows.length ?? 0) >= 3, rest = data?.rows.slice(podium ? 3 : 0) ?? [];
  const row = (r: BoardRow) => <tr key={r.userId} className={r.me ? 'me' : ''}><td className="rank">{r.rank}</td><th scope="row"><Link className="person" to={`/profile/${r.userId}`}><Initials name={r.name} /><span className="pname"><strong>{r.name}{r.me && <> <You /></>}</strong><small>{plural(r.runs, 'run')}{r.titles > 0 && `, ${plural(r.titles, 'title')}`}</small></span></Link></th><td className="num"><b>{nf(r.points)}</b></td></tr>;
  return <Page title="Leaderboard" intro="Your first run in each mode every day counts here." actions={!me || me.guest ? <Link className="btn primary" to="/signup">Sign up to rank</Link> : undefined}><BoardTabs at="board" />
    <div className="filters"><Choice<Period> label="Period" value={period} onChange={setPeriod} options={[{ id: 'daily', name: 'Today' }, { id: 'weekly', name: 'This week' }, { id: 'all', name: 'All time' }]} />
      <label className="short">Mode<select value={mode} onChange={e => setMode(e.target.value as ModeId | 'all')}><option value="all">All modes</option>{MODES.map(m => <option key={m} value={m}>{MODE[m].name}</option>)}</select></label></div>
    {error ? <Failure what="the leaderboard" error={error} retry={reload} /> : !data ? <Loading what="the leaderboard" /> : data.rows.length ? <>{podium && <ol className="podium">{[1, 0, 2].map(i => { const r = data.rows[i]!; return <li key={r.userId}><b className={r.me ? 'you' : undefined}>{r.rank}</b><Link to={`/profile/${r.userId}`}>{r.name}</Link>{r.me && <You />}<strong>{nf(r.points)}</strong><span className="label">Points</span></li>; })}</ol>}
      {(!podium || rest.length > 0) && <table><thead><tr><th scope="col" className="rank"><span className="sr">Rank</span>#</th><th scope="col">Player</th><th scope="col" className="num">Points</th></tr></thead><tbody>{rest.map(row)}{data.me && !data.rows.some(r => r.userId === data.me!.userId) && row({ ...data.me, me: true })}</tbody></table>}</>
      : <Empty action={<Link className="btn" to={mode === 'all' ? '/' : `/play/${mode}`}>Play{mode !== 'all' && ` ${MODE[mode].name}`}</Link>}>No ranked run has finished {period === 'daily' ? 'today' : period === 'weekly' ? 'this week' : 'yet'}.</Empty>}
  </Page>;
}
