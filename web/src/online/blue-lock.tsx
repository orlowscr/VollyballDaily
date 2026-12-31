/** Online rooms with the Blue Lock cast. */
import { useState } from 'react';
import { picks } from '../../../shared/board.ts';
import type { Match } from '../../../universes/blue-lock/engine.ts';
import { fixtureOf, inPlayoffs, STAGE, through, type Cup } from '../../../universes/blue-lock/cup.ts';
import { USER, type View } from '../../../universes/blue-lock/modes.ts';
import { arrange, BY_ID, GROUP, groupName, overall, POS_NAME, seatColor, slotsOf, type Formation, type Player, type Pos, type TacticId } from '../../../universes/blue-lock/rules.ts';
import { Attrs, Browser, byIds, Chemistry, Club, Face, Name, PlayerDialog } from '../blue-lock/parts.tsx';
import { Board, dreamOption, gain, hints, Lot, Stages } from '../blue-lock/run.tsx';
import { Viewer } from '../blue-lock/viewer.tsx';
import { TeamText } from '../ui.tsx';
import { OnlinePage, type Kit } from './room.tsx';
const P = (id: string) => BY_ID.get(id)!;
type Team = { ids: string[]; formation: Formation; tactic: TacticId };
function SetTeam({ seat, label, busy, onDone }: Parameters<Kit['SetTeam']>[0]) {
  const s = seat.setup!, [team, setTeam] = useState<Team | null>(null), [v] = useState(() => ({ me: { id: USER, name: seat.name, color: seatColor(seat.id), ids: s.ids, formation: s.formation, tactic: s.tactic }, rivals: [] }) as unknown as View);
  return <><Board v={v} onChange={setTeam} /><div className="row more center"><button type="button" className="btn primary" disabled={busy || !team} onClick={() => team && onDone(team)}>{label}</button></div></>;
}
const kit: Kit = {
  game: 'blue-lock', name: id => P(id).name, star: id => overall(P(id)) >= 90, hints: id => hints(P(id)), Row: ({ id }) => <Name p={P(id)} />, total: id => overall(P(id)),
  Card: ({ id, mine }) => <><Lot p={P(id)} /><p className="fine">{gain(byIds(mine), P(id))}</p></>,
  Details: ({ id, mine, onClose, children }) => <PlayerDialog p={P(id)} team={byIds(mine)} onClose={onClose}>{children}</PlayerDialog>,
  Browse: ({ pool, mine, note, action }) => <Browser simple players={byIds(pool)} team={byIds(mine)} mine={new Set(mine)} note={note && (p => note(p.id))} action={(p, close) => <><span className="muted">{!mine.includes(p.id) && gain(byIds(mine), p)}</span>{action(p.id, close)}</>} />,
  slots: ids => arrange(byIds(ids), '2-1-2').map((p, i) => { const pos = slotsOf('2-1-2')[i]!; return { id: p?.id, code: p?.pos ?? pos, label: POS_NAME[pos] }; }), Boosts: ({ ids }) => <Chemistry list={byIds(ids)} />,
  pick: id => { const p = P(id); return { id, name: p.name, code: p.pos, from: groupName(p), face: size => <Face p={p} size={size} />, stats: <div className="hero-stats"><Attrs p={p} /><span className="stats one"><span><i>OVR</i><b className="hi">{overall(p)}</b></span></span></div> }; },
  place: s => POS_NAME[s as Pos], option: (id, x, board) => dreamOption(id, x.slot as Pos, byIds(picks(board)).filter((q: Player) => q.id !== x.pick)), group: id => <TeamText n={GROUP.get(id)?.name} />,
  rating: n => String(n), seat: s => <Club name={s.name} color={seatColor(s.id)} />, SetTeam,
  Watch: ({ log, side, stage, live, back }) => <Viewer m={log as Match} you={side} stage={stage} live={live} back={back} />,
  Cup: ({ cup }) => <Stages c={cup as Cup} />,
  cupInfo(cup) {
    const c = cup as Cup, f = fixtureOf(c, USER), club = (id: string) => { const t = c.teams.find(x => x.id === id)!; return <Club name={t.name} color={t.color} you={id === USER} />; }, champ = Object.keys(c.places).find(k => c.places[k] === 'champion');
    return { title: STAGE[c.stage], help: inPlayoffs(c) ? f ? 'Lose and you are out.' : 'Your team is out.' : `Match day ${c.round + 1}. The top ${through(c)} go through from each group.`, done: c.done, foe: f && club(f.a === USER ? f.b : f.a), champion: champ && club(champ) };
  },
};
export default function Online({ code }: { code: string }) { return <OnlinePage code={code} kit={kit} />; }
