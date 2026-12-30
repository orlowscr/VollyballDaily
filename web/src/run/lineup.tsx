import { useMemo, useState } from 'react';
import type { DraftView, RivalView, SpinView, AuctionView, SquadView } from '../../../shared/api.ts';
import type { LineupPlayer, PlanId, TeamSetup } from '../../../shared/types.ts';
import { db, PLAN_IDS } from '../../../shared/db.ts';
import { lineupErrors } from '../../../shared/roster.ts';
import { prepareTeam, teamStrength } from '../../../shared/synergy.ts';
import { TeamCourt } from '../court.tsx';
import type { RunApi } from '../pages/run.tsx';
import { ActiveList, Choice, pct, Ratings, school, Section, SKILL, SquadLine, PlayerDialog, POS } from '../ui.tsx';

export const setupOf = (v: SquadView, captainId: string, aceId: string, plan: PlanId): TeamSetup => {
  const s = v.schoolId ?? v.lineup[0]!.player.schoolId;
  return { id: 'me', name: v.teamName, schoolId: s, colors: school(s)?.colors ?? ['#0F5C66', '#F7CB2D'], coachId: v.coachId!, captainId, aceId, plan, lineup: v.lineup, owner: 'user' };
};
/** Why the plan suits these players, in the terms the bonus calculator uses. */
export function PlanPicker({ value, onChange, fitOf, preferred, opponent, disabled }: { value: PlanId; onChange: (p: PlanId) => void; fitOf?: (p: PlanId) => number; preferred?: PlanId[]; opponent?: PlanId; disabled?: boolean }) {
  return <div className="plans" role="radiogroup" aria-label="Gameplan">{PLAN_IDS.map(id => { const p = db.plans.get(id)!, f = fitOf?.(id), beats = opponent && p.beats.includes(opponent), loses = opponent && db.plans.get(opponent)?.beats.includes(id);
    return <label key={id} className={'plan' + (value === id ? ' on' : '')}><input type="radio" name="plan" checked={value === id} disabled={disabled} onChange={() => onChange(id)} /><span className="plan-body"><strong>{p.name}</strong>{f !== undefined && p.fit.length > 0 && <span className={'fit ' + (f >= 1 ? 'good' : f >= .7 ? '' : 'bad')}>{f >= 1 ? 'Strong fit' : f >= .7 ? 'Fair fit' : 'Poor fit'}, {Math.round(f * 100)}%</span>}
      <span>{p.summary}</span><small><b>Good</b> {p.strengths.join(', ')}</small><small><b>Risk</b> {p.weaknesses.join(', ')}</small>{preferred?.includes(id) && <small>Your coach's preferred plan</small>}{beats && <small className="good">Beats {db.plans.get(opponent)!.name}</small>}{loses && <small className="bad">Loses to {db.plans.get(opponent)!.name}</small>}</span></label>; })}</div>;
}
export const fitter = (t: TeamSetup) => (p: PlanId) => prepareTeam({ ...t, plan: p }).report.planFit;

export default function Lineup({ run, act, busy }: RunApi) {
  const v = run.view, players = v.lineup.map(l => l.player), coach = v.coachId ? db.coaches.get(v.coachId) : undefined;
  const lead = (l: LineupPlayer[]) => [...l].sort((a, b) => (b.player.stats.tec + b.player.stats.sta) * b.player.year - (a.player.stats.tec + a.player.stats.sta) * a.player.year)[0]?.player.id ?? '';
  const hitter = (l: LineupPlayer[]) => l.filter(x => ['OH1', 'OH2', 'OPP'].includes(x.slot)).sort((a, b) => b.player.stats.pwr + b.player.stats.jmp - a.player.stats.pwr - a.player.stats.jmp)[0]?.player.id ?? '';
  const [captain, setCaptain] = useState(() => v.captainId ?? lead(v.lineup)), [aceRaw, setAce] = useState(() => v.aceId ?? hitter(v.lineup)), [plan, setPlan] = useState<PlanId>(v.plan ?? coach?.preferred[0] ?? 'balanced');
  const [task, setTask] = useState<'captain' | 'ace' | 'look'>('captain'), [open, setOpen] = useState<string | null>(null);
  const ace = v.lineup.some(l => l.slot !== 'SUB' && l.player.id === aceRaw) ? aceRaw : hitter(v.lineup), errs = lineupErrors(v.lineup), ok = errs.length === 0 && !!coach;
  const setup = ok ? setupOf(v, captain, ace, plan) : null;
  const { report, fits } = useMemo(() => setup ? { report: prepareTeam(setup).report, fits: new Map(PLAN_IDS.map(p => [p, fitter(setup)(p)])) } : { report: null, fits: null }, [v.lineup, captain, ace, plan, v.coachId]);
  const sub = v.lineup.find(l => l.slot === 'SUB'), swaps = sub ? v.lineup.filter(l => l.slot !== 'SUB' && l.player.pos === sub.player.pos && !l.player.custom) : [], name = (id: string) => players.find(p => p.id === id)?.name ?? '';
  const rivals: RivalView[] = 'rivals' in v ? (v as DraftView | AuctionView).rivals : [], field = v.kind === 'spin' ? (v as SpinView).field : [];
  const shown = open ? players.find(p => p.id === open) : undefined, home = v.schoolId ? school(v.schoolId)?.colors : undefined;
  return <><div className="floor"><div className="floor-in lineup-floor"><div>
      <Choice label="What tapping a player does" value={task} onChange={setTask} options={[{ id: 'captain', name: 'Choose captain' }, { id: 'ace', name: 'Choose ace' }, { id: 'look', name: 'See details' }]} />
      <p className="floor-help">{task === 'captain' ? 'The captain lifts everyone. Technique, stamina and experience make a better captain.' : task === 'ace' ? 'The ace hits and serves harder and gets more of the sets. Starters only.' : 'Tap a player to read their full sheet.'}</p></div>
      <TeamCourt lineup={v.lineup} captainId={captain} aceId={ace} colors={home} selected={task === 'captain' ? captain : task === 'ace' ? ace : undefined}
        onPick={l => { if (task === 'captain') setCaptain(l.player.id); else if (task === 'ace') { if (l.slot !== 'SUB') setAce(l.player.id); } else setOpen(l.player.id); }}
        aside={<div className="swap">{swaps.length ? <><p>{sub!.player.name} can start instead of</p>{swaps.map(l => <button key={l.slot} className="btn small" disabled={busy} onClick={() => act({ type: 'swap', slot: l.slot })}>{l.player.name}</button>)}</> : sub && <p>{sub.player.pos === 'LI' ? 'The libero replaces a middle in the back row automatically.' : v.lineup.some(l => l.player.custom && l.player.pos === sub.player.pos) ? 'Your own player always starts.' : 'No starter shares this position, so there is nothing to swap.'}</p>}</div>} /></div></div>
    <div className="page"><div className="two"><div>
      <Section title="Gameplan"><PlanPicker value={plan} onChange={setPlan} preferred={coach?.preferred} fitOf={fits ? p => fits.get(p)! : undefined} /></Section>
      {rivals.length > 0 && <Section title={v.kind === 'dream' ? 'Scout the qualifier' : 'Scout the rivals'}><div className="stack">{rivals.map(r => <SquadLine key={r.id} t={r} aside={<RivalStrength r={r} />} />)}</div></Section>}
      {field.length > 0 && <Section title="Scout the field"><div className="stack">{field.map(f => <SquadLine key={f.teamId} t={f.team} aside={<small>{f.house ? 'House squad' : `By ${f.owner}`}</small>} />)}</div></Section>}
    </div><div className="sticky">
      <Section title={v.teamName}>{errs.map(e => <p key={e} className="note-error">{e}</p>)}{report && <><p className="big-number"><b>{report.overall.toFixed(1)}</b> team rating</p><Ratings report={report} />
        <p>Captain {name(captain)}. Ace {name(ace)}.{coach && <> Coach {coach.name}: {coach.passive.name}. {coach.passive.description}</>}</p></>}</Section>
      {report && <><Section title="Active synergies"><ActiveList list={report.synergies} names={name} /></Section><Section title="Where the bonuses come from"><Bonuses lines={report.bonuses} /></Section></>}
    </div></div></div>
    <div className="action-bar"><div><p>{report && <><b>{report.overall.toFixed(1)}</b> rating with {db.plans.get(plan)?.name}. </>}<span>Locking fixes your six, captain and ace. The gameplan can still change before each match.</span></p><button className="btn primary big" disabled={busy || !ok} onClick={() => act({ type: 'lock', captainId: captain, aceId: ace, plan })}>Lock the line-up</button></div></div>
    {shown && <PlayerDialog p={shown} onClose={() => setOpen(null)} />}</>;
}
const RivalStrength = ({ r }: { r: RivalView }) => r.lineup.length === 7 && r.coachId && r.captainId && r.aceId && r.plan ? <small>{teamStrength({ ...r, colors: ['#000000', '#ffffff'], owner: 'ai', coachId: r.coachId, captainId: r.captainId, aceId: r.aceId, plan: r.plan }).toFixed(1)} rating</small> : <small>{r.lineup.length} of 7 players</small>;
export function Bonuses({ lines }: { lines: { source: string; label: string; skill: string; pct: number; scope: string }[] }) {
  const by = new Map<string, typeof lines>(); for (const l of lines) by.set(l.source + l.label, [...(by.get(l.source + l.label) ?? []), l]);
  const B = db.config.balance;
  return <><table className="data tight"><tbody>{[...by.values()].map(ls => { const f = ls[0]!, flat = ls.length === 7 && ls.every(l => l.pct === f.pct && l.scope === 'all');
    return <tr key={f.source + f.label}><th scope="row">{f.label}</th><td>{flat ? <>All skills <b>{pct(f.pct)}</b></> : ls.map((l, i) => <span key={i} className="bl">{SKILL[l.skill as keyof typeof SKILL]} <b className={l.pct < 0 ? 'bad' : ''}>{pct(l.pct)}</b> <small>{({ all: 'team', members: 'its players', captain: 'captain', ace: 'ace' } as Record<string, string>)[l.scope] ?? POS[l.scope as keyof typeof POS]?.toLowerCase()}</small></span>)}</td></tr>; })}</tbody></table>
    <p className="fine">For each player and skill, the largest bonus counts in full, each further one is worth {Math.round(B.stackDecay * 100)}% of the step before, and the total stops at {pct(B.bonusCap)}. Penalties always count in full.</p></>;
}
