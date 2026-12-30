import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { ActiveSynergy, Condition, Effect, Player, Pos, School, Skill, StatKey, Synergy, TeamReport, TeamSetup } from '../../shared/types.ts';
import { db } from '../../shared/db.ts';
import { message } from './api.ts';
import { Crest, Portrait, SynergyMark } from './art.tsx';
import { onColor, surface, thin, trimOn } from './color.ts';
import { Link } from './router.tsx';

export const POS: Record<Pos, string> = { S: 'Setter', OH: 'Outside hitter', OPP: 'Opposite', MB: 'Middle blocker', LI: 'Libero' };
export const STAT: Record<StatKey, string> = { pwr: 'Power', jmp: 'Jump', sta: 'Stamina', tec: 'Technique', spd: 'Speed', srv: 'Serve' };
export const SENSE = 'Game sense';
export const STATS = Object.keys(STAT) as StatKey[];
export const SKILL: Record<Skill, string> = { attack: 'Attack', quick: 'Quick attack', set: 'Setting', block: 'Block', receive: 'Reception', dig: 'Digging', serve: 'Serve', stamina: 'Stamina' };
export const RATING: Record<keyof TeamReport['ratings'], string> = { serve: 'Serve', reception: 'Reception', setting: 'Setting', attack: 'Attack', block: 'Block', defense: 'Floor defence' };
export const CATEGORY = { school: 'School', bond: 'Bond', connection: 'Connection', coach: 'Coach', defense: 'Defence', offense: 'Offence', position: 'Position', special: 'Special' } as const;
export const YEAR = ['', 'First year', 'Second year', 'Third year'];
export const pct = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${(Math.abs(n) * 100).toFixed(1)}%`;
export const nf = (n: number) => n.toLocaleString('en-US');
export const plural = (n: number, one: string, many = one + 's') => `${nf(n)} ${n === 1 ? one : many}`;
export const day = (iso: string) => { const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso); return Number.isNaN(+d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
export const school = (id?: string) => id ? db.schools.get(id) : undefined;
const scopeText = (s: string) => ({ all: 'whole team', members: 'the players in it', captain: 'captain', ace: 'ace' } as Record<string, string>)[s] ?? POS[s as Pos]?.toLowerCase() + 's';
/** Effects of equal size and reach are listed together. */
export const effectsText = (list: Effect[]) => { const m = new Map<string, Effect[]>(); for (const e of list) { const k = `${e.pct} ${e.scope}`; m.set(k, [...m.get(k) ?? [], e]); } return [...m.values()].map(g => `${g.map((e, i) => i ? SKILL[e.skill].toLowerCase() : SKILL[e.skill]).join(', ')} ${pct(g[0]!.pct)} (${scopeText(g[0]!.scope)})`).join('; '); };
export const effectText = (e: Effect) => `${SKILL[e.skill]} ${pct(e.pct)}, ${scopeText(e.scope)}`;
const posText = (p?: Pos[]) => p?.length ? p.map(x => POS[x].toLowerCase() + 's').join(' or ') : 'players';
export function conditionText(c: Condition): string {
  switch (c.type) {
    case 'players': return (c.min && c.min < c.ids.length ? `At least ${c.min} of ` : '') + c.ids.map(i => db.players.get(i)?.name ?? i).join(c.min && c.min < c.ids.length ? ', ' : ' and ');
    case 'school': return `${c.count} players from ${school(c.schoolId)?.name ?? c.schoolId}`;
    case 'sameSchool': return c.roles ? `${new Set(c.roles).size === 1 ? `${c.roles.length} ${POS[c.roles[0]!].toLowerCase()}s` : c.roles.map(r => POS[r].toLowerCase()).join(' and ')} from the same school` : `${c.count} players from the same school`;
    case 'coachSchool': return `${c.count} players from the coach's own school`;
    case 'coach': return `Coached by ${db.coaches.get(c.id)?.name ?? c.id}`;
    case 'stat': return `${c.count} ${posText(c.pos)} with ${STAT[c.stat].toLowerCase()} ${c.atLeast} or more`;
    case 'height': return `${c.count} ${posText(c.pos)} ${[c.atLeast && `at least ${c.atLeast} cm`, c.atMost && `at most ${c.atMost} cm`].filter(Boolean).join(' and ')}`;
    case 'year': return `${c.count} players in their ${['', 'first', 'second', 'third'][c.year]} year`;
    case 'distinctSchools': return `Players from ${c.count} different schools`;
    case 'plan': return `Gameplan is ${c.ids.map(i => db.plans.get(i)?.name ?? i).join(' or ')}`;
  }
}

