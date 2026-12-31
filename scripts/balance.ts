/** Balance report. `node scripts/balance.ts [scale]` runs every section in parallel processes.
 *  `node scripts/balance.ts <section> [scale]` runs one. Sections: random plans coaches stats teammates schools */
import { spawn } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { loadFromDisk } from '../shared/load-node.ts';
import { db, PLAN_IDS, playSchools, STATS } from '../shared/db.ts';
import { makeRng } from '../shared/rng.ts';
import { simulateMatch } from '../shared/engine.ts';
import { autoSquad, bestPlan, schoolSquad } from '../shared/ai.ts';
import { teamStrength } from '../shared/synergy.ts';
import type { Player, Stats, TeamSetup } from '../shared/types.ts';
const SECTIONS = ['random', 'plans', 'coaches', 'stats', 'teammates', 'schools'], sec = process.argv[2] ?? '';
if (!SECTIONS.includes(sec)) {
  const queue = [...SECTIONS], width = Math.max(1, Math.min(SECTIONS.length, os.availableParallelism() - 2)), out = new Map<string, string>(); let failed = false;
  await Promise.all(Array.from({ length: width }, async () => { for (let s = queue.shift(); s; s = queue.shift()) { const name = s; await new Promise<void>(res => { let b = '';
    const p = spawn(process.execPath, [fileURLToPath(import.meta.url), name, sec || '1']); p.stdout.on('data', d => b += d); p.stderr.on('data', d => b += d); p.on('close', c => { if (c) failed = true; out.set(name, b); res(); }); }); } }));
  SECTIONS.forEach(s => console.log(`\n===== ${s} =====\n${out.get(s)}`)); process.exit(failed ? 1 : 0);
}
loadFromDisk(); const k = Number(process.argv[3] ?? 1), rng = makeRng('balance' + sec), P = [...db.players.values()], C = [...db.coaches.values()], S = playSchools(), t0 = performance.now();
const pc = (a: number, b: number) => (100 * a / b).toFixed(1) + '%', squad = (id: string, q = rng()) => autoSquad(id, rng.pick(S), rng.pick(C), P, rng, q);
type WL = [number, number]; const M = () => new Map<string, WL>(), hit = (m: Map<string, WL>, key: string, w: boolean) => { const v = m.get(key) ?? [0, 0]; v[1]++; if (w) v[0]++; m.set(key, v); };
const show = (t: string, m: Map<string, WL>, min = 0, top = 0) => { let v = [...m].filter(x => x[1][1] >= min).sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1]); if (top && v.length > top * 2) v = [...v.slice(0, top), ...v.slice(-top)]; console.log('\n' + t); v.forEach(([n, x]) => console.log(`  ${n.padEnd(28)} ${pc(...x).padStart(6)}  n=${x[1]}`)); };
const field = Array.from({ length: 40 }, (_, i) => squad('f' + i, .6));
/** Win rate of `a` over `b`, home and away in turn. */
const duel = (n: number, tag: string, mk: (t: TeamSetup) => [TeamSetup, TeamSetup]) => { let w = 0; for (let i = 0; i < n; i++) { const [a, b0] = mk(field[(i >> 1) % field.length]!), b = { ...b0, id: 'm' }; if ((i & 1 ? 1 - simulateMatch(b, a, 3, tag + i).winner : simulateMatch(a, b, 3, tag + i).winner) === 0) w++; } return w; };
const each = (t: TeamSetup, f: (p: Player, i: number) => Partial<Player>): TeamSetup => ({ ...t, lineup: t.lineup.map((l, i) => ({ ...l, player: { ...l.player, ...f(l.player, i) } })) });
if (sec === 'random') {
  const N = Math.round(2200 * k), buckets = M(), syn = M(), chars = M(); let pts = 0, setN = 0, deuce = 0, upset = 0, third = 0, sim = 0; const u = { k: 0, a: 0, e: 0, b: 0, ace: 0, se: 0, sv: 0, r: 0, g: 0, d: 0 };
  for (let i = 0; i < N; i++) { const a = squad('t0'), b = squad('t1'), s0 = performance.now(), r = simulateMatch(a, b, 3, 'bal' + i); sim += performance.now() - s0; const sa = r.reports[0].overall, sb = r.reports[1].overall, fav = sa >= sb ? 0 : 1;
    hit(buckets, String(Math.min(12, Math.floor(Math.abs(sa - sb) / 2) * 2)).padStart(2), r.winner === fav); if (r.winner !== fav) upset++; if (r.sets.length === 3) third++;
    r.sets.forEach(s => { setN++; pts += s[0] + s[1]; if (Math.max(...s) > 25) deuce++; }); r.lines.forEach(l => { u.k += l.kills; u.a += l.attempts; u.e += l.attackErrors; u.b += l.blocks; u.ace += l.aces; u.se += l.serveErrors; u.sv += l.serves; u.r += l.receptions; u.g += l.goodReceptions; u.d += l.digs; });
    r.teams.forEach((t, s) => { t.lineup.forEach(l => hit(chars, l.player.id, r.winner === s)); r.reports[s]!.synergies.forEach(x => hit(syn, x.name, r.winner === s)); }); }
  console.log(`${N} matches, engine ${(sim / N).toFixed(2)} ms each\navg set points ${(pts / setN).toFixed(1)}  deuce sets ${pc(deuce, setN)}  three-set matches ${pc(third, N)}  upsets ${pc(upset, N)}`);
  console.log(`kill ${pc(u.k, u.a)}  attack error ${pc(u.e, u.a)}  aces ${pc(u.ace, u.sv)}  serve error ${pc(u.se, u.sv)}  good pass ${pc(u.g, u.r)}  blocks/set ${(u.b / setN).toFixed(1)}  digs/set ${(u.d / setN).toFixed(1)}`);
  console.log('\nFavourite win rate by rating gap'); [...buckets].sort().forEach(([g, v]) => console.log(`  +${g}  ${pc(...v)}  n=${v[1]}`)); show('Characters (extremes)', chars, 60, 6); show('Boosts', new Map([...syn].filter(([n]) => !/ [2-5]$/.test(n)))); show('School boosts (extremes)', new Map([...syn].filter(([n]) => / [2-5]$/.test(n))), 40, 4);
}
if (sec === 'plans') { // identical squads, only the plan differs
  const K = Math.round(5 * k), all = M(), grid: string[] = [], best = M();
  for (const a of PLAN_IDS) { const row: string[] = []; for (const b of PLAN_IDS) { let w = 0, n = 0; for (const t of field) for (let j = 0; j < K; j++) { const won = simulateMatch({ ...t, plan: a }, { ...t, id: 'm', plan: b }, 3, `p${a}${b}${t.id}${j}`).winner === 0; n++; if (won) w++; if (a !== b) { hit(all, a, won); hit(all, b, !won); } } row.push(String(Math.round(100 * w / n)).padStart(5)); } grid.push(a.padEnd(11) + row.join('')); }
  field.forEach(t => hit(best, bestPlan(t), true)); console.log('row win % vs ' + PLAN_IDS.join(' ') + '\n' + grid.join('\n')); show('Overall', all); console.log('\nBest plan by squad:', [...best].map(([a, b]) => `${a} ${b[1]}`).join(', '));
}
if (sec === 'coaches') { // identical squads without the coach's own players, only the coach differs
  const m = M(), K = Math.round(15 * k), far = field.map(t => each(t, (_, i) => ({ schoolId: 'none' + i })));
  for (const c of C) for (const t of far) for (let j = 0; j < K; j++) { const o = C[(C.indexOf(c) + 1 + j % 15) % 16]!, w = simulateMatch({ ...t, coachId: c.id, plan: c.preferred[j % 2]! }, { ...t, id: 'm', coachId: o.id, plan: o.preferred[(j >> 1) % 2]! }, 3, `c${c.id}${t.id}${j}`).winner === 0; hit(m, `${c.name}, ${c.specialty}`, w); hit(m, `${o.name}, ${o.specialty}`, !w); } show('Identical squads, own preferred plans', m); }
