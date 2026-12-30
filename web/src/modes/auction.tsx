/** Auction: one lot under the lights, the room around it. */
import { useEffect, useRef, useState } from 'react';
import type { ActionResponse, AuctionView } from '../../../shared/api.ts';
import type { Player, Pos } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { openSlot, POSITIONS } from '../../../shared/roster.ts';
import { activeSynergies } from '../../../shared/synergy.ts';
import { serverNow } from '../api.ts';
import { Crest, Portrait } from '../art.tsx';
import { TeamCourt } from '../court.tsx';
import type { RunApi } from '../pages/run.tsx';
import { ActiveList, Empty, nf, plural, PlayerDialog, PlayerName, POS, Radar, reducedMotion, school, Section, SquadLine, tint, wait, YEAR } from '../ui.tsx';
import { CoachCard, Gains, Hints, PlayerTable, slotNote } from './shared.tsx';

type Log = NonNullable<ActionResponse['log']>[number];
export default function Auction(api: RunApi) {
  const { run, act, busy } = api, v = run.view as AuctionView;
  if (run.step === 'coach') return <div className="page wide"><Section title="Choose your coach"><p>Your coach's school gives the team its name and colours. Bidding opens as soon as you decide, with a {db.config.auction.timerSeconds}-second clock on every lot.</p><div className="coaches">{v.coachPool.map(id => <CoachCard key={id} id={id} busy={busy} onPick={() => act({ type: 'coach', coachId: id })} />)}</div></Section></div>;
  if (run.step === 'freeAgents') return <Free {...api} v={v} />;
  return <Hall {...api} v={v} />;
}
const nameOf = (v: AuctionView, id: string | null) => id === v.userTeamId ? 'You' : v.rivals.find(r => r.id === id)?.name ?? 'Nobody';
function Hall({ v, send, commit, busy }: RunApi & { v: AuctionView }) {
  const [call, setCall] = useState<Log[] | null>(null), [custom, setCustom] = useState(''), [open, setOpen] = useState<Player | null>(null), live = useRef(true), l = v.lot;
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const go = async (a: { type: 'bid'; amount: number } | { type: 'pass' }) => {
    if (call) return; setCustom(''); const r = await send(a); if (!r) return; const log = r.log ?? [];
    if (log.length > 1 && !reducedMotion()) { const step = Math.min(420, 2800 / log.length); for (let i = 1; i <= log.length && live.current; i++) { setCall(log.slice(0, i)); await wait(log[i - 1]!.kind === 'sold' ? step * 2 : step); } }
    if (live.current) { setCall(null); commit(r.run); }
  };
  const goRef = useRef(go); goRef.current = go;
  if (!l) return <div className="page"><Empty>The next lot is being brought out.</Empty></div>;
  const last = call?.at(-1), pid = last?.playerId ?? l.playerId, p = db.players.get(pid)!, sameLot = pid === l.playerId, lotCalls = call?.filter(c => (c.playerId ?? l.playerId) === pid) ?? [], top = [...lotCalls].reverse().find(c => c.amount !== undefined);
  const lotNo = l.index + [...new Set([l.playerId, ...(call ?? []).map(c => c.playerId ?? l.playerId)])].indexOf(pid);
  const high = top?.amount ?? (sameLot ? l.high : 0), who = top?.teamId ?? (sameLot ? l.highTeamId : null), leading = who === v.userTeamId, off = busy || !!call;
  const incs = db.config.auction.increments, quick = [...new Set([l.minNext, ...incs.map(i => (l.high || 0) + i)])].filter(x => x >= l.minNext && x <= v.maxBid).slice(0, 4), amount = Number(custom), bad = custom !== '' && (!Number.isInteger(amount) || amount < l.minNext || amount > v.maxBid);
  const history = [...(sameLot ? l.history : []), ...lotCalls.filter(c => c.kind === 'bid').map(c => ({ teamId: c.teamId, amount: c.amount! }))];
  const status = last?.kind === 'sold' ? `Sold to ${last.teamId === v.userTeamId ? 'you' : nameOf(v, last.teamId)} for ${last.amount}` : last?.kind === 'unsold' ? 'No bids. Moves to the free agents' : last?.kind === 'pass' ? `${nameOf(v, last.teamId)} pass${last.teamId === v.userTeamId ? '' : 'es'}` : who ? leading ? 'You have the high bid' : `${nameOf(v, who)} lead${who === v.userTeamId ? '' : 's'}` : 'No bids yet';
  return <><div className="floor hall"><div className="floor-in wide hall-in">
      <div className="lot" style={tint(p.schoolId)}><button type="button" className="lot-pic" onClick={() => setOpen(p)} aria-label={`Full details of ${p.name}`}><Portrait player={p} size={230} /></button>
        <div><p>Lot {lotNo} of {l.total}</p><h2>{p.name}</h2><p>{POS[p.pos]}, {school(p.schoolId)?.name}<br />{YEAR[p.year]}, {p.height} cm, {p.weight} kg, <b>{p.total} overall</b></p><Radar stats={p.stats} sense={p.sense} color={school(p.schoolId)?.colors[0]} size={248} /></div></div>
      <div className="podium"><p className="price" aria-live="polite"><b>{high ? nf(high) : `Opens at ${db.config.auction.minBid}`}</b><span className={last?.kind === 'sold' ? 'sold' : ''}>{status}</span></p>
        <Countdown key={l.deadline + l.high + l.index} deadline={l.deadline} paused={off} label={last?.kind === 'sold' || last?.kind === 'unsold' ? 'Lot closed' : 'Bidding'} onZero={() => void goRef.current({ type: 'pass' })} />
        {l.canBid ? <><div className="bids">{quick.map(a => <button key={a} className="btn primary big" disabled={off} onClick={() => go({ type: 'bid', amount: a })}>{sameLot ? `Bid ${nf(a)}` : 'Bid'}</button>)}</div>
          <form className="custom-bid" onSubmit={e => { e.preventDefault(); if (custom && !bad) void go({ type: 'bid', amount }); }}><label>Your own bid<input inputMode="numeric" value={custom} onChange={e => setCustom(e.target.value.replace(/\D/g, ''))} aria-invalid={bad} aria-describedby="bidrange" /></label><button className="btn" disabled={off || !custom || bad}>Place bid</button><button type="button" className="btn onteal" disabled={off} onClick={() => go({ type: 'pass' })}>Pass on this lot</button></form>
          <p id="bidrange" className={bad ? 'bad-on' : ''}>From {nf(l.minNext)} to {nf(v.maxBid)}. You have {nf(v.budget)} and keep enough back to fill your roster.</p></> : <><p>{l.reason ?? 'You cannot bid on this lot.'}</p><button className="btn" disabled={off} onClick={() => go({ type: 'pass' })}>Continue</button></>}
        <ol className="history" aria-label="Bids on this lot, newest first">{history.slice(-6).reverse().map((h, i) => <li key={history.length - i} className={h.teamId === v.userTeamId ? 'me' : ''}><span>{nameOf(v, h.teamId)}</span><b>{nf(h.amount)}</b></li>)}</ol></div>
      <ul className="room" aria-label="Bidders"><li className={"bidder" + (leading ? " high" : '')}><Crest school={school(v.schoolId)} size={34} /><div><strong>You</strong><b>{nf(v.budget)}</b><small>{v.lineup.length} of 7 players</small></div></li>{v.rivals.map(r => <li key={r.id} className={'bidder' + (who === r.id ? " high" : '')} title={r.personalityNote}><Crest school={school(r.schoolId)} size={34} /><div><strong>{r.name}</strong><b>{nf(r.budget)}</b><small>{r.personality}, {r.lineup.length} of 7</small></div></li>)}</ul></div></div>
    <div className="page wide"><div className="two"><div><Section title={v.teamName}><TeamCourt small lineup={v.lineup} colors={school(v.schoolId)?.colors} /></Section>
        <Section title="If you win this player"><p>{slotNote(v.lineup, db.players.get(l.playerId)!) ?? 'You have no open slot for this position'}.</p><Gains lineup={v.lineup} p={db.players.get(l.playerId)!} coachId={v.coachId} /></Section>
        <Section title="Active synergies"><ActiveList list={activeSynergies(v.lineup.map(x => x.player), v.coachId)} /></Section><Section title="Partners to look for"><Hints lineup={v.lineup} where={id => v.sold.find(s => s.playerId === id && s.teamId !== v.userTeamId)?.teamId ?? null} /></Section></div>
      <div><Section title="Rivals"><div className="stack">{v.rivals.map(r => <div key={r.id}><SquadLine t={r} aside={<b>{nf(r.budget)}</b>} /><p className="fine">{r.personality}. {r.personalityNote}</p></div>)}</div></Section>
        <Section title="Still to come"><Upcoming u={v.upcoming} /></Section><Section title="Sold so far"><Sold v={v} /></Section></div></div></div>
    {open && <PlayerDialog p={open} onClose={() => setOpen(null)} />}</>;
}
const Upcoming = ({ u }: { u: Record<Pos, number> }) => <table className="data tight"><tbody>{POSITIONS.map(k => <tr key={k}><th scope="row">{POS[k]}</th><td className="num">{u[k]}</td></tr>)}</tbody></table>;
function Sold({ v }: { v: AuctionView }) {
  if (!v.sold.length) return <p>Nothing has been sold yet.</p>;
  return <div className="scroll mid" tabIndex={0} role="region" aria-label="Sold players"><table className="data"><tbody>{[...v.sold].reverse().map(s => { const p = db.players.get(s.playerId); return p && <tr key={s.playerId} className={s.teamId === v.userTeamId ? 'me' : ''}><th scope="row"><PlayerName p={p} sub={`${POS[p.pos]}, to ${nameOf(v, s.teamId).replace('You', 'you')}`} /></th><td className="num"><b>{nf(s.price)}</b></td></tr>; })}</tbody></table></div>;
}
/** Counts to the server's deadline on the server's clock, and passes once when it runs out. */
function Countdown({ deadline, paused, label, onZero }: { deadline: string; paused: boolean; label: string; onZero: () => void }) {
  const end = Date.parse(deadline), total = db.config.auction.timerSeconds, [left, set] = useState(() => (end - serverNow()) / 1000), fired = useRef(false), cb = useRef(onZero); cb.current = onZero;
  useEffect(() => { if (paused) return; const tick = () => { const s = (end - serverNow()) / 1000; set(s); if (s <= 0 && !fired.current) { fired.current = true; cb.current(); } }; tick(); const t = setInterval(tick, 200); return () => clearInterval(t); }, [end, paused]);
  const s = Math.max(0, Math.ceil(left));
  return <div className={'countdown' + (s <= 5 ? ' low' : '')} role="timer" aria-label={paused ? label : `${s} seconds to bid`}><i style={{ transform: `scaleX(${paused ? 0 : Math.max(0, Math.min(1, left / total))})` }} /><b>{paused ? label : `${s} s`}</b></div>;
}
function Free({ v, act, busy }: RunApi & { v: AuctionView }) {
  const [open, setOpen] = useState<Player | null>(null), ps = v.freeAgents.map(id => db.players.get(id)!).filter(Boolean), min = db.config.auction.minBid;
  return <div className="page wide"><Section title="Sign free agents"><p>The auction is over and your team still needs {plural(7 - v.lineup.length, 'player')}. Everyone below costs {min}. You have {nf(v.budget)}. Still open: {v.openPositions.map(p => POS[p].toLowerCase()).join(', ')}.</p></Section>
    <div className="two wideleft"><PlayerTable players={ps} lineup={v.lineup} coachId={v.coachId} onOpen={setOpen} /><TeamCourt small lineup={v.lineup} colors={school(v.schoolId)?.colors} /></div>
    {open && <PlayerDialog p={open} onClose={() => setOpen(null)}><p>{openSlot(v.lineup, open.pos) ? slotNote(v.lineup, open) : 'No open slot'}.</p><Gains lineup={v.lineup} p={open} coachId={v.coachId} /><button className="btn primary big" disabled={busy} onClick={async () => { if (await act({ type: 'sign', playerId: open.id })) setOpen(null); }}>Sign for {min}</button></PlayerDialog>}</div>;
}
