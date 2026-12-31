/** The pieces every Blue Lock page uses: players, attributes, teams, comparisons. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ATTR_NAME, ATTRS, BY_ID, chemistry, COLORS, fit, FORMATION_IDS, FORMATIONS, GROUPS, groupName, linksOf, nationality, NATIONS, overall, PLAYERS, POS_NAME, POSITIONS, rate, slotsOf, TACTIC_IDS, TACTICS, tier, TRAIT, type Attr, type Formation, type Player, type Pos, type Side, type TacticId } from '../../../universes/blue-lock/rules.ts';
import { MODES, type ModeId } from '../../../universes/blue-lock/modes.ts';
import { plain } from '../plain.ts';
import { BodyFacts, PosTeam, Dialog, Face as Square, plural, setTeamColors, Tabs, TeamText, useMore, You } from '../ui.tsx';

setTeamColors(GROUPS.map(g => [g.name, g.color]));
export { MODES };
export const SHORT: Record<Attr, string> = { shoot: 'SHO', offense: 'OFF', speed: 'SPD', defense: 'DEF', pass: 'PAS', dribble: 'DRI' };
export const MODE: Record<ModeId, { name: string; line: string }> = {
  draft: { name: 'Draft', line: 'Eight teams pick in turn from one board.' },
  auction: { name: 'Auction', line: 'Outbid five rivals on the same budget.' },
  spin: { name: 'Spin', line: 'Spin for a club, then for one of its players.' },
  create: { name: 'Create', line: 'Build your own player, one attribute at a time.' },
  dream: { name: 'Dream Team', line: 'Choose one player for each place from a small deal.' },
};
/** A jersey colour made light enough to read as text on navy. */
export function readable(c: string) { const n = parseInt(c.slice(1), 16), v = [n >> 16, n >> 8 & 255, n & 255], lum = v.map(x => x / 255).map(x => x <= .04 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((s, x, i) => s + x * [.2126, .7152, .0722][i]!, 0), k = Math.max(0, Math.min(.5, (.34 - lum) * 1.6)); return '#' + v.map(x => Math.round(x + (255 - x) * k).toString(16).padStart(2, '0')).join(''); }
export const Club = ({ name, color, you }: { name: string; color: string; you?: boolean }) => <><span style={{ color: readable(color) }}>{name}</span>{you && <> <You /></>}</>;
const shirts = new Map(GROUPS.map((g, i) => [g.id, i]));
export const Face = ({ p, size }: { p: Player; size?: number }) => <Square id={p.id} name={p.name} shirt={shirts.get(p.group) ?? 7} size={size} />;

/* ---------- attributes ---------- */
const cls = (n: number) => n >= 90 ? 'hi' : n < 70 ? 'lo' : undefined;
/** The six attributes. 90 and up stand out. */
export const Attrs = ({ p, labels = true, big }: { p: Pick<Player, 'attr'>; labels?: boolean; big?: boolean }) => <span className={big ? 'stats big' : 'stats'} role="img" aria-label={ATTRS.map(k => `${ATTR_NAME[k]} ${p.attr[k]}${p.attr[k] >= 90 ? ', elite' : ''}`).join(', ')}>{ATTRS.map(k => <span key={k}>{labels && <i>{SHORT[k]}</i>}<b className={cls(p.attr[k])}>{p.attr[k]}</b></span>)}</span>;
export const Name = ({ p, sub }: { p: Player; sub?: ReactNode }) => <span className="pname"><strong>{p.name}</strong><small>{p.pos}, <TeamText n={groupName(p)} />, {nationality(p)}{sub && <>, {sub}</>}</small></span>;
export const Row = ({ p, onSelect, note, mine }: { p: Player; onSelect: (p: Player) => void; note?: ReactNode; mine?: boolean }) => <button type="button" className={'prow' + (note ? ' off' : '')} onClick={() => onSelect(p)}><Face p={p} /><span className="pname"><strong>{p.name}{mine && <> <You /></>}</strong><small>{[p.pos, ...p.also].join('/')}, <TeamText n={groupName(p)} />, {nationality(p)}</small>{note && <small>{note}</small>}</span><Attrs p={p} labels={false} /><span className="total">{overall(p)}</span></button>;
export const Head = () => <div className="prow head" aria-hidden="true"><span className="label opt">Player</span><span className="stats">{ATTRS.map(k => <span key={k}><i>{SHORT[k]}</i></span>)}</span><span className="label opt">OVR</span></div>;
export const Slotted = ({ list }: { list: ReactNode }) => <ul className="rows">{list}</ul>;

/** Everything known about a character. */
export function PlayerDialog({ p, onClose, team = [], children }: { p: Player; onClose: () => void; team?: Player[]; children?: ReactNode }) {
  const best = [...ATTRS].sort((a, b) => p.attr[b] - p.attr[a]).slice(0, 2), links = linksOf(p.id), other = (l: typeof links[number]) => BY_ID.get(l.a === p.id ? l.b : l.a)!;
  return <Dialog title={p.name} onClose={onClose}>
    <div className="bio"><Face p={p} size={112} /><dl className="facts"><div><dt>Overall</dt><dd><b className="total">{overall(p)}</b> <small>{tier(overall(p))}</small></dd></div><div><dt>Position</dt><dd>{POS_NAME[p.pos]}{p.also.length > 0 && <small> also {p.also.map(x => POS_NAME[x].toLowerCase()).join(', ')}</small>}</dd></div><div><dt>Nationality</dt><dd>{nationality(p)}</dd></div><div><dt>Club</dt><dd><TeamText n={groupName(p)} /></dd></div>{p.body && <BodyFacts body={p.body} />}</dl></div>
    <dl className="bars attrs">{ATTRS.map(k => <div key={k}><dt>{ATTR_NAME[k]}</dt><dd><span className="bar"><i className={p.attr[k] >= 90 ? 'hi' : ''} style={{ width: p.attr[k] + '%' }} /></span><b className={cls(p.attr[k])}>{p.attr[k]}</b><small>{tier(p.attr[k])}{p.estimated.includes(k) && ', est.'}</small></dd></div>)}</dl>
    <dl className="facts"><div><dt>Strengths</dt><dd>{best.map(k => ATTR_NAME[k]).join(' and ')}</dd></div><div><dt>Weapon</dt><dd>{p.weapon[0]!.toUpperCase() + p.weapon.slice(1)}</dd></div><div><dt>Playstyle</dt><dd>{p.style}</dd></div>
      {p.traits.length > 0 && <div><dt>Traits</dt><dd>{p.traits.map(t => <p key={t}>{TRAIT[t].name} <small>{TRAIT[t].text}</small></p>)}</dd></div>}
      {links.length > 0 && <div><dt>Chemistry</dt><dd>{links.map(l => <p key={l.a + l.b} className={team.includes(other(l)) ? 'on' : ''}>{other(l).name} <small>{l.name}, <span className={l.power > 0 ? 'good' : 'bad'}>{l.power > 0 ? '+' : '−'}{Math.abs(l.power)}</span>{team.includes(other(l)) && ', in this team'}</small></p>)}</dd></div>}</dl>
    {p.estimated.length > 0 && <p className="fine">{p.estimated.length === 6 ? 'Attributes are estimated from the series.' : 'est. marks an attribute estimated from the series.'}</p>}{children}
  </Dialog>;
}

/* ---------- browsing ---------- */
type Sort = 'overall' | 'name' | Attr;
/** The list to choose from: search, position, nationality, club and order. */
export function Browser({ players, note, team = [], action, onOpen, mine, start = '', simple }: { /** only position and team to choose by, best players first */ simple?: boolean; players: Player[]; /** why someone cannot be taken */ note?: (p: Player) => ReactNode; team?: Player[]; /** the button in the opened card */ action?: (p: Player, close: () => void) => ReactNode; onOpen?: (p: Player | null) => void; mine?: Set<string>; /** position shown first */ start?: Pos | '' }) {
  const [q, setQ] = useState(''), [pos, setPos] = useState<Pos | ''>(start), [nat, setNat] = useState(''), [club, setClub] = useState(''), [sort, setSort] = useState<Sort>('overall'), [open, setOpen] = useState<Player | null>(null);
  const show = (p: Player | null) => { setOpen(p); onOpen?.(p); }, value = (p: Player) => sort === 'overall' || sort === 'name' ? overall(p) : p.attr[sort];
  const rows = useMemo(() => players.filter(p => (!pos || p.pos === pos || p.also.includes(pos)) && (!nat || nationality(p) === nat) && (!club || p.group === club) && plain(p.name).includes(plain(q))).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : value(b) - value(a) || overall(b) - overall(a) || a.name.localeCompare(b.name)), [players, q, pos, nat, club, sort]);
  const [list, more] = useMore(rows, 30, 'players');
  return <>{simple ? <PosTeam positions={POSITIONS} names={POS_NAME} pos={pos} onPos={setPos} teams={GROUPS.filter(g => players.some(p => p.group === g.id))} team={club} onTeam={setClub} all="All teams" /> : <div className="filters"><label>Search<input type="search" value={q} onChange={e => setQ(e.target.value)} /></label>
      <label>Position<select value={pos} onChange={e => setPos(e.target.value as Pos | '')}><option value="">All positions</option>{POSITIONS.map(x => <option key={x} value={x}>{POS_NAME[x]}</option>)}</select></label>
      <label>Nationality<select value={nat} onChange={e => setNat(e.target.value)}><option value="">All</option>{NATIONS.map(x => <option key={x}>{x}</option>)}</select></label>
      <label>Club<select value={club} onChange={e => setClub(e.target.value)}><option value="">All clubs</option>{GROUPS.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
      <label>Sort by<select value={sort} onChange={e => setSort(e.target.value as Sort)}><option value="overall">Overall</option>{ATTRS.map(k => <option key={k} value={k}>{ATTR_NAME[k]}</option>)}<option value="name">Name</option></select></label></div>}
    <p className="fine" role="status">{plural(rows.length, 'player')}. 90 and above is elite and stands out.</p>
    {rows.length ? <><Head /><div className="rows">{list.map(p => <Row key={p.id} p={p} onSelect={show} note={note?.(p)} mine={mine?.has(p.id)} />)}</div>{more}</> : <div className="state"><p>No player matches.</p><button className="btn" onClick={() => { setQ(''); setPos(''); setNat(''); setClub(''); }}>Clear filters</button></div>}
    {open && <PlayerDialog key={open.id} p={open} team={team} onClose={() => show(null)}>{action && <div className="dialog-act">{action(open, () => show(null))}</div>}</PlayerDialog>}</>;
}
export const Guide = ({ at }: { at: 'players' | 'clubs' | 'chemistry' | 'tactics' }) => <Tabs label="Guide" value={at} options={[{ id: 'players', name: 'Players', to: '/players' }, { id: 'clubs', name: 'Clubs', to: '/clubs' }, { id: 'chemistry', name: 'Chemistry', to: '/chemistry' }, { id: 'tactics', name: 'Tactics', to: '/tactics' }]} />;

/* ---------- teams ---------- */
export type Slots = (Player | undefined)[];
/** The five on a small pitch, attacking upwards. Tapping a place calls `onSlot`. */
export function Formation5({ slots, formation, color, onSlot, selected, you }: { slots: Slots; formation: Formation; color: string; onSlot?: (i: number) => void; selected?: number | null; you?: boolean }) {
  return <div className={'mini-pitch' + (you ? ' mine' : '')} style={{ '--kit': color } as React.CSSProperties}>{FORMATIONS[formation].slots.map(([pos, x, y], i) => { const p = slots[i], off = p && fit(p, pos) < 1, inner = <>{p ? <Face p={p} size={44} /> : <span className="face plus">+</span>}<strong>{p?.short ?? 'Open'}</strong><small>{pos}{p && ` ${Math.round(overall(p, pos) * fit(p, pos))}`}{off && <span className={fit(p, pos) < .9 ? 'bad' : ''}>{fit(p, pos) < .9 ? ', out of place' : ', second role'}</span>}</small></>;
    const style = { left: `${8 + y * 84}%`, top: `${98 - x * 104}%` }; return onSlot ? <button key={i} type="button" style={style} aria-pressed={selected === i} onClick={() => onSlot(i)} aria-label={`${POS_NAME[pos]}: ${p?.name ?? 'open'}`}>{inner}</button> : <div key={i} style={style}>{inner}</div>; })}</div>;
}
export function Setup({ formation, tactic, onFormation, onTactic, disabled }: { formation: Formation; tactic: TacticId; onFormation: (f: Formation) => void; onTactic: (t: TacticId) => void; disabled?: boolean }) {
  return <div className="two"><label>Formation<select value={formation} disabled={disabled} onChange={e => onFormation(e.target.value as Formation)}>{FORMATION_IDS.map(f => <option key={f} value={f}>{f}</option>)}</select><small>{FORMATIONS[formation].text}</small></label>
    <label>Tactic<select value={tactic} disabled={disabled} onChange={e => onTactic(e.target.value as TacticId)}>{TACTIC_IDS.map(t => <option key={t} value={t}>{TACTICS[t].name}</option>)}</select><small>{TACTICS[tactic].text}{TACTICS[tactic].beats.length > 0 && ` Good against ${TACTICS[tactic].beats.map(b => TACTICS[b as TacticId].name.toLowerCase()).join(' and ')}.`}</small></label></div>;
}
export const Kit = ({ value, onChange, name }: { value: string; onChange: (c: string) => void; name: string }) => <div className="kit" role="group" aria-label={name}>{COLORS.map(([c, n]) => <button key={c} type="button" aria-pressed={value === c} aria-label={n} title={n} onClick={() => onChange(c)}><i style={{ background: c }} /></button>)}</div>;
/** Chemistry in rows: what it gives and to whom. */
export function Chemistry({ list }: { list: Player[] }) {
  const { bonuses } = chemistry(list); if (!bonuses.length) return <p className="muted">No chemistry yet.</p>;
  return <ul className="rows">{bonuses.map((b, i) => <li className="item" key={i}><div className="grow"><strong><TeamText n={b.name} /></strong><p className={'fine' + (Object.values(b.attr).some(v => v < 0) ? ' bad' : '')}>{b.text}</p></div></li>)}</ul>;
}
type Rated = Pick<Side, 'players' | 'formation' | 'name' | 'color'>;
/** Two teams side by side, overall and attribute by attribute. */
export function Compare({ a, b, youA, youB }: { a: Rated; b: Rated; youA?: boolean; youB?: boolean }) {
  const x = rate(a), y = rate(b), line = (label: string, m: number, n: number) => <tr key={label}><td className={m > n ? 'up' : ''}>{m}</td><th scope="row">{label}<span className="duel" aria-hidden="true"><i style={{ width: `${Math.max(4, m - 55) / (Math.max(4, m - 55) + Math.max(4, n - 55)) * 100}%`, background: readable(a.color) }} /><i style={{ flex: 1, background: readable(b.color) }} /></span></th><td className={n > m ? 'up' : ''}>{n}</td></tr>;
  return <table className="compare"><thead><tr><th scope="col"><Club name={a.name} color={a.color} you={youA} /></th><th scope="col"><span className="sr">Measure</span></th><th scope="col"><Club name={b.name} color={b.color} you={youB} /></th></tr></thead><tbody>{line('Team overall', x.overall, y.overall)}{ATTRS.map(k => line(ATTR_NAME[k], x.attrs[k], y.attrs[k]))}</tbody></table>;
}
/** Five players in rows with the place each one takes. */
export function Five({ side, onOpen }: { side: Pick<Side, 'players' | 'formation'>; onOpen: (p: Player) => void }) {
  return <ul className="slots">{slotsOf(side.formation).map((pos, i) => { const p = side.players[i]!; return <li key={p.id}><span className={'pos pos-' + pos}>{pos}</span><span className="pick-face"><Face p={p} size={36} /></span><button type="button" onClick={() => onOpen(p)}><Name p={p} /></button><b>{overall(p)}</b></li>; })}</ul>;
}
export const useTitle = (t: string) => useEffect(() => { document.title = `${t}, RANDYBONYOAH`; }, [t]);
export const byIds = (ids: string[]) => ids.map(id => BY_ID.get(id)).filter((p): p is Player => !!p);
export { PLAYERS };
