/** Who is playing best, how a team's players are doing, and every team to look back at. Shared by both games. */
import { useState, type ReactNode } from 'react';
import { enough, linesOf, ranked, type Line, type Tally } from '../../shared/leaders.ts';
import { Link } from './router.tsx';
import { Dialog, plural, Section, Tabs, TeamText } from './ui.tsx';
export interface Who { name: string; /** position code */ pos: string; /** his own team or club */ from: string; face: (size: number) => ReactNode }
/** What a game tells these screens about itself. */
export interface Kit {
  positions: [code: string, name: string][]; who: (l: Line) => Who;
  /** the team he plays for here */ side: (team: string) => ReactNode; mine?: string;
  /** his numbers in words, by position */ words: (l: Line, pos: string) => string;
  cols: [short: string, long: string, value: (n: number[]) => string | number][];
}
const show = (x: number) => x.toFixed(1);
function List({ rows, kit, small }: { rows: Line[]; kit: Kit; small?: boolean }) {
  return <ol className={small ? 'leaders small' : 'leaders'}>{rows.map((l, i) => { const p = kit.who(l); return <li key={l.team + l.id} className={l.team === kit.mine ? 'mine' : undefined}><span className="lead-n">{i + 1}</span>{p.face(small ? 36 : 44)}
    <span className="pname"><strong>{p.name}</strong><small>{p.pos}, <TeamText n={p.from} /></small><small>Playing for {kit.side(l.team)}</small><small>{kit.words(l, p.pos)}</small></span><b>{show(l.rating)}</b></li>; })}</ol>;
}
/** The MVP, the five best, and the five best in every position. */
export function TopPlayers({ lines, kit, mvp, soFar }: { lines: Line[]; kit: Kit; /** one match: the player already named there */ mvp?: Line; soFar?: boolean }) {
  const all = ranked(lines), best = mvp ?? all[0]; if (!best) return <p className="muted">The best players are listed here after the first match.</p>;
  const p = kit.who(best), min = enough(lines), one = mvp || min < 2;
  return <div className="stack"><div className={'panel mvp' + (best.team === kit.mine ? ' mine' : '')}>{p.face(64)}<div className="grow"><span className="label">{soFar ? 'MVP so far' : 'MVP'}</span><strong>{p.name}</strong><small>{p.pos}, <TeamText n={p.from} /></small><small>Playing for {kit.side(best.team)}</small><small>{kit.words(best, p.pos)}</small></div><span className="lead-r"><b>{show(best.rating)}</b><small>rating</small></span></div>
    <div><h3 className="lead-h">Top five</h3><List rows={all.slice(0, 5)} kit={kit} /></div>
    <div className="lead-pos">{kit.positions.map(([code, name]) => { const rows = all.filter(l => kit.who(l).pos === code).slice(0, 5); return rows.length > 0 && <div key={code}><h3 className="lead-h">{rows.length > 1 ? `Top ${name.toLowerCase()}s` : name}</h3><List rows={rows} kit={kit} small /></div>; })}</div>
    <p className="fine">{one ? 'Match rating, out of 10.' : `Average match rating, out of 10. Players with fewer than ${min} matches come after everyone else.`}</p></div>;
}
/** One team's players with everything they did, and the team's total. */
export function StatTable({ lines, kit, label }: { lines: Line[]; kit: Kit; label: string }) {
  if (!lines.length) return <p className="muted">Nobody on this team has played yet.</p>;
  const rows = [...lines].sort((a, b) => b.rating - a.rating || b.m - a.m), sum = rows[0]!.n.map((_, i) => rows.reduce((s, l) => s + l.n[i]!, 0));
  return <div className="stat-table"><div className="scroll box" tabIndex={0} role="region" aria-label={label}><table><thead><tr><th scope="col">Player</th><th scope="col" className="num"><abbr title="matches">M</abbr></th>{kit.cols.map(c => <th key={c[0]} scope="col" className="num"><abbr title={c[1]}>{c[0]}</abbr></th>)}<th scope="col" className="num">Rating</th></tr></thead>
    <tbody>{rows.map(l => { const p = kit.who(l); return <tr key={l.id}><th scope="row"><span className="who-cell">{p.face(32)}<span className="pname"><strong>{p.name}</strong><small>{p.pos}, <TeamText n={p.from} /></small></span></span></th><td className="num">{l.m}</td>{kit.cols.map(c => <td key={c[0]} className="num">{c[2](l.n)}</td>)}<td className="num"><b>{show(l.rating)}</b></td></tr>; })}</tbody>
    <tfoot><tr><th scope="row">Team total</th><td className="num">{Math.max(...rows.map(l => l.m))}</td>{kit.cols.map(c => <td key={c[0]} className="num">{c[2](sum)}</td>)}<td /></tr></tfoot></table></div>
    <p className="fine">M matches, {kit.cols.map(c => `${c[0]} ${c[1]}`).join(', ')}. Rating is the average per match, out of 10.</p></div>;
}
export interface TeamRow { id: string; name: ReactNode; /** how it plays */ how: string; /** how far it got */ place: string }
/** Top players, your own team and all the others, for a tournament that is on or over. */
export function Stats({ tally, kit, teams, done, onTeam }: { tally?: Tally; kit: Kit; teams: TeamRow[]; done: boolean; onTeam: (id: string) => void }) {
  const lines = linesOf(tally ?? {}), on = lines.length > 0, [tab, setTab] = useState<'top' | 'mine' | 'teams' | null>(null), at = tab ?? (on ? 'top' : 'teams');
  const none = <p className="muted">{tally ? 'Stats appear here after the first match.' : 'This tournament started before stats were kept. New ones have them.'}</p>;
  return <Section title="Stats and teams"><Tabs label="Stats and teams" value={at} onChange={setTab} options={[{ id: 'top', name: 'Top players' }, { id: 'mine', name: 'Your team' }, { id: 'teams', name: 'All teams' }]} />
    {at === 'top' ? on ? <TopPlayers lines={lines} kit={kit} soFar={!done} /> : none
      : at === 'mine' ? <>{on ? <StatTable lines={lines.filter(l => l.team === kit.mine)} kit={kit} label="Your players' stats" /> : none}<div className="row more"><button type="button" className="btn" onClick={() => onTeam(kit.mine!)}>Line-up and matches</button></div></>
      : <ul className="rows team-rows">{teams.map(t => <li key={t.id}><button type="button" className={t.id === kit.mine ? 'mine' : undefined} onClick={() => onTeam(t.id)}><span className="pname"><strong>{t.name}</strong><small>{t.how}</small></span><small>{t.place}</small></button></li>)}</ul>}</Section>;
}
export interface Past { key: string; stage: string; foe: ReactNode; /** this team's score first */ score: string; result: 'Won' | 'Lost' | 'Drew'; /** how this team played that day */ how?: string; watch?: string }
/** A whole team: how it plays, who is in it, what they did, and its matches. */
export function TeamSheet({ title, facts, lineup, lines, kit, past, onClose, children }: { title: string; facts: [string, ReactNode][]; lineup: ReactNode; lines: Line[]; kit: Kit; past: Past[]; onClose: () => void; children?: ReactNode }) {
  return <Dialog wide title={title} onClose={onClose}><div className="stack sheet"><dl className="sheet-facts">{facts.map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>{lineup}
    {lines.length > 0 && <div><h3 className="lead-h">Player stats</h3><StatTable lines={lines} kit={kit} label={`${title}, player stats`} /></div>}
    <div><h3 className="lead-h">{past.length ? plural(past.length, 'match', 'matches') : 'Matches'}</h3>{past.length ? <ul className="rows past">{past.map(g => <li key={g.key}><b className={g.result === 'Won' ? 'good' : g.result === 'Lost' ? 'bad' : 'muted'}>{g.result} {g.score}</b><span className="pname"><span>against {g.foe}</span><small>{g.stage}{g.how && `. ${g.how}`}</small></span>{g.watch && <Link className="btn" to={g.watch}>Watch</Link>}</li>)}</ul> : <p className="muted">No match played yet.</p>}</div></div>{children}</Dialog>;
}
