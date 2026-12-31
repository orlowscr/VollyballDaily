import { useState } from 'react';
import { db } from '../../../shared/db.ts';
import { Link } from '../router.tsx';
import { BackLink, coachOf, effectsText, Empty, Page, PlayerCard, PlayerDialog, plural, school, Section, STAT, STATS, TeamText } from '../ui.tsx';
import type { Player, StatKey } from '../../../shared/types.ts';
import { teamsByName } from './players.tsx';
const nth = (n: number) => { const t = n % 100 > 10 && n % 100 < 14 ? 0 : n % 10; return t === 1 ? 'st' : t === 2 ? 'nd' : t === 3 ? 'rd' : 'th'; };
/** One team: coach, how its players' average stats rank, and the roster. */
export default function Team({ id }: { id: string }) {
  const [open, setOpen] = useState<Player | null>(null), t = school(id), all = [...db.players.values()], list = all.filter(p => p.schoolId === id).sort((a, b) => b.total - a.total), c = coachOf(id);
  if (!t || !list.length) return <Page title="Team not found"><Empty action={<Link className="btn" to="/teams">See all teams</Link>}>No team has that address.</Empty></Page>;
  // Teams with one or two listed players would top every average, so only full teams are ranked.
  const teams = teamsByName().filter(x => !x.partial), avg = (s: string, k: StatKey) => { const l = all.filter(p => p.schoolId === s); return l.reduce((n, p) => n + p.stats[k], 0) / l.length; };
  const rank = (k: StatKey) => 1 + teams.filter(x => avg(x.id, k) > avg(id, k) + 1e-9).length;
  return <Page title={t.name} heading={<TeamText n={t.name} />} intro={plural(list.length, 'player')} actions={<BackLink to="/teams">All teams</BackLink>}>
    <div className="panel split">
      <div>{c ? <><p className="label">Coach</p><h2>{c.name}</h2>{c.specialty && <p>{c.specialty}</p>}<p className="fine">{effectsText(c.effects)}</p><p className="fine">{c.passive.description}</p></> : <><p className="label">Coach</p><p className="muted">None listed</p></>}</div>
      <div><p className="label">{t.partial ? 'Average, out of 5' : `Average rank among ${teams.length} teams`}</p><dl className="ranks">{STATS.map(k => { const n = rank(k); return <div key={k}><dt>{STAT[k]}</dt><dd><b>{t.partial ? avg(id, k).toFixed(1) : n}</b>{!t.partial && <small>{nth(n)}</small>}</dd></div>; })}</dl></div>
    </div>
    <Section title="Players" aside={<small>Stats are out of 5</small>}><div className="cards">{list.map(p => <PlayerCard key={p.id} player={p} selected={false} onSelect={setOpen} />)}</div></Section>
    {open && <PlayerDialog player={open} onClose={() => setOpen(null)} />}
  </Page>;
}
