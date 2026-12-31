/** Regressions for the independent audit. */
import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http';
import type { PlanId } from '../../shared/types.ts'; import type { AuctionView, RunView } from '../../shared/api.ts'; import { db } from '../../shared/db.ts'; import { loadFromDisk } from '../../shared/load-node.ts'; import { activeSynergies } from '../../shared/synergy.ts';
import type { Ctx } from '../../server/modes/common.ts'; import { initRun, reduce, runView } from '../../server/modes/index.ts'; import { boot, nextAction } from './helpers.ts';
loadFromDisk(); const ctx = (seed: string): Ctx => ({ seed, now: 0, runId: 'r', userName: 'T', ranked: false, field: [] }), view = (s: ReturnType<typeof initRun>, c: Ctx) => ({ ...runView({ id: 'r', day: '', ranked: false }, s, c), rev: 0 }) as RunView;
test('a rival plays the gameplan that was shown, whatever the user submits', () => {
  let checked = 0; for (let i = 0; i < 6; i++) { const c = ctx('plan' + i); let s = initRun('draft', c); while (!s.tournament) s = reduce(s, nextAction(view(s, c))!, c).state;
    while (!s.result) { const v = view(s, c), f = v.userFixture!, rid = f.a === 'user' ? f.b : f.a, shown = v.tournament!.teams.find(t => t.id === rid)!.plan; let next = s;
      for (const plan of db.plans.keys()) { const o = reduce(s, { type: 'play', plan: plan as PlanId }, c), m = o.match!; assert.equal(m.result.teams[1 - m.side]!.plan, shown); checked++; next = o.state; } s = next; } } assert.ok(checked > 100);
});
test('an auction sells exactly as many players as there are places, and waiting is not rewarded', () => {
  let spent = 0; for (let i = 0; i < 8; i++) { const c = ctx('wait' + i); let s = initRun('auction', c), seen = 0; while (!s.tournament) { const v = view(s, c); if (v.step === 'auction') seen = (v.view as AuctionView).lot!.total; s = reduce(s, v.step === 'auction' ? { type: 'pass' } : nextAction(v)!, c).state; } assert.equal(seen, 42); assert.ok(s.tournament.teams.every(t => t.lineup.length === 7)); spent++; } assert.equal(spent, 8);
});
test('a created player counts for the 4 and 5 teammate boosts of small schools', () => {
  for (const [school, n] of [['itachiyama', 4], ['kakugawa', 5]] as const) { const own = [...db.players.values()].filter(p => p.schoolId === school), ok = (['S', 'OH', 'OPP', 'MB', 'LI'] as const).some(pos => activeSynergies([...own, { ...own[0]!, id: 'custom', pos }]).some(x => x.id === `school-${school}-${n}`)); assert.ok(ok, school); }
});
test('malformed addresses and names are refused, not crashes', async () => {
  const a = await boot(), c = await a.client(), run = await c.start('create'); await c.fails(run, { type: 'setup', name: { toString: 1 }, pos: 'S' }); await c.fails(run, { type: 'setup', name: {}, pos: 'S' });
  const u = new URL(a.url), code = await new Promise(r => http.get({ host: u.hostname, port: u.port, path: 'http://[' }, x => { x.resume(); r(x.statusCode); })); assert.equal(code, 400); await a.close();
});
