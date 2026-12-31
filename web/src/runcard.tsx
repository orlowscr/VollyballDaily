import type { RunCard } from '../../shared/api.ts';
import { Link } from './router.tsx';
import { MODE } from './session.tsx';
import { day, plural } from './ui.tsx';
/** One finished run in a list. */
export function RunRow({ r, owner }: { r: RunCard; owner?: boolean }) {
  const last = r.matchIds.at(-1);
  return <li className="item">
    <div className="grow"><strong>{r.label}</strong><small>{MODE[r.mode].name}, {day(r.day)}{r.ranked && ', ranked'}</small></div>
    {r.points > 0 && <b>{plural(r.points, 'point')}</b>}
    {owner ? <Link className="btn" to={`/run/${r.id}`}>Open</Link> : last && <Link className="btn" to={`/match/${last}`}>Watch</Link>}
  </li>;
}
