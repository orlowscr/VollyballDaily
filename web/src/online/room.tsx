/** One online room from the lobby to the result. The server decides everything; this shows it and sends wishes. Each game brings its own players, line-ups and matches as a `Kit`. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { picks as chosen, type Place } from '../../../shared/board.ts';
import { cleanCode, OPTIONS, playhead, SPEEDS, type GameId, type Method, type RoomAction, type RoomView, type SeatView, type Settings, type Setup, type Speed, type SpinView } from '../../../shared/online.ts';
import { post, serverNow, useLoad } from '../api.ts';
import { DraftRoom, type RoomPick } from '../draftroom.tsx';
import { DreamBoard, Rerolls, type Option } from '../dreamboard.tsx';
import { ActBar, Frame, Reel } from '../modes/shared.tsx';
import { Link, navigate } from '../router.tsx';
import { Choice, Dialog, Empty, Failure, Loading, nf, Note, Page, plural, Reveal, Section, useAction, You } from '../ui.tsx';
import { Clock, useRoom, useUntil, type Live, type RoomApi } from './live.tsx';
import { enter, Start, useAccount } from './start.tsx';

export interface Kit {
  game: GameId; name: (id: string) => string; star: (id: string) => boolean; hints: (id: string) => ReactNode[];
  /** a player in a list: face, name, position, team */ Row: (p: { id: string }) => ReactNode; /** his own rating */ total: (id: string) => ReactNode; /** a large card with every attribute */ Card: (p: { id: string; mine: string[] }) => ReactNode;
  Details: (p: { id: string; mine: string[]; onClose: () => void; children?: ReactNode }) => ReactNode;
  /** the list to choose from; `action` fills the opened card */ Browse: (p: { pool: string[]; mine: string[]; others: string[][]; safe: boolean; note?: (id: string) => string | undefined; action: (id: string, close: () => void) => ReactNode }) => ReactNode;
  /** places of a team, open ones too */ slots: (ids: string[]) => { id?: string; code: string; label: string }[]; Boosts: (p: { ids: string[] }) => ReactNode;
  pick: (id: string) => Omit<RoomPick, 'overall' | 'teamId'>; place: (slot: string) => string; option: (id: string, p: Place, board: Place[]) => Option | undefined; group: (id: string) => ReactNode;
  rating: (n: number) => string; seat: (s: SeatView) => ReactNode;
  SetTeam: (p: { seat: SeatView; label: string; busy: boolean; onDone: (s: Setup) => void }) => ReactNode;
  Watch: (p: { log: unknown; side: 0 | 1 | null; stage: string; live?: Live; back: ReactNode }) => ReactNode;
  /** the tournament of an online draft */ Cup: (p: { cup: object; me: string }) => ReactNode; cupInfo: (cup: object, me: string) => { title: string; help: string; done: boolean; foe?: ReactNode; champion?: ReactNode };
}
type P = RoomApi & { kit: Kit };
const mine = (v: RoomView) => v.seats.find(s => s.you)!, seat = (v: RoomView, id: string) => v.seats.find(s => s.id === id)!, Who = ({ kit, s }: { kit: Kit; s: SeatView }) => <>{kit.seat(s)}{s.you && <> <You /></>}</>;
export function OnlinePage({ code, kit }: { code: string; kit: Kit }) {
  useEffect(() => { document.title = 'Online, RANDYBONYOAH'; }, []); const c = cleanCode(code);
  if (!code) return <Start game={kit.game} />; if (!c) return <Page title="Online match"><Empty action={<Link className="btn primary" to="/online">Enter a code</Link>}>That is not a room code. Codes look like ABCD-EFGH.</Empty></Page>;
  return <Room code={c} kit={kit} />;
}
function Room({ code, kit }: { code: string; kit: Kit }) {
  const { v, gone, lost, busy, error, act, retry } = useRoom(code), [watching, setWatching] = useState<{ v: RoomView } | null>(null), game = v?.game;
  useEffect(() => { if (game && game !== kit.game) navigate(`/online/${code}`, true, game); }, [game, code, kit]);
  // the match stays open until this person goes back, whatever the other one does meanwhile
  useEffect(() => { if (v?.phase === 'match') setWatching(w => w?.v.match!.id === v.match!.id || !w ? { v } : w); }, [v]);
  useEffect(() => { window.scrollTo(0, 0); }, [v?.phase]);
  if (gone) return gone.status === 401 || gone.status === 403 ? <Door code={code} onIn={retry} /> : <Page title="Room closed"><Empty action={<Link className="btn primary" to="/online">Create or join a room</Link>}>{gone.message}</Empty></Page>;
  if (!v || v.game !== kit.game) return <div className="page">{lost ? <Failure what="the room" error={new Error('The connection was lost. Trying again.')} /> : <Loading what="the room" />}</div>;
  const p: P = { v, busy, error, act, kit }, away = lost && <p className="lost" role="status">Connection lost. Reconnecting, your place is kept.</p>;
  if (watching) return <>{away}<Together key={watching.v.match!.id} {...p} shown={watching.v} onBack={() => { setWatching(null); if (v.phase === 'match') void act({ type: 'again' }); }} /></>;
  const Phase = { lobby: Lobby, select: Select, setup: SetUp, match: Lobby, cup: CupRoom }[v.phase];
  return <div className="run online">{away}<Bar v={v} code={code} />{v.notice && <p className="room-news" role="status">{v.notice}</p>}<Note error={error} /><Phase key={v.phase} {...p} /></div>;
}
/** Somebody opened a link to a room he is not in yet. */
function Door({ code, onIn }: { code: string; onIn: () => void }) {
  const { busy, error, run } = useAction(), account = useAccount();
  return <Page title="Join this room"><div className="panel stack door"><p className="label">Room code</p><p className="code">{code}</p><button className="btn primary" disabled={busy} onClick={() => run(async () => { await account(); await enter(code); onIn(); })}>Join room</button><Note error={error} /></div></Page>;
}
const Dot = ({ on }: { on: boolean }) => <span className={on ? 'dot on' : 'dot'} aria-hidden="true" />;
const link = (v: RoomView) => `${location.origin}${v.game === 'blue-lock' ? '/blue-lock' : ''}/online/${v.code}`;
function Copy({ text, children, primary }: { text: string; children: string; primary?: boolean }) {
  const [done, setDone] = useState<string | null>(null); useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(null), 2500); return () => clearTimeout(t); }, [done]);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setDone('Copied'); } catch { const a = document.createElement('textarea'); a.value = text; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); setDone(ok ? 'Copied' : 'Copy it by hand'); } };
  return <button type="button" className={primary ? 'btn primary' : 'btn'} onClick={copy} aria-live="polite">{done ?? children}</button>;
}
/** Leave, and who is here. In the lobby the code stands large on the page instead. */
function Bar({ v, code }: { v: RoomView; code: string }) {
  useEffect(() => { document.title = 'Online, RANDYBONYOAH'; }, []);
  const [ask, setAsk] = useState(false), { busy, error, run } = useAction(), leave = () => run(async () => { await post(`/rooms/${code}/leave`); navigate(v.kind === 'league' ? '/play/draft' : '/online'); }), people = v.seats.filter(s => !s.bot), calm = v.phase === 'lobby';
  return <div className="room-bar">{!calm && <span className="label">Room {v.code}</span>}<ul>{!calm && people.map(s => <li key={s.id}><Dot on={s.online} />{s.name}{!s.online && <small> not connected</small>}</li>)}</ul><button className="btn quiet" disabled={busy} onClick={() => calm ? leave() : setAsk(true)}>Leave room</button>
    {ask && <Dialog title="Leave the room?" onClose={() => setAsk(false)}><p>{v.kind === 'league' ? 'A bot takes over your team for the rest of the draft and tournament.' : 'The match ends for both of you and your opponent goes back to the lobby.'}</p><Note error={error} /><div className="dialog-act"><span className="grow" /><button className="btn" onClick={() => setAsk(false)}>Stay</button><button className="btn primary" disabled={busy} onClick={leave}>Leave</button></div></Dialog>}</div>;
}

