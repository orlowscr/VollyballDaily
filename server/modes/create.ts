/** Build one player from other characters' stats, then lead a school through the championship. */
import type { CreateView, TakeKey } from '../../shared/api.ts';
import type { Player, Pos, Stats, TeamSetup } from '../../shared/types.ts';
import { db, playSchools } from '../../shared/db.ts';
import { POSITIONS, slotPos } from '../../shared/roster.ts';
import { fitValue, roleValue, schoolSquad } from '../../shared/ai.ts';
import { teamStrength } from '../../shared/synergy.ts';
import { makeRng } from '../../shared/rng.ts';
import { createTournament } from '../../shared/tournament.ts';
import { allCoaches, allPlayers, base, bySeed, getPlayer, need, rivalView, rngFor, sharedAct, squadView, toLineup, USER, wrongStep, type Base, type Ctx, type Mode } from './common.ts';
import { reel } from './spin.ts';

const KEYS: TakeKey[] = ['pwr', 'jmp', 'sta', 'tec', 'spd', 'srv', 'height', 'weight'];
const LIBERO_SERVE = 40;
type Offer = NonNullable<CreateView['offers']>[number];
export interface CreateState extends Base { name?: string; pos?: Pos; year?: 1 | 2 | 3; spinsUsed: number; rerollsLeft: number; landed?: string; reel?: string[]; seen: string[]; taken: CreateView['taken']; built?: Player; potential?: number; offers?: Offer[] }

const spinsTotal = (s: CreateState) => s.pos === 'LI' ? db.config.create.liberoSpins : db.config.create.spins;
/** One spin more than there are keys: on that last spin every key is open again. */
function remaining(s: CreateState): TakeKey[] {
  const keys = KEYS.filter(k => k !== 'srv' || s.pos !== 'LI'), left = keys.filter(k => !s.taken.some(t => t.key === k));
  return s.built ? [] : left.length ? left : keys;
}
const valueOf = (p: Player, k: TakeKey) => k === 'height' || k === 'weight' ? p[k] : p.stats[k];
export const cleanName = (raw: unknown) => String(raw ?? '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .'’-]/gu, '').replace(/\s+/g, ' ').trim();

function land(s: CreateState, ctx: Ctx) {
  const rng = rngFor(s, ctx, 'land'), ids = allPlayers().map(p => p.id).filter(id => !s.seen.includes(id));
  s.landed = rng.pick(ids); s.reel = reel(ids, s.landed, rng); s.seen.push(s.landed); s.step = 'take';
}
function build(s: CreateState, ctx: Ctx) {
  const v = Object.fromEntries(s.taken.map(t => [t.key, t.value])) as Record<TakeKey, number>, st = { pwr: v.pwr, jmp: v.jmp, sta: v.sta, tec: v.tec, spd: v.spd, srv: v.srv ?? LIBERO_SERVE } as Stats;
  s.built = { id: `custom-${ctx.runId}`, name: s.name!, schoolId: '', number: 1, year: s.year!, pos: s.pos!, height: v.height, weight: v.weight, stats: st, total: Math.round((st.pwr + st.jmp + st.sta + st.tec + st.spd) / 5), custom: true };
  s.potential = Math.min(99, Math.round(roleValue(s.built) + (3 - s.year!) * 6 + rngFor(s, ctx, 'potential')() * 4));
  s.offers = makeOffers(s.built, s.potential, ctx); s.built.schoolId = s.offers[0]!.schoolId; s.landed = s.reel = undefined; s.step = 'sign';
}
const squads = (ctx: Ctx) => playSchools().map(({ id }) => schoolSquad(`t-${id}`, id, makeRng(`${ctx.seed}:school:${id}`)));
/** Schools compare the player with whoever has the job now, then look at coach fit and potential. */
export function makeOffers(p: Player, potential: number, ctx: Ctx): Offer[] {
  const rng = makeRng(ctx.seed + ':offers'), me = roleValue(p);
  const all = squads(ctx).map(t => ({ t, strength: teamStrength(t) })).sort((a, b) => b.strength - a.strength).map(({ t, strength }, i) => {
    const tier = (i < 3 ? 'Powerhouse' : i < 7 ? 'Contender' : i < 12 ? 'Challenger' : 'Project') as Offer['tier'];
    const rival = Math.min(...t.lineup.filter(l => p.pos === 'LI' ? l.slot === 'SUB' : slotPos(l.slot) === p.pos).map(l => roleValue(l.player)));
    const upgrade = me - rival, coach = fitValue(p, [], t.coachId) - me, promise = (potential - 70) * .35, bar = { Powerhouse: 14, Contender: 8, Challenger: 3, Project: -3 }[tier];
    const interest = upgrade + coach * .8 + promise - bar + rng.range(-3, 3), name = db.schools.get(t.schoolId)!.short, boss = db.coaches.get(t.coachId)!.name;
    const pitch = upgrade > 6 ? `${name} has no one better at ${p.pos}. You start from day one.` : coach > 2.5 ? `${boss} coaches exactly the way you play.` : promise > 3 ? `${name} is thinking about the player you will be next year.` : `${name} wants depth and a fresh voice in the gym.`;
    return { interest, o: { schoolId: t.schoolId, tier, pitch, strength: strength, recruitBoost: { Powerhouse: 1, Contender: 1, Challenger: 0, Project: 0 }[tier] + (potential >= 82 ? 1 : 0) } };
  });
  const keen = all.filter(x => x.interest >= 0), rest = all.filter(x => x.interest < 0).sort((a, b) => b.interest - a.interest);
  const best = keen.slice(0, 2), more = rng.shuffle(keen.slice(2)).slice(0, 3), picked = [...best, ...more]; while (picked.length < 3) picked.push(rest.shift()!);
  return picked.map(x => x.o).sort((a, b) => b.strength - a.strength);
}
/** Better schools surround the star with a better-trained cast: +recruitBoost on every teammate's stats. */
const boost = (p: Player, n: number): Player => ({ ...p, stats: Object.fromEntries(Object.entries(p.stats).map(([k, v]) => [k, Math.min(99, v + n)])) as Stats, total: Math.min(99, p.total + n) });

