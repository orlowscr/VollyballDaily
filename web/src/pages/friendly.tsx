/** Friendly match: the user builds both teams. The match is simulated here in the browser and never ranked. */
import { useEffect, useMemo, useState } from 'react';
import { bestPlan, finishTeam, pickPlayer } from '../../../shared/ai.ts';
import { db } from '../../../shared/db.ts';
import { simulateMatch } from '../../../shared/engine.ts';
import { makeRng } from '../../../shared/rng.ts';
import { addPlayer, slotPos, SLOTS } from '../../../shared/roster.ts';
import { activeSynergies, prepareTeam } from '../../../shared/synergy.ts';
import type { LineupPlayer, MatchResult, PlanId, Player, Slot, TeamSetup } from '../../../shared/types.ts';
import { Court, PlayerTable } from '../modes/shared.tsx';
import { fitter, PlanPicker } from '../run/lineup.tsx';
import { ActiveList, Choice, Dialog, outOf5, Page, PlayerDialog, POS, RATING, Section, teammatesIn, teamName, TeamText } from '../ui.tsx';
import { Viewer } from './match.tsx';

type T = 0 | 1;
interface Draft { name: string; coach: string; plan: PlanId; ids: Partial<Record<Slot, string>>; /** unset or gone from the team: chosen for the user */ captain?: string; ace?: string }
const KEY = 'friendly', NAMES = ['Team A', 'Team B'] as const, fresh = () => Math.random().toString(36).slice(2, 10);
const coaches = () => [...db.coaches.values()].sort((a, b) => teamName(a).localeCompare(teamName(b)));
const blank = (i: number): Draft => ({ name: NAMES[i]!, coach: coaches()[i]!.id, plan: 'balanced', ids: {} });
const fits = (s: Slot, p?: Player) => !!p && (s === 'SUB' || p.pos === slotPos(s));
/** What this browser kept, less anything that no longer makes sense. */
function load(): [Draft, Draft] {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? '') as Draft[], used = new Set<string>(); if (x.length !== 2) return [blank(0), blank(1)];
    const out = x.map((d, i): Draft => ({ ...blank(i), name: String(d.name).slice(0, 20), plan: db.plans.has(d.plan) ? d.plan : 'balanced', coach: db.coaches.has(d.coach) ? d.coach : blank(i).coach, captain: d.captain, ace: d.ace,
      ids: Object.fromEntries(SLOTS.flatMap(s => { const id = d.ids[s]; if (!id || used.has(id) || !fits(s, db.players.get(id))) return []; used.add(id); return [[s, id]]; })) }));
    if (out[0]!.coach !== out[1]!.coach) return out as [Draft, Draft];
  } catch { /* nothing saved, or not readable */ }
  return [blank(0), blank(1)];
}
const lineupOf = (d: Draft): LineupPlayer[] => SLOTS.flatMap(slot => { const player = db.players.get(d.ids[slot] ?? ''); return player ? [{ slot, player }] : []; });
/** A complete team as the engine wants it, or null while a place is open. */
function teamOf(d: Draft, t: T): TeamSetup | null {
  const lineup = lineupOf(d); if (lineup.length < 7) return null;
  const x = finishTeam({ id: 'ab'[t]!, name: d.name.trim() || NAMES[t], schoolId: db.coaches.get(d.coach)!.schoolId, coachId: d.coach, lineup, owner: 'community' }, makeRng('friendly'));
  return { ...x, plan: d.plan, captainId: lineup.some(l => l.player.id === d.captain) ? d.captain! : x.captainId, aceId: lineup.some(l => l.slot !== 'SUB' && l.player.id === d.ace) ? d.ace! : x.aceId };
}
export default function Friendly() {
  const [teams, setTeams] = useState(load), [pick, setPick] = useState<{ t: T; s: Slot } | null>(null), [seen, setSeen] = useState<{ t: T; s: Slot; p: Player; /** opened from the list, not yet on the team */ fresh?: boolean } | null>(null), [game, setGame] = useState<{ m: MatchResult; seed: string } | null>(null), [length, setLength] = useState<'3' | '5'>('3');
  useEffect(() => { document.title = 'Friendly match, Sixth Rotation'; }, [game]);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(teams)); } catch { /* private window */ } }, [teams]);
  /** Always works on the latest teams, so quick clicks can never put one player on both. */
  const edit = (t: T, f: (d: Draft, other: Draft) => Partial<Draft>) => setTeams(x => x.map((y, i) => i === t ? { ...y, ...f(y, x[1 - t]!) } : y) as [Draft, Draft]), change = (t: T, d: Partial<Draft>) => edit(t, () => d);
  const put = (t: T, s: Slot, id?: string) => edit(t, d => { const ids = { ...d.ids }; if (id) ids[s] = id; else delete ids[s]; return { ids }; });
  const fill = (t: T) => { const seed = fresh(); edit(t, (d, foe) => {
    const other = new Set(Object.values(foe.ids)), rng = makeRng(seed); let lineup = lineupOf(d);
    while (lineup.length < 7) lineup = addPlayer(lineup, pickPlayer([...db.players.values()].filter(p => !other.has(p.id) && !lineup.some(l => l.player.id === p.id)), lineup, [], d.coach, rng, 14));
    const ids = Object.fromEntries(lineup.map(l => [l.slot, l.player.id])) as Draft['ids']; return { ids, plan: bestPlan(teamOf({ ...d, ids }, t)!) };
  }); };
  const [a, b] = useMemo(() => [teamOf(teams[0], 0), teamOf(teams[1], 1)], [teams]), same = (teams[0].name.trim() || NAMES[0]).toLowerCase() === (teams[1].name.trim() || NAMES[1]).toLowerCase();
  const start = () => { if (!a || !b) return; const seed = fresh(); window.scrollTo(0, 0); setGame({ seed, m: simulateMatch(a, b, length === '5' ? 5 : 3, seed) }); };
  if (game) return <Viewer key={game.seed} m={game.m} stage="Friendly match" back={<><button className="btn" onClick={() => setGame(null)}>Change teams</button><button className="btn" onClick={start}>New match</button></>} />;
  const taken = (t: T) => new Map(([0, 1] as const).flatMap(i => Object.values(teams[i].ids).map(id => [id, i === t ? 'Already on this team' : `Plays for ${teams[i].name.trim() || NAMES[i]}`] as const)));
  const squad = (t: T) => lineupOf(teams[t]).map(l => l.player), who = (p: Player) => `${p.name}, ${p.pos}, ${teamName(p)}`, place = (s: Slot) => s === 'SUB' ? 'substitute' : POS[slotPos(s)!].toLowerCase();
  return <Page wide title="Friendly match" intro="Build two teams of seven. Nobody can play for both.">
    <div className="split builders">{([0, 1] as const).map(t => { const d = teams[t], line = lineupOf(d), full = t ? b : a, coach = db.coaches.get(d.coach)!, boosts = activeSynergies(line.map(l => l.player), d.coach), foe = teams[1 - t]!;
      return <section key={t} className="panel stack" aria-label={d.name || NAMES[t]}>
        <div className="two"><label>Team name<input value={d.name} maxLength={20} placeholder={NAMES[t]} onChange={e => change(t, { name: e.target.value })} autoComplete="off" /></label>
          <label>Coach<select value={d.coach} onChange={e => change(t, { coach: e.target.value })}>{coaches().map(c => <option key={c.id} value={c.id} disabled={c.id === foe.coach}>{c.name}, {teamName(c)}</option>)}</select><small>{coach.passive.description}</small></label></div>
        <Court lineup={line} captainId={full?.captainId} aceId={full?.aceId} onSlot={s => { const p = line.find(l => l.slot === s)?.player; if (p) setSeen({ t, s, p }); else setPick({ t, s }); }} />
        <div className="row"><strong className="grow">{full ? `Rating ${outOf5(prepareTeam(full).report.overall)} out of 5` : `${line.length} of 7 players`}</strong><button className="btn" disabled={!!full} onClick={() => fill(t)}>Fill the rest</button><button className="btn quiet" disabled={!line.length} onClick={() => change(t, { ids: {} })}>Clear</button></div>
        <PlanPicker value={d.plan} onChange={plan => change(t, { plan })} preferred={coach.preferred} fitOf={full ? fitter(full) : undefined} opponent={foe.plan} />
        {full && <div className="two"><label>Captain<select value={full.captainId} onChange={e => change(t, { captain: e.target.value })}>{line.map(l => <option key={l.slot} value={l.player.id}>{who(l.player)}</option>)}</select></label>
          <label>Ace<select value={full.aceId} onChange={e => change(t, { ace: e.target.value })}>{line.filter(l => l.slot !== 'SUB').map(l => <option key={l.slot} value={l.player.id}>{who(l.player)}</option>)}</select></label></div>}
        <details className="fold"><summary>Boosts ({boosts.length})</summary><ActiveList list={boosts} names={id => db.players.get(id)?.name ?? id} /></details></section>; })}</div>
    {a && b && <Strengths a={a} b={b} />}
    <div className="act-bar"><div className="grow"><Choice label="Match length" value={length} onChange={setLength} options={[{ id: '3', name: 'Best of 3' }, { id: '5', name: 'Best of 5' }]} /></div><button className="btn primary big" disabled={!a || !b || same} onClick={start}>{!a || !b ? 'Fill both teams' : same ? 'Names must differ' : 'Start match'}</button></div>
    {pick && !seen && <Dialog wide title={`Choose a ${place(pick.s)} for ${teams[pick.t].name || NAMES[pick.t]}`} onClose={() => setPick(null)}><PlayerTable simple players={[...db.players.values()].filter(p => fits(pick.s, p))} lineup={lineupOf(teams[pick.t])} coachId={teams[pick.t].coach} blocked={taken(pick.t)} onOpen={p => setSeen({ ...pick, p, fresh: true })} /></Dialog>}
    {seen && <PlayerDialog player={seen.p} teammates={teammatesIn(seen.p, squad(seen.t))} onClose={() => setSeen(null)}><div className="dialog-act">{seen.fresh ? taken(seen.t).has(seen.p.id) ? <span className="bad">{taken(seen.t).get(seen.p.id)}.</span> : <><span className="grow" /><button className="btn primary" onClick={() => { put(seen.t, seen.s, seen.p.id); setSeen(null); setPick(null); }}>Select {seen.p.name}</button></>
      : <><button className="btn" onClick={() => { put(seen.t, seen.s); setSeen(null); }}>Remove</button><button className="btn primary" onClick={() => { setPick({ t: seen.t, s: seen.s }); setSeen(null); }}>Replace</button></>}</div></PlayerDialog>}
  </Page>;
}
/** Both teams side by side, with every boost and the two gameplans counted in. */
function Strengths({ a, b }: { a: TeamSetup; b: TeamSetup }) {
  const x = prepareTeam(a, b.plan).report, y = prepareTeam(b, a.plan).report, rows: [string, number, number][] = [['Team rating', x.overall, y.overall], ...(Object.keys(RATING) as (keyof typeof RATING)[]).map((k): [string, number, number] => [RATING[k], x.ratings[k], y.ratings[k]])];
  return <Section title="Strengths, out of 5"><table className="compare"><thead><tr><th scope="col"><TeamText n={a.name} /></th><th scope="col"><span className="sr">Measure</span></th><th scope="col"><TeamText n={b.name} /></th></tr></thead><tbody>{rows.map(([n, m, k]) => { const p = outOf5(m), q = outOf5(k); return <tr key={n}><td className={p > q ? 'up' : ''}>{p}</td><th scope="row">{n}</th><td className={q > p ? 'up' : ''}>{q}</td></tr>; })}</tbody></table></Section>;
}
