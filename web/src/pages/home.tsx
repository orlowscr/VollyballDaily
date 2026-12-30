import { useEffect, useState } from 'react';
import { MODES, type Home as HomeData, type ModeId } from '../../../shared/api.ts';
import { db } from '../../../shared/db.ts';
import { serverNow, useLoad } from '../api.ts';
import { Crest, ModeMark, Portrait } from '../art.tsx';
import { Link } from '../router.tsx';
import { RunRow } from '../runcard.tsx';
import { MODE, useSession } from '../session.tsx';
import { Empty, Failure, Loading, nf, plural, POS, schoolLine, Section, tint } from '../ui.tsx';
import { GuestButton } from './auth.tsx';

export function ResetClock({ at, onZero }: { at: string; onZero?: () => void }) {
  const [now, tick] = useState(serverNow), left = Math.max(0, Math.floor((Date.parse(at) - now) / 1000)), done = left === 0;
  useEffect(() => { const t = setInterval(() => tick(serverNow()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (done && onZero) { const t = setTimeout(onZero, 1500); return () => clearTimeout(t); } }, [done, onZero]);
  const two = (n: number) => String(n).padStart(2, '0');
  return <time className="clock">{Math.floor(left / 3600)}:{two(Math.floor(left / 60) % 60)}:{two(left % 60)}</time>;
}
export const rankedLine = (u: { rankedUsed: boolean } | undefined, guest: boolean) => !u ? '' : guest ? 'Practice run, not ranked' : u.rankedUsed ? 'Leaderboard run used today' : 'Leaderboard run open';

export default function Home() {
  const { me, setMe } = useSession(), { data, error, reload } = useLoad<HomeData>(me ? `/home?u=${me.id}` : null);
  useEffect(() => { document.title = 'Sixth Rotation'; }, []);
  useEffect(() => { if (data) setMe(data.me); }, [data, setMe]);
  const u = data?.me ?? me, featured = data?.featured.mode, open = MODES.filter(m => u?.today.modes[m]?.activeRunId);
  const spot = (m: ModeId) => { const d = u?.today.modes[m];
    return <Link key={m} to={d?.activeRunId ? `/run/${d.activeRunId}` : `/play/${m}`} className={'mode-spot' + (m === featured ? ' featured' : '')}>
      <ModeMark mode={m} size={58} /><strong>{MODE[m].name}</strong><span>{m === featured && data ? data.featured.line : MODE[m].line}</span>
      <em>{d?.activeRunId ? 'Continue your run' : u ? rankedLine(d, u.guest) : 'See the rules'}</em></Link>; };
  return <>
    <div className="floor"><div className="floor-in">
      <h1>Five ways to build a team. One net to win at.</h1>
      <div className="net" aria-hidden="true" />
      <div className="mode-court">{MODES.map(spot)}
        <div className="mode-spot you">{u ? <><strong>{u.guest ? 'Playing as a guest' : u.name}</strong>
          <dl><div><dt>Day streak</dt><dd>{u.streak}</dd></div><div><dt>Rally Points</dt><dd>{nf(u.points)}</dd></div><div><dt>Next day in</dt><dd><ResetClock at={u.today.resetsAt} onZero={reload} /><small>at {new Date(u.today.resetsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} your time</small></dd></div></dl></>
          : <><strong>Take the sixth spot</strong><span>Play as many runs as you like. With an account, your first run each day in a mode counts for the leaderboard.</span><div className="row"><Link className="btn primary" to="/signup">Create an account</Link><GuestButton>Play as a guest</GuestButton></div></>}</div>
      </div></div></div>
    <div className="page">
      {open.length > 0 && <Section title="Unfinished runs"><ul className="plain-list">{open.map(m => <li key={m} className="run-row"><ModeMark mode={m} size={34} /><div className="grow"><strong>{MODE[m].name}</strong><small>Saved exactly where you left it</small></div><Link className="btn primary" to={`/run/${u!.today.modes[m].activeRunId}`}>Continue</Link></li>)}</ul></Section>}
      {!me ? <Section title="Look around first"><p>The whole league is open to read: {db.schools.size} schools, {db.players.size} players and {db.synergies.length} synergies.</p><div className="row"><Link className="btn" to="/players">Browse players</Link><Link className="btn" to="/synergies">Browse synergies</Link><Link className="btn" to="/gameplans">Compare gameplans</Link></div></Section>
        : error ? <Failure what="today's results" error={error} retry={reload} /> : !data ? <Loading what="today's results" /> : <Today d={data} />}
    </div></>;
}
function Today({ d }: { d: HomeData }) {
  const p = db.players.get(d.featuredPlayerId), s = db.schools.get(d.featuredSchoolId);
  return <div className="two"><div>
    <Section title="Your recent results" aside={<Link to="/profile">Full record</Link>}>{d.recent.length ? <ul className="plain-list">{d.recent.slice(0, 3).map(r => <RunRow key={r.id} r={r} owner />)}</ul> : <Empty action={<Link className="btn primary" to="/play">Choose a mode</Link>}>Your finished runs will be listed here.</Empty>}</Section>
    <Section title="Latest champions">{d.champions.length ? <ul className="plain-list">{d.champions.slice(0, 3).map(r => <RunRow key={r.id} r={r} />)}</ul> : <p>Nobody has won a title yet. The first champion takes this spot.</p>}</Section></div>
    <div><Section title="Leaderboard" aside={<Link to="/leaderboards">All leaderboards</Link>}>{d.board.length ? <ol className="mini-board">{d.board.slice(0, 5).map(r => <li key={r.userId} className={r.me ? 'me' : ''}><span>{r.rank}</span><Link to={`/profile/${r.userId}`}>{r.name}</Link><b>{nf(r.points)}</b></li>)}</ol> : <p>No points scored yet today. Your first run in any mode could open the board.</p>}</Section>
      {p && <Section title="Featured character"><Link to={`/players/${p.id}`} className="feature" style={tint(p.schoolId)}><Portrait player={p} size={112} /><span><strong>{p.name}</strong>{POS[p.pos]}, {db.schools.get(p.schoolId)?.name}<br />{p.total} overall{p.note && <><br />{p.note}</>}</span></Link></Section>}
      {s && <Section title="Featured school"><div className="feature" style={tint(s.id)}><Crest school={s} size={84} /><span><strong>{s.name}</strong>{schoolLine(s) && <>{schoolLine(s)}<br /></>}<Link className="back" to={`/players?school=${s.id}`}>See the {plural([...db.players.values()].filter(x => x.schoolId === s.id).length, 'player')}</Link></span></div></Section>}
    </div></div>;
}