/* ---------- lobby ---------- */
export const METHOD: Record<Method, [string, string]> = {
  manual: ['Manual', 'Everybody builds a team from the open list, at the same time.'], draft: ['Snake draft', 'Pick in turn from one list. Whoever picks second gets two in a row.'], auction: ['Auction', 'Equal budgets. Players come up one by one, in secret order.'],
  dream: ['Dream Team', 'Four options for every place and three rerolls, each on a private board.'], spin: ['Spin', 'Take turns. The wheel picks a team, then one of its players.'],
};
type Row = { key: keyof Settings; name: string; show: (x: never) => string; help?: string };
function rows(v: RoomView): Row[] {
  const m = v.settings.method, hq = v.game === 'volleyball', out: (Row | false)[] = [
    v.kind === 'duel' && hq && { key: 'bestOf', name: 'Match length', show: (n: number) => n === 1 ? 'One set' : `Best of ${n}` },
    v.kind === 'duel' && hq && { key: 'points', name: 'Points per set', show: (n: number) => String(n), help: 'Always won by two. A fifth set goes to 15.' },
    v.kind === 'duel' && !hq && { key: 'level', name: 'Level after full time', show: (x: string) => x === 'extra' ? 'Extra time' : 'Ends as a draw' },
    v.kind === 'duel' && (m === 'manual' || m === 'dream' || m === 'spin') && { key: 'duplicates', name: 'Same player on both teams', show: (x: boolean) => x ? 'Allowed' : 'Not allowed' },
    v.kind === 'duel' && m !== 'dream' && { key: 'pool', name: 'Players to choose from', show: (x: string) => ({ all: 'Everybody', half: 'A random half', nostars: 'Without the stars' })[x]! },
    (m === 'draft' || m === 'spin') && { key: 'turn', name: 'Time per turn', show: (n: number) => `${n} s`, help: m === 'draft' ? 'When it runs out, the best fit is picked for you.' : 'When it runs out, the wheel spins by itself.' },
    m === 'auction' && { key: 'lot', name: 'Time after each bid', show: (n: number) => `${n} s` },
    m === 'auction' && { key: 'budget', name: 'Budget', show: (n: number) => n === 100 ? 'Normal' : n === 50 ? 'Half' : 'Double' },
    (m === 'manual' || m === 'dream') && { key: 'limit', name: 'Time to build', show: (n: number) => `${n} min`, help: 'Unfinished teams are completed for you.' }];
  return out.filter(x => !!x) as Row[];
}
function SettingsPanel({ v, act, busy }: P) {
  const host = mine(v).host, set = v.settings, change = (k: keyof Settings, x: unknown) => void act({ type: 'settings', set: { [k]: x } as Partial<Settings> });
  return <Section title="Match settings" aside={<small>{host ? 'Only you can change them' : 'Chosen by the host'}</small>}>
    {v.kind === 'duel' ? <fieldset className="methods" disabled={!host || busy}><legend className="label">How the teams are picked</legend>{OPTIONS.method.map(m => host ? <button key={m} type="button" className={'choice-card' + (set.method === m ? ' on' : '')} aria-pressed={set.method === m} onClick={() => change('method', m)}><strong>{METHOD[m][0]}</strong><small>{METHOD[m][1]}</small></button> : set.method === m && <div key={m} className="choice-card on"><strong>{METHOD[m][0]}</strong><small>{METHOD[m][1]}</small></div>)}</fieldset>
      : <p className="muted near">{plural(v.places, 'team')} draft {v.size} players each in a snake. Then they play one tournament.</p>}
    <dl className="settings">{rows(v).map(r => { const show = r.show as (x: unknown) => string, list = OPTIONS[r.key] as readonly unknown[]; return <div key={r.key}><dt>{r.name}{r.help && <small>{r.help}</small>}</dt><dd>{host ? <Choice label={r.name} disabled={busy} value={String(set[r.key])} onChange={x => change(r.key, list.find(o => String(o) === x))} options={list.map(o => ({ id: String(o), name: show(o) }))} /> : <strong>{show(set[r.key])}</strong>}</dd></div>; })}
      <div><dt>Team size</dt><dd><strong>{v.size} players</strong></dd></div></dl></Section>;
}
function Lobby(p: P) {
  const { v, act, busy, kit } = p, me = mine(v), people = v.seats, league = v.kind === 'league', need = people.length < 2 ? league ? 'Wait for at least one more person' : 'Wait for your opponent' : people.some(s => !s.online) ? 'Somebody is not connected' : people.some(s => !s.ready) ? 'Everybody has to be ready' : null, open = v.places - people.length;
  return <div className="run-col"><div className="task"><h2>{league ? 'Online draft' : 'Online match'}</h2></div>
    <div className="panel code-box"><div><p className="label">Room code</p><p className="code">{v.code}</p></div><div className="row"><Copy primary={people.length < 2} text={v.code}>Copy code</Copy><Copy text={link(v)}>Copy link</Copy></div></div>
    {v.last && <p className="last" role="status"><span className="label">Last match</span> <strong>{v.last.names[0]} {v.last.score.join('–')} {v.last.names[1]}</strong></p>}
    <Section title="Players" aside={<small>{people.length} of {v.places}</small>}><ul className="rows seats">{people.map(s => <li className="item" key={s.id}><Dot on={s.online} /><div className="grow"><strong><Who kit={kit} s={s} /></strong><p className="fine">{s.host ? 'Host' : 'Guest'}, {s.online ? 'connected' : 'not connected'}</p></div><b className={s.ready ? 'good' : 'muted'}>{s.ready ? 'Ready' : 'Not ready'}</b>{me.host && !s.you && <button className="btn quiet" disabled={busy} onClick={() => act({ type: 'kick', seat: s.id })} aria-label={`Remove ${s.name}`}>Remove</button>}</li>)}
      {open > 0 && <li className="item muted">{league ? `${plural(open, 'more place')}. Bots take the teams nobody has.` : 'Waiting for your opponent. Send the code above.'}</li>}</ul></Section>
    <SettingsPanel {...p} />
    <ActBar action={<div className="row"><button className={me.ready ? 'btn' : 'btn primary'} disabled={busy} onClick={() => act({ type: 'ready', on: !me.ready })}>{me.ready ? 'Not ready' : 'Ready'}</button>{me.host && <button className={me.ready ? 'btn primary' : 'btn'} disabled={busy || !!need} onClick={() => act({ type: 'start' })}>{league ? 'Start draft' : 'Start'}</button>}</div>}><span className="muted">{need ?? (me.host ? 'Everybody is ready' : 'Waiting for the host to start')}</span></ActBar></div>;
}

