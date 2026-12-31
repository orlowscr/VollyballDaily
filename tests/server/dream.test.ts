import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { DreamView, RunView } from '../../shared/api.ts';
import { db } from '../../shared/db.ts';
import { lineupErrors, slotPos, SLOTS } from '../../shared/roster.ts';
import { picks, shown } from '../../shared/board.ts';
import { initRun, reduce, runView } from '../../server/modes/index.ts';
import type { DreamState } from '../../server/modes/dream.ts';
import { boot, playThrough, type Client } from './helpers.ts';
let app: Awaited<ReturnType<typeof boot>>, me: Client; before(async () => { app = await boot(); me = await app.client(); }); after(() => app.close());
const view = (r: RunView) => r.view as DreamView;

test('one board, a reroll for every player, three for the whole team', async () => {
  let run = await me.start('dream'); assert.equal(view(run).coachDeal.length, 3); await me.fails(run, { type: 'coach', coachId: 'x' });
  run = (await me.act(run, { type: 'coach', coachId: view(run).coachDeal[1]! })).run;
  const first = view(run).board; assert.deepEqual(first.map(p => p.slot), SLOTS); assert.equal(new Set(shown(first)).size, 28, 'nobody is on the board twice');
  for (const p of first) { const pos = p.ids.map(id => db.players.get(id)!.pos); assert.equal(pos.length, 4); if (p.slot !== 'SUB') assert.ok(pos.every(x => x === slotPos(p.slot))); else { assert.equal(pos.filter(x => x === 'LI').length, 1); assert.ok(!pos.includes('S')); } }
  await me.fails(run, { type: 'reroll' }); await me.fails(run, { type: 'reroll', playerId: 'nobody' }); await me.fails(run, { type: 'confirm' });
  run = (await me.act(run, { type: 'pick', playerId: first[2]!.ids[0]! })).run; const seen = new Set(shown(first));
  for (const [n, [place, at]] of ([[0, 3], [2, 1], [6, 0]] as const).entries()) {
    const old = view(run).board, out = old[place]!.ids[at]!; run = (await me.act(run, { type: 'reroll', playerId: out })).run; const now = view(run).board, got = now[place]!.ids[at]!;
    assert.equal(view(run).rerollsLeft, 2 - n); assert.ok(!seen.has(got), 'somebody new'); seen.add(got); assert.deepEqual(now, old.map((p, i) => i === place ? { ...p, ids: p.ids.map(id => id === out ? got : id) } : p), 'nothing else moved');
  }
  for (const id of shown(view(run).board)) await me.fails(run, { type: 'reroll', playerId: id }); assert.equal(view(run).rerollsLeft, 0);
  const outside = [...db.players.values()].find(p => !shown(view(run).board).includes(p.id))!; await me.fails(run, { type: 'pick', playerId: outside.id });
  const ids = view(run).board[2]!.ids; run = (await me.act(run, { type: 'pick', playerId: ids[1]! })).run; assert.equal(view(run).board[2]!.pick, ids[1]); run = (await me.act(run, { type: 'pick', playerId: ids[1]! })).run; assert.equal(view(run).board[2]!.pick, undefined, 'a second tap takes the mark off');
  for (const i of [6, 3, 0, 5, 1, 4, 2]) { await me.fails(run, { type: 'confirm' }); run = (await me.act(run, { type: 'pick', playerId: view(run).board[i]!.ids[2]! })).run; }
  const want = picks(view(run).board); run = (await me.act(run, { type: 'confirm' })).run; assert.equal(run.step, 'lineup'); assert.deepEqual(lineupErrors(view(run).lineup), []); assert.deepEqual(view(run).lineup.map(l => l.player.id).sort(), [...want].sort());
  run = await playThrough(me, run); assert.equal(run.status, 'done');
});
test('runs that were choosing place by place carry on with a board', () => {
  const ctx = { seed: 'old', now: 0, runId: 'r', userName: 'T', ranked: false, field: [] }, s = initRun('dream', ctx) as DreamState, two = [...db.players.values()].filter(p => p.pos === 'S' || p.pos === 'OH'), S = two.find(p => p.pos === 'S')!, O = two.filter(p => p.pos === 'OH');
  Object.assign(s, { step: 'draft', coachId: s.coachDeal[0], lineup: [{ slot: 'S', player: S }], pool: O.slice(0, 4).map(p => p.id), rerollsLeft: 1 }); const look = () => runView({ id: 'r', day: '', ranked: false }, s, ctx).view as DreamView, board = look().board;
  assert.deepEqual(look().board, board, 'the same board every time'); assert.deepEqual(board[0], { slot: 'S', ids: [S.id], pick: S.id }); assert.deepEqual(board[1]!.ids, O.slice(0, 4).map(p => p.id)); assert.equal(board.length, 7);
  const next = reduce(s, { type: 'pick', playerId: board[1]!.ids[0]! }, ctx).state as DreamState; assert.equal(next.pool, undefined); assert.deepEqual(next.board!.map(p => p.ids), board.map(p => p.ids)); assert.equal(next.rerollsLeft, 1);
});
test('qualifier gives a second chance, then nationals or out', async () => {
  let qualified = 0, out = 0, second = 0;
  for (let i = 0; i < 30 && !(qualified && out && second); i++) {
    const steps: string[] = [], run = await playThrough(me, await me.start('dream'), { each: r => { if (steps.at(-1) !== r.step) steps.push(r.step); if (r.view.kind === 'dream' && r.view.qualifier) assert.equal(r.view.qualifier.seed, ''); } }), v = view(run), t = v.qualifier!;
    const losses = t.stages.flatMap(s => s.rounds.flatMap(r => r.fixtures)).filter(f => (f.a === 'user' || f.b === 'user') && (f.result!.winner === 0 ? f.b : f.a) === 'user').length;
    if (v.qualified) { qualified++; assert.ok(losses <= 1); if (losses) second++; assert.deepEqual(steps.slice(-3), ['qualifier', 'nationals', 'done']); assert.equal(run.tournament!.format, 'nationals16'); assert.equal(run.tournament!.teams.length, 16); }
    else { out++; assert.equal(losses, 2); assert.equal(run.result!.placement, 'out'); assert.ok(!steps.includes('nationals')); }
  }
  assert.ok(qualified && out && second, `${qualified} ${out} ${second}`);
});
