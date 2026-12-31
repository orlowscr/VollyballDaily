import test from 'node:test';
import assert from 'node:assert/strict';
import { MODES } from '../../shared/api.ts';
import { boot, nextAction, NOON } from './helpers.ts';
for (const mode of MODES) test(`${mode}: skipping plays the same matches, stops at the playoffs, then ends`, async () => {
  const s = await boot(NOON), c = await s.client(); try {
    let r = await c.start(mode); while (!r.tournament) r = (await c.act(r, nextAction(r)!)).run;
    await c.fails(r, { type: 'skip', to: 'moon' });
    const before = r.matchIds.length; r = (await c.act(r, { type: 'skip', to: 'playoffs' })).run;
    if (r.status !== 'done') { const t = r.tournament!; assert.equal(t.stages[t.stageIdx]!.kind, 'knockout'); assert.notEqual(t.format, 'qualifier4'); await c.fails(r, { type: 'skip', to: 'playoffs' }); r = (await c.act(r, { type: 'skip', to: 'end' })).run; }
    assert.equal(r.status, 'done'); assert.ok(r.matchIds.length > before); assert.ok(r.result!.placement !== 'abandoned');
    for (const id of r.matchIds) assert.equal((await c.req('GET', `/api/matches/${id}`)).status, 200);
    const wins = (await c.req('GET', '/api/profile/me')).body; assert.equal(wins.matches, r.matchIds.length);
  } finally { await s.close(); }
});
