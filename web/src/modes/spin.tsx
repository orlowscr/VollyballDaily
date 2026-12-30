/** Spin: a school reel, then a wheel that comes to rest where the server already landed. */
import { useEffect, useRef, useState } from 'react';
import type { ActionResponse, SpinView } from '../../../shared/api.ts';
import { db, playSchools } from '../../../shared/db.ts';
import { activeSynergies } from '../../../shared/synergy.ts';
import { Crest, Portrait } from '../art.tsx';
import { onColor } from '../color.ts';
import { TeamCourt } from '../court.tsx';
import type { RunApi } from '../pages/run.tsx';
import { ActiveList, Loading, plural, reducedMotion, school, Section, SquadLine } from '../ui.tsx';
import { Reel } from './shared.tsx';

type Item = SpinView['wheel'][number];
const label = (i: Item) => (i.type === 'player' ? db.players.get(i.id)?.name : db.coaches.get(i.id)?.name) ?? i.id;
const schoolOf = (i: Item) => (i.type === 'player' ? db.players.get(i.id)?.schoolId : db.coaches.get(i.id)?.schoolId) ?? '';
export default function Spin({ run, send, commit, busy }: RunApi) {
  const v = run.view as SpinView, [anim, setAnim] = useState<{ kind: 'reel' | 'wheel'; res: ActionResponse } | null>(null), [won, setWon] = useState<Item | null>(null);
  const pull = async () => { const res = await send({ type: 'pull' }); if (!res) return; setWon(null); if ((res.run.view as SpinView).lastSchool) setAnim({ kind: 'reel', res }); else commit(res.run); };
  const spin = async () => { const res = await send({ type: 'spin' }); if (!res) return; if ((res.run.view as SpinView).lastSpin) setAnim({ kind: 'wheel', res }); else commit(res.run); };
  const land = () => { const a = anim; if (!a) return; if (a.kind === 'wheel') setWon((a.res.run.view as SpinView).lastSpin!); setAnim(null); commit(a.res.run); };
  const next = anim?.res.run.view as SpinView | undefined, s = school(v.schoolSpun), players = v.lineup.map(l => l.player), last = won?.type === 'player' ? db.players.get(won.id) : undefined, left = 7 - v.lineup.length;
  return <><div className="floor arcade"><div className="floor-in spin-in">
      <div className="spin-stage">
        {run.step === 'school' ? <><h2 aria-live="polite">{won ? `${label(won)} ${won.type === 'coach' ? 'will coach your team' : 'joins your team'}` : 'Pull a school'}</h2>
          {anim?.kind === 'reel' ? <Reel items={next!.lastSchool!.reel} label="Schools sliding past" onDone={land} render={id => <><Crest school={school(id)} size={84} /><b>{school(id)?.short}</b></>} />
            : <div className="reel idle">{won ? last ? <Portrait player={last} size={150} /> : <Crest school={school(schoolOf(won))} size={120} /> : <div className="reel-strip still">{playSchools().slice(0, 7).map(x => <div className="reel-cell" key={x.id}><Crest school={x} size={84} /><b>{x.short}</b></div>)}</div>}</div>}
          <button className="btn primary big" disabled={busy || !!anim} onClick={pull}>{anim ? 'Pulling' : v.lineup.length ? 'Pull the next school' : 'Pull a school'}</button><p>Every school that still has someone you can use is equally likely.</p></>
          : <><h2 aria-live="polite">{run.step === 'coachPull' ? 'One last spin for your coach' : s?.name}</h2><Wheel items={v.wheel} target={anim?.kind === 'wheel' ? next!.lastSpin!.id : null} onDone={land} />
            <button className="btn primary big" disabled={busy || !!anim} onClick={spin}>{anim ? 'Spinning' : 'Spin the wheel'}</button><p>{plural(v.wheel.length, 'name')} on this wheel, each equally likely. {run.step === 'wheel' && 'Players whose position is already full are left off.'}</p></>}
      </div>
      <div><h2>{v.teamName}</h2><p>{left ? `${plural(left, 'player')} to go` : 'Roster complete'}{v.coachId ? `. Coach ${db.coaches.get(v.coachId)?.name}` : '. No coach yet'}</p><TeamCourt small lineup={v.lineup} colors={school(v.schoolId)?.colors} /></div></div></div>
    <div className="page wide"><div className="two"><Section title="Active synergies"><ActiveList list={activeSynergies(players, v.coachId)} /></Section><Field v={v} /></div></div></>;
}
function Field({ v }: { v: SpinView }) {
  if (!v.field.length) return <Section title="Today's field"><Loading what="the field" /></Section>;
  const row = (f: SpinView['field'][number]) => <SquadLine key={f.teamId} t={f.team} aside={<small>{f.house ? 'House squad' : `By ${f.owner}`}{f.seed ? `, seed ${f.seed}` : ''}</small>} />, seeds = v.field.filter(f => f.seed), rest = v.field.filter(f => !f.seed), house = v.field.filter(f => f.house).length;
  return <Section title="Today's field"><p>{house === v.field.length ? 'Nobody submitted a squad yesterday, so the game generated all of these. They are marked as house squads.' : `Submitted by players yesterday.${house ? ` ${plural(house, 'house squad')} made by the game ${house === 1 ? 'fills' : 'fill'} the gaps.` : ''}`}</p>
    <h3>Seeded into the round of 16</h3><div className="stack">{seeds.map(row)}</div><h3>In qualifying with you</h3><div className="stack">{rest.map(row)}</div></Section>;
}
/** Names must fit between the rim and the hub. */
const fitName = (n: string) => { if (n.length <= 17) return n; const w = n.split(' '), t = w.length > 1 ? `${w[0]![0]}. ${w.slice(1).join(' ')}` : n; return t.length <= 17 ? t : t.slice(0, 16) + '…'; };
const R = 190;
const pt = (a: number, r: number) => `${(200 + Math.sin(a) * r).toFixed(2)} ${(200 - Math.cos(a) * r).toFixed(2)}`;
export function Wheel({ items, target, onDone }: { items: Item[]; target: string | null; onDone: () => void }) {
  const g = useRef<SVGGElement>(null), done = useRef(onDone); done.current = onDone; const n = items.length, step = Math.PI * 2 / n;
  useEffect(() => {
    if (!target || !g.current) return; const i = items.findIndex(x => x.id === target), wobble = ((i * 37 + n * 11) % 60 / 100 - .3) * .9, deg = 360 * 6 - (i + wobble) * 360 / n, ms = reducedMotion() ? 0 : 4600;
    const a = g.current.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${deg}deg)` }], { duration: ms, easing: 'cubic-bezier(.13,.66,.12,1)', fill: 'forwards' });
    const t = setTimeout(() => done.current(), ms + 800); return () => { clearTimeout(t); a.cancel(); };
  }, [target, items, n]);
  const multi = new Set(items.map(schoolOf)).size > 1;
  return <svg className="wheel" viewBox="0 0 400 400" role="img" aria-label={`Wheel with ${items.map(label).join(', ')}`}><g ref={g} style={{ transformOrigin: '200px 200px', transformBox: 'view-box' }}>
      {items.map((it, i) => { const c = school(schoolOf(it))?.colors ?? ['#0F5C66', '#FFFFFF'], coach = it.type === 'coach' && !multi, fill = coach ? '#F7CB2D' : multi ? c[0] : i % 2 ? c[1] : c[0], a = i * step, deg = a * 180 / Math.PI;
        return <g key={it.id}>{n === 1 ? <circle cx="200" cy="200" r={R} fill={fill} /> : <path d={`M200 200L${pt(a - step / 2, R)}A${R} ${R} 0 ${step > Math.PI ? 1 : 0} 1 ${pt(a + step / 2, R)}Z`} fill={fill} stroke="#fff" strokeWidth="3" />}
          <text transform={`rotate(${deg} 200 200) translate(200 37) rotate(90)`} dominantBaseline="central" fontSize="17" fontWeight="700" style={{ fontStretch: '64%' }} fill={onColor(fill)}>{fitName(label(it))}{coach ? ', coach' : it.type === 'player' ? ` ${db.players.get(it.id)?.pos}` : ''}</text></g>; })}
      <circle cx="200" cy="200" r={R} fill="none" stroke="#fff" strokeWidth="8" /><circle cx="200" cy="200" r="24" fill="#1C2C5B" stroke="#fff" strokeWidth="5" /></g>
    <path d="M182 0H218L200 34Z" fill="#F7CB2D" stroke="#1C2C5B" strokeWidth="4" strokeLinejoin="round" /></svg>;
}