/* ---------- choosing players ---------- */
/** One team as it grows: places, prices, rating. */
function Roster({ v, s, kit, hide, onOpen }: { v: RoomView; s: SeatView; kit: Kit; /** still being revealed */ hide?: string; onOpen: (id: string) => void }) {
  const ids = s.ids.filter(id => id !== hide), secret = !s.you && s.count > s.ids.length;
  return <section className="room-panel roster" aria-label={`Team of ${s.name}`}><div className="room-round"><h2><Who kit={kit} s={s} /></h2><strong className="kicker">{secret ? s.count : ids.length} / {v.size}</strong></div>
    <p className="roster-facts"><span>Team rating <b>{ids.length && ids.length === s.ids.length && s.rating !== undefined ? kit.rating(s.rating) : '–'}</b></span>{s.money !== undefined && <span>Budget <b>{nf(s.money)}</b></span>}{s.ready && <span className="good">Confirmed</span>}</p>
    {secret ? <p className="fine">This team stays hidden until both are confirmed.</p> : <ul className="slots">{kit.slots(ids).map((x, i) => <li key={x.id ?? 'open' + i}><span className={`pos pos-${x.code}`}>{x.code}</span>{x.id ? <><button type="button" onClick={() => onOpen(x.id!)}><kit.Row id={x.id} /></button><b>{s.prices ? nf(s.prices[x.id] ?? 0) : kit.total(x.id)}</b></> : <span className="muted">{x.label}</span>}</li>)}</ul>}</section>;
}
function Rosters({ v, kit, hide, only }: { v: RoomView; kit: Kit; hide?: string; only?: 'other' }) {
  const [open, setOpen] = useState<{ id: string; s: SeatView } | null>(null), list = [...v.seats].sort((a, b) => Number(b.you) - Number(a.you)).filter(s => !only || !s.you);
  return <>{list.map(s => <Roster key={s.id} v={v} s={s} kit={kit} hide={hide} onOpen={id => setOpen({ id, s })} />)}{open && <kit.Details id={open.id} mine={open.s.ids} onClose={() => setOpen(null)} />}</>;
}
function Select(p: P) { const S = { manual: Manual, draft: Draft, auction: Auction, dream: Dream, spin: Spin }[p.v.settings.method]; return <S {...p} />; }
const Confirm = ({ v, act, busy, n }: P & { n: number }) => { const me = mine(v), foe = v.seats.find(s => !s.you)!; return <><button className={me.ready ? 'btn' : 'btn primary'} disabled={busy || n < v.size} onClick={() => act({ type: 'confirm', on: !me.ready })}>{me.ready ? 'Change team' : 'Confirm team'}</button><small className="fine" role="status">{foe.ready ? `${foe.name} is ready` : `${foe.name} has ${foe.count} of ${v.size}`}</small></>; };
function Manual(p: P) {
  const { v, kit, act, busy } = p, me = mine(v), foe = v.seats.find(s => !s.you)!, dup = v.settings.duplicates;
  return <Frame wide title="Build your team" help={dup ? 'Both teams may have the same player.' : 'Nobody can play for both teams.'} above={<Clock v={v} />} side={<Rosters v={v} kit={kit} />}>
    <kit.Browse pool={v.pool!} mine={me.ids} others={[]} safe={false} note={id => me.ids.includes(id) ? 'On your team' : !dup && foe.ids.includes(id) ? `Plays for ${foe.name}` : undefined} action={(id, close) => { const on = me.ids.includes(id), taken = !dup && foe.ids.includes(id); return taken ? <span className="bad">{kit.name(id)} plays for {foe.name}.</span> : <><span className="grow" /><button className={on ? 'btn' : 'btn primary'} disabled={busy} onClick={async () => { await act({ type: on ? 'remove' : 'add', id }); close(); }}>{on ? 'Remove' : `Add ${kit.name(id)}`}</button></>; }} />
    <ActBar action={<Confirm {...p} n={me.ids.length} />}><span className="muted">{me.ready ? `Waiting for ${foe.name}` : `${me.ids.length} of ${v.size} players`}</span></ActBar></Frame>;
}
function Draft({ v, kit, act, busy }: P) {
  const me = mine(v), others = v.seats.filter(s => !s.you), duel = v.kind === 'duel', turn = v.turn === me.id, list = useMemo(() => v.picks!.map((k, i): RoomPick => ({ overall: i + 1, teamId: k.seat, ...kit.pick(k.id) })), [v.picks, kit]), last = v.picks!.at(-1);
  return <DraftRoom picks={list} order={v.order!} rounds={v.size} userId={me.id} team={id => ({ name: seat(v, id).name, short: seat(v, id).name })} clock={<><Clock v={v} />{last?.auto && !seat(v, last.seat).bot && <small className="fine">Time ran out. {kit.name(last.id)} was picked automatically.</small>}</>}
    head={<div className="room-you"><span className="label">Your team</span><strong>{kit.seat(me)}</strong><span className="muted">Rating {me.rating === undefined ? '–' : kit.rating(me.rating)}</span></div>}
    side={<><Rosters v={duel ? v : { ...v, seats: [me] }} kit={kit} /><section className="room-panel"><h2 className="label">{v.game === 'blue-lock' ? 'Chemistry' : 'Boosts'}</h2><kit.Boosts ids={me.ids} /></section></>}
    browse={ready => <kit.Browse pool={v.pool!} mine={me.ids} others={others.map(s => s.ids)} safe action={(id, close) => <><span className="grow" /><button className="btn primary" disabled={busy || !ready || !turn} onClick={async () => { if (await act({ type: 'pick', id, n: v.picks!.length })) close(); }}>{turn ? `Draft ${kit.name(id)}` : 'Not your turn'}</button></>} />} />;
}
function Auction({ v, kit, act, busy }: P) {
  const a = v.auction!, me = mine(v), lead = a.leader ? seat(v, a.leader) : undefined, out = !!me.passed, leading = a.leader === me.id, max = me.most ?? 0, [text, setText] = useState(''), n = Number(text), bad = text !== '' && (n < a.min || n > max), bid = (amount: number) => { setText(''); void act({ type: 'bid', lot: a.lot, amount }); }, last = a.sold.at(a.over ? -2 : -1);
  useEffect(() => setText(''), [a.lot]); const off = busy || !!a.over || out || leading, quick = [a.min, ...a.steps.slice(1).map(s => (a.price || 0) + s).filter(x => x > a.min)];
  return <Frame wide title={a.over ? lead ? leading ? `You win ${kit.name(a.id)}` : `${kit.name(a.id)} goes to ${lead.name}` : `${kit.name(a.id)} is not sold` : `Player ${a.lot + 1}`} help={<>{[...v.seats].sort((x, y) => Number(y.you) - Number(x.you)).map((s, i) => <span key={s.id}>{i > 0 && ', '}{s.you ? 'You have' : `${s.name} has`} <b>{nf(s.money!)}</b></span>)}. The next player stays secret.</>} side={<Rosters v={v} kit={kit} hide={undefined} />}>
    <Reveal key={a.lot} at={600} hints={kit.hints(a.id)} star={kit.star(a.id)}><kit.Card id={a.id} mine={me.ids} /></Reveal>
    <div className="bid"><p className="price" aria-live="polite"><span className="label">{a.over ? 'Final price' : 'Highest bid'}</span><b key={a.price} className="tick">{a.price ? nf(a.price) : a.over ? '–' : `From ${nf(a.min)}`}</b><span className={leading ? 'you' : 'muted'}>{leading ? 'You' : lead?.name ?? (a.over ? 'Not sold' : 'No bid yet')}</span></p>
      {a.over ? <p className="fine center">The next player is coming up.</p> : <Clock key={a.lot} v={v} label="Time to bid" />}
      <div className="bid-main">{quick.map((x, i) => <button key={i} className={i ? 'btn big' : 'btn primary big'} disabled={off || x > max} onClick={() => bid(x)}>Bid {nf(x)}</button>)}<button className="btn big" disabled={off} onClick={() => act({ type: 'pass', lot: a.lot })}>Pass</button></div>
      <form className="bid-limit" onSubmit={e => { e.preventDefault(); if (text && !bad && !off) bid(n); }}><label htmlFor="own-bid">Your own bid</label><div className="row"><input id="own-bid" inputMode="numeric" autoComplete="off" maxLength={5} disabled={off || max < a.min} placeholder={max >= a.min ? `${nf(a.min)} to ${nf(max)}` : ''} value={text} onChange={e => setText(e.target.value.replace(/\D/g, ''))} aria-invalid={bad} aria-describedby="own-help" /><button className="btn" disabled={off || !text || bad}>Bid</button></div>
        <p id="own-help" className={bad ? 'fine bad' : 'fine'} role="status">{bad ? `Enter ${nf(a.min)} to ${nf(max)}.` : leading ? 'You have the highest bid.' : me.ids.length === v.size ? 'Your team is full.' : max < a.min ? 'You cannot go higher. You must keep enough for your open places.' : out ? 'You are out of this one.' : `You can go up to ${nf(max)}. The rest is kept for your open places.`}</p></form></div>
    {a.log.length > 1 && <p className="fine">{a.log.map(l => `${l.seat === me.id ? 'You' : seat(v, l.seat).name} ${nf(l.amount)}`).join(', ')}</p>}
    {last && <p className="fine more" role="status">Last player: {kit.name(last.id)}, {last.seat ? `${last.seat === me.id ? 'you' : seat(v, last.seat).name} for ${nf(last.price)}` : 'not sold'}.</p>}</Frame>;
}
function Dream(p: P) {
  const { v, kit, act, busy } = p, me = mine(v), board = me.board!, n = chosen(board).length, [open, setOpen] = useState<string | null>(null), foe = v.seats.find(s => !s.you)!;
  return <Frame wide title="Build your Dream Team" help="One player for each place. A reroll swaps only that player. Your opponent has a board of the same kind and cannot see yours." above={<Clock v={v} />}>
    <DreamBoard board={board} label={kit.place} option={(id, x) => kit.option(id, x, board)} left={me.rerolls ?? 0} busy={busy || me.ready} onPick={id => act({ type: 'pick', id })} onReroll={id => act({ type: 'reroll', id })} onOpen={setOpen} />
    <div className="split squad-h"><Rosters v={{ ...v, seats: [me] }} kit={kit} /><section className="room-panel"><h2 className="label">{v.game === 'blue-lock' ? 'Chemistry' : 'Boosts'}</h2><kit.Boosts ids={me.ids} /></section></div>
    <ActBar action={<Confirm {...p} n={n} />}>{me.ready ? <span className="muted">Waiting for {foe.name}</span> : <Rerolls left={me.rerolls ?? 0} chosen={n} of={board.length} />}</ActBar>
    {open && <kit.Details id={open} mine={me.ids} onClose={() => setOpen(null)} />}</Frame>;
}
/** A strip of about twenty entries that ends on `target`. The same for both players. */
const strip = (list: string[], target: string, n: number) => { const l = list.length > 1 ? list.filter(x => x !== target) : list; return [...Array.from({ length: 18 }, (_, i) => l[(i * 7 + n) % l.length]!), target]; };
function Spin({ v, kit, act, busy }: P) {
  const spins = v.spins!, last = spins.at(-1), n = spins.length, [done, setDone] = useState(n), me = mine(v), turn = v.turn === me.id, now = v.turn ? seat(v, v.turn) : undefined, rolling = !!last && done < n;
  return <Frame wide title={rolling ? `${seat(v, last.seat).you ? 'Your' : `${seat(v, last.seat).name}’s`} spin` : turn ? 'Your turn to spin' : now ? `${now.name} is about to spin` : 'Teams complete'} help={`Spin ${Math.min(rolling ? n : n + 1, v.size * v.seats.length)} of ${v.size * v.seats.length}. Every name on the wheel is equally likely.`} side={<Rosters v={v} kit={kit} hide={rolling ? last.id : undefined} />}>
    {last ? <Landing key={n} s={last} n={n} kit={kit} still={!rolling} mine={seat(v, last.seat).ids.filter(id => id !== last.id)} who={seat(v, last.seat)} onDone={() => setDone(n)} /> : <div className="reel still"><span className="muted">First a team, then one of its players</span></div>}
    {!rolling && now && <Clock v={v} />}<div className="row more center"><button className="btn primary big" disabled={busy || !turn || rolling} onClick={() => act({ type: 'spin', n })}>Spin</button></div></Frame>;
}
function Landing({ s, n, kit, still, mine: before, who, onDone }: { s: SpinView; n: number; kit: Kit; still: boolean; mine: string[]; who: SeatView; onDone: () => void }) {
  const [at, setAt] = useState<'team' | 'player' | 'end'>(still ? 'end' : 'team'), teams = useMemo(() => strip(s.groups, s.group, n), [s, n]), names = useMemo(() => strip(s.names, s.id, n), [s, n]);
  if (at === 'end') return <div className="got"><p className="label">{who.you ? 'Joins your team' : `Joins ${who.name}`}</p><kit.Card id={s.id} mine={before} /></div>;
  return at === 'team' ? <Reel key="team" items={teams} ms={1350} label="Teams sliding past" onDone={() => setAt('player')} render={id => <strong>{kit.group(id)}</strong>} /> : <Reel key="player" items={names} ms={1350} label="Players sliding past" onDone={() => { setAt('end'); onDone(); }} render={id => <strong>{kit.name(id)}</strong>} />;
}

