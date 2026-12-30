import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { FieldSquad, SpinView } from '../../shared/api.ts';
import { db } from '../../shared/db.ts';
import { lineupErrors, openSlot, teamErrors } from '../../shared/roster.ts';
import { boot, playThrough } from './helpers.ts';
let app: Awaited<ReturnType<typeof boot>>; before(async () => { app = await boot(); }); after(() => app.close());

test('spins only offer legal signings; the field is shared, honest and rolls over with real squads', async () => {
  const a = await app.client(), b = await app.client(), g = await app.client(true);
  let run = await a.start('spin'); await a.fails(run, { type: 'spin' }); await a.fails(run, { type: 'reroll' });
  run = await playThrough(a, run, { stop: r => r.step === 'lineup', each: (r, res) => {
    const v = r.view as SpinView; if (r.step === 'wheel') { assert.equal(v.lastSchool!.reel.at(-1), v.schoolSpun); assert.ok(v.wheel.length);
      for (const w of v.wheel) if (w.type === 'coach') assert.ok(!v.coachId); else { const p = db.players.get(w.id)!; assert.equal(p.schoolId, v.schoolSpun); assert.ok(openSlot(v.lineup, p.pos)); assert.ok(!v.lineup.some(l => l.player.id === p.id)); } }
    if (res && v.lastSpin && r.step !== 'wheel') assert.ok(v.lastSpin.wheel.some(w => w.id === v.lastSpin!.id));
  } });
  let v = run.view as SpinView; assert.deepEqual(lineupErrors(v.lineup), []); assert.ok(v.coachId); assert.equal(v.field.length, 19); assert.equal(v.field.filter(f => f.seed).length, 8);
  assert.ok(v.field.every(f => f.house && f.owner === 'House squad' && !teamErrors(f.team).length)); await a.fails(run, { type: 'submit' });
  run = await playThrough(a, run); assert.equal(run.tournament!.teams.length, 20); assert.equal(run.tournament!.teams.at(-1)!.id, 'user');
  v = run.view as SpinView; assert.deepEqual(v.ranking, { rank: 1, of: 1, seedChance: 'strong' });
  run = (await a.act(run, { type: 'submit' })).run; assert.ok((run.view as SpinView).submitted); await a.fails(run, { type: 'submit' });
  let second = await playThrough(a, await a.start('spin')); assert.ok(!second.ranked); await a.fails(second, { type: 'submit' });
  let guest = await playThrough(g, await g.start('spin')); await g.fails(guest, { type: 'submit' });
  let rb = await playThrough(b, await b.start('spin')); await b.act(rb, { type: 'submit' });

  const today = (await a.req('GET', '/api/field')).body; assert.deepEqual((await b.req('GET', '/api/field')).body, today); assert.deepEqual((rb.view as SpinView).field, today.squads);
  app.time.now += 24 * 3600_000; app.app.rollover();
  const next = (await b.req<{ day: string; squads: FieldSquad[] }>('GET', '/api/field')).body; assert.equal(next.day, '2026-03-03');
  const real = next.squads.filter(f => !f.house); assert.equal(real.length, 2); assert.deepEqual(new Set(real.map(f => f.owner)), new Set([a.name, b.name])); assert.deepEqual(next.squads.slice(0, 2), real); assert.equal(new Set(next.squads.map(f => f.teamId)).size, 19);
  assert.equal(((await a.get(run.id)).view as SpinView).ranking!.seedChance, 'locked');
  assert.deepEqual(((await a.get(run.id)).view as SpinView).field, today.squads, 'a run keeps the field of its own day');
  const own = await playThrough(a, await a.start('spin')); assert.ok(own.ranked); assert.equal(own.status, 'done'); // plays against a field holding their own squad
  for (const f of real) assert.equal((f.team as { ownerName?: string }).ownerName, f.owner);
});
