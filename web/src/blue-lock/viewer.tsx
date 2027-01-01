/** Watches one recorded match: pitch, controls, timeline and commentary. Everything shown stops at the moment being watched. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { commentate } from '../../../universes/blue-lock/commentary.ts';
import type { Ev, Line, Match } from '../../../universes/blue-lock/engine.ts';
import { TACTICS, type Player } from '../../../universes/blue-lock/rules.ts';
import { Choice, reducedMotion, Section, Tabs } from '../ui.tsx';
import { look, paint, viewFor, type View } from './draw.ts';
import { Chemistry, Club, Compare, Face, Five, Formation5, Name, PlayerDialog } from './parts.tsx';
import { MatchLeaders } from './stats.tsx';
import type { Live } from '../online/live.tsx';
type Speed = '1' | '2' | '4' | '8';
const clock = (t: number) => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t)) % 60).padStart(2, '0')}`;
export function Viewer({ m, you, stage, back, seed, live }: { m: Match; you: 0 | 1 | null; stage: string; back: ReactNode; seed?: string; live?: Live }) {
  const calm = useMemo(reducedMotion, []), [t, setT] = useState(0), [playing, setPlaying] = useState(!calm && !live), [together, setTogether] = useState(!!live), shared = useRef(live), [speed, setSpeed] = useState<Speed>('1'), [seen, setSeen] = useState(0), [tab, setTab] = useState<'stats' | 'top' | 'teams'>('stats'), [open, setOpen] = useState<Player | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), deck = useRef<HTMLDivElement>(null), view = useRef<View>(viewFor(360, 480)), now = useRef(0), style = useMemo(() => look(m, you, calm), [m, you, calm]);
  const said = useMemo(() => commentate(m), [m]), end = m.seconds, ended = t >= end, late = m.events.find(e => e.type === 'extra')?.t, shownEnd = late !== undefined && Math.max(t, seen) < late ? late : end, [l, r] = you === 1 ? [1, 0] as const : [0, 1] as const;
  const score = useMemo(() => m.events.findLast(e => e.type === 'goal' && e.t <= t)?.score ?? [0, 0] as [number, number], [m, t]);
  const draw = useCallback(() => { const c = canvas.current, x = c?.getContext('2d'); if (!c || !x) return; const d = Math.min(3, devicePixelRatio || 1); x.setTransform(d, 0, 0, d, 0, 0); paint(x, view.current, m, now.current, style); }, [m, style]);
  const go = useCallback((to: number) => { now.current = Math.max(0, Math.min(end, to)); setT(now.current); setSeen(s => Math.max(s, now.current)); draw(); }, [end, draw]);
  useEffect(() => { // the canvas follows its box
    const el = box.current!, fit = () => { const c = canvas.current; if (!c || !deck.current) return; const v = view.current = viewFor(el.clientWidth, innerHeight - (el.getBoundingClientRect().top + scrollY) - deck.current.offsetHeight - 8), d = Math.min(3, devicePixelRatio || 1); c.width = v.w * d; c.height = v.h * d; c.style.height = v.h + 'px'; draw(); };
    const o = new ResizeObserver(fit); o.observe(el); addEventListener('resize', fit); fit(); void document.fonts?.ready.then(fit); return () => { o.disconnect(); removeEventListener('resize', fit); };
  }, [draw]);
  useEffect(() => {
    if (!playing) return; let id = 0, last = performance.now(), told = 0; const rate = Number(speed);
    const step = (n: number) => { id = requestAnimationFrame(step); const dt = Math.min(100, n - last) / 1000 * rate; last = n; if (document.hidden) return; const was = now.current; now.current = Math.min(end, was + dt);
      if (!calm || m.events.some(e => e.t > was && e.t <= now.current)) draw(); if (n - told > 120 || now.current >= end) { told = n; setT(now.current); setSeen(s => Math.max(s, now.current)); } if (now.current >= end) { setPlaying(false); draw(); } };
    id = requestAnimationFrame(step); return () => cancelAnimationFrame(id);
  }, [playing, speed, end, m, calm, draw]);
  shared.current = live;
  useEffect(() => { // online: the moment comes from the clock both players share
    if (!together) return; let id = 0, told = 0; const step = (n: number) => { id = requestAnimationFrame(step); if (document.hidden) return; const to = Math.max(0, Math.min(end, shared.current!.now() / 1000)), was = now.current; if (to === was) return; now.current = to;
      if (!calm || m.events.some(e => e.t > was && e.t <= to)) draw(); if (n - told > 120 || to >= end) { told = n; setT(to); setSeen(s => Math.max(s, to)); } if (to >= end) { setTogether(false); draw(); } };
    id = requestAnimationFrame(step); return () => cancelAnimationFrame(id);
  }, [together, end, m, calm, draw]);
  const lines = said.filter(x => x.t <= t), latest = lines.at(-1), men = [...m.teams[0].players, ...m.teams[1].players], goals = m.events.filter((e): e is Ev & { p: number } => e.type === 'goal' && e.t <= Math.max(seen, t));
  const name = (s: 0 | 1) => <Club name={m.teams[s].name} color={m.teams[s].color} you={you === s} />;
  return <div className="match bl"><h1 className="sr">{m.teams[l].name} against {m.teams[r].name}, {stage}</h1>
    <div className="score">{[l, r].map((s, i) => <div key={s} className={`score-team s${i}` + (you === s ? ' mine' : '')}><strong><i className="kit-dot" style={{ background: style.colors[s] }} />{name(s)}</strong><small>{TACTICS[m.teams[s].tactic].name}</small></div>)}
      <p className="score-num"><b>{score[l]}</b><i>–</i><b>{score[r]}</b></p><p className="score-sets">{stage}, {ended ? 'full time' : `${clock(t)}, ${late !== undefined && t >= late ? 'extra time, next goal wins' : t < m.half ? 'first half' : 'second half'}`}</p><p className="sr" aria-live="polite">{m.teams[l].name} {score[l]}, {m.teams[r].name} {score[r]}</p></div>
    <div className="arena"><div className="arena-main"><div className="court-box" ref={box}><canvas ref={canvas} onClick={() => ended || together ? undefined : setPlaying(!playing)} role="img" aria-label="Pitch with ten players. The commentary describes what happens." /></div>
      <div className="deck" ref={deck}><p className="news only-narrow">{latest?.text ?? 'The teams are ready.'}</p>
        <div className="timeline"><span>{clock(t)}</span><div className="track"><input type="range" disabled={together} aria-label="Match timeline" min={0} max={shownEnd} step={.2} value={Math.min(t, shownEnd)} aria-valuetext={`${clock(t)} of ${clock(shownEnd)}`} onChange={e => { const v = Number(e.target.value); go(v >= shownEnd - .2 && shownEnd === end ? end : v); }} />{goals.map(g => <i key={g.t} style={{ left: `${g.t / shownEnd * 100}%`, background: style.colors[g.side] }} title={`${men[g.p]!.short}, ${clock(g.t)}`} />)}</div><span>{ended ? 'Ended' : `${clock(shownEnd - t)} left`}</span></div>
        <div className="controls">{together ? live!.controls : <><button className={'btn' + (ended ? '' : ' primary')} onClick={() => { if (ended) go(0); setPlaying(ended || !playing); }}>{ended ? 'Watch again' : playing ? 'Pause' : 'Play'}</button><Choice<Speed> label="Speed" value={speed} onChange={setSpeed} options={(['1', '2', '4', '8'] as const).map(id => ({ id, name: id + 'x' }))} />
          <button className="btn" disabled={t === 0} onClick={() => { go(0); setPlaying(true); }}>Restart</button><button className="btn" disabled={ended} onClick={() => { setPlaying(false); go(end); }}>Skip match</button>{ended && back}</>}</div></div></div>
      <aside className="calls"><h2 className="label">Commentary</h2><ol>{lines.length ? [...lines].reverse().slice(0, ended ? 400 : 60).map(x => <li key={x.t + x.text} className={(x.big ? 'big' : '') + (you === x.side && !['half', 'extra', 'end'].includes(x.ev.type) ? ' mine' : '')} style={{ borderColor: style.colors[x.side] }}><small>{clock(x.t)}</small>{x.text}</li>) : <li>The teams are ready.</li>}</ol></aside></div>
    <div className="run-col">{ended && <Final m={m} l={l} r={r} name={name} />}
      <Tabs label="Match information" value={tab} onChange={setTab} options={[{ id: 'stats', name: ended ? 'Player stats' : 'So far' }, ...(ended ? [{ id: 'top' as const, name: 'Top players' }] : []), { id: 'teams', name: 'Teams' }]} />
      {tab === 'top' && ended ? <MatchLeaders m={m} me={you} /> : tab !== 'teams' ? ended ? <div className="split">{[l, r].map(s => <Box key={s} m={m} s={s} title={name(s)} />)}</div> : <SoFar m={m} t={t} l={l} r={r} name={name} />
        : <><Compare a={m.teams[l]} b={m.teams[r]} youA={you === l} youB={you === r} /><div className="split">{[l, r].map(s => <Section key={s} title={name(s)}><p className="fine near">{m.teams[s].formation}, {TACTICS[m.teams[s].tactic].name.toLowerCase()}.</p><Formation5 slots={m.teams[s].players} formation={m.teams[s].formation} color={m.teams[s].color} you={you === s} /><h3 className="near">Players</h3><Five side={m.teams[s]} onOpen={setOpen} /><h3 className="near">Chemistry</h3><Chemistry list={m.teams[s].players} /></Section>)}</div></>}
      {seed && <p className="fine more">Match seed {seed}. The same teams with the same seed play the same match.</p>}{!ended && !together && <div className="row more">{back}</div>}</div>
    {open && <PlayerDialog p={open} onClose={() => setOpen(null)} />}</div>;
}
type NameOf = (s: 0 | 1) => ReactNode;
function Table({ rows, l, r, name }: { rows: [string, string | number, string | number][]; l: 0 | 1; r: 0 | 1; name: NameOf }) { return <table className="compare"><thead><tr><th scope="col">{name(l)}</th><th scope="col"><span className="sr">Measure</span></th><th scope="col">{name(r)}</th></tr></thead><tbody>{rows.map(([n, a, b]) => <tr key={n}><td>{a}</td><th scope="row">{n}</th><td>{b}</td></tr>)}</tbody></table>; }
/** Counted from what has already happened. */
function SoFar({ m, t, l, r, name }: { m: Match; t: number; l: 0 | 1; r: 0 | 1; name: NameOf }) { const n = (type: Ev['type'], s: number) => m.events.reduce((x, e) => x + (e.type === type && e.side === s && e.t <= t ? 1 : 0), 0); return <Table l={l} r={r} name={name} rows={([['Goals', 'goal'], ['Shots', 'shot'], ['Runs into space', 'run'], ['Dribbles won', 'dribble'], ['Tackles', 'tackle'], ['Interceptions', 'intercept'], ['Blocked shots', 'block']] as const).map(([w, e]) => [w, n(e, l), n(e, r)])} />; }
function Final({ m, l, r, name }: { m: Match; l: 0 | 1; r: 0 | 1; name: NameOf }) {
  const sum = (s: number, k: keyof Line) => m.lines.slice(s * 5, s * 5 + 5).reduce((n, x) => n + x[k], 0), pc = (s: number) => `${Math.round(sum(s, 'completed') / Math.max(1, sum(s, 'passes')) * 100)}%`, best = [...m.teams[0].players, ...m.teams[1].players][m.best]!, b = m.lines[m.best]!, row = (w: string, k: keyof Line): [string, number, number] => [w, sum(l, k), sum(r, k)];
  return <div className="final"><div className="final-top"><h2>{m.winner === null ? 'It ends level' : <>{name(m.winner)} win</>} {m.score[l]}–{m.score[r]}</h2>{(m.decided || m.extra) && <p className="muted">{m.decided ? 'Level after extra time, decided by shots on target.' : 'Decided in extra time.'}</p>}</div>
    <div className="panel mvp"><Face p={best} size={56} /><div className="grow"><span className="label">MVP</span><Name p={best} /></div><span>{b.rating.toFixed(1)}</span></div>
    <Table l={l} r={r} name={name} rows={[['Possession', `${m.possession[l]}%`, `${m.possession[r]}%`], row('Shots', 'shots'), row('On target', 'onTarget'), row('Passes', 'passes'), ['Passes completed', pc(l), pc(r)], row('Dribbles won', 'dribbles'), row('Tackles', 'tackles'), row('Interceptions', 'intercepts'), row('Blocks', 'blocks'), ['Team overall', m.ratings[l], m.ratings[r]]]} /></div>;
}
const COLS: [string, string, keyof Line][] = [['G', 'goals', 'goals'], ['A', 'assists', 'assists'], ['SH', 'shots', 'shots'], ['DR', 'dribbles won', 'dribbles'], ['TK', 'tackles', 'tackles'], ['IN', 'interceptions', 'intercepts']];
function Box({ m, s, title }: { m: Match; s: 0 | 1; title: ReactNode }) {
  return <Section title={title}><div className="scroll box" tabIndex={0} role="region" aria-label={`${m.teams[s].name}, player stats`}><table><thead><tr><th scope="col">Player</th>{COLS.map(c => <th key={c[0]} scope="col" className="num"><abbr title={c[1]}>{c[0]}</abbr></th>)}<th scope="col" className="num">Rating</th></tr></thead><tbody>{m.teams[s].players.map((p, i) => ({ p, x: m.lines[s * 5 + i]! })).sort((a, b) => b.x.rating - a.x.rating).map(({ p, x }) => <tr key={p.id}><th scope="row"><span className="who-cell"><Face p={p} size={32} /><span className="pname"><strong>{p.short}</strong><small>{p.pos}</small></span></span></th>{COLS.map(c => <td key={c[0]} className="num">{x[c[2]]}</td>)}<td className="num"><b>{x.rating.toFixed(1)}</b></td></tr>)}</tbody></table></div><p className="fine">{COLS.map(c => `${c[0]} ${c[1]}`).join(', ')}.</p></Section>;
}
