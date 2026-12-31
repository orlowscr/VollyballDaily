/**
 * The draft room every game shares: who is on the clock, the pick just made, the round as a grid, your team at the side.
 * It only shows picks the server already made, one after another. The game supplies names, faces and the player list.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog, plural, reducedMotion, TeamText } from './ui.tsx';

export interface RoomPick { overall: number; teamId: string; id: string; name: string; /** position code */ code: string; /** team or country */ from: string; face: (size: number) => ReactNode; stats: ReactNode }
export interface RoomTeam { name: string; short: string }
export interface RoomProps {
  picks: RoomPick[]; order: string[]; rounds: number; userId: string; team: (id: string) => RoomTeam;
  /** your team and what stands beside it */ head: ReactNode; side: ReactNode;
  /** the list to pick from; `ready` is false while other teams are still picking */ browse: (ready: boolean) => ReactNode; /** open dialogs */ children?: ReactNode;
  /** online: picks arrive as they happen, and this is the time left for the next one */ clock?: ReactNode;
}
export const teamAt = (order: string[], n: number) => { const r = Math.floor(n / order.length), i = n % order.length; return order[r % 2 ? order.length - 1 - i : i]!; };
const ORD = (n: number) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
const FAST = 'draft-fast', saved = () => { try { return localStorage.getItem(FAST) === '1'; } catch { return false; } };
const Badge = ({ code }: { code: string }) => <span className={`pos pos-${code}`}>{code}</span>;

