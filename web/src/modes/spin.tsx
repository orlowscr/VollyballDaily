/** Spin: a team reel, then a wheel that comes to rest where the server already landed. */
import { useEffect, useRef, useState } from 'react';
import type { ActionResponse, SpinView } from '../../../shared/api.ts';
import { db, playSchools } from '../../../shared/db.ts';
import type { RunApi } from '../pages/run.tsx';
import { CoachFacts, CoachName, plural, PlayerCard, school, SquadLine, TeamText } from '../ui.tsx';
import { flick, roll, travel } from './roll.ts';
import { boostLine, Built, Frame, Reel, Squad } from './shared.tsx';

type Item = SpinView['wheel'][number];
const label = (i: Item) => (i.type === 'player' ? db.players.get(i.id)?.name : db.coaches.get(i.id)?.name) ?? i.id;
export default function Spin({ run, send, commit, busy }: RunApi) {
  const v = run.view as SpinView, [anim, setAnim] = useState<{ kind: 'reel' | 'wheel'; res: ActionResponse } | null>(null), [won, setWon] = useState<Item | null>(null);
  const pull = async () => { const res = await send({ type: 'pull' }); if (!res) return; setWon(null); if ((res.run.view as SpinView).lastSchool) setAnim({ kind: 'reel', res }); else commit(res.run); };
  const spin = async () => { const res = await send({ type: 'spin' }); if (!res) return; if ((res.run.view as SpinView).lastSpin) setAnim({ kind: 'wheel', res }); else commit(res.run); };
  const land = () => { const a = anim; if (!a) return; if (a.kind === 'wheel') setWon((a.res.run.view as SpinView).lastSpin!); setAnim(null); commit(a.res.run); };
  const next = anim?.res.run.view as SpinView | undefined, left = 7 - v.lineup.length, picking = run.step === 'school';
  const p = won?.type === 'player' ? db.players.get(won.id) : undefined, c = won?.type === 'coach' ? db.coaches.get(won.id) : undefined, before = p ? v.lineup.filter(l => l.player.id !== p.id) : v.lineup;
  const title = picking ? anim ? 'Pulling a team' : p ? `${p.name} joins you` : c ? `${c.name} is your coach` : 'Pull a team' : run.step === 'coachPull' ? 'Spin for your coach' : school(v.schoolSpun)?.name;
  return <Frame title={title} help={picking ? left ? `${plural(left, 'player')} to go.` : 'Your seven are complete.' : `${plural(v.wheel.length, 'name')}, all equally likely.`} side={<Squad v={v} />}>
    {picking ? <>{anim?.kind === 'reel' ? <Reel items={next!.lastSchool!.reel} label="Teams sliding past" onDone={land} render={id => <strong><TeamText n={school(id)?.name} /></strong>} />
        : p ? <div className="got"><PlayerCard player={p} note={boostLine(before, p, v.coachId) ?? 'No boost yet'} /></div> : c ? <div className="got panel stack"><CoachName coach={c} /><CoachFacts coach={c} /></div> : <div className="reel still"><span className="muted">{playSchools().length} teams, then a wheel of their players</span></div>}
        <div className="row more"><button className="btn primary big" disabled={busy || !!anim} onClick={pull}>{won ? 'Pull the next team' : 'Pull a team'}</button></div></>
      : <><Wheel items={v.wheel} target={anim?.kind === 'wheel' ? next!.lastSpin!.id : null} onDone={land} /><div className="row more center"><button className="btn primary big" disabled={busy || !!anim} onClick={spin}>Spin</button></div></>}
    {v.field.length > 0 && <details className="fold"><summary>Today's opponents ({v.field.length})</summary>{v.field.map(f => <SquadLine key={f.teamId} t={f.team} aside={<small>{f.house ? 'Computer' : f.owner}{f.seed ? `, seed ${f.seed}` : ''}</small>}><Built t={f.team} built={f.built} mode="spin" bare /></SquadLine>)}</details>}</Frame>;
}
/** Names must fit between the rim and the hub. */
const fitName = (n: string) => { if (n.length <= 17) return n; const w = n.split(' '), t = w.length > 1 ? `${w[0]![0]}. ${w.slice(1).join(' ')}` : n; return t.length <= 17 ? t : t.slice(0, 16) + '…'; };
const R = 196, pt = (a: number, r: number) => `${(200 + Math.sin(a) * r).toFixed(2)} ${(200 - Math.cos(a) * r).toFixed(2)}`;
const code = (i: Item) => i.type === 'player' ? db.players.get(i.id)?.pos ?? '' : '';
export function Wheel<T extends { id: string }>({ items, target, onDone, name = label as unknown as (i: T) => string, tag = code as unknown as (i: T) => string }: { items: T[]; target: string | null; onDone: () => void; name?: (i: T) => string; tag?: (i: T) => string }) {
  const g = useRef<SVGGElement>(null), pin = useRef<SVGPathElement>(null), skip = useRef(() => {}), done = useRef(onDone), [rest, setRest] = useState(false); done.current = onDone; const n = items.length, step = Math.PI * 2 / n;
  useEffect(() => {
    setRest(false); if (!target || !g.current) return; const i = items.findIndex(x => x.id === target), wobble = ((i * 37 + n * 11) % 60 / 100 - .3) * .9, each = 360 / n, deg = 360 * 5 - (i + wobble) * each, el = g.current; let at = 0;
    const r = roll(3400, 800, u => { const x = deg * travel(u, Math.min(each * .15, 5) / deg), k = Math.floor(x / each + .5); el.style.transform = `rotate(${x}deg)`; if (k !== at && u < 1) flick(pin.current, -26); at = k; }, () => setRest(true), () => done.current());
    skip.current = r.skip; return () => { r.stop(); skip.current = () => {}; el.style.transform = ''; };
  }, [target, items, n]);
  return <svg className="wheel" onClick={() => skip.current()} viewBox="0 0 400 412" role="img" aria-label={`Wheel with ${items.map(name).join(', ')}`}><g transform="translate(0 12)"><g ref={g} style={{ transformOrigin: '200px 200px', transformBox: 'view-box' }}>
      {items.map((it, i) => { const a = i * step, hit = rest && it.id === target, cls = `${hit ? 'hit' : i % 2 ? 'odd' : 'even'}`;
        return <g key={it.id} className={cls}>{n === 1 ? <circle cx="200" cy="200" r={R} /> : <path d={`M200 200L${pt(a - step / 2, R)}A${R} ${R} 0 ${step > Math.PI ? 1 : 0} 1 ${pt(a + step / 2, R)}Z`} />}
          <text transform={`rotate(${a * 180 / Math.PI} 200 200) translate(200 16) rotate(90)`} dominantBaseline="central">{fitName(name(it))} {tag(it)}</text></g>; })}
      <circle className="hub" cx="200" cy="200" r="16" /></g></g><path className="pin" ref={pin} style={{ transformOrigin: '200px 0px', transformBox: 'view-box' }} d="M190 0H210L200 22Z" /></svg>;
}
