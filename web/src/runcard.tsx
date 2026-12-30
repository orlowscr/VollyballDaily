import type { RunCard } from '../../shared/api.ts';
import { Crest, ModeMark } from './art.tsx';
import { Link } from './router.tsx';
import { MODE } from './session.tsx';
import { day, plural, school } from './ui.tsx';
/** One finished run in a list, with its matches a tap away. */
export function RunRow({ r, owner }: { r: RunCard; owner?: boolean }) {
  return <li className="run-row">{r.team ? <Crest school={school(r.team.schoolId)} colors={r.team.colors} size={34} /> : <ModeMark mode={r.mode} size={34} />}
    <div className="grow"><strong>{r.label}</strong><small>{r.team?.name ? `${r.team.name}, ` : ''}{MODE[r.mode].name}, {day(r.day)}{r.ranked ? ', leaderboard run' : ', extra run'}</small></div>
    {r.points > 0 && <b className="pts">{plural(r.points, 'point')}</b>}
    {(owner || r.matchIds.length > 0) && <div className="run-links">{owner && <Link to={`/run/${r.id}`}>Open run</Link>}{r.matchIds.map((m, i) => <Link key={m} to={`/match/${m}`} aria-label={`Watch match ${i + 1}`}>{r.matchIds.length > 1 ? `Match ${i + 1}` : 'Watch match'}</Link>)}</div>}</li>;
}
