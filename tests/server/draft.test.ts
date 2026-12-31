import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { DraftView } from '../../shared/api.ts';
import { lineupErrors } from '../../shared/roster.ts';
import { snake } from '../../server/modes/draft.ts';
import { boot, playThrough, type Client } from './helpers.ts';
let app: Awaited<ReturnType<typeof boot>>, me: Client; before(async () => { app = await boot(); me = await app.client(); }); after(() => app.close());

test('full draft run', async () => {
  let run = await me.start('draft'); const d = () => run.view as DraftView;
  await me.fails(run, { type: 'pick', playerId: 'tobio-kageyama' }); await me.fails(run, { type: 'school', schoolId: 'nowhere' });
  run = (await me.act(run, { type: 'school', schoolId: 'nekoma' })).run;
  assert.equal(new Set(d().order).size, 16); assert.equal(d().order[d().position! - 1], d().userTeamId);
  // reverse order: everyone after the user has a coach already, everyone before is still waiting
  const pos = d().position! - 1; for (const r of d().rivals) assert.equal(!!r.coachId, d().order.indexOf(r.id) > pos);
  assert.equal(d().coachPool.length, pos + 1);
  const taken = d().rivals.find(r => r.coachId); if (taken) await me.fails(run, { type: 'coach', coachId: taken.coachId });
  run = (await me.act(run, { type: 'coach', coachId: d().coachPool[0]! })).run;
  assert.equal(new Set([d().coachId, ...d().rivals.map(r => r.coachId)]).size, 16);
  await me.fails(run, { type: 'pick', playerId: 'nobody' }); if (d().picks[0]) await me.fails(run, { type: 'pick', playerId: d().picks[0]!.playerId });
  let sawBlocked = false;
  run = await playThrough(me, run, { stop: r => r.step === 'lineup', each: r => { const v = r.view as DraftView; if (r.step !== 'draft') return; assert.equal(snake(v.order, v.onClock! - 1), v.userTeamId); if (v.blocked.length) sawBlocked = true; } });
  assert.ok(sawBlocked); assert.equal(d().picks.length, 112); assert.equal(new Set(d().picks.map(p => p.playerId)).size, 112);
  d().picks.forEach((p, i) => { assert.equal(p.overall, i + 1); assert.equal(p.teamId, snake(d().order, i)); });
  for (const t of [d(), ...d().rivals]) assert.deepEqual(lineupErrors(t.lineup), []);
  for (const r of d().rivals) assert.ok(r.captainId && r.aceId && r.plan, 'rivals can be scouted before locking');
  await me.fails(run, { type: 'lock', captainId: 'nobody', aceId: d().aceId, plan: 'balanced' }); await me.fails(run, { type: 'lock', captainId: d().captainId, aceId: d().lineup.find(l => l.slot === 'SUB')!.player.id, plan: 'balanced' }); await me.fails(run, { type: 'lock', captainId: d().captainId, aceId: d().aceId, plan: 'nope' });
  run = await playThrough(me, run);
  assert.equal(run.status, 'done'); assert.ok(run.ranked); assert.ok(run.tournament!.done); assert.ok(run.result!.points >= 15);
  assert.equal(run.result!.points, run.result!.breakdown.reduce((a, b) => a + b.points, 0));
  await me.fails(run, { type: 'play' }); await me.fails(run, { type: 'abandon' });
});
test('snake order turns around', () => assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(i => snake(['a', 'b', 'c'], i)), ['a', 'b', 'c', 'c', 'b', 'a', 'a']));