/* ---------- page furniture ---------- */
export function Page({ title, intro, actions, children, wide }: { title: string; intro?: ReactNode; actions?: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => { document.title = `${title}, Sixth Rotation`; }, [title]);
  return <div className={wide ? 'page wide' : 'page'}><header className="page-head"><div><h1 tabIndex={-1}>{title}</h1>{intro && <p className="lead">{intro}</p>}</div>{actions && <div className="row">{actions}</div>}</header>{children}</div>;
}
/** A section opened by a court line that breaks into dashes, the way the attack line extends past the sideline. */
export function Section({ title, aside, children, className = '' }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId();
  return <section className={'sec ' + className} aria-labelledby={title ? id : undefined}>{title && <div className="sec-head"><h2 id={id}>{title}</h2>{aside}</div>}{children}</section>;
}
export const Loading = ({ what }: { what: string }) => <div className="state" role="status"><span className="spinner" aria-hidden="true" /><p>Loading {what}</p></div>;
export const Empty = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <div className="state empty"><p>{children}</p>{action}</div>;
export const Failure = ({ error, retry, what }: { error: unknown; retry?: () => void; what: string }) => <div className="state failure" role="alert"><p><strong>Could not load {what}.</strong> {message(error)}</p>{retry && <button className="btn" onClick={retry}>Try again</button>}</div>;
export const Note = ({ error }: { error: string | null }) => error ? <p className="note-error" role="alert">{error}</p> : null;

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current!, back = document.activeElement as HTMLElement | null; if (!d.open) d.showModal(); return () => { d.close(); back?.focus?.(); }; }, []);
  return <dialog ref={ref} aria-labelledby={id} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div className="dialog-in"><header><h2 id={id}>{title}</h2><button className="btn quiet" onClick={onClose}>Close</button></header>{children}</div></dialog>;
}
export function Choice<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: { id: T; name: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return <div className="choice" role="group" aria-label={label}>{options.map(o => <button key={o.id} type="button" aria-pressed={o.id === value} disabled={disabled} onClick={() => onChange(o.id)}>{o.name}</button>)}</div>;
}
/** Runs one action at a time and keeps its error next to the control. */
export function useAction() {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), on = useRef(true);
  useEffect(() => { on.current = true; return () => { on.current = false; }; }, []);
  const run = async (f: () => Promise<unknown>) => { if (busy) return; setBusy(true); setError(null); try { await f(); } catch (e) { if (on.current) setError(message(e)); } finally { if (on.current) setBusy(false); } };
  return { busy, error, run };
}

