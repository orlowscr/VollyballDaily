/** Haikyuu's side of the stats screens: its columns, its players and a whole team to look back at. */
import { linesOf, values, VOLLEY, type Line } from '../../../shared/leaders.ts';
import type { MatchResult, TeamSetup, Tournament } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { prepareTeam } from '../../../shared/synergy.ts';
import { PLACEMENT_LABEL } from '../../../shared/tournament.ts';
import { Stats, TeamSheet, TopPlayers, type Kit, type Past } from '../leaders.tsx';
import { Court } from '../modes/shared.tsx';
import { Headshot, outOf5, plural, POS, teamName, TeamText, You } from '../ui.tsx';
const at = (k: typeof VOLLEY[number]) => VOLLEY.indexOf(k), pc = (a: number, b: number) => b ? `${Math.round(a / b * 100)}%` : '–';
const plan = (id: string) => db.plans.get(id)?.name ?? id;
export const TeamTag = ({ t, me }: { t?: TeamSetup; me?: string }) => <><TeamText n={t?.name} />{t && t.id === me && <> <You /></>}</>;
export function kitFor(teams: TeamSetup[], me?: string): Kit {
  const people = new Map(teams.flatMap(t => t.lineup.map(l => [t.id + ' ' + l.player.id, l.player])));
  return { mine: me, positions: Object.entries(POS), side: id => <TeamTag t={teams.find(t => t.id === id)} me={me} />,
    who: l => { const p = people.get(l.team + ' ' + l.id)!; return { name: p.name, pos: p.pos, from: teamName(p), face: size => <Headshot player={p} size={size} /> }; },
    words: ({ n }, pos) => { const x = (k: typeof VOLLEY[number], one: string) => plural(n[at(k)]!, one); return (pos === 'S' ? [x('assists', 'assist'), x('digs', 'dig'), x('points', 'point')] : pos === 'LI' ? [x('digs', 'dig'), `${n[at('goodReceptions')]} good ${n[at('goodReceptions')] === 1 ? 'pass' : 'passes'}`] : pos === 'MB' ? [x('points', 'point'), x('blocks', 'block'), x('kills', 'kill')] : [x('points', 'point'), x('kills', 'kill'), x('digs', 'dig')]).join(', '); },
    cols: [['PTS', 'points', n => n[at('points')]!], ['KIL', 'kills', n => n[at('kills')]!], ['KIL%', 'kills per swing', n => pc(n[at('kills')]!, n[at('attempts')]!)], ['BLK', 'blocks', n => n[at('blocks')]!], ['ACE', 'aces', n => n[at('aces')]!], ['DIG', 'digs', n => n[at('digs')]!], ['AST', 'assists', n => n[at('assists')]!]] };
}
/** One finished match. The MVP is the best player of the winning team. */
export function MatchLeaders({ m, me }: { m: MatchResult; /** side of the viewer */ me?: 0 | 1 }) {
  const teams = m.teams.map((t, i) => ({ ...t, id: String(i) })), lines = m.lines.filter(l => l.rating).map((l): Line => ({ team: String(l.side), id: l.id, m: 1, rating: l.rating, n: values(VOLLEY, l) }));
  return <><TopPlayers lines={lines} kit={kitFor(teams, me === undefined ? undefined : String(me))} mvp={lines.find(l => l.id === m.mvpId && l.team === String(m.winner))} /><p className="fine">The MVP always comes from the winning team.</p></>;
}
const place = (t: Tournament, id: string) => t.placements[id] ? PLACEMENT_LABEL[t.placements[id]!] ?? '' : t.done ? '' : 'Still in';
export function TourStats({ t, onTeam }: { t: Tournament; onTeam: (id: string) => void }) {
  const mine = (id: string) => Number(id === t.userTeamId);
  return <Stats tally={t.tally} kit={kitFor(t.teams, t.userTeamId)} done={t.done} onTeam={onTeam} teams={[...t.teams].sort((a, b) => mine(b.id) - mine(a.id) || a.name.localeCompare(b.name)).map(x => ({ id: x.id, name: <TeamTag t={x} me={t.userTeamId} />, how: `Coach ${db.coaches.get(x.coachId)?.name}. ${plan(x.plan)}.`, place: place(t, x.id) }))} />;
}
/** Everything about one team of a tournament. */
export function TourTeam({ t, id, onClose }: { t: Tournament; id: string; onClose: () => void }) {
  const x = t.teams.find(y => y.id === id)!;
  const past = t.stages.flatMap(s => s.rounds.flatMap(r => r.fixtures.filter(f => f.result && (f.a === id || f.b === id)).map((f): Past => { const s0 = f.a === id ? 0 : 1, r0 = f.result!;
    return { key: f.id, stage: s.rounds.length > 1 ? `${s.name}, ${r.name.toLowerCase()}` : s.name, foe: <TeamTag t={t.teams.find(y => y.id === (s0 ? f.a : f.b))} me={t.userTeamId} />, score: `${r0.setsWon[s0]}–${r0.setsWon[1 - s0]}`, result: r0.winner === s0 ? 'Won' : 'Lost', how: f.plans && plan(f.plans[s0]), watch: f.matchId && `/match/${f.matchId}` }; })));
  return <TeamSheet title={x.name} onClose={onClose} facts={[['Coach', db.coaches.get(x.coachId)?.name], ['Gameplan', plan(x.plan)], ['Rating', <>{outOf5(prepareTeam(x).report.overall)} <small>out of 5</small></>], ['Finish', place(t, id) || '–']]} lineup={<Court lineup={x.lineup} captainId={x.captainId} aceId={x.aceId} />} lines={linesOf(t.tally ?? {}).filter(l => l.team === id)} kit={kitFor(t.teams, t.userTeamId)} past={past} />;
}
