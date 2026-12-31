/** Shared squad-building judgement for AI teams in every mode. */
import type { Coach, Gameplan, LineupPlayer, PlanId, Player, Pos, School, TeamReport, TeamSetup } from './types.ts';
import { coachOf, db, PLAN_IDS } from './db.ts';
import { activeSynergies, baseSkills, prepareTeam } from './synergy.ts';
import { addPlayer, canTake, openSlot, POSITIONS } from './roster.ts';
import { makeRng, type Rng } from './rng.ts';

/** How good a player is at their own job, 0-100. */
const roleCache = new WeakMap<Player, number>();
export function roleValue(p: Player): number { let v = roleCache.get(p); if (v === undefined) roleCache.set(p, v = computeRole(p)); return v; }
function computeRole(p: Player): number {
  const k = baseSkills(p);
  switch (p.pos) {
    case 'S': return k.set * .7 + k.serve * .12 + k.dig * .12 + k.block * .06;
    case 'OH': return k.attack * .48 + k.receive * .3 + k.dig * .08 + k.serve * .09 + k.block * .05;
    case 'OPP': return k.attack * .66 + k.serve * .14 + k.block * .14 + k.dig * .06;
    case 'MB': return k.quick * .45 + k.block * .45 + k.serve * .1;
    case 'LI': return k.receive * .55 + k.dig * .45;
  }
}
const synergyValue = (ps: Player[], coachId?: string) => activeSynergies(ps, coachId).reduce((a, s) => a + s.effects.reduce((x, e) => x + e.pct * (e.scope === 'all' ? 100 : 55), 0), 0);
const baseCache = new WeakMap<LineupPlayer[], Map<string | undefined, number>>();
function baseline(l: LineupPlayer[], coachId?: string) { let m = baseCache.get(l); if (!m) baseCache.set(l, m = new Map()); let v = m.get(coachId); if (v === undefined) m.set(coachId, v = synergyValue(l.map(x => x.player), coachId)); return v; }
/** Value of signing p now: role quality, chemistry gained and coach fit. */
export function fitValue(p: Player, lineup: LineupPlayer[], coachId?: string, chemistry = 1): number {
  const ps = lineup.map(l => l.player), gain = synergyValue([...ps, p], coachId) - baseline(lineup, coachId);
  const coach = coachId ? db.coaches.get(coachId) : undefined, k = baseSkills(p);
  const cf = coach ? coach.effects.reduce((a, e) => a + (e.pct > 0 && (e.scope === 'all' || e.scope === p.pos) ? e.pct * k[e.skill] * .5 : 0), 0) : 0;
  return roleValue(p) + gain * .45 * chemistry + cf + (p.pos === 'LI' ? 9 : 0); // a libero lifts the whole back row
}
export function pickPlayer(pool: Player[], mine: LineupPlayer[], others: LineupPlayer[][], coachId: string | undefined, rng: Rng, noise = 3): Player {
  const byPos = new Map<string, number[]>(); // role values per position, best first
  for (const x of pool) byPos.set(x.pos, [...(byPos.get(x.pos) ?? []), roleValue(x)]); for (const v of byPos.values()) v.sort((x, y) => y - x);
  const need = (p: Player) => { const v = byPos.get(p.pos)!; return (roleValue(p) - v[Math.min(v.length - 1, 8)]!) * .7; }; // scarcity: what waiting costs
  const starters = mine.filter(l => l.slot !== 'SUB').length;
  const c = pool.filter(p => canTake(p, mine, others, pool)).map(p => ({ p, v: fitValue(p, mine, coachId) + need(p) + (p.pos === 'LI' && starters < 4 ? -14 : 0) + rng.range(-noise, noise) }));
  if (!c.length) throw new Error('No legal player left'); return c.sort((a, b) => b.v - a.v)[0]!.p;
}
/** The plan the squad is built for: stat fit, the coach's taste, and the matchup when it is known. */
export function bestPlan(t: TeamSetup, versus?: PlanId): PlanId {
  const coach = db.coaches.get(t.coachId)!, mean = (all: Player[], f: Gameplan['fit'][number]) => { const ps = all.filter(x => !f.pos || f.pos.includes(x.pos)); return ps.length ? ps.reduce((a, x) => a + x.stats[f.stat], 0) / ps.length : 3; };
  const cast = [...db.players.values()], mine = t.lineup.map(l => l.player), edge = (f: Gameplan['fit'][number]) => (mean(mine, f) - mean(cast, f)) * 10; // better than the average player at what the plan asks for
  return PLAN_IDS.map(id => { const p = db.plans.get(id)!, fit = p.fit.length ? p.fit.reduce((a, f) => a + edge(f), 0) / p.fit.length : 3;
    return { id, v: fit + (coach.preferred.includes(id) ? 6 : 0) + (versus && p.beats.includes(versus) ? 7 : 0) - (versus && db.plans.get(versus)!.beats.includes(id) ? 7 : 0) }; }).sort((a, b) => b.v - a.v)[0]!.id;
}
/** Fill in ace, captain and gameplan for an AI side. */
export function finishTeam(base: { id: string; name: string; schoolId: string; coachId: string; lineup: LineupPlayer[]; owner?: TeamSetup['owner']; ownerName?: string }, rng: Rng): TeamSetup {
  const school = db.schools.get(base.schoolId)!, st = base.lineup.filter(l => l.slot !== 'SUB').map(l => l.player);
  const ace = [...st].filter(p => p.pos !== 'S').sort((a, b) => baseSkills(b).attack - baseSkills(a).attack)[0]!;
  const cap = [...base.lineup].map(l => l.player).sort((a, b) => b.stats.gs - a.stats.gs || b.total - a.total)[0]!;
  const t: TeamSetup = { owner: 'ai', ...base, colors: school.colors, aceId: ace.id, captainId: cap.id, plan: 'balanced' };
  const coach = db.coaches.get(base.coachId)!; t.plan = rng() < .55 ? bestPlan(t) : rng.pick(coach.preferred); return t;
}
/** A legal squad from a pool. `quality` 0 = random, 1 = best available. */
export function autoSquad(id: string, school: School, coach: Coach, pool: Player[], rng: Rng, quality = .5, name = school.name): TeamSetup {
  let lineup: LineupPlayer[] = []; const left = rng.shuffle(pool);
  while (lineup.length < 7) { const p = pickPlayer(left.slice(0, Math.max(40, Math.round(left.length * (.35 + quality * .65)))).concat(lineup.length < 6 ? left.slice(-30) : []), lineup, [], coach.id, rng, 4 + (1 - quality) * 22); lineup = addPlayer(lineup, p); left.splice(left.indexOf(p), 1); }
  return finishTeam({ id, name, schoolId: school.id, coachId: coach.id, lineup }, rng);
}
/** A school without a coach borrows one whose own school does not compete. */
export const schoolCoach = (schoolId: string, rng: Rng): Coach => coachOf(schoolId) ?? [...db.coaches.values()].find(c => db.schools.get(c.schoolId)!.partial) ?? rng.pick([...db.coaches.values()]);
/** A school's own seven, optionally built around a custom player who always starts. */
export function schoolSquad(id: string, schoolId: string, rng: Rng, star?: Player): TeamSetup {
  const school = db.schools.get(schoolId)!, coach = schoolCoach(schoolId, rng); let lineup: LineupPlayer[] = star ? addPlayer([], star) : [];
  const all = [...db.players.values()].filter(p => p.schoolId === schoolId).sort((a, b) => roleValue(b) - roleValue(a));
  for (const pos of ['S', 'OH', 'OH', 'OPP', 'MB', 'MB', 'LI', 'OH', 'MB', 'OPP', 'S'] as const) { if (lineup.length === 7) break;
    if (pos !== 'LI' && openSlot(lineup, pos) === 'SUB' && !lineup.some(l => l.player.pos === 'LI') && all.some(x => x.pos === 'LI') && star?.pos !== 'LI') continue; // keep the bench for the libero
    const p = all.find(x => x.pos === pos && !lineup.some(l => l.player.id === x.id)); if (!p) continue; try { lineup = addPlayer(lineup, p); } catch { /* slot already filled */ } }
  // a short-handed school borrows modest players from elsewhere
  while (lineup.length < 7) { const c = [...db.players.values()].filter(p => p.schoolId !== schoolId && openSlot(lineup, p.pos) && (lineup.length === 6 || openSlot(lineup, p.pos) !== 'SUB') && !lineup.some(l => l.player.id === p.id)).sort((a, b) => roleValue(a) - roleValue(b)); lineup = addPlayer(lineup, c[Math.floor(c.length * (.3 + rng() * .3))]!); }
  return finishTeam({ id, name: school.name, schoolId, coachId: coach.id, lineup }, rng);
}

