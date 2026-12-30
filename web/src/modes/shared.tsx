import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { LineupPlayer, Player, Pos, StatKey, Synergy } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { activeSynergies, nearSynergies } from '../../../shared/synergy.ts';
import { openSlot, POSITIONS } from '../../../shared/roster.ts';
import { Crest } from '../art.tsx';
import { ActiveList, effectsText, Empty, plural, PlayerName, POS, reducedMotion, school, SENSE, STAT, STATS, SynergyRow, tint } from '../ui.tsx';

export function CoachCard({ id, onPick, busy, action = 'Hire', className = '' }: { id: string; onPick?: () => void; busy?: boolean; action?: string; className?: string }) {
  const c = db.coaches.get(id); if (!c) return null; const s = school(c.schoolId);
  return <article className={'coach ' + className} style={tint(c.schoolId)}><header><Crest school={s} size={48} /><div><h3>{c.name}</h3><p>{s?.name}</p></div></header>{c.specialty && <p><strong>Specialty:</strong> {c.specialty}</p>}
    <p className="quote">{c.philosophy}</p><p><strong>{c.passive.name}.</strong> {c.passive.description}</p>
    <dl className="facts"><div><dt>Good at</dt><dd>{c.strengths.join(', ')}</dd></div><div><dt>Weak at</dt><dd>{c.weaknesses.join(', ')}</dd></div><div><dt>Prefers</dt><dd>{c.preferred.map(p => db.plans.get(p)?.name).join(', ')}</dd></div><div><dt>Effects</dt><dd>{effectsText(c.effects)}</dd></div></dl>
    {onPick && <button className="btn primary" disabled={busy} onClick={onPick}>{action} {c.name}</button>}</article>;
}
/** Synergies this signing would switch on, given who is already here. */
export const gains = (lineup: LineupPlayer[], p: Player, coachId?: string) => { const ps = lineup.map(l => l.player), now = new Set(activeSynergies(ps, coachId).map(s => s.id)); return activeSynergies([...ps, p], coachId).filter(s => !now.has(s.id)); };
type Sort = 'total' | 'sense' | 'height' | 'gain' | 'name' | StatKey;
export function PlayerTable({ players, lineup, coachId, blocked, onOpen, verb = 'Review' }: { players: Player[]; lineup: LineupPlayer[]; coachId?: string; blocked?: Map<string, string>; onOpen: (p: Player) => void; verb?: string }) {
  const [sort, setSort] = useState<Sort>('total'), [asc, setAsc] = useState(false), [pos, setPos] = useState<Pos | ''>(''), [sch, setSch] = useState(''), [q, setQ] = useState(''), [legal, setLegal] = useState(false);
  const gain = useMemo(() => new Map(players.map(p => [p.id, gains(lineup, p, coachId)])), [players, lineup, coachId]);
  const val = (p: Player) => sort === 'name' ? 0 : sort === 'gain' ? gain.get(p.id)!.length : sort === 'sense' ? p.sense ?? -1 : sort === 'total' || sort === 'height' ? p[sort] : p.stats[sort], sensed = players.some(p => p.sense !== undefined);
  const rows = players.filter(p => (!pos || p.pos === pos) && (!sch || p.schoolId === sch) && (!legal || !blocked?.has(p.id)) && p.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => Number(!!blocked?.has(a.id)) - Number(!!blocked?.has(b.id)) || (asc ? 1 : -1) * (sort === 'name' ? b.name.localeCompare(a.name) : val(a) - val(b)) || b.total - a.total);
  const by = (s: Sort) => { if (s === sort) setAsc(!asc); else { setSort(s); setAsc(false); } };
  const head = (s: Sort, label: string, opt = true) => <th key={s} scope="col" className={'num' + (opt && s !== sort ? ' opt' : '')} aria-sort={s === sort ? asc ? 'ascending' : 'descending' : 'none'}><button type="button" onClick={() => by(s)}>{label}</button></th>;
  return <div className="ptable"><div className="filters"><label>Search<input type="search" value={q} onChange={e => setQ(e.target.value)} /></label>
      <label>Position<select value={pos} onChange={e => setPos(e.target.value as Pos | '')}><option value="">All</option>{POSITIONS.map(p => <option key={p} value={p}>{POS[p]}</option>)}</select></label>
      <label>School<select value={sch} onChange={e => setSch(e.target.value)}><option value="">All</option>{[...db.schools.values()].map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label className="only-small">Sort by<select value={sort} onChange={e => { setSort(e.target.value as Sort); setAsc(false); }}><option value="total">Overall</option><option value="gain">New synergies</option><option value="height">Height</option>{STATS.map(k => <option key={k} value={k}>{STAT[k]}</option>)}{sensed && <option value="sense">{SENSE}</option>}<option value="name">Name</option></select></label>
      {blocked && <label className="check"><input type="checkbox" checked={legal} onChange={e => setLegal(e.target.checked)} />Hide players I cannot take</label>}</div><p className="fine">Choose a name to read the full sheet and sign that player.</p>
    {rows.length ? <div className="scroll tall" tabIndex={0} role="region" aria-label="Available players"><table className="data players"><thead><tr><th scope="col" aria-sort={sort === 'name' ? asc ? 'descending' : 'ascending' : 'none'}><button type="button" onClick={() => by('name')}>{rows.length} players</button></th>{head('height', 'Height')}{STATS.map(k => head(k, STAT[k]))}{sensed && head('sense', SENSE)}{head('total', 'Overall', false)}{head('gain', 'Synergies')}</tr></thead>
      <tbody>{rows.map(p => { const why = blocked?.get(p.id), g = gain.get(p.id)!; return <tr key={p.id} className={why ? 'blocked' : ''}><th scope="row"><button type="button" className="open" onClick={() => onOpen(p)} aria-label={`${verb} ${p.name}`}><PlayerName p={p} sub={why ?? `${p.pos}, ${school(p.schoolId)?.short}`} /></button></th><td className={'num' + (sort === 'height' ? '' : ' opt')}>{p.height}</td>{STATS.map(k => <td key={k} className={'num' + (sort === k ? '' : ' opt')}>{p.stats[k]}</td>)}{sensed && <td className={'num' + (sort === 'sense' ? '' : ' opt')}>{p.sense ?? ''}</td>}<td className="num"><b>{p.total}</b></td><td className={'num' + (sort === 'gain' ? '' : ' opt')}>{g.length ? <span title={g.map(x => x.name).join(', ')}>{g.length}</span> : ''}</td></tr>; })}</tbody></table></div>
      : <Empty>No available player matches these filters.</Empty>}</div>;
}
export const slotNote = (lineup: LineupPlayer[], p: Player) => { const s = openSlot(lineup, p.pos); return !s ? null : s === 'SUB' ? 'Joins as your substitute' : `Starts as ${/^[aeiou]/i.test(POS[p.pos]) ? 'an' : 'a'} ${POS[p.pos].toLowerCase()}`; };
export function Gains({ lineup, p, coachId }: { lineup: LineupPlayer[]; p: Player; coachId?: string }) { const g = gains(lineup, p, coachId); return g.length ? <><h3>Would switch on</h3><ActiveList list={g} /></> : <p>No new synergy from this signing.</p>; }
/** Named synergies one or more signings away. `where` says what became of a missing player. */
export function Hints({ lineup, where }: { lineup: LineupPlayer[]; where: (id: string) => string | null }) {
  const near = nearSynergies(lineup.map(l => l.player)).sort((a, b) => a.missing.length - b.missing.length), live = near.filter(n => n.missing.every(id => !where(id))), dead = near.length - live.length;
  if (!near.length) return <p>{lineup.length ? 'None of your players has an unfinished named synergy.' : 'Sign a player to see which partners would complete a synergy.'}</p>;
  return <>{live.length > 0 && <ul className="syn-list">{live.slice(0, 5).map(n => <SynergyRow key={n.synergy.id} s={n.synergy as Synergy} state={<p className="good">Still needs {n.missing.map(id => db.players.get(id)?.name).join(' and ')}</p>} />)}</ul>}{dead > 0 && <p className="fine">{plural(dead, live.length ? 'other synergy' : 'synergy', live.length ? 'other synergies' : 'synergies')} can no longer be completed because a partner is gone.</p>}</>;
}
/** A strip that slides to its last item. The result was already decided by the server. */
export function Reel<T>({ items, render, onDone, label, ms = 2200 }: { items: T[]; render: (t: T, last: boolean) => ReactNode; onDone: () => void; label: string; ms?: number }) {
  const ref = useRef<HTMLDivElement>(null), done = useRef(onDone); done.current = onDone;
  useEffect(() => {
    const el = ref.current!, last = el.lastElementChild as HTMLElement, x = last.offsetLeft + last.offsetWidth / 2, d = reducedMotion() ? 0 : ms;
    const a = el.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-x}px)` }], { duration: d, easing: 'cubic-bezier(.12,.72,.16,1)', fill: 'forwards' });
    const t = setTimeout(() => done.current(), d + (d ? 500 : 700)); return () => { a.cancel(); clearTimeout(t); };
  }, [items, ms]);
  return <div className="reel" role="img" aria-label={label}><div className="reel-strip" ref={ref}>{items.map((t, i) => <div className="reel-cell" key={i}>{render(t, i === items.length - 1)}</div>)}</div><span className="reel-mark" /></div>;
}
