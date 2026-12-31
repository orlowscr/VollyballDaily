/** Shared text helpers and interface pieces. See docs/DESIGN.md for the rules they follow. */
import { HEIGHT, heightText, WEIGHT, weightText, type Body } from '../../shared/body.ts';
import { memo, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { ActiveSynergy, Coach, Condition, Effect, Player, Pos, Skill, StatKey, Stats, Synergy, TeamReport, TeamSetup } from '../../shared/types.ts';
import { db } from '../../shared/db.ts';
import { avatar } from './avatar.ts';
import { message } from './api.ts';
import { TEAM_COLOR } from './team-colors.ts';
import { Link, universe } from './router.tsx';

/* ---------- words ---------- */
export const POS: Record<Pos, string> = { S: 'Setter', OH: 'Outside hitter', OPP: 'Opposite', MB: 'Middle blocker', LI: 'Libero' };
export const STAT: Record<StatKey, string> = { pwr: 'Power', jmp: 'Jump', sta: 'Stamina', gs: 'Game sense', tec: 'Technique', spd: 'Speed' };
export const STATS = Object.keys(STAT) as StatKey[];
export const SKILL: Record<Skill, string> = { attack: 'Attack', quick: 'Quick attack', set: 'Setting', block: 'Block', receive: 'Reception', dig: 'Digging', serve: 'Serve', stamina: 'Endurance' };
export const RATING: Record<keyof TeamReport['ratings'], string> = { serve: 'Serve', reception: 'Reception', setting: 'Setting', attack: 'Attack', block: 'Block', defense: 'Defence' };
export const CATEGORY = { school: 'Team', bond: 'Bond', connection: 'Connection', coach: 'Coach', defense: 'Defence', offense: 'Offence', position: 'Position', special: 'Special' } as const;
export const pct = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${(Math.abs(n) * 100).toFixed(1)}%`;
export const nf = (n: number) => n.toLocaleString('en-US');
export const plural = (n: number, one: string, many = one + 's') => `${nf(n)} ${n === 1 ? one : many}`;
export const day = (iso: string) => { const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso); return Number.isNaN(+d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
/** Totals from here up count as a star when a card is revealed. */
export const STAR = 23;
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** Any 0-100 rating as the player reads it: one decimal out of 5. */
export const outOf5 = (rating: number) => (Math.max(0, Math.min(100, rating)) / 20).toFixed(1);

export const school = (id?: string) => id ? db.schools.get(id) : undefined;
/** Full school name of a player. */
export const teamName = (p: Pick<Player, 'schoolId'>) => school(p.schoolId)?.name ?? 'No team yet';
const others = new Map<string, string>();
/** Names and colours of the teams outside volleyball. */
export const setTeamColors = (list: (readonly [string, string])[]) => { for (const [n, c] of list) others.set(n, c); };
const colorOf = (label: string) => { if (universe() !== 'volleyball') return others.get(label) ?? others.get(label.replace(/ \d+$/, '')); const n = label.replace(/ \d+$/, ''); for (const s of db.schools.values()) if (s.name === n || s.short === n) return TEAM_COLOR[s.id]; return undefined; };
/** A team's name in the team's colour. Any other name is left as it is. */
export const TeamText = ({ n }: { n?: string }) => { const color = n ? colorOf(n) : undefined; return color ? <span style={{ color }}>{n}</span> : <>{n}</>; };
/** Marks what is yours, the same way on every screen. */
export const You = () => <span className="you-tag">You</span>;
export const coachOf = (schoolId: string) => [...db.coaches.values()].find(c => c.schoolId === schoolId);
/** The members of `list` who come from the same school as `p`. */
export const teammatesIn = (p: Player, list: Player[]) => list.filter(x => x.id !== p.id && x.schoolId === p.schoolId);

const scopeText = (s: string) => ({ all: 'whole team', members: 'these players', captain: 'captain', ace: 'ace' } as Record<string, string>)[s] ?? POS[s as Pos]?.toLowerCase() + 's';
/** Effects of equal size and reach are listed together. The reach is named only when it is not the whole team. */
export function effectsText(list: Effect[]) {
  const groups = new Map<string, Effect[]>();
  for (const e of list) { const k = `${e.pct} ${e.scope}`; groups.set(k, [...groups.get(k) ?? [], e]); }
  return [...groups.values()].map(g => `${g.map((e, i) => i ? SKILL[e.skill].toLowerCase() : SKILL[e.skill]).join(', ')} ${pct(g[0]!.pct)}${g[0]!.scope === 'all' ? '' : ` (${scopeText(g[0]!.scope)})`}`).join('; ');
}
export const effectText = (e: Effect) => `${SKILL[e.skill]} ${pct(e.pct)}, ${scopeText(e.scope)}`;
const posText = (p?: Pos[]) => p?.length ? p.map(x => POS[x].toLowerCase() + 's').join(' or ') : 'players';
export function conditionText(c: Condition): string { const t = condition(c); return t[0]!.toUpperCase() + t.slice(1); }
function condition(c: Condition): string {
  switch (c.type) {
    case 'players': { const some = !!c.min && c.min < c.ids.length; return (some ? `At least ${c.min} of ` : '') + c.ids.map(i => db.players.get(i)?.name ?? i).join(some ? ', ' : ' and '); }
    case 'school': return `${c.count} players from ${school(c.schoolId)?.name ?? c.schoolId}`;
    case 'sameSchool': return c.roles ? `${new Set(c.roles).size === 1 ? `${c.roles.length} ${POS[c.roles[0]!].toLowerCase()}s` : c.roles.map(r => POS[r].toLowerCase()).join(' and ')} from the same team` : `${c.count} players from the same team`;
    case 'coachSchool': return `${c.count} players from the coach's own team`;
    case 'coach': return `Coached by ${db.coaches.get(c.id)?.name ?? c.id}`;
    case 'stat': return `${c.count === 1 ? `A ${c.pos?.length ? c.pos.map(x => POS[x].toLowerCase()).join(' or ') : 'player'}` : `${c.count} ${posText(c.pos)}`} with ${STAT[c.stat].toLowerCase()} ${c.atLeast}${c.atLeast < 5 ? ' or more' : ''}`;
    case 'distinctSchools': return `Players from ${c.count} different teams`;
    case 'plan': return `Gameplan is ${c.ids.map(i => db.plans.get(i)?.name ?? i).join(' or ')}`;
  }
}

