import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, NOON } from '../server/helpers.ts';
import { next } from './modes.test.ts';
import { upgrade } from '../../universes/blue-lock/rules.ts';
import { MODES } from '../../universes/blue-lock/modes.ts';
import type { ActionResponse, RunView } from '../../universes/blue-lock/api.ts';
const U = '/api/u/blue-lock';
import { FORMATIONS, TACTICS, type Formation, type TacticId } from '../../universes/blue-lock/rules.ts';
test('blue lock runs: ranked once a day, private while played, stored replays, volleyball untouched', async () => {
  const s = await boot(NOON), c = await s.client(), d = await s.client(), g = await s.client(true); try {
    const volley = JSON.stringify([(await c.req('GET', '/api/me')).body, (await c.req('GET', '/api/stats')).body]);
    const play = async (mode: string) => { let r = (await c.req<RunView>('POST', U + '/runs', { mode })).body; for (let i = 0; r.view.step !== 'done'; i++) { assert.ok(i < 300); const x = await c.req<ActionResponse>('POST', `${U}/runs/${r.id}/action`, { ...next(r.view as never), rev: r.rev }); assert.equal(x.status, 200, JSON.stringify(x.body)); r = x.body.run; } return r; };
    for (const mode of MODES) { const r = await play(mode); assert.equal(r.ranked, true); assert.ok(r.view.result!.points >= 10); for (const id of r.view.matchIds) { const m = (await d.req('GET', `${U}/matches/${id}`)); assert.equal(m.status, 200); assert.equal(m.body.mine, false); assert.equal(m.body.match.seed, id); assert.ok(m.body.match.frames.length > 1000); } }
    // every entry on the board keeps the five, the formation and the tactic of the run it came from
    for (const mode of MODES) { const row = (await d.req('GET', `${U}/leaderboard?period=daily&mode=${mode}`)).body.rows[0], t = row.best.team; assert.equal(row.best.mode, mode); assert.equal(row.best.points, row.points); assert.equal(t.players.length, 5); assert.ok(t.players.every((p: { name: string }) => p.name)); assert.ok(FORMATIONS[t.formation as Formation]); assert.ok(TACTICS[t.tactic as TacticId]); }
    const top = (await d.req('GET', U + '/leaderboard?period=all')).body.rows[0].best, sheet = s.app.boards().find(b => b.tab === 'Blue Lock all time')!.rows[0]!; assert.equal(sheet[4], top.team.formation); assert.equal(sheet[5], TACTICS[top.team.tactic as TacticId].name); for (const p of top.team.players) assert.ok(sheet[6].includes(p.name));
    const again = await play('dream'); assert.equal(again.ranked, false); assert.equal(again.view.result!.points, 0);
    const board = (await d.req('GET', U + '/leaderboard')).body; assert.equal(board.rows.length, 1); assert.equal(board.rows[0].runs, 5); const me = (await c.req('GET', U + '/me')).body; assert.equal(me.points, board.rows[0].points); assert.equal(me.modes.dream.runsToday, 2);
    const prof = (await d.req('GET', `${U}/profile/${c.id}`)).body; assert.equal(prof.runs.length, 6);
    // rules at the door
    const run = (await c.req<RunView>('POST', U + '/runs', { mode: 'spin' })).body, url = `${U}/runs/${run.id}/action`;
    assert.equal((await c.req<RunView>('POST', U + '/runs', { mode: 'spin' })).body.id, run.id); assert.equal((await d.req('GET', `${U}/runs/${run.id}`)).status, 403); assert.equal((await d.req('POST', url, { type: 'pull' })).status, 403);
    assert.equal((await c.req('POST', url, { type: 'play' })).status, 400); assert.equal((await c.req('POST', url, { type: 'setup', name: 'Fine', color: '#3B82F6', rev: 7 })).status, 409); assert.equal((await c.req('POST', url, {})).status, 400);
    assert.equal((await c.req('POST', U + '/runs', { mode: 'chess' })).status, 400); assert.equal((await c.req('GET', '/api/u/other/me')).status, 404); assert.equal((await c.req('POST', '/api/u/other/runs', {})).status, 404); assert.equal((await c.req('POST', url, { type: 'pull' }, { origin: 'http://evil.example' })).status, 403);
    const guest = (await g.req<RunView>('POST', U + '/runs', { mode: 'draft' })).body; assert.equal(guest.ranked, false);
    assert.equal(JSON.stringify([(await c.req('GET', '/api/me')).body, (await c.req('GET', '/api/stats')).body]), volley);
  } finally { await s.close(); }
});
test('runs saved with the old four positions still open', () => {
  assert.deepEqual(JSON.parse('{"hero":{"pos":"WG"},"players":[{"name":"ST","pos":"DF","also":["AM","WG","ST"]},{"pos":"MID","also":[]}]}', upgrade), { hero: { pos: 'FWD' }, players: [{ name: 'ST', pos: 'DEF', also: ['MID', 'FWD'] }, { pos: 'MID', also: [] }] });
});