if (sec === 'stats') {
  const n = Math.round(1600 * k); console.log('+1 in one stat for the whole team, same players otherwise');
  for (const s of STATS) console.log(`  ${s.toUpperCase()}  ${pc(duel(n, 'plus' + s, t => [each(t, p => ({ stats: { ...p.stats, [s]: p.stats[s] + 1 } })), t]), n)}`);
  console.log('\nOne stat at 5, the rest lowered to the same total, against an even team');
  for (const v of [3, 3.5, 4]) for (const s of STATS) { const flat = Object.fromEntries(STATS.map(x => [x, v])) as Stats, one = Object.fromEntries(STATS.map(x => [x, x === s ? 5 : (6 * v - 5) / 5])) as Stats; console.log(`  total ${6 * v}  ${s.toUpperCase()}  ${pc(duel(n / 2, 'one' + s + v, t => [each(t, () => ({ stats: one })), each(t, () => ({ stats: flat }))]), n / 2)}`); }
}
if (sec === 'teammates') { // the same seven players, with and without shared schools
  const n = Math.round(4000 * k), mix = (t: TeamSetup, same: number, i: number) => { const r = makeRng(t.id + i), o = r.shuffle([0, 1, 2, 3, 4, 5, 6]); return each(t, (_, j) => ({ schoolId: o.indexOf(j) < same ? S[0]!.id : 'none' + j })); }; let i = 0;
  for (const same of [2, 3, 4, 5]) { const w = duel(n, 'mates' + same, t => { const x = { ...t, coachId: C.find(c => c.schoolId !== S[0]!.id)!.id }; i++; return [mix(x, same, i), mix(x, 0, i)]; }); console.log(`${same} teammates against none: ${pc(w, n)}`); } }
if (sec === 'schools') { const m = M(), ts = S.map(s => schoolSquad(s.id, s.id, rng)); for (const a of ts) for (const b of ts) if (a !== b) for (let j = 0; j < 6 * k; j++) { const w = simulateMatch(a, b, 3, a.id + b.id + j).winner === 0; hit(m, `${a.name} ${teamStrength(a)}`, w); hit(m, `${b.name} ${teamStrength(b)}`, !w); } show('Round robin', m); }
console.log(`\n(${((performance.now() - t0) / 1000).toFixed(1)}s)`);
