/** Statistical checks. Fixed seeds, mirrored squads, alternating sides: "effect" is points per set gained by the changed side. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFromDisk } from '../shared/load-node.ts';
import { db, playSchools, STATS } from '../shared/db.ts';
import { makeRng } from '../shared/rng.ts';
import { autoSquad, schoolSquad } from '../shared/ai.ts';
import { simulateMatch } from '../shared/engine.ts';
import type { Player, Pos, StatKey, Stats, TeamSetup } from '../shared/types.ts';

loadFromDisk();
const P = [...db.players.values()], C = [...db.coaches.values()], S = playSchools(), rng = makeRng('ebal');
const field: TeamSetup[] = Array.from({ length: 32 }, (_, i) => ({ ...schoolSquad('a', S[i % 16]!.id, rng), plan: 'balanced' }));
const edit = (t: TeamSetup, f: (p: Player) => Player): TeamSetup => ({ ...t, lineup: t.lineup.map(l => ({ ...l, player: f(l.player) })) });
const bump = (p: Player, k: StatKey, v: number): Player => ({ ...p, stats: { ...p.stats, [k]: p.stats[k] + v } }); // may pass 5: these are measurements, not players
/** Mean points per set and win rate of a over b. */
function duel(N: number, tag: string, mk: (t: TeamSetup) => [TeamSetup, TeamSetup]) {
  let d = 0, w = 0; for (let i = 0; i < N; i++) { const [a, b0] = mk(field[(i >> 1) % 32]!), b = { ...b0, id: 'b' }, f = (i & 1) as 0 | 1, r = f ? simulateMatch(b, a, 3, `${tag}${i}`) : simulateMatch(a, b, 3, `${tag}${i}`); if (r.winner === f) w++; d += r.sets.reduce((x, s) => x + s[f] - s[1 - f as 0], 0) / r.sets.length; }
  return { d: d / N, w: w / N };
}

test('side symmetry: a mirror match is a coin flip', () => { let h = 0; const N = 2400; for (let i = 0; i < N; i++) { const t = field[i % 32]!; if (simulateMatch(t, { ...t, id: 'b' }, 3, 'sym' + i).winner === 0) h++; } assert.ok(Math.abs(h / N - .5) < .04, `home wins ${h / N}`); });
const RELEVANT: Record<Pos, StatKey[]> = { S: ['tec', 'gs'], OH: ['pwr', 'jmp', 'sta', 'gs', 'tec', 'spd'], OPP: ['pwr', 'jmp', 'tec'], MB: ['jmp', 'spd', 'gs'], LI: ['gs', 'tec', 'spd', 'sta'] };
for (const [pos, keys] of Object.entries(RELEVANT) as [Pos, StatKey[]][]) test(`${pos}: raising ${keys.join(', ')} helps`, () => {
  const out: string[] = []; for (const k of keys) { const v = pos === 'LI' ? 2 : 1, r = duel(pos === 'LI' ? 1200 : 500, pos + k, t => [edit(t, p => p.pos === pos ? bump(p, k, v) : p), edit(t, p => p.pos === pos ? bump(p, k, -v) : p)]); if (r.d <= .1) out.push(`${k} ${r.d.toFixed(2)}`); } assert.deepEqual(out, []);
});
test('bigger improvements help more', () => { const e = [.5, 1.5, 3].map(v => duel(600, 'dose', t => [edit(t, p => p.pos === 'OH' ? bump(p, 'pwr', v - 1.5) : p), edit(t, p => p.pos === 'OH' ? bump(p, 'pwr', -1.5) : p)]).d); assert.ok(e[0]! < e[1]! && e[1]! < e[2]!, String(e)); });
test('+1 in any stat helps the team, and none is worth more than about twice the weakest', () => {
  const eff = STATS.map(k => duel(1200, 'plus' + k, t => [edit(t, p => bump(p, k, .5)), edit(t, p => bump(p, k, -.5))]).d), msg = STATS.map((k, i) => `${k} ${eff[i]!.toFixed(2)}`).join(', '); assert.ok(Math.min(...eff) > .5, msg); assert.ok(Math.max(...eff) / Math.min(...eff) < 2.2, msg);
});
test('a one-stat team does not dominate an even team of the same total', () => {
  const all = (f: (k: StatKey) => number) => (p: Player): Player => ({ ...p, stats: Object.fromEntries(STATS.map(k => [k, f(k)])) as Stats }), out: string[] = [];
  for (const k of STATS) { const r = duel(1200, 'one' + k, t => [edit(t, all(x => x === k ? 5 : 2.6)), edit(t, all(() => 3))]); if (r.w > .66) out.push(`${k} ${(100 * r.w).toFixed(1)}%`); } assert.deepEqual(out, []); // target 65%, one point for sampling noise
});
test('fatigue matters: switching it off changes what stamina is worth', () => {
  const B = db.config.balance, keep = B.fatigueMax, run = () => duel(1200, 'fat', t => [edit(t, p => ({ ...p, stats: { ...p.stats, sta: 5 } })), edit(t, p => ({ ...p, stats: { ...p.stats, sta: 1 } }))]).d; try { const on = run(); B.fatigueMax = 0; const off = run(); assert.ok(on > off, `${on} vs ${off}`); } finally { B.fatigueMax = keep; }
});
test('favourites win more with the rating gap, but upsets exist', () => {
  const b = { small: [0, 0], big: [0, 0] }; const squads = Array.from({ length: 90 }, () => autoSquad('a', rng.pick(S), rng.pick(C), P, rng, rng())); for (let i = 0; i < 2500; i++) { const m = simulateMatch(rng.pick(squads), { ...rng.pick(squads), id: 'b' }, 3, 'up' + i), g = m.reports[0].overall - m.reports[1].overall, k = Math.abs(g) < 2 ? b.small : Math.abs(g) >= 3 ? b.big : null; if (k) { k[1]!++; if ((g > 0) === (m.winner === 0)) k[0]!++; } }
  const s = b.small[0]! / b.small[1]!, g = b.big[0]! / b.big[1]!; assert.ok(b.big[1]! > 100); assert.ok(s > .48 && s < .65, `small ${s}`); assert.ok(g > .62 && g < .95, `big ${g}`);
});
