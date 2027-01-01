/** Build one player from the stats, height and weight of eight characters, then lead a team of random characters through the championship. */
import bodies from '../../data/bodies.json' with { type: 'json' };
import { BODY_KEYS, isBody, type Body } from '../../shared/body.ts';
import type { CreateView, TakeKey } from '../../shared/api.ts';
import type { LineupPlayer, Player, Pos, StatKey, Stats, TeamSetup } from '../../shared/types.ts';
import { db, playSchools, STATS } from '../../shared/db.ts';
import { addPlayer, POSITIONS } from '../../shared/roster.ts';
import { mixedLeague, mixedSquad, profile, roleValue, schoolCoach } from '../../shared/ai.ts';
import { prepareTeam } from '../../shared/synergy.ts';
import { makeRng } from '../../shared/rng.ts';
import { createTournament } from '../../shared/tournament.ts';
import { decideCreate } from './bots.ts';
import { allPlayers, asTeam, base, buildRival, bySeed, getPlayer, need, rivalView, rngFor, sharedAct, squadView, toLineup, USER, wrongStep, type Base, type Ctx, type Entrant, type Mode } from './common.ts';
import { reel } from './spin.ts';

type Offer = NonNullable<CreateView['offers']>[number];
export interface CreateState extends Base { name?: string; pos?: Pos; /** only in runs from when one spin gave both */ body?: Body; spinsUsed: number; rerollsLeft: number; landed?: string; reel?: string[]; seen: string[]; taken: CreateView['taken']; built?: Player; offers?: Offer[] }

const BODIES = bodies as Record<string, number[]>, bodyOf = (id?: string): Body | undefined => { const b = id ? BODIES[id] : undefined; return b && { cm: b[0]!, kg: b[1]! }; };
/** One spin per pick, each pick once: the six stats, height and weight. */
const remaining = (s: CreateState): TakeKey[] => [...STATS, ...(s.body ? [] : BODY_KEYS)].filter(k => !s.taken.some(t => t.key === k));
const spinsTotal = (s: CreateState) => db.config.create.spins - (s.body && !s.built ? BODY_KEYS.length : 0);
export const cleanName = (raw: unknown) => (typeof raw === 'string' ? raw : '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .'’-]/gu, '').replace(/\s+/g, ' ').trim();

function land(s: CreateState, ctx: Ctx) {
  const rng = rngFor(s, ctx, 'land'), only = remaining(s).every(isBody), ids = allPlayers().map(p => p.id).filter(id => !s.seen.includes(id) && (!only || BODIES[id]));
  s.landed = rng.pick(ids); s.reel = reel(ids, s.landed, rng); s.seen.push(s.landed); s.step = 'take';
}
function build(s: CreateState, ctx: Ctx) {
  const stats = Object.fromEntries(s.taken.filter(t => !isBody(t.key)).map(t => [t.key, t.value])) as Stats, got = (k: TakeKey) => s.taken.find(t => t.key === k)?.value, body = s.body ?? { cm: got('height')!, kg: got('weight')! };
  // A rebuilt character stays himself; the user's recruit is somebody new.
  s.built = { id: ctx.bot?.heroId ?? `custom-${ctx.runId}`, name: s.name!, schoolId: '', pos: s.pos!, stats, total: STATS.reduce((a, k) => a + stats[k], 0), custom: true, body };
  s.offers = makeOffers(s.built, ctx); s.built.schoolId = ctx.bot ? getPlayer(ctx.bot.heroId).schoolId : s.offers[0]!.schoolId; s.landed = s.reel = undefined; s.step = 'sign';
}
/** Random team-mates from the whole cast, three teams to choose from. Nobody is on two of them. A rival's team was dealt with the league. */
export function makeOffers(p: Player, ctx: Ctx): Offer[] {
  const rng = makeRng(ctx.seed + ':offers'), out: Offer[] = []; let left = allPlayers();
  const offer = (t: TeamSetup): Offer => { const r = prepareTeam(t).report, best = profile(r); return { schoolId: t.schoolId, coachId: t.coachId, squad: t.lineup.map(l => l.player.id).filter(id => id !== p.id), strength: r.overall, pitch: `Best at ${WORD[best[0]!.k]} and ${WORD[best[1]!.k]}.` }; };
  if (ctx.bot) return [{ schoolId: ctx.bot.schoolId, coachId: schoolCoach(ctx.bot.schoolId, rng).id, squad: ctx.bot.mates!, strength: 0, pitch: '' }];
  for (const x of rng.shuffle(playSchools()).slice(0, OFFERS)) { const t = mixedSquad({ ...p, schoolId: x.id }, x.id, left, rng); out.push(offer(t)); left = left.filter(q => !out.at(-1)!.squad.includes(q.id)); }
  return out.sort((a, b) => b.strength - a.strength);
}
const OFFERS = 3, WORD = { serve: 'serving', reception: 'reception', setting: 'setting', attack: 'attack', block: 'blocking', defense: 'defence' };
/** Runs that reached this step under the older rules get their teams now. */
const offersOf = (s: CreateState, ctx: Ctx) => s.offers && !s.offers[0]?.squad ? makeOffers(s.built!, ctx) : s.offers;
/** The other fifteen: everybody who is not on the user's team, dealt fairly. Each rebuilds the player it can improve most, the one furthest below his position's average. */
export function createEntrants(ctx: Ctx, schoolId: string, mine: string[]) {
  const norm = (pos: Pos) => { const v = allPlayers().filter(p => p.pos === pos); return v.reduce((a, p) => a + roleValue(p), 0) / v.length; }, low = (p: Player) => roleValue(p) - norm(p.pos);
  const schools = playSchools().filter(x => x.id !== schoolId), teams = mixedLeague(schools.length, allPlayers().filter(p => !mine.includes(p.id)), makeRng(ctx.seed + ':league'));
  return schools.map((x, i) => { const hero = [...teams[i]!].sort((a, b) => low(a) - low(b))[0]!, who: Entrant = { id: `t-${x.id}`, schoolId: x.id, heroId: hero.id, mates: teams[i]!.filter(p => p !== hero).map(p => p.id) }; return { who, decide: decideCreate(hero) }; });
}

