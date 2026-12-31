import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFromDisk } from '../shared/load-node.ts';
import { db, playSchools } from '../shared/db.ts';
import { makeRng } from '../shared/rng.ts';
import { activeSynergies, baseSkills, prepareTeam, SKILLS } from '../shared/synergy.ts';
import { addPlayer, lineupErrors, openSlot } from '../shared/roster.ts';
import { autoSquad, finishTeam } from '../shared/ai.ts';
import { simulateMatch } from '../shared/engine.ts';
import type { Condition, LineupPlayer, PassiveKind, Player, Synergy, TeamSetup } from '../shared/types.ts';

loadFromDisk();
const P = [...db.players.values()], C = [...db.coaches.values()], S = playSchools(), B = db.config.balance;
type CountCond = Extract<Condition, { count: number }>;
const meets = (c: Condition, p: Player, school?: string) => c.type === 'players' ? c.ids.includes(p.id) : c.type === 'school' ? p.schoolId === c.schoolId : c.type === 'coachSchool' ? p.schoolId === school : c.type === 'stat' ? (!c.pos || c.pos.includes(p.pos)) && p.stats[c.stat] >= c.atLeast : false;
/** Randomised search for a legal seven that activates the synergy. */
function find(s: Synergy): { lineup: LineupPlayer[]; coachId: string } | null {
  const cc = s.conditions.find(c => c.type === 'coach'), rng = makeRng(s.id), sc = s.conditions.find(c => c.type === 'school');
  // a competing school may also hold one player made in Create
  const own = sc?.type === 'school' && !db.schools.get(sc.schoolId)!.partial ? P.filter(p => p.schoolId === sc.schoolId) : [], made = own.length && own.length < 6 ? (['S', 'OH', 'OPP', 'MB', 'LI'] as const).map((pos): Player => ({ ...own[0]!, id: `made-${pos}`, name: 'Made', pos, custom: true })) : [], pool = (h: Player[]) => h.some(p => p.custom) ? P : [...P, ...made];
  for (let k = 0; k < 300; k++) {
    const coach = cc?.type === 'coach' ? db.coaches.get(cc.id)! : C[k % 16]!; let l: LineupPlayer[] = [];
    while (l.length < 7) {
      const have = l.map(x => x.player), v = pool(have).filter(p => !have.includes(p) && openSlot(l, p.pos)).map(p => { let v = rng() * 1.5;
        for (const c of s.conditions) { if (c.type === 'distinctSchools') { v += have.some(h => h.schoolId === p.schoolId) ? -5 : 5; continue; } if (!meets(c, p, coach.schoolId)) continue; const need = c.type === 'players' ? 99 : (c as CountCond).count; v += have.filter(h => meets(c, h, coach.schoolId)).length < need ? 3 : -3; }
        return { p, v }; }).sort((a, b) => b.v - a.v)[0]!; l = addPlayer(l, v.p);
    }
    if (activeSynergies(l.map(x => x.player), coach.id, 'balanced').some(a => a.id === s.id)) return { lineup: l, coachId: coach.id };
  }
  return null;
}
const found = new Map(db.synergies.map(s => [s.id, find(s)]));
const asTeam = (id: string, f: { lineup: LineupPlayer[]; coachId: string }): TeamSetup => ({ ...finishTeam({ id, name: id, schoolId: 'nekoma', ...f }, makeRng(id)), plan: 'balanced' });

test('every synergy can be activated by a legal seven', () => {
  assert.deepEqual([...found].filter(([, f]) => !f).map(([id]) => id), []); for (const f of found.values()) if (f) assert.deepEqual(lineupErrors(f.lineup), []);
});
test('every synergy effect reaches at least one player and changes the prepared skills', () => {
  const all = db.synergies, dead: string[] = [];
  for (const s of all) { const f = found.get(s.id); if (!f) continue; const t = asTeam('a', f); db.synergies = [s]; const on = prepareTeam(t); db.synergies = []; const off = prepareTeam(t); db.synergies = all;
    for (const e of s.effects) if (![...on.skills].some(([id, k]) => Math.abs(k[e.skill] - off.skills.get(id)![e.skill]) > 1e-9)) dead.push(`${s.id}:${e.skill}`); }
  assert.deepEqual(dead, []);
});
test('only the best tier of a group is active and higher tiers are worth more', () => {
  for (const f of found.values()) if (f) { const a = activeSynergies(f.lineup.map(l => l.player), f.coachId), g = a.map(x => db.synergies.find(s => s.id === x.id)!.group).filter(Boolean); assert.equal(new Set(g).size, g.length); }
  for (const s of db.schools.values()) { const own = db.synergies.filter(x => x.group === `school-${s.id}`), ns = own.map(x => (x.conditions[0] as CountCond).count); if (!s.partial) assert.ok(ns.length >= 2, s.id);
    for (const [i, x] of own.entries()) { const l = found.get(x.id)!.lineup.map(k => k.player), have = l.filter(p => p.schoolId === s.id).length, best = ns.find(n => n <= have); assert.deepEqual(activeSynergies(l).filter(k => k.id.startsWith(`school-${s.id}-`)).map(k => k.id), [`school-${s.id}-${best}`]);
      if (i) assert.ok(ns[i - 1]! > ns[i]! && own[i - 1]!.effects[0]!.pct > x.effects[0]!.pct, 'more teammates, more boost'); } }
});

