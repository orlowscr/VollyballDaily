import type { ActiveSynergy, BonusLine, Coach, Condition, Effect, LineupPlayer, PlanId, Player, Skill, Synergy, TeamReport, TeamSetup } from './types.ts';
import { db } from './db.ts';

interface Ctx { players: Player[]; coach?: Coach; plan?: PlanId }
/** Returns the ids that satisfy a condition, or null when it is not met. */
function check(c: Condition, x: Ctx): string[] | null {
  const pick = (f: (p: Player) => boolean, n: number) => { const r = x.players.filter(f); return r.length >= n ? r.map(p => p.id) : null; };
  switch (c.type) {
    case 'players': return pick(p => c.ids.includes(p.id), c.min ?? c.ids.length);
    case 'school': return pick(p => p.schoolId === c.schoolId, c.count);
    case 'coachSchool': return x.coach ? pick(p => p.schoolId === x.coach!.schoolId, c.count) : null;
    case 'coach': return x.coach?.id === c.id ? [] : null;
    case 'plan': return x.plan && c.ids.includes(x.plan) ? [] : null;
    case 'stat': return pick(p => (!c.pos || c.pos.includes(p.pos)) && p.stats[c.stat] >= c.atLeast, c.count);
    case 'height': return pick(p => (!c.pos || c.pos.includes(p.pos)) && p.height >= (c.atLeast ?? 0) && p.height <= (c.atMost ?? 999), c.count);
    case 'year': return pick(p => p.year === c.year, c.count);
    case 'distinctSchools': return new Set(x.players.map(p => p.schoolId)).size >= c.count ? x.players.map(p => p.id) : null;
    case 'sameSchool': { if (c.roles) { // the strongest claim is any school that fills every role with different players
        for (const id of new Set(x.players.map(p => p.schoolId))) { const left = x.players.filter(p => p.schoolId === id), got: string[] = []; for (const r of c.roles) { const i = left.findIndex(p => p.pos === r); if (i < 0) break; got.push(left.splice(i, 1)[0]!.id); } if (got.length === c.roles.length) return got; } return null; }
      const by = new Map<string, string[]>(); for (const p of x.players) by.set(p.schoolId, [...(by.get(p.schoolId) ?? []), p.id]);
      return [...by.values()].find(v => v.length >= c.count) ?? null; }
  }
}
export function activeSynergies(players: Player[], coachId?: string, plan?: PlanId): ActiveSynergy[] {
  const x: Ctx = { players, coach: coachId ? db.coaches.get(coachId) : undefined, plan }, out: ActiveSynergy[] = [], groups = new Set<string>();
  for (const s of db.synergies) {
    if (s.group && groups.has(s.group)) continue;
    const members = new Set<string>(); let ok = true;
    for (const c of s.conditions) { const r = check(c, x); if (!r) { ok = false; break; } r.forEach(i => members.add(i)); }
    if (!ok) continue; if (s.group) groups.add(s.group);
    out.push({ id: s.id, name: s.name, icon: s.icon, category: s.category, memberIds: [...members], effects: s.effects });
  }
  return out;
}
/** Named-character synergies one signing away, for draft hints. */
export function nearSynergies(players: Player[]): { synergy: Synergy; missing: string[] }[] {
  const have = new Set(players.map(p => p.id)); const out = [];
  for (const s of db.synergies) { const c = s.conditions.find(k => k.type === 'players'); if (!c || c.type !== 'players') continue;
    const missing = c.ids.filter(i => !have.has(i)); if (missing.length && missing.length < c.ids.length) out.push({ synergy: s, missing }); }
  return out;
}

export const SKILLS: Skill[] = ['attack', 'quick', 'set', 'block', 'receive', 'dig', 'serve', 'stamina'];
export type SkillSet = Record<Skill, number>;
const hN = (p: Player) => Math.max(0, Math.min(100, (p.height - 155) * 2)); // 155cm = 0, 205cm = 100
const wN = (p: Player) => Math.max(0, Math.min(100, (p.weight - 50) * 2));
const PROF: Record<string, Partial<SkillSet>> = {
  S: { attack: .82, quick: .8, block: .9 }, OH: { set: .8 }, OPP: { set: .74, receive: .82, dig: .92 },
  MB: { set: .7, receive: .82, dig: .93, attack: .93 }, LI: { attack: .3, quick: .3, block: .2, serve: .5, set: .92, receive: .9, dig: .88 },
};
/** Turns raw stats into volleyball skills. Height and weight matter a little; the six stats matter most. */
export function baseSkills(p: Player): SkillSet {
  // touch = technique, tempered by game sense where a roster has it (passing, setting, digging, reading the hitter)
  const s = p.stats, h = hN(p), w = wN(p), g = p.sense, touch = g === undefined ? s.tec : .6 * s.tec + .4 * g, k: SkillSet = {
    attack: .46 * s.pwr + .29 * s.jmp + .13 * s.tec + .06 * s.spd + .04 * h + .02 * w,
    quick: .2 * s.pwr + .32 * s.jmp + .16 * s.tec + .27 * s.spd + .05 * h,
    set: .66 * touch + .18 * s.spd + .16 * s.sta,
    block: .5 * s.jmp + .13 * s.pwr + .15 * s.spd + .17 * h + .05 * w + (g === undefined ? 0 : (g - 65) * .08),
    receive: .45 * touch + .29 * s.spd + .26 * s.sta,
    dig: .45 * s.spd + .21 * touch + .34 * s.sta - .03 * w + 1.5,
    serve: .76 * s.srv + .14 * s.pwr + .1 * s.tec,
    stamina: s.sta - .06 * Math.max(0, w - 70),
  };
  const f = PROF[p.pos]!; for (const q of SKILLS) k[q] *= f[q] ?? 1; return k;
}

