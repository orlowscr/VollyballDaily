/**
 * The one catalogue every mode and the UI reads. The server fills it from data/ at boot;
 * the browser fills it from GET /api/catalog. Neither hardcodes a character.
 */
import type { Coach, Gameplan, PlanId, Player, School, Staff, Synergy } from './types.ts';
export interface Catalog { schools: School[]; players: Player[]; staff: Staff[]; coaches: Coach[]; synergies: Synergy[]; gameplans: Gameplan[]; config: Config }
export interface Config {
  roster: { caps: Record<string, number> };
  balance: { bonusCap: number; stackDecay: number; captainAura: number; captainPerTec: number; aceAttack: number; aceServe: number; aceShare: number; planCounter: number; coachPlanBonus: number; momentum: number; fatigueMax: number };
  /** Attempts are unlimited. Only the first N runs started per mode per day earn points and reach leaderboards. */
  rankedRunsPerDay: number;
  draft: { teams: number; rumbleRounds: number };
  auction: { rivals: number; budget: number; minBid: number; increments: number[]; timerSeconds: number; graceSeconds: number; extraLots: number };
  create: { spins: number; liberoSpins: number; rerolls: number };
  dream: { coachDeal: number; poolSize: number; rerolls: number };
  points: { matchWin: number } & Record<string, Record<string, number> | number>;
}
const m = <T>() => new Map<string, T>();
export const db = { schools: m<School>(), players: m<Player>(), staff: m<Staff>(), coaches: m<Coach>(), synergies: [] as Synergy[], plans: m<Gameplan>(), config: null as unknown as Config, catalog: null as unknown as Catalog };
/** Schools with enough players to enter competitions. */
export const playSchools = () => [...db.schools.values()].filter(s => !s.partial);
export function loadCatalog(c: Catalog) {
  const errs = validateCatalog(c); if (errs.length) throw new Error('Invalid catalogue:\n' + errs.join('\n'));
  const fill = <T extends { id: string }>(map: Map<string, T>, xs: T[]) => { map.clear(); for (const x of xs) map.set(x.id, x); };
  fill(db.schools, c.schools); fill(db.players, c.players); fill(db.staff, c.staff); fill(db.coaches, c.coaches); fill(db.plans, c.gameplans);
  db.synergies = c.synergies; db.config = c.config; db.catalog = c;
}
export function validateCatalog(c: Catalog): string[] {
  const e: string[] = [], S = new Set(c.schools.map(s => s.id)), P = new Set(c.players.map(p => p.id)), C = new Set(c.coaches.map(x => x.id));
  const uniq = (n: string, ids: string[]) => { if (new Set(ids).size !== ids.length) e.push(`${n}: duplicate ids`); };
  uniq('schools', [...S].length === c.schools.length ? [] : ['x', 'x']); uniq('players', c.players.map(p => p.id)); uniq('coaches', c.coaches.map(p => p.id)); uniq('synergies', c.synergies.map(p => p.id));
  for (const p of c.players) {
    if (!S.has(p.schoolId)) e.push(`${p.id}: unknown school ${p.schoolId}`);
    if (!['S', 'OH', 'OPP', 'MB', 'LI'].includes(p.pos)) e.push(`${p.id}: bad position`);
    for (const [k, v] of Object.entries(p.stats)) if (!(v >= 0 && v <= 100)) e.push(`${p.id}: ${k} out of range`);
  }
  for (const s of c.staff) if (P.has(s.id)) e.push(`${s.id}: staff id collides with a player`);
  for (const x of c.coaches) { if (!S.has(x.schoolId)) e.push(`${x.id}: unknown school`); if (P.has(x.id)) e.push(`${x.id}: coach id collides with a player`); }
  for (const s of c.synergies) for (const k of s.conditions) {
    if (k.type === 'players') for (const id of k.ids) if (!P.has(id)) e.push(`${s.id}: unknown player ${id}`);
    if (k.type === 'coach' && !C.has(k.id)) e.push(`${s.id}: unknown coach ${k.id}`);
    if (k.type === 'school' && !S.has(k.schoolId)) e.push(`${s.id}: unknown school ${k.schoolId}`);
  }
  return e;
}
export const PLAN_IDS: PlanId[] = ['balanced', 'aggressive', 'wall', 'fast', 'serve', 'reception', 'power', 'technical'];
