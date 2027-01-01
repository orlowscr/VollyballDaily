import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFromDisk } from '../shared/load-node.ts';
import { playSchools } from '../shared/db.ts';
import { makeRng } from '../shared/rng.ts';
import { schoolSquad } from '../shared/ai.ts';
import { createTournament, playRound } from '../shared/tournament.ts';
import { enough, linesOf, ranked, type Line } from '../shared/leaders.ts';
import type { FormatId, PlayerLine } from '../shared/types.ts';
import { makeCup, playRound as cupRound, type Cup } from '../universes/blue-lock/cup.ts';
import type { Match } from '../universes/blue-lock/engine.ts';
import { init, MODES, reduce, USER } from '../universes/blue-lock/modes.ts';
import { bestFive, bestTactic, GROUPS, type Side } from '../universes/blue-lock/rules.ts';
import { blueLock } from '../server/rooms/blue-lock.ts';
import { haikyuu } from '../server/rooms/haikyuu.ts';
import { next } from './blue-lock/modes.test.ts';
loadFromDisk();
const S = playSchools().map(s => s.id), rng = makeRng('leaders');

for (const [format, n] of [['draft16', 16], ['auction6', 6], ['spin20', 20], ['schools16', 16], ['qualifier4', 4], ['nationals16', 16]] as [FormatId, number][]) test(`Haikyuu ${format}: the kept numbers are the sums of every match`, () => {
  const t = createTournament(format, Array.from({ length: n }, (_, i) => ({ ...schoolSquad(`t${i}`, S[i % 16]!, rng), name: `T${i}` })), 't0', 'leaders-' + format), want = new Map<string, { m: number; r: number; l: Partial<Record<keyof PlayerLine, number>> }>(); let matches = 0;
  while (!t.done) playRound(t, (m, f) => { matches++; assert.deepEqual(f.plans, m.teams.map(x => x.plan)); for (const l of m.lines) { if (!l.rating) continue; const k = (l.side ? f.b : f.a) + ' ' + l.id, w = want.get(k) ?? { m: 0, r: 0, l: {} }; w.m++; w.r += l.rating; for (const c of ['points', 'kills', 'digs', 'assists', 'blocks'] as const) w.l[c] = (w.l[c] ?? 0) + l[c]; want.set(k, w); } });
  const got = linesOf(t.tally!); assert.equal(got.length, want.size); assert.ok(matches > 3);
  for (const g of got) { const w = want.get(g.team + ' ' + g.id)!; assert.equal(g.m, w.m); assert.ok(Math.abs(g.rating - w.r / w.m) < 1e-6); assert.deepEqual([g.n[0], g.n[1], g.n[3], g.n[5], g.n[6]], [w.l.points, w.l.kills, w.l.blocks, w.l.digs, w.l.assists]); assert.ok(g.rating >= 3 && g.rating <= 10); assert.ok(t.teams.find(x => x.id === g.team)!.lineup.some(x => x.player.id === g.id)); }
  assert.equal(linesOf(JSON.parse(JSON.stringify(t.tally))).length, got.length);
});
test('Blue Lock cup: the kept numbers are the sums, and goals agree with the scores', () => {
  const teams = GROUPS.slice(0, 7).map((g): Side => { const players = bestFive(g.id); return { id: g.id, name: g.name, color: g.color, players, formation: '2-1-2', tactic: bestTactic(players) }; }), c = makeCup(teams, 'cup'), all: Match[] = [];
  while (!c.done) cupRound(c, 'cup', teams.map(t => t.id), (m, f) => { all.push(m); assert.deepEqual(f.how, m.teams.map(t => [t.formation, t.tactic])); });
  const lines = linesOf(c.tally!); assert.equal(lines.length, 35);
  for (const t of teams) { const mine = lines.filter(l => l.team === t.id); assert.equal(mine.reduce((s, l) => s + l.n[0]!, 0), c.fixtures.reduce((s, f) => s + (f.a === t.id ? f.score![0] : f.b === t.id ? f.score![1] : 0), 0)); for (const l of mine) assert.equal(l.m, c.fixtures.filter(f => f.a === t.id || f.b === t.id).length); }
  assert.equal(lines.reduce((s, l) => s + l.n[7]!, 0), all.flatMap(m => m.lines).reduce((s, l) => s + l.tackles, 0));
});
for (const mode of MODES) test(`Blue Lock ${mode}: stats for every player of every team`, () => {
  const ctx = { seed: 'l', runId: 'r', ranked: false }; let s = init(mode, ctx), n = 0; while (s.step !== 'done') { assert.ok(n++ < 300); s = reduce(s, next(s), ctx).state; }
  const lines = linesOf(s.cup!.tally!); assert.equal(lines.length, s.cup!.teams.length * 5); assert.equal(lines.filter(l => l.team === USER).length, 5); assert.ok(s.cup!.fixtures.every(f => f.how));
});
test('leaders: enough matches first, then the better average', () => {
  const l = (id: string, m: number, rating: number): Line => ({ team: 't', id, m, rating, n: [0] }), all = [l('once', 1, 9.9), l('good', 5, 7.5), l('best', 3, 8.1), l('two', 2, 9)];
  assert.equal(enough(all), 3); assert.deepEqual(ranked(all).map(x => x.id), ['best', 'good', 'once', 'two']); assert.deepEqual(ranked(all.slice(0, 1)).map(x => x.id), ['once']); assert.deepEqual(ranked([]), []); assert.deepEqual([1, 2, 3, 6, 9].map(m => enough([l('x', m, 5)])), [1, 1, 2, 3, 5]);
});
test('online drafts: each person finds his own team in the stats, and no seed comes along', () => {
  for (const g of [blueLock, haikyuu]) {
    const r = makeRng('room'), pool = r.shuffle(g.all()), seats = Array.from({ length: g.teams }, (_, i) => { let ids: string[] = []; while (ids.length < g.size) ids.push(g.choose(pool.filter(id => !ids.includes(id)), ids, [], r)); return { id: `s${i + 1}`, name: `P${i + 1}`, ids, setup: g.setup(ids), bot: i > 1 }; });
    const cup = g.startCup(seats, 'x'); let k = 0; while (!g.over(cup)) g.round(cup, 'x', ['s1', 's2'], () => `r-${++k}`);
    for (const me of ['s1', 's2']) { const c = g.cupFor(cup, me) as Cup & { seed?: string }, own = g === blueLock ? USER : me; assert.ok(!c.seed); const ids = new Set(c.teams.map(t => t.id)), lines = linesOf(c.tally!); assert.ok(lines.length > 30); assert.ok(lines.every(l => ids.has(l.team))); assert.ok(lines.some(l => l.team === own)); }
  }
});
