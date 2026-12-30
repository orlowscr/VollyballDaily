import { useMemo, useState } from 'react';
import type { DreamView, SpinView } from '../../../shared/api.ts';
import type { Fixture, PlanId, Stage, TeamSetup, Tournament } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { prepareTeam } from '../../../shared/synergy.ts';
import { PLACEMENT_LABEL } from '../../../shared/tournament.ts';
import { Crest } from '../art.tsx';
import { Link, navigate } from '../router.tsx';
import type { RunApi } from '../pages/run.tsx';
import { ActiveList, Loading, plural, Ratings, school, Section, SquadLine } from '../ui.tsx';
import { fitter, PlanPicker } from './lineup.tsx';

const TeamTag = ({ t, me, size = 24 }: { t: TeamSetup; me: boolean; size?: number }) => <span className={'team-tag' + (me ? ' me' : '')}><Crest school={school(t.schoolId)} colors={t.colors} size={size} /><span>{t.name}</span></span>;
export default function Tour({ run, act, busy }: RunApi) {
  const t = run.tournament, v = run.view, qualifier = v.kind === 'dream' ? (v as DreamView).qualifier : undefined;
  if (run.status === 'done') return <Result run={run} act={act} busy={busy} />;
  if (!t) return <div className="page"><Loading what="the tournament draw" /></div>;
  return <><Next key={t.stageIdx + '-' + t.roundIdx + '-' + t.format} run={run} t={t} act={act} busy={busy} />
    <div className="page wide">{t.format === 'qualifier4' ? <QualifierPath t={t} /> : <Stages t={t} />}
      {qualifier && t.format !== 'qualifier4' && <details className="fold"><summary>How you qualified</summary><QualifierPath t={qualifier} /></details>}</div></>;
}
function Next({ run, t, act, busy }: { run: RunApi['run']; t: Tournament; act: RunApi['act']; busy: boolean }) {
  const f = run.userFixture, me = t.teams.find(x => x.id === t.userTeamId)!, foe = f ? t.teams.find(x => x.id === (f.a === me.id ? f.b : f.a)) : undefined, st = t.stages[t.stageIdx], rd = st?.rounds[t.roundIdx];
  const [plan, setPlan] = useState<PlanId>(me.plan);
  const { mine, theirs, fits } = useMemo(() => { const m = { ...me, plan }, fit = fitter(me); return { mine: prepareTeam(m, foe?.plan).report, theirs: foe && prepareTeam(foe, plan).report, fits: new Map([...db.plans.keys()].map(p => [p, fit(p as PlanId)])) }; }, [me, foe, plan]);
  const play = async () => { const r = await act({ type: 'play', plan }); if (r?.matchId) navigate(`/match/${r.matchId}`); };
  const coach = db.coaches.get(me.coachId);
  return <div className="floor"><div className="floor-in next">
    <h2>{foe ? `${st?.name}${rd && rd.name !== st?.name ? `, ${rd.name.toLowerCase()}` : ''}` : `${st?.name}: you have no match this round`}</h2>
    {f?.label && <p className="floor-help">{f.label}</p>}
    {foe && theirs ? <><div className="versus"><div><Crest school={school(me.schoolId)} colors={me.colors} size={92} /><strong>{me.name}</strong><span>{mine.overall.toFixed(1)} rating</span></div><span className="versus-net" aria-hidden="true" /><div><Crest school={school(foe.schoolId)} colors={foe.colors} size={92} /><strong>{foe.name}</strong><span>{theirs.overall.toFixed(1)} rating, {db.plans.get(foe.plan)?.name}</span></div></div>
      <div className="row center"><button className="btn primary big" disabled={busy} onClick={play}>{busy ? 'Playing the match' : 'Play match'}</button><span>Best of {f!.bestOf} with {db.plans.get(plan)?.name}</span></div>
      <details className="fold on-floor"><summary>Change gameplan</summary><PlanPicker value={plan} onChange={setPlan} opponent={foe.plan} preferred={coach?.preferred} fitOf={p => fits.get(p)!} disabled={busy} /><p className="fine">Opponents sometimes change their plan for you as well.</p></details>
      <details className="fold on-floor"><summary>Scout {foe.name}</summary><div className="two even"><div><h3>Ratings, yours beside theirs</h3><Ratings report={theirs} other={mine} /></div><div><h3>Their synergies</h3><ActiveList list={theirs.synergies} /></div></div><SquadLine t={foe} /></details></>
      : <button className="btn primary big" disabled={busy} onClick={play}>Play the round</button>}</div></div>;
}
export function Stages({ t }: { t: Tournament }) {
  const tables = t.stages.filter(s => s.kind === 'table').reverse(), ko = t.stages.filter(s => s.kind === 'knockout');
  return <>{ko.length > 0 && <Section title="Knockout"><Bracket t={t} stages={ko} /></Section>}{tables.map(s => <Section key={s.id} title={s.name}><Tables t={t} s={s} /></Section>)}</>;
}
function Tables({ t, s }: { t: Tournament; s: Stage }) {
  return <><div className={'groups' + (s.groups!.length === 1 ? ' one' : '')}>{s.groups!.map(g => <div key={g.name} className="scroll" tabIndex={0} role="region" aria-label={`${g.name} table`}><table className="data"><caption>{g.name}: top {g.advance} advance</caption><thead><tr><th scope="col">Team</th><th scope="col" className="num">Won</th><th scope="col" className="num">Lost</th><th scope="col" className="num">Sets</th><th scope="col" className="num">Points</th></tr></thead>
    <tbody>{g.table.map((r, i) => <tr key={r.teamId} className={(r.teamId === t.userTeamId ? 'me ' : '') + (i === g.advance - 1 ? 'cut' : '')}><th scope="row"><TeamTag t={t.teams.find(x => x.id === r.teamId)!} me={r.teamId === t.userTeamId} /></th><td className="num">{r.w}</td><td className="num">{r.l}</td><td className="num">{r.sw}:{r.sl}</td><td className="num">{r.pf}:{r.pa}</td></tr>)}</tbody></table></div>)}</div>
    <details className="fold" open={s.groups!.length > 1 ? undefined : true}><summary>Results by round</summary><div className="rounds">{s.rounds.map(r => <div key={r.name}><h3>{r.name}</h3>{r.fixtures.filter(f => s.groups!.length === 1 || f.a === t.userTeamId || f.b === t.userTeamId || f.result).map(f => <Game key={f.id} t={t} f={f} />)}</div>)}</div></details></>;
}
export function Game({ t, f }: { t: Tournament; f: Fixture }) {
  const mine = f.a === t.userTeamId || f.b === t.userTeamId, line = (id: string, s: 0 | 1) => { const x = t.teams.find(y => y.id === id); return <div className={f.result?.winner === s ? 'won' : f.result ? 'lost' : ''}>{x ? <TeamTag t={x} me={id === t.userTeamId} size={20} /> : 'To be decided'}<b>{f.result?.setsWon[s] ?? ''}</b></div>; };
  return <div className={'game' + (mine ? ' mine' : '')}>{line(f.a, 0)}{line(f.b, 1)}{f.result && <small>{f.result.sets.map(s => s.join('–')).join(', ')}</small>}{f.matchId && <Link to={`/match/${f.matchId}`}>Watch replay</Link>}{!f.result && f.label && <small>{f.label}</small>}</div>;
}
function Bracket({ t, stages }: { t: Tournament; stages: Stage[] }) {
  const n = stages[0]!.rounds[0]!.fixtures.length, all: Record<number, string[]> = { 8: ['Round of 16', 'Quarter-finals', 'Semi-finals', 'Final'], 4: ['Quarter-finals', 'Semi-finals', 'Final'], 2: ['Semi-finals', 'Final'], 1: ['Final'] };
  return <div className="scroll" tabIndex={0} role="region" aria-label="Knockout bracket"><div className="bracket">{(all[n] ?? []).map((name, i) => { const s = stages[i]; return <div key={name}><h3>{name}</h3><div className="col">{s ? s.rounds[0]!.fixtures.map(f => <Game key={f.id} t={t} f={f} />) : Array.from({ length: n / 2 ** i }, (_, k) => <div className="game later" key={k}><div>To be decided</div><div>To be decided</div></div>)}</div></div>; })}</div></div>;
}
/** The four-team qualifier drawn as the route it is: two ways through, one second chance. */
export function QualifierPath({ t }: { t: Tournament }) {
  const st = (id: string) => t.stages.find(s => s.id === id)?.rounds[0]?.fixtures, q1 = st('q1'), q2 = st('q2'), q3 = st('q3');
  const box = (f: Fixture | undefined, wait: string) => f ? <Game t={t} f={f} /> : <div className="game later"><div>{wait}</div></div>;
  return <Section title="Qualifier: two of four go through"><p>Win your first two matches and you are in. Lose one and you drop to the second chance, where you must win every match left. Two defeats end the run.</p>
    <ol className="path"><li><h3>Opening round</h3>{q1?.map(f => <Game key={f.id} t={t} f={f} />)}</li><li className="up"><h3>Winners' match</h3><p>Winner qualifies. Loser gets one more chance.</p>{box(q2?.[0], 'The two opening winners')}</li><li className="down"><h3>Second chance</h3><p>Loser is out. Winner plays for the last ticket.</p>{box(q2?.[1], 'The two opening losers')}</li><li><h3>Last ticket</h3><p>Winner qualifies.</p>{box(q3?.[0], "Loser of the winners' match against the second-chance winner")}</li></ol>
    {!!t.qualified?.length && <p><strong>Qualified:</strong> {t.qualified.map(id => t.teams.find(x => x.id === id)?.name).join(' and ')}</p>}</Section>;
}
function Result({ run, act, busy }: Pick<RunApi, 'run' | 'act' | 'busy'>) {
  const r = run.result, t = run.tournament, v = run.view, spin = v.kind === 'spin' ? v as SpinView : null, champ = t && Object.keys(t.placements).find(k => t.placements[k] === 'champion'), me = t?.teams.find(x => x.id === t.userTeamId), won = r?.placement === 'champion';
  return <><div className="floor"><div className="floor-in result">{me && <Crest school={school(me.schoolId)} colors={me.colors} size={110} />}<div><h2 className="mega">{r?.label ?? 'Run ended'}</h2><p>{won ? `${v.teamName} won it all.` : champ && champ !== t!.userTeamId ? `${v.teamName} finished here. ${t!.teams.find(x => x.id === champ)!.name} took the title.` : t ? `${v.teamName} finished here.` : 'This run ended before the tournament began.'}</p>
      {run.lastMatchId && <Link className="btn" to={`/match/${run.lastMatchId}`}>Watch your last match</Link>}</div></div></div>
    <div className="page wide"><div className="two"><div><Section title="Rally Points">{r?.breakdown.length ? <table className="data"><tbody>{r.breakdown.map((b, i) => <tr key={i}><th scope="row">{b.label}</th><td className="num">{b.points}</td></tr>)}<tr className="total"><th scope="row">Total earned</th><td className="num">{r.points}</td></tr></tbody></table> : <p>{run.ranked ? 'This run earned no points.' : 'Only the first run you start each day in a mode earns points. This was an extra run.'}</p>}</Section>
      {!!r?.achievements.length && <Section title="Achievements"><ul>{r.achievements.map(a => <li key={a}>{a}</li>)}</ul></Section>}
      {spin && t && r?.placement !== 'abandoned' && <Section title="Tomorrow's field">{!run.ranked ? <p>Only leaderboard runs can enter tomorrow's field, one squad per player.</p> : spin.submitted ? <p><strong>{v.teamName} is entered.</strong> Other players can meet your squad tomorrow.</p> : <><p>Submit this squad and other players will face it in tomorrow's championship. Strong finishes can be seeded.</p><button className="btn primary" disabled={busy} onClick={() => act({ type: 'submit' })}>Submit squad for tomorrow</button></>}
        {spin.ranking && <p>Ranked {spin.ranking.rank} of {spin.ranking.of} so far. A top-eight seed is {({ locked: 'locked in', strong: 'likely', possible: 'possible', unlikely: 'unlikely' })[spin.ranking.seedChance]}.</p>}</Section>}
    </div><div><Section title="Play again"><p>Attempts are unlimited. Another run in this mode today will not change your leaderboard points.</p><div className="row"><Link className="btn primary" to={`/play/${run.mode}`}>New run</Link><Link className="btn" to="/leaderboards">See the leaderboard</Link></div></Section>
      <Section title="Your matches">{run.matchIds.length ? <div className="row">{run.matchIds.map((m, i) => <Link className="btn small" key={m} to={`/match/${m}`}>Match {i + 1}</Link>)}</div> : <p>No match was played.</p>}</Section>{me && <Section title="The team"><SquadLine t={me} aside={<small>{plural(me.lineup.length, 'player')}</small>} /></Section>}</div></div>
      {t && (t.format === 'qualifier4' ? <QualifierPath t={t} /> : <Stages t={t} />)}
      {t && Object.keys(t.placements).length > 0 && <Section title="Final placings"><Placings t={t} /></Section>}</div></>;
}
const ORDER = ['champion', 'runnerUp', 'qualified', 'semi', 'quarter', 'r16', 'rumble', 'league', 'groups', 'qualifying', 'out'];
const Placings = ({ t }: { t: Tournament }) => <table className="data"><tbody>{ORDER.map(k => [k, t.teams.filter(x => t.placements[x.id] === k)] as const).filter(([, x]) => x.length).map(([k, xs]) => <tr key={k}><th scope="row">{PLACEMENT_LABEL[k]}</th><td><div className="tags">{xs.map(x => <TeamTag key={x.id} t={x} me={x.id === t.userTeamId} />)}</div></td></tr>)}</tbody></table>;