/* ---------- line-up, match, tournament ---------- */
function SetUp({ v, kit, act, busy }: P) {
  const me = mine(v), foes = v.seats.filter(s => !s.you && !s.bot), wait = foes.filter(s => !s.ready), duel = v.kind === 'duel', all = me.ready && !wait.length;
  return <Frame wide title={me.ready ? wait.length ? 'Your team is confirmed' : 'Both teams are confirmed' : 'Set your team'} help={duel ? 'Look at both teams, line yours up, then confirm.' : 'Line up your team. The tournament starts when everybody has confirmed.'} above={<Clock v={v} />} side={duel ? <Rosters v={v} kit={kit} only="other" /> : undefined}>
    <kit.SetTeam seat={me} busy={busy} label={me.ready ? 'Confirm again' : 'Confirm team'} onDone={setup => void act({ type: 'setup', setup })} />
    {me.ready && <p className="room-news" role="status">{wait.length ? `Waiting for ${wait.map(s => s.name).join(', ')}.` : duel ? me.host ? 'You can start the match.' : 'Waiting for the host to start the match.' : 'Starting.'}</p>}
    {duel && me.host && <div className="row more center"><button className="btn primary big" disabled={busy || !all} onClick={() => act({ type: 'start' })}>Start match</button></div>}</Frame>;
}
/** The one match both people watch. Its position comes from the server's clock, so both see the same moment. */
function Together({ v, kit, act, busy, shown, onBack }: P & { shown: RoomView; onBack: () => void }) {
  const m = v.match?.id === shown.match!.id ? v.match : { ...shown.match!, pos: 1e9, at: 0 }, { data, error, reload } = useLoad<{ side: 0 | 1 | null; stage: string; log: unknown }>(`/rooms/match/${m.id}`), me = shown.seats.find(s => s.you)!, foe = shown.seats.find(s => !s.you)!, before = useUntil(m.pos === 0 ? m.at : undefined), asked = m.skip.includes(me.id), other = m.skip.includes(foe.id);
  const back = <button className="btn primary" onClick={onBack}>Back to the lobby</button>;
  if (error) return <div className="page">{error.status ? <Empty action={back}>{error.message}</Empty> : <Failure what="the match" error={error} retry={reload} />}</div>;
  if (!data || before > 0) return <div className="page online"><div className="panel stack door"><p className="label">Match starts</p><p className="code">{Math.max(1, Math.ceil(before / 1000))}</p><p className="muted">{shown.seats.map(s => s.name).join(' against ')}</p></div></div>;
  const controls = <><span className="live-tag"><Dot on />Live for both</span>{me.host ? <Choice label="Speed for both" disabled={busy} value={String(m.speed)} onChange={x => act({ type: 'speed', speed: Number(x) as Speed })} options={SPEEDS.map(s => ({ id: String(s), name: s + 'x' }))} /> : <span className="muted">Speed {m.speed}x</span>}<button className="btn" disabled={busy || asked} onClick={() => act({ type: 'skip' })}>{asked ? `Waiting for ${foe.name}` : other ? `Skip, ${foe.name} wants to` : 'Ask to skip'}</button></>;
  return <kit.Watch log={data.log} side={data.side} stage={data.stage} live={{ now: () => playhead(m, serverNow()), controls }} back={back} />;
}
function CupRoom({ v, kit, act, busy }: P) {
  const me = mine(v), info = kit.cupInfo(v.cup!, me.id), host = v.seats.find(s => s.host)!, [edit, setEdit] = useState(false), go = (a: RoomAction) => () => void act(a);
  return <Frame title={info.done ? <>{info.champion} won the title</> : info.title} help={info.done ? undefined : info.help}>
    <div className="panel next">{!info.done && <p>{info.foe ? <>Your next opponent is <strong>{info.foe}</strong>.</> : 'You have no match in this round.'}</p>}
      {v.played?.matchId && <Link className="btn primary" to={`/match/${v.played.matchId}`}>Watch your last match</Link>}
      {!info.done ? <>{me.host ? <div className="row center"><button className="btn primary" disabled={busy} onClick={go({ type: 'next' })}>Play next round</button><button className="btn" disabled={busy} onClick={go({ type: 'next', all: true })}>Play to the end</button></div> : <p className="muted">{host.name} starts the next round.</p>}<button className="btn" onClick={() => setEdit(true)}>Change team</button></>
        : me.host ? <button className="btn" disabled={busy} onClick={go({ type: 'again' })}>New draft in this room</button> : <p className="muted">{host.name} can start a new draft in this room.</p>}</div>
    <kit.Cup cup={v.cup!} me={me.id} /><Section title="Your team"><Rosters v={{ ...v, seats: [me] }} kit={kit} /></Section>
    {edit && <Dialog wide title="Change your team" onClose={() => setEdit(false)}><kit.SetTeam seat={me} busy={busy} label="Save" onDone={async setup => { if (await act({ type: 'setup', setup })) setEdit(false); }} /></Dialog>}</Frame>;
}
