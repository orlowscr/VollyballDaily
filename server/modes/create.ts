/** Build one player from six characters' stats, then lead a school through the championship. */
import { validBody, type Body } from '../../shared/body.ts';
import type { CreateView, TakeKey } from '../../shared/api.ts';
import type { Player, Pos, Stats } from '../../shared/types.ts';
import { db, playSchools, STATS } from '../../shared/db.ts';
import { POSITIONS, slotPos } from '../../shared/roster.ts';
import { fitValue, roleValue, schoolSquad } from '../../shared/ai.ts';
import { teamStrength } from '../../shared/synergy.ts';
import { makeRng } from '../../shared/rng.ts';
import { createTournament } from '../../shared/tournament.ts';
import { decideCreate } from './bots.ts';
import { allPlayers, asTeam, base, buildRival, bySeed, getPlayer, need, rivalView, rngFor, sharedAct, squadView, toLineup, USER, wrongStep, type Base, type Ctx, type Entrant, type Mode } from './common.ts';
import { reel } from './spin.ts';

type Offer = NonNullable<CreateView['offers']>[number];
export interface CreateState extends Base { name?: string; pos?: Pos; body?: Body; spinsUsed: number; rerollsLeft: number; landed?: string; reel?: string[]; seen: string[]; taken: CreateView['taken']; built?: Player; offers?: Offer[] }

/** One spin per stat, each stat once. */
const remaining = (s: CreateState): TakeKey[] => STATS.filter(k => !s.taken.some(t => t.key === k));
export const cleanName = (raw: unknown) => (typeof raw === 'string' ? raw : '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .'’-]/gu, '').replace(/\s+/g, ' ').trim();

function land(s: CreateState, ctx: Ctx) {
  const rng = rngFor(s, ctx, 'land'), ids = allPlayers().map(p => p.id).filter(id => !s.seen.includes(id));
  s.landed = rng.pick(ids); s.reel = reel(ids, s.landed, rng); s.seen.push(s.landed); s.step = 'take';
}
function build(s: CreateState, ctx: Ctx) {
  const stats = Object.fromEntries(s.taken.map(t => [t.key, t.value])) as Stats;
  // A rebuilt character stays himself; the user's recruit is somebody new.
  s.built = { id: ctx.bot?.heroId ?? `custom-${ctx.runId}`, name: s.name!, schoolId: '', pos: s.pos!, stats, total: STATS.reduce((a, k) => a + stats[k], 0), custom: true, ...(s.body ? { body: s.body } : {}) };
  s.offers = makeOffers(s.built, ctx); s.built.schoolId = s.offers[0]!.schoolId; s.landed = s.reel = undefined; s.step = 'sign';
}
/** A school as it stands before anybody is added or rebuilt. */
const squad = (ctx: Ctx, id: string) => schoolSquad(`t-${id}`, id, makeRng(`${ctx.seed}:school:${id}`));
/** Schools compare the player with whoever has the job now, then look at the coach. A rebuilt character already has a school. */
export function makeOffers(p: Player, ctx: Ctx): Offer[] {
  const rng = makeRng(ctx.seed + ':offers'), me = roleValue(p), schools = ctx.bot ? [db.schools.get(ctx.bot.schoolId)!] : playSchools();
  const all = schools.map(x => squad(ctx, x.id)).map(t => ({ t, strength: teamStrength(t) })).sort((a, b) => b.strength - a.strength).map(({ t, strength }, i) => {
    const tier = (i < 3 ? 'Powerhouse' : i < 7 ? 'Contender' : i < 12 ? 'Challenger' : 'Project') as Offer['tier'];
    const rival = t.lineup.filter(l => p.pos === 'LI' ? l.slot === 'SUB' : slotPos(l.slot) === p.pos).map(l => l.player).sort((a, b) => roleValue(a) - roleValue(b))[0]!;
    const upgrade = me - roleValue(rival), coach = fitValue(p, [], t.coachId) - fitValue(p, []), bar = { Powerhouse: 9, Contender: 5, Challenger: 1, Project: -4 }[tier];
    return { interest: upgrade + coach * .8 - bar + rng.range(-3, 3), o: { schoolId: t.schoolId, tier, pitch: `You would play instead of ${rival.name}.`, strength, recruitBoost: 0 } };
  });
  const keen = all.filter(x => x.interest >= 0), rest = all.filter(x => x.interest < 0).sort((a, b) => b.interest - a.interest);
  const best = keen.slice(0, 2), more = rng.shuffle(keen.slice(2)).slice(0, 3), picked = [...best, ...more]; while (picked.length < 3 && rest.length) picked.push(rest.shift()!);
  return picked.map(x => x.o).sort((a, b) => b.strength - a.strength);
}
/** The rival school rebuilds the starter it can improve most: the one furthest below its position's average. */
function hero(ctx: Ctx, schoolId: string): Player {
  const norm = (pos: Pos) => { const v = allPlayers().filter(p => p.pos === pos); return v.reduce((a, p) => a + roleValue(p), 0) / v.length; };
  return squad(ctx, schoolId).lineup.filter(l => l.player.schoolId === schoolId && (l.slot !== 'SUB' || l.player.pos === 'LI')).map(l => l.player).sort((a, b) => roleValue(a) - norm(a.pos) - roleValue(b) + norm(b.pos))[0]!;
}
/** The opponent as an entrant, and the decisions it will make. */
export function createEntrant(ctx: Ctx, schoolId: string) { const h = hero(ctx, schoolId), who: Entrant = { id: `t-${schoolId}`, schoolId, heroId: h.id }; return { who, decide: decideCreate(h) }; }

