import { useState, type ReactNode } from 'react';
import type { GlobalStats } from '../../../shared/api.ts';
import { db } from '../../../shared/db.ts';
import { useLoad } from '../api.ts';
import { Link } from '../router.tsx';
import { Choice, Empty, Failure, Headshot, Loading, nf, Page, PlayerName, plural, teamName, useMore, TeamText } from '../ui.tsx';
import { BoardTabs } from './boards.tsx';
type Row = { id: string; uses: number; wins: number };
export function UsageTable({ rows, render, limit = 20 }: { rows: Row[]; render: (id: string) => ReactNode; limit?: number }) {
  const [by, setBy] = useState<'uses' | 'rate'>('uses'), rate = (r: Row) => r.uses ? r.wins / r.uses : 0;
  const [list, more] = useMore([...rows].sort((a, b) => by === 'uses' ? b.uses - a.uses || rate(b) - rate(a) : rate(b) - rate(a) || b.uses - a.uses), limit, 'rows');
  if (!rows.length) return <Empty>Nothing played yet.</Empty>;
  const head = (k: 'uses' | 'rate', n: string) => <th scope="col" className="num" aria-sort={by === k ? 'descending' : 'none'}><button type="button" onClick={() => setBy(k)}>{n}</button></th>;
  return <><table><thead><tr><th scope="col">Name</th>{head('uses', 'Matches')}{head('rate', 'Won')}</tr></thead><tbody>{list.map(r => <tr key={r.id}><th scope="row">{render(r.id)}</th><td className="num">{nf(r.uses)}</td><td className="num">{Math.round(rate(r) * 100)}%</td></tr>)}</tbody></table>{more}</>;
}
export const playerCell = (id: string) => { const p = db.players.get(id); return p ? <Link className="person" to={`/players/${id}`}><Headshot player={p} /><PlayerName player={p} /></Link> : 'A created player'; };
export const boostCell = (id: string) => db.synergies.find(x => x.id === id)?.name ?? id;
const coachCell = (id: string) => { const c = db.coaches.get(id); return c ? <span className="pname"><strong>{c.name}</strong><small><TeamText n={teamName(c)} /></small></span> : id; };
type Tab = 'players' | 'synergies' | 'coaches' | 'plans';
const CELL: Record<Tab, (id: string) => ReactNode> = { players: playerCell, synergies: boostCell, coaches: coachCell, plans: id => db.plans.get(id)?.name ?? id };
export default function Stats() {
  const { data, error, reload } = useLoad<GlobalStats>('/stats'), [tab, setTab] = useState<Tab>('players');
  return <Page title="Statistics" intro={data?.matches ? `From ${plural(data.matches, 'match', 'matches')} by everyone.` : undefined}><BoardTabs at="stats" />
    {error ? <Failure what="the statistics" error={error} retry={reload} /> : !data ? <Loading what="the statistics" /> : !data.matches ? <Empty action={<Link className="btn" to="/">Play</Link>}>No match has been played yet.</Empty>
      : <><div className="filters"><Choice<Tab> label="What to count" value={tab} onChange={setTab} options={[{ id: 'players', name: 'Players' }, { id: 'synergies', name: 'Boosts' }, { id: 'coaches', name: 'Coaches' }, { id: 'plans', name: 'Gameplans' }]} /></div>
        <UsageTable key={tab} rows={data[tab]} render={CELL[tab]} /></>}</Page>;
}
