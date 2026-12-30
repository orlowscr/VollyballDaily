import { useState } from 'react';
import { MODES, type BoardRow, type ModeId } from '../../../shared/api.ts';
import { useLoad } from '../api.ts';
import { Link } from '../router.tsx';
import { MODE, useSession } from '../session.tsx';
import { Choice, day, Empty, Failure, Loading, nf, Page } from '../ui.tsx';
type Period = 'daily' | 'weekly' | 'all';
export default function Boards() {
  const { me } = useSession(), [period, setPeriod] = useState<Period>('daily'), [mode, setMode] = useState<ModeId | 'all'>('all');
  const { data, error, reload } = useLoad<{ rows: BoardRow[]; me?: BoardRow; day: string }>(`/leaderboard?period=${period}&mode=${mode}`);
  const row = (r: BoardRow) => <tr key={r.userId} className={r.me ? 'me' : ''}><td className="num rank">{r.rank}</td><th scope="row"><Link to={`/profile/${r.userId}`}>{r.name}</Link>{r.me && ' (you)'}</th><td className="num"><b>{nf(r.points)}</b></td><td className="num opt">{r.runs}</td><td className="num opt">{r.titles}</td></tr>;
  return <Page title="Leaderboards" intro="Only the first run each account starts per mode per day scores here. Everyone can play as many extra runs as they like." actions={!me || me.guest ? <Link className="btn primary" to="/signup">Create an account to rank</Link> : <Link className="btn primary" to="/play">Play</Link>}>
    <div className="filters"><Choice<Period> label="Period" value={period} onChange={setPeriod} options={[{ id: 'daily', name: 'Today' }, { id: 'weekly', name: 'This week' }, { id: 'all', name: 'All time' }]} />
      <label>Mode<select value={mode} onChange={e => setMode(e.target.value as ModeId | 'all')}><option value="all">All modes</option>{MODES.map(m => <option key={m} value={m}>{MODE[m].name}</option>)}</select></label></div>
    {error ? <Failure what="the leaderboard" error={error} retry={reload} /> : !data ? <Loading what="the leaderboard" /> : data.rows.length ? <table className="data ranks"><caption>{period === 'daily' ? `Game day ${day(data.day)}` : period === 'weekly' ? 'This week' : 'Since the first match'}, {mode === 'all' ? 'all modes' : MODE[mode].name}</caption><thead><tr><th scope="col" className="num">Rank</th><th scope="col">Player</th><th scope="col" className="num">Points</th><th scope="col" className="num opt">Runs</th><th scope="col" className="num opt">Titles</th></tr></thead><tbody>{data.rows.map(row)}{data.me && !data.rows.some(r => r.userId === data.me!.userId) && row({ ...data.me, me: true })}</tbody></table>
      : <Empty action={<Link className="btn primary" to={mode === 'all' ? '/play' : `/play/${mode}`}>Play {mode === 'all' ? 'a mode' : MODE[mode].name}</Link>}>No ranked run has finished {period === 'daily' ? 'today' : period === 'weekly' ? 'this week' : ''} yet. First place is open.</Empty>}
  </Page>;
}
