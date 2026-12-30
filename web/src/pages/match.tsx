/** The match viewer. It replays a stored result; every control only moves through rallies that already exist. */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { StoredMatch } from '../../../shared/api.ts';
import type { MatchResult, PlayerLine, Side } from '../../../shared/types.ts';
import { rallyLines } from '../../../shared/commentary.ts';
import { db } from '../../../shared/db.ts';
import { useLoad } from '../api.ts';
import { Ball, Crest, Portrait } from '../art.tsx';
import { kits, liberoKit, readable, thin, type Kit } from '../color.ts';
import { choreograph, key, playerAt, type Timeline, type XY } from '../match/choreo.ts';
import { paint, viewFor, type Token, type View } from '../match/draw.ts';
import { liveLines, pointText, stake } from '../match/live.ts';
import { Bonuses } from '../run/lineup.tsx';
import { Link } from '../router.tsx';
import { ActiveList, Choice, Empty, Failure, Loading, Page, PlayerName, plural, POS, Ratings, reducedMotion, school, Section } from '../ui.tsx';

export default function Match({ id }: { id: string }) {
  const { data, error, reload } = useLoad<StoredMatch>(`/matches/${encodeURIComponent(id)}`);
  useEffect(() => { document.title = data ? `${data.result.teams[0].name} against ${data.result.teams[1].name}, Sixth Rotation` : 'Match, Sixth Rotation'; }, [data]);
  if (error) return <Page title="Match">{error.status === 404 ? <Empty action={<Link className="btn primary" to="/play">Choose a mode</Link>}>This match does not exist or is no longer stored.</Empty> : <Failure what="this match" error={error} retry={reload} />}</Page>;
  if (!data) return <div className="page"><Loading what="the match" /></div>;
  return <Viewer m={data.result} runId={data.runId} stage={data.stage} />;
}
type Speed = 'normal' | 'fast' | 'instant';
interface At { i: number; ev: number }
const shortName = (n: string) => { const p = n.split(' '); return p.length > 1 ? p.slice(1).join(' ') : n; };
function Viewer({ m, runId, stage }: { m: MatchResult; runId: string; stage: string }) {
  const calm = useMemo(reducedMotion, []), N = m.rallies.length;
  const people = useMemo(() => new Map(m.teams.flatMap(t => t.lineup.map(l => [l.player.id, l.player]))), [m]), name = useCallback((id: string) => people.get(id)?.name ?? id, [people]);
  const kit = useMemo(() => kits(m.teams[0].colors, m.teams[1].colors), [m]);
  const [at, setAt] = useState<At>({ i: 0, ev: 0 }), [playing, setPlaying] = useState(!calm), [speed, setSpeed] = useState<Speed>('normal'), [seen, setSeen] = useState(0), [brk, setBrk] = useState(false), [done, setDone] = useState(false), [tab, setTab] = useState<'talk' | 'stats' | 'syn' | 'list'>('talk');
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), view = useRef<View>(viewFor(360)), tl = useRef<Timeline>(null as unknown as Timeline), clock = useRef(0), pos = useRef<At>({ i: 0, ev: 0 }), rest = useRef(0);
  const rally = m.rallies[at.i]!, over = at.ev >= rally.events.length, prev = m.rallies[at.i - 1], shown = at.i + (over ? 1 : 0);
  const score: readonly [number, number] = over ? rally.score : prev?.set === rally.set ? prev.score : [0, 0], lastInSet = (i: number) => m.rallies[i + 1]?.set !== m.rallies[i]!.set;
  const setOver = over && lastInSet(at.i), won = [0, 1].map(s => m.sets.slice(0, rally.set + (setOver ? 1 : 0)).filter(x => x[s]! > x[1 - s]!).length) as [number, number];
  const tokensFor = useCallback((i: number): Token[] => { const r = m.rallies[i]!; return ([0, 1] as Side[]).flatMap(s => r.on[s].map((pid): Token => { const p = people.get(pid)!; return { key: key(s, pid), id: pid, name: shortName(p.name), number: m.teams[s].lineup.find(l => l.player.id === pid)!.player.number, kit: p.pos === 'LI' ? liberoKit(kit[s]) : kit[s], serving: s === r.server && pid === r.serverId }; })); }, [m, people, kit]);
  const draw = useCallback(() => { const c = canvas.current, x = c?.getContext('2d'); if (!c || !x || !tl.current) return; const d = Math.min(3, devicePixelRatio || 1), v = view.current; x.setTransform(d, 0, 0, d, 0, 0); paint(x, v, tl.current, clock.current, tokensFor(pos.current.i)); }, [tokensFor]);
  /** Puts the viewer at a rally. `end` shows it finished. */
  const load = useCallback((i: number, end = false, flow = false) => {
    const r = m.rallies[i]!; let from: Map<string, XY> | undefined;
    if (flow && tl.current && m.rallies[pos.current.i]?.set === r.set) { from = new Map(); for (const k of tl.current.tracks.keys()) { const p = playerAt(tl.current, k, tl.current.dur); from.set(k, [p.x, p.y]); } }
    tl.current = choreograph(r, from); clock.current = end ? tl.current.dur : 0; pos.current = { i, ev: end ? r.events.length : 0 }; setAt(pos.current); setBrk(false); rest.current = 0; if (end) setSeen(s => Math.max(s, i + 1)); draw();
  }, [m, draw]);
  if (!tl.current) tl.current = choreograph(m.rallies[0]!);
  useEffect(() => { // canvas follows its container
    const el = box.current!, fit = () => { const v = view.current = viewFor(el.clientWidth), c = canvas.current!, d = Math.min(3, devicePixelRatio || 1); c.width = v.w * d; c.height = v.h * d; c.style.height = v.h + 'px'; draw(); };
    const o = new ResizeObserver(fit); o.observe(el); fit(); void document.fonts?.ready.then(draw); return () => o.disconnect();
  }, [draw]);
  const finish = useCallback(() => { setPlaying(false); setDone(true); setSeen(N); }, [N]);
  useEffect(() => {
    if (!playing) return; let id = 0, last = performance.now(); const rate = speed === 'fast' ? 3.2 : 1;
    const step = (now: number) => {
      id = requestAnimationFrame(step); const dt = Math.min(60, now - last) * rate; last = now; if (document.hidden) return;
      const t = tl.current, r = m.rallies[pos.current.i]!;
      if (rest.current > 0) { rest.current -= dt; if (rest.current <= 0) load(pos.current.i + 1); return; }
      clock.current = Math.min(t.dur, clock.current + dt); let ev = pos.current.ev; while (ev < t.beats.length && t.beats[ev]! <= clock.current) ev++;
      const news = ev !== pos.current.ev; if (news) { pos.current = { i: pos.current.i, ev }; setAt(pos.current); if (ev >= r.events.length) setSeen(s => Math.max(s, pos.current.i + 1)); }
      if (!calm || news) draw();
      if (clock.current >= t.dur) { const i = pos.current.i; if (i + 1 >= N) finish(); else if (m.rallies[i + 1]!.set !== r.set) { rest.current = 4200; setBrk(true); } else load(i + 1, false, true); }
    };
    id = requestAnimationFrame(step); return () => cancelAnimationFrame(id);
  }, [playing, speed, m, N, calm, draw, load, finish]);
  useEffect(() => { let was = false; const f = () => { if (document.hidden) setPlaying(p => { was = p; return false; }); else if (was) { was = false; setPlaying(true); } }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const go = (i: number) => { if (i < 0 || i >= N) return; load(i); };
  const skipSet = () => { let i = at.i; while (!lastInSet(i)) i++; load(i, true); if (i + 1 >= N) finish(); else { setBrk(true); rest.current = 4200; } };
  const pick = (s: Speed) => { setSpeed(s); if (s === 'instant') { load(N - 1, true); finish(); } };
  const nextUp = () => { if (at.i + 1 < N) load(at.i + 1); }, again = () => { setDone(false); setSeen(0); setSpeed('normal'); load(0); setPlaying(true); };
  const alarm = !over ? stake(m, rally.set, score, [0, 1].map(s => m.sets.slice(0, rally.set).filter(x => x[s]! > x[1 - s]!).length) as [number, number]) : null, now = rally.events[at.ev - 1];
  const lines = useMemo(() => rallyLines(rally, at.i, name, s => m.teams[s].name), [rally, at.i, name, m]), said = lines.filter(l => rally.events.indexOf(l.e) < at.ev), stats = useMemo(() => liveLines(m, done ? N : shown), [m, shown, done, N]);
  const ended = done && over && at.i === N - 1, mom = (over ? rally.momentum : prev?.set === rally.set ? prev.momentum : 0), style = { '--a': thin(kit[0].main), '--b': thin(kit[1].main) } as CSSProperties;
  const banner = brk || setOver ? null : now?.t === 'timeout' ? `Timeout, ${m.teams[now.side].name}` : now?.t === 'sub' ? `${name(now.p!)} ${now.r === 'return' ? 'returns' : 'comes on'} for ${name(now.p2!)}` : over ? pointText(rally, name) : alarm && at.ev < 2 ? `${alarm.match ? 'Match point' : 'Set point'}, ${m.teams[alarm.side].name}` : null;
  return <div className="match" style={style}><h1 className="sr">{m.teams[0].name} against {m.teams[1].name}, {stage}</h1>
    <div className="scoreboard"><div className="sb-in"><TeamHead m={m} s={0} kit={kit[0]} serving={rally.server === 0} />
      <div className="sb-score"><b>{score[0]}</b><span><small>Set {rally.set + 1}</small><strong>{won[0]}–{won[1]}</strong></span><b>{score[1]}</b></div>
      <TeamHead m={m} s={1} kit={kit[1]} serving={rally.server === 1} /></div>
      <p className="sets">{stage}, best of {m.bestOf}. {rally.set + (setOver ? 1 : 0) > 0 && `Sets: ${m.sets.slice(0, rally.set + (setOver ? 1 : 0)).map(s => s.join('–')).join(', ')}`}</p><p className="sr" aria-live="polite">{over ? `${m.teams[0].name} ${score[0]}, ${m.teams[1].name} ${score[1]}` : ''}</p></div>
    <div className="hall-floor"><div className="court-box" ref={box}><canvas ref={canvas} role="img" aria-label="Court view. The commentary below describes every touch." />
        {banner && <p className={'banner' + (alarm && !over ? ' hot' : '')} key={banner + at.i}>{banner}</p>}
        {(brk || (setOver && !done)) && <div className="set-break"><p>Set {rally.set + 1}</p><strong>{rally.score[0]}–{rally.score[1]}</strong><p>{m.teams[rally.winner].name} take{/s$/.test(m.teams[rally.winner].name) ? '' : 's'} the set. {won[0]}–{won[1]} in sets.</p>{at.i + 1 < N && <button className="btn primary" onClick={nextUp}>Start set {rally.set + 2}</button>}</div>}</div>
      <div className="momentum" role="img" aria-label={`Momentum ${Math.abs(mom) < .1 ? 'even' : `with ${m.teams[mom > 0 ? 0 : 1].name}`}`}><span>Momentum</span><i><b style={{ width: `${Math.abs(mom) * 50}%`, left: mom > 0 ? `${50 - mom * 50}%` : '50%', background: thin(kit[mom > 0 ? 0 : 1].main) }} /></i><span>{Math.abs(mom) < .1 ? "Even" : m.teams[mom > 0 ? 0 : 1].name}</span></div>
      <div className="controls"><button className="btn primary" onClick={() => ended ? again() : setPlaying(!playing)}>{ended ? 'Watch again' : playing ? 'Pause' : 'Play'}</button><button className="btn onteal" disabled={at.i === 0} onClick={() => go(at.i - 1)}>Previous rally</button><button className="btn onteal" disabled={at.i + 1 >= N} onClick={() => go(at.i + 1)}>Next rally</button><button className="btn onteal" disabled={done} onClick={skipSet}>Skip set</button>
        <Choice<Speed> label="Speed" value={speed} onChange={pick} options={[{ id: 'normal', name: 'Normal' }, { id: 'fast', name: 'Fast' }, { id: 'instant', name: 'Instant' }]} /></div></div>
    <div className="page wide"><Lead m={m} seen={done ? N : seen} at={at.i} go={go} kit={kit} />
      {done && <Final m={m} runId={runId} kit={kit} />}
      <Choice label="Match information" value={tab} onChange={setTab} options={[{ id: 'talk', name: 'Commentary' }, { id: 'stats', name: 'Live stats' }, { id: 'syn', name: 'Synergies' }, { id: 'list', name: 'Rallies' }]} />
      {tab === 'talk' && <Section title={`Set ${rally.set + 1}, rally ${at.i - m.rallies.findIndex(r => r.set === rally.set) + 1}`}><ol className="talk">{said.length ? said.map((l, i) => <li key={i} className={'side' + l.e.side}>{l.text}</li>) : <li>{name(rally.serverId)} steps back to serve for {m.teams[rally.server].name}.</li>}{over && <li className="point">{pointText(rally, name)}. {rally.score[0]}–{rally.score[1]}.</li>}</ol></Section>}
      {tab === 'stats' && <div className="two even">{([0, 1] as Side[]).map(s => <Section key={s} title={m.teams[s].name}><div className="scroll" tabIndex={0} role="region" aria-label={`${m.teams[s].name} statistics so far`}><table className="data tight box"><caption>After {plural(done ? N : shown, 'rally', 'rallies')}</caption><thead><tr>{['Player', 'Points', 'Kills', 'Errors', 'Blocks', 'Aces', 'Digs', 'Perfect passes', 'Assists'].map((h, i) => <th scope="col" key={h} className={i ? 'num' : ''}>{h}</th>)}</tr></thead><tbody>{stats.filter(l => l.side === s).sort((a, b) => b.points - a.points).map(l => <tr key={l.id}><th scope="row">{shortName(name(l.id))} <small>{people.get(l.id)?.pos}</small></th>{[l.points, `${l.kills}/${l.attempts}`, l.errors + l.serveErrors, l.blocks, l.aces, l.digs, `${l.perfect}/${l.receptions}`, l.assists].map((x, i) => <td key={i} className="num">{x}</td>)}</tr>)}</tbody></table></div></Section>)}</div>}
      {tab === 'syn' && <div className="two even">{([0, 1] as Side[]).map(s => <Section key={s} title={m.teams[s].name}><p>{db.plans.get(m.teams[s].plan)?.name}, coached by {db.coaches.get(m.teams[s].coachId)?.name}</p><ActiveList list={m.reports[s].synergies} names={name} /></Section>)}</div>}
      {tab === 'list' && <Section title="Rallies so far"><ol className="rally-list">{m.rallies.slice(0, done ? N : seen).map((r, i) => ({ r, i })).reverse().map(({ r, i }) => <li key={i}><button type="button" aria-current={i === at.i || undefined} onClick={() => go(i)}><b>{r.score[0]}–{r.score[1]}</b><i style={{ background: thin(kit[r.winner].main) }} /><span>{pointText(r, name)}</span><small>Set {r.set + 1}</small></button></li>)}</ol>{!seen && !done && <p>Finished rallies are listed here. Choose one to watch it again.</p>}</Section>}
    </div></div>;
}
const TeamHead = ({ m, s, kit, serving }: { m: MatchResult; s: Side; kit: Kit; serving: boolean }) => <div className={'sb-team s' + s} style={{ borderColor: readable(kit.main, '#0A434B', 3.05) }}><Crest school={school(m.teams[s].schoolId)} colors={m.teams[s].colors} size={40} /><strong>{m.teams[s].name}</strong><span className="serve-dot">{serving && <><Ball size={18} /><span className="sr">serving</span></>}</span></div>;
/** Score difference, rally by rally, only as far as it has been watched. */
function Lead({ m, seen, at, go, kit }: { m: MatchResult; seen: number; at: number; go: (i: number) => void; kit: [Kit, Kit] }) {
  const W = 1000, H = 90, span = Math.max(40, seen), x = (i: number) => (i + .5) / span * W, done = m.rallies.slice(0, seen), max = Math.max(5, ...done.map(r => Math.abs(r.score[0] - r.score[1])));
  return <div className="lead-chart"><div className="lead-cap"><strong>Lead by rally</strong><span>{m.teams[0].name} above the line, {m.teams[1].name} below</span></div>
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" onClick={e => { const b = e.currentTarget.getBoundingClientRect(); go(Math.min(Math.max(0, seen - 1), Math.floor((e.clientX - b.left) / b.width * span))); }}><rect width={W} height={H} fill="#13252C" />
      {done.map((r, i) => { const d = r.score[0] - r.score[1], h = Math.max(1.5, Math.abs(d) / max * (H / 2 - 4)); return <g key={i}><rect x={x(i) - W / span * .42} width={W / span * .84} y={d >= 0 ? H / 2 - h : H / 2} height={h} fill={thin(kit[d >= 0 ? 0 : 1].main)} stroke="#13252C" strokeWidth=".6" vectorEffect="non-scaling-stroke" />{i > 0 && m.rallies[i - 1]!.set !== r.set && <path d={`M${x(i) - W / span / 2} 0V${H}`} stroke="#EAF3F3" strokeWidth="2" vectorEffect="non-scaling-stroke" />}</g>; })}
      <path d={`M0 ${H / 2}H${W}`} stroke="#EAF3F3" vectorEffect="non-scaling-stroke" /><rect x={x(at) - W / span / 2} width={W / span} height={H} fill="#F7CB2D" opacity=".45" /></svg>
    <input type="range" min={0} max={Math.max(0, seen - 1)} value={Math.min(at, Math.max(0, seen - 1))} disabled={seen < 2} onChange={e => go(Number(e.target.value))} aria-label="Jump to a rally you have watched" aria-valuetext={m.rallies[at] ? `Set ${m.rallies[at].set + 1}, ${at < seen ? m.rallies[at].score.join(' to ') : 'in play'}` : undefined} /></div>;
}
function Final({ m, runId, kit }: { m: MatchResult; runId: string; kit: [Kit, Kit] }) {
  const w = m.teams[m.winner], mvp = m.lines.find(l => l.id === m.mvpId && l.side === m.winner)!, who = w.lineup.find(l => l.player.id === m.mvpId)!.player, tot = (s: Side) => m.lines.filter(l => l.side === s).reduce((a, l) => ({ kills: a.kills + l.kills, att: a.att + l.attempts, err: a.err + l.attackErrors, blocks: a.blocks + l.blocks, aces: a.aces + l.aces, se: a.se + l.serveErrors, digs: a.digs + l.digs, rec: a.rec + l.receptions, good: a.good + l.goodReceptions }), { kills: 0, att: 0, err: 0, blocks: 0, aces: 0, se: 0, digs: 0, rec: 0, good: 0 }), [a, b] = [tot(0), tot(1)], pc = (x: number, y: number) => y ? Math.round(x / y * 100) : 0;
  const rows: [string, number, number, string?][] = [['Kills', a.kills, b.kills], ['Attack success', pc(a.kills, a.att), pc(b.kills, b.att), '%'], ['Attack errors', a.err, b.err], ['Blocks', a.blocks, b.blocks], ['Aces', a.aces, b.aces], ['Service errors', a.se, b.se], ['Digs', a.digs, b.digs], ['Good reception', pc(a.good, a.rec), pc(b.good, b.rec), '%']];
  const cols: [string, (l: PlayerLine) => string | number][] = [['Rating', l => l.rating.toFixed(1)], ['Points', l => l.points], ['Kills', l => `${l.kills}/${l.attempts}`], ['Attack errors', l => l.attackErrors], ['Blocks', l => l.blocks], ['Aces', l => l.aces], ['Service errors', l => l.serveErrors], ['Digs', l => l.digs], ['Good passes', l => `${l.goodReceptions}/${l.receptions}`], ['Pass errors', l => l.receptionErrors], ['Assists', l => l.assists], ['Energy left', l => `${l.energy}%`]];
  return <div className="final"><Section title="Full time" aside={<Link className="btn primary" to={`/run/${runId}`}>Back to the run</Link>}><div className="final-top"><Crest school={school(w.schoolId)} colors={w.colors} size={84} /><div><p className="mega">{m.setsWon.join('–')}</p><p><strong>{w.name}</strong> win{/s$/.test(w.name) ? '' : 's'}. {m.sets.map(s => s.join('–')).join(', ')}. The longest rally had {plural(m.longestRally, 'attack')}.</p></div>
      <div className="mvp"><Portrait player={who} colors={w.colors} size={96} /><p><strong>{who.name}</strong> is the match's most valuable player: {plural(mvp.points, 'point')}, rating {mvp.rating.toFixed(1)}.</p></div></div></Section>
    <div className="two even"><Section title="Head to head"><table className="data compare"><thead><tr><th scope="col" className="num">{m.teams[0].name}</th><th scope="col"><span className="sr">Measure</span></th><th scope="col" className="num">{m.teams[1].name}</th></tr></thead><tbody>{rows.map(([n, x, y, u = '']) => <tr key={n}><td className="num"><b>{x}{u}</b></td><th scope="row"><span>{n}</span><span className="duel" aria-hidden="true"><i style={{ width: `${x / Math.max(1, x + y) * 100}%`, background: thin(kit[0].main) }} /><i style={{ flex: 1, background: thin(kit[1].main) }} /></span></th><td className="num"><b>{y}{u}</b></td></tr>)}</tbody></table></Section>
      <Section title="Team ratings after bonuses">{([0, 1] as Side[]).map(s => <details className="fold" key={s} open={s === 0}><summary>{m.teams[s].name}, {m.reports[s].overall.toFixed(1)}</summary><Ratings report={m.reports[s]} other={m.reports[1 - s]!} color={kit[s].main} /><Bonuses lines={m.reports[s].bonuses} /></details>)}</Section></div>
    {([0, 1] as Side[]).map(s => <Section key={s} title={`${m.teams[s].name} box score`}><div className="scroll" tabIndex={0} role="region" aria-label={`${m.teams[s].name} box score`}><table className="data tight box"><thead><tr><th scope="col">Player</th>{cols.map(c => <th scope="col" className="num" key={c[0]}>{c[0]}</th>)}</tr></thead><tbody>{m.lines.filter(l => l.side === s).sort((x, y) => y.rating - x.rating).map(l => { const p = m.teams[s].lineup.find(x => x.player.id === l.id)!.player; return <tr key={l.id}><th scope="row"><PlayerName p={p} sub={<>{POS[p.pos]}{m.teams[s].captainId === p.id && ', captain'}{m.teams[s].aceId === p.id && ', ace'}</>} /></th>{cols.map(c => <td className="num" key={c[0]}>{c[1](l)}</td>)}</tr>; })}</tbody></table></div></Section>)}</div>;
}
