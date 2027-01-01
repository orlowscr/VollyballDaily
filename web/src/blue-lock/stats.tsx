/** Blue Lock's side of the stats screens: its columns, its players and a whole team to look back at. */
import { useState } from 'react';
import { FOOTBALL, linesOf, values, type Line } from '../../../shared/leaders.ts';
import { PLACE, STAGE, type Cup } from '../../../universes/blue-lock/cup.ts';
import type { Match } from '../../../universes/blue-lock/engine.ts';
import { USER } from '../../../universes/blue-lock/modes.ts';
import { groupName, POS_NAME, POSITIONS, rate, TACTICS, type Player, type Side } from '../../../universes/blue-lock/rules.ts';
import { Stats, TeamSheet, TopPlayers, type Kit, type Past } from '../leaders.tsx';
import { plural } from '../ui.tsx';
import { Club, Face, Five, Formation5, PlayerDialog } from './parts.tsx';
const at = (k: typeof FOOTBALL[number]) => FOOTBALL.indexOf(k);
function kitFor(teams: Side[], me?: string): Kit {
  const people = new Map(teams.flatMap(t => t.players.map(p => [t.id + ' ' + p.id, p])));
  return { mine: me, positions: POSITIONS.map(p => [p, POS_NAME[p]]), side: id => { const t = teams.find(x => x.id === id)!; return <Club name={t.name} color={t.color} you={id === me} />; },
    who: l => { const p = people.get(l.team + ' ' + l.id)!; return { name: p.name, pos: p.pos, from: groupName(p), face: size => <Face p={p} size={size} /> }; },
    words: ({ n }, pos) => { const x = (k: typeof FOOTBALL[number], one: string) => plural(n[at(k)]!, one); return (pos === 'DEF' ? [x('tackles', 'tackle'), x('intercepts', 'interception'), x('goals', 'goal')] : pos === 'MID' ? [x('goals', 'goal'), x('assists', 'assist'), x('intercepts', 'interception')] : [x('goals', 'goal'), x('assists', 'assist'), x('shots', 'shot')]).join(', '); },
    cols: [['G', 'goals', n => n[at('goals')]!], ['A', 'assists', n => n[at('assists')]!], ['SH', 'shots', n => n[at('shots')]!], ['PAS%', 'passes completed', n => n[at('passes')] ? `${Math.round(n[at('completed')]! / n[at('passes')]! * 100)}%` : '–'], ['DR', 'dribbles won', n => n[at('dribbles')]!], ['TK', 'tackles', n => n[at('tackles')]!], ['IN', 'interceptions', n => n[at('intercepts')]!]] };
}
export function MatchLeaders({ m, me }: { m: Match; /** side of the viewer */ me: 0 | 1 | null }) {
  const teams = m.teams.map((t, i) => ({ ...t, id: String(i) })), lines = m.lines.map((l, i): Line => { const s = i < 5 ? 0 : 1; return { team: String(s), id: teams[s]!.players[i % 5]!.id, m: 1, rating: l.rating, n: values(FOOTBALL, l) }; });
  return <TopPlayers lines={lines} kit={kitFor(teams, me === null ? undefined : String(me))} mvp={lines[m.best]} />;
}
const place = (c: Cup, id: string) => c.places[id] ? PLACE[c.places[id]!] ?? '' : c.done ? '' : 'Still in', how = (f: string, t: keyof typeof TACTICS) => `${f}, ${TACTICS[t].name.toLowerCase()}`;
export function CupStats({ c, onTeam }: { c: Cup; onTeam: (id: string) => void }) {
  const mine = (id: string) => Number(id === USER);
  return <Stats tally={c.tally} kit={kitFor(c.teams, USER)} done={c.done} onTeam={onTeam} teams={[...c.teams].sort((a, b) => mine(b.id) - mine(a.id) || a.name.localeCompare(b.name)).map(t => ({ id: t.id, name: <Club name={t.name} color={t.color} you={t.id === USER} />, how: how(t.formation, t.tactic), place: place(c, t.id) }))} />;
}
/** Everything about one team of a cup. */
export function CupTeam({ c, id, onClose }: { c: Cup; id: string; onClose: () => void }) {
  const [open, setOpen] = useState<Player | null>(null), t = c.teams.find(x => x.id === id)!;
  const past = c.fixtures.filter(f => f.score && (f.a === id || f.b === id)).map((f): Past => { const s = f.a === id ? 0 : 1, foe = c.teams.find(x => x.id === (s ? f.a : f.b))!;
    return { key: f.id, stage: f.group === undefined ? STAGE[f.stage] : `${STAGE[f.stage]}, match day ${f.round + 1}`, foe: <Club name={foe.name} color={foe.color} you={foe.id === USER} />, score: `${f.score![s]}–${f.score![1 - s]}`, result: f.win === id ? 'Won' : f.win ? 'Lost' : 'Drew', how: f.how && how(...f.how[s]), watch: f.matchId && `/match/${f.matchId}` }; });
  return <TeamSheet title={t.name} onClose={onClose} facts={[['Formation', t.formation], ['Tactic', TACTICS[t.tactic].name], ['Overall', rate(t).overall], ['Finish', place(c, id) || '–']]} lineup={<div className="split"><Formation5 slots={t.players} formation={t.formation} color={t.color} you={id === USER} /><Five side={t} onOpen={setOpen} /></div>} lines={linesOf(c.tally ?? {}).filter(l => l.team === id)} kit={kitFor(c.teams, USER)} past={past}>
    {open && <PlayerDialog p={open} team={t.players} onClose={() => setOpen(null)} />}</TeamSheet>;
}
