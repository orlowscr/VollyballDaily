import { db } from '../../../shared/db.ts';
import { Link } from '../router.tsx';
import { coachOf, Page, plural, TeamText } from '../ui.tsx';
import { GuideTabs, teamsByName } from './players.tsx';
export default function Teams() {
  const all = [...db.players.values()];
  return <Page title="Teams"><GuideTabs at="teams" />
    <ul className="team-list">{teamsByName().map(t => { const c = coachOf(t.id);
      return <li key={t.id}><Link className="tile" to={`/teams/${t.id}`}><strong><TeamText n={t.name} /></strong><small>{c && <>Coach {c.name}<br /></>}{plural(all.filter(p => p.schoolId === t.id).length, 'player')}</small></Link></li>; })}</ul></Page>;
}
