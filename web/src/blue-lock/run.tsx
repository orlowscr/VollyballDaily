/** A Blue Lock run from the first choice to the final. The server decides everything; this shows it and sends the user's choices. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Action, ActionResponse, ModeId, RunView } from '../../../universes/blue-lock/api.ts';
import { fixtureOf, inPlayoffs, PLACE, STAGE, table, through, type Cup, type Fix } from '../../../universes/blue-lock/cup.ts';
import { build, CFG, openTakes, USER, type Entry, type View } from '../../../universes/blue-lock/modes.ts';
import { arrange, ATTR_NAME, ATTRS, BY_ID, chemistry, COLORS, fit, GROUP, groupName, nationality, NATIONS, overall, POS_NAME, POSITIONS, rate, slotsOf, TACTICS, type Formation, type Player, type Pos, type TacticId } from '../../../universes/blue-lock/rules.ts';
import { picks } from '../../../shared/board.ts';
import { DreamBoard, Rerolls, type Option } from '../dreamboard.tsx';
import { ApiError, get, message, post } from '../api.ts';
import { Bracket, fillRounds, type BracketRound, type BracketSide } from '../bracket.tsx';
import { DraftRoom, RoomTeamList, type RoomPick } from '../draftroom.tsx';
import { BodyRows, BodyTakes } from '../modes/body.tsx';
import { bodyOf } from '../../../universes/blue-lock/body.ts';
import { ActBar, callPace, Climb, Frame, LimitBid, Reel } from '../modes/shared.tsx';
import { Wheel } from '../modes/spin.tsx';
import { Link, navigate } from '../router.tsx';
import { bodyLine, Choice, Dialog, Empty, Failure, Loading, Note, plural, reducedMotion, Reveal, Section, setTeamColors, TeamText, wait, You } from '../ui.tsx';
import { Attrs, Browser, byIds, Chemistry, Club, Compare, Face, Five, Formation5, Kit, MODE, Name, PlayerDialog, readable, Setup, SHORT, useTitle } from './parts.tsx';
import { CupStats, CupTeam } from './stats.tsx';

interface Api { run: RunView; v: View; busy: boolean; act: (a: Action) => Promise<ActionResponse | null>; send: (a: Action) => Promise<ActionResponse | null>; commit: (r: RunView) => void }
const STEPS: Record<ModeId, [string, string[]][]> = {
  draft: [['Name', ['setup']], ['Draft', ['draft']], ['Team', ['lineup']], ['Tournament', ['cup']], ['Result', ['done']]], auction: [['Name', ['setup']], ['Auction', ['auction', 'sign']], ['Team', ['lineup']], ['Tournament', ['cup']], ['Result', ['done']]],
  spin: [['Name', ['setup']], ['Spins', ['pull', 'wheel']], ['Team', ['lineup']], ['Tournament', ['cup']], ['Result', ['done']]], create: [['Player', ['hero']], ['Attributes', ['body', 'take']], ['Club', ['offer']], ['Team', ['lineup']], ['Tournament', ['cup']], ['Result', ['done']]],
  dream: [['Name', ['setup']], ['Players', ['pick']], ['Team', ['lineup']], ['Tournament', ['cup']], ['Result', ['done']]],
};
const entries = (v: View) => [v.me, ...v.rivals], entry = (v: View, id: string) => entries(v).find(e => e.id === id)!;
const squad = (v: View, e: Entry) => e.ids.map(id => BY_ID.get(id) ?? entries(v).find(x => x.hero?.id === id)?.hero).filter((p): p is Player => !!p);
const named = (v: View) => !['setup', 'hero', 'body', 'take', 'offer'].includes(v.step);
export default function Run({ id }: { id: string }) {
  const [run, setRun] = useState<RunView | null>(null), [fail, setFail] = useState<unknown>(null), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [leaving, setLeaving] = useState(false), lock = useRef(false), live = useRef(true), rev = useRef(0), base = `/u/blue-lock/runs/${id}`;
  const reload = useCallback(async () => { try { const r = await get<RunView>(base); if (live.current) { rev.current = r.rev; setRun(r); setFail(null); } } catch (e) { if (live.current) setFail(e); } }, [base]);
  useEffect(() => { live.current = true; void reload(); return () => { live.current = false; }; }, [reload]);
  const commit = useCallback((r: RunView) => { if (live.current) setRun(r); }, []);
  const send = useCallback(async (a: Action) => {
    if (lock.current) return null; lock.current = true; setBusy(true); setError(null);
    try { const r = await post<ActionResponse>(base + '/action', { ...a, rev: rev.current }); rev.current = r.run.rev; return r; }
    catch (e) { if (live.current) { setError(e instanceof ApiError && e.status === 409 ? 'This run had already moved on, perhaps in another tab. The latest state is shown now.' : message(e)); if (e instanceof ApiError && e.status === 409) void reload(); } return null; }
    finally { lock.current = false; if (live.current) setBusy(false); }
  }, [base, reload]);
  const act = useCallback(async (a: Action) => { const r = await send(a); if (r) commit(r.run); return r; }, [send, commit]); useTitle(run ? `${MODE[run.view.mode].name} run` : 'Run');
  if (!run) return <div className="page">{fail ? fail instanceof ApiError && [401, 403, 404].includes(fail.status) ? <Empty action={<Link className="btn primary" to="/">Choose a mode</Link>}>{fail.status === 404 ? 'This run does not exist, or it belongs to someone else.' : fail.message}</Empty> : <Failure what="this run" error={fail} retry={reload} /> : <Loading what="your run" />}</div>;
  const v = run.view, api: Api = { run, v, busy, act, send, commit }, steps = STEPS[v.mode], at = steps.findIndex(s => s[1].includes(v.step)); setTeamColors(entries(v).filter(e => !e.group).map(e => [e.name, readable(e.color)] as const));
  const Step = { setup: Naming, draft: Draft, auction: Auction, sign: Sign, pull: Spin, wheel: Spin, hero: Hero, body: HeroBody, take: Lab, offer: Offers, pick: Dream, lineup: Lineup, cup: Tour, done: Result }[v.step];
  return <div className="run"><header className="run-head"><h1>{MODE[v.mode].name}</h1><p className="fine">{run.ranked ? 'Ranked run' : 'Extra run, not ranked'}{v.step !== 'done' && <button className="btn quiet" onClick={() => setLeaving(true)}>End run</button>}</p>
      {named(v) && <p className="run-you"><You /> <strong><Club name={v.me.name} color={v.me.color} /></strong></p>}<ol className="run-steps">{steps.map(([n], i) => <li key={n} className={i < at ? 'past' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}><span>{n}</span></li>)}</ol></header>
    {error && <div><Note error={error} /></div>}<Step {...api} />
    {leaving && <Dialog title="End this run?" onClose={() => setLeaving(false)}><p>{run.ranked ? 'This is your ranked run for today. Ending it now scores nothing.' : 'You can start another at any time.'} If you just leave, the run is saved.</p><div className="row"><button className="btn primary" onClick={() => setLeaving(false)}>Keep playing</button><button className="btn" disabled={busy} onClick={async () => { if (await act({ type: 'abandon' })) navigate('/'); }}>End run</button></div></Dialog>}
  </div>;
}
/* ---------- building ---------- */
function Naming({ act, busy }: Api) {
  const [name, setName] = useState(''), [color, setColor] = useState<string>(COLORS[0][0]);
  return <Frame title="Name your team" help="The jersey color marks your players on the pitch."><form className="form" onSubmit={e => { e.preventDefault(); void act({ type: 'setup', name: name.trim(), color }); }}><label>Team name<input required minLength={2} maxLength={20} value={name} onChange={e => setName(e.target.value)} autoComplete="off" /></label><div className="stack tight"><span className="label">Jersey</span><Kit name="Jersey color" value={color} onChange={setColor} /></div><button className="btn primary" disabled={busy}>Continue</button></form></Frame>;
}
/** Your five so far, and what they do for each other. */
function Mine({ v, prices }: { v: View; prices?: boolean }) {
  const [open, setOpen] = useState<Player | null>(null), list = squad(v, v.me);
  return <><h2><Club name={v.me.name} color={v.me.color} you /></h2><p className="fine near">{list.length} of 5{list.length > 0 && `, team overall ${rate({ players: list, formation: '2-1-2' }).overall}`}</p><ul className="rows seven">{Array.from({ length: 5 }, (_, i) => { const p = list[i]; return <li key={i}><span className="label">{p?.pos ?? '–'}</span>{p ? <button type="button" onClick={() => setOpen(p)}><Name p={p} /><b>{prices ? v.me.prices?.[p.id] : overall(p)}</b></button> : <span className="muted">Open</span>}</li>; })}</ul><h3>Chemistry</h3><Chemistry list={list} />{open && <PlayerDialog p={open} team={list} onClose={() => setOpen(null)} />}</>;
}
/** One Dream Team option as this game shows a player. */
export function dreamOption(id: string, slot: Pos, team: Player[]): Option | undefined {
  const x = BY_ID.get(id); return x && { name: x.name, face: <Face p={x} size={40} />, title: <Name p={x} />, total: overall(x), stats: <Attrs p={x} />, star: overall(x) >= 90, note: fit(x, slot) === 1 ? gain(team, x) : `${fit(x, slot) > .9 ? 'Second role' : 'Out of place'} here. ${gain(team, x)}` };
}
/** What a player would add, in one line. */
export function gain(team: Player[], p: Player): string {
  const now = new Set(chemistry(team).bonuses.map(b => b.name)), add = chemistry([...team, p]).bonuses.filter(b => !now.has(b.name)).map(b => b.name); return add.length ? `Adds: ${add.join(', ')}` : 'No new chemistry with this team';
}
const wants = (team: Player[], p: Player) => { const open = slotsOf('2-1-2').filter((_, i) => !arrange(team, '2-1-2')[i]); return open.some(x => fit(p, x) > .9) ? `${POS_NAME[p.pos]}. ` : `${POS_NAME[p.pos]}, a role you already have. `; };
function Draft({ v, act, busy }: Api) {
  const [seen, setSeen] = useState<Player | null>(null), list = squad(v, v.me), pool = useMemo(() => byIds(v.pool ?? []), [v.pool]);
  const picks = useMemo(() => v.picks!.map((k): RoomPick => { const p = BY_ID.get(k.id)!; return { overall: k.n, teamId: k.team, id: p.id, name: p.name, code: p.pos, from: groupName(p), face: size => <Face p={p} size={size} />, stats: <div className="hero-stats"><Attrs p={p} /><span className="stats one"><span><i>OVR</i><b className="hi">{overall(p)}</b></span></span></div> }; }), [v.picks]);
  return <DraftRoom picks={picks} order={v.order!} rounds={5} userId={USER} team={id => ({ name: entry(v, id).name, short: entry(v, id).name })}
    head={<div className="room-you"><span className="label">Your team</span><strong><Club name={v.me.name} color={v.me.color} /></strong></div>}
    side={<><RoomTeamList count={`${list.length} / 5`} slots={arrange(list, '2-1-2').map((p, i) => { const pos = slotsOf('2-1-2')[i]!; return { key: String(i), code: p?.pos ?? pos, label: POS_NAME[pos], player: p && { name: p.name, from: groupName(p), face: <Face p={p} size={36} />, onOpen: () => setSeen(p) } }; })} /><section className="room-panel"><h2 className="label">Chemistry</h2><Chemistry list={list} /></section></>}
    browse={ready => <Browser simple players={pool} team={list} action={(p, close) => <><span className="muted grow">{ready ? wants(list, p) + gain(list, p) : 'Other teams are still picking.'}</span><button className="btn primary" disabled={busy || !ready} onClick={async () => { if (await act({ type: 'pick', id: p.id })) close(); }}>Draft {p.short}</button></>} />}>{seen && <PlayerDialog p={seen} team={list} onClose={() => setSeen(null)} />}</DraftRoom>;
}
export const hints = (p: Player) => [POS_NAME[p.pos], <TeamText n={groupName(p)} />];
export function Lot({ p }: { p: Player }) { return <div className="panel lot"><div className="lot-head"><Face p={p} size={72} /><div><h3>{p.name}</h3><p className="muted">{POS_NAME[p.pos]}, <TeamText n={groupName(p)} />, {nationality(p)}</p></div><span className="total">{overall(p)}</span></div><Attrs p={p} big /><p className="fine">{p.style}</p></div>; }
function Auction({ v, send, commit, busy: sending }: Api) {
  const [call, setCall] = useState<{ price: number; leader?: string; over?: boolean } | null>(null), [top, setTop] = useState<{ id: string; amount: number } | null>(null), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const go = async (a: { type: 'bid' | 'pass' } | { type: 'limit'; amount: number }) => {
    if (call) return; setTop(a.type === 'limit' ? { id: v.lot!.id, amount: a.amount } : null); const r = await send(a); if (!r) return setTop(null); const x = r.run.view.last;
    if (x && !reducedMotion()) {
      const pace = callPace(x.calls.length); for (const c of x.calls) { if (!live.current) return; setCall({ price: c.amount, leader: c.team }); await wait(pace); }
      if (x.team !== undefined && live.current) { setCall({ price: x.price!, leader: x.team ?? undefined, over: true }); await wait(x.team === USER ? 1200 : 700); }
    }
    if (live.current) { setCall(null); commit(r.run); }
  };
  const busy = sending || !!call, lot = call ? { id: v.lot!.id, price: call.price, leader: call.leader } : v.lot!, passed = !call && top?.id === lot.id && lot.price >= top.amount ? top.amount : undefined;
  const p = BY_ID.get(lot.id)!, list = squad(v, v.me), next = v.lot!.price ? v.lot!.price + CFG.auction.step : 1, max = v.me.money! - (4 - v.me.ids.length), last = v.sold!.at(-1), leader = lot.leader && entry(v, lot.leader);
  return <Frame title={`Lot ${v.sold!.length + 1}`} help={`You have ${v.me.money} credits for ${plural(5 - list.length, 'more player')}.`} side={<><h2>Budgets</h2><ul className="rows budgets">{entries(v).map(e => <li key={e.id} className={(lot.leader === e.id ? 'high' : '') + (e.id === USER ? ' mine' : '')}><span><Club name={e.name} color={e.color} you={e.id === USER} /></span><small>{e.ids.length} of 5</small><b>{e.money}</b></li>)}</ul><Mine v={v} prices /></>}>
    <Reveal key={p.id} at={600} hints={hints(p)} star={overall(p) >= 90}><Lot p={p} /></Reveal><div className="bid"><p className="fine">{gain(list, p)}</p><p className="price" aria-live="polite"><span className="label">{call?.over ? 'Final price' : 'Current bid'}</span><b key={lot.price} className="tick">{lot.price || (call?.over ? '–' : 'From 1')}</b><span className={lot.leader === USER ? 'you' : 'muted'}>{call?.over ? !leader ? 'Not sold' : lot.leader === USER ? `You win ${p.name}` : <>Sold to <Club name={leader.name} color={leader.color} /></> : lot.leader === USER ? 'You' : leader ? <Club name={leader.name} color={leader.color} /> : 'No bid yet'}</span></p>{call && top && <Climb price={lot.price} limit={top.amount} />}{!call && (v.log?.length ?? 0) > 1 && <p className="fine">{v.log!.slice(-4).map(l => `${l.team === USER ? 'You' : entry(v, l.team).name} ${l.amount}`).join(', ')}</p>}
      <div className="bid-main"><button className="btn primary big" disabled={busy || next > max} onClick={() => go({ type: 'bid' })}>Bid {next}</button><button className="btn big" disabled={busy} onClick={() => go({ type: 'pass' })}>Pass</button></div>{next > max ? <p className="fine">You must keep one credit for each place you still have to fill.</p> : <LimitBid key={lot.id} min={next} max={max} busy={busy} passed={passed} onBid={amount => void go({ type: 'limit', amount })} />}</div>
    {last && <p className="fine more" role="status">Last lot: {BY_ID.get(last.id)!.name}, {last.team ? <>{last.team === USER ? 'you' : <Club name={entry(v, last.team).name} color={entry(v, last.team).color} />} for {last.price}</> : 'not sold'}.</p>}
    <details className="fold"><summary>Sold ({v.sold!.filter(s => s.team).length})</summary><ul className="rows sold">{[...v.sold!].reverse().filter(s => s.team).map(s => <li key={s.id}><Name p={BY_ID.get(s.id)!} /><span><Club name={entry(v, s.team!).name} color={entry(v, s.team!).color} you={s.team === USER} /></span><b>{s.price}</b></li>)}</ul></details></Frame>;
}
function Sign({ v, act, busy }: Api) { const list = squad(v, v.me); return <Frame title="Fill your team" help="The other teams are complete. Sign anyone who is left for one credit." side={<Mine v={v} prices />}><Browser players={byIds(v.pool ?? [])} team={list} action={(p, close) => <><span className="muted grow">{gain(list, p)}</span><button className="btn primary" disabled={busy} onClick={async () => { if (await act({ type: 'sign', id: p.id })) close(); }}>Sign {p.short}</button></>} /></Frame>; }
export const Got = ({ p, note }: { p: Player; note?: ReactNode }) => <div className="got panel stack"><div className="lot-head"><Face p={p} size={72} /><div><h3>{p.name}</h3><p className="muted">{POS_NAME[p.pos]}, <TeamText n={groupName(p)} />, {nationality(p)}</p></div><span className="total">{overall(p)}</span></div><Attrs p={p} />{note && <p className="fine">{note}</p>}</div>;
function Spin({ v, send, commit, busy }: Api) {
  const [anim, setAnim] = useState<{ kind: 'reel' | 'wheel'; run: RunView } | null>(null), [won, setWon] = useState<Player | null>(null), go = async (type: 'pull' | 'spin') => { const r = await send({ type }); if (!r) return; if (type === 'pull') setWon(null); setAnim({ kind: type === 'pull' ? 'reel' : 'wheel', run: r.run }); };
  const land = () => { if (!anim) return; if (anim.kind === 'wheel') setWon(BY_ID.get(anim.run.view.landed!)!); setAnim(null); commit(anim.run); }, wheel = useMemo(() => byIds(v.wheel ?? []), [v.wheel]), left = 5 - v.me.ids.length, list = squad(v, v.me);
  return <Frame title={v.step === 'wheel' ? GROUP.get(v.pulled!.group)!.name : won && !anim ? `${won.name} joins you` : anim ? 'Pulling a club' : 'Pull a club'} help={v.step === 'wheel' ? `${plural(wheel.length, 'name')}, all equally likely.` : `${plural(left, 'player')} to go.`} side={<Mine v={v} />}>
    {v.step === 'pull' ? <>{anim ? <Reel items={anim.run.view.pulled!.reel} label="Clubs sliding past" onDone={land} render={id => <strong><TeamText n={GROUP.get(id)?.name} /></strong>} /> : won ? <Got p={won} note={gain(list.filter(p => p !== won), won)} /> : <div className="reel still"><span className="muted">Seven clubs, then a wheel of their players</span></div>}<div className="row more"><button className="btn primary big" disabled={busy || !!anim} onClick={() => go('pull')}>{won ? 'Pull the next club' : 'Pull a club'}</button></div></>
      : <><Wheel items={wheel} name={p => p.name} tag={p => p.pos} target={anim?.run.view.landed ?? null} onDone={land} /><div className="row more center"><button className="btn primary big" disabled={busy || !!anim} onClick={() => go('spin')}>Spin</button></div></>}</Frame>;
}
const HELP: Record<Pos, string> = { FWD: 'Shoot and Offense matter most, or Dribble, Speed and Offense. The better set counts.', MID: 'Pass, Offense and Dribble matter most.', DEF: 'Defense, Speed and Pass matter most.' };
function Hero({ act, busy }: Api) {
  const [name, setName] = useState(''), [nation, setNation] = useState('Japan'), [pos, setPos] = useState<Pos>('FWD');
  return <Frame title="Create your player"><form className="form" onSubmit={e => { e.preventDefault(); void act({ type: 'hero', name: name.trim(), nationality: nation, pos }); }}><label>Name<input required minLength={2} maxLength={24} value={name} onChange={e => setName(e.target.value)} autoComplete="off" /></label><label>Nationality<select value={nation} onChange={e => setNation(e.target.value)}>{NATIONS.filter(n => n !== 'Unconfirmed').map(n => <option key={n}>{n}</option>)}</select></label>
    <div className="stack tight"><span className="label">Position</span><Choice label="Position" value={pos} onChange={setPos} options={POSITIONS.map(p => ({ id: p, name: POS_NAME[p] }))} /><p className="fine">{HELP[pos]}</p></div><button className="btn primary" disabled={busy}>Start</button></form></Frame>;
}
/** Runs from when height and weight had a spin of their own go on from here. */
function HeroBody({ v, act, busy }: Api) { return <Frame title="Spin for your first pick"><div className="reel still tall"><span className="muted">{v.hero!.name}: land on a character, take one thing from him</span></div><div className="row more"><button className="btn primary big" disabled={busy} onClick={() => act({ type: 'confirm' })}>Spin</button></div></Frame>; }
function Lab({ v, act, busy }: Api) {
  const h = v.hero!, p = BY_ID.get(v.from!)!, open = openTakes(h), total = h.body ? 6 : 8, n = total - open.length + 1, first = !h.taken.length && v.rerolls === CFG.create.rerolls, [seen, setSeen] = useState(first ? undefined : v.from), rolling = !!h.reel && seen !== v.from;
  return <Frame title={rolling ? 'Spinning' : 'Take one'} help={rolling ? 'Who will it be?' : `Spin ${n} of ${total}. ${HELP[h.pos]} Height and weight do not change his ratings.`} side={<><h2>{h.name} <You /></h2><p className="muted">{POS_NAME[h.pos]}, {h.nationality}</p><ul className="rows took">{ATTRS.map(k => { const t = h.taken.find(x => x.attr === k); return <li key={k}><span className="label">{SHORT[k]}</span><b>{t?.value ?? '–'}</b><span className={t ? '' : 'muted'}>{t ? BY_ID.get(t.from)!.name : 'Open'}</span></li>; })}<BodyRows about body={h.body} got={k => h.taken.find(x => x.attr === k)} who={id => BY_ID.get(id)!.name} /></ul></>}>
    {rolling ? <Reel items={h.reel!} ms={2000} label="Characters sliding past" onDone={() => setSeen(v.from)} render={id => { const x = BY_ID.get(id)!; return <><Face p={x} size={64} /><Name p={x} /></>; }} />
      : <><div className="panel landed"><div className="lot-head"><Face p={p} size={72} /><div><h3>{p.name}</h3><p className="muted">{POS_NAME[p.pos]}, <TeamText n={groupName(p)} />, {nationality(p)}</p></div><span className="total">{overall(p)}</span></div><div className="takes">{ATTRS.map(k => { const have = h.taken.find(t => t.attr === k); return <button key={k} type="button" disabled={busy || !!have} onClick={() => act({ type: 'take', attr: k })} aria-label={`${ATTR_NAME[k]} ${p.attr[k]}${have ? `, you have ${have.value}` : ''}`}><i>{SHORT[k]}</i><b>{p.attr[k]}</b><small>{have ? `Have ${have.value}` : 'Take'}</small></button>; })}<BodyTakes body={bodyOf(p.id)} open={open} busy={busy} onTake={attr => act({ type: 'take', attr })} /></div></div>
          {open.includes('weight') && bodyOf(p.id) && <p className="fine near">No weights are listed for Blue Lock, so they are worked out from the height.</p>}
          <div className="row more center"><button className="btn" disabled={busy || !v.rerolls} onClick={() => act({ type: 'reroll' })}>Reroll ({v.rerolls} left)</button></div></>}</Frame>;
}
function Offers({ v, act, busy }: Api) {
  const [sel, setSel] = useState<string | null>(null), hero = v.me.hero ?? build(v.hero!, USER);
  return <Frame title="Choose a club" help={`Three clubs want ${hero.name}. Every club is a new random mix of characters.`} side={<><h2>Your player <You /></h2><Got p={hero} />{hero.body && <p className="muted">{bodyLine(hero.body)}</p>}</>}><div className="stack tight">{v.offers!.map(g => { const c = GROUP.get(g)!, mates = byIds(v.squads?.[g] ?? []); return <button key={g} type="button" className={'choice-card' + (sel === g ? ' on' : '')} aria-pressed={sel === g} onClick={() => setSel(g)}><span className="offer-top"><strong><TeamText n={c.name} /></strong><span>{rate({ players: arrange([hero, ...mates], '2-1-2') as Player[], formation: '2-1-2' }).overall} <small>overall</small></span></span><span className="mates">{mates.map(p => <span key={p.id}><Name p={p} /><b>{overall(p)}</b></span>)}</span></button>; })}</div>
    <ActBar action={<button className="btn primary" disabled={busy || !sel} onClick={() => sel && act({ type: 'offer', group: sel })}>{sel ? `Join ${GROUP.get(sel)!.name}` : 'Join'}</button>}><span className="muted">{sel ? 'Signing is final' : 'Choose an offer'}</span></ActBar></Frame>;
}
function Dream({ v, act, busy }: Api) {
  const list = squad(v, v.me), board = v.board ?? [], [open, setOpen] = useState<string | null>(null), p = open ? BY_ID.get(open) : undefined, n = picks(board).length;
  return <Frame title="Choose your five" help="One player for each place. A reroll swaps only that player." wide>
    <DreamBoard board={board} label={s => POS_NAME[s as Pos]} option={(id, x) => dreamOption(id, x.slot as Pos, list.filter(q => q.id !== x.pick))} left={v.rerolls ?? 0} busy={busy} onPick={id => act({ type: 'pick', id })} onReroll={id => act({ type: 'reroll', id })} onOpen={setOpen} />
    <div className="squad-h"><Mine v={v} /></div>
    <ActBar action={<button className="btn primary" disabled={busy || n < board.length} onClick={() => act({ type: 'confirm' })}>Confirm team</button>}><Rerolls left={v.rerolls ?? 0} chosen={n} of={board.length} /></ActBar>
    {p && <PlayerDialog p={p} team={list} onClose={() => setOpen(null)} />}</Frame>;
}
/* ---------- team, tournament, result ---------- */
/** Places, formation and tactic. Tap two players to swap them. */
export function Board({ v, onChange }: { v: View; onChange: (t: { ids: string[]; formation: Formation; tactic: TacticId }) => void }) {
  const [ids, setIds] = useState(v.me.ids), [formation, setFormation] = useState(v.me.formation!), [tactic, setTactic] = useState(v.me.tactic!), [sel, setSel] = useState<number | null>(null), list = ids.map(id => squad(v, v.me).find(p => p.id === id)!), r = rate({ players: list, formation });
  useEffect(() => onChange({ ids, formation, tactic }), [ids, formation, tactic]);
  const tap = (i: number) => { if (sel === null) return setSel(i); if (sel !== i) setIds(x => x.map((y, k) => k === i ? x[sel]! : k === sel ? x[i]! : y)); setSel(null); };
  return <div className="split board5"><div><Formation5 slots={list} formation={formation} color={v.me.color} selected={sel} onSlot={tap} you /><p className="fine court-note">{sel === null ? 'Tap two players to swap them.' : `Swap ${list[sel]!.short} with whom?`}</p></div>
    <div className="stack"><p><span className="label">Team overall</span> <b className="total">{r.overall}</b></p><Setup formation={formation} tactic={tactic} onTactic={setTactic} onFormation={f => { setFormation(f); setIds(arrange(list, f).map(p => p!.id)); setSel(null); }} /><div><h3 className="near">Chemistry</h3><Chemistry list={list} /></div></div></div>;
}
type Team = Parameters<Parameters<typeof Board>[0]['onChange']>[0];
function Lineup({ v, act, busy }: Api) { const [team, setTeam] = useState<Team | null>(null); return <Frame title="Set your team" help="You can change it again before every match."><Board v={v} onChange={setTeam} /><ActBar action={<button className="btn primary big" disabled={busy || !team} onClick={() => team && act({ type: 'team', ...team })}>Start the tournament</button>} /></Frame>; }
const side = (c: Cup, id: string) => c.teams.find(t => t.id === id)!, TeamName = ({ c, id }: { c: Cup; id: string }) => <Club name={side(c, id).name} color={side(c, id).color} you={id === USER} />;
function Tour({ v, act, busy }: Api) {
  const c = v.cup!, f = fixtureOf(c, USER), me = side(c, USER), foe = f && side(c, f.a === USER ? f.b : f.a), [edit, setEdit] = useState(false), [team, setTeam] = useState<Team | null>(null), on = inPlayoffs(c), [open, setOpen] = useState<Player | null>(null);
  const play = async () => { const r = await act({ type: 'play' }); if (r?.matchId) navigate(`/match/${r.matchId}`); };
  return <Frame title={STAGE[c.stage]} help={on ? 'Lose and you are out.' : `Match day ${c.round + 1}. The top ${through(c)} go through${c.groups.length > 1 ? ' from each group' : ''}.`}>
    <div className="panel next">{foe ? <><div className="versus"><div><strong><TeamName c={c} id={USER} /></strong><b>{rate(me).overall}</b></div><span className="muted">against</span><div><strong><TeamName c={c} id={foe.id} /></strong><b>{rate(foe).overall}</b></div></div><p className="fine">You play {TACTICS[me.tactic].name.toLowerCase()} in a {me.formation}. They play {TACTICS[foe.tactic].name.toLowerCase()} in a {foe.formation}.</p></> : <p className="muted">You have this round off.</p>}
      <button className="btn primary big" disabled={busy} onClick={play}>{busy ? 'Playing' : 'Play match'}</button><button className="btn" onClick={() => setEdit(true)}>Change team</button>
      <div className="skip-row"><button className="btn" disabled={busy} onClick={() => act({ type: 'skip', to: on ? 'end' : 'playoffs' })}>{on ? 'Sim playoffs' : 'Skip to playoffs'}</button><span className="fine">{on ? 'Plays the rest and shows the result.' : 'Plays your qualifying matches for you.'}</span></div></div>
    <Stages c={c} />{foe && <Section title={<>Next: <TeamName c={c} id={foe.id} /></>}><Compare a={me} b={foe} youA /><Five side={foe} onOpen={setOpen} /></Section>}
    {edit && <Dialog wide title="Change your team" onClose={() => setEdit(false)}><Board v={v} onChange={setTeam} /><div className="dialog-act"><span className="grow" /><button className="btn primary" disabled={busy || !team} onClick={async () => { if (team && await act({ type: 'team', ...team })) setEdit(false); }}>Save</button></div></Dialog>}{open && <PlayerDialog p={open} team={foe?.players} onClose={() => setOpen(null)} />}</Frame>;
}
/** Bracket and tables, then the stats and every team. Stats come before the tables once it is over. */
export function Stages({ c }: { c: Cup }) {
  const [team, setTeam] = useState<string | null>(null), stats = <CupStats c={c} onTeam={setTeam} />;
  const champ = Object.keys(c.places).find(k => c.places[k] === 'champion'), note = (f: Fix) => f.decided ? 'Decided on shots' : f.extra ? 'After extra time' : undefined;
  const round = (stage: 'semi' | 'final', name: string): BracketRound => ({ name, games: c.fixtures.filter(f => f.stage === stage).map(f => ({ key: f.id, note: note(f), now: !f.score, watch: f.matchId && `/match/${f.matchId}`, sides: [f.a, f.b].map((id, i): BracketSide => ({ name: <Club name={side(c, id).name} color={side(c, id).color} />, score: f.score?.[i], won: f.win === id, you: id === USER })) as [BracketSide, BracketSide] })) });
  const mine = [...c.groups.keys()].sort((a, b) => Number(c.groups[b]!.includes(USER)) - Number(c.groups[a]!.includes(USER))), n = through(c);
  const standings = (g: number) => <table key={g} className="standings"><caption>{c.groups.length > 1 && `Group ${'AB'[g]}. `}Top {n} go through.</caption><thead><tr><th scope="col">Team</th><th scope="col" className="num">W</th><th scope="col" className="num">D</th><th scope="col" className="num">L</th><th scope="col" className="num">Goals</th><th scope="col" className="num">Pts</th></tr></thead><tbody>{table(c, g).map((r, i) => <tr key={r.id} className={(r.id === USER ? 'me' : '') + (i === n - 1 ? ' cut' : '')}><th scope="row"><button type="button" className="team-open" onClick={() => setTeam(r.id)}><TeamName c={c} id={r.id} /></button></th><td className="num">{r.w}</td><td className="num">{r.d}</td><td className="num">{r.l}</td><td className="num">{r.gf}–{r.ga}</td><td className="num"><b>{r.pts}</b></td></tr>)}</tbody></table>;
  const played = c.fixtures.filter(f => f.group !== undefined && f.score);
  return <><Section title="Playoff bracket"><Bracket rounds={fillRounds([round('semi', 'Semi-finals'), round('final', 'Final')], ['Semi-finals', 'Final'])} champion={champ && <TeamName c={c} id={champ} />} /></Section>{c.done && stats}
    <Section title={c.groups.length > 1 ? 'Groups' : 'League table'}><div className={c.groups.length > 1 ? 'split' : ''}>{mine.map(standings)}</div>{played.length > 0 && <details className="fold"><summary>Results ({played.length})</summary><div className="games">{[...played].reverse().map(f => <div className={'game' + ([f.a, f.b].includes(USER) ? ' mine' : '')} key={f.id}>{[f.a, f.b].map((id, i) => <p key={id} className={f.win === id ? 'won' : ''}><TeamName c={c} id={id} /><b>{f.score![i]}</b></p>)}<div className="row"><small>Match day {f.round + 1}</small>{f.matchId && <Link to={`/match/${f.matchId}`}>Watch</Link>}</div></div>)}</div></details>}</Section>{!c.done && stats}{team && <CupTeam key={team} c={c} id={team} onClose={() => setTeam(null)} />}</>;
}
function Result({ v, run }: Api) {
  const r = v.result!, c = v.cup, champ = c && Object.keys(c.places).find(k => c.places[k] === 'champion'), [open, setOpen] = useState<Player | null>(null), me = c && side(c, USER);
  return <div className="run-col"><div className="result" aria-live="polite"><h2>{r.label}</h2><p className="muted">{champ && champ !== USER ? <><TeamName c={c!} id={champ} /> won the title.</> : c ? <TeamName c={c} id={USER} /> : 'Ended before the tournament.'}</p><dl className="figures"><div><dt>Points</dt><dd>{r.points}</dd></div><div><dt>Won</dt><dd>{v.wins}<small> of {v.matchIds.length}</small></dd></div></dl><div className="row center"><Link className="btn primary" to={`/play/${v.mode}`}>Play again</Link><Link className="btn" to="/leaderboard">Leaderboard</Link></div>{!run.ranked && <p className="fine">Only the first run you start each day in a mode earns points.</p>}</div>
    {c && <Stages c={c} />}<div className="split">{me && <Section title={<TeamName c={c!} id={USER} />}><Five side={me} onOpen={setOpen} /></Section>}<div>{v.matchIds.length > 0 && <Section title="Your matches"><div className="row">{v.matchIds.map((m, i) => <Link className="btn" key={m} to={`/match/${m}`}>Match {i + 1}</Link>)}</div></Section>}{r.breakdown.length > 0 && <Section title="Points"><ul className="rows budgets">{r.breakdown.map(b => <li key={b.label}><span>{b.label}</span><b>{b.points}</b></li>)}</ul></Section>}</div></div>
    {c && Object.keys(c.places).length > 0 && <Section title="Final placings"><ul className="rows placings">{['champion', 'runnerUp', 'semi', 'groups', 'league'].map(k => [k, c.teams.filter(t => c.places[t.id] === k)] as const).filter(x => x[1].length).map(([k, ts]) => <li key={k}><span className="label">{PLACE[k]}</span><span>{ts.map((t, i) => <span key={t.id}>{i > 0 && ', '}<TeamName c={c} id={t.id} /></span>)}</span></li>)}</ul></Section>}{open && <PlayerDialog p={open} onClose={() => setOpen(null)} />}</div>;
}
