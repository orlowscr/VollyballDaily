/** Line-up: six on court and a substitute, a captain, an ace, a gameplan. */
import { useMemo, useState } from 'react';
import type { RivalView, SpinView, SquadView } from '../../../shared/api.ts';
import type { LineupPlayer, PlanId, TeamSetup } from '../../../shared/types.ts';
import { db, PLAN_IDS } from '../../../shared/db.ts';
import { lineupErrors } from '../../../shared/roster.ts';
import { prepareTeam, teamStrength } from '../../../shared/synergy.ts';
import type { RunApi } from '../pages/run.tsx';
import { ActBar, Built, BUILT_HOW, Court, Frame } from '../modes/shared.tsx';
import { ActiveList, pct, POS, Ratings, school, Section, SKILL, SquadLine, teamName, outOf5, TeamText } from '../ui.tsx';

export const setupOf = (v: SquadView, captainId: string, aceId: string, plan: PlanId): TeamSetup => {
  const s = v.schoolId ?? v.lineup[0]!.player.schoolId;
  return { id: 'me', name: v.teamName, schoolId: s, colors: school(s)?.colors ?? ['#000000', '#ffffff'], coachId: v.coachId!, captainId, aceId, plan, lineup: v.lineup, owner: 'user' };
};
export const fitter = (t: TeamSetup) => (p: PlanId) => prepareTeam({ ...t, plan: p }).report.planFit;
const fitText = (f: number) => f >= 1 ? 'good fit' : f >= .7 ? 'fair fit' : 'poor fit';
/** One select, and one line on what the plan does, also against this opponent. */
export function PlanPicker({ value, onChange, fitOf, preferred, opponent, disabled }: { value: PlanId; onChange: (p: PlanId) => void; fitOf?: (p: PlanId) => number; preferred?: PlanId[]; opponent?: PlanId; disabled?: boolean }) {
  const p = db.plans.get(value)!, foe = opponent && db.plans.get(opponent), beats = opponent && p.beats.includes(opponent), loses = foe && foe.beats.includes(value);
  return <div className="plan-pick"><label>Gameplan<select value={value} disabled={disabled} onChange={e => onChange(e.target.value as PlanId)}>{([['Your coach’s plans', true], ['Other plans', false]] as const).map(([label, liked]) => { const ids = PLAN_IDS.filter(id => !!preferred?.includes(id) === liked); return ids.length > 0 && <optgroup key={label} label={label}>{ids.map(id => { const x = db.plans.get(id)!, f = fitOf?.(id); return <option key={id} value={id}>{x.name}{f !== undefined && x.fit.length > 0 ? `, ${fitText(f)}` : ''}</option>; })}</optgroup>; })}</select></label>
    <p className="fine">{p.summary}{preferred?.includes(value) && ' Your coach likes it.'} {beats && <span className="good">Beats {foe!.name}.</span>}{loses && <span className="bad">Loses to {foe.name}.</span>}</p></div>;
}
export default function Lineup({ run, act, busy }: RunApi) {
  const v = run.view, players = v.lineup.map(l => l.player), coach = v.coachId ? db.coaches.get(v.coachId) : undefined;
  const lead = (l: LineupPlayer[]) => [...l].sort((a, b) => b.player.stats.gs + b.player.stats.tec + b.player.stats.sta - a.player.stats.gs - a.player.stats.tec - a.player.stats.sta)[0]?.player.id ?? '';
  const hitter = (l: LineupPlayer[]) => l.filter(x => ['OH1', 'OH2', 'OPP'].includes(x.slot)).sort((a, b) => b.player.stats.pwr + b.player.stats.jmp - a.player.stats.pwr - a.player.stats.jmp)[0]?.player.id ?? '';
  const [captain, setCaptain] = useState(() => v.captainId ?? lead(v.lineup)), [aceRaw, setAce] = useState(() => v.aceId ?? hitter(v.lineup)), [plan, setPlan] = useState<PlanId>(v.plan ?? coach?.preferred[0] ?? 'balanced');
  const ace = v.lineup.some(l => l.slot !== 'SUB' && l.player.id === aceRaw) ? aceRaw : hitter(v.lineup), errs = lineupErrors(v.lineup), ok = errs.length === 0 && !!coach;
  const setup = ok ? setupOf(v, captain, ace, plan) : null;
  const { report, fits } = useMemo(() => setup ? { report: prepareTeam(setup).report, fits: new Map(PLAN_IDS.map(p => [p, fitter(setup)(p)])) } : { report: null, fits: null }, [v.lineup, captain, ace, plan, v.coachId]);
  const sub = v.lineup.find(l => l.slot === 'SUB'), swaps = sub ? v.lineup.filter(l => l.slot !== 'SUB' && l.player.pos === sub.player.pos && !l.player.custom) : [], name = (id: string) => players.find(p => p.id === id)?.name ?? '';
  const rivals: (RivalView & { by?: string })[] = v.kind === 'spin' ? (v as SpinView).field.map(f => ({ ...f.team, id: f.teamId, built: f.built, by: f.house ? 'Computer' : f.owner })) : (v as Exclude<typeof v, SpinView>).rivals;
  const who = (l: LineupPlayer) => `${l.player.name}, ${l.player.pos}, ${school(l.player.schoolId)?.short ?? teamName(l.player)}`;
  return <Frame title="Set your line-up">
    {errs.map(e => <p key={e} className="bad">{e}</p>)}
    <div className="setup-row"><label>Captain<select value={captain} onChange={e => setCaptain(e.target.value)}>{v.lineup.map(l => <option key={l.slot} value={l.player.id}>{who(l)}</option>)}</select></label>
      <label>Ace<select value={ace} onChange={e => setAce(e.target.value)}>{v.lineup.filter(l => l.slot !== 'SUB').map(l => <option key={l.slot} value={l.player.id}>{who(l)}</option>)}</select></label>
      <PlanPicker value={plan} onChange={setPlan} preferred={coach?.preferred} fitOf={fits ? p => fits.get(p)! : undefined} /></div>
    <Court lineup={v.lineup} captainId={captain} aceId={ace} />
    {swaps.length > 0 && <div className="row swap"><span className="muted">Start {sub!.player.name} instead of</span>{swaps.map(l => <button key={l.slot} className="btn" disabled={busy} onClick={() => act({ type: 'swap', slot: l.slot })}>{l.player.name}</button>)}</div>}
    {report && <div className="split"><Section title="Team rating" aside={<span><b className="total">{outOf5(report.overall)}</b> <small>out of 5</small></span>}><Ratings report={report} you />{coach && <p className="fine near">Coach {coach.name}, <TeamText n={teamName(coach)} />. {coach.passive.description}</p>}</Section>
      <Section title="Active boosts"><ActiveList list={report.synergies} names={name} /></Section></div>}
    {report && <details className="fold"><summary>All bonuses</summary><Bonuses lines={report.bonuses} /></details>}
    {rivals.length > 0 && <details className="fold"><summary>Opponents ({rivals.length})</summary><p className="fine">{BUILT_HOW[run.mode]}</p>{rivals.map(r => <SquadLine key={r.id} t={r} aside={<small>{r.by && `${r.by}, `}{strength(r)}</small>}><Built t={r} built={r.built} mode={run.mode} bare /></SquadLine>)}</details>}
    <ActBar action={<button className="btn primary" disabled={busy || !ok} onClick={() => act({ type: 'lock', captainId: captain, aceId: ace, plan })}>Lock line-up</button>}><span className="muted">The gameplan can still change.</span></ActBar></Frame>;
}
const strength = (r: RivalView) => r.lineup.length === 7 && r.coachId && r.captainId && r.aceId && r.plan ? `${outOf5(teamStrength({ ...r, colors: ['#000000', '#ffffff'], owner: 'ai', coachId: r.coachId, captainId: r.captainId, aceId: r.aceId, plan: r.plan }))} out of 5` : `${r.lineup.length} of 7`;
export function Bonuses({ lines }: { lines: { source: string; label: string; skill: string; pct: number; scope: string }[] }) {
  const by = new Map<string, typeof lines>(); for (const l of lines) by.set(l.source + l.label, [...(by.get(l.source + l.label) ?? []), l]);
  return <ul className="rows bonuses">{[...by.values()].map(ls => { const f = ls[0]!, flat = ls.length === 7 && ls.every(l => l.pct === f.pct && l.scope === 'all');
    return <li key={f.source + f.label}><strong>{f.label}</strong><span>{flat ? `Everything ${pct(f.pct)}` : ls.map(l => `${SKILL[l.skill as keyof typeof SKILL]} ${pct(l.pct)} (${({ all: 'team', members: 'its players', captain: 'captain', ace: 'ace' } as Record<string, string>)[l.scope] ?? POS[l.scope as keyof typeof POS]?.toLowerCase()})`).join(', ')}</span></li>; })}</ul>;
}
