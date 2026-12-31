import { useEffect, useState } from 'react';
import { MODES, type Me, type ModeId } from '../../../shared/api.ts';
import { PLACEMENT_LABEL } from '../../../shared/tournament.ts';
import { serverNow } from '../api.ts';
import { Link } from '../router.tsx';
import { MODE, useSession } from '../session.tsx';
import { Initials, nf } from '../ui.tsx';

/** Time to the next game day, to the minute. */
function ResetsIn({ at, onZero }: { at: string; onZero: () => void }) {
  const [now, tick] = useState(serverNow), left = Math.max(0, Date.parse(at) - now), min = Math.ceil(left / 60000);
  useEffect(() => { const t = setInterval(() => tick(serverNow()), 15000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!left) { const t = setTimeout(onZero, 1500); return () => clearTimeout(t); } }, [left, onZero]);
  return <>{min >= 60 && `${Math.floor(min / 60)} h `}{min % 60} min</>;
}
/** What today still holds for this mode. */
export function status(me: Me | null, m: ModeId): string {
  const d = me?.today.modes[m]; if (!me || !d) return '';
  if (d.activeRunId) return 'In progress';
  if (d.bestPlacement) return `Best today: ${PLACEMENT_LABEL[d.bestPlacement] ?? 'Ended early'}`;
  return me.guest || d.rankedUsed ? 'Unranked' : 'Ranked run open';
}
export default function Home() {
  const { me, refresh } = useSession(), [reset] = useState(() => () => { void refresh().catch(() => {}); });
  const today = me?.today.modes, saved = MODES.find(m => today?.[m].activeRunId), played = MODES.filter(m => today?.[m].runsToday).length, name = me && !me.guest ? me.name : 'Guest';
  useEffect(() => { document.title = 'RANDYBONYOAH'; reset(); }, [reset]);
  return <div className="page">
    <header className="page-head"><div><h1 tabIndex={-1}>Play</h1><p className="lead">Your first run in each mode every day is ranked. Play as many as you like.</p></div>
      <div className="panel as"><Initials name={name} size={48} /><div className="grow"><span className="label">Playing as</span><strong>{name}</strong><small>{me && !me.guest ? `Streak ${me.streak}, ${nf(me.points)} points` : 'Guests are not ranked'}</small></div>
        {(!me || me.guest) && <Link className={saved ? 'btn' : 'btn primary'} to="/signup">Sign up</Link>}</div></header>
    <div className="panel item resume feature"><div className="grow"><h2>Friendly match</h2><p className="muted">Build both teams yourself, choose the coaches and gameplans and watch them play.</p></div><Link className="btn" to="/friendly">Build two teams</Link></div>
    <div className="panel item resume"><div className="grow"><h2>Online match</h2><p className="muted">Play one other person in a private room. Choose, draft, bid, spin or build Dream Teams, then watch the match together.</p></div><Link className="btn" to="/online">Play online</Link></div>
    <div className="today"><h2>Today</h2><span className="fine">{played} of {MODES.length} modes played</span><span className="ticks" aria-hidden="true">{MODES.map((m, i) => <i key={m} className={i < played ? 'on' : ''} />)}</span></div>
    {saved && <div className="panel item resume"><div className="grow"><span className="label">Unfinished run</span><strong>{MODE[saved].name}</strong></div><Link className="btn primary" to={`/run/${today![saved].activeRunId}`}>Continue</Link></div>}
    <ul className="rows modes">{MODES.map(m => { const run = today?.[m].activeRunId;
      return <li key={m} className="item"><div className="grow"><h2>{MODE[m].name}</h2><p className="muted">{MODE[m].line}</p></div><span className="fine">{status(me, m)}</span>
        <Link className="btn" to={run ? `/run/${run}` : `/play/${m}`} aria-label={`${run ? 'Continue' : 'Play'} ${MODE[m].name}`}>{run ? 'Continue' : 'Play'}</Link></li>; })}</ul>
    {me && <p className="fine more">New day in <ResetsIn at={me.today.resetsAt} onZero={reset} /></p>}
  </div>;
}
