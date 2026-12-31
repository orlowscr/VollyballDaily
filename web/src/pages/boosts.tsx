import { useState } from 'react';
import type { Synergy, SynergyCategory } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { CATEGORY, conditionText, Empty, LevelRow, Page, SynergyRow, useMore } from '../ui.tsx';
import { GuideTabs, plain } from './players.tsx';
export function BoostList() {
  const [cat, setCat] = useState<SynergyCategory | 'all'>('all'), [q, setQ] = useState(''), t = plain(q);
  const hit = db.synergies.filter(s => plain([s.name, ...s.conditions.map(conditionText)].join(' ')).includes(t)), rows = hit.filter(s => cat === 'all' || s.category === cat);
  const groups = new Map<string, Synergy[]>();
  for (const s of rows) groups.set(s.group ?? s.id, [...groups.get(s.group ?? s.id) ?? [], s]);
  const [shown, more] = useMore([...groups.values()], 20, 'boosts');
  return <>
    <div className="filters"><label>Search player or team<input type="search" value={q} onChange={e => setQ(e.target.value)} /></label>
      <label>Type<select value={cat} onChange={e => setCat(e.target.value as SynergyCategory | 'all')}><option value="all">All types</option>{(Object.keys(CATEGORY) as SynergyCategory[]).filter(c => db.synergies.some(s => s.category === c)).map(c => <option key={c} value={c}>{CATEGORY[c]}</option>)}</select></label></div>
    {rows.length ? <><ul className="rows">{shown.map(g => g.length > 1 ? <LevelRow key={g[0]!.id} levels={g} /> : <SynergyRow key={g[0]!.id} s={g[0]!} />)}</ul>{more}</> : <Empty action={<button className="btn" onClick={() => { setQ(''); setCat('all'); }}>Clear filters</button>}>No boost matches.</Empty>}</>;
}
export default function Boosts() { return <Page title="Boosts" intro={`Teammates play better together. Boosts can add up to ${+(db.config.balance.bonusCap * 100).toFixed(1)}% to a skill.`}><GuideTabs at="boosts" /><BoostList /></Page>; }
