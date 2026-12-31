import test from 'node:test'; import assert from 'node:assert/strict';
import { heightText, weightText } from '../../shared/body.ts'; import type { CreateView } from '../../shared/api.ts'; import { init, reduce, type Action, type State } from '../../universes/blue-lock/modes.ts'; import { boot, playThrough } from './helpers.ts';
test('height and weight are chosen in Create, checked, and kept on the player', async () => {
  assert.equal(heightText(185), '185 cm (6′1″)'); assert.equal(heightText(183), '183 cm (6′0″)'); assert.equal(weightText(75), '75 kg (165 lb)');
  const app = await boot(); try {
    const c = await app.client(), run = await c.start('create'), base = { type: 'setup', name: 'Ada Quill', pos: 'OH' } as const;
    for (const bad of [{ cm: 149, kg: 70 }, { cm: 216, kg: 70 }, { cm: 180, kg: 44 }, { cm: 180, kg: 121 }, { cm: 180.5, kg: 70 }, { cm: '180', kg: 70 }, { cm: 180 }, { kg: 70 }]) await c.fails(run, { ...base, ...bad });
    const set = (await c.act(run, { ...base, cm: 201, kg: 93 })).run; assert.deepEqual((set.view as CreateView).body, { cm: 201, kg: 93 });
    const done = await playThrough(c, set); assert.equal(done.status, 'done'); assert.deepEqual((done.view as CreateView).built!.body, { cm: 201, kg: 93 });
    const mine = (await c.req('GET', '/api/leaderboard?period=daily&mode=create')).body.rows[0].best.team.lineup.find((l: { player: { custom?: boolean } }) => l.player.custom); assert.deepEqual(mine.player.body, { cm: 201, kg: 93 });
    assert.deepEqual((await c.req('GET', '/api/profile/me')).body.customPlayers[0].body, { cm: 201, kg: 93 });
  } finally { await app.close(); }
});
test('blue lock keeps them too, and they never change a result', () => {
  const ctx = { seed: 'body', runId: 'r', ranked: true }, hero = { type: 'hero', name: 'Ada Quill', nationality: 'Japan', pos: 'FWD' } as const;
  const play = (first: Action) => { let s: State = reduce(init('create', ctx), first, ctx).state; const go = (a: Action) => { s = reduce(s, a, ctx).state; };
    while (s.step === 'take') go({ type: 'take', attr: (['shoot', 'offense', 'speed', 'defense', 'pass', 'dribble'] as const)[s.hero!.taken.length]! }); go({ type: 'offer', group: s.offers![0]! }); go({ type: 'team', formation: s.me.formation ?? '2-1-2', tactic: s.me.tactic ?? 'balanced', ids: s.me.ids } as Action); go({ type: 'skip', to: 'end' } as Action); return s; };
  const small = play({ ...hero, cm: 150, kg: 45 }), big = play({ ...hero, cm: 215, kg: 120 }), none = play(hero); assert.deepEqual(small.me.hero!.body, { cm: 150, kg: 45 }); assert.equal(none.me.hero!.body, undefined);
  assert.ok(small.result); for (const x of [big, none]) { assert.deepEqual(x.result, small.result); assert.equal(x.wins, small.wins); assert.deepEqual(x.me.hero!.attr, small.me.hero!.attr); }
  for (const bad of [{ cm: 149, kg: 70 }, { cm: 180 }, { cm: NaN, kg: 70 }]) assert.throws(() => reduce(init('create', ctx), { ...hero, ...bad }, ctx), /height/);
});
