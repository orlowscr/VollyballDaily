import { useMemo, useState } from 'react';
import type { Pos, StatKey } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { POSITIONS } from '../../../shared/roster.ts';
import { Crest, Portrait } from '../art.tsx';
import { CoachCard } from '../modes/shared.tsx';
import { Link, navigate, useSearch } from '../router.tsx';
import { Empty, Page, PlayerDialog, plural, POS, school, schoolLine, SENSE, Section, STAT, STATS, tint } from '../ui.tsx';

export const LEAGUE: [string, string][] = [['/players', 'Players'], ['/coaches', 'Coaches'], ['/staff', 'Staff'], ['/synergies', 'Synergies'], ['/gameplans', 'Gameplans']];
export const LeagueNav = ({ at }: { at: string }) => <nav className="subnav" aria-label="League guide">{LEAGUE.map(([to, n]) => <Link key={to} to={to} aria-current={to === at ? 'page' : undefined}>{n}</Link>)}</nav>;
export default function Players({ view, id }: { view: string; id: string }) {
  if (view === 'coaches') return <Page wide title="Coaches" intro="Each coach is tied to one school. In a run, your coach's effects, passive and preferred gameplans all shape the match."><LeagueNav at="/coaches" /><div className="coaches">{[...db.coaches.values()].map(c => <CoachCard key={c.id} id={c.id} />)}</div></Page>;
  if (view === 'staff') return <Page title="Staff" intro="Managers and analysts belong to the league but never play. They cannot be drafted, bought or won."><LeagueNav at="/staff" />
    <ul className="plain-list">{[...db.staff.values()].map(s => <li key={s.id} className="run-row"><Crest school={school(s.schoolId)} size={40} /><div className="grow"><strong>{s.name}</strong><small>{s.role}, {school(s.schoolId)?.name}</small></div>{s.note && <p>{s.note}</p>}</li>)}</ul>{!db.staff.size && <Empty>This roster lists no staff.</Empty>}</Page>;
  return <Collection id={id} />;
}
type Sort = 'total' | 'sense' | 'height' | 'name' | StatKey;
function Collection({ id }: { id: string }) {
  const search = useSearch(), sch = new URLSearchParams(search).get('school') ?? '', [q, setQ] = useState(''), [pos, setPos] = useState<Pos | ''>(''), [sort, setSort] = useState<Sort>('total'), [byTeam, setByTeam] = useState(true);
  const all = useMemo(() => [...db.players.values()], []), inSchool = all.filter(p => (!sch || p.schoolId === sch) && p.name.toLowerCase().includes(q.trim().toLowerCase())), s = school(sch), open = id ? db.players.get(id) : undefined;
  const v = (p: typeof all[number]) => sort === 'sense' ? p.sense ?? -1 : sort === 'total' || sort === 'height' ? p[sort] : sort === 'name' ? 0 : p.stats[sort], rows = inSchool.filter(p => !pos || p.pos === pos).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : v(b) - v(a) || b.total - a.total);
  const card = (p: typeof all[number]) => <li key={p.id}><Link to={`/players/${p.id}${search}`} style={tint(p.schoolId)}><Portrait player={p} size={96} /><strong>{p.name}</strong><span>{p.pos}, {school(p.schoolId)?.short}</span><b>{sort === 'name' ? p.total : sort === 'sense' ? p.sense ?? '' : v(p)}</b></Link></li>;
  const teams = [...db.schools.values()].map(t => ({ t, list: rows.filter(p => p.schoolId === t.id), coach: [...db.coaches.values()].find(c => c.schoolId === t.id) })).filter(x => x.list.length).sort((a, b) => a.t.name.localeCompare(b.t.name));
  return <Page wide title="Players" intro={`${all.length} characters from ${db.schools.size} schools. Anyone here can turn up in any mode.`}><LeagueNav at="/players" />
    <div className="filters"><label>Search<input type="search" value={q} onChange={e => setQ(e.target.value)} /></label>
      <label>School<select value={sch} onChange={e => navigate('/players' + (e.target.value ? `?school=${e.target.value}` : ''), true)}><option value="">All schools</option>{[...db.schools.values()].map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>Position<select value={pos} onChange={e => setPos(e.target.value as Pos | '')}><option value="">All ({inSchool.length})</option>{POSITIONS.map(p => <option key={p} value={p}>{POS[p]} ({inSchool.filter(x => x.pos === p).length})</option>)}</select></label>
      <label>Sort by<select value={sort} onChange={e => setSort(e.target.value as Sort)}><option value="total">Overall</option><option value="name">Name</option><option value="height">Height</option>{STATS.map(k => <option key={k} value={k}>{STAT[k]}</option>)}{all.some(p => p.sense !== undefined) && <option value="sense">{SENSE}</option>}</select></label>
      <label>Group by<select value={byTeam ? 'team' : ''} onChange={e => setByTeam(!!e.target.value)}><option value="team">Team</option><option value="">No grouping</option></select></label></div>
    {s && <div className="school-band" style={tint(s.id)}><Crest school={s} size={72} /><div><h2>{s.name}</h2>{schoolLine(s) && <p>{schoolLine(s)}</p>}</div></div>}
    <p role="status">{plural(rows.length, 'player')}</p>
    {rows.length ? byTeam && !sch ? teams.map(({ t, list, coach }) => <section key={t.id} className="team-group"><div className="school-band" style={tint(t.id)}><Crest school={t} size={48} /><div><h2><Link to={`/players?school=${t.id}`}>{t.name}</Link></h2><p>{plural(list.length, 'player')}{coach && `. Coach ${coach.name}${coach.specialty ? `: ${coach.specialty.toLowerCase()}` : ''}`}</p></div></div><ul className="roster">{list.map(card)}</ul></section>) : <ul className="roster">{rows.map(card)}</ul> : <Empty action={<button className="btn" onClick={() => { setQ(''); setPos(''); navigate('/players', true); }}>Clear filters</button>}>No player matches this search.</Empty>}
    {id && (open ? <PlayerDialog key={id} p={open} onClose={() => navigate('/players' + search, true)} /> : <Section title="Player not found"><p>No character has that address. <Link to="/players">See all players</Link></p></Section>)}</Page>;
}
