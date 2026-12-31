/** Leaderboard and profile. Points are kept apart from volleyball. */
import { useState } from 'react';
import type { BoardRow, Profile as P } from '../../../universes/blue-lock/api.ts';
import type { ModeId } from '../../../universes/blue-lock/modes.ts';
import { PLACE } from '../../../universes/blue-lock/cup.ts';
import { post, useLoad } from '../api.ts';
import { GuestButton } from '../pages/auth.tsx';
import { Link, navigate } from '../router.tsx';
import { useSession } from '../session.tsx';
import { Choice, day, Empty, Failure, Initials, Loading, nf, Note, Page, plural, Section, useAction, You } from '../ui.tsx';
import { MODE, MODES } from './parts.tsx';
type Period = 'daily' | 'weekly' | 'all';
export function Boards() {
  const { me } = useSession(), [period, setPeriod] = useState<Period>('daily'), [mode, setMode] = useState<ModeId | 'all'>('all'), { data, error, reload } = useLoad<{ rows: BoardRow[]; me?: BoardRow }>(`/u/blue-lock/leaderboard?period=${period}&mode=${mode}`);
  const row = (r: BoardRow) => <tr key={r.userId} className={r.me ? 'me' : ''}><td className="rank">{r.rank}</td><th scope="row"><Link className="person" to={`/profile/${r.userId}`}><Initials name={r.name} /><span className="pname"><strong>{r.name}{r.me && <> <You /></>}</strong><small>{plural(r.runs, 'run')}{r.titles > 0 && `, ${plural(r.titles, 'title')}`}</small></span></Link></th><td className="num"><b>{nf(r.points)}</b></td></tr>;
  return <Page title="Leaderboard" intro="Your first run in each Blue Lock mode every day counts here." actions={!me || me.guest ? <Link className="btn primary" to="/signup">Sign up to rank</Link> : undefined}>
    <div className="filters"><Choice<Period> label="Period" value={period} onChange={setPeriod} options={[{ id: 'daily', name: 'Today' }, { id: 'weekly', name: 'This week' }, { id: 'all', name: 'All time' }]} /><label className="short">Mode<select value={mode} onChange={e => setMode(e.target.value as ModeId | 'all')}><option value="all">All modes</option>{MODES.map(m => <option key={m} value={m}>{MODE[m].name}</option>)}</select></label></div>
    {error ? <Failure what="the leaderboard" error={error} retry={reload} /> : !data ? <Loading what="the leaderboard" /> : data.rows.length ? <table><thead><tr><th scope="col" className="rank"><span className="sr">Rank</span>#</th><th scope="col">Player</th><th scope="col" className="num">Points</th></tr></thead><tbody>{data.rows.map(row)}{data.me && !data.rows.some(r => r.me) && row(data.me)}</tbody></table>
      : <Empty action={<Link className="btn" to={mode === 'all' ? '/' : `/play/${mode}`}>Play</Link>}>No ranked run has finished {period === 'daily' ? 'today' : period === 'weekly' ? 'this week' : 'yet'}.</Empty>}</Page>;
}
export function Profile({ id }: { id: string }) {
  const { me, setMe } = useSession(), own = id === 'me' || id === me?.id, { data: p, error, reload } = useLoad<P>(own && !me ? null : `/u/blue-lock/profile/${own ? 'me' : encodeURIComponent(id)}`), { busy, error: failed, run } = useAction();
  if (own && !me) return <Page title="Profile" intro="Sign up to keep your record."><div className="row"><Link className="btn primary" to="/signup">Sign up</Link><Link className="btn" to="/login">Log in</Link><GuestButton>Play as guest</GuestButton></div></Page>;
  if (error) return <Page title="Profile">{error.status === 404 ? <Empty action={<Link className="btn" to="/leaderboard">See the leaderboard</Link>}>There is no profile at this address.</Empty> : <Failure what="this profile" error={error} retry={reload} />}</Page>;
  if (!p) return <Page title="Profile"><Loading what="the profile" /></Page>; const guest = own && !!me?.guest;
  return <Page title={guest ? 'Guest' : p.name} intro={guest ? 'Saved in this browser only. Sign up to keep it.' : 'Blue Lock record'} actions={own && <>{guest && <Link className="btn primary" to="/signup">Sign up</Link>}<button className="btn quiet" disabled={busy} onClick={() => run(async () => { await post('/auth/logout'); setMe(null); navigate('/'); })}>{guest ? 'Leave guest' : 'Log out'}</button></>}><Note error={failed} />
    <dl className="figures"><div><dt>Points</dt><dd>{nf(p.points)}</dd></div><div><dt>Titles</dt><dd>{p.titles}</dd></div><div><dt>Won</dt><dd>{p.wins}<small> of {p.matches}, {p.draws} drawn</small></dd></div><div><dt>Goals</dt><dd>{p.goals}<small> against {p.against}</small></dd></div></dl>
    <Section title="Recent runs">{p.runs.length ? <ul className="rows">{p.runs.map(r => <li key={r.id} className="item"><div className="grow"><strong>{PLACE[r.place]}</strong><small>{MODE[r.mode].name}, {day(r.day)}{r.ranked && ', ranked'}</small></div>{r.points > 0 && <b>{plural(r.points, 'point')}</b>}{own ? <Link className="btn" to={`/run/${r.id}`}>Open</Link> : r.matchIds.length > 0 && <Link className="btn" to={`/match/${r.matchIds.at(-1)}`}>Watch</Link>}</li>)}</ul> : <Empty action={own && <Link className="btn" to="/">Play</Link>}>No finished run yet.</Empty>}</Section></Page>;
}