/* ---------- page furniture ---------- */
export function Page({ title, heading, intro, actions, children, wide }: { title: string; /** the visible title when it is more than text */ heading?: ReactNode; intro?: ReactNode; actions?: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => { document.title = `${title}, RANDYBONYOAH`; }, [title]);
  return <div className={wide ? 'page wide' : 'page'}>
    <header className="page-head"><div><h1 tabIndex={-1}>{heading ?? title}</h1>{intro && <p className="lead">{intro}</p>}</div>{actions && <div className="row">{actions}</div>}</header>
    {children}
  </div>;
}
export function Section({ title, aside, children, className = '' }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId();
  return <section className={`sec ${className}`} aria-labelledby={title ? id : undefined}>{title && <div className="sec-head"><h2 id={id}>{title}</h2>{aside}</div>}{children}</section>;
}
export const Panel = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`panel ${className}`}>{children}</div>;
export const Loading = ({ what }: { what: string }) => <p className="state" role="status">Loading {what}</p>;
export const Empty = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <div className="state"><p>{children}</p>{action}</div>;
export const Failure = ({ error, retry, what }: { error: unknown; retry?: () => void; what: string }) =>
  <div className="state" role="alert"><p><span className="bad">Could not load {what}.</span> {message(error)}</p>{retry && <button className="btn" onClick={retry}>Try again</button>}</div>;
export const Note = ({ error }: { error: string | null }) => error ? <p className="note-error" role="alert">{error}</p> : null;
export const BackLink = ({ to, children }: { to: string; children: ReactNode }) => <Link className="back" to={to}>{children}</Link>;

