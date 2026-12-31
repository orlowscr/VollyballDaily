import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFromDisk } from '../shared/load-node.ts';
import { db } from '../shared/db.ts';
import { makeRng } from '../shared/rng.ts';
import { addPlayer, canTake, lineupErrors, openPositions, openSlot, SLOTS, slotPos, STARTERS, swapSub, teamErrors } from '../shared/roster.ts';
import { finishTeam, pickPlayer, schoolSquad } from '../shared/ai.ts';
import type { LineupPlayer, Player, Pos } from '../shared/types.ts';

loadFromDisk();
const P = [...db.players.values()], by = (pos: Pos, i = 0) => P.filter(p => p.pos === pos)[i]!;
const build = (...ps: Player[]) => ps.reduce<LineupPlayer[]>((l, p) => addPlayer(l, p), []);
const seven = () => build(by('S'), by('OH'), by('OH', 1), by('OPP'), by('MB'), by('MB', 1), by('LI'));

test('openSlot fills the starting slot, then the bench, then refuses', () => {
  for (const [pos, slots] of [['S', ['S', 'SUB']], ['OH', ['OH1', 'OH2', 'SUB']], ['OPP', ['OPP', 'SUB']], ['MB', ['MB1', 'MB2', 'SUB']], ['LI', ['SUB']]] as const) {
    let l: LineupPlayer[] = []; for (let i = 0; i < slots.length; i++) { assert.equal(openSlot(l, pos), slots[i]); l = addPlayer(l, by(pos, i)); }
    assert.equal(openSlot(l, pos), null); assert.throws(() => addPlayer(l, by(pos, slots.length)));
  }
  assert.deepEqual(openPositions(seven()), []); assert.equal(slotPos('SUB'), null); assert.equal(slotPos('OH2'), 'OH');
});
test('the same player cannot be added twice', () => assert.throws(() => addPlayer(build(by('OH')), by('OH')), /already/));
test('lineupErrors names every kind of illegal line-up', () => {
  const L = seven(); assert.deepEqual(lineupErrors(L), []);
  assert.ok(lineupErrors([]).length); assert.ok(lineupErrors(L.slice(1)).length); assert.ok(lineupErrors([...L, { slot: 'SUB', player: by('S', 1) }]).length);
  assert.ok(lineupErrors(L.map(l => l.slot === 'OH2' ? { ...l, player: by('OH') } : l)).some(e => /twice/.test(e)));
  for (const s of STARTERS) for (const pos of ['S', 'OH', 'OPP', 'MB', 'LI'] as Pos[]) if (pos !== slotPos(s)) assert.ok(lineupErrors(L.map(l => l.slot === s ? { slot: s, player: by(pos, 5) } : l)).length, `${pos} at ${s}`);
  for (const pos of ['S', 'OH', 'OPP', 'MB', 'LI'] as Pos[]) assert.deepEqual(lineupErrors(L.map(l => l.slot === 'SUB' ? { ...l, player: by(pos, 5) } : l)), []);
});
test('teamErrors checks captain, ace, coach and plan', () => {
  const t = finishTeam({ id: 'x', name: 'x', schoolId: 'nekoma', coachId: 'coach-takuro-oiwake', lineup: seven() }, makeRng('r')); assert.deepEqual(teamErrors(t), []);
  assert.ok(teamErrors({ ...t, captainId: 'nobody' }).length); assert.ok(teamErrors({ ...t, aceId: by('LI').id }).length); assert.ok(teamErrors({ ...t, coachId: 'x' }).length); assert.ok(teamErrors({ ...t, plan: 'x' as never }).length);
});
test('swapSub swaps like for like, is reversible, pure, and refuses everything else', () => {
  const L = build(by('S'), by('OH'), by('OH', 1), by('OPP'), by('MB'), by('MB', 1), by('OH', 2)), before = structuredClone(L), s = swapSub(L, 'OH2');
  assert.deepEqual(L, before); assert.deepEqual(lineupErrors(s), []); assert.equal(s.find(l => l.slot === 'OH2')!.player.id, by('OH', 2).id); assert.deepEqual(swapSub(s, 'OH2'), L);
  for (const x of ['S', 'OPP', 'MB1', 'SUB'] as const) assert.throws(() => swapSub(L, x)); assert.throws(() => swapSub(seven(), 'OH1')); assert.throws(() => swapSub(L.slice(0, 6), 'OH1'));
});

