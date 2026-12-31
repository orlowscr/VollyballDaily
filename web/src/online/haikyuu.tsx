/** Online rooms with the Haikyuu cast. */
import { useMemo, useState } from 'react';
import { db } from '../../../shared/db.ts';
import type { SeatView, Setup } from '../../../shared/online.ts';
import { addPlayer, canTake, openSlot, slotPos, SLOTS } from '../../../shared/roster.ts';
import { activeSynergies, prepareTeam } from '../../../shared/synergy.ts';
import type { LineupPlayer, MatchResult, PlanId, Player, TeamSetup, Tournament } from '../../../shared/types.ts';
import { optionOf, placeName } from '../modes/dream.tsx';
import { Court, Gains, PlayerTable, slotNote } from '../modes/shared.tsx';
import { Viewer } from '../pages/match.tsx';
import { fitter, PlanPicker } from '../run/lineup.tsx';
import { Stages } from '../run/tournament.tsx';
import { ActiveList, Headshot, outOf5, PlayerDialog, PlayerName, POS, Ratings, school, STAR, StatRow, teammatesIn, teamName, TeamText, Section } from '../ui.tsx';
import { OnlinePage, type Kit } from './room.tsx';

const P = (id: string) => db.players.get(id)!, people = (ids: string[]) => ids.map(P), lineup = (ids: string[]) => people(ids).reduce(addPlayer, [] as LineupPlayer[]);
function Browse({ pool, mine, others, safe, note, action }: Parameters<Kit['Browse']>[0]) {
  const [open, setOpen] = useState<Player | null>(null), players = useMemo(() => people(pool), [pool]), line = useMemo(() => lineup(mine), [mine.join()]);
  const blocked = useMemo(() => { const o = safe ? others.map(lineup) : []; return new Map(players.flatMap((p): [string, string][] => { const why = note?.(p.id) ?? (!openSlot(line, p.pos) ? `No open place for a ${p.pos}` : safe && !canTake(p, line, o, players) ? `Reserved: another team still needs a ${p.pos}` : undefined); return why ? [[p.id, why]] : []; })); }, [players, line, others, safe, note]);
  const why = open && blocked.get(open.id), own = !!open && mine.includes(open.id);
  return <><PlayerTable simple players={players} lineup={line} blocked={blocked} onOpen={setOpen} />{open && <PlayerDialog player={open} teammates={teammatesIn(open, people(mine))} onClose={() => setOpen(null)}>{why && !own && !note?.(open.id) ? <p className="bad">{why}.</p> : <>{!own && <><Gains lineup={line} p={open} /><p className="muted">{slotNote(line, open)}</p></>}<div className="dialog-act">{action(open.id, () => setOpen(null))}</div></>}</PlayerDialog>}</>;
}
const setupTeam = (seat: SeatView, s: Setup): TeamSetup => { const c = db.coaches.get(s.coachId!)!; return { id: seat.id, name: seat.name, schoolId: c.schoolId, colors: db.schools.get(c.schoolId)!.colors, coachId: c.id, captainId: s.captainId!, aceId: s.aceId!, plan: s.plan as PlanId, lineup: s.ids.map((id, i) => ({ slot: SLOTS[i]!, player: P(id) })), owner: 'user' }; };
function SetTeam({ seat, label, busy, onDone }: Parameters<Kit['SetTeam']>[0]) {
  const [s, set] = useState<Setup>(seat.setup!), change = (d: Partial<Setup>) => set(x => ({ ...x, ...d })), t = setupTeam(seat, s), coach = db.coaches.get(s.coachId!)!, report = useMemo(() => prepareTeam(t).report, [s]), sub = P(s.ids[6]!), who = (id: string) => `${P(id).name}, ${P(id).pos}, ${teamName(P(id))}`;
  const swap = (i: number) => set(x => { const ids = [...x.ids]; [ids[i], ids[6]] = [ids[6]!, ids[i]!]; return { ...x, ids, aceId: x.aceId === ids[6] ? ids[i] : x.aceId }; }), swaps = s.ids.slice(0, 6).map((id, i) => ({ id, i })).filter(x => P(x.id).pos === sub.pos);
  return <div className="stack"><div className="setup-row"><label>Coach<select value={s.coachId} onChange={e => change({ coachId: e.target.value })}>{[...db.coaches.values()].sort((a, b) => teamName(a).localeCompare(teamName(b))).map(c => <option key={c.id} value={c.id}>{c.name}, {teamName(c)}</option>)}</select><small>{coach.passive.description}</small></label>
      <label>Captain<select value={s.captainId} onChange={e => change({ captainId: e.target.value })}>{s.ids.map(id => <option key={id} value={id}>{who(id)}</option>)}</select></label><label>Ace<select value={s.aceId} onChange={e => change({ aceId: e.target.value })}>{s.ids.slice(0, 6).map(id => <option key={id} value={id}>{who(id)}</option>)}</select></label>
      <PlanPicker value={s.plan as PlanId} onChange={plan => change({ plan })} preferred={coach.preferred} fitOf={fitter(t)} /></div>
    <Court lineup={t.lineup} captainId={s.captainId} aceId={s.aceId} />
    {swaps.length > 0 && <div className="row swap"><span className="muted">Start {sub.name} instead of</span>{swaps.map(x => <button key={x.id} type="button" className="btn" onClick={() => swap(x.i)}>{P(x.id).name}</button>)}</div>}
    <Section title="Team rating" aside={<span><b className="total">{outOf5(report.overall)}</b> <small>out of 5</small></span>}><Ratings report={report} you /></Section>
    <details className="fold"><summary>Boosts ({report.synergies.length})</summary><ActiveList list={report.synergies} names={id => db.players.get(id)?.name ?? id} /></details>
    <div className="row more center"><button type="button" className="btn primary" disabled={busy} onClick={() => onDone(s)}>{label}</button></div></div>;
}
const kit: Kit = {
  game: 'volleyball', name: id => P(id).name, star: id => P(id).total >= STAR, hints: id => [POS[P(id).pos], <TeamText n={teamName(P(id))} />],
  Row: ({ id }) => <PlayerName player={P(id)} />, total: id => P(id).total,
  Card: ({ id, mine }) => { const p = P(id); return <div className="panel lot"><div className="lot-head"><Headshot player={p} size={72} /><div><h3>{p.name}</h3><p className="muted">{POS[p.pos]}, <TeamText n={teamName(p)} /></p></div><span className="total">{p.total}<small>/30</small></span></div><StatRow stats={p.stats} big /><Gains lineup={lineup(mine)} p={p} /></div>; },
  Details: ({ id, mine, onClose, children }) => <PlayerDialog player={P(id)} teammates={teammatesIn(P(id), people(mine))} onClose={onClose}>{children}</PlayerDialog>, Browse,
  slots: ids => { const l = lineup(ids); return SLOTS.map(s => { const p = l.find(x => x.slot === s)?.player, pos = slotPos(s); return { id: p?.id, code: p?.pos ?? pos ?? 'SUB', label: pos ? POS[pos] : 'Substitute or libero' }; }); },
  Boosts: ({ ids }) => <ActiveList list={activeSynergies(people(ids))} />,
  pick: id => { const p = P(id); return { id, name: p.name, code: p.pos, from: teamName(p), face: size => <Headshot player={p} size={size} />, stats: <div className="hero-stats"><StatRow stats={p.stats} /><span className="stats one"><span><i>TOT</i><b className="hi">{p.total}</b></span></span></div> }; },
  place: placeName, option: (id, p, board) => optionOf(id, p.slot, { lineup: board.flatMap(x => x.pick ? [{ slot: x.slot as LineupPlayer['slot'], player: P(x.pick) }] : []) }), group: id => <TeamText n={school(id)?.name} />,
  rating: n => `${outOf5(n)} / 5`, seat: s => <TeamText n={s.name} />, SetTeam,
  Watch: ({ log, stage, live, back }) => <Viewer m={log as MatchResult} stage={stage} live={live} back={back} />,
  Cup: ({ cup }) => <Stages t={cup as Tournament} />,
  cupInfo(cup, me) {
    const t = cup as Tournament, st = t.stages[t.stageIdx], rd = st?.rounds[t.roundIdx], f = rd?.fixtures.find(x => x.a === me || x.b === me), name = (id?: string) => <TeamText n={t.teams.find(x => x.id === id)?.name} />, champ = Object.keys(t.placements).find(k => t.placements[k] === 'champion');
    return { title: `${st?.name ?? ''}${rd && rd.name !== st?.name ? `, ${rd.name.toLowerCase()}` : ''}`, help: f ? f.label ?? 'Everybody plays at the same time.' : 'Your team is out or has this round off.', done: t.done, foe: f && name(f.a === me ? f.b : f.a), champion: champ && name(champ) };
  },
};
export default function Online({ code }: { code: string }) { return <OnlinePage code={code} kit={kit} />; }
