import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { CreateView, RunView } from '../../shared/api.ts';
import { db, STATS } from '../../shared/db.ts';
import { lineupErrors, slotPos } from '../../shared/roster.ts';
import bodies from '../../data/bodies.json' with { type: 'json' };
import { boot, playThrough, type Client } from './helpers.ts';
let app: Awaited<ReturnType<typeof boot>>, me: Client; before(async () => { app = await boot(); me = await app.client(); }); after(() => app.close());
const BODIES = bodies as unknown as Record<string, [number, number]>;
const view = (r: RunView) => r.view as CreateView;

for (const pos of ['OH', 'LI'] as const) test(`${pos}: eight spins, rerolls, offers, lineup, championship`, async () => {
  let run = await me.start('create'); await me.fails(run, { type: 'spin' }); await me.fails(run, { type: 'setup', name: '<>', pos }); await me.fails(run, { type: 'setup', name: 'x'.repeat(25), pos }); await me.fails(run, { type: 'setup', name: 'Ada', pos: 'QB' });
  run = (await me.act(run, { type: 'setup', name: 'Wrong', pos: 'S' })).run; run = (await me.act(run, { type: 'setup', name: '  Ada <b>Quill</b> ', pos })).run;
  assert.equal(view(run).name, 'Ada bQuillb'); assert.equal(view(run).spinsTotal, 8); await me.fails(run, { type: 'reroll' });
  assert.equal(run.step, 'spin'); await me.fails(run, { type: 'take', key: 'pwr' });
  const seen = new Set<string>(); let spins = 0;
  while (run.step === 'spin') {
    run = (await me.act(run, { type: 'spin' })).run; spins++; if (spins === 1) await me.fails(run, { type: 'setup', name: 'Late', pos: 'S' });
    assert.equal(view(run).reel!.at(-1), view(run).landed); assert.ok(!seen.has(view(run).landed!)); seen.add(view(run).landed!); await me.fails(run, { type: 'spin' });
    if (spins <= 3) { const taken = view(run).taken; run = (await me.act(run, { type: 'reroll' })).run; assert.ok(!seen.has(view(run).landed!)); seen.add(view(run).landed!); assert.deepEqual(view(run).taken, taken); }
    else await me.fails(run, { type: 'reroll' });
    for (const key of ['cm', 'body', 'srv', 'total']) await me.fails(run, { type: 'take', key }); if (spins === 2) await me.fails(run, { type: 'take', key: view(run).taken[0]!.key });
    const keys = view(run).remaining, landed = view(run).landed!, key = pos === 'LI' ? keys.at(-1)! : keys[0]!; assert.equal(keys.length, 9 - spins); run = (await me.act(run, { type: 'take', key })).run; assert.deepEqual(view(run).taken.at(-1), { key, value: key === 'height' ? BODIES[landed]![0] : key === 'weight' ? BODIES[landed]![1] : db.players.get(landed)!.stats[key], fromId: landed });
  }
  assert.equal(spins, 8); const p = view(run).built!, got = (k: string) => view(run).taken.find(t => t.key === k)!.value; assert.deepEqual(p.body, { cm: got('height'), kg: got('weight') }); assert.ok(p.custom); assert.equal(p.id, `custom-${run.id}`); assert.deepEqual(Object.keys(p.stats).sort(), [...STATS].sort()); assert.equal(p.total, STATS.reduce((a, k) => a + p.stats[k], 0));
  const offers = view(run).offers!; assert.equal(offers.length, 3); assert.equal(new Set(offers.flatMap(o => o.squad)).size, 18, 'nobody is on two offers'); assert.ok(offers.every(o => !/\d/.test(o.pitch))); const other = [...db.schools.keys()].find(s => !offers.some(o => o.schoolId === s)); await me.fails(run, { type: 'offer', schoolId: other });
  run = (await me.act(run, { type: 'offer', schoolId: offers[0]!.schoolId })).run; assert.equal(run.step, 'lineup'); assert.deepEqual(lineupErrors(view(run).lineup), []); assert.deepEqual(view(run).lineup.filter(l => !l.player.custom).map(l => l.player.id).sort(), [...offers[0]!.squad].sort(), 'the team on the card is the team you get');
  for (const l of view(run).lineup) if (!l.player.custom) assert.deepEqual(l.player, db.players.get(l.player.id), 'team-mates keep their sheet stats');
  const mine = view(run).lineup.find(l => l.player.id === p.id)!; assert.equal(mine.slot === 'SUB', pos === 'LI'); assert.equal(view(run).rivals.length, 15);
  if (pos === 'OH') { await me.fails(run, { type: 'swap', slot: mine.slot }); const sub = view(run).lineup.find(l => l.slot === 'SUB')!, target = view(run).lineup.find(l => l.slot !== 'SUB' && l.slot !== mine.slot && slotPos(l.slot) === sub.player.pos);
    if (target) { run = (await me.act(run, { type: 'swap', slot: target.slot })).run; assert.equal(view(run).lineup.find(l => l.slot === target.slot)!.player.id, sub.player.id); assert.notEqual(view(run).lineup.find(l => l.slot === 'SUB')!.player.id, view(run).aceId); } }
  run = await playThrough(me, run); assert.equal(run.tournament!.format, 'schools16'); assert.equal(run.status, 'done');
  assert.ok((await me.req('GET', '/api/profile/me')).body.customPlayers.some((x: { id: string }) => x.id === p.id));
});
