import { useState } from 'react';
import type { SynergyCategory } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { CATEGORY, conditionText, Empty, Page, pct, SynergyRow } from '../ui.tsx';
import { LeagueNav } from './players.tsx';
export default function Synergies() {
  const [cat, setCat] = useState<SynergyCategory | 'all'>('all'), [q, setQ] = useState(''), B = db.config.balance, t = q.trim().toLowerCase();
  const hit = db.synergies.filter(s => !t || (s.name + s.description + s.conditions.map(conditionText).join(' ')).toLowerCase().includes(t)), rows = hit.filter(s => cat === 'all' || s.category === cat);
  return <Page title="Synergies" intro="A synergy switches on when every one of its conditions holds. The substitute counts too."><LeagueNav at="/synergies" />
    <p>Several bonuses on the same skill are worth less each time: the largest counts in full, the next at {Math.round(B.stackDecay * 100)}%, and so on, up to {pct(B.bonusCap)} in total. When a synergy has levels, only the highest one you reach counts.</p>
    <div className="filters"><label>Search name, player or school<input type="search" value={q} onChange={e => setQ(e.target.value)} /></label><label>Category<select value={cat} onChange={e => setCat(e.target.value as SynergyCategory | 'all')}><option value="all">All ({hit.length})</option>{(Object.keys(CATEGORY) as SynergyCategory[]).map(c => <option key={c} value={c}>{CATEGORY[c]} ({hit.filter(s => s.category === c).length})</option>)}</select></label></div>
    {rows.length ? <ul className="syn-list index">{rows.map(s => <SynergyRow key={s.id} s={s} />)}</ul> : <Empty action={<button className="btn" onClick={() => { setQ(''); setCat('all'); }}>Clear filters</button>}>No synergy matches this search.</Empty>}</Page>;
}
