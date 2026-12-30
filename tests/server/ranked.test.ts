import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { MODES, type Home, type Me, type Profile, type RunView } from '../../shared/api.ts';
import { createApp } from '../../server/app.ts';
import { boot, playThrough, type Client } from './helpers.ts';
let app: Awaited<ReturnType<typeof boot>>; before(async () => { app = await boot(); }); after(() => app.close());
const me = async (c: Client) => (await c.req<Me>('GET', '/api/me')).body;

test('unlimited attempts, only the first started run of the day is ranked', async () => {
  const c = await app.client(), first = await c.start('spin'); assert.ok(first.ranked); assert.equal((await c.start('spin')).id, first.id, 'the unfinished run is returned');
  assert.ok((await c.start('dream')).ranked, 'each mode has its own slot'); await playThrough(c, first); const pts = (await me(c)).points; assert.ok(pts >= 10);
  for (let i = 0; i < 5; i++) { const r = await playThrough(c, await c.start('spin')); assert.ok(!r.ranked); assert.equal(r.result!.points, 0); }
  const m = await me(c); assert.equal(m.points, pts); assert.equal(m.today.modes.spin.runsToday, 6); assert.ok(m.today.modes.spin.rankedUsed); assert.ok(!m.today.modes.draft.rankedUsed);
  const rows = app.app.store.raw.prepare('SELECT COUNT(*) n, COUNT(DISTINCT run_id) r FROM rewards WHERE user_id = ?').get(c.id) as { n: number; r: number }; assert.equal(rows.r, 1);
  assert.throws(() => app.app.store.raw.exec(`INSERT INTO rewards SELECT * FROM rewards WHERE user_id = '${c.id}'`), /UNIQUE/);
});
test('abandoning keeps the ranked slot used and pays nothing', async () => {
  const c = await app.client(), r = await c.start('draft'); const gone = (await c.act(r, { type: 'abandon' })).run; assert.equal(gone.status, 'done'); assert.equal(gone.result!.placement, 'abandoned');
  assert.ok((await me(c)).today.modes.draft.rankedUsed); assert.ok(!(await c.start('draft')).ranked); assert.equal((await me(c)).points, 0); assert.equal((await me(c)).streak, 0);
  const board = (await c.req('GET', '/api/leaderboard?period=all')).body; assert.ok(!board.rows.some((x: { userId: string }) => x.userId === c.id));
});
test('double submits act once', async () => {
  const c = await app.client(); let run = await playThrough(c, await c.start('dream'), { stop: r => r.step === 'qualifier' }) as RunView & { rev: number };
  const url = `/api/runs/${run.id}/action`, both = await Promise.all([1, 2].map(() => c.req('POST', url, { type: 'play', rev: run.rev }))); assert.deepEqual(both.map(r => r.status).sort(), [200, 409]); assert.equal((await c.get(run.id)).matchIds.length, 1);
  // Without `rev`: the second request reaches the server before the first one is complete.
  run = await c.get(run.id) as typeof run; if (run.status === 'done') return; const before = run.matchIds.length;
  const slow = () => { let done!: (n: number) => void; const status = new Promise<number>(r => { done = r; }), q = http.request(app.url + url, { method: 'POST', headers: { 'content-type': 'application/json', cookie: c.cookie } }, r => { r.resume(); done(r.statusCode!); }); q.write('{"type":'); return { status, end: () => q.end('"play"}') }; };
  const a = slow(), b = slow(); await new Promise(r => setTimeout(r, 150)); a.end(); b.end(); assert.deepEqual((await Promise.all([a.status, b.status])).sort(), [200, 409]); assert.equal((await c.get(run.id)).matchIds.length, before + 1);
});
test('no response ever contains a seed', async () => {
  const c = await app.client();
  const scan = (v: unknown, path = ''): void => { if (!v || typeof v !== 'object') return; for (const [k, x] of Object.entries(v)) { const at = `${path}.${k}`; if (k === 'seed') assert.ok(x === '' || x === null || (typeof x === 'number' && x >= 1 && x <= 8), at); assert.ok(!['salt', 'secret', 'valuation', 'values', 'traits', 'lots', 'seen'].includes(k), at); scan(x, at); } };
  for (const mode of MODES) { const run = await playThrough(c, await c.start(mode), { each: (r, res) => { scan(r); scan(res); for (const f of r.status === 'tournament' ? r.tournament!.stages.at(-1)!.rounds.slice(r.tournament!.roundIdx).flatMap(x => x.fixtures) : []) assert.ok(!f.result, 'future fixtures have no result'); const salt = app.app.store.getRun(r.id)!.salt; assert.ok(!JSON.stringify(r).includes(salt)); } }); scan((await c.req('GET', `/api/matches/${run.lastMatchId}`)).body); }
  const home = (await c.req<Home>('GET', '/api/home')).body; assert.equal(home.recent.length, 5); assert.ok(home.board.some(r => r.me)); const p = (await c.req<Profile>('GET', `/api/profile/${c.id}`)).body; assert.equal(p.matches, p.wins + p.losses); assert.equal(p.recentRuns.length, 5); assert.ok(p.topPlayers.length && p.records.length); assert.ok((await c.req('GET', '/api/stats')).body.matches >= p.matches); scan(home); scan(p);
});
test('midnight: new ranked slot, runs keep their day, streaks and boards follow', async () => {
  app.time.now = Date.parse('2026-03-07T04:59:00Z'); const c = await app.client(); assert.equal((await me(c)).today.day, '2026-03-06'); assert.equal((await me(c)).today.resetsAt, '2026-03-07T05:00:00.000Z');
  const late = await c.start('dream'); app.time.now += 120_000; assert.equal((await me(c)).today.day, '2026-03-07'); assert.ok(!(await me(c)).today.modes.dream.rankedUsed); assert.equal((await me(c)).today.modes.dream.activeRunId, late.id);
  assert.equal((await c.start('dream')).id, late.id); const done = await playThrough(c, late); assert.equal(done.day, '2026-03-06'); assert.ok(done.ranked);
  const daily = async () => (await c.req('GET', '/api/leaderboard?period=daily&mode=dream')).body; assert.equal((await daily()).me, undefined); assert.ok((await c.req('GET', '/api/leaderboard?period=weekly&mode=dream')).body.me.points > 0);
  assert.ok((await playThrough(c, await c.start('dream'))).ranked); assert.equal((await daily()).me.runs, 1); assert.equal((await me(c)).streak, 2);
  app.time.now = Date.parse('2026-03-09T03:59:00Z'); assert.equal((await me(c)).today.day, '2026-03-08'); assert.equal((await me(c)).streak, 2, 'yesterday still counts'); app.time.now += 60_000; assert.equal((await me(c)).today.day, '2026-03-09', 'reset after the 23 hour day'); assert.equal((await me(c)).streak, 0); assert.equal((await me(c)).bestStreak, 2);
});
test('data survives a restart', async () => {
  const again = createApp({ dbPath: `${app.dir}/test.sqlite`, secret: 'test-secret-value' }); try { assert.ok(again.store.stats().matches > 0); } finally { again.close(); }
});
test('rate limits answer 429', async () => {
  const x = createApp({ dbPath: ':memory:', secret: 's', limits: { auth: 2, action: 3 } }), s = http.createServer(x); await new Promise<void>(r => s.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${(s.address() as { port: number }).port}`;
  try { const codes = []; let cookie = ''; for (let i = 0; i < 3; i++) { const r = await fetch(url + '/api/auth/guest', { method: 'POST' }); codes.push(r.status); cookie ||= r.headers.getSetCookie()[0]!.split(';')[0]!; await r.text(); } assert.deepEqual(codes, [200, 200, 429]);
    const acts = []; for (let i = 0; i < 4; i++) { const r = await fetch(url + '/api/runs', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{"mode":"create"}' }); acts.push(r.status); await r.text(); } assert.deepEqual(acts, [200, 200, 200, 429]); } finally { s.closeAllConnections(); s.close(); x.close(); }
});