/* ---------- mixed teams: random players, fair teams ---------- */
const SEVEN: Pos[] = ['S', 'OH', 'OH', 'OPP', 'MB', 'MB', 'LI'];
/** The six places left once `star` has his. */
const around = (star: Player) => { const p = [...SEVEN]; p.splice(p.indexOf(star.pos), 1); return p; };
type RatingKey = keyof TeamReport['ratings'];
let even: { cast: unknown; ratings: Record<RatingKey, number>; overall: number } | undefined;
/** What an average random team looks like: the yardstick for "strong in attack, weak in defence". */
function typical() {
  if (even?.cast === db.players) return even; const rng = makeRng('typical'), coach = [...db.coaches.values()], n = 60, sum = {} as Record<RatingKey, number>; let overall = 0;
  for (let i = 0; i < n; i++) { const ps: Player[] = []; for (const pos of SEVEN) ps.push(rng.pick([...db.players.values()].filter(p => p.pos === pos && !ps.includes(p))));
    const r = prepareTeam(finishTeam({ id: 'x', name: '', schoolId: coach[i % coach.length]!.schoolId, coachId: coach[i % coach.length]!.id, lineup: ps.reduce(addPlayer, [] as LineupPlayer[]) }, rng)).report; overall += r.overall / n; for (const k of Object.keys(r.ratings) as RatingKey[]) sum[k] = (sum[k] ?? 0) + r.ratings[k] / n; }
  return even = { cast: db.players, ratings: sum, overall };
}
/** How far each rating is from a typical team's, best first. */
export const profile = (r: TeamReport) => (Object.keys(r.ratings) as RatingKey[]).map(k => ({ k, d: r.ratings[k] - typical().ratings[k] })).sort((a, b) => b.d - a.d);
/**
 * Six random team-mates for `star`: three from the best third of their positions, two from the middle, one from the rest.
 * Of a handful of such teams it keeps one of average strength whose attack and defence are level with him in it, so they make up for what he lacks.
 */
