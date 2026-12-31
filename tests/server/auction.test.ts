import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { AuctionView, RunView } from '../../shared/api.ts';
import { lineupErrors } from '../../shared/roster.ts';
import { boot, playThrough, type Client } from './helpers.ts';
let app: Awaited<ReturnType<typeof boot>>, me: Client; before(async () => { app = await boot(); me = await app.client(); }); after(() => app.close());
const view = (r: RunView) => r.view as AuctionView;
const open = async () => { let run = await me.start('auction'); if (run.step === 'coach') run = (await me.act(run, { type: 'coach', coachId: view(run).coachPool[0]! })).run; return run; };
const checkMoney = (v: AuctionView) => {
  const spent = (id: string) => v.sold.filter(s => s.teamId === id).reduce((a, s) => a + s.price, 0);
  for (const t of [{ id: v.userTeamId, budget: v.budget, lineup: v.lineup }, ...v.rivals]) { assert.equal(t.budget, 1000 - spent(t.id)); assert.ok(t.budget >= 10 * (7 - t.lineup.length), 'always enough left for the minimum'); }
};
test('bid limits and refusals', async () => {
  let run = await me.start('auction'); assert.equal(view(run).coachPool.length, 3); await me.fails(run, { type: 'coach', coachId: 'x' });
  run = await open(); let v = view(run); assert.equal(v.rivals.length, 5); assert.equal(new Set(v.rivals.map(r => r.personality)).size, 5); assert.equal(new Set([v.coachId, ...v.rivals.map(r => r.coachId)]).size, 6);
  const l = v.lot!; assert.equal(v.maxBid, 1000 - 60); assert.ok(l.canBid && l.highTeamId !== v.userTeamId);
  for (const amount of [l.minNext - 1, 0, -50, 1.5, '200', null, v.maxBid + 1, 1e9]) await me.fails(run, { type: 'bid', amount });
  const res = await me.act(run, { type: 'bid', amount: v.maxBid }); v = view(res.run); // nobody can top the safe maximum plus one step
  assert.deepEqual(res.log![0], { teamId: v.userTeamId, kind: 'bid', amount: 940, playerId: l.playerId }); assert.ok(v.lineup.some(x => x.player.id === l.playerId)); assert.equal(v.budget, 60); assert.equal(v.maxBid, 10); checkMoney(v);
  if (v.lot) await me.fails(res.run, { type: 'bid', amount: 20 }); // insufficient funds
  run = await playThrough(me, res.run); assert.equal(run.status, 'done'); // broke, yet always able to finish a roster
});
test('a late answer counts as a pass and each turn gets a fresh deadline', async () => {
  let run = await open(); const l = view(run).lot!; assert.equal(Date.parse(l.deadline), app.time.now + 15_000);
  app.time.now += 19_000; let res = await me.act(run, { type: 'bid', amount: l.minNext }); assert.equal(res.log![0]!.kind, 'bid', 'inside the grace period');
  run = res.run; const l2 = view(run).lot!; assert.equal(Date.parse(l2.deadline), app.time.now + 15_000);
  app.time.now += 20_001; res = await me.act(run, { type: 'bid', amount: l2.minNext }); assert.equal(res.log![0]!.kind, 'pass'); assert.notEqual(view(res.run).lot?.playerId, l2.playerId); await me.act(run, { type: 'abandon' });
});
test('full auctions: money, rosters, rival spending', async () => {
  const spend: number[] = [];
  for (let i = 0; i < 4; i++) {
    let run = await playThrough(me, await open(), { stop: r => r.step === 'lineup', each: r => { if (r.step === 'auction') { const v = view(r); checkMoney(v); assert.ok(v.lot!.canBid); assert.equal(v.lot!.index + Object.values(v.upcoming).reduce((a, b) => a + b, 0), v.lot!.total); } } });
    const v = view(run); checkMoney(v); assert.equal(new Set(v.sold.map(s => s.playerId)).size, 42); for (const t of [v, ...v.rivals]) assert.deepEqual(lineupErrors(t.lineup), []); spend.push(...v.rivals.map(r => 1000 - r.budget));
    run = await playThrough(me, run); assert.equal(run.tournament!.format, 'auction6'); assert.equal(run.status, 'done');
  }
  assert.ok(spend.reduce((a, b) => a + b, 0) / spend.length > 750, `rivals spent ${spend}`);
});
test('passing everything still ends with a full roster from free agents', async () => {
  let run = await open(); while (run.step === 'auction') run = (await me.act(run, { type: 'pass' })).run;
  assert.equal(run.step, 'freeAgents'); assert.equal(view(run).lineup.length, 0); await me.fails(run, { type: 'sign', playerId: view(run).sold[0]!.playerId });
  run = await playThrough(me, run, { stop: r => r.step === 'lineup' }); assert.equal(view(run).budget, 930); assert.deepEqual(lineupErrors(view(run).lineup), []);
});
test('a highest bid climbs in small steps, stops at the amount, or wins for less', async () => {
  let won = 0, beaten = 0, cheaper = 0;
  for (let i = 0; i < 6; i++) {
    let run = await open();
    while (run.step === 'auction') {
      const v = view(run), l = v.lot!, top = Math.min(v.maxBid, Math.max(l.minNext, 130 + 40 * (i % 3))); for (const amount of [l.minNext - 1, v.maxBid + 1, 1.5, '200', null]) await me.fails(run, { type: 'limit', amount });
      const res = await me.act(run, { type: 'limit', amount: top }), calls = res.log!.filter(c => c.playerId === l.playerId), bids = calls.filter(c => c.kind === 'bid'), mine = bids.filter(c => c.teamId === v.userTeamId), sold = calls.find(c => c.kind === 'sold'), now = view(res.run);
      assert.ok(mine.length && mine.every(c => c.amount! <= top)); bids.reduce((a, c) => { assert.ok(c.amount! > a, 'the price only rises'); return c.amount!; }, l.high); checkMoney(now);
      if (sold?.teamId === v.userTeamId) { won++; assert.ok(sold.amount! <= top); if (sold.amount! < top) cheaper++; } else { beaten++; assert.ok(Math.max(...bids.map(c => c.amount!)) >= top, 'never lost below the amount'); if (!sold) { assert.equal(now.lot!.playerId, l.playerId); assert.equal(Date.parse(now.lot!.deadline), app.time.now + 19_000); } }
      run = res.run; if (run.step === 'auction' && view(run).lot!.playerId === l.playerId) run = (await me.act(run, { type: 'pass' })).run;
    }
    await me.act(run, { type: 'abandon' });
  }
  assert.ok(won > 5 && beaten > 5 && cheaper > 2, `won ${won}, beaten ${beaten}, cheaper ${cheaper}`);
});
