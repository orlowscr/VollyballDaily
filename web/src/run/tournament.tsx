/** Tournament: the next match and who is in it, then the table or bracket, then the result. */
import { useMemo, useState, type ReactNode } from 'react';
import type { BuildStep, DreamView, RunView, SpinView } from '../../../shared/api.ts';
import type { Fixture, PlanId, Stage, TeamSetup, Tournament } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { prepareTeam } from '../../../shared/synergy.ts';
import { PLACEMENT_LABEL } from '../../../shared/tournament.ts';
import { Link, navigate } from '../router.tsx';
import type { RunApi } from '../pages/run.tsx';
import { Built, BUILT_HOW, Court, Frame } from '../modes/shared.tsx';
import { ActiveList, Loading, Ratings, Section, outOf5, TeamText, You } from '../ui.tsx';
import { Bracket, fillRounds, type BracketRound, type BracketSide } from '../bracket.tsx';
import { fitter, PlanPicker } from './lineup.tsx';
import { TourStats, TourTeam } from './stats.tsx';

const builtOf = (run: RunView, id: string): BuildStep[] | undefined => { const v = run.view; return v.kind === 'spin' ? v.field.find(f => f.teamId === id)?.built : v.rivals.find(r => r.id === id)?.built; };
export default function Tour({ run, act, busy }: RunApi) {
  const t = run.tournament, v = run.view, qualifier = v.kind === 'dream' ? (v as DreamView).qualifier : undefined;
  if (run.status === 'done') return <Result run={run} act={act} busy={busy} />;
  if (!t) return <div className="run-col"><Loading what="the draw" /></div>;
  return <Next key={t.stageIdx + '-' + t.roundIdx + '-' + t.format} run={run} t={t} act={act} busy={busy}>
    <Stages t={t} />{qualifier && t.format !== 'qualifier4' && <details className="fold"><summary>Your qualifier</summary><Stages t={qualifier} /></details>}</Next>;
}
function Next({ run, t, act, busy, children }: { run: RunApi['run']; t: Tournament; act: RunApi['act']; busy: boolean; children: ReactNode }) {
  const f = run.userFixture, me = t.teams.find(x => x.id === t.userTeamId)!, foe = f ? t.teams.find(x => x.id === (f.a === me.id ? f.b : f.a)) : undefined, st = t.stages[t.stageIdx], rd = st?.rounds[t.roundIdx];
  const [plan, setPlan] = useState<PlanId>(me.plan);
  const { mine, theirs, fits } = useMemo(() => { const fit = fitter(me); return { mine: prepareTeam({ ...me, plan }, foe?.plan).report, theirs: foe && prepareTeam(foe, plan).report, fits: new Map([...db.plans.keys()].map(p => [p, fit(p as PlanId)])) }; }, [me, foe, plan]);
  const play = async () => { const r = await act({ type: 'play', plan }); if (r?.matchId) navigate(`/match/${r.matchId}`); };
  const stage = `${st?.name}${rd && rd.name !== st?.name ? `, ${rd.name.toLowerCase()}` : ''}`;
  if (!foe || !theirs) return <Frame title={stage} help="You have no match this round."><div className="row center"><button className="btn primary big" disabled={busy} onClick={play}>Play the round</button></div><Skip t={t} act={act} busy={busy} />{children}</Frame>;
  return <Frame title={stage} help={f!.label}>
    <div className="panel next"><div className="versus"><div><strong className="you"><TeamText n={me.name} /> <You /></strong><b>{outOf5(mine.overall)}</b></div><span className="muted">against</span><div><strong><TeamText n={foe.name} /></strong><b>{outOf5(theirs.overall)}</b></div></div>
      <p className="fine">Team ratings out of 5. Best of {f!.bestOf}. They play {db.plans.get(foe.plan)?.name}.</p>
      <PlanPicker value={plan} onChange={setPlan} opponent={foe.plan} preferred={db.coaches.get(me.coachId)?.preferred} fitOf={p => fits.get(p)!} disabled={busy} />
      <button className="btn primary big" disabled={busy} onClick={play}>{busy ? 'Playing' : 'Play match'}</button><Skip t={t} act={act} busy={busy} /></div>
    <Section title="How they built it"><p className="fine near">{foe.owner === 'community' ? `Built by ${foe.ownerName ?? 'another player'}.` : BUILT_HOW[run.mode]}</p><Built t={foe} built={builtOf(run, foe.id)} mode={run.mode} />
      <details className="fold"><summary>Their ratings and boosts</summary><p className="fine near">Their rating, then yours.</p><Ratings report={theirs} other={mine} /><ActiveList list={theirs.synergies} /></details></Section>
    {children}</Frame>;
}
/** Plays the matches without showing them. */
function Skip({ t, act, busy }: { t: Tournament; act: RunApi['act']; busy: boolean }) {
  const on = t.format !== 'qualifier4' && t.stages[t.stageIdx]?.kind === 'knockout';
  return <div className="skip-row"><button className="btn" disabled={busy} onClick={() => act({ type: 'skip', to: on ? 'end' : 'playoffs' })}>{on ? 'Sim playoffs' : 'Skip to playoffs'}</button><span className="fine">{on ? 'Plays the rest and shows the result.' : 'Plays your qualifying matches for you.'}</span></div>;
}
const teamOf = (t: Tournament, id: string) => t.teams.find(x => x.id === id);
const Name = ({ t, id }: { t: Tournament; id: string }) => <span className={id === t.userTeamId ? 'you' : ''}><TeamText n={teamOf(t, id)?.name ?? 'To be decided'} />{id === t.userTeamId && <> <You /></>}</span>;
const ROUNDS = [['r16', 'Round of 16'], ['quarter', 'Quarter-finals'], ['semi', 'Semi-finals'], ['final', 'Final']] as const, FIRST: Record<string, number> = { draft16: 2, auction6: 2, schools16: 1, spin20: 0, nationals16: 0 };
function Playoffs({ t }: { t: Tournament }) {
  const names = ROUNDS.slice(FIRST[t.format]), champ = Object.keys(t.placements).find(k => t.placements[k] === 'champion');
  const known = names.map(([id, name]): BracketRound => ({ name, games: t.stages.find(s => s.id === id)?.rounds[0]!.fixtures.map(f => ({ key: f.id, watch: f.matchId && `/match/${f.matchId}`, note: f.result?.sets.map(x => x.join('–')).join(', '), now: !f.result, sides: ([f.a, f.b].map((x, i) => ({ name: <TeamText n={teamOf(t, x)?.name} />, score: f.result?.setsWon[i], won: f.result?.winner === i, you: x === t.userTeamId }))) as unknown as [BracketSide, BracketSide] })) ?? [] }));
  return <Section title="Playoff bracket"><Bracket rounds={fillRounds(known, names.map(x => x[1]))} champion={champ && <Name t={t} id={champ} />} /></Section>;
}
/** Bracket, tables and results, then the stats and every team. Stats come before the tables once it is over. */
export function Stages({ t }: { t: Tournament }) {
  const [team, setTeam] = useState<string | null>(null), stats = <TourStats t={t} onTeam={setTeam} />;
  return <>{t.format !== 'qualifier4' && <Playoffs t={t} />}{t.done && stats}{[...t.stages].reverse().filter(s => t.format === 'qualifier4' || s.kind === 'table').map(s => <Section key={s.id} title={s.name}>{s.kind === 'table' ? <Tables t={t} s={s} onTeam={setTeam} /> : <div className="games">{s.rounds.flatMap(r => r.fixtures).map(f => <Game key={f.id} t={t} f={f} />)}</div>}</Section>)}{!t.done && stats}{team && <TourTeam key={team} t={t} id={team} onClose={() => setTeam(null)} />}</>;
}
function Tables({ t, s, onTeam }: { t: Tournament; s: Stage; onTeam: (id: string) => void }) {
  const many = s.groups!.length > 1, mineFirst = [...s.groups!].sort((a, b) => Number(b.teamIds.includes(t.userTeamId)) - Number(a.teamIds.includes(t.userTeamId))), mine = mineFirst[0]!;
  const table = (g: typeof mine) => <table key={g.name} className="standings"><caption>{many && `${g.name}. `}Top {g.advance} go through.</caption><thead><tr><th scope="col">Team</th><th scope="col" className="num">W</th><th scope="col" className="num">L</th><th scope="col" className="num">Sets</th><th scope="col" className="num opt">Points</th></tr></thead>
    <tbody>{g.table.map((r, i) => <tr key={r.teamId} className={(r.teamId === t.userTeamId ? 'me' : '') + (i === g.advance - 1 ? ' cut' : '')}><th scope="row"><button type="button" className="team-open" onClick={() => onTeam(r.teamId)}><Name t={t} id={r.teamId} /></button></th><td className="num">{r.w}</td><td className="num">{r.l}</td><td className="num">{r.sw}–{r.sl}</td><td className="num opt">{r.pf}–{r.pa}</td></tr>)}</tbody></table>;
  const played = s.rounds.filter(r => r.fixtures.some(f => f.result)).reverse();
  return <>{table(mine)}{many && <details className="fold"><summary>Other groups</summary><div className="split">{mineFirst.slice(1).map(table)}</div></details>}
    {played.length > 0 && <details className="fold"><summary>Results</summary>{played.map(r => <div key={r.name}><h3>{r.name}</h3><div className="games">{r.fixtures.filter(f => f.result && (!many || mine.teamIds.includes(f.a))).map(f => <Game key={f.id} t={t} f={f} />)}</div></div>)}</details>}</>;
}
/** Two teams, sets won, set scores. */
export function Game({ t, f }: { t: Tournament; f: Fixture }) {
  const line = (id: string, s: 0 | 1) => <p className={f.result?.winner === s ? 'won' : ''}><Name t={t} id={id} /><b>{f.result?.setsWon[s] ?? ''}</b></p>;
  return <div className="game">{line(f.a, 0)}{line(f.b, 1)}<div className="row"><small>{f.result ? f.result.sets.map(s => s.join('–')).join(', ') : f.label ?? 'Not played yet'}</small>{f.matchId && <Link to={`/match/${f.matchId}`}>Watch</Link>}</div></div>;
}
const ORDER = ['champion', 'runnerUp', 'qualified', 'semi', 'quarter', 'r16', 'rumble', 'league', 'groups', 'qualifying', 'out'];
function Result({ run, act, busy }: Pick<RunApi, 'run' | 'act' | 'busy'>) {
  const r = run.result, t = run.tournament, v = run.view, spin = v.kind === 'spin' ? v as SpinView : null, champ = t && Object.keys(t.placements).find(k => t.placements[k] === 'champion'), me: TeamSetup | undefined = t?.teams.find(x => x.id === t.userTeamId);
  return <div className="run-col"><div className="result" aria-live="polite"><h2>{r?.label ?? 'Run ended'}</h2>
      <p className="muted">{v.teamName && t ? `${v.teamName}.${champ && champ !== t.userTeamId ? ` ${teamOf(t, champ)!.name} won the title.` : ''}` : 'Ended before the tournament.'}</p>
      <dl className="figures"><div><dt>Points</dt><dd>{r?.points ?? 0}</dd></div><div><dt>Matches</dt><dd>{run.matchIds.length}</dd></div>{spin?.ranking && <div><dt>Rank today</dt><dd>{spin.ranking.rank} of {spin.ranking.of}</dd></div>}</dl>
      <div className="row center"><Link className="btn primary" to={`/play/${run.mode}`}>Play again</Link><Link className="btn" to="/leaderboard">Leaderboard</Link></div>
      {!run.ranked && <p className="fine">Only the first run you start each day in a mode earns points.</p>}</div>
    {t && <Stages t={t} />}
    {me && <Section title={<><TeamText n={me.name} /> <You /></>}><Court lineup={me.lineup} captainId={me.captainId} aceId={me.aceId} /><p className="fine court-note">Coach {db.coaches.get(me.coachId)?.name}. {db.plans.get(me.plan)?.name}.</p></Section>}
    {spin && t && r?.placement !== 'abandoned' && run.ranked && <Section title="Tomorrow's field">{spin.submitted ? <p>Entered. Other players can meet this team tomorrow.</p> : <div className="row"><p className="grow">Let other players face this team tomorrow.</p><button className="btn" disabled={busy} onClick={() => act({ type: 'submit' })}>Submit team</button></div>}</Section>}
    <div className="split">{!!r?.breakdown.length && <Section title="Points"><ul className="rows budgets">{r.breakdown.map((b, i) => <li key={i}><span>{b.label}</span><b>{b.points}</b></li>)}</ul></Section>}
      {run.matchIds.length > 0 && <Section title="Your matches"><div className="row">{run.matchIds.map((m, i) => <Link className="btn" key={m} to={`/match/${m}`}>Match {i + 1}</Link>)}</div></Section>}
      {!!r?.achievements.length && <Section title="Achievements"><ul className="rows budgets">{r.achievements.map(a => <li key={a}>{a}</li>)}</ul></Section>}</div>
    {t && <>{Object.keys(t.placements).length > 0 && <Section title="Final placings"><ul className="rows placings">{ORDER.map(k => [k, t.teams.filter(x => t.placements[x.id] === k)] as const).filter(([, x]) => x.length).map(([k, xs]) => <li key={k}><span className="label">{PLACEMENT_LABEL[k]}</span><span>{xs.map((x, i) => <span key={x.id}>{i > 0 && ', '}<Name t={t} id={x.id} /></span>)}</span></li>)}</ul></Section>}</>}</div>;
}