export const create: Mode<CreateState> = {
  init: ctx => ({ ...base('create', 'setup'), teamName: ctx.userName, spinsUsed: 0, rerollsLeft: db.config.create.rerolls, seen: [], taken: [] }),
  act(s, a, ctx) {
    if (a.type === 'setup' && (s.step === 'setup' || (s.step === 'spin' && !s.spinsUsed))) {
      const name = cleanName(a.name), len = [...name].length; need(len >= 2 && len <= 24, 'Names are 2 to 24 letters'); need(POSITIONS.includes(a.pos), 'Unknown position');
      Object.assign(s, { name, pos: a.pos, step: 'spin' }); return;
    }
    if (s.step === 'spin' || s.step === 'body') /* 'body': runs from when height and weight had a spin of their own */ { if (a.type !== 'spin') return wrongStep(s); s.spinsUsed++; return land(s, ctx); }
    if (s.step === 'take' && a.type === 'reroll') { need(s.rerollsLeft > 0, 'No rerolls left'); s.rerollsLeft--; return land(s, ctx); }
    if (s.step === 'take') {
      if (a.type !== 'take') return wrongStep(s);
      need(remaining(s).includes(a.key), 'You already have that');
      const b = bodyOf(s.landed), value = a.key === 'height' ? b?.cm : a.key === 'weight' ? b?.kg : getPlayer(s.landed).stats[a.key as StatKey]; need(value !== undefined, 'His height and weight are not listed'); s.taken.push({ key: a.key, value, fromId: s.landed! }); s.steps.push({ kind: 'stat', id: s.landed!, stat: a.key, value });
      if (!remaining(s).length) build(s, ctx); else { s.landed = s.reel = undefined; s.step = 'spin'; }
      return;
    }
    if (s.step === 'sign') {
      if (a.type !== 'offer') return wrongStep(s);
      const o = offersOf(s, ctx)!.find(x => x.schoolId === a.schoolId); need(o, 'That team has not made an offer');
      const star: Player = ctx.bot ? s.built! : { ...s.built!, schoolId: o.schoolId };
      s.built = star; s.schoolId = o.schoolId; s.coachId = o.coachId; s.lineup = [star, ...o.squad.map(getPlayer)].reduce(addPlayer, [] as LineupPlayer[]);
      s.steps = [{ kind: 'player', id: star.id }, ...s.steps, { kind: 'coach', id: o.coachId }];
      if (!ctx.bot) s.rivals = createEntrants(ctx, o.schoolId, o.squad).map(e => buildRival(create, ctx, e.who, e.decide));
      toLineup(s, ctx); return ctx.bot ? undefined : { custom: star };
    }
    return sharedAct(s, a, ctx, { mustStart: s.built?.id, enter: (st, user, c) => createTournament('schools16', bySeed([user, ...st.rivals.map(asTeam)]), USER, c.seed + ':cup') });
  },
  view: (s, ctx): CreateView => ({ kind: 'create', ...squadView(s), name: s.name, pos: s.pos, body: s.body, spinsTotal: spinsTotal(s), spinsUsed: s.spinsUsed, rerollsLeft: s.rerollsLeft,
    landed: s.landed, landedBody: bodyOf(s.landed), reel: s.reel, taken: s.taken, remaining: s.built ? [] : remaining(s), built: s.built, offers: offersOf(s, ctx), rivals: s.rivals.map(rivalView) }),
};