export function Dialog({ title, onClose, children, wide }: { wide?: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => {
    const d = ref.current!, back = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    return () => { d.close(); back?.focus?.({ preventScroll: true }); };
  }, []);
  return <dialog ref={ref} className={wide ? 'wide' : undefined} aria-labelledby={id} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div className="dialog-in"><header><h2 id={id}>{title}</h2><button className="btn quiet" onClick={onClose}>Close</button></header>{children}</div>
  </dialog>;
}
type Option<T extends string> = { id: T; name: string; /** makes the tab a link */ to?: string };
/** Underlined tabs: links between pages when options have `to`, otherwise buttons. */
export function Tabs<T extends string>({ label, value, options, onChange, className = '' }: { className?: string; label: string; value: T; options: Option<T>[]; onChange?: (v: T) => void }) {
  const links = options.some(o => o.to), Box = links ? 'nav' : 'div';
  return <Box className={`tabs ${className}`} role={links ? undefined : 'group'} aria-label={label}>{options.map(o => o.to
    ? <Link key={o.id} to={o.to} aria-current={o.id === value ? 'page' : undefined}>{o.name}</Link>
    : <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange?.(o.id)}>{o.name}</button>)}</Box>;
}
/** A small set of alternatives inside a form or filter bar. */
export function Choice<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: Option<T>[]; onChange: (v: T) => void; disabled?: boolean }) {
  return <div className="choice" role="group" aria-label={label}>{options.map(o => <button key={o.id} type="button" aria-pressed={o.id === value} disabled={disabled} onClick={() => onChange(o.id)}>{o.name}</button>)}</div>;
}
/** The draft's two choices: a button for every position, and one team from a menu. */
export function PosTeam<P extends string>({ positions, names, pos, onPos, teams, team, onTeam, all }: { positions: readonly P[]; names: Record<P, string>; pos: P | ''; onPos: (p: P | '') => void; teams: { id: string; name: string }[]; team: string; onTeam: (id: string) => void; all: string }) {
  return <div className="pos-team">{positions.length > 1 && <div className="choice" role="group" aria-label="Position"><button type="button" aria-pressed={pos === ''} onClick={() => onPos('')}>All</button>{positions.map(p => <button key={p} type="button" aria-pressed={p === pos} aria-label={`${p}, ${names[p]}`} title={names[p]} onClick={() => onPos(p)}>{p}</button>)}</div>}
    <label>Team<select value={team} onChange={e => onTeam(e.target.value)}><option value="">{all}</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label></div>;
}
/**
 * A new player stays covered for a moment: a hint or two, then the card. Give it the player's id as key.
 * `at` is when the cover lifts, in milliseconds. A tap lifts it at once, and reduced motion shows no cover at all.
 */
export function Reveal({ at, hints = [], star, children }: { at: number; hints?: ReactNode[]; /** one of the best: a short glow */ star?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false), each = hints.length ? at / hints.length : at;
  return <div className={'reveal' + (star ? ' star' : '') + (open ? ' open' : '')} style={{ '--at': at + 'ms' } as React.CSSProperties}>{children}
    {!open && <div className="veil" aria-hidden="true" onClick={() => setOpen(true)}>{hints.length ? hints.map((h, i) => <span key={i} style={{ animationDuration: each + 60 + 'ms', animationDelay: i * each + 'ms' }}>{h}</span>) : <b>?</b>}</div>}</div>;
}
/** Runs one action at a time and keeps its error next to the control. */
export function useAction() {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), on = useRef(true);
  useEffect(() => { on.current = true; return () => { on.current = false; }; }, []);
  const run = async (f: () => Promise<unknown>) => {
    if (busy) return; setBusy(true); setError(null);
    try { await f(); } catch (e) { if (on.current) setError(message(e)); } finally { if (on.current) setBusy(false); }
  };
  return { busy, error, run };
}