/* ---------- players ---------- */
/** The six stats, plus game sense when the roster supplies it. */
export const statRows = (stats: Record<StatKey, number>, sense?: number): [string, string, number][] => [...STATS.map((k): [string, string, number] => [k, STAT[k], stats[k]]), ...(sense === undefined ? [] : [['sense', SENSE, sense] as [string, string, number]])];
export function Radar({ stats, sense, color = '#2F97A3', compare, size = 248 }: { stats: Record<StatKey, number>; sense?: number; color?: string; compare?: Record<StatKey, number>; size?: number }) {
  const fill = thin(color), rows = statRows(stats, sense), n = rows.length, at = (i: number, r: number) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [110 + Math.cos(a) * r, 104 + Math.sin(a) * r] as const; };
  const ring = (f: (i: number) => number) => rows.map((_, i) => at(i, f(i) * .72).map(v => v.toFixed(1)).join(',')).join(' ');
  const label = (i: number) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n, c = Math.cos(a), s = Math.sin(a), [x, y] = at(i, 88 + 12 * Math.abs(c)); return [x, y + (s < -.99 ? -4 : s > .85 ? 10 : -2)] as const; };
  return <svg className="radar" viewBox="-20 0 260 222" width={size} role="img" aria-label={rows.map(r => `${r[1]} ${r[2]}`).join(', ')}>
    {[25, 50, 75, 100].map(v => <polygon key={v} points={ring(() => v)} fill={v === 100 ? '#0B171C' : 'none'} stroke="#4F6D77" strokeWidth={v === 100 ? 2 : 1} />)}
    {rows.map((r, i) => { const [x, y] = at(i, 72); return <path key={r[0]} d={`M110 104L${x} ${y}`} stroke="#4F6D77" />; })}
    {compare && <polygon points={ring(i => compare[rows[i]![0] as StatKey] ?? 0)} fill="none" stroke="#EAF3F3" strokeWidth="2" strokeDasharray="4 3" />}
    <polygon points={ring(i => rows[i]![2])} fill={fill} fillOpacity=".45" stroke={fill} strokeWidth="3" strokeLinejoin="round" />
    {rows.map((r, i) => { const [x, y] = label(i); return <text key={r[0]} x={x} y={y} textAnchor="middle" fontSize="13.700" fill="currentColor"><tspan>{r[1]}</tspan><tspan x={x} dy="14" fontWeight="800">{r[2]}</tspan></text>; })}
  </svg>;
}
export const Bar = ({ value, max = 100, color }: { value: number; max?: number; color?: string }) => <span className="bar" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, value / max * 100))}%`, background: color && thin(color) }} /></span>;
export function StatBars({ stats, sense, derived, color }: { stats: Record<StatKey, number>; sense?: number; derived?: string[]; color?: string }) {
  return <dl className="bars">{statRows(stats, sense).map(([k, name, v]) => <div key={k}><dt>{name}{k === 'srv' && derived?.includes('serve') && <Est />}</dt><dd><Bar value={v} color={color} /><b>{v}</b></dd></div>)}</dl>;
}
/** Marks a value the roster file left out and the importer estimated. */
const Est = () => <small className="est"> estimated</small>;
export const schoolLine = (s: School) => [s.style && `${s.style}.`, s.motto && `Motto: ${s.motto}`].filter(Boolean).join(' ');
export const tint = (schoolId: string) => { const c = school(schoolId)?.colors ?? ['#0F5C66', '#FFFFFF'] as const; return { '--team': surface(c[0]), '--on-team': onColor(c[0]), '--trim': trimOn(c), '--thin': thin(c[0]) } as React.CSSProperties; };
export function PlayerName({ p, sub }: { p: Player; sub?: ReactNode }) {
  return <span className="pname"><Portrait player={p} size={40} /><span><strong>{p.name}</strong><small>{sub ?? <>{POS[p.pos]}, {school(p.schoolId)?.short}</>}</small></span></span>;
}
/** The full reading view of one character. */
export function PlayerSheet({ p, children }: { p: Player; children?: ReactNode }) {
  const est = (f: string) => p.derived?.includes(f) ? <Est /> : null, s = school(p.schoolId), syn = db.synergies.filter(x => x.conditions.some(c => c.type === 'players' && c.ids.includes(p.id)));
  return <div className="sheet" style={tint(p.schoolId)}>
    <div className="sheet-top"><Portrait player={p} size={150} /><div><p className="sheet-name">{p.name}</p><p><Crest school={s} size={26} /> {s?.name}</p>
      <p>{POS[p.pos]}, number {p.number}{est('number')}, {YEAR[p.year]?.toLowerCase()}{est('year')}<br />{p.height} cm{est('height')}, {p.weight} kg{est('weight')}</p>{p.note && <p className="quote">{p.note}</p>}{children}</div>
      <p className="overall"><b>{p.total}</b> overall</p></div>
    <div className="sheet-stats"><Radar stats={p.stats} sense={p.sense} color={s?.colors[0]} /><StatBars stats={p.stats} sense={p.sense} derived={p.derived} /></div>
    <h3>Named synergies</h3>{syn.length ? <ul className="syn-list">{syn.map(x => <SynergyRow key={x.id} s={x} />)}</ul> : <p>No synergy names {p.name}. School, position and stat synergies can still include them.</p>}
    {!!p.derived?.length && <p className="fine">Values marked estimated were missing from the roster file.</p>}
  </div>;
}
export function PlayerDialog({ p, onClose, children }: { p: Player; onClose: () => void; children?: ReactNode }) { return <Dialog title="Player details" onClose={onClose}><PlayerSheet p={p}>{children}</PlayerSheet></Dialog>; }

export const SynergyRow = ({ s, state }: { s: Synergy; state?: ReactNode }) => <li className="syn"><SynergyMark category={s.category} icon={s.icon} /><div><strong>{s.name}</strong> <span className="tag">{CATEGORY[s.category]}</span>{state}<p>{s.description}</p>
  <p className="fine"><b>Needs</b> {s.conditions.map(conditionText).join('; ')}</p><p className="fine"><b>Gives</b> {effectsText(s.effects)}</p></div></li>;
export function ActiveList({ list, names }: { list: ActiveSynergy[]; names?: (id: string) => string }) {
  if (!list.length) return <p>No synergy is active yet.</p>;
  return <ul className="syn-list">{list.map(s => <li className="syn" key={s.id}><SynergyMark category={s.category} icon={s.icon} /><div><strong>{s.name}</strong><p className="fine">{effectsText(s.effects)}</p>{names && s.memberIds.length > 0 && s.memberIds.length < 7 && <p className="fine">{s.memberIds.map(names).join(', ')}</p>}</div></li>)}</ul>;
}
export function Ratings({ report, other, color }: { report: TeamReport; other?: TeamReport; color?: string }) {
  return <dl className="bars">{(Object.keys(RATING) as (keyof typeof RATING)[]).map(k => <div key={k}><dt>{RATING[k]}</dt><dd><Bar value={report.ratings[k]} color={color} /><b>{report.ratings[k].toFixed(1)}</b>{other && <small className="vs">{other.ratings[k].toFixed(1)}</small>}</dd></div>)}</dl>;
}
/** A squad, compact: crest, name, coach and the seven players. */
export function SquadLine({ t, aside }: { t: Pick<TeamSetup, 'name' | 'schoolId' | 'lineup'> & { coachId?: string; captainId?: string; aceId?: string; colors?: [string, string] }; aside?: ReactNode }) {
  return <details className="squad"><summary><Crest school={school(t.schoolId)} colors={t.colors} size={30} /><span className="grow"><strong>{t.name}</strong>{t.coachId && <small>{db.coaches.get(t.coachId)?.name}</small>}</span>{aside}</summary>
    {t.lineup.length ? <ul className="squad-list">{t.lineup.map(l => <li key={l.player.id}><span className="slot">{l.slot === 'SUB' ? 'Sub' : l.slot}</span><PlayerName p={l.player} sub={<>{school(l.player.schoolId)?.short}, {l.player.total}{l.player.id === t.captainId && ', captain'}{l.player.id === t.aceId && ', ace'}</>} /></li>)}</ul> : <p>No players yet.</p>}</details>;
}
export const BackLink = ({ to, children }: { to: string; children: ReactNode }) => <Link className="back" to={to}>{children}</Link>;
