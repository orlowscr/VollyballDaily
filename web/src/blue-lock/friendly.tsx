/** Friendly match: the user builds both teams. The match is simulated here in the browser and never ranked. */
import { useEffect, useMemo, useState } from 'react';
import { simulate, type Match } from '../../../universes/blue-lock/engine.ts';
import { arrange, bestFormation, bestTactic, BY_ID, chemistry, COLORS, rate, slotsOf, TACTICS, worth, type Formation, type Player, type Side, type TacticId } from '../../../universes/blue-lock/rules.ts';
import { Dialog, Page, Section } from '../ui.tsx';
import { Browser, Chemistry, Compare, Formation5, Kit, PlayerDialog, PLAYERS, Setup, type Slots } from './parts.tsx';
import { Viewer } from './viewer.tsx';
interface Draft { name: string; color: string; formation: Formation; tactic: TacticId; ids: (string | null)[] }
const KEY = 'bl-friendly', blank = (i: number): Draft => ({ name: ['Team A', 'Team B'][i]!, color: COLORS[i]![0], formation: '2-1-2', tactic: 'balanced', ids: Array(5).fill(null) });
function load(): [Draft, Draft] { try { const x = JSON.parse(localStorage.getItem(KEY) ?? '') as Draft[]; if (x.length === 2 && new Set(x.flatMap(d => d.ids).filter(Boolean)).size === x.flatMap(d => d.ids).filter(Boolean).length) return x.map((d, i) => ({ ...blank(i), name: String(d.name).slice(0, 20), color: COLORS.some(c => c[0] === d.color) ? d.color : COLORS[i]![0], formation: slotsOf(d.formation) && d.formation, tactic: Object.hasOwn(TACTICS, d.tactic) ? d.tactic : 'balanced', ids: d.ids.slice(0, 5).map(id => id && BY_ID.has(id) ? id : null) })) as [Draft, Draft]; } catch { /* nothing saved, or not readable */ } return [blank(0), blank(1)]; }
const slotsFor = (d: Draft): Slots => d.ids.map(id => id ? BY_ID.get(id) : undefined), full = (d: Draft) => d.ids.every(Boolean);
export default function Friendly() {
  const [teams, setTeams] = useState(load), [pick, setPick] = useState<{ t: 0 | 1; i: number } | null>(null), [seen, setSeen] = useState<{ t: 0 | 1; i: number; p: Player } | null>(null), [game, setGame] = useState<{ m: Match; seed: string } | null>(null), [seed, setSeed] = useState('');
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(teams)); } catch { /* private window */ } }, [teams]);
  const change = (t: number, d: Partial<Draft>) => setTeams(x => x.map((y, i) => i === t ? { ...y, ...d } : y) as [Draft, Draft]), put = (t: 0 | 1, i: number, id: string | null) => change(t, { ids: teams[t].ids.map((x, k) => k === i ? id : x === id ? null : x) });
  const fill = (t: 0 | 1) => { const other = new Set(teams[1 - t]!.ids), have = slotsFor(teams[t]).filter((p): p is Player => !!p); while (have.length < 5) { const list = PLAYERS.filter(p => !other.has(p.id) && !have.includes(p)).map(p => ({ p, v: worth(p, have) + Math.random() * 14 })).sort((a, b) => b.v - a.v); have.push(list[0]!.p); } const b = bestFormation(have); change(t, { ids: b.players.map(p => p.id), formation: b.f, tactic: bestTactic(b.players) }); };
  const side = (t: 0 | 1): Side => ({ id: 'ab'[t]!, name: teams[t].name.trim() || ['Team A', 'Team B'][t]!, color: teams[t].color, players: slotsFor(teams[t]) as Player[], formation: teams[t].formation, tactic: teams[t].tactic });
  const ready = full(teams[0]) && full(teams[1]), same = teams[0].name.trim().toLowerCase() === teams[1].name.trim().toLowerCase(), start = (s: string) => { window.scrollTo(0, 0); setGame({ seed: s, m: simulate([side(0), side(1)], s, { knockout: true }) }); };
  const used = useMemo(() => [0, 1].map(t => new Set(teams[t]!.ids)), [teams]);
  if (game) return <Viewer key={game.seed} m={game.m} you={null} stage="Friendly match" seed={game.seed} back={<><button className="btn" onClick={() => setGame(null)}>Change teams</button><button className="btn" onClick={() => start(fresh())}>New match</button></>} />;
  const p = pick && teams[pick.t].ids[pick.i];
  return <Page wide title="Friendly match" intro="Build two teams of five. Nobody can play for both.">
    <div className="split builders">{([0, 1] as const).map(t => { const d = teams[t], list = slotsFor(d), five = list.filter((x): x is Player => !!x); return <section key={t} className="panel stack" aria-label={d.name}>
      <div className="two"><label>Team name<input value={d.name} maxLength={20} onChange={e => change(t, { name: e.target.value })} /></label><div className="stack tight"><span className="fine">Jersey</span><Kit name={`${d.name}, jersey color`} value={d.color} onChange={color => change(t, { color })} /></div></div>
      <Setup formation={d.formation} tactic={d.tactic} onTactic={tactic => change(t, { tactic })} onFormation={formation => change(t, { formation, ids: arrange(five, formation).map(x => x?.id ?? null) })} />
      <Formation5 slots={list} formation={d.formation} color={d.color} onSlot={i => { const x = list[i]; x ? setSeen({ t, i, p: x }) : setPick({ t, i }); }} />
      <div className="row"><strong className="grow">Overall {five.length ? rate({ players: five, formation: d.formation }).overall : '–'}</strong><button className="btn" disabled={full(d)} onClick={() => fill(t)}>Fill the rest</button><button className="btn quiet" disabled={!five.length} onClick={() => change(t, { ids: Array(5).fill(null) })}>Clear</button></div>
      <details className="fold"><summary>Chemistry ({chemistry(five).bonuses.length})</summary><Chemistry list={five} /></details></section>; })}</div>
    {ready && <Section title="Strengths"><Compare a={side(0)} b={side(1)} /></Section>}
    <div className="act-bar"><div className="grow"><label className="seed">Seed, optional<input value={seed} maxLength={24} onChange={e => setSeed(e.target.value)} /></label></div><button className="btn primary big" disabled={!ready || same} onClick={() => start(seed.trim() || fresh())}>{!ready ? 'Fill both teams' : same ? 'Names must differ' : 'Start match'}</button></div>
    {pick && <Dialog wide title={`${slotsOf(teams[pick.t].formation)[pick.i]} for ${teams[pick.t].name}`} onClose={() => setPick(null)}><Browser start={slotsOf(teams[pick.t].formation)[pick.i]} players={PLAYERS} team={slotsFor(teams[pick.t]).filter((x): x is Player => !!x)} note={x => used[1 - pick.t]!.has(x.id) ? `Plays for ${teams[1 - pick.t]!.name}` : x.id === p ? 'Already in this place' : used[pick.t]!.has(x.id) ? 'In your team, moves here' : undefined}
      action={x => used[1 - pick.t]!.has(x.id) ? <span className="bad">{x.name} plays for {teams[1 - pick.t]!.name}.</span> : <><span className="grow" /><button className="btn primary" onClick={() => { put(pick.t, pick.i, x.id); setPick(null); }}>Select {x.short}</button></>} /></Dialog>}
    {seen && <PlayerDialog p={seen.p} team={slotsFor(teams[seen.t]).filter((x): x is Player => !!x)} onClose={() => setSeen(null)}><div className="dialog-act"><button className="btn" onClick={() => { put(seen.t, seen.i, null); setSeen(null); }}>Remove</button><button className="btn primary" onClick={() => { setPick({ t: seen.t, i: seen.i }); setSeen(null); }}>Replace</button></div></PlayerDialog>}
  </Page>;
}
const fresh = () => Math.random().toString(36).slice(2, 10);