export function DraftRoom({ picks, order, rounds, userId, team, head, side, browse, children, clock }: RoomProps) {
  const live = clock !== undefined, n = picks.length, N = order.length, total = N * rounds;
  const [shown, setShown] = useState(() => live || reducedMotion() || picks.some(p => p.teamId === userId) ? n : 0), [fast, setFast] = useState(saved), [tab, setTab] = useState<'watch' | 'browse'>(shown < n ? 'watch' : 'browse'), [boards, setBoards] = useState(false);
  const ready = shown >= n, was = useRef(n), replayed = useRef(false);
  useEffect(() => { if (n > was.current) setTab('watch'); was.current = n; }, [n]);
  useEffect(() => { if (ready) return; if (reducedMotion()) { setShown(n); return; } const t = setTimeout(() => setShown(s => s + 1), live ? 250 : fast ? 160 : 800); return () => clearTimeout(t); }, [shown, n, ready, fast, live]);
  // your turn: open the list, after a moment to see the last pick
  useEffect(() => { if (!ready) { replayed.current = true; return; } if (!replayed.current) return; replayed.current = false; const t = setTimeout(() => setTab('browse'), reducedMotion() ? 0 : 700); return () => clearTimeout(t); }, [ready, n]);
  let next = shown; while (next < total && teamAt(order, next) !== userId) next++;
  const now = shown < total ? teamAt(order, shown) : undefined, mine = now === userId, last = picks[shown - 1];
  const round = Math.floor((last && tab === 'watch' && ready && shown % N === 0 ? shown - 1 : Math.min(shown, total - 1)) / N), by = new Map(picks.slice(0, shown).map(p => [p.overall, p]));
  const toggle = () => setFast(f => { try { localStorage.setItem(FAST, f ? '0' : '1'); } catch { /* private window */ } return !f; });
  return <div className="run-col wide">
    <div className="room-top">
      <div className="room-head">{head}</div>
      <div className="room-clock"><div><strong>Round {Math.min(rounds, Math.floor(shown / N) + 1)} of {rounds}</strong><span className="label">Pick {Math.min(shown + 1, total)} of {total}</span></div>
        <div className="on-clock" aria-live="polite"><span className="label">On the clock</span><h2 className={mine ? 'you' : ''}>{mine ? 'Your pick' : now ? <TeamText n={team(now).name} /> : 'Draft complete'}</h2><span className="label">{mine ? 'Choose a player' : next < total ? `${plural(next - shown, 'pick')} until yours` : 'Your team is full'}</span>{clock}</div>
        <div className="room-tools">{!live && <button type="button" className="btn" disabled={ready} onClick={() => setShown(n)}>Skip to my pick</button>}<button type="button" className="btn" onClick={() => setBoards(true)}>Draft boards</button>
          {!live && <button type="button" className="switch" role="switch" aria-checked={fast} onClick={toggle}>Speed up<i aria-hidden="true" /></button>}</div></div>
      <div className="room-tabs" role="group" aria-label="Draft view"><button type="button" aria-pressed={tab === 'watch'} onClick={() => setTab('watch')}>Watch the picks</button><button type="button" aria-pressed={tab === 'browse'} onClick={() => setTab('browse')}>Browse the pool</button></div>
    </div>
    <div className="room-body"><div className="room-main">
      {tab === 'browse' ? browse(ready) : <>
        {last ? <div className={'hero' + (last.teamId === userId ? ' mine' : '')} key={last.overall}><p><span className="label">With the {ORD(last.overall)} pick</span> <strong>{last.teamId === userId ? 'You' : <TeamText n={team(last.teamId).name} />}</strong> <span className="label">{last.teamId === userId ? 'select' : 'selects'}</span></p>
          <div className="hero-in">{last.face(96)}<div className="grow"><h3>{last.name} <Badge code={last.code} /></h3><p className="muted"><TeamText n={last.from} /></p>{last.stats}</div></div></div>
          : <div className="hero"><p className="muted">The first pick is coming up.</p></div>}
        <div className="room-round"><h3 className="label">Round {round + 1}</h3><span className="label">Picks {round * N + 1} to {(round + 1) * N}</span></div>
        <ol className="picks">{Array.from({ length: N }, (_, i) => { const o = round * N + i, id = teamAt(order, o), p = by.get(o + 1), you = id === userId;
          return <li key={o} className={`${p ? 'done' : ''}${you ? ' mine' : ''}${o === shown ? ' now' : ''}`}><span className="pick-face">{p?.face(40)}</span><span className="pname"><small>{o + 1} <b>{you ? 'You' : <TeamText n={team(id).short} />}</b></small>{p ? <strong>{p.name}</strong> : o === shown ? <span className="label">On the clock</span> : null}</span></li>; })}</ol></>}
    </div><aside className="room-side">{side}</aside></div>
    {boards && <Dialog title="Draft boards" wide onClose={() => setBoards(false)}><Boards picks={picks.slice(0, shown)} order={order} userId={userId} team={team} rounds={rounds} /></Dialog>}{children}
  </div>;
}
/** Every team's picks so far: teams across, rounds down. */
function Boards({ picks, order, userId, team, rounds }: Pick<RoomProps, 'picks' | 'order' | 'userId' | 'team' | 'rounds'>) {
  const by = new Map(picks.map(p => [`${Math.floor((p.overall - 1) / order.length)}:${p.teamId}`, p]));
  return <div className="board" tabIndex={0} role="region" aria-label="All teams"><table><thead><tr><th scope="col">Rd</th>{order.map(id => <th key={id} scope="col" className={id === userId ? 'mine' : ''}>{id === userId ? 'You' : <TeamText n={team(id).short} />}</th>)}</tr></thead>
    <tbody>{Array.from({ length: rounds }, (_, r) => <tr key={r}><th scope="row">{r + 1}</th>{order.map(id => { const p = by.get(`${r}:${id}`); return <td key={id} className={id === userId ? 'mine' : ''}>{p && <><b>{p.name.split(' ').slice(1).join(' ') || p.name}</b><small>{p.code}, <TeamText n={p.from} /></small></>}</td>; })}</tr>)}</tbody></table></div>;
}
/** Your team as a column of slots, empty ones named after the position. */
export function RoomTeamList({ slots, count }: { count: string; slots: { key: string; code: string; label: string; player?: { name: string; from: string; face: ReactNode; onOpen: () => void } }[] }) {
  return <section className="room-panel"><div className="room-round"><h2 className="label">Your team</h2><strong className="kicker">{count}</strong></div>
    <ul className="slots">{slots.map(s => <li key={s.key}><Badge code={s.code} /><span className="pick-face">{s.player?.face}</span>{s.player ? <button type="button" onClick={s.player.onOpen}><span className="pname"><strong>{s.player.name}</strong><small><TeamText n={s.player.from} /></small></span></button> : <span className="muted">{s.label}</span>}</li>)}</ul></section>;
}