/* ---------- headshots ---------- */
const heads = new Map<string, string>();
/** Fills the player id -> picture url map. Called once at start; without it every player shows his avatar. */
export const setHeadshots = (m: unknown) => { heads.clear(); if (m && typeof m === 'object') for (const [id, url] of Object.entries(m)) if (typeof url === 'string' && url) heads.set(id, url); };
export const initials = (name: string) => { const w = name.trim().split(/\s+/).filter(Boolean); return ((w[0]?.[0] ?? '') + (w.length > 1 ? w.at(-1)![0] : '')).toUpperCase(); };
/** A fixed square with initials, for accounts. */
export const Initials = ({ name, size = 40 }: { name: string; size?: number }) => <span className="face" aria-hidden="true" style={{ width: size, height: size, fontSize: Math.max(13, Math.round(size * .34)) }}>{initials(name)}</span>;
const Avatar = memo(({ name, shirt, size }: { name: string; shirt: number; size: number }) => <svg className="face avatar" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
  {avatar(name, shirt).shapes.map((s, i) => <path key={i} d={s.d} fill={s.fill ?? 'none'} stroke={s.stroke} strokeWidth={s.w} strokeLinecap="round" strokeLinejoin="round" />)}
</svg>);
export const Headshot = ({ player: p, size }: { player: Pick<Player, 'id' | 'name' | 'schoolId'>; size?: number }) => <Face id={p.id} name={p.name} shirt={Math.max(0, [...db.schools.keys()].indexOf(p.schoolId))} size={size} />;
/** The player's own picture when the user supplied one, otherwise his avatar in the same square. */
export function Face({ id, name, shirt, size = 40 }: { id: string; name: string; shirt: number; size?: number }) {
  const url = heads.get(id), [failed, setFailed] = useState<string>();
  return url && url !== failed ? <img className="face" src={url} alt="" width={size} height={size} style={{ width: size, height: size }} loading="lazy" decoding="async" onError={() => setFailed(url)} /> : <Avatar name={name} shirt={shirt} size={size} />;
}

/* ---------- players ---------- */
/** PWR JMP STA GS TEC SPD. `labels={false}` leaves only the numbers, for lists under a PlayerHead. */
export function StatRow({ stats, labels = true, big }: { stats: Stats; labels?: boolean; big?: boolean }) {
  return <span className={big ? 'stats big' : 'stats'} role="img" aria-label={STATS.map(k => `${STAT[k]} ${stats[k]}`).join(', ')}>
    {STATS.map(k => <span key={k}>{labels && <i>{k.toUpperCase()}</i>}<b className={stats[k] >= 5 ? 'hi' : stats[k] <= 2 ? 'lo' : undefined}>{stats[k]}</b></span>)}
  </span>;
}
/** Name with position code and team under it. */
export const PlayerName = ({ player: p, sub }: { player: Player; sub?: ReactNode }) =>
  <span className="pname"><strong>{p.name}</strong><small>{p.pos}, <TeamText n={teamName(p)} />{sub && <>, {sub}</>}</small></span>;
const names = (list: Player[]) => list.map(x => x.name).join(', ');