export interface Prepared { skills: Map<string, SkillSet>; report: TeamReport; coach: Coach }
/**
 * Applies every bonus with one transparent rule per player and skill:
 *   positive bonuses are sorted, each further one is worth `stackDecay` of the last, and the sum is capped at `bonusCap`.
 *   Penalties apply in full. The report lists the lines that were considered.
 */
export function prepareTeam(t: TeamSetup, opponentPlan?: PlanId): Prepared {
  const B = db.config.balance, coach = db.coaches.get(t.coachId)!, plan = db.plans.get(t.plan)!, players = t.lineup.map(l => l.player);
  const synergies = activeSynergies(players, t.coachId, t.plan), lines: (BonusLine & { ids: string[] })[] = [];
  const target = (e: Effect, members: string[]) => players.filter(p => e.scope === 'all' || (e.scope === 'members' ? members.includes(p.id) : e.scope === 'captain' ? p.id === t.captainId : e.scope === 'ace' ? p.id === t.aceId : p.pos === e.scope)).map(p => p.id);
  const add = (source: string, label: string, e: Effect, mult = 1, members: string[] = []) => lines.push({ source, label, skill: e.skill, pct: e.pct * mult, scope: e.scope, ids: target(e, members) });
  const chem = coach.passive.kind === 'chemistry' ? 1 + coach.passive.value : 1;
  for (const s of synergies) for (const e of s.effects) add('synergy', s.name, e, e.pct > 0 ? chem : 1, s.memberIds);
  for (const e of coach.effects) add('coach', coach.name, e);
  // how well the squad suits the plan
  let fit = 1;
  if (plan.fit.length) {
    const v = plan.fit.map(f => { const ps = players.filter(p => !f.pos || f.pos.includes(p.pos)); return ps.length ? ps.reduce((a, p) => a + p.stats[f.stat], 0) / ps.length : 60; });
    fit = Math.max(.25, Math.min(1.2, .25 + (v.reduce((a, b) => a + b, 0) / v.length - 60) / 21));
  }
  if (coach.passive.kind === 'planFit') fit = Math.min(1.35, fit + coach.passive.value);
  for (const e of plan.effects) add('gameplan', plan.name, e, e.pct > 0 ? fit : 1);
  const every = (source: string, label: string, pct: number) => { for (const skill of ['attack', 'quick', 'set', 'block', 'receive', 'dig', 'serve'] as Skill[]) add(source, label, { skill, pct, scope: 'all' }); };
  if (coach.preferred.includes(t.plan)) every('coach', `${coach.name}'s preferred plan`, B.coachPlanBonus);
  if (opponentPlan && plan.beats.includes(opponentPlan)) every('matchup', `${plan.name} beats ${db.plans.get(opponentPlan)!.name}`, B.planCounter);
  const cap = players.find(p => p.id === t.captainId)!;
  every('captain', `${cap.name} leads`, B.captainAura + B.captainPerTec * (cap.stats.tec + cap.stats.sta) / 2 * (cap.year / 3));
  const ace: Effect[] = [{ skill: 'attack', pct: B.aceAttack, scope: 'ace' }, { skill: 'quick', pct: B.aceAttack, scope: 'ace' }, { skill: 'serve', pct: B.aceServe, scope: 'ace' }];
  for (const e of ace) add('ace', `${players.find(p => p.id === t.aceId)!.name} is the ace`, e);

  const skills = new Map<string, SkillSet>();
  for (const p of players) {
    const k = baseSkills(p);
    for (const q of SKILLS) {
      const mine = lines.filter(l => l.skill === q && l.ids.includes(p.id)).map(l => l.pct).sort((a, b) => b - a);
      let up = 0, w = 1, down = 0; for (const v of mine) if (v > 0) { up += v * w; w *= B.stackDecay; } else down += v;
      k[q] *= 1 + Math.min(B.bonusCap, up) + down;
    }
    skills.set(p.id, k);
  }
  const at = (slots: string[], q: Skill) => { const xs = t.lineup.filter(l => slots.includes(l.slot)).map(l => skills.get(l.player.id)![q]); return xs.reduce((a, b) => a + b, 0) / xs.length; };
  const lib = t.lineup.find(l => l.slot === 'SUB')!.player.pos === 'LI' ? ['SUB'] : ['MB1', 'MB2'];
  const r = (n: number) => Math.round(n * 10) / 10;
  const ratings = { serve: r(at(['S', 'OH1', 'OH2', 'OPP', 'MB1', 'MB2'], 'serve')), reception: r(at(['OH1', 'OH2', ...lib], 'receive')), setting: r(at(['S'], 'set')),
    attack: r(at(['OH1', 'OH2', 'OPP'], 'attack') * .75 + at(['MB1', 'MB2'], 'quick') * .25), block: r(at(['MB1', 'MB2'], 'block') * .6 + at(['OH1', 'OH2', 'OPP', 'S'], 'block') * .4), defense: r(at(['OH1', 'OH2', 'S', ...lib], 'dig')) };
  const overall = r(ratings.attack * .27 + ratings.reception * .18 + ratings.setting * .17 + ratings.block * .15 + ratings.defense * .13 + ratings.serve * .1);
  return { skills, coach, report: { ratings, overall, synergies, planFit: r(fit), bonuses: lines.map(({ ids: _, ...l }) => ({ ...l, pct: Math.round(l.pct * 1e4) / 1e4 })) } };
}
/** Simple strength used for seeding and AI choices (never to decide a match). */
export const teamStrength = (t: TeamSetup) => prepareTeam(t).report.overall;
