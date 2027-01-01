import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { heightText, usualWeight, weightText } from '../../shared/body.ts'; import { db } from '../../shared/db.ts'; import type { Action as Act, CreateView } from '../../shared/api.ts'; import { BY_ID } from '../../universes/blue-lock/rules.ts'; import { bodyOf } from '../../universes/blue-lock/body.ts'; import { create, type CreateState } from '../../server/modes/create.ts'; import type { Ctx } from '../../server/modes/common.ts'; import { init, openTakes, reduce, view, type Action, type State } from '../../universes/blue-lock/modes.ts'; import { boot, playThrough } from './helpers.ts';
import { loadFromDisk } from '../../shared/load-node.ts'; loadFromDisk();
const json = (f: string) => JSON.parse(fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8')), BODIES = json('data/bodies.json') as Record<string, [number, number]>, HEIGHTS = json('universes/blue-lock/heights.json') as Record<string, number>;
test('every height and weight belongs to a character; weights are the sheet\'s', () => {
  assert.equal(heightText(185), '185 cm (6′1″)'); assert.equal(heightText(169.2), '169.2 cm (5′7″)'); assert.equal(weightText(75), '75 kg (165 lb)'); assert.equal(weightText(usualWeight(175), true), 'about 70 kg (154 lb)');
  const sheet = new Map(fs.readFileSync(new URL('../../rosters/my-roster.csv', import.meta.url), 'utf8').trim().split(/\r?\n/).slice(1).map(l => { const c = l.split(','); return [c[0]!, +c[3]!]; }));
  for (const p of db.players.values()) { const b = BODIES[p.id]!; assert.ok(b && b[0] > 150 && b[0] < 205, p.name); assert.equal(b[1], sheet.get(p.name), p.name); } assert.equal(Object.keys(BODIES).length, db.players.size);
  for (const [id, cm] of Object.entries(HEIGHTS)) { assert.ok(BY_ID.has(id), id); assert.ok(cm > 160 && cm < 200, id); }
});
test('create: height and weight are picks like the stats, never sent by the browser, and stay on the player', async () => {
  const app = await boot(); try {
    const c = await app.client(); let run = await c.start('create'); run = (await c.act(run, { type: 'setup', name: 'Ada Quill', pos: 'OH', cm: 201, kg: 93 } as never)).run; run = (await c.act(run, { type: 'spin' })).run; const v = run.view as CreateView, [cm, kg] = BODIES[v.landed!]!; assert.deepEqual(v.landedBody, { cm, kg });
    run = (await c.act(run, { type: 'take', key: 'height', value: 250 } as never)).run; assert.deepEqual((run.view as CreateView).taken, [{ key: 'height', value: cm, fromId: v.landed }]); run = (await c.act(run, { type: 'spin' })).run; await c.fails(run, { type: 'take', key: 'height' });
    const done = await playThrough(c, run), w = done.view as CreateView, b = w.built!.body!; assert.equal(done.status, 'done'); assert.equal(w.taken.length, 8); assert.equal(b.cm, cm); assert.equal(b.kg, w.taken.find(t => t.key === 'weight')!.value);
    const mine = (await c.req('GET', '/api/leaderboard?period=daily&mode=create')).body.rows[0].best.team.lineup.find((l: { player: { custom?: boolean } }) => l.player.custom); assert.deepEqual(mine.player.body, b); assert.deepEqual((await c.req('GET', '/api/profile/me')).body.customPlayers[0].body, b);
  } finally { await app.close(); }
});
test('create: runs saved under the older rules go on', () => {
  const ctx = { seed: 'old', runId: 'old', userName: 'Ada', day: '2026-03-02', ranked: true } as unknown as Ctx;
  for (const [step, body] of [['body', undefined], ['spin', { cm: 180.6, kg: 66.3, from: 'x' }]] as const) { const s = { ...create.init(ctx), name: 'Ada', pos: 'OH', step, body } as CreateState; let n = 0; const go = (a: Act) => { s.n++; create.act(s, a, ctx); };
    while (s.step !== 'sign') { go({ type: 'spin' }); assert.equal(create.view(s, ctx).kind, 'create'); n++; go({ type: 'take', key: (create.view(s, ctx) as CreateView).remaining.at(-1)! }); } assert.equal(n, body ? 6 : 8); assert.equal(s.built!.total, s.taken.filter(t => t.key !== 'height' && t.key !== 'weight').reduce((a, t) => a + t.value, 0)); assert.ok(s.built!.body!.cm > 150); if (body) assert.equal(s.built!.body!.cm, 180.6); }
});
const KEYS = ['shoot', 'offense', 'speed', 'defense', 'pass', 'dribble', 'height', 'weight'] as const;
test('blue lock picks them too: a real height, a worked-out weight that says so, and never a dead end', () => {
  let unlisted = 0; for (let i = 0; i < 150; i++) {
    const ctx = { seed: 'body' + i, runId: 'r', ranked: true }; let s: State = init('create', ctx); const go = (a: Action) => { s = reduce(s, a, ctx).state; };
    go({ type: 'hero', name: 'Ada Quill', nationality: 'Japan', pos: 'FWD', cm: 150, kg: 45 } as Action); assert.equal(s.step, 'take'); assert.ok(!view(s).me.hero);
    const order = i % 2 ? KEYS : [...KEYS].reverse(); let spins = 0; while (s.step === 'take') { spins++; assert.equal(view(s).hero!.reel!.at(-1), s.from); const open = openTakes(s.hero!), from = bodyOf(s.from!);
      if (!from) { unlisted++; for (const attr of ['height', 'weight'] as const) if (open.includes(attr)) assert.throws(() => go({ type: 'take', attr }), /not listed/); }
      const attr = order.find(k => open.includes(k) && (from || (k !== 'height' && k !== 'weight'))); assert.ok(attr, 'somebody with nothing to give'); go({ type: 'take', attr }); }
    assert.equal(spins, 8); assert.equal(s.hero!.reel, undefined); const h = s.me.hero!, at = (k: string) => s.hero!.taken.find(t => t.attr === k)!; assert.deepEqual(h.body, { cm: HEIGHTS[at('height').from], kg: usualWeight(HEIGHTS[at('weight').from]!), about: true });
    assert.ok(Object.values(h.attr).every(x => x < 100)); assert.equal(Object.keys(h.attr).length, 6); if (i < 10) { go({ type: 'offer', group: s.offers![0]! }); for (const r of s.rivals) assert.ok(r.hero!.body!.cm > 160 && Object.keys(r.hero!.attr).length === 6); }
  } assert.ok(unlisted > 20);
});
test('blue lock: runs saved under the older rules go on', () => {
  const ctx = { seed: 'old', runId: 'r', ranked: true }; for (const body of [undefined, { cm: 183, kg: 76, about: true }]) {
    let s = init('create', ctx); s.step = 'body'; s.hero = { name: 'Ada', nationality: 'Japan', pos: 'MID', taken: [], ...(body ? { body, reel: ['rin-itoshi'] } : {}) }; s = reduce(s, { type: body ? 'confirm' : 'spin' }, ctx).state; let n = 0;
    while (s.step === 'take') { n++; s = reduce(s, { type: 'take', attr: openTakes(s.hero!).filter(k => bodyOf(s.from!) || (k !== 'height' && k !== 'weight'))[0]! }, ctx).state; } assert.equal(n, body ? 6 : 8); if (body) assert.deepEqual(s.me.hero!.body, body); }
});