export interface PlayerCardProps {
  player: Player; selected?: boolean; onSelect?: (p: Player) => void;
  /** Shown under the card while it is selected, or always when there is no onSelect. */ action?: ReactNode;
  disabled?: boolean; /** one short line, e.g. why he cannot be taken */ note?: ReactNode;
  /** his schoolmates already in the user's squad */ teammates?: Player[];
}
export function PlayerCard({ player: p, selected, onSelect, action, disabled, note, teammates }: PlayerCardProps) {
  const coach = coachOf(p.schoolId), open = selected || !onSelect;
  const face = <><Headshot player={p} size={selected ? 72 : 48} /><PlayerName player={p} /><span className="total">{p.total}<small>/30</small></span><StatRow stats={p.stats} /></>;
  return <article className={`pcard${selected ? ' on' : ''}${disabled ? ' off' : ''}`}>
    {onSelect ? <button type="button" className="pcard-main" aria-pressed={!!selected} disabled={disabled} onClick={() => onSelect(p)}>{face}</button> : <div className="pcard-main">{face}</div>}
    {(selected || note || (open && action)) && <div className="pcard-more">
      {selected && <dl className="facts"><div><dt>Position</dt><dd>{POS[p.pos]}</dd></div><div><dt>Team</dt><dd><TeamText n={teamName(p)} /></dd></div>
        {coach && <div><dt>Coach</dt><dd>{coach.name}</dd></div>}
        {teammates && <div><dt>With you</dt><dd>{teammates.length ? names(teammates) : 'No teammates yet'}</dd></div>}</dl>}
      {note && <p className="fine">{note}</p>}
      {open && action}
    </div>}
  </article>;
}
/** Column labels for a list of PlayerRow. */
export const PlayerHead = () => <div className="prow head" aria-hidden="true"><span className="label opt">Player</span><span className="stats">{STATS.map(k => <span key={k}><i>{k.toUpperCase()}</i></span>)}</span><span className="label">Total</span></div>;
/** One player on one line: name, team, six numbers, total. A link with `to`, a button with `onSelect`. */
export function PlayerRow({ player: p, to, onSelect, sub, labels = false }: { player: Player; to?: string; onSelect?: (p: Player) => void; sub?: ReactNode; labels?: boolean }) {
  const inner = <><Headshot player={p} /><PlayerName player={p} sub={sub} /><StatRow stats={p.stats} labels={labels} /><span className="total">{p.total}</span></>;
  return to ? <Link className="prow" to={to}>{inner}</Link> : onSelect ? <button type="button" className="prow" onClick={() => onSelect(p)}>{inner}</button> : <div className="prow">{inner}</div>;
}
/* ---------- height and weight of a created player ---------- */
export const bodyLine = (b?: Body) => b ? `${heightText(b.cm)}, ${weightText(b.kg)}` : '';
export const BodyFacts = ({ body: b }: { body: Body }) => <><div><dt>Height</dt><dd>{heightText(b.cm)}</dd></div><div><dt>Weight</dt><dd>{weightText(b.kg)}</dd></div></>;
export function BodyPick({ value: b, onChange }: { value: Body; onChange: (b: Body) => void }) {
  const list = (r: { min: number; max: number }, text: (n: number) => string) => Array.from({ length: r.max - r.min + 1 }, (_, i) => <option key={i} value={r.min + i}>{text(r.min + i)}</option>);
  return <div className="stack tight"><div className="two"><label>Height<select value={b.cm} onChange={e => onChange({ ...b, cm: +e.target.value })}>{list(HEIGHT, heightText)}</select></label>
    <label>Weight<select value={b.kg} onChange={e => onChange({ ...b, kg: +e.target.value })}>{list(WEIGHT, weightText)}</select></label></div><p className="fine">For your player's card only. They do not change his ratings.</p></div>;
}
export function PlayerDialog({ player: p, onClose, teammates, children }: { player: Player; onClose: () => void; teammates?: Player[]; children?: ReactNode }) {
  const coach = coachOf(p.schoolId), mates = teammatesIn(p, [...db.players.values()]);
  const boosts = db.synergies.filter(s => s.conditions.some(c => c.type === 'players' && c.ids.includes(p.id)));
  return <Dialog title={p.name} onClose={onClose}>
    <div className="bio"><Headshot player={p} size={112} /><dl className="facts">
      <div><dt>Team</dt><dd><TeamText n={teamName(p)} /></dd></div>
      <div><dt>Position</dt><dd>{POS[p.pos]}</dd></div>
      <div><dt>Total</dt><dd>{p.total} of 30</dd></div>{p.body && <BodyFacts body={p.body} />}</dl></div>
    <div><p className="label">Stats, out of 5</p><StatRow stats={p.stats} big /></div>
    <dl className="facts">
      {coach && <div><dt>Coach</dt><dd>{coach.name}{coach.specialty && <small> {coach.specialty}</small>}</dd></div>}
      {teammates && <div><dt>With you</dt><dd>{teammates.length ? names(teammates) : 'No teammates yet'}</dd></div>}
      {mates.length > 0 && <div><dt>Teammates</dt><dd>{names(mates)}</dd></div>}
      {boosts.length > 0 && <div><dt>Boosts</dt><dd>{boosts.map(b => <p key={b.id}>{b.name} <small>{b.conditions.map(conditionText).join('; ')}</small></p>)}</dd></div>}
    </dl>
    {children}
  </Dialog>;
}

/* ---------- coaches, boosts, teams ---------- */
/** What a coach does, in rows. */
export const CoachFacts = ({ coach: c }: { coach: Coach }) => <dl className="facts">
  <div><dt>Effect</dt><dd>{effectsText(c.effects)}</dd></div>
  <div><dt>Passive</dt><dd>{c.passive.description}</dd></div>
  <div><dt>Prefers</dt><dd>{c.preferred.map(p => db.plans.get(p)?.name ?? p).join(', ')}</dd></div>
