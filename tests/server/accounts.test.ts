import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { Me, StoredMatch } from '../../shared/api.ts';
import { db } from '../../shared/db.ts';
import { boot, playThrough } from './helpers.ts';
let app: Awaited<ReturnType<typeof boot>>; before(async () => { app = await boot(); }); after(() => app.close());

test('auth, sessions, guest upgrade', async () => {
  const c = await app.client(true); assert.ok(c.me.guest); assert.equal((await c.req('POST', '/api/auth/guest')).body.id, c.id, 'a second guest call keeps the same guest');
  const run = await playThrough(c, await c.start('dream')); assert.ok(!run.ranked); assert.equal(run.result!.points, 0);
  const guestCookie = c.cookie;
  for (const [name, password, status] of [['ab', 'long enough', 400], ['Guest 12', 'long enough', 400], ['Computer', 'long enough', 400], ['<script>', 'long enough', 400], ['Mira', 'short', 400], ['Mira', 'long enough', 200]] as const) { const r = await c.req('POST', '/api/auth/signup', { name, password }); assert.equal(r.status, status, JSON.stringify(r.body)); if (status === 200) { assert.equal(r.body.id, c.id); assert.equal(r.body.guest, false); assert.match(r.headers.getSetCookie()[0]!, /HttpOnly; SameSite=Lax/); } }
  assert.equal((await fetch(app.url + '/api/me', { headers: { cookie: guestCookie } })).status, 401, 'the old session is closed');
  assert.ok(!(await c.get(run.id)).ranked, 'earlier guest runs stay unranked'); const next = await c.start('dream'); assert.ok(next.ranked);
  const x = await app.client(true); assert.equal((await x.req('POST', '/api/auth/signup', { name: 'MIRA', password: 'long enough' })).status, 409);
  assert.equal((await x.req('POST', '/api/auth/login', { name: 'Mira', password: 'wrong one' })).status, 401); assert.equal((await x.req('POST', '/api/auth/login', { name: 'Nobody', password: 'wrong one' })).status, 401);
  assert.equal((await x.req<Me>('POST', '/api/auth/login', { name: 'mira', password: 'long enough' })).body.id, c.id);
  await x.req('POST', '/api/auth/logout'); assert.equal((await x.req('GET', '/api/me')).status, 401);
  const stored = app.app.store.raw.prepare('SELECT token_hash FROM sessions').all() as { token_hash: string }[]; assert.ok(stored.every(s => /^[0-9a-f]{64}$/.test(s.token_hash) && !c.cookie.includes(s.token_hash)));
});
test('two people racing for one name', async () => {
  const [a, b] = [await app.client(true), await app.client(true)], r = await Promise.all([a, b].map(c => c.req('POST', '/api/auth/signup', { name: 'Racer', password: 'long enough' }))); assert.deepEqual(r.map(x => x.status).sort(), [200, 409]);
});
test('runs and unfinished replays are private', async () => {
  const a = await app.client(), b = await app.client(); let run = await playThrough(a, await a.start('dream'), { stop: r => r.matchIds.length > 0 }); const m = run.matchIds[0]!;
  assert.equal((await b.req('GET', `/api/runs/${run.id}`)).status, 403); assert.equal((await b.req('POST', `/api/runs/${run.id}/action`, { type: 'abandon' })).status, 403); assert.equal((await fetch(`${app.url}/api/runs/${run.id}`)).status, 401);
  assert.equal((await b.req('GET', `/api/matches/${m}`)).status, 403); const mine = (await a.req<StoredMatch>('GET', `/api/matches/${m}`)).body; assert.equal(mine.result.seed, ''); assert.ok(mine.result.rallies.length > 40);
  run = await playThrough(a, run); assert.equal((await b.req('GET', `/api/matches/${m}`)).status, 200); assert.equal((await b.req('GET', '/api/runs/none')).status, 404); assert.equal((await b.req('GET', '/api/matches/none')).status, 404);
});
test('HTTP hardening', async () => {
  const c = await app.client(), post = (headers: Record<string, string>, body: unknown = { mode: 'dream' }) => c.req('POST', '/api/runs', body, headers);
  assert.equal((await post({ origin: 'https://evil.example' })).status, 403); assert.equal((await post({ origin: 'null' })).status, 403); assert.equal((await post({ origin: app.url })).status, 200);
  assert.equal((await post({}, { mode: 'dream', pad: 'x'.repeat(20_000) })).status, 413); assert.equal((await post({}, [1])).status, 400); assert.equal((await post({}, { mode: 'toString' })).status, 400); assert.equal((await post({ 'content-type': 'text/plain' })).status, 400);
  for (const p of ['/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/package.json', '/..%5c..%5cpackage.json', '/assets/../../package.json']) { const r = await c.req('GET', p); assert.ok(r.status === 404, `${p} ${r.status}`); }
  const cat = await c.req('GET', '/api/catalog'); assert.equal(cat.body.players.length, db.players.size); assert.equal(cat.headers.get('content-encoding'), 'gzip'); assert.equal((await c.req('GET', '/api/catalog', undefined, { 'if-none-match': cat.headers.get('etag')! })).status, 304);
  assert.equal(cat.headers.get('x-content-type-options'), 'nosniff'); assert.equal((await c.req('GET', '/api/nope')).status, 404); assert.equal((await c.req('GET', '/api/leaderboard?period=x')).status, 400);
});
