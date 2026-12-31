/** Create puts the user's player among random characters, in teams that are fair to each other. */
import test from 'node:test'; import assert from 'node:assert/strict';
import type { CreateView, RunView } from '../../shared/api.ts'; import { db } from '../../shared/db.ts'; import { loadFromDisk } from '../../shared/load-node.ts'; import { roleValue } from '../../shared/ai.ts';
import { teamStrength } from '../../shared/synergy.ts'; import { teamErrors } from '../../shared/roster.ts'; import type { Ctx } from '../../server/modes/common.ts'; import { initRun, reduce, runView } from '../../server/modes/index.ts'; import { nextAction } from './helpers.ts';
import * as bl from '../../universes/blue-lock/modes.ts'; import { BY_ID, overall, PLAYERS, rate, slotsOf } from '../../universes/blue-lock/rules.ts'; import { next } from '../blue-lock/modes.test.ts';
loadFromDisk();
const ctx = (seed: string): Ctx => ({ seed, now: 0, runId: 'r', userName: 'T', ranked: true, field: [] }), median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
function haikyuu(seed: string) { const c = ctx(seed); let s = initRun('create', c); while (!s.tournament) s = reduce(s, nextAction({ ...runView({ id: 'r', day: '', ranked: true }, s, c), rev: 0 } as RunView)!, c).state; return { s, v: runView({ id: 'r', day: '', ranked: true }, s, c).view as CreateView }; }
test('Haikyuu: random mixed teams, nobody on two, even in strength', () => {
  const mine: string[][] = [], gaps: number[] = [];
  for (let i = 0; i < 25; i++) { const { s } = haikyuu('mix' + i), teams = s.tournament!.teams, own = teams.find(t => t.id === 'user')!, ids = own.lineup.filter(l => !l.player.custom).map(l => l.player.id); mine.push(ids);
    for (const t of teams) { assert.deepEqual(teamErrors(t), []); assert.equal(t.lineup.filter(l => l.player.custom).length, 1); const from = new Map<string, number>(); for (const l of t.lineup) if (!l.player.custom) from.set(l.player.schoolId, (from.get(l.player.schoolId) ?? 0) + 1); assert.ok(Math.max(...from.values()) <= 4, `${t.name} is not one school's squad`); }
    const all = teams.flatMap(t => t.lineup.filter(l => !l.player.custom).map(l => l.player.id)); assert.equal(new Set(all).size, all.length); assert.equal(all.length, 96);
    const v = teams.map(t => teamStrength(t)), rest = teams.filter(t => t !== own).map(t => teamStrength(t)); assert.ok(Math.max(...rest) - Math.min(...rest) < 8, `${v}`); gaps.push(teamStrength(own) - median(rest));
    const best = [...db.players.values()].sort((a, b) => roleValue(b) - roleValue(a)).slice(0, 16).map(p => p.id); assert.ok(teams.every(t => t.lineup.filter(l => best.includes(l.player.id)).length <= 4), 'no team has all the stars'); }
  assert.equal(new Set(mine.map(x => [...x].sort().join())).size, 25, 'a new team every game'); assert.ok(new Set(mine.flat()).size > 60, 'drawn from the whole cast'); assert.ok(Math.abs(gaps.reduce((a, b) => a + b) / 25) < 3);
});
test('Haikyuu: every position gets the same kind of team, and an old run still finds its offers', () => {
  for (const pos of ['S', 'OH', 'OPP', 'MB', 'LI'] as const) { const c = ctx('pos' + pos); let s = initRun('create', c); s = reduce(s, { type: 'setup', name: 'Ada', pos }, c).state; while (s.step !== 'sign') s = reduce(s, nextAction({ ...runView({ id: 'r', day: '', ranked: true }, s, c), rev: 0 } as RunView)!, c).state;
    const old = structuredClone(s) as typeof s & { offers: unknown }; old.offers = [{ schoolId: 'karasuno', tier: 'Project', pitch: '', strength: 1 }]; const look = () => (runView({ id: 'r', day: '', ranked: true }, old, c).view as CreateView).offers!; assert.deepEqual(look(), look()); const done = reduce(old, { type: 'offer', schoolId: look()[0]!.schoolId }, c).state; assert.equal(done.lineup.length, 7); }
});
test('Blue Lock: random mixed clubs, nobody at two, even in strength', () => {
  const mine: string[] = [], seen = new Set<string>(), offered = new Set<string>(), gaps: number[] = [];
  for (let i = 0; i < 40; i++) { const c = { seed: 'mix' + i, runId: 'r', ranked: true }; let s = bl.init('create', c); while (s.step !== 'lineup') { if (s.step === 'offer') { const v = bl.view(s); assert.equal(v.offers!.length, 3); const all = v.offers!.flatMap(g => v.squads![g]!); assert.equal(new Set(all).size, 12); for (const id of all) offered.add(id); } s = bl.reduce(s, next(s), c).state; }
    const teams = [s.me, ...s.rivals], ids = teams.flatMap(t => t.ids); assert.equal(teams.length, 7); assert.equal(new Set(ids).size, 35); for (const id of s.me.ids) seen.add(id); mine.push([...s.me.ids].filter(id => id !== s.me.hero!.id).sort().join());
    const v = teams.map(t => { const ps = t.ids.map(id => id === t.hero!.id ? t.hero! : BY_ID.get(id)!); assert.ok(new Set(ps.filter(p => !p.custom).map(p => p.group)).size > 1, 'not one club'); assert.equal(slotsOf('2-1-2').length, ps.length); return rate({ players: ps, formation: t.formation ?? '2-1-2' }).overall; }); assert.ok(Math.max(...v.slice(1)) - Math.min(...v.slice(1)) <= 12, `${v}`); gaps.push(v[0]! - median(v.slice(1)));
    const stars = [...PLAYERS].sort((a, b) => overall(b) - overall(a)).slice(0, 7).map(p => p.id); assert.ok(teams.every(t => t.ids.filter(id => stars.includes(id)).length <= 3)); }
  assert.ok(new Set(mine).size >= 39); assert.ok(seen.size > 40, `${seen.size} different players on one team`); assert.ok(offered.size > PLAYERS.length * .85, `${offered.size} of ${PLAYERS.length} players offered`); assert.ok(Math.abs(gaps.reduce((a, b) => a + b) / 40) < 4, String(gaps));
});
