/** Statistical checks. Fixed seeds, mirrored squads, alternating sides: "effect" is points per set gained by the changed side. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFromDisk } from '../shared/load-node.ts';
import { db } from '../shared/db.ts';
import { makeRng } from '../shared/rng.ts';
import { autoSquad, schoolSquad } from '../shared/ai.ts';
import { simulateMatch } from '../shared/engine.ts';
import type { Player, Pos, TeamSetup } from '../shared/types.ts';

loadFromDisk();
type Key = 'pwr' | 'jmp' | 'sta' | 'tec' | 'spd' | 'srv' | 'height' | 'weight';
const P = [...db.players.values()], C = [...db.coaches.values()], S = [...db.schools.values()], rng = makeRng('ebal');
const field: TeamSetup[] = Array.from({ length: 32 }, (_, i) => ({ ...schoolSquad('a', S[i % 16]!.id, rng), plan: 'balanced' }));
const edit = (t: TeamSetup, f: (p: Player) => Player): TeamSetup => ({ ...t, lineup: t.lineup.map(l => ({ ...l, player: f(l.player) })) });
const bump = (p: Player, k: Key, v: number): Player => k === 'height' || k === 'weight' ? { ...p, [k]: p[k] + v } : { ...p, stats: { ...p.stats, [k]: Math.min(100, p.stats[k] + v) } };
/** Mean points per set and win rate of a over b. */
function duel(N: number, tag: string, mk: (t: TeamSetup) => [TeamSetup, TeamSetup]) {
  let d = 0, w = 0; for (let i = 0; i < N; i++) { const [a, b0] = mk(field[(i >> 1) % 32]!), b = { ...b0, id: 'b' }, f = (i & 1) as 0 | 1, r = f ? simulateMatch(b, a, 3, `${tag}${i}`) : simulateMatch(a, b, 3, `${tag}${i}`); if (r.winner === f) w++; d += r.sets.reduce((x, s) => x + s[f] - s[1 - f as 0], 0) / r.sets.length; }
  return { d: d / N, w: w / N };
}
const sd = (k: Key) => { const v = (['S', 'OH', 'OPP', 'MB', 'LI'] as Pos[]).map(pos => { const x = P.filter(p => p.pos === pos).map(p => k === 'height' || k === 'weight' ? p[k] : p.stats[k]), m = x.reduce((a, b) => a + b, 0) / x.length; return x.reduce((a, b) => a + (b - m) ** 2, 0) / x.length; }); return Math.sqrt(v.reduce((a, b) => a + b, 0) / v.length); };

test('side symmetry: a mirror match is a coin flip', () => { let h = 0; const N = 2400; for (let i = 0; i < N; i++) { const t = field[i % 32]!; if (simulateMatch(t, { ...t, id: 'b' }, 3, 'sym' + i).winner === 0) h++; } assert.ok(Math.abs(h / N - .5) < .04, `home wins ${h / N}`); });
const RELEVANT: Record<Pos, Key[]> = { S: ['tec', 'spd'], OH: ['pwr', 'jmp', 'sta', 'tec', 'spd', 'srv'], OPP: ['pwr', 'jmp', 'tec'], MB: ['jmp', 'spd', 'tec'], LI: ['tec', 'spd', 'sta'] };
for (const [pos, keys] of Object.entries(RELEVANT) as [Pos, Key[]][]) test(`${pos}: raising ${keys.join(', ')} helps`, () => {
  const out: string[] = []; for (const k of keys) { const r = duel(500, pos + k, t => [edit(t, p => p.pos === pos ? bump(p, k, 10) : p), edit(t, p => p.pos === pos ? bump(p, k, -15) : p)]); if (r.d <= .1) out.push(`${k} ${r.d.toFixed(2)}`); } assert.deepEqual(out, []);
});
test('bigger improvements help more', () => { const e = [5, 15, 30].map(v => duel(600, 'dose', t => [edit(t, p => p.pos === 'OH' ? bump(p, 'pwr', v - 15) : p), edit(t, p => p.pos === 'OH' ? bump(p, 'pwr', -15) : p)]).d); assert.ok(e[0]! < e[1]! && e[1]! < e[2]!, String(e)); });
test('height and weight matter less than any of the six stats, and no stat is more than 40% of the total', () => {
  const eff = Object.fromEntries((['pwr', 'jmp', 'sta', 'tec', 'spd', 'srv', 'height', 'weight'] as Key[]).map(k => [k, duel(600, 'sd' + k, t => [edit(t, p => bump(p, k, sd(k))), edit(t, p => bump(p, k, -sd(k)))]).d])) as Record<Key, number>;
  const six = [eff.pwr, eff.jmp, eff.sta, eff.tec, eff.spd, eff.srv], min = Math.min(...six), msg = JSON.stringify(eff); assert.ok(eff.height < min && eff.weight < min, msg); assert.ok(min > 0, msg); assert.ok(Math.max(...six) / six.reduce((a, b) => a + b, 0) < .4, msg);
});
/** Open balance finding B1 in docs/QA.md: equal stat sums, one stat at 100 and the rest at 62, against an even 68.3. */
test('a one-stat team does not dominate an evenly spread team', { todo: 'tec wins about 95%' }, () => {
  const out: string[] = []; for (const k of ['pwr', 'jmp', 'sta', 'tec', 'spd', 'srv'] as const) { const r = duel(300, 'one' + k, t => [edit(t, p => ({ ...p, stats: { pwr: 62, jmp: 62, sta: 62, tec: 62, spd: 62, srv: 62, [k]: 100 } })), edit(t, p => ({ ...p, stats: { pwr: 410 / 6, jmp: 410 / 6, sta: 410 / 6, tec: 410 / 6, spd: 410 / 6, srv: 410 / 6 } }))]); if (r.w > .75) out.push(`${k} ${(100 * r.w).toFixed(0)}%`); } assert.deepEqual(out, []);
});
test('fatigue matters: switching it off changes what stamina is worth', () => {
  const B = db.config.balance, keep = B.fatigueMax, run = () => duel(1200, 'fat', t => [edit(t, p => ({ ...p, stats: { ...p.stats, sta: 95 } })), edit(t, p => ({ ...p, stats: { ...p.stats, sta: 50 } }))]).d; try { const on = run(); B.fatigueMax = 0; const off = run(); assert.ok(on > off, `${on} vs ${off}`); } finally { B.fatigueMax = keep; }
});
test('favourites win more with the rating gap, but upsets exist', () => {
  const b = { small: [0, 0], big: [0, 0] }; const squads = Array.from({ length: 90 }, () => autoSquad('a', rng.pick(S), rng.pick(C), P, rng, rng())); for (let i = 0; i < 2500; i++) { const m = simulateMatch(rng.pick(squads), { ...rng.pick(squads), id: 'b' }, 3, 'up' + i), g = m.reports[0].overall - m.reports[1].overall, k = Math.abs(g) < 2 ? b.small : Math.abs(g) >= 3 ? b.big : null; if (k) { k[1]!++; if ((g > 0) === (m.winner === 0)) k[0]!++; } }
  const s = b.small[0]! / b.small[1]!, g = b.big[0]! / b.big[1]!; assert.ok(b.big[1]! > 100); assert.ok(s > .48 && s < .65, `small ${s}`); assert.ok(g > .62 && g < .95, `big ${g}`);
});