/** Adversarial draft: hostile preferences, any turn order. Nobody may ever be stuck and all finish legally. */
function draft(teams: number, seed: string, style: number): void {
  const rng = makeRng(seed); let pool = rng.shuffle(P); const ts: LineupPlayer[][] = Array.from({ length: teams }, () => []);
  const scarcity = (pos: Pos) => pool.filter(p => p.pos === pos).length, turns: number[] = [];
  if (style % 3 === 0) for (let r = 0; r < 7; r++) turns.push(...ts.keys()); // straight rounds
  else if (style % 3 === 1) for (const k of ts.keys()) turns.push(...Array<number>(7).fill(k)); // one team picks everything first
  else turns.push(...rng.shuffle(Array.from({ length: teams * 7 }, (_, i) => i % teams))); // chaos
  for (const k of turns) {
    const others = ts.filter((_, j) => j !== k), legal = pool.filter(p => canTake(p, ts[k]!, others, pool)); assert.ok(legal.length, `team ${k} stranded with ${ts[k]!.map(l => l.slot)}`);
    const bench = legal.filter(p => openSlot(ts[k]!, p.pos) === 'SUB'); // hoard: take a bench player of the scarcest position whenever allowed
    const from = bench.length && style < 6 ? bench : legal, pick = style < 3 ? [...from].sort((a, b) => scarcity(a.pos) - scarcity(b.pos))[0]! : rng.pick(from);
    ts[k] = addPlayer(ts[k]!, pick); pool = pool.filter(p => p !== pick);
  }
  ts.forEach(l => assert.deepEqual(lineupErrors(l), [])); assert.equal(new Set(ts.flat().map(l => l.player.id)).size, teams * 7);
}
for (const n of [6, 16]) test(`canTake: ${n} teams sharing the pool are never stranded, whatever the order`, () => { for (let s = 0; s < 9; s++) for (let g = 0; g < 8; g++) draft(n, `d${n}-${s}-${g}`, s); });
test('canTake refuses the bench player that would strand somebody', () => {
  const pool = [by('OPP', 1), by('OPP', 2)], mine = build(by('OPP'));
  assert.equal(canTake(pool[0]!, mine, [[], []], pool), false); assert.equal(canTake(pool[0]!, mine, [[]], pool), true); assert.equal(canTake(pool[0]!, [], [[], []], pool), true);
  assert.equal(canTake(by('S', 1), build(by('S')), [], [by('S', 1)]), true);
});
test('AI drafting also always completes', () => { for (let g = 0; g < 6; g++) { const rng = makeRng('ai' + g), c = [...db.coaches.keys()]; let pool = [...P]; const ts: LineupPlayer[][] = Array.from({ length: 16 }, () => []);
  for (let r = 0; r < 7; r++) for (const k of ts.keys()) { const p = pickPlayer(pool, ts[k]!, ts.filter((_, j) => j !== k), c[k], rng); ts[k] = addPlayer(ts[k]!, p); pool = pool.filter(x => x !== p); } ts.forEach(l => assert.deepEqual(lineupErrors(l), [])); } });
test('school squads built around a custom starter keep the school libero', () => {
  const bad: string[] = []; for (const pos of ['S', 'OH', 'OPP', 'MB'] as Pos[]) { const t = schoolSquad('x', 'nekoma', makeRng('s'), { ...by(pos), id: 'star', custom: true }); assert.deepEqual(teamErrors(t), []); assert.ok(t.lineup.some(l => l.player.id === 'star' && l.slot !== 'SUB')); if (!t.lineup.some(l => l.player.pos === 'LI')) bad.push(pos); }
  assert.deepEqual(bad, [], 'these stars push the libero out of the team');
});
test('SLOTS is six starters and one bench place', () => assert.equal(SLOTS.length, 7));
