/** Pieces every mode uses: the two-column frame, your seven, the player table, coach choice, how a team was built. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { BuildStep, ModeId, SquadView } from '../../../shared/api.ts';
import type { LineupPlayer, Player, Pos, Slot, StatKey, TeamSetup } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { activeSynergies } from '../../../shared/synergy.ts';
import { openSlot, POSITIONS, slotPos, SLOTS } from '../../../shared/roster.ts';
import { bodyText } from './body.tsx';
import { flick, roll, travel } from './roll.ts';
import { ActiveList, CoachName, effectsText, Empty, nf, PlayerDialog, PlayerName, plural, POS, PosTeam, school, STAT, StatRow, STATS, teammatesIn, teamName, Headshot, TeamText } from '../ui.tsx';

/** The one thing to do now, and your team beside it (below it on a phone). */
export const Frame = ({ title, help, children, side, wide, above }: { title: ReactNode; help?: ReactNode; children: ReactNode; side?: ReactNode; wide?: boolean; above?: ReactNode }) =>
  <div className={wide ? 'run-col wide' : 'run-col'}><div className="task" aria-live="polite"><h2>{title}</h2>{help && <p className="muted">{help}</p>}</div>{above}
    {side ? <div className="with-side"><div>{children}</div><aside>{side}</aside></div> : children}</div>;
/** Stays at the bottom edge while a choice is open, with the screen's one primary button. */
export const ActBar = ({ children, action }: { children?: ReactNode; action: ReactNode }) => <div className="act-bar"><div className="grow">{children}</div>{action}</div>;

export const surname = (n: string) => { const p = n.split(' '); return p.length > 1 ? p.slice(1).join(' ') : n; };
export const ordinal = (n: number) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
export const squadOf = (v: Pick<SquadView, 'lineup'>) => v.lineup.map(l => l.player);
/** Boosts this signing would switch on, given who is already here. */
export const gains = (lineup: LineupPlayer[], p: Player, coachId?: string) => { const ps = lineup.map(l => l.player), now = new Set(activeSynergies(ps, coachId).map(s => s.id)); return activeSynergies([...ps, p], coachId).filter(s => !now.has(s.id)); };
/** "2nd Karasuno player: Karasuno 2", or null when he adds nothing. */
export function boostLine(lineup: LineupPlayer[], p: Player, coachId?: string): string | null {
  const mates = teammatesIn(p, lineup.map(l => l.player)).length, names = gains(lineup, p, coachId).map(g => g.name).join(', ');
  const nth = mates ? `${ordinal(mates + 1)} ${school(p.schoolId)?.short ?? teamName(p)} player` : '';
  return nth && names ? `${nth}: ${names}` : nth || (names ? `Boost: ${names}` : null);
}
export const slotNote = (lineup: LineupPlayer[], p: Player) => { const s = openSlot(lineup, p.pos); return !s ? null : s === 'SUB' ? 'Joins as your substitute.' : `Starts as your ${POS[p.pos].toLowerCase()}.`; };
/** What he would switch on, with the size of each boost. */
export function Gains({ lineup, p, coachId }: { lineup: LineupPlayer[]; p: Player; coachId?: string }) {
  const g = gains(lineup, p, coachId), line = boostLine(lineup, p, coachId);
  return <div className="gains"><p>{line ?? 'No boost with this team yet.'}</p>{g.map(s => <p className="fine" key={s.id}>{s.name}: {effectsText(s.effects)}</p>)}</div>;
}

