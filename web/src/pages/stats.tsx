import { useState, type ReactNode } from 'react';
import type { GlobalStats } from '../../../shared/api.ts';
import { db } from '../../../shared/db.ts';
import { useLoad } from '../api.ts';
import { Crest, SynergyMark } from '../art.tsx';
import { Link } from '../router.tsx';
import { Bar, Choice, Empty, Failure, Loading, nf, Page, PlayerName, school } from '../ui.tsx';
type Row = { id: string; uses: number; wins: number };
export function UsageTable({ rows, render, what, limit = 25 }: { rows: Row[]; render: (id: string) => ReactNode; what: string; limit?: number }) {
  const [all, setAll] = useState(false), [by, setBy] = useState<'uses' | 'rate'>('uses'), max = Math.max(1, ...rows.map(r => r.uses)), rate = (r: Row) => r.uses ? r.wins / r.uses : 0;
  const list = [...rows].sort((a, b) => by === 'uses' ? b.uses - a.uses || rate(b) - rate(a) : rate(b) - rate(a) || b.uses - a.uses);
  if (!rows.length) return <Empty>No match has used {what} yet.</Empty>;
  const head = (k: 'uses' | 'rate', n: string) => <th scope="col" aria-sort={by === k ? 'descending' : 'none'}><button type="button" onClick={() => setBy(k)}>{n}</button></th>;
  return <><table className="data usage"><thead><tr><th scope="col">Name</th>{head('uses', 'Matches')}{head('rate', 'Win rate')}</tr></thead><tbody>{list.slice(0, all ? undefined : limit).map(r => <tr key={r.id}><th scope="row">{render(r.id)}</th><td><span className="barcell"><Bar value={r.uses} max={max} color="#2F97A3" /><b>{nf(r.uses)}</b></span></td><td><span className="barcell"><Bar value={rate(r)} max={1} color="#C65A1B" /><b>{Math.round(rate(r) * 100)}%</b></span></td></tr>)}</tbody></table>{list.length > limit && <button className="btn" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}</>;
}
export const playerCell = (id: string) => { const p = db.players.get(id); return p ? <Link className="cell-link" to={`/players/${id}`}><PlayerName p={p} /></Link> : 'A created player'; };
export const synergyCell = (id: string) => { const s = db.synergies.find(x => x.id === id); return s ? <span className="pname"><SynergyMark category={s.category} icon={s.icon} /><strong>{s.name}</strong></span> : id; };
type Tab = 'players' | 'synergies' | 'coaches' | 'plans';
export default function Stats() {
  const { data, error, reload } = useLoad<GlobalStats>('/stats'), [tab, setTab] = useState<Tab>('players');
  const n = (k: Tab, name: string) => ({ id: k, name: data ? `${name} (${data[k].length})` : name });
  return <Page title="Statistics" intro={data?.matches ? `Counted from ${nf(data.matches)} matches played by everyone. Win rates from few matches swing a lot.` : 'What everyone is using, and how often it wins.'}>
    {error ? <Failure what="the statistics" error={error} retry={reload} /> : !data ? <Loading what="the statistics" /> : !data.matches ? <Empty action={<Link className="btn primary" to="/play">Play the first match</Link>}>No match has been played yet, so there is nothing to count.</Empty>
      : <><Choice<Tab> label="What to count" value={tab} onChange={setTab} options={[n('players', 'Players'), n('synergies', 'Synergies'), n('coaches', 'Coaches'), n('plans', 'Gameplans')]} />
        <UsageTable key={tab} rows={data[tab]} what={tab === 'plans' ? 'a gameplan' : `any ${tab}`} render={tab === 'players' ? playerCell : tab === 'synergies' ? synergyCell : tab === 'plans' ? id => db.plans.get(id)?.name ?? id : id => { const c = db.coaches.get(id); return c ? <span className="pname"><Crest school={school(c.schoolId)} size={34} /><span><strong>{c.name}</strong><small>{school(c.schoolId)?.short}</small></span></span> : id; }} /></>}</Page>;
}
