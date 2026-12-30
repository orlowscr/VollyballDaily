import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFromDisk } from '../shared/load-node.ts';
import { db } from '../shared/db.ts';
import { makeRng } from '../shared/rng.ts';
import { autoSquad, schoolSquad } from '../shared/ai.ts';
import { simulateMatch } from '../shared/engine.ts';
import type { MatchResult, Player, Side, TeamSetup } from '../shared/types.ts';

loadFromDisk();
const P = [...db.players.values()], C = [...db.coaches.values()], S = [...db.schools.values()], rng = makeRng('engine');
const squad = (id: string, i: number) => i % 3 ? autoSquad(id, rng.pick(S), rng.pick(C), P, rng, rng()) : schoolSquad(id, rng.pick(S).id, rng);
const matches: MatchResult[] = Array.from({ length: 400 }, (_, i) => simulateMatch(squad('a', i), squad('b', i + 1), i % 2 ? 5 : 3, 'm' + i));
const posOf = (m: MatchResult, s: Side) => new Map(m.teams[s].lineup.map(l => [l.player.id, l.player.pos]));
const sides = [0, 1] as const;

test('the score re-derived from the rallies is a legal volleyball match', () => {
  for (const m of matches) {
    const sets: [number, number][] = []; let cur: [number, number] = [0, 0], set = 0; const won = [0, 0];
    m.rallies.forEach((r, i) => {
      if (r.set !== set) { assert.equal(r.set, set + 1); sets.push(cur); cur = [0, 0]; set++; }
      const [a, b] = cur, goal = m.bestOf === 5 && set === 4 ? 15 : 25; // nobody may keep playing a finished set
      assert.ok(!(Math.max(a, b) >= goal && Math.abs(a - b) >= 2), `rally ${i} after the set was over`);
      const pt = r.events.filter(e => e.t === 'point'); assert.equal(pt.length, 1); assert.equal(pt[0]!.side, r.winner); assert.equal(r.events.at(-1), pt[0]);
      cur = [...cur]; cur[r.winner]++; assert.deepEqual(r.score, cur);
    });
    sets.push(cur); assert.deepEqual(m.sets, sets);
    sets.forEach(([a, b], i) => { const goal = m.bestOf === 5 && i === 4 ? 15 : 25, hi = Math.max(a, b), lo = Math.min(a, b); assert.ok(hi >= goal && hi - lo >= 2 && (hi === goal || hi - lo === 2), `${a}-${b}`); won[a > b ? 0 : 1]!++; });
    assert.deepEqual(m.setsWon, won); const need = (m.bestOf + 1) / 2; assert.equal(Math.max(...won), need); assert.ok(Math.min(...won) < need); assert.equal(won[m.winner], need);
    assert.equal(sets.at(-1)![m.winner] > sets.at(-1)![1 - m.winner]!, true, 'the winner wins the last set');
  }
});
test('the reason of every point matches the winner', () => {
  for (const m of matches) for (const r of m.rallies) { const ev = r.events, p = ev.at(-1)!, last = ev.filter(e => e.t !== 'point' && e.t !== 'receive').at(-1)!;
    if (p.r === 'kill') { assert.deepEqual([last.t, last.r, last.side, last.p], ['attack', 'kill', r.winner, p.p]); } else if (p.r === 'ace') { assert.deepEqual([last.t, last.r, last.side], ['serve', 'ace', r.winner]); assert.equal(r.winner, r.server); }
    else if (p.r === 'block') assert.deepEqual([last.t, last.r, last.side], ['block', 'point', r.winner]); else if (p.r === 'serveError') { assert.deepEqual([last.t, last.r], ['serve', 'error']); assert.notEqual(r.winner, r.server); }
    else { assert.equal(p.r, 'attackError'); assert.deepEqual([last.t, last.r], ['attack', 'error']); assert.notEqual(last.side, r.winner); } }
});
test('sideout serving and set openings', () => {
  let same = 0, n = 0;
  for (const m of matches) m.rallies.forEach((r, i) => { const prev = m.rallies[i - 1]; if (prev && prev.set === r.set) assert.equal(r.server, prev.winner); else if (prev && !(m.setsWon[0] + m.setsWon[1] === m.bestOf && r.set === m.bestOf - 1)) { const first = m.rallies.find(x => x.set === r.set - 1)!; n++; if (first.server === r.server) same++; } });
  assert.ok(n > 300); assert.equal(same, 0, 'the first serve alternates between sets');
});
test('rotation: six distinct own players, one step per sideout, the server stands in spot 1', () => {
  for (const m of matches) for (const s of sides) {
    const pos = posOf(m, s), lib = [...pos].find(([, p]) => p === 'LI')?.[0], mbs = [...pos].filter(([, p]) => p === 'MB').map(([i]) => i);
    const real = (on: string[]) => { const out = mbs.find(x => !on.includes(x)); return on.map(id => id === lib ? out! : id); }; // the middle the libero stands in for
    m.rallies.forEach((r, i) => {
      const on = r.on[s]; assert.equal(new Set(on).size, 6); on.forEach(id => assert.ok(pos.has(id)));
      if (r.server === s) { assert.equal(r.serverId, on[0]); assert.notEqual(pos.get(r.serverId), 'LI', 'libero serves'); }
      [1, 2, 3].forEach(k => assert.notEqual(pos.get(on[k]!), 'LI', 'libero in the front row'));
      const count = (p: string) => real(on).filter(id => pos.get(id) === p).length; assert.equal(count('S'), 1); assert.equal(count('MB'), 2); assert.equal(count('LI'), 0);
      const prev = m.rallies[i - 1]; if (!prev || prev.set !== r.set) return;
      let exp = real(prev.on[s]); if (prev.winner === s && prev.server !== s) exp = [...exp.slice(1), exp[0]!];
      for (const e of r.events) if (e.t === 'sub' && e.side === s) exp = exp.map(x => x === e.p2 ? e.p! : x);
      assert.deepEqual(real(on), exp);
    });
  }
});
test('with a libero, a back-row middle only stays on court to serve', () => {
  for (const m of matches) for (const s of sides) { const pos = posOf(m, s); if (![...pos.values()].includes('LI')) continue;
    for (const r of m.rallies) for (const k of [0, 4, 5]) if (pos.get(r.on[s][k]!) === 'MB') assert.ok(k === 0 && r.server === s); }
});
test('touch rules: actors are on court, no double touch, back row does not block, hitters are not liberos', () => {
  for (const m of matches) for (const r of m.rallies) { let last: string | undefined;
    for (const e of r.events) { if (['point', 'sub', 'timeout'].includes(e.t)) continue; assert.ok(r.on[e.side].includes(e.p!), `${e.t} by a player off court`);
      if (e.t === 'block') { assert.ok([1, 2, 3].includes(r.on[e.side].indexOf(e.p!)), 'back-row block'); last = undefined; continue; }
      if (e.t === 'attack') { const po = posOf(m, e.side); assert.notEqual(po.get(e.p!), 'LI'); if (po.get(e.p!) === 'MB') assert.ok([1, 2, 3].includes(r.on[e.side].indexOf(e.p!))); }
      if (e.t === 'set' || e.t === 'attack') assert.notEqual(e.side + e.p!, last, `${e.t} is a double touch`); last = e.side + e.p!; } }
});
test('box score lines equal the sums of the events', () => {
  for (const m of matches) { const t = new Map<string, Record<string, number>>(), add = (s: Side, id: string, k: string) => { const o = t.get(s + id) ?? {}; o[k] = (o[k] ?? 0) + 1; t.set(s + id, o); };
    for (const r of m.rallies) { let setter = ''; for (const e of r.events) { const p = e.p!;
      if (e.t === 'serve') { add(e.side, p, 'serves'); if (e.r === 'ace') add(e.side, p, 'aces'); if (e.r === 'error') add(e.side, p, 'serveErrors'); }
      if (e.t === 'receive') { add(e.side, p, 'receptions'); if (e.r === 'fail') add(e.side, p, 'receptionErrors'); } if (e.t === 'set') setter = p; if (e.t === 'dig') add(e.side, p, 'digs');
      if (e.t === 'attack') { add(e.side, p, 'attempts'); if (e.r === 'kill') { add(e.side, p, 'kills'); add(e.side, setter, 'assists'); } if (e.r === 'error') add(e.side, p, 'attackErrors'); } if (e.t === 'block' && e.r === 'point') add(e.side, p, 'blocks'); } }
    assert.equal(m.lines.length, 14);
    for (const l of m.lines) { const o = t.get(l.side + l.id) ?? {}; for (const k of ['serves', 'aces', 'serveErrors', 'receptions', 'receptionErrors', 'digs', 'attempts', 'kills', 'assists', 'attackErrors', 'blocks'] as const) assert.equal(l[k], o[k] ?? 0, `${l.id} ${k}`); assert.equal(l.points, l.kills + l.blocks + l.aces); assert.ok(l.goodReceptions <= l.receptions - l.receptionErrors); assert.ok(l.rating >= 0 && l.rating <= 10 && l.energy >= 0 && l.energy <= 100); }
    for (const s of sides) { const o = m.lines.filter(l => l.side !== s), pts = m.lines.filter(l => l.side === s).reduce((a, l) => a + l.points, 0) + o.reduce((a, l) => a + l.serveErrors + l.attackErrors, 0); assert.equal(pts, m.sets.reduce((a, x) => a + x[s], 0)); }
    const mvp = m.lines.filter(l => l.side === m.winner).sort((a, b) => b.rating - a.rating)[0]!; assert.equal(m.lines.find(l => l.side === m.winner && l.id === m.mvpId)!.rating, mvp.rating); }
});
test('deterministic, pure, JSON-safe; different seeds differ', () => {
  const a = squad('a', 1), b = squad('b', 2), copy = structuredClone([a, b]), x = simulateMatch(a, b, 5, 'same'), y = simulateMatch(...(JSON.parse(JSON.stringify([a, b])) as [TeamSetup, TeamSetup]), 5, 'same');
  assert.deepEqual(x, y); assert.deepEqual([a, b], copy); assert.equal(JSON.stringify(JSON.parse(JSON.stringify(x))), JSON.stringify(x)); // momentum can be -0, which JSON stores as 0
  assert.equal(new Set(Array.from({ length: 40 }, (_, i) => JSON.stringify(simulateMatch(a, b, 3, 's' + i).rallies.map(r => r.winner)))).size, 40);
});
test('illegal teams are refused', () => { const t = squad('a', 1); assert.throws(() => simulateMatch({ ...t, lineup: t.lineup.slice(1) }, t, 3, 'x')); assert.throws(() => simulateMatch(t, { ...t, captainId: 'x' }, 3, 'x')); });
test('the same characters on both teams keep separate lines', () => {
  const t = squad('a', 1), m = simulateMatch(t, { ...t, id: 'b' }, 3, 'mirror'); assert.equal(m.lines.length, 14); assert.equal(new Set(m.lines.map(l => l.side + l.id)).size, 14);
  assert.ok(m.lines.some((l, i) => m.lines.some((k, j) => j > i && k.id === l.id && k.points !== l.points)));
});
test('custom players work at every position, even at the extremes', () => {
  for (const pos of ['S', 'OH', 'OPP', 'MB', 'LI'] as const) for (const v of [0, 1, 50, 100]) {
    const star: Player = { id: 'custom-1', name: 'My Hero', schoolId: 'cinder', number: 99, year: 1, pos, height: v ? 215 : 140, weight: v ? 130 : 35, total: v, custom: true, stats: { pwr: v, jmp: v, sta: v, tec: v, spd: v, srv: v } };
    const m = simulateMatch(schoolSquad('a', 'cinder', makeRng('c'), star), schoolSquad('b', 'beacon', makeRng('d')), 3, pos + v);
    for (const l of m.lines) for (const [k, x] of Object.entries(l)) if (typeof x === 'number') assert.ok(Number.isFinite(x), k); assert.ok(m.lines.find(l => l.id === 'custom-1')!.receptions + m.lines.find(l => l.id === 'custom-1')!.digs + m.lines.find(l => l.id === 'custom-1')!.serves > 0);
  }
});
test('rallies are capped, even between two perfect defences', () => {
  const t = squad('a', 1), wall = { ...t, lineup: t.lineup.map(l => ({ ...l, player: { ...l.player, stats: { pwr: 0, jmp: 0, sta: 100, tec: 100, spd: 100, srv: 0 } } })) };
  let long = 0; for (let i = 0; i < 60; i++) { const m = simulateMatch(wall, { ...wall, id: 'b' }, 3, 'w' + i); long = Math.max(long, m.longestRally); for (const r of m.rallies) assert.ok(r.events.filter(e => e.t === 'attack').length <= 41); } assert.ok(long <= 41);
  for (const m of matches) assert.equal(m.longestRally, Math.max(...m.rallies.map(r => r.events.filter(e => e.t === 'attack').length || (r.events.some(e => e.t === 'receive' && e.r !== 'fail') ? 1 : 0))));
});
test('timeouts: at most two per side per set, only after a run', () => {
  let n = 0; for (const m of matches) { const c = new Map<string, number>(); for (const r of m.rallies) for (const e of r.events) if (e.t === 'timeout') { const k = `${r.set}${e.side}`; c.set(k, (c.get(k) ?? 0) + 1); n++; } for (const v of c.values()) assert.ok(v <= 2); } assert.ok(n > 100);
});
test('bench players matter: a non-libero substitute is used now and then', () => {
  let subs = 0, sets = 0; for (const m of matches) for (const s of sides) if (![...posOf(m, s).values()].includes('LI')) { sets += m.sets.length; for (const r of m.rallies) subs += r.events.filter(e => e.t === 'sub' && e.side === s && e.r === 'sub').length; }
  assert.ok(sets > 300); assert.ok(subs / sets > .02, `${subs} substitutions in ${sets} team-sets with a bench player`);
});
test('reported energy shows who is tired at the end of a five-set match', () => {
  const e = matches.filter(m => m.sets.length === 5).flatMap(m => m.lines.filter(l => l.serves > 0).map(l => l.energy)); assert.ok(e.length > 200); const avg = e.reduce((a, b) => a + b, 0) / e.length; assert.ok(avg < 97, `starters finish five sets with ${avg.toFixed(1)} energy on average`);
});