/** Your seven, one row per slot, with each player's team. */
export function Squad({ v, active }: { v: SquadView; active?: string }) {
  const [open, setOpen] = useState<Player | null>(null), ps = squadOf(v), coach = v.coachId ? db.coaches.get(v.coachId) : undefined;
  return <><h2>{v.teamName || 'Your team'}</h2>
    <ul className="rows seven">{SLOTS.map(s => { const l = v.lineup.find(x => x.slot === s), code = s === 'SUB' ? 'Sub' : s.replace(/\d/, '');
      return <li key={s} className={active === s ? 'now' : ''}><span className="label">{code}</span>{l ? <button type="button" onClick={() => setOpen(l.player)}><PlayerName player={l.player} /><b>{l.player.total}</b></button> : <span className="muted">{active === s ? 'Choosing now' : 'Open'}</span>}</li>; })}
      <li><span className="label">Coach</span>{coach ? <CoachName coach={coach} /> : <span className="muted">Open</span>}</li></ul>
    <h3>Boosts</h3><ActiveList list={activeSynergies(ps, v.coachId)} />
    {open && <PlayerDialog player={open} teammates={teammatesIn(open, ps)} onClose={() => setOpen(null)} />}</>;
}

const COURT: Slot[] = ['OPP', 'MB1', 'OH1', 'OH2', 'MB2', 'S', 'SUB'];
/** Your team as it stands on court: front row, back row, substitute. Tapping a player opens him. */
export function Court({ lineup, active, captainId, aceId, onSlot }: { /** makes every place a button, open ones too */ onSlot?: (s: Slot) => void; lineup: LineupPlayer[]; active?: string; captainId?: string; aceId?: string }) {
  const [open, setOpen] = useState<Player | null>(null);
  return <div className="team-court">{COURT.map(s => { const l = lineup.find(x => x.slot === s), role = s === 'SUB' ? 'Sub' : slotPos(s)!, p = l?.player, marks = p ? [s === 'SUB' && p.pos, p.id === captainId && 'captain', p.id === aceId && 'ace'].filter(Boolean).join(', ') : '';
    return p ? <button key={s} type="button" className={'cell cell-' + s} onClick={() => onSlot ? onSlot(s) : setOpen(p)}><Headshot player={p} size={44} /><span className="label">{role}{marks && <i>, {marks}</i>}</span><strong>{p.name}</strong><small><TeamText n={school(p.schoolId)?.short ?? teamName(p)} /></small></button>
      : onSlot ? <button key={s} type="button" className={'cell cell-' + s} onClick={() => onSlot(s)} aria-label={`Choose a ${s === 'SUB' ? 'substitute' : POS[slotPos(s)!].toLowerCase()}`}><span className="face plus" aria-hidden="true">+</span><span className="label">{role}</span><span className="muted">Choose</span></button>
      : <div key={s} className={`cell cell-${s}${active === s ? ' now' : ''}`}><span className="label">{role}</span><span className="muted">{active === s ? 'Choosing' : 'Empty'}</span></div>; })}
    {open && <PlayerDialog player={open} teammates={teammatesIn(open, lineup.map(l => l.player))} onClose={() => setOpen(null)} />}</div>;
}
/** Active boosts. */
export function Boosts({ v }: { v: SquadView }) {
  const ps = squadOf(v);
  return <section className="sec"><h2>Boosts</h2><ActiveList list={activeSynergies(ps, v.coachId)} /></section>;
}

/** Pick a coach, then confirm. */
export function CoachChoice({ ids, busy, onPick }: { ids: string[]; busy: boolean; onPick: (id: string) => void }) {
  const [sel, setSel] = useState<string | null>(null), c = sel ? db.coaches.get(sel) : undefined;
  return <><div className="cards">{ids.map(id => { const x = db.coaches.get(id); return x && <button key={id} type="button" className={'choice-card' + (sel === id ? ' on' : '')} aria-pressed={sel === id} onClick={() => setSel(id)}><CoachName coach={x} /><span>{x.passive.description}</span><small>{effectsText(x.effects)}</small></button>; })}</div>
    <ActBar action={<button className="btn primary" disabled={busy || !c} onClick={() => c && onPick(c.id)}>{c ? `Hire ${c.name}` : 'Hire coach'}</button>}>{c ? <span className="muted"><TeamText n={teamName(c)} /></span> : <span className="muted">Choose a coach</span>}</ActBar></>;
}

