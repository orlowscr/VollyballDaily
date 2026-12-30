import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { CreateView, RunView } from '../../shared/api.ts';
import { db } from '../../shared/db.ts';
import { lineupErrors, slotPos } from '../../shared/roster.ts';
import { boot, playThrough, type Client } from './helpers.ts';
let app: Awaited<ReturnType<typeof boot>>, me: Client; before(async () => { app = await boot(); me = await app.client(); }); after(() => app.close());
const view = (r: RunView) => r.view as CreateView;
const stat = (id: string, key: string) => { const p = db.players.get(id)!; return key === 'height' || key === 'weight' ? p[key] : p.stats[key as 'pwr']; };

for (const pos of ['OH', 'LI'] as const) test(`${pos}: spins, rerolls, offers, lineup, championship`, async () => {
  let run = await me.start('create'); await me.fails(run, { type: 'spin' }); await me.fails(run, { type: 'setup', name: '<>', pos, year: 1 }); await me.fails(run, { type: 'setup', name: 'x'.repeat(25), pos, year: 1 }); await me.fails(run, { type: 'setup', name: 'Ada', pos: 'QB', year: 1 });
  run = (await me.act(run, { type: 'setup', name: 'Wrong', pos: 'S', year: 3 })).run; run = (await me.act(run, { type: 'setup', name: '  Ada <b>Quill</b> ', pos, year: 1 })).run;
  assert.equal(view(run).name, 'Ada bQuillb'); const total = pos === 'LI' ? 8 : 9; assert.equal(view(run).spinsTotal, total); await me.fails(run, { type: 'reroll' });
  const seen = new Set<string>(); let spins = 0;
  while (run.step === 'spin') {
    run = (await me.act(run, { type: 'spin' })).run; spins++; if (spins === 1) await me.fails(run, { type: 'setup', name: 'Late', pos: 'S', year: 1 });
    assert.equal(view(run).reel!.at(-1), view(run).landed); assert.ok(!seen.has(view(run).landed!)); seen.add(view(run).landed!); await me.fails(run, { type: 'spin' });
    if (spins <= 3) { const taken = view(run).taken; run = (await me.act(run, { type: 'reroll' })).run; assert.ok(!seen.has(view(run).landed!)); seen.add(view(run).landed!); assert.deepEqual(view(run).taken, taken); }
    else await me.fails(run, { type: 'reroll' });
    if (pos === 'LI') await me.fails(run, { type: 'take', key: 'srv' }); if (spins === 2) await me.fails(run, { type: 'take', key: view(run).taken[0]!.key });
    const last = spins === total, keys = view(run).remaining; assert.equal(keys.length, last ? total - 1 : total - spins);
    const old = view(run).taken, landed = view(run).landed!, key = last ? 'pwr' : keys[0]!; run = (await me.act(run, { type: 'take', key })).run;
    if (last) assert.equal(view(run).taken.find(t => t.key === 'pwr')!.value, Math.max(stat(landed, 'pwr'), old.find(t => t.key === 'pwr')!.value)); else assert.deepEqual(view(run).taken.at(-1), { key, value: stat(landed, key), fromId: landed });
  }
  assert.equal(spins, total); const p = view(run).built!; assert.ok(p.custom); assert.equal(p.id, `custom-${run.id}`); if (pos === 'LI') assert.equal(p.stats.srv, 40);
  const offers = view(run).offers!; assert.ok(offers.length >= 2 && offers.length <= 5); const other = [...db.schools.keys()].find(s => !offers.some(o => o.schoolId === s)); await me.fails(run, { type: 'offer', schoolId: other });
  run = (await me.act(run, { type: 'offer', schoolId: offers[0]!.schoolId })).run; assert.equal(run.step, 'lineup'); assert.deepEqual(lineupErrors(view(run).lineup), []);
  const mine = view(run).lineup.find(l => l.player.id === p.id)!; assert.equal(mine.slot === 'SUB', pos === 'LI'); assert.equal((run.view as unknown as { rivals: unknown[] }).rivals.length, 15);
  if (pos === 'OH') { await me.fails(run, { type: 'swap', slot: mine.slot }); const sub = view(run).lineup.find(l => l.slot === 'SUB')!, target = view(run).lineup.find(l => l.slot !== 'SUB' && l.slot !== mine.slot && slotPos(l.slot) === sub.player.pos);
    if (target) { run = (await me.act(run, { type: 'swap', slot: target.slot })).run; assert.equal(view(run).lineup.find(l => l.slot === target.slot)!.player.id, sub.player.id); assert.notEqual(view(run).lineup.find(l => l.slot === 'SUB')!.player.id, view(run).aceId); } }
  run = await playThrough(me, run); assert.equal(run.tournament!.format, 'schools16'); assert.equal(run.status, 'done');
  assert.ok((await me.req('GET', '/api/profile/me')).body.customPlayers.some((x: { id: string }) => x.id === p.id));
});