const rng = makeRng('syn'), teams = Array.from({ length: 300 }, (_, i) => autoSquad('t' + i, rng.pick(S), rng.pick(C), P, rng, rng()));
test('stacking and cap: skills equal an independent recomputation from the report lines', () => {
  for (const t of teams) { const pr = prepareTeam(t, 'fast'); for (const { player: p } of t.lineup) { const base = baseSkills(p), k = pr.skills.get(p.id)!;
    for (const q of SKILLS) { const pos: number[] = []; let neg = 0, exact = true;
      for (const b of pr.report.bonuses) { if (b.skill !== q) continue; if (b.scope === 'members') { exact = false; continue; } if (!(b.scope === 'all' || b.scope === p.pos || (b.scope === 'captain' && p.id === t.captainId) || (b.scope === 'ace' && p.id === t.aceId))) continue; if (b.pct > 0) pos.push(b.pct); else neg += b.pct; }
      const up = Math.min(B.bonusCap, pos.sort((a, b) => b - a).reduce((a, v, i) => a + v * B.stackDecay ** i, 0)), m = k[q] / base[q];
      assert.ok(m <= 1 + B.bonusCap + 1e-9, 'cap'); if (exact) assert.ok(Math.abs(m - (1 + up + neg)) < 1e-3, `${p.id} ${q} ${m} vs ${1 + up + neg}`); else assert.ok(m >= 1 + neg - .06); } } }
});
test('the cap binds even with absurd bonuses', () => {
  const all = db.synergies; db.synergies = Array.from({ length: 5 }, (_, i) => ({ id: 'x' + i, name: 'x', category: 'special' as const, description: '', icon: '', conditions: [{ type: 'distinctSchools' as const, count: 1 }], effects: SKILLS.map(skill => ({ skill, pct: .5, scope: 'all' as const })) }));
  try { const t = { ...teams[0]!, plan: 'balanced' as const, coachId: 'coach-nobuteru-irihata' }, k = prepareTeam(t).skills; for (const { player: p } of t.lineup) for (const q of SKILLS) assert.ok(Math.abs(k.get(p.id)![q] / baseSkills(p)[q] - 1 - B.bonusCap) < 1e-9); } finally { db.synergies = all; }
});

/* Passives: same coach with and without the passive. The value is amplified so a modest sample shows direction. */
test('every coach passive does something, in its owner\'s favour', () => {
  const kinds = new Map(C.map(c => [c.passive.kind, c])), field = Array.from({ length: 30 }, (_, i) => autoSquad('f' + i, rng.pick(S), rng.pick(C), P, rng, .6)), weak: string[] = [];
  const AMP: Partial<Record<PassiveKind, number>> = { timeoutReset: 6, planFit: 1, freshLegs: 3, underdog: 3 };
  for (const [kind, c] of kinds) { const amp = AMP[kind] ?? 3, N = kind === 'planFit' ? 1400 : 700;
    db.coaches.set('on', { ...c, id: 'on', passive: { ...c.passive, value: c.passive.value * amp } }); db.coaches.set('off', { ...c, id: 'off', passive: { ...c.passive, value: 0 } }); let d = 0, sq = 0;
    for (let i = 0; i < N; i++) { const t = { ...field[i % 30]!, plan: c.preferred[0]! }, a = { ...t, id: 'a', coachId: 'on' }, b = { ...t, id: 'b', coachId: 'off' };
      if (kind === 'underdog') b.lineup = b.lineup.map(l => ({ ...l, player: { ...l.player, stats: { ...l.player.stats, tec: l.player.stats.tec + .1 } } }));
      const f = i & 1, r = f ? simulateMatch(b, a, 3, `${kind}${i}`) : simulateMatch(a, b, 3, `${kind}${i}`), m = r.sets.reduce((x, s) => x + s[f as 0]! - s[(1 - f) as 0]!, 0) / r.sets.length; d += m; sq += m * m; }
    const mean = d / N, se = Math.sqrt((sq / N - mean * mean) / N); if (mean < -se) weak.push(`${kind} ${mean.toFixed(2)}±${se.toFixed(2)}`); if (!['planFit', 'timeoutReset'].includes(kind) && mean < 2 * se) weak.push(`${kind} ${mean.toFixed(2)}±${se.toFixed(2)}`); }
  db.coaches.delete('on'); db.coaches.delete('off'); assert.deepEqual(weak, []);
});
test('planFit raises fit, chemistry raises synergy lines, plan matchup and preferred plan add lines', () => {
  const t = teams[0]!, fit = (v: number) => { db.coaches.set('z', { ...db.coaches.get('coach-takuro-oiwake')!, id: 'z', passive: { name: '', description: '', kind: 'planFit', value: v } }); const f = prepareTeam({ ...t, coachId: 'z', plan: 'power' }).report.planFit; db.coaches.delete('z'); return f; }; assert.ok(fit(.3) > fit(0));
  const syn = asTeam('q', found.get('school-nekoma-5')!), sum = (value: number) => { db.coaches.set('z', { ...db.coaches.get('coach-takuro-oiwake')!, id: 'z', passive: { name: '', description: '', kind: 'chemistry', value } }); const v = prepareTeam({ ...syn, coachId: 'z' }).report.bonuses.find(b => b.source === 'synergy')!.pct; db.coaches.delete('z'); return v; };
  assert.ok(sum(.3) > sum(0));
  assert.ok(prepareTeam({ ...t, plan: 'wall' }, 'power').report.bonuses.some(b => b.source === 'matchup')); assert.ok(!prepareTeam({ ...t, plan: 'wall' }, 'fast').report.bonuses.some(b => b.source === 'matchup'));
});