export function mixedSquad(star: Player, schoolId: string, pool: Player[], rng: Rng, id = 'x', name = ''): TeamSetup {
  const coachId = schoolCoach(schoolId, rng).id, places = around(star), ranked = new Map(POSITIONS.map(pos => [pos, pool.filter(p => p.pos === pos && p.id !== star.id).sort((a, b) => roleValue(b) - roleValue(a))]));
  const tries = Array.from({ length: 24 }, () => {
    const third = rng.shuffle([0, 0, 0, 1, 1, 2]), ps: Player[] = [];
    places.forEach((pos, i) => { const all = ranked.get(pos)!, n = all.length, band = all.slice(Math.floor(third[i]! * n / 3), Math.ceil((third[i]! + 1) * n / 3)).filter(p => !ps.includes(p)); ps.push(rng.pick(band.length ? band : all.filter(p => !ps.includes(p)))); });
    const t = finishTeam({ id, name, schoolId, coachId, lineup: [star, ...ps].reduce(addPlayer, [] as LineupPlayer[]) }, rng), r = prepareTeam({ ...t, plan: 'balanced' }).report, d = profile(r).map(x => x.d), mid = d.reduce((a, b) => a + b, 0) / d.length;
    return { t, overall: r.overall, uneven: d.reduce((a, x) => a + Math.abs(x - mid), 0) / d.length };
  });
  const middle = tries.map(x => x.overall).sort((a, b) => a - b)[tries.length >> 1]!;
  return tries.map(x => ({ t: x.t, v: x.uneven + Math.abs(x.overall - middle) + rng() * .8 })).sort((a, b) => a.v - b.v)[0]!.t;
}
/** Deals random players into `teams` whole sevens. Whoever is behind on quality gets the next best player, so no team collects the stars. */
export function mixedLeague(teams: number, pool: Player[], rng: Rng): Player[][] {
  const out = Array.from({ length: teams }, () => ({ ps: [] as Player[], sum: 0 }));
  for (const pos of rng.shuffle(POSITIONS)) {
    const need = SEVEN.filter(p => p === pos).length, all = rng.shuffle(pool.filter(p => p.pos === pos)).slice(0, need * teams).sort((a, b) => roleValue(b) - roleValue(a)), mean = all.reduce((a, p) => a + roleValue(p), 0) / Math.max(1, all.length);
    for (const p of all) { const t = out.filter(x => x.ps.filter(y => y.pos === pos).length < need).map(x => ({ x, v: x.sum + rng.range(-4, 4) })).sort((a, b) => a.v - b.v)[0]!.x; t.ps.push(p); t.sum += roleValue(p) - mean; }
  }
  return out.map(x => x.ps);
}