</dl>;
export const CoachName = ({ coach: c }: { coach: Coach }) => <span className="pname"><strong>{c.name}</strong><small><TeamText n={teamName(c)} />{c.specialty && `, ${c.specialty.toLowerCase()}`}</small></span>;
export const SynergyRow = ({ s, state }: { s: Synergy; state?: ReactNode }) =>
  <li className="item"><div className="grow"><strong><TeamText n={s.name} /></strong><p className="fine">{s.conditions.map(conditionText).join('; ')}</p></div>{state}<p className="fine boost">{effectsText(s.effects)}</p></li>;
/** The levels of one boost (2, 3, 4 players...) on a single row. Null when the levels do not differ only in size. */
export function LevelRow({ levels }: { levels: Synergy[] }) {
  const flat = levels.every(s => s.effects.every(e => e.pct === s.effects[0]!.pct && e.scope === 'all') && 'count' in s.conditions[0]!);
  if (!flat) return <>{levels.map(s => <SynergyRow key={s.id} s={s} />)}</>;
  const size = (s: Synergy) => (s.conditions[0] as { count: number }).count, list = [...levels].sort((a, b) => size(a) - size(b)), first = list[0]!;
  return <li className="item"><div className="grow"><strong><TeamText n={first.name.replace(/ \d+$/, '')} /></strong><p className="fine">{first.effects.map((e, i) => i ? SKILL[e.skill].toLowerCase() : SKILL[e.skill]).join(', ')}</p></div>
    <dl className="levels">{list.map(s => <div key={s.id}><dt>{size(s)} players</dt><dd>{pct(s.effects[0]!.pct)}</dd></div>)}</dl></li>;
}
export function ActiveList({ list, names: name }: { list: ActiveSynergy[]; names?: (id: string) => string }) {
  if (!list.length) return <p className="muted">No boost yet.</p>;
  return <ul className="rows">{list.map(s => <li className="item" key={s.id}><div className="grow"><strong><TeamText n={s.name} /></strong>{name && s.memberIds.length > 0 && s.memberIds.length < 7 && <small>{s.memberIds.map(name).join(', ')}</small>}</div><span className="fine boost">{effectsText(s.effects)}</span></li>)}</ul>;
}
export const Bar = ({ value, max = 100, you }: { value: number; max?: number; you?: boolean }) => <span className={you ? 'bar you' : 'bar'} aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, value / max * 100))}%` }} /></span>;
/** Team ratings out of 5; `other` adds the opponent's number beside each. */
export function Ratings({ report, other, you }: { report: TeamReport; other?: TeamReport; you?: boolean }) {
  return <dl className="bars">{(Object.keys(RATING) as (keyof typeof RATING)[]).map(k => <div key={k}><dt>{RATING[k]}</dt><dd><Bar value={report.ratings[k]} you={you} /><b>{outOf5(report.ratings[k])}</b>{other && <small>{outOf5(other.ratings[k])}</small>}</dd></div>)}</dl>;
}
/** A squad folded to one line; opens to its players. */
export function SquadLine({ t, aside, children }: { t: Pick<TeamSetup, 'name' | 'lineup'> & { coachId?: string; captainId?: string; aceId?: string }; aside?: ReactNode; children?: ReactNode }) {
  const role = (id: string) => [id === t.captainId && 'captain', id === t.aceId && 'ace'].filter(Boolean).join(', ');
  return <details className="squad"><summary><span className="grow"><strong>{t.name}</strong>{t.coachId && <small>{db.coaches.get(t.coachId)?.name}</small>}</span>{aside}</summary>
    {children}{t.lineup.length ? <><PlayerHead /><div className="rows">{t.lineup.map(l => <PlayerRow key={l.player.id} player={l.player} sub={role(l.player.id)} />)}</div></> : <p className="muted">No players yet.</p>}</details>;
}
/** Shows the first `n` of a long list and a button for the rest. */
export function useMore<T>(list: T[], n: number, what: string): [T[], ReactNode] {
  const [all, setAll] = useState(false);
  return [all ? list : list.slice(0, n), list.length > n && !all ? <p className="more"><button className="btn" onClick={() => setAll(true)}>Show all {nf(list.length)} {what}</button></p> : null];
}
