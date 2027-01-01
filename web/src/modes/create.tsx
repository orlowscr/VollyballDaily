/** Create: a spin for height and weight, six spins, one stat from each character, then the offers. */
import { useState } from 'react';
import type { CreateView, TakeKey } from '../../../shared/api.ts';
import type { Pos } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { POSITIONS } from '../../../shared/roster.ts';
import type { RunApi } from '../pages/run.tsx';
import { bodyLine, Choice, plural, PlayerCard, PlayerName, POS, school, STAT, STATS, teamName, Headshot, outOf5, TeamText } from '../ui.tsx';
import { BodySpin } from './body.tsx';
import { ActBar, Frame, Reel } from './shared.tsx';

const HELP: Record<Pos, string> = { S: 'Technique and game sense matter most.', OH: 'Needs a bit of everything: power, technique, speed.', OPP: 'Power and jump matter most.', MB: 'Jump and speed matter most.', LI: 'Technique, game sense and speed. Never attacks.' };
export default function Create(api: RunApi) {
  const v = api.run.view as CreateView;
  if (api.run.step === 'setup') return <Setup {...api} />;
  if (api.run.step === 'sign') return <Offers {...api} v={v} />;
  return <Lab {...api} v={v} />;
}
function Setup({ act, busy }: RunApi) {
  const [name, setName] = useState(''), [pos, setPos] = useState<Pos>('OH');
  return <Frame title="Create your player"><form className="form" onSubmit={e => { e.preventDefault(); void act({ type: 'setup', name: name.trim(), pos }); }}>
    <label>Name<input required minLength={2} maxLength={24} value={name} onChange={e => setName(e.target.value)} autoComplete="off" /></label>
    <div className="stack tight"><span className="label">Position</span><Choice label="Position" value={pos} onChange={setPos} options={POSITIONS.map(p => ({ id: p, name: POS[p] }))} /><p className="fine">{HELP[pos]}</p></div>
    <button className="btn primary" disabled={busy}>Start</button></form></Frame>;
}
/** Your player filling up, one stat at a time. */
function Sheet({ v, hide }: { v: CreateView; /** the spin for it is still rolling */ hide?: boolean }) {
  const sum = v.taken.reduce((a, t) => a + t.value, 0);
  return <><h2>{v.name}</h2><p className="muted">{POS[v.pos ?? 'OH']}</p>{v.body && !hide && <p className="muted">{bodyLine(v.body)}</p>}<ul className="rows took">{STATS.map(k => { const t = v.taken.find(x => x.key === k), from = t && db.players.get(t.fromId); return <li key={k}><span className="label">{k.toUpperCase()}</span><b>{t?.value ?? '–'}</b><span>{from ? <>{from.name}<small>, <TeamText n={teamName(from)} /></small></> : <span className="muted">Open</span>}</span></li>; })}
    <li><span className="label">Total</span><b>{sum}</b><span className="muted">of 30</span></li></ul></>;
}
function Lab({ v, act, busy, run }: RunApi & { v: CreateView }) {
  const taking = run.step === 'take', [seen, setSeen] = useState<string | undefined>(taking ? v.landed : undefined), p = v.landed ? db.players.get(v.landed) : undefined, rolling = taking && !!v.reel && seen !== v.landed, [met, setMet] = useState(!!v.body);
  const have = (k: TakeKey) => v.taken.find(t => t.key === k), n = Math.min(v.spinsTotal, v.spinsUsed + (taking ? 0 : 1));
  if (run.step === 'body' || (run.step === 'spin' && v.bodyReel)) { const wait = !!v.body && !met;
    return <Frame title={wait ? 'Spinning' : v.body ? 'Your height and weight' : 'Spin for height and weight'} help={wait ? 'Who will it be?' : 'For your player\'s card. They do not change his ratings.'} side={<Sheet v={v} hide={wait} />}>
      <BodySpin body={v.body} reel={v.bodyReel} rolling={wait} onRest={() => setMet(true)} busy={busy} next="Spin for your first stat" onSpin={() => void act({ type: 'spin' })} onNext={() => { setSeen(undefined); void act({ type: 'spin' }); }}
        small={id => { const x = db.players.get(id); return x ? <PlayerName player={x} /> : null; }} who={id => { const x = db.players.get(id)!; return <><Headshot player={x} size={72} /><div><h3>{x.name}</h3><p className="muted">{POS[x.pos]}, <TeamText n={teamName(x)} /></p></div></>; }} /></Frame>; }
  return <Frame title={rolling ? 'Spinning' : taking ? 'Take one stat' : `Spin ${n} of ${v.spinsTotal}`} help={rolling ? 'Who will it be?' : taking ? `Spin ${n} of ${v.spinsTotal}. Your choice is final.` : `Still open: ${v.remaining.map(k => k.toUpperCase()).join(', ')}.`} side={<Sheet v={v} />}>
    {rolling ? <Reel items={v.reel!} label="Characters sliding past" ms={1700} onDone={() => setSeen(v.landed)} render={id => { const x = db.players.get(id); return x ? <PlayerName player={x} /> : null; }} />
      : taking && p ? <><div className="panel landed"><div className="lot-head"><Headshot player={p} size={72} /><div><h3>{p.name}</h3><p className="muted">{POS[p.pos]}, <TeamText n={teamName(p)} /></p></div><span className="total">{p.total}</span></div>
          <div className="takes">{STATS.map(k => { const t = have(k), can = v.remaining.includes(k); return <button key={k} type="button" disabled={busy || !can} onClick={() => act({ type: 'take', key: k })} aria-label={`${STAT[k]} ${p.stats[k]}${can ? '' : `, you have ${t?.value}`}`}><i>{k.toUpperCase()}</i><b>{p.stats[k]}</b><small>{can ? 'Take' : t ? `Have ${t.value}` : 'Taken'}</small></button>; })}</div></div>
          <div className="row more center"><button className="btn" disabled={busy || !v.rerollsLeft} onClick={() => act({ type: 'reroll' })}>Reroll ({v.rerollsLeft} left)</button></div></>
      : <><div className="reel still"><span className="muted">{v.taken.length ? `${plural(v.remaining.length, 'stat')} to go` : 'Land on a character, take one of his six stats'}</span></div><div className="row more"><button className="btn primary big" disabled={busy} onClick={() => { setSeen(undefined); void act({ type: 'spin' }); }}>Spin</button></div></>}</Frame>;
}
function Offers({ v, act, busy }: RunApi & { v: CreateView }) {
  const p = v.built!, [sel, setSel] = useState<string | null>(null), s = school(sel ?? undefined);
  return <Frame title="Choose a team" help={`${plural(v.offers?.length ?? 0, 'team')} want ${p.name}. Every team is a new random mix of characters.`} side={<><h2>Your player</h2><PlayerCard player={{ ...p, schoolId: '' }} />{p.body && <p className="muted">{bodyLine(p.body)}</p>}</>}>
    <div className="stack tight">{v.offers?.map(o => { const c = db.coaches.get(o.coachId); return <button key={o.schoolId} type="button" className={'choice-card' + (sel === o.schoolId ? ' on' : '')} aria-pressed={sel === o.schoolId} onClick={() => setSel(o.schoolId)}>
      <span className="offer-top"><strong><TeamText n={school(o.schoolId)?.name} /></strong><span>{outOf5(o.strength)} <small>out of 5</small></span></span><small>{o.pitch}{c && ` Coach ${c.name}${c.specialty ? `, ${c.specialty.toLowerCase()}` : ''}.`}</small><span className="mates">{o.squad.map(id => { const x = db.players.get(id)!; return <span key={id}><PlayerName player={x} /><b>{x.total}</b></span>; })}</span></button>; })}</div>
    <ActBar action={<button className="btn primary" disabled={busy || !s} onClick={() => s && act({ type: 'offer', schoolId: s.id })}>{s ? `Sign with ${s.short}` : 'Sign'}</button>}><span className="muted">{s ? s.name : 'Choose an offer'}</span></ActBar></Frame>;
}