type Sort = 'total' | 'gain' | 'name' | 'team' | StatKey;
const PAGE = 15;
export function PlayerTable({ players, lineup, coachId, blocked, onOpen, simple }: { /** only position and team to choose by, best players first */ simple?: boolean; players: Player[]; lineup: LineupPlayer[]; coachId?: string; blocked?: Map<string, string>; onOpen: (p: Player) => void }) {
  const [sort, setSort] = useState<Sort>('total'), [asc, setAsc] = useState(false), [pos, setPos] = useState<Pos | ''>(''), [team, setTeam] = useState(''), [q, setQ] = useState(''), [all, setAll] = useState(false), [n, setN] = useState(PAGE);
  const line = useMemo(() => new Map(players.map(p => [p.id, { g: gains(lineup, p, coachId).length, text: boostLine(lineup, p, coachId) }])), [players, lineup, coachId]);
  const val = (p: Player) => sort === 'total' ? p.total : sort === 'gain' ? line.get(p.id)!.g : sort === 'name' || sort === 'team' ? 0 : p.stats[sort], text = (p: Player) => sort === 'team' ? teamName(p) : p.name;
  const hidden = blocked ? players.filter(p => blocked.has(p.id)).length : 0, plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const rows = players.filter(p => (!pos || p.pos === pos) && (!team || p.schoolId === team) && (all || !blocked?.has(p.id)) && plain(p.name).includes(plain(q.trim())))
    .sort((a, b) => (asc ? 1 : -1) * (sort === 'name' || sort === 'team' ? text(b).localeCompare(text(a)) : val(a) - val(b)) || b.total - a.total || a.name.localeCompare(b.name));
  const by = (s: Sort) => { if (s === sort) setAsc(!asc); else { setSort(s); setAsc(false); } }, words = sort === 'name' || sort === 'team';
  const teams = [...db.schools.values()].filter(s => players.some(p => p.schoolId === s.id));
  const head = (s: Sort, label: string, cls = 'num opt') => simple ? <th key={s} scope="col" className={cls}>{label}</th> : <th key={s} scope="col" className={cls} aria-sort={s === sort ? asc !== words ? 'ascending' : 'descending' : 'none'}><button type="button" onClick={() => by(s)}>{label}</button></th>;
  return <>{simple ? <PosTeam positions={POSITIONS.filter(k => players.some(p => p.pos === k))} names={POS} pos={pos} onPos={setPos} teams={teams} team={team} onTeam={setTeam} all="All teams" /> : <div className="filters"><label>Search<input type="search" value={q} onChange={e => setQ(e.target.value)} /></label>
      <label>Position<select value={pos} onChange={e => setPos(e.target.value as Pos | '')}><option value="">All</option>{POSITIONS.map(p => <option key={p} value={p}>{POS[p]}</option>)}</select></label>
      <label>Team<select value={team} onChange={e => setTeam(e.target.value)}><option value="">All</option>{teams.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Sort by<select value={sort} onChange={e => { setSort(e.target.value as Sort); setAsc(false); }}><option value="total">Total</option><option value="gain">New boosts</option>{STATS.map(k => <option key={k} value={k}>{STAT[k]}</option>)}<option value="name">Name</option><option value="team">Team</option></select></label></div>}
    {rows.length ? <table className="ptable"><thead><tr>{head('name', 'Player', 'opt')}{head('team', 'Team', 'opt')}{STATS.map(k => head(k, k.toUpperCase()))}{head('total', 'Total')}<th scope="col" className="opt">Boost</th></tr></thead>
      <tbody>{rows.slice(0, n).map(p => { const why = blocked?.get(p.id), b = line.get(p.id)!.text; return <tr key={p.id} className={why ? 'blocked' : ''}>
        <th scope="row"><button type="button" onClick={() => onOpen(p)}><span className="pname"><strong>{p.name}</strong><small>{p.pos}<span className="only-small">, <TeamText n={teamName(p)} /></span></small></span></button></th><td className="opt"><TeamText n={teamName(p)} /></td>
        {STATS.map(k => <td key={k} className={`num opt s${p.stats[k]}`}>{p.stats[k]}</td>)}<td className="num total-cell">{p.total}</td>
        <td className="extra"><span className="only-small"><StatRow stats={p.stats} /></span>{why ? <span className="fine">{why}</span> : b && <span className="fine">{b}</span>}</td></tr>; })}</tbody></table>
      : <Empty>No player matches.</Empty>}
    <div className="row more">{rows.length > n && <button className="btn" onClick={() => setN(n + 30)}>Show more ({rows.length - n})</button>}
      {hidden > 0 && <button className="btn quiet" onClick={() => setAll(!all)}>{all ? 'Hide' : 'Show'} {plural(hidden, 'player')} you cannot take</button>}</div></>;
}

const WHEN: Record<ModeId, string> = { draft: 'Pick', auction: '', spin: 'Spin', create: '', dream: 'Choice' };
/** An opponent's seven and the steps that made them: same rules as yours. */
export function Built({ t, built, mode, bare }: { t: Pick<TeamSetup, 'lineup'> & { captainId?: string; aceId?: string; coachId?: string }; built?: BuildStep[]; mode: ModeId; /** only the steps; the players are listed elsewhere */ bare?: boolean }) {
  const steps = built ?? [], picks = steps.filter(b => b.kind === 'player'), stats = steps.filter(b => b.kind === 'stat'), coach = t.coachId ? db.coaches.get(t.coachId) : undefined;
  const how = (id: string) => { const i = picks.findIndex(b => b.id === id), b = picks[i]; return !b ? '' : mode === 'create' ? 'Rebuilt' : b.price !== undefined ? nf(b.price) : WHEN[mode] ? `${WHEN[mode]} ${(mode === 'spin' ? steps : picks).indexOf(b) + 1}` : ''; };
  const order = [...t.lineup].sort((a, b) => { const i = (x: LineupPlayer) => { const k = picks.findIndex(p => p.id === x.player.id); return k < 0 ? 99 : k; }; return i(a) - i(b); });
  return <>{stats.length > 0 && <><h3>{t.lineup.find(l => l.player.id === picks[0]?.id)?.player.name} was rebuilt from</h3><ul className="rows took">{stats.map((b, i) => { const from = db.players.get(b.id); if (b.stat === 'height' || b.stat === 'weight') return <li key={i} className="body"><span className="label">{b.stat}</span><span><b>{bodyText(b.stat, b.value!)}</b>{from && <small>{from.name}, <TeamText n={teamName(from)} /></small>}</span></li>; return <li key={i}><span className="label">{b.stat?.toUpperCase()}</span><b>{b.value}</b><span>{from ? <>{from.name}<small>, <TeamText n={teamName(from)} /></small></> : 'Unknown'}</span></li>; })}</ul></>}
    {!bare && <ul className="rows built">{order.map(l => <li key={l.player.id}><span className="label">{l.slot === 'SUB' ? 'Sub' : l.slot.replace(/\d/, '')}</span><PlayerName player={l.player} sub={[l.player.id === t.captainId && 'captain', l.player.id === t.aceId && 'ace'].filter(Boolean).join(', ')} /><span className="muted">{how(l.player.id)}</span><b>{l.player.total}</b></li>)}
      {coach && <li><span className="label">Coach</span><CoachName coach={coach} />{mode === 'spin' && steps.some(b => b.kind === 'coach') && <span className="muted">Spin {steps.findIndex(b => b.kind === 'coach') + 1}</span>}</li>}</ul>}</>;
}
export const BUILT_HOW: Record<ModeId, string> = { draft: 'Drafted from the same board as you.', auction: 'Bought with the same budget as you.', spin: 'Spun on the same wheels as you.', create: 'Rebuilt one of its own players with the same spins as you.', dream: 'Chosen from deals the same size as yours.' };

/** Names the user's highest bid. The server then bids in the smallest steps, so winning often costs less. */
export function LimitBid({ min, max, busy, passed, onBid }: { min: number; max: number; busy: boolean; /** the last limit, once others went past it */ passed?: number; onBid: (amount: number) => void }) {
  const [text, setText] = useState(''), n = Number(text), bad = text !== '' && (n < min || n > max);
  return <form className="bid-limit" onSubmit={e => { e.preventDefault(); if (text && !bad) { onBid(n); setText(''); } }}>
    {passed !== undefined && <p className="outbid" role="status">Another team matched or beat your {nf(passed)}. Bid again or pass.</p>}
    <label htmlFor="limit">Your highest bid</label><div className="row"><input id="limit" inputMode="numeric" autoComplete="off" maxLength={5} placeholder={`${nf(min)} to ${nf(max)}`} value={text} onChange={e => setText(e.target.value.replace(/\D/g, ''))} aria-invalid={bad} aria-describedby="limit-help" /><button className="btn" disabled={busy || !text || bad}>{text && !bad ? `Bid up to ${nf(n)}` : 'Bid up to'}</button></div>
    <p id="limit-help" className={bad ? 'fine bad' : 'fine'}>{bad ? `Enter ${nf(min)} to ${nf(max)}.` : 'We bid for you in small steps. You pay only what it takes to win.'}</p></form>;
}
/** The price climbing towards the user's highest bid while the calls are played back. */
export const Climb = ({ price, limit }: { price: number; limit: number }) => <div className="countdown climb"><span className="bar"><i style={{ width: `${Math.min(100, price / limit * 100)}%` }} /></span><b>Your top: {nf(limit)}</b></div>;
/** Milliseconds each call stays on screen: a short bidding war is slow, a long one speeds up, never over about 3 seconds in all. */
export const callPace = (calls: number) => Math.min(420, 2800 / Math.max(1, calls));
/** A strip that rolls to its last item and settles there. The result was already decided by the server. A tap ends it at once. */
export function Reel({ items, render, onDone, label, ms = 2300 }: { items: string[]; render: (t: string) => ReactNode; onDone: () => void; label: string; ms?: number }) {
  const ref = useRef<HTMLDivElement>(null), pin = useRef<HTMLElement>(null), done = useRef(onDone), skip = useRef(() => {}), [rest, setRest] = useState(false), key = items.join(); done.current = onDone;
  useEffect(() => {
    setRest(false); const el = ref.current!, cells = [...el.children] as HTMLElement[], w = cells[0]!.offsetWidth, goal = items.length - 1, from = Math.min(3, goal) * w + w / 2, way = goal * w + w / 2 - from, over = way ? w * .2 / way : 0; let at = -1, soft = 0, was = from, then = performance.now();
    const r = roll(ms, 600, u => {
      const x = from + way * travel(u, over), now = performance.now(), i = Math.floor(x / w), speed = Math.abs(x - was) / Math.max(1, now - then); was = x; then = now;
      el.style.transform = `translateX(${-x}px)`; const blur = u < 1 ? Math.min(2, Math.floor(speed * .8)) : 0; if (blur !== soft) { soft = blur; el.parentElement!.style.filter = blur ? `blur(${blur}px)` : ''; }
      if (i !== at) { cells[at]?.classList.remove('mid'); cells[i]?.classList.add('mid'); if (at >= 0 && u < 1) flick(pin.current, 24); at = i; }
    }, () => setRest(true), () => done.current());
    skip.current = r.skip; return () => { r.stop(); for (const c of cells) c.classList.remove('mid'); };
  }, [key, ms]);
  return <div className={rest ? 'reel rest' : 'reel'} role="img" aria-label={label} onClick={() => skip.current()}><div className="reel-window"><div className="reel-strip" ref={ref}>{[...items, ...items.slice(0, 3)].map((t, i) => <div className="reel-cell" key={i}>{render(t)}</div>)}</div></div><i className="reel-pin" ref={pin} /></div>;
}
