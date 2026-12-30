/** Create: one silhouette that fills in as attributes are taken, then a table of offer letters. */
import { useState } from 'react';
import type { CreateView, TakeKey } from '../../../shared/api.ts';
import type { Pos, Stats } from '../../../shared/types.ts';
import { db } from '../../../shared/db.ts';
import { POSITIONS } from '../../../shared/roster.ts';
import { Crest, Portrait } from '../art.tsx';
import type { RunApi } from '../pages/run.tsx';
import { Bar, Choice, plural, POS, Radar, school, Section, STAT, STATS, tint, YEAR } from '../ui.tsx';
import { Reel } from './shared.tsx';

const KEY: Record<TakeKey, string> = { ...STAT, height: 'Height', weight: 'Weight' }, KEYS: TakeKey[] = [...STATS, 'height', 'weight'];
const unit = (k: TakeKey, v: number) => k === 'height' ? `${v} cm` : k === 'weight' ? `${v} kg` : String(v);
const HELP: Record<Pos, string> = { S: 'Setters live on technique. Speed gets them under a bad pass.', OH: 'Outside hitters attack and pass: power, technique, jump and speed.', OPP: 'Opposites score. Power and jump first, then serve.', MB: 'Middles need jump and speed. Height helps the block a little.', LI: 'Liberos never attack or serve. Technique, speed and stamina are everything.' };
export default function Create(api: RunApi) {
  const v = api.run.view as CreateView;
  if (api.run.step === 'setup') return <Setup {...api} />;
  if (api.run.step === 'sign') return <Offers {...api} v={v} />;
  return <Lab {...api} v={v} />;
}
function Setup({ act, busy }: RunApi) {
  const [name, setName] = useState(''), [pos, setPos] = useState<Pos>('OH'), [year, setYear] = useState<'1' | '2' | '3'>('1');
  return <div className="page"><div className="setup"><form className="form" onSubmit={e => { e.preventDefault(); void act({ type: 'setup', name: name.trim(), pos, year: Number(year) as 1 | 2 | 3 }); }}><h2>Who are you?</h2>
      <label>Player name<input required minLength={2} maxLength={24} value={name} onChange={e => setName(e.target.value)} autoComplete="off" /></label>
      <fieldset><legend>Position</legend><Choice label="Position" value={pos} onChange={setPos} options={POSITIONS.map(p => ({ id: p, name: POS[p] }))} /><p>{HELP[pos]}</p></fieldset>
      <fieldset><legend>Year</legend><Choice label="Year" value={year} onChange={setYear} options={(['1', '2', '3'] as const).map(y => ({ id: y, name: YEAR[Number(y)]! }))} /><p>Younger players show schools more potential. Older ones make better captains.</p></fieldset>
      <button className="btn primary big" disabled={busy}>Start spinning</button></form><div className="blank"><Silhouette name={name || 'New recruit'} pos={pos} taken={[]} total={1} /></div></div></div>;
}
function Silhouette({ name, pos, taken, total }: { name: string; pos: Pos; taken: CreateView['taken']; total: number }) {
  const h = taken.find(t => t.key === 'height')?.value ?? 183, w = taken.find(t => t.key === 'weight')?.value ?? 75;
  return <Portrait player={{ id: 'custom-' + name, name, schoolId: '', number: 1, pos, height: h, weight: w }} size={220} reveal={Math.min(.999, taken.length / total)} />;
}
function Lab({ v, act, busy, run }: RunApi & { v: CreateView }) {
  const [seen, setSeen] = useState<string | undefined>(run.step === 'take' ? v.landed : undefined), p = v.landed ? db.players.get(v.landed) : undefined, rolling = run.step === 'take' && !!v.reel && seen !== v.landed, keys = KEYS.filter(k => k !== 'srv' || v.pos !== 'LI');
  const have = (k: TakeKey) => v.taken.find(t => t.key === k), again = v.taken.length === keys.length, first = run.step === 'spin' && v.taken.length === 0;
  return <div className="floor lab"><div className="floor-in lab-in">
    <div className="lab-main"><p>Spin {Math.min(v.spinsTotal, v.spinsUsed + (run.step === 'spin' ? 1 : 0))} of {v.spinsTotal}. {plural(v.rerollsLeft, 'reroll')} left.</p>
      {rolling ? <><h2>Who will it be?</h2><Reel items={v.reel!} label="Characters sliding past" ms={1700} onDone={() => setSeen(v.landed)} render={id => { const x = db.players.get(id); return x ? <><Portrait player={x} size={104} /><b>{x.name}</b></> : null; }} /></>
        : run.step === 'take' && p ? <><div className="landed" style={tint(p.schoolId)}><Portrait player={p} size={120} /><div><h2 aria-live="polite">{p.name}</h2><p>{POS[p.pos]}, {school(p.schoolId)?.name}, {p.total} overall</p></div></div>
          <p>{again ? 'Bonus spin: everything is open again. A stat only changes if this one is higher. Height and weight always change.' : 'Take one attribute. Your choice is final, and the rest of this character is gone.'}</p>
          <div className="takes">{keys.map(k => { const n = k === 'height' || k === 'weight' ? p[k] : p.stats[k], t = have(k), can = v.remaining.includes(k); return <button key={k} type="button" disabled={busy || !can} onClick={() => act({ type: 'take', key: k })}><span>{KEY[k]}</span><b>{unit(k, n)}</b><small>{t ? again ? `You have ${unit(k, t.value)}` : 'Already taken' : 'Take this'}</small></button>; })}</div>
          <button className="btn onteal" disabled={busy || !v.rerollsLeft} onClick={() => act({ type: 'reroll' })}>{v.rerollsLeft ? 'Reroll this character' : 'No rerolls left'}</button></>
        : <><h2>{first ? 'Your sheet is blank' : again ? 'One bonus spin left' : 'Next character'}</h2><p>{first ? HELP[v.pos ?? 'OH'] : again ? 'Your sheet is full. This last spin can improve one attribute.' : `Still to take: ${v.remaining.map(k => KEY[k].toLowerCase()).join(', ')}.`}</p><button className="btn primary big" disabled={busy} onClick={() => { setSeen(undefined); void act({ type: 'spin' }); }}>Spin</button></>}</div>
    <div className="card-build"><div className="card-top"><Silhouette name={v.name ?? 'New recruit'} pos={v.pos ?? 'OH'} taken={v.taken} total={keys.length} /><div><h2>{v.name}</h2><p>{POS[v.pos ?? 'OH']}, {YEAR[v.year ?? 1]?.toLowerCase()}</p></div></div>
      <dl className="bars">{keys.map(k => { const t = have(k); return <div key={k} className={t ? '' : 'blank-row'}><dt>{KEY[k]}</dt><dd>{t ? <>{k === 'height' || k === 'weight' ? <span className="grow" /> : <Bar value={t.value} color="#F08A4B" />}<b>{unit(k, t.value)}</b><small className="from">{db.players.get(t.fromId)?.name}</small></> : <span>Take this from a character</span>}</dd></div>; })}</dl></div></div></div>;
}
function Offers({ v, act, busy }: RunApi & { v: CreateView }) {
  const p = v.built!; return <div className="page wide"><div className="signing"><Section title={`${plural(v.offers?.length ?? 0, 'school')} want you`}><p>Stronger schools surround you with better team-mates, but another coach may suit you more. You can sign one letter, and signing is final.</p><ul className="letters">{v.offers?.map(o => { const s = school(o.schoolId), c = [...db.coaches.values()].find(x => x.schoolId === o.schoolId); return <li key={o.schoolId} style={tint(o.schoolId)}><header><Crest school={s} size={56} /><div><h3>{s?.name}</h3><p>{o.tier}, team rating {o.strength.toFixed(1)}</p></div></header><p>Dear {p.name}, {o.pitch}</p><p>{c && `${c.name} would be your coach. `}{o.recruitBoost ? `Team-mates train up by ${o.recruitBoost} on every stat.` : 'No extra training for team-mates.'}</p><button className="btn primary" disabled={busy} onClick={() => act({ type: 'offer', schoolId: o.schoolId })}>Sign with {s?.short}</button></li>; })}</ul></Section>
    <div className="signee"><Portrait player={{ ...p, schoolId: '' }} size={160} /><h2>{p.name}</h2><p>{POS[p.pos]}, {p.height} cm, {p.weight} kg<br /><b>{p.total}</b> overall, <b>{v.potential}</b> potential</p><Radar stats={p.stats as Stats} /></div></div></div>;
}
