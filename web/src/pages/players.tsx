import { useState } from 'react';
import type { Player, Pos, StatKey } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { POSITIONS } from '../../../shared/roster.ts';
import { Link, navigate, useSearch } from '../router.tsx';
import { coachOf, Empty, Page, PlayerDialog, PlayerHead, PlayerRow, plural, POS, STAT, STATS, Tabs, useMore } from '../ui.tsx';

type View = 'players' | 'teams' | 'coaches' | 'boosts' | 'gameplans';
const TABS: { id: View; name: string; to: string }[] = [{ id: 'players', name: 'Players', to: '/players' }, { id: 'teams', name: 'Teams', to: '/teams' }, { id: 'coaches', name: 'Coaches', to: '/coaches' }, { id: 'boosts', name: 'Boosts', to: '/boosts' }, { id: 'gameplans', name: 'Gameplans', to: '/gameplans' }];
export const GuideTabs = ({ at }: { at: View }) => <Tabs label="Guide" value={at} options={TABS} />;
export const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
export const teamsByName = () => [...db.schools.values()].filter(s => [...db.players.values()].some(p => p.schoolId === s.id)).sort((a, b) => a.name.localeCompare(b.name));

type Sort = 'team' | 'total' | 'name' | StatKey;
export default function Players({ id }: { id: string }) {
  const search = useSearch(), team = new URLSearchParams(search).get('team') ?? new URLSearchParams(search).get('school') ?? '';
  const [q, setQ] = useState(''), [pos, setPos] = useState<Pos | ''>(''), [sort, setSort] = useState<Sort>('team');
  const setTeam = (t: string) => navigate('/players' + (t ? `?team=${encodeURIComponent(t)}` : ''), true), open = id ? db.players.get(id) : undefined;
  const value = (p: Player) => sort === 'team' || sort === 'total' || sort === 'name' ? p.total : p.stats[sort];
  const rows = [...db.players.values()].filter(p => (!team || p.schoolId === team) && (!pos || p.pos === pos) && plain(p.name).includes(plain(q)))
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : value(b) - value(a) || b.total - a.total || a.name.localeCompare(b.name));
  const groups = teamsByName().map(t => ({ t, list: rows.filter(p => p.schoolId === t.id) })).filter(g => g.list.length);
  const [teams, moreTeams] = useMore(groups, 5, 'teams'), [flat, moreFlat] = useMore(rows, 40, 'players');
  const row = (p: Player) => <PlayerRow key={p.id} player={p} to={`/players/${p.id}${search}`} />;
  return <Page title="Players"><GuideTabs at="players" />
    <div className="filters">
      <label>Search<input type="search" value={q} onChange={e => setQ(e.target.value)} /></label>
      <label>Team<select value={team} onChange={e => setTeam(e.target.value)}><option value="">All teams</option>{teamsByName().map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>Position<select value={pos} onChange={e => setPos(e.target.value as Pos | '')}><option value="">All positions</option>{POSITIONS.map(p => <option key={p} value={p}>{POS[p]}</option>)}</select></label>
      <label>Sort by<select value={sort} onChange={e => setSort(e.target.value as Sort)}><option value="team">Team</option><option value="total">Total</option><option value="name">Name</option>{STATS.map(k => <option key={k} value={k}>{STAT[k]}</option>)}</select></label></div>
    <p className="fine" role="status">{plural(rows.length, 'player')}. Stats are out of 5.</p>
    {!rows.length ? <Empty action={<button className="btn" onClick={() => { setQ(''); setPos(''); setTeam(''); }}>Clear filters</button>}>No player matches.</Empty>
      : sort === 'team' ? <>{teams.map(({ t, list }) => { const c = coachOf(t.id); return <section key={t.id} className="group"><div className="sec-head"><h2><Link className="back" to={`/teams/${t.id}`}>{t.name}</Link></h2>{c && <small>Coach {c.name}</small>}</div><PlayerHead /><div className="rows">{list.map(row)}</div></section>; })}{moreTeams}</>
        : <><PlayerHead /><div className="rows">{flat.map(row)}</div>{moreFlat}</>}
    {id && !open && <Empty action={<Link className="btn" to="/players">See all players</Link>}>No player has that address.</Empty>}
    {open && <PlayerDialog key={id} player={open} onClose={() => navigate('/players' + search, true)} />}
  </Page>;
}
