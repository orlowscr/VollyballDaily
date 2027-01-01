import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { heightText, usualWeight, weightText } from '../../shared/body.ts'; import { db } from '../../shared/db.ts'; import type { CreateView } from '../../shared/api.ts'; import { BY_ID } from '../../universes/blue-lock/rules.ts'; import { init, reduce, view, type Action, type State } from '../../universes/blue-lock/modes.ts'; import { boot, playThrough } from './helpers.ts';
import { loadFromDisk } from '../../shared/load-node.ts'; loadFromDisk();
const json = (f: string) => JSON.parse(fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8')), BODIES = json('data/bodies.json') as Record<string, [number, number]>, HEIGHTS = json('universes/blue-lock/heights.json') as Record<string, number>;
test('every height and weight belongs to a character; weights are the sheet\'s', () => {
  assert.equal(heightText(185), '185 cm (6′1″)'); assert.equal(heightText(169.2), '169.2 cm (5′7″)'); assert.equal(weightText(75), '75 kg (165 lb)'); assert.equal(weightText(usualWeight(175), true), 'about 70 kg (154 lb)');
  const sheet = new Map(fs.readFileSync(new URL('../../rosters/my-roster.csv', import.meta.url), 'utf8').trim().split(/\r?\n/).slice(1).map(l => { const c = l.split(','); return [c[0]!, +c[3]!]; }));
  for (const p of db.players.values()) { const b = BODIES[p.id]!; assert.ok(b && b[0] > 150 && b[0] < 205, p.name); assert.equal(b[1], sheet.get(p.name), p.name); } assert.equal(Object.keys(BODIES).length, db.players.size);
  for (const [id, cm] of Object.entries(HEIGHTS)) { assert.ok(BY_ID.has(id), id); assert.ok(cm > 160 && cm < 200, id); }
});
test('create: a spin gives the height and weight of one character, nobody can choose them, and they stay on the player', async () => {
  const app = await boot(); try {
    const c = await app.client(), run = await c.start('create'), set = (await c.act(run, { type: 'setup', name: 'Ada Quill', pos: 'OH', cm: 201, kg: 93 } as never)).run; assert.equal(set.step, 'body'); assert.equal((set.view as CreateView).body, undefined);
    const spun = (await c.act(set, { type: 'spin' })).run, v = spun.view as CreateView, b = v.body!; assert.deepEqual([b.cm, b.kg], BODIES[b.from!]); assert.equal(v.bodyReel!.at(-1), b.from); assert.equal(v.spinsUsed, 0);
    const done = await playThrough(c, spun), w = done.view as CreateView; assert.equal(done.status, 'done'); assert.deepEqual(w.built!.body, b); assert.equal(w.bodyReel, undefined); assert.equal(w.taken.length, 6);
    const mine = (await c.req('GET', '/api/leaderboard?period=daily&mode=create')).body.rows[0].best.team.lineup.find((l: { player: { custom?: boolean } }) => l.player.custom); assert.deepEqual(mine.player.body, b);
    assert.deepEqual((await c.req('GET', '/api/profile/me')).body.customPlayers[0].body, b);
  } finally { await app.close(); }
});
test('blue lock spins for them too: a real height, a worked-out weight that says so', () => {
  const seen = new Set<string>(); for (let i = 0; i < 40; i++) {
    const ctx = { seed: 'body' + i, runId: 'r', ranked: true }; let s: State = init('create', ctx); const go = (a: Action) => { s = reduce(s, a, ctx).state; };
    go({ type: 'hero', name: 'Ada Quill', nationality: 'Japan', pos: 'FWD', cm: 150, kg: 45 } as Action); assert.equal(s.step, 'body'); assert.equal(s.hero!.body, undefined); assert.throws(() => go({ type: 'confirm' }), /Spin/); assert.throws(() => go({ type: 'take', attr: 'shoot' }));
    go({ type: 'spin' }); const b = s.hero!.body!; assert.equal(b.cm, HEIGHTS[b.from!]); assert.equal(b.kg, usualWeight(b.cm)); assert.equal(b.about, true); assert.equal(view(s).hero!.reel!.at(-1), b.from); assert.throws(() => go({ type: 'spin' }), /already/); seen.add(b.from!);
    go({ type: 'confirm' }); assert.equal(s.step, 'take'); assert.equal(s.hero!.reel, undefined); while (s.step === 'take') go({ type: 'take', attr: (['shoot', 'offense', 'speed', 'defense', 'pass', 'dribble'] as const)[s.hero!.taken.length]! }); assert.deepEqual(s.me.hero!.body, b);
  } assert.ok(seen.size > 15);
});