export const create: Mode<CreateState> = {
  init: ctx => ({ ...base('create', 'setup'), teamName: ctx.userName, spinsUsed: 0, rerollsLeft: db.config.create.rerolls, seen: [], taken: [] }),
  act(s, a, ctx) {
    if (a.type === 'setup' && (s.step === 'setup' || (s.step === 'spin' && !s.spinsUsed))) {
      const name = cleanName(a.name), len = [...name].length; need(len >= 2 && len <= 24, 'Names are 2 to 24 letters'); need(POSITIONS.includes(a.pos), 'Unknown position');
      const body = { cm: a.cm, kg: a.kg }, given = a.cm !== undefined || a.kg !== undefined; need(!given || validBody(body), 'Choose a height and a weight from the lists');
      Object.assign(s, { name, pos: a.pos, body: given ? body : undefined, step: 'spin' }); return;
    }
    if (s.step === 'spin') { if (a.type !== 'spin') return wrongStep(s); s.spinsUsed++; return land(s, ctx); }
    if (s.step === 'take' && a.type === 'reroll') { need(s.rerollsLeft > 0, 'No rerolls left'); s.rerollsLeft--; return land(s, ctx); }
    if (s.step === 'take') {
      if (a.type !== 'take') return wrongStep(s);
      need(remaining(s).includes(a.key), 'That stat is already taken');
      const value = getPlayer(s.landed).stats[a.key]; s.taken.push({ key: a.key, value, fromId: s.landed! }); s.steps.push({ kind: 'stat', id: s.landed!, stat: a.key, value });
      if (s.spinsUsed >= db.config.create.spins) build(s, ctx); else { s.landed = s.reel = undefined; s.step = 'spin'; }
      return;
    }
    if (s.step === 'sign') {
      if (a.type !== 'offer') return wrongStep(s);
      const o = s.offers!.find(x => x.schoolId === a.schoolId); need(o, 'That school has not made an offer');
      const star: Player = { ...s.built!, schoolId: o.schoolId }, t = schoolSquad(USER, o.schoolId, rngFor(s, ctx, 'sign'), star);
      s.built = star; s.schoolId = o.schoolId; s.coachId = t.coachId; s.lineup = t.lineup;
      s.steps = [{ kind: 'player', id: star.id }, ...s.steps, { kind: 'coach', id: t.coachId }];
      if (!ctx.bot) s.rivals = playSchools().filter(x => x.id !== o.schoolId).map(x => { const e = createEntrant(ctx, x.id); return buildRival(create, ctx, e.who, e.decide); });
      toLineup(s, ctx); return ctx.bot ? undefined : { custom: star };
    }
    return sharedAct(s, a, ctx, { mustStart: s.built?.id, enter: (st, user, c) => createTournament('schools16', bySeed([user, ...st.rivals.map(asTeam)]), USER, c.seed + ':cup') });
  },
  view: (s): CreateView => ({ kind: 'create', ...squadView(s), name: s.name, pos: s.pos, body: s.body, spinsTotal: db.config.create.spins, spinsUsed: s.spinsUsed, rerollsLeft: s.rerollsLeft,
    landed: s.landed, reel: s.reel, taken: s.taken, remaining: s.built ? [] : remaining(s), built: s.built, offers: s.offers, rivals: s.rivals.map(rivalView) }),
};