export const create: Mode<CreateState> = {
  init: () => ({ ...base('create', 'setup'), spinsUsed: 0, rerollsLeft: db.config.create.rerolls, seen: [], taken: [] }),
  act(s, a, ctx) {
    if (a.type === 'setup' && (s.step === 'setup' || (s.step === 'spin' && !s.spinsUsed))) {
      const name = cleanName(a.name), len = [...name].length; need(len >= 2 && len <= 24, 'Names are 2 to 24 letters'); need(POSITIONS.includes(a.pos), 'Unknown position'); need([1, 2, 3].includes(a.year), 'Year is 1, 2 or 3');
      Object.assign(s, { name, pos: a.pos, year: a.year, step: 'spin' }); return;
    }
    if (s.step === 'spin') { if (a.type !== 'spin') return wrongStep(s); s.spinsUsed++; return land(s, ctx); }
    if (s.step === 'take' && a.type === 'reroll') { need(s.rerollsLeft > 0, 'No rerolls left'); s.rerollsLeft--; return land(s, ctx); }
    if (s.step === 'take') {
      if (a.type !== 'take') return wrongStep(s);
      need(remaining(s).includes(a.key), 'That attribute is already taken');
      const now = { key: a.key, value: valueOf(getPlayer(s.landed), a.key), fromId: s.landed! }, i = s.taken.findIndex(t => t.key === a.key);
      // The free upgrade spin can raise a stat, never lower it. Height and weight have no better or worse, so they always change.
      if (i < 0) s.taken.push(now); else if (a.key === 'height' || a.key === 'weight' || now.value > s.taken[i]!.value) s.taken[i] = now;
      if (s.spinsUsed >= spinsTotal(s)) build(s, ctx); else { s.landed = s.reel = undefined; s.step = 'spin'; }
      return;
    }
    if (s.step === 'sign') {
      if (a.type !== 'offer') return wrongStep(s);
      const o = s.offers!.find(x => x.schoolId === a.schoolId); need(o, 'That school has not made an offer');
      const rng = rngFor(s, ctx, 'sign'), taken = new Set(allPlayers().filter(p => p.schoolId === o.schoolId).map(p => p.number)), free = Array.from({ length: 20 }, (_, i) => i + 1).filter(n => !taken.has(n));
      const star: Player = { ...s.built!, schoolId: o.schoolId, number: free.length ? rng.pick(free) : 99 }, t = schoolSquad(USER, o.schoolId, rng, star);
      s.built = star; s.schoolId = o.schoolId; s.teamName = t.name; s.coachId = allCoaches().find(c => c.schoolId === o.schoolId)!.id;
      s.lineup = t.lineup.map(l => l.player.custom ? l : { ...l, player: boost(l.player, o.recruitBoost) });
      s.rivals = squads(ctx).filter(x => x.schoolId !== o.schoolId); toLineup(s, ctx); return { custom: star };
    }
    return sharedAct(s, a, ctx, { mustStart: s.built?.id, enter: (st, user, c) => createTournament('schools16', bySeed([user, ...st.rivals as TeamSetup[]]), USER, c.seed + ':cup') });
  },
  view: (s): CreateView & { rivals: ReturnType<typeof rivalView>[] } => ({ kind: 'create', ...squadView(s), name: s.name, pos: s.pos, year: s.year, spinsTotal: spinsTotal(s), spinsUsed: s.spinsUsed, rerollsLeft: s.rerollsLeft,
    landed: s.landed, reel: s.reel, taken: s.taken, remaining: remaining(s), built: s.built, potential: s.potential, offers: s.offers, rivals: s.rivals.map(rivalView) }),
};
