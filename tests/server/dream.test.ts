import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { DreamView, RunView } from '../../shared/api.ts';
import { db } from '../../shared/db.ts';
import { lineupErrors, slotPos, SLOTS } from '../../shared/roster.ts';
import { boot, playThrough, type Client } from './helpers.ts';
let app: Awaited<ReturnType<typeof boot>>, me: Client; before(async () => { app = await boot(); me = await app.client(); }); after(() => app.close());
const view = (r: RunView) => r.view as DreamView;

test('pools, slot order and three rerolls for the whole draft', async () => {
  let run = await me.start('dream'); assert.equal(view(run).coachDeal.length, 3); await me.fails(run, { type: 'coach', coachId: 'x' });
  run = (await me.act(run, { type: 'coach', coachId: view(run).coachDeal[1]! })).run;
  for (let i = 0; i < 7; i++) {
    let v = view(run); assert.equal(v.slot, SLOTS[i]); assert.equal(v.pool.length, 4); assert.ok(v.pool.every(id => !v.lineup.some(l => l.player.id === id)));
    const pos = v.pool.map(id => db.players.get(id)!.pos); if (i < 6) assert.ok(pos.every(p => p === slotPos(SLOTS[i]!))); else { assert.equal(pos.filter(p => p === 'LI').length, 1); assert.ok(!pos.includes('S')); }
    if (i < 3) { const old = v.pool; run = (await me.act(run, { type: 'reroll' })).run; v = view(run); assert.equal(v.rerollsLeft, 2 - i); assert.ok(v.pool.every(id => !old.includes(id))); } else await me.fails(run, { type: 'reroll' });
    const outside = [...db.players.values()].find(p => !v.pool.includes(p.id))!; await me.fails(run, { type: 'pick', playerId: outside.id });
    run = (await me.act(run, { type: 'pick', playerId: v.pool[0]! })).run; assert.equal(view(run).lineup.at(-1)!.slot, SLOTS[i]);
  }
  assert.equal(run.step, 'lineup'); assert.deepEqual(lineupErrors(view(run).lineup), []); run = await playThrough(me, run); assert.equal(run.status, 'done');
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
