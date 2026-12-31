/** Auction: one lot, the current bid, your next move. */
import { useEffect, useRef, useState } from 'react';
import type { ActionResponse, AuctionView } from '../../../shared/api.ts';
import type { Player } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { POSITIONS } from '../../../shared/roster.ts';
import { serverNow } from '../api.ts';
import type { RunApi } from '../pages/run.tsx';
import { Reveal, STAR, Empty, nf, plural, PlayerDialog, PlayerName, POS, reducedMotion, StatRow, teammatesIn, teamName, wait, Headshot, TeamText } from '../ui.tsx';
import { boostLine, Built, callPace, Climb, CoachChoice, Frame, Gains, LimitBid, PlayerTable, slotNote, Squad, squadOf } from './shared.tsx';

type Log = NonNullable<ActionResponse['log']>[number];
export default function Auction(api: RunApi) {
  const { run, act, busy } = api, v = run.view as AuctionView;
  if (run.step === 'coach') return <Frame title="Choose your coach" help={`Bidding starts as soon as you decide: ${db.config.auction.timerSeconds} seconds for every bid.`}><CoachChoice ids={v.coachPool} busy={busy} onPick={id => act({ type: 'coach', coachId: id })} /></Frame>;
  if (run.step === 'freeAgents') return <Free {...api} v={v} />;
  return <Hall {...api} v={v} />;
}
const nameOf = (v: AuctionView, id: string | null) => id === v.userTeamId ? 'You' : v.rivals.find(r => r.id === id)?.name ?? 'Nobody';
function Hall({ v, send, commit, busy }: RunApi & { v: AuctionView }) {
  const [call, setCall] = useState<Log[] | null>(null), [top, setTop] = useState<{ lot: number; amount: number } | null>(null), live = useRef(true), l = v.lot;
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const go = async (a: { type: 'bid' | 'limit'; amount: number } | { type: 'pass' }) => {
    if (call) return; setTop(a.type === 'limit' && l ? { lot: l.index, amount: a.amount } : null); const r = await send(a); if (!r) return setTop(null); const log = r.log ?? [];
    if (log.length > 1 && !reducedMotion()) { const step = callPace(log.length); for (let i = 1; i <= log.length && live.current; i++) { setCall(log.slice(0, i)); const x = log[i - 1]!; await wait(x.kind !== 'sold' ? step : x.teamId === v.userTeamId ? 1200 : step * 2); } }
    if (live.current) { setCall(null); commit(r.run); }
  };
  const goRef = useRef(go); goRef.current = go;
  if (!l) return <Frame title="Next lot"><Empty>The next player is on the way.</Empty></Frame>;
  const last = call?.at(-1), pid = last?.playerId ?? l.playerId, p = db.players.get(pid)!, sameLot = pid === l.playerId, lotCalls = call?.filter(c => (c.playerId ?? l.playerId) === pid) ?? [], best = [...lotCalls].reverse().find(c => c.amount !== undefined);
  const climbing = !!call && sameLot && top !== null, passed = !call && top?.lot === l.index && l.high >= top.amount ? top.amount : undefined;
  const lotNo = l.index + [...new Set([l.playerId, ...(call ?? []).map(c => c.playerId ?? l.playerId)])].indexOf(pid);
  const high = best?.amount ?? (sameLot ? l.high : 0), who = best?.teamId ?? (sameLot ? l.highTeamId : null), off = busy || !!call;
  const closed = last?.kind === 'sold' || last?.kind === 'unsold';
  const status = last?.kind === 'sold' ? last.teamId === v.userTeamId ? `You win ${p.name}` : `Sold to ${nameOf(v, last.teamId)}` : last?.kind === 'unsold' ? 'Not sold' : who ? nameOf(v, who) : 'No bid yet';
  return <Frame title={`Lot ${lotNo} of ${l.total}`} help={`You have ${nf(v.budget)}. Open: ${v.openPositions.join(', ')}.`} side={<><h2>Budgets</h2><ul className="rows budgets"><li className={who === v.userTeamId ? 'high' : ''}><span className="you">You</span><small>{v.lineup.length} of 7</small><b>{nf(v.budget)}</b></li>{v.rivals.map(r => <li key={r.id} className={who === r.id ? 'high' : ''}><span><TeamText n={r.name} /></span><small>{r.lineup.length} of 7</small><b>{nf(r.budget)}</b></li>)}</ul><Squad v={v} /></>}>
    <Reveal key={pid} at={600} hints={[POS[p.pos], <TeamText n={teamName(p)} />]} star={p.total >= STAR}><div className="panel lot"><div className="lot-head"><Headshot player={p} size={72} /><div><h3>{p.name}</h3><p className="muted">{POS[p.pos]}, <TeamText n={teamName(p)} /></p></div><span className="total">{p.total}</span></div><StatRow stats={p.stats} big />
      <p className="fine">{boostLine(v.lineup, p, v.coachId) ?? 'No boost with your team yet'}</p></div></Reveal>
    <div className="bid"><p className="price" aria-live="polite"><span className="label">{closed ? 'Final price' : 'Current bid'}</span><b key={high} className="tick">{high ? nf(high) : `From ${db.config.auction.minBid}`}</b><span className={who === v.userTeamId ? 'you' : 'muted'}>{status}</span></p>
      {climbing ? <Climb price={high} limit={top.amount} /> : <Countdown key={l.deadline + l.high + l.index} deadline={l.deadline} paused={off} label={closed ? 'Closed' : 'Bidding'} onZero={() => void goRef.current({ type: 'pass' })} />}
      {l.canBid ? <><div className="bid-main"><button className="btn primary big" disabled={off} onClick={() => go({ type: 'bid', amount: l.minNext })}>Bid {nf(l.minNext)}</button><button className="btn big" disabled={off} onClick={() => go({ type: 'pass' })}>Pass</button></div>
          <LimitBid key={l.index} min={l.minNext} max={v.maxBid} busy={off} passed={passed} onBid={amount => void go({ type: 'limit', amount })} /></> : <><p className="muted">{l.reason ?? 'You cannot bid on this lot.'}</p><div className="bid-main"><button className="btn primary big" disabled={off} onClick={() => go({ type: 'pass' })}>Continue</button></div></>}</div>
    <details className="fold"><summary>Sold ({v.sold.length})</summary><Sold v={v} /></details>
    <details className="fold"><summary>Opponents' teams</summary>{v.rivals.map(r => <details className="squad" key={r.id}><summary><span className="grow"><strong><TeamText n={r.name} /></strong><small>{r.personality}</small></span><small>{r.lineup.length} of 7</small></summary><Built t={r} built={r.built} mode="auction" /></details>)}</details>
    <details className="fold"><summary>Still to come</summary><ul className="rows budgets">{POSITIONS.map(k => <li key={k}><span>{POS[k]}</span><b>{v.upcoming[k]}</b></li>)}</ul></details></Frame>;
}
const Sold = ({ v }: { v: AuctionView }) => v.sold.length ? <ul className="rows sold">{[...v.sold].reverse().map(s => { const p = db.players.get(s.playerId); return p && <li key={s.playerId}><PlayerName player={p} /><small className={s.teamId === v.userTeamId ? 'you' : ''}><TeamText n={nameOf(v, s.teamId)} /></small><b>{nf(s.price)}</b></li>; })}</ul> : <p className="muted">Nothing yet.</p>;
/** Counts to the server's deadline on the server's clock, and passes once when it runs out. */
function Countdown({ deadline, paused, label, onZero }: { deadline: string; paused: boolean; label: string; onZero: () => void }) {
  const end = Date.parse(deadline), total = db.config.auction.timerSeconds, [left, set] = useState(() => (end - serverNow()) / 1000), fired = useRef(false), cb = useRef(onZero); cb.current = onZero;
  useEffect(() => { if (paused) return; const tick = () => { const s = (end - serverNow()) / 1000; set(s); if (s <= 0 && !fired.current) { fired.current = true; cb.current(); } }; tick(); const t = setInterval(tick, 200); return () => clearInterval(t); }, [end, paused]);
  const s = Math.max(0, Math.ceil(left));
  return <div className="countdown" role="timer" aria-label={paused ? label : `${s} seconds to bid`}><span className="bar"><i style={{ width: `${paused ? 0 : Math.max(0, Math.min(100, left / total * 100))}%` }} /></span><b className={!paused && s <= 5 ? 'bad' : ''}>{paused ? label : `${s} s`}</b></div>;
}
function Free({ v, act, busy }: RunApi & { v: AuctionView }) {
  const [open, setOpen] = useState<Player | null>(null), ps = v.freeAgents.map(id => db.players.get(id)!).filter(Boolean), min = db.config.auction.minBid;
  return <Frame wide title="Sign free agents" help={`${plural(7 - v.lineup.length, 'slot')} to fill. Each costs ${min}. Open: ${v.openPositions.join(', ')}.`} side={<Squad v={v} />}><PlayerTable players={ps} lineup={v.lineup} coachId={v.coachId} onOpen={setOpen} />
    {open && <PlayerDialog player={open} teammates={teammatesIn(open, squadOf(v))} onClose={() => setOpen(null)}><Gains lineup={v.lineup} p={open} coachId={v.coachId} /><div className="dialog-act"><span className="muted">{slotNote(v.lineup, open) ?? 'No open slot.'}</span><button className="btn primary" disabled={busy || !slotNote(v.lineup, open)} onClick={async () => { if (await act({ type: 'sign', playerId: open.id })) setOpen(null); }}>Sign {open.name}</button></div></PlayerDialog>}</Frame>;
}
