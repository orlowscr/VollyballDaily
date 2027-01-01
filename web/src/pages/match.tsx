/** The match viewer. It replays a stored result; every control only moves through rallies that already exist. */
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { StoredMatch } from '../../../shared/api.ts';
import type { MatchResult, PlayerLine, Side } from '../../../shared/types.ts';
import { rallyLines } from '../../../shared/commentary.ts';
import { db } from '../../../shared/db.ts';
import { get, useLoad } from '../api.ts';
import type { Live } from '../online/live.tsx';
import { choreograph, key, playerAt, type Timeline, type XY } from '../match/choreo.ts';
import { hitTest, paint, viewFor, type Token, type View } from '../match/draw.ts';
import { liveLines, pointText, stake } from '../match/live.ts';
import { Court, surname } from '../modes/shared.tsx';
import { Bonuses } from '../run/lineup.tsx';
import { MatchLeaders } from '../run/stats.tsx';
import { Link } from '../router.tsx';
import { ActiveList, Choice, Empty, Failure, Loading, Page, PlayerRow, plural, reducedMotion, school, Section, Tabs, teamName, Headshot, outOf5, TeamText, You } from '../ui.tsx';

export default function Match({ id }: { id: string }) { return id.startsWith('r-') ? <RoomMatch id={id} /> : <Stored id={id} />; }
/** A match from an online draft, watched again at your own pace. */
function RoomMatch({ id }: { id: string }) {
  const { data, error, reload } = useLoad<{ code: string; stage: string; log: MatchResult }>(`/rooms/match/${encodeURIComponent(id)}`);
  if (error) return <Page title="Match">{error.status ? <Empty action={<Link className="btn primary" to="/">Go to Play</Link>}>{error.message}.</Empty> : <Failure what="this match" error={error} retry={reload} />}</Page>;
  return data ? <Viewer m={data.log} stage={data.stage} back={<Link className="btn" to={`/online/${data.code}`}>Back to the room</Link>} /> : <div className="page"><Loading what="the match" /></div>;
}
function Stored({ id }: { id: string }) {
  const { data, error, reload } = useLoad<StoredMatch>(`/matches/${encodeURIComponent(id)}`);
  useEffect(() => { document.title = data ? `${data.result.teams[0].name} against ${data.result.teams[1].name}, RANDYBONYOAH` : 'Match, RANDYBONYOAH'; }, [data]);
  if (error) return <Page title="Match">{error.status === 404 ? <Empty action={<Link className="btn primary" to="/">Choose a mode</Link>}>This match does not exist or is no longer stored.</Empty> : <Failure what="this match" error={error} retry={reload} />}</Page>;
  if (!data) return <div className="page"><Loading what="the match" /></div>;
  return <Viewer m={data.result} runId={data.runId} stage={data.stage} />;
}
type Speed = 'normal' | 'fast' | 'instant';
interface At { i: number; ev: number }
const verb = (name: string, one: string) => /s$/.test(name) ? one : one + 's';
export function Viewer({ m, runId, stage, back: ways, live }: { /** both players watch the same moment */ live?: Live; m: MatchResult; runId?: string; stage: string; /** where to go from here, instead of the run */ back?: ReactNode }) {
  const calm = useMemo(reducedMotion, []), N = m.rallies.length;
  const people = useMemo(() => new Map(m.teams.flatMap(t => t.lineup.map(l => [l.player.id, l.player]))), [m]), name = useCallback((id: string) => people.get(id)?.name ?? id, [people]);
  const you: Side = m.teams[1].owner === 'user' && m.teams[0].owner !== 'user' ? 1 : 0, hasYou = m.teams[you].owner === 'user';
  const [at, setAt] = useState<At>({ i: 0, ev: 0 }), [playing, setPlaying] = useState(!calm && !live), [together, setTogether] = useState(!!live), [speed, setSpeed] = useState<Speed>('normal'), [seen, setSeen] = useState(0), [brk, setBrk] = useState(false), [done, setDone] = useState(false), [tab, setTab] = useState<'talk' | 'box' | 'top' | 'syn' | 'list'>('talk'), [picked, setPicked] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), deck = useRef<HTMLDivElement>(null), view = useRef<View>(viewFor(360)), tl = useRef<Timeline>(null as unknown as Timeline), clock = useRef(0), pos = useRef<At>({ i: 0, ev: 0 }), rest = useRef(0);
  const rally = m.rallies[at.i]!, over = at.ev >= rally.events.length, prev = m.rallies[at.i - 1], shown = at.i + (over ? 1 : 0);
  const score: readonly [number, number] = over ? rally.score : prev?.set === rally.set ? prev.score : [0, 0], lastInSet = (i: number) => m.rallies[i + 1]?.set !== m.rallies[i]!.set;
  const setOver = over && lastInSet(at.i), won = [0, 1].map(s => m.sets.slice(0, rally.set + (setOver ? 1 : 0)).filter(x => x[s]! > x[1 - s]!).length) as [number, number];
  const [pics, setPics] = useState<Map<string, HTMLImageElement>>(() => new Map());
  useEffect(() => { let live = true; void get<Record<string, string>>('/headshots').then(urls => Promise.all([...people.keys()].filter(id => urls[id]).map(async id => { const i = new Image(); i.src = urls[id]!; try { await i.decode(); return [id, i] as const; } catch { return null; } }))).then(x => { const ok = x.filter(y => y !== null); if (live && ok.length) setPics(new Map(ok)); }, () => {}); return () => { live = false; }; }, [people]);
  const tokensFor = useCallback((i: number): Token[] => { const r = m.rallies[i]!; return ([0, 1] as Side[]).flatMap(s => r.on[s].map((pid): Token => { const p = people.get(pid)!; return { key: key(s, pid), id: pid, name: surname(p.name), pos: p.pos, mine: hasYou && s === you, serving: s === r.server && pid === r.serverId, img: pics.get(pid) }; })); }, [m, people, you, hasYou, pics]);
  const draw = useCallback(() => { const c = canvas.current, x = c?.getContext('2d'); if (!c || !x || !tl.current) return; const d = Math.min(3, devicePixelRatio || 1), v = view.current; x.setTransform(d, 0, 0, d, 0, 0); paint(x, v, tl.current, clock.current, tokensFor(pos.current.i)); }, [tokensFor]);
  /** Puts the viewer at a rally. `end` shows it finished. */
  const load = useCallback((i: number, end = false, flow = false) => {
    const r = m.rallies[i]!; let from: Map<string, XY> | undefined;
    if (flow && tl.current && m.rallies[pos.current.i]?.set === r.set) { from = new Map(); for (const k of tl.current.tracks.keys()) { const p = playerAt(tl.current, k, tl.current.dur); from.set(k, [p.x, p.y]); } }
    tl.current = choreograph(r, from); clock.current = end ? tl.current.dur : 0; pos.current = { i, ev: end ? r.events.length : 0 }; setAt(pos.current); setBrk(false); rest.current = 0; if (end) setSeen(s => Math.max(s, i + 1)); draw();
  }, [m, draw]);
  if (!tl.current) tl.current = choreograph(m.rallies[0]!);
  /** Online: where each rally starts on the clock both players share, breaks between sets included. */
  const starts = useMemo(() => { if (!live) return []; let t = 0; return m.rallies.map((r, i) => { const s = t; t += choreograph(r).dur + (m.rallies[i + 1] && m.rallies[i + 1]!.set !== r.set ? 4200 : 0); return s; }); }, [m, !!live]), shared = useRef(live); shared.current = live;
  useEffect(() => { // canvas follows its container
    const el = box.current!, fit = () => { const c = canvas.current; if (!c || !deck.current) return; const foot = deck.current.offsetHeight, v = view.current = viewFor(el.clientWidth, innerHeight - (el.getBoundingClientRect().top + scrollY) - foot - 8), d = Math.min(3, devicePixelRatio || 1); c.width = v.w * d; c.height = v.h * d; c.style.height = v.h + 'px'; draw(); };
    const o = new ResizeObserver(fit); o.observe(el); addEventListener('resize', fit); fit(); void document.fonts?.ready.then(fit); return () => { o.disconnect(); removeEventListener('resize', fit); };
  }, [draw]);
  const finish = useCallback(() => { setPlaying(false); setDone(true); setSeen(N); }, [N]);
  useEffect(() => {
    if (!together) return; let id = 0; const hold = (ev: number) => { if (ev === pos.current.ev) return; const i = pos.current.i; pos.current = { i, ev }; setAt(pos.current); if (ev >= m.rallies[i]!.events.length) setSeen(s => Math.max(s, i + 1)); };
    const step = () => {
      id = requestAnimationFrame(step); if (document.hidden) return; const p = Math.max(0, shared.current!.now()); let i = pos.current.i; if (p < starts[i]!) i = 0; while (i + 1 < N && starts[i + 1]! <= p) i++;
      if (i !== pos.current.i) { load(i, false, i === pos.current.i + 1); setSeen(s => Math.max(s, i)); }
      const t = tl.current, was = clock.current; clock.current = Math.min(t.dur, p - starts[i]!); let ev = 0; while (ev < t.beats.length && t.beats[ev]! <= clock.current) ev++; const news = ev !== pos.current.ev; hold(ev); if (!calm || news) { if (clock.current !== was || news) draw(); }
      if (p - starts[i]! < t.dur) return; if (i + 1 >= N) { setTogether(false); finish(); } else if (m.rallies[i + 1]!.set !== m.rallies[i]!.set) setBrk(true);
    };
    id = requestAnimationFrame(step); return () => cancelAnimationFrame(id);
  }, [together, m, N, starts, calm, draw, load, finish]);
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
  const tap = (e: MouseEvent<HTMLCanvasElement>) => { const b = e.currentTarget.getBoundingClientRect(), k = hitTest(view.current, tl.current, clock.current, tokensFor(pos.current.i), e.clientX - b.left, e.clientY - b.top); if (k) setPicked(k.key); };
  const alarm = !over ? stake(m, rally.set, score, [0, 1].map(s => m.sets.slice(0, rally.set).filter(x => x[s]! > x[1 - s]!).length) as [number, number]) : null, now = rally.events[at.ev - 1];
  const lines = useMemo(() => rallyLines(rally, at.i, name, s => m.teams[s].name), [rally, at.i, name, m]), said = lines.filter(l => rally.events.indexOf(l.e) < at.ev), stats = useMemo(() => liveLines(m, done ? N : shown), [m, shown, done, N]);
  const ended = done && over && at.i === N - 1, sets = m.sets.slice(0, rally.set + (setOver ? 1 : 0)).map(s => s.join('–')).join(', ');
  const news = ended ? `${m.teams[m.winner].name} ${verb(m.teams[m.winner].name, 'win')} ${[...m.setsWon].sort((x, y) => y - x).join('–')}` : brk || setOver ? `${m.teams[rally.winner].name} ${verb(m.teams[rally.winner].name, 'take')} set ${rally.set + 1}, ${rally.score.join('–')}` : now?.t === 'timeout' ? `Timeout, ${m.teams[now.side].name}` : now?.t === 'sub' ? `${name(now.p!)} ${now.r === 'return' ? 'returns' : 'comes on'} for ${name(now.p2!)}` : over ? pointText(rally, name) : alarm && at.ev < 2 ? `${alarm.match ? 'Match point' : 'Set point'}, ${m.teams[alarm.side].name}` : said.at(-1)?.text ?? `${name(rally.serverId)} to serve`;
  const sel = picked ? people.get(picked.slice(1)) : undefined, selLine = picked ? stats.find(l => l.side + l.id === picked) : undefined, back = ways ?? <Link className={done ? 'btn primary' : 'btn'} to={`/run/${runId}`}>Back to the run</Link>;
  return <div className="match"><h1 className="sr"><TeamText n={m.teams[0].name} /> against <TeamText n={m.teams[1].name} />, {stage}</h1>
    <div className="score">{([0, 1] as Side[]).map(s => <div key={s} className={'score-team s' + s + (hasYou && s === you ? ' mine' : '')}><strong><TeamText n={m.teams[s].name} />{hasYou && s === you && <> <You /></>}</strong><small>{rally.server === s && !ended ? 'Serving' : '\u00a0'}</small></div>)}
      <p className="score-num"><b>{score[0]}</b><i>–</i><b>{score[1]}</b></p>
      <p className="score-sets">Set {rally.set + 1}, sets {won[0]}–{won[1]}{sets && ` (${sets})`}</p><p className="sr" aria-live="polite">{over ? `${m.teams[0].name} ${score[0]}, ${m.teams[1].name} ${score[1]}` : ''}</p></div>
    <div className="court-box" ref={box}><canvas ref={canvas} onClick={tap} role="img" aria-label="Court. The commentary below describes every touch." /></div>
    <div className="deck" ref={deck}><p className="news">{news}</p>
      <div className="controls">{ended ? <><button className="btn" onClick={again}>Watch again</button>{back}</> : together ? live!.controls : <><button className="btn" disabled={at.i === 0} onClick={() => go(at.i - 1)}>Previous</button>{(brk || setOver) && !playing && at.i + 1 < N ? <button className="btn primary" onClick={() => { nextUp(); setPlaying(true); }}>Next set</button> : <button className="btn primary" onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>}<button className="btn" disabled={at.i + 1 >= N} onClick={() => go(at.i + 1)}>Next</button><button className="btn" onClick={skipSet}>Skip set</button></>}
        {!ended && !together && <Choice<Speed> label="Speed" value={speed} onChange={pick} options={[{ id: 'normal', name: 'Normal' }, { id: 'fast', name: 'Fast' }, { id: 'instant', name: 'Instant' }]} />}</div></div>
    <div className="run-col">
      {sel && selLine ? <div className="picked"><PlayerRow player={sel} labels /><p className="fine">{m.teams[selLine.side].name}. This match: {plural(selLine.points, 'point')}, {plural(selLine.kills, 'kill')}, {plural(selLine.blocks, 'block')}, {plural(selLine.aces, 'ace')}, {plural(selLine.digs, 'dig')}.</p></div> : <p className="fine picked">{hasYou && 'Your players are the ones in the filled discs with a marked name. '}Tap a player on court to see his team and stats.</p>}
      {done && <Final m={m} />}
      <Tabs label="Match information" value={tab} onChange={setTab} options={[{ id: 'talk', name: 'Commentary' }, { id: 'box', name: 'Box score' }, ...(done ? [{ id: 'top' as const, name: 'Top players' }] : []), { id: 'list', name: 'Rallies' }, { id: 'syn', name: 'Teams' }]} />
      {tab === 'talk' && <ol className="talk">{said.length ? said.map((l, i) => <li key={i} className={hasYou && l.e.side === you ? 'mine' : ''}>{l.text}</li>) : <li>{name(rally.serverId)} steps back to serve for {m.teams[rally.server].name}.</li>}{over && <li className="point">{pointText(rally, name)}. {rally.score.join('–')}</li>}</ol>}
      {tab === 'box' && (done ? <Box m={m} /> : <LiveBox m={m} stats={stats} people={people} />)}
      {tab === 'top' && (done ? <MatchLeaders m={m} me={hasYou ? you : undefined} /> : <p className="muted">The best players are listed here after the match.</p>)}
      {tab === 'syn' && <div className="split">{([0, 1] as Side[]).map(s => <Section key={s} title={<Team m={m} s={s} />}><p className="fine near">{db.plans.get(m.teams[s].plan)?.name}. Coach {db.coaches.get(m.teams[s].coachId)?.name}, {school(db.coaches.get(m.teams[s].coachId)?.schoolId)?.name}.</p><Court lineup={m.teams[s].lineup} captainId={m.teams[s].captainId} aceId={m.teams[s].aceId} /><h3 className="near">Boosts</h3><ActiveList list={m.reports[s].synergies} names={name} /><details className="fold"><summary>All bonuses</summary><Bonuses lines={m.reports[s].bonuses} /></details></Section>)}</div>}
      {tab === 'list' && (seen || done ? <>{!together && <label className="jump">Jump to a rally<input type="range" min={0} max={Math.max(0, (done ? N : seen) - 1)} value={Math.min(at.i, Math.max(0, (done ? N : seen) - 1))} onChange={e => go(Number(e.target.value))} aria-valuetext={`Set ${rally.set + 1}, ${score.join(' to ')}`} /></label>}
        <ol className="rows rally-list">{m.rallies.slice(0, done ? N : seen).map((r, i) => ({ r, i })).reverse().map(({ r, i }) => <li key={i}><button type="button" disabled={together} aria-current={i === at.i || undefined} onClick={() => go(i)}><b>{r.score.join('–')}</b><span>{pointText(r, name)}</span><small>Set {r.set + 1}</small></button></li>)}</ol></> : <p className="muted">Finished rallies are listed here.</p>)}
      {!ended && !together && <div className="row more">{back}</div>}
    </div></div>;
}
/** One line per player, with his team, then hitting, passing and setting. */
function Table({ title, cols, rows }: { title: string; cols: string[]; rows: { id: string; who: ReactNode; cells: (string | number)[] }[] }) {
  return <div className="scroll box" tabIndex={0} role="region" aria-label={title}><table><thead><tr><th scope="col">{title}</th>{cols.map(c => <th scope="col" className="num" key={c}>{c}</th>)}</tr></thead><tbody>{rows.map(r => <tr key={r.id}><th scope="row">{r.who}</th>{r.cells.map((x, i) => <td key={i} className="num">{x}</td>)}</tr>)}</tbody></table></div>;
}
function LiveBox({ m, stats, people }: { m: MatchResult; stats: ReturnType<typeof liveLines>; people: Map<string, MatchResult['teams'][0]['lineup'][0]['player']> }) {
  return <>{([0, 1] as Side[]).map(s => <Section key={s} title={<Team m={m} s={s} />}><Table title="So far" cols={['PTS', 'KIL', 'BLK', 'ACE', 'DIG', 'AST']} rows={stats.filter(l => l.side === s).sort((a, b) => b.points - a.points).map(l => ({ id: l.id, who: <Who p={people.get(l.id)!} />, cells: [l.points, l.kills, l.blocks, l.aces, l.digs, l.assists] }))} /></Section>)}<Key /></>;
}
const Team = ({ m, s }: { m: MatchResult; s: Side }) => <><TeamText n={m.teams[s].name} />{m.teams[s].owner === 'user' && <> <You /></>}</>;
const Who = ({ p, marks }: { p: MatchResult['teams'][0]['lineup'][0]['player']; marks?: string }) => <span className="who-cell"><Headshot player={p} size={32} /><span className="pname"><strong>{p.name}</strong><small>{p.pos}, <TeamText n={school(p.schoolId)?.short ?? teamName(p)} />{marks && `, ${marks}`}</small></span></span>;
const Key = () => <p className="fine">PTS points, KIL kills, BLK blocks, ACE aces, DIG digs, AST assists.</p>;
const pc = (x: number, y: number) => y ? `${Math.round(x / y * 100)}%` : '–';
function Box({ m }: { m: MatchResult }) {
  return <>{([0, 1] as Side[]).map(s => { const t = m.teams[s], P = (id: string) => t.lineup.find(x => x.player.id === id)!.player, ls = m.lines.filter(l => l.side === s).sort((a, b) => b.points - a.points || b.digs - a.digs), who = (l: PlayerLine) => <Who p={P(l.id)} marks={[t.captainId === l.id && 'captain', t.aceId === l.id && 'ace', m.mvpId === l.id && m.winner === s && 'MVP'].filter(Boolean).join(', ')} />;
      const small = (title: string, list: PlayerLine[], cols: [string, (l: PlayerLine) => string | number][]) => list.length > 0 && <Table title={title} cols={cols.map(c => c[0])} rows={list.map(l => ({ id: l.id, who: <span className="pname"><strong>{surname(P(l.id).name)}</strong><small>{school(P(l.id).schoolId)?.short ?? teamName(P(l.id))}</small></span>, cells: cols.map(c => c[1](l)) }))} />;
      return <Section key={s} title={<Team m={m} s={s} />}><Table title="Box score" cols={['PTS', 'KIL', 'BLK', 'ACE', 'DIG', 'AST']} rows={ls.map(l => ({ id: l.id, who: who(l), cells: [l.points, l.kills, l.blocks, l.aces, l.digs, l.assists] }))} />
        <div className="box-more">{small('Hitting', ls.filter(l => l.attempts), [['SW', l => l.attempts], ['KIL', l => l.kills], ['ERR', l => l.attackErrors], ['KIL%', l => pc(l.kills, l.attempts)]])}{small('Passing', ls.filter(l => l.receptions), [['REC', l => l.receptions], ['GOOD', l => l.goodReceptions], ['ERR', l => l.receptionErrors], ['GOOD%', l => pc(l.goodReceptions, l.receptions)]])}</div></Section>; })}
    <Key /><p className="fine">SW swings, ERR errors, REC serves received, GOOD good passes.</p></>;
}
function Final({ m }: { m: MatchResult }) {
  const w = m.teams[m.winner], mvp = m.lines.find(l => l.id === m.mvpId && l.side === m.winner)!, who = w.lineup.find(l => l.player.id === m.mvpId)!.player, tot = (s: Side) => m.lines.filter(l => l.side === s).reduce((a, l) => ({ kills: a.kills + l.kills, att: a.att + l.attempts, err: a.err + l.attackErrors, blocks: a.blocks + l.blocks, aces: a.aces + l.aces, se: a.se + l.serveErrors, digs: a.digs + l.digs, rec: a.rec + l.receptions, good: a.good + l.goodReceptions }), { kills: 0, att: 0, err: 0, blocks: 0, aces: 0, se: 0, digs: 0, rec: 0, good: 0 }), [a, b] = [tot(0), tot(1)];
  const rows: [string, string | number, string | number][] = [['Kills', a.kills, b.kills], ['Kills per swing', pc(a.kills, a.att), pc(b.kills, b.att)], ['Attack errors', a.err, b.err], ['Blocks', a.blocks, b.blocks], ['Aces', a.aces, b.aces], ['Service errors', a.se, b.se], ['Digs', a.digs, b.digs], ['Good passes', pc(a.good, a.rec), pc(b.good, b.rec)], ['Team rating, out of 5', outOf5(m.reports[0].overall), outOf5(m.reports[1].overall)]];
  return <div className="final"><div className="final-top"><h2>{w.name} {verb(w.name, 'win')} {[...m.setsWon].sort((x, y) => y - x).join('–')}</h2><p className="muted">{m.sets.map(s => s.join('–')).join(', ')}</p></div>
    <div className="panel mvp"><Headshot player={who} size={56} /><div className="grow"><span className="label">MVP</span><strong>{who.name}</strong><small>{who.pos}, <TeamText n={teamName(who)} /></small></div><span>{plural(mvp.points, 'point')}</span></div>
    <table className="compare"><thead><tr><th scope="col"><Team m={m} s={0} /></th><th scope="col"><span className="sr">Measure</span></th><th scope="col"><Team m={m} s={1} /></th></tr></thead><tbody>{rows.map(([n, x, y]) => <tr key={n}><td>{x}</td><th scope="row">{n}</th><td>{y}</td></tr>)}</tbody></table></div>;
}
