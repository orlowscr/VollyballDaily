import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFromDisk } from '../shared/load-node.ts';
import { db, playSchools } from '../shared/db.ts';
import { makeRng } from '../shared/rng.ts';
import { schoolSquad } from '../shared/ai.ts';
import { simulateMatch } from '../shared/engine.ts';
import { bracketPairs, createTournament, currentRound, PLACEMENT_LABEL, playOut, playRound, roundRobin, userAlive, userFixture } from '../shared/tournament.ts';
import type { Fixture, FormatId, Stage, TeamSetup, Tournament } from '../shared/types.ts';

loadFromDisk();
const S = playSchools().map(s => s.id), rng = makeRng('tour');
const mk = (n: number): TeamSetup[] => Array.from({ length: n }, (_, i) => ({ ...schoolSquad(`t${i}`, S[i % 16]!, rng), name: `T${i}` }));
const SIZE: Record<FormatId, number> = { draft16: 16, auction6: 6, spin20: 20, schools16: 16, qualifier4: 4, nationals16: 16 };
const TOTAL: Record<FormatId, number> = { draft16: 24 + 16 + 3, auction6: 15 + 3, spin20: 30 + 15, schools16: 24 + 7, qualifier4: 5, nationals16: 15 };
const FMT = Object.keys(SIZE) as FormatId[], pool = Object.fromEntries(FMT.map(f => [f, mk(SIZE[f])])) as Record<FormatId, TeamSetup[]>;
const create = (f: FormatId, seed: string, user = 't0') => createTournament(f, structuredClone(pool[f]), user, seed), play = (t: Tournament) => { while (!t.done) playRound(t); return t; };
const done = new Map(FMT.map(f => [f, Array.from({ length: 6 }, (_, i) => play(create(f, `${f}-${i}`, `t${i % SIZE[f]}`)))]));
const all = (t: Tournament) => t.stages.flatMap(s => s.rounds.flatMap(r => r.fixtures)), win = (f: Fixture) => f.result!.winner ? f.b : f.a, lose = (f: Fixture) => f.result!.winner ? f.a : f.b;
const stage = (t: Tournament, id: string) => t.stages.find(s => s.id === id)!, fx = (s: Stage) => s.rounds.flatMap(r => r.fixtures);
/** Independent table: wins, set ratio, point ratio, then seed. Ratios compared by cross-multiplication. */
function rank(ids: string[], games: Fixture[], seeds: string[]): string[] {
  const r = new Map(ids.map(i => [i, { w: 0, sw: 0, sl: 0, pf: 0, pa: 0 }]));
  for (const g of games) ([[g.a, 0], [g.b, 1]] as const).forEach(([id, s]) => { const x = r.get(id)!; if (g.result!.winner === s) x.w++; for (const q of g.result!.sets) { if (q[s] > q[1 - s]!) x.sw++; else x.sl++; x.pf += q[s]; x.pa += q[1 - s]!; } });
  const cmp = (a: number, b: number, c: number, d: number) => !b && !d ? 0 : c * b - a * d; // c/d - a/b
  return [...ids].sort((p, q) => { const x = r.get(p)!, y = r.get(q)!; return y.w - x.w || cmp(x.sw, x.sl, y.sw, y.sl) || cmp(x.pf, x.pa, y.pf, y.pa) || seeds.indexOf(p) - seeds.indexOf(q); });
}
test('fixture counts, unique ids, every fixture has a result', () => { for (const f of FMT) for (const t of done.get(f)!) { const x = all(t); assert.equal(x.length, TOTAL[f], f); assert.equal(new Set(x.map(y => y.id)).size, x.length, f); for (const y of x) { assert.ok(y.result); assert.notEqual(y.a, y.b); assert.equal(y.result.setsWon[y.result.winner], (y.bestOf + 1) / 2); } } });
test('nobody plays twice in a round', () => { for (const f of FMT) for (const t of done.get(f)!) for (const s of t.stages) for (const r of s.rounds) { const ids = r.fixtures.flatMap(x => [x.a, x.b]); assert.equal(new Set(ids).size, ids.length); } });
test('every team is placed exactly once with a known label; one champion and one runner-up', () => {
  for (const f of FMT) for (const t of done.get(f)!) { assert.deepEqual(Object.keys(t.placements).sort(), t.teams.map(x => x.id).sort(), f); const v = Object.values(t.placements); v.forEach(p => assert.ok(PLACEMENT_LABEL[p], p));
    const n = (p: string) => v.filter(x => x === p).length; if (f === 'qualifier4') { assert.equal(n('qualified'), 2); assert.equal(n('out'), 2); continue; } assert.equal(n('champion'), 1); assert.equal(n('runnerUp'), 1); assert.equal(n('semi'), 2);
    const exp: Record<string, Record<string, number>> = { draft16: { groups: 8, rumble: 4 }, auction6: { league: 2 }, spin20: { qualifying: 4, r16: 8, quarter: 4 }, schools16: { groups: 8, quarter: 4 }, nationals16: { r16: 8, quarter: 4 } }; for (const [k, c] of Object.entries(exp[f]!)) assert.equal(n(k), c, `${f} ${k}`); }
});
test('only the final is best of five', () => { for (const f of FMT) for (const t of done.get(f)!) for (const s of t.stages) for (const x of fx(s)) assert.equal(x.bestOf, s.id === 'final' ? 5 : 3, `${f} ${x.id}`); });
test('round robin: everybody meets everybody once', () => { for (const n of [2, 3, 4, 5, 6, 7, 8]) { const ids = Array.from({ length: n }, (_, i) => 'x' + i), g = roundRobin(ids).flat(); assert.equal(g.length, n * (n - 1) / 2); assert.equal(new Set(g.map(p => [...p].sort().join())).size, g.length); } });
test('tables and qualifiers equal an independent re-derivation', () => {
  for (const f of FMT) for (const t of done.get(f)!) { const seeds = t.teams.map(x => x.id); t.stages.forEach((s, i) => { if (s.kind !== 'table') return; const nx = new Set(fx(t.stages[i + 1]!).flatMap(x => [x.a, x.b]));
    for (const g of s.groups!) { const games = fx(s).filter(x => g.teamIds.includes(x.a)), order = rank(g.teamIds, games, seeds); assert.deepEqual(g.table.map(r => r.teamId), order, `${f} ${s.id}`); order.forEach((id, k) => { assert.equal(nx.has(id), k < g.advance, `${f} ${s.id} place ${k + 1}`); if (k >= g.advance) assert.equal(t.placements[id], s.id); });
      if (s.id !== 'rumble') assert.equal(games.length, g.teamIds.length * (g.teamIds.length - 1) / 2); for (const r of g.table) assert.equal(r.w + r.l, games.filter(x => x.a === r.teamId || x.b === r.teamId).length); } }); }
});
test('groups: one team from every pot, teams never mixed between groups', () => {
  for (const f of ['draft16', 'schools16'] as const) for (const t of done.get(f)!) for (const g of stage(t, 'groups').groups!) { assert.equal(g.teamIds.length, 4); assert.deepEqual(g.teamIds.map(id => Math.floor(Number(id.slice(1)) / 4)).sort(), [0, 1, 2, 3]); }
  for (const t of done.get('spin20')!) { const q = stage(t, 'qualifying'); assert.deepEqual(q.groups!.flatMap(g => g.teamIds).map(x => Number(x.slice(1))).sort((a, b) => a - b), Array.from({ length: 12 }, (_, i) => i + 8)); q.groups!.forEach(g => assert.equal(g.teamIds.length, 6)); }
  assert.ok(new Set(done.get('draft16')!.map(t => stage(t, 'groups').groups![0]!.teamIds.join())).size > 1, 'the draw depends on the seed');
});
test('draft16: rumble holds the eight group qualifiers, four matches each, then 1v4 and 2v3', () => {
  for (const t of done.get('draft16')!) { const r = stage(t, 'rumble'), g = r.groups![0]!; assert.equal(g.teamIds.length, 8); assert.equal(r.rounds.length, db.config.draft.rumbleRounds); const pairs = fx(r).map(x => [x.a, x.b].sort().join()); assert.equal(new Set(pairs).size, 16); g.table.forEach(x => assert.equal(x.w + x.l, 4)); const o = g.table.map(x => x.teamId), s = fx(stage(t, 'semi')); assert.deepEqual([[s[0]!.a, s[0]!.b], [s[1]!.a, s[1]!.b]], [[o[0], o[3]], [o[1], o[2]]]); }
});
test('spin20: eight seeds each open against a qualifier, seeds 1 and 2 are in opposite halves', () => { for (const t of done.get('spin20')!) { const r = fx(stage(t, 'r16')); assert.equal(r.length, 8); for (const x of r) assert.equal([x.a, x.b].filter(i => Number(i.slice(1)) < 8).length, 1); const at = (id: string) => r.findIndex(x => x.a === id || x.b === id); assert.notEqual(at('t0') < 4, at('t1') < 4); } });
test('schools16: quarter-finals pair winners with runners-up of another group; a group cannot meet again before the final', () => { for (const t of done.get('schools16')!) { const g = stage(t, 'groups').groups!, w = (id: string) => g.findIndex(x => x.teamIds.includes(id)), q = fx(stage(t, 'quarter')); q.forEach(x => { assert.equal(g[w(x.a)]!.table[0]!.teamId, x.a); assert.equal(g[w(x.b)]!.table[1]!.teamId, x.b); assert.notEqual(w(x.a), w(x.b)); }); for (const half of [q.slice(0, 2), q.slice(2)]) assert.equal(new Set(half.flatMap(x => [w(x.a), w(x.b)])).size, 4); } });
test('bracket seeding is the standard one', () => {
  assert.deepEqual(bracketPairs(['1', '2', '3', '4']), [['1', '4'], ['2', '3']]); const p = bracketPairs(Array.from({ length: 16 }, (_, i) => String(i + 1))); p.forEach(([a, b]) => assert.equal(Number(a) + Number(b), 17)); let w = p.map(x => String(Math.min(Number(x[0]), Number(x[1]))));
  while (w.length > 1) { const n = w.length; for (let i = 0; i < n; i += 2) assert.equal(Number(w[i]) + Number(w[i + 1]), n + 1); w = w.filter((_, i) => i % 2 === 0).map((x, i) => String(Math.min(Number(x), Number(w[i * 2 + 1])))); }
});
test('knockout rounds pair the winners of neighbouring matches', () => { for (const f of FMT) if (f !== 'qualifier4') for (const t of done.get(f)!) t.stages.forEach((s, i) => { const n = t.stages[i + 1]; if (s.kind !== 'knockout' || !n) return; const w = fx(s).map(win); fx(n).forEach((x, k) => assert.deepEqual([x.a, x.b], [w[2 * k], w[2 * k + 1]])); if (s.id === 'semi') fx(s).forEach(x => assert.equal(t.placements[lose(x)], 'semi')); }); });
test('qualifier4 is a true double elimination: two losses and you are out', () => {
  for (const t of done.get('qualifier4')!) { const losses = new Map<string, number>(); all(t).forEach(f => losses.set(lose(f), (losses.get(lose(f)) ?? 0) + 1)); for (const x of t.teams) assert.equal(t.placements[x.id] === 'out', losses.get(x.id) === 2);
    const [w, l] = fx(stage(t, 'q2')), q1 = fx(stage(t, 'q1')), last = fx(stage(t, 'q3'))[0]!; assert.deepEqual([[q1[0]!.a, q1[0]!.b], [q1[1]!.a, q1[1]!.b]], [['t0', 't3'], ['t1', 't2']]); assert.deepEqual([w!.a, w!.b], q1.map(win)); assert.deepEqual([l!.a, l!.b], q1.map(lose)); assert.deepEqual([last.a, last.b], [lose(w!), win(l!)]); assert.deepEqual(t.qualified, [win(w!), win(last)]); }
});
test('deterministic, survives JSON between rounds, and the seed changes the outcome', () => {
  for (const f of FMT) { assert.deepEqual(play(create(f, 'same')), play(create(f, 'same'))); let j = create(f, 'same'); while (!j.done) { playRound(j); j = JSON.parse(JSON.stringify(j)); } assert.deepEqual(j, play(create(f, 'same'))); assert.ok(new Set(['1', '2', '3', '4', '5'].map(s => JSON.stringify(all(play(create(f, s)))))).size > 1); }
});
test("the user's match is returned in full, matches the fixture and re-simulates; the user's own plan is never changed", () => {
  for (const f of FMT) for (const u of ['t0', 't3']) { const t = create(f, 'user' + u, u); while (!t.done) { const want = userFixture(t), id = want?.id, r = playRound(t); assert.equal(!!r.userMatch, !!want); if (!r.userMatch) continue; assert.equal(r.fixture!.id, id); const m = r.userMatch; assert.deepEqual(r.fixture!.result!.sets, m.sets); assert.deepEqual(simulateMatch(m.teams[0], m.teams[1], m.bestOf, m.seed), m); assert.equal(m.teams.find(x => x.id === u)!.plan, t.teams.find(x => x.id === u)!.plan); } }
});
test('playOut finishes the event once the user is out and does nothing while they are alive', () => {
  for (const f of FMT) for (let k = 0; k < 4; k++) { const t = create(f, 'out' + k, 't3'); playOut(t); assert.equal(t.roundIdx + t.stageIdx, 0); while (!t.done && userAlive(t)) playRound(t); const full = play(create(f, 'out' + k, 't3')); playOut(t); assert.ok(t.done); assert.equal(currentRound(t), null); assert.throws(() => playRound(t)); assert.deepEqual(t.placements, full.placements); }
});
test('wrong team counts, duplicates and a missing user are refused', () => {
  for (const f of FMT) if (f !== 'auction6') assert.throws(() => createTournament(f, pool[f].slice(1), 't1', 'x')); assert.throws(() => createTournament('qualifier4', [pool.qualifier4[0]!, ...pool.qualifier4.slice(0, 3)], 't0', 'x')); assert.throws(() => create('qualifier4', 'x', 'ghost'));
  assert.throws(() => createTournament('auction6', pool.auction6.slice(0, 3), 't0', 'x'), 'a three-team league cannot send four teams to the semi-finals');
});
