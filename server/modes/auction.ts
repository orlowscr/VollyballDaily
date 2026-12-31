/** English auction against five rivals with different tastes. */
import type { ActionResponse, AuctionView } from '../../shared/api.ts';
import type { Coach, Player, Pos } from '../../shared/types.ts';
import { db } from '../../shared/db.ts';
import { canTake, openSlot, POSITIONS } from '../../shared/roster.ts';
import { fitValue, pickPlayer, roleValue } from '../../shared/ai.ts';
import { baseSkills } from '../../shared/synergy.ts';
import { createTournament } from '../../shared/tournament.ts';
import { makeRng } from '../../shared/rng.ts';
import { allCoaches, allPlayers, asTeam, base, bySeed, closeRival, getPlayer, need, rivalView, rngFor, sharedAct, signCoach, signPlayer, squadView, toLineup, USER, wrongStep, type Base, type Ctx, type Mode } from './common.ts';

const TRAITS = {
  star: ['Star chaser', 'Overpays for the best players.'],
  bargain: ['Bargain hunter', 'Saves money for the late lots.'],
  chemistry: ['Chemistry builder', 'Bids more for teammates.'],
  defence: ['Defence first', 'Bids more for liberos and blockers.'],
  tactician: ['Tactician', 'Bids more for scarce positions.'],
} as const;
type Trait = keyof typeof TRAITS;
type Log = NonNullable<ActionResponse['log']>;
interface Lot { playerId: string; high: number; highTeamId: string | null; passed: boolean; /** the user's highest bid, while the house bids for the user */ limit?: number; deadline: number; history: { teamId: string; amount: number }[] }
export interface AuctionState extends Base { coachPool: string[]; budgets: Record<string, number>; traits: Record<string, Trait>; lots: string[]; idx: number; lot?: Lot; sold: AuctionView['sold']; unsold: string[] }

const PLAYBACK = 4; // extra seconds after a run of automatic bids, which the page plays back first
const DEAL = 3; // coaches to choose from
/** The defensive rival wants a coach who helps defence; the others take the biggest total help. */
const pickCoach = (deal: Coach[], trait: Trait) => { const v = (c: Coach) => c.effects.reduce((a, e) => a + e.pct * (trait === 'defence' && ['block', 'receive', 'dig'].includes(e.skill) ? 2 : 1), 0); return [...deal].sort((a, b) => v(b) - v(a))[0]!; };
const cfg = () => db.config.auction;
const ids = (s: AuctionState) => [USER, ...s.rivals.map(r => r.id)];
const lineupOf = (s: AuctionState, id: string) => id === USER ? s.lineup : s.rivals.find(r => r.id === id)!.lineup;
const open = (s: AuctionState, id: string) => 7 - lineupOf(s, id).length;
/** Players who can still be signed, now or as free agents. */
const pool = (s: AuctionState) => [...s.lots.slice(s.idx), ...s.unsold].map(getPlayer);
const mayTake = (s: AuctionState, id: string, p: Player) => canTake(p, lineupOf(s, id), ids(s).filter(x => x !== id).map(x => lineupOf(s, x)), pool(s));
/** Keeps the minimum price for every other open slot in reserve. */
export const maxBid = (s: AuctionState, id: string) => open(s, id) ? s.budgets[id]! - cfg().minBid * (open(s, id) - 1) : 0;
const minNext = (l: Lot) => l.high ? l.high + cfg().increments[0]! : cfg().minBid;

/** Enough of every position for six legal rosters plus spares, spread over the whole quality range. */
function buildLots(teams: number, extra: number, rng: ReturnType<typeof makeRng>): string[] {
  const n: Record<Pos, number> = { S: teams, OH: teams * 2, OPP: teams, MB: teams * 2, LI: 0 }, cycle: Pos[] = ['LI', 'OH', 'MB', 'LI', 'S', 'OPP', 'LI', 'MB'];
  for (let i = 0; i < teams + extra; i++) n[cycle[i % cycle.length]!]++;
  return rng.shuffle(POSITIONS.flatMap(pos => {
    const all = allPlayers().filter(p => p.pos === pos).sort((a, b) => roleValue(b) - roleValue(a)), k = Math.min(n[pos], all.length);
    return Array.from({ length: k }, (_, i) => rng.pick(all.slice(Math.floor(i * all.length / k), Math.floor((i + 1) * all.length / k))).id);
  }));
}
const norms = new Map<Pos, { mean: number; sd: number }>();
function norm(pos: Pos) {
  let n = norms.get(pos); if (n) return n; const v = allPlayers().filter(p => p.pos === pos).map(roleValue), mean = v.reduce((a, b) => a + b, 0) / v.length;
  norms.set(pos, n = { mean, sd: Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) || 1 }); return n;
}
/** What a rival would pay: its money per open slot, scaled by quality, scarcity and taste. Never shown to the client. */
export function valuation(s: AuctionState, id: string, p: Player, seed: string): number {
  const mine = lineupOf(s, id), slot = openSlot(mine, p.pos); if (!slot || !mayTake(s, id, p)) return 0;
  const trait = s.traits[id]!, coachId = s.rivals.find(r => r.id === id)!.coachId, rng = makeRng(`${seed}:value:${s.idx}:${id}`), { mean, sd } = norm(p.pos);
  const chem = fitValue(p, mine, coachId, trait === 'chemistry' ? 3 : 1) - roleValue(p), z = (roleValue(p) - mean + Math.min(12, chem) * .5) / sd;
  let v = s.budgets[id]! / open(s, id) * Math.exp(.55 * Math.max(-2, Math.min(2, z)));
  const left = pool(s).filter(x => x.pos === p.pos).length, want = ids(s).filter(t => { const x = openSlot(lineupOf(s, t), p.pos); return x && x !== 'SUB'; }).length;
  v *= 1 + .35 * Math.min(1, want / Math.max(1, left));
  if (slot === 'SUB') v *= p.pos === 'LI' ? .75 : .45;
  const progress = s.idx / s.lots.length, k = baseSkills(p);
  if (trait === 'star') v *= z > .7 ? 1.5 : .8;
  if (trait === 'bargain') v *= .72 + .7 * progress;
  if (trait === 'chemistry') v *= chem > 4 ? 1.25 : .92;
  if (trait === 'defence') v *= p.pos === 'LI' || (p.pos === 'MB' && k.block >= 68) || (p.pos === 'OH' && (k.receive + k.dig) / 2 >= 68) ? 1.35 : p.pos === 'OPP' ? .75 : .92;
  if (trait === 'tactician') v *= .9 + .5 * Math.min(1, (want - 1) / Math.max(1, left));
  if (open(s, id) === 1) v = Math.max(v, maxBid(s, id) * (z > 0 ? .9 : .5)); // nothing left to save for
  if (open(s, id) > 2) v = Math.min(v, s.budgets[id]! * .5); // even the star chaser keeps something back
  return Math.min(maxBid(s, id), Math.floor(v * rng.range(.88, 1.12) / 5) * 5);
}
const canUserBid = (s: AuctionState) => { const l = s.lot!; return l.highTeamId !== USER && !l.passed && maxBid(s, USER) >= minNext(l) && mayTake(s, USER, getPlayer(l.playerId)); };

/** Runs lots until the user has a decision to make or the auction is over. */
function advance(s: AuctionState, ctx: Ctx, log: Log) {
  const rng = rngFor(s, ctx, 'bidding');
  for (;;) {
    if (!s.lot) {
      if (s.idx >= s.lots.length || s.rivals.every(r => r.lineup.length === 7)) return close(s, ctx);
      s.lot = { playerId: s.lots[s.idx]!, high: 0, highTeamId: null, passed: false, deadline: 0, history: [] };
    }
    const l = s.lot, p = getPlayer(l.playerId), worth = s.rivals.map(r => ({ id: r.id, v: valuation(s, r.id, p, ctx.seed) }));
    for (;;) {
      const next = minNext(l), keen = worth.filter(w => w.id !== l.highTeamId && w.v >= next); if (!keen.length) break;
      const w = rng.pick(keen), room = w.v - l.high, [a, b, c] = cfg().increments as [number, number, number];
      bid(s, w.id, l.high ? l.high + (room > 160 ? c : room > 60 ? b : a) : Math.max(next, Math.min(w.v, Math.floor(w.v * .4 / 10) * 10)), log);
    }
    // the last automatic bid is exactly the user's amount, even when that is less than a full step
    if (l.limit && l.highTeamId !== USER && l.limit > l.high) { bid(s, USER, Math.min(l.limit, minNext(l)), log, true); continue; }
    const auto = l.limit !== undefined; delete l.limit;
    if (canUserBid(s)) { l.deadline = ctx.now + (cfg().timerSeconds + (auto ? PLAYBACK : 0)) * 1000; return; }
    if (l.highTeamId) { sign(s, l.highTeamId, p, l.high); log.push({ teamId: l.highTeamId, kind: 'sold', amount: l.high, playerId: p.id }); }
    else { s.unsold.push(p.id); log.push({ teamId: '', kind: 'unsold', playerId: p.id }); }
    s.idx++; s.lot = undefined;
  }
}
/** Same checks for everybody: a whole number, high enough, and never more than still fills the roster. */
function bid(s: AuctionState, teamId: string, amount: number, log: Log, last = false) {
  const l = s.lot!; need(Number.isInteger(amount), 'Bids are whole numbers'); need(last ? amount > l.high : amount >= minNext(l), `The next bid must be at least ${minNext(l)}`);
  need(amount <= maxBid(s, teamId), `You may bid at most ${maxBid(s, teamId)} and still fill your roster`); l.high = amount; l.highTeamId = teamId; l.history.push({ teamId, amount }); log.push({ teamId, kind: 'bid', amount, playerId: l.playerId }); }
function sign(s: AuctionState, id: string, p: Player, price: number) {
  const r = s.rivals.find(x => x.id === id); signPlayer(r ?? s, r?.built ?? s.steps, p, price); s.budgets[id]! -= price; s.sold.push({ playerId: p.id, teamId: id, price });
}
/** No lots left to fight over: the user signs free agents first, then the rivals fill up. */
function close(s: AuctionState, ctx: Ctx) {
  s.unsold.push(...s.lots.slice(s.idx)); s.idx = s.lots.length; s.lot = undefined;
  if (s.lineup.length < 7) { s.step = 'freeAgents'; return; }
  const rng = rngFor(s, ctx, 'fill');
  for (const r of s.rivals) while (r.lineup.length < 7) signFree(s, r.id, pickPlayer(s.unsold.map(getPlayer), r.lineup, ids(s).filter(x => x !== r.id).map(x => lineupOf(s, x)), r.coachId, rng));
  s.rivals = s.rivals.map(r => closeRival(r, rng));
  toLineup(s, ctx);
}
function signFree(s: AuctionState, id: string, p: Player) {
  need(s.unsold.includes(p.id), 'That player is not a free agent'); need(mayTake(s, id, p), 'You cannot sign that player: no open slot, or a rival would be left short');
  sign(s, id, p, cfg().minBid); s.unsold = s.unsold.filter(x => x !== p.id); }

export const auction: Mode<AuctionState> = {
  init(ctx) {
    return { ...base('auction', 'coach'), teamName: ctx.userName, coachPool: makeRng(ctx.seed + ':deal').shuffle(allCoaches()).slice(0, DEAL).map(c => c.id), budgets: { [USER]: cfg().budget }, traits: {}, lots: [], idx: 0, sold: [], unsold: [] };
  },
  act(s, a, ctx) {
    if (s.step === 'coach') {
      if (a.type !== 'coach') return wrongStep(s);
      need(s.coachPool.includes(a.coachId), 'Choose one of the three coaches you were dealt'); signCoach(s, a.coachId);
      const rng = rngFor(s, ctx, 'rivals'), traits = rng.shuffle(Object.keys(TRAITS) as Trait[]);
      // each rival is dealt three free coaches and picks one, as the user was
      for (let i = 0; i < cfg().rivals; i++) {
        const id = `r${i + 1}`, used = [s.coachId, ...s.rivals.map(r => r.coachId)], trait = traits[i % traits.length]!, c = pickCoach(rng.shuffle(allCoaches().filter(x => !used.includes(x.id))).slice(0, DEAL), trait);
        s.budgets[id] = cfg().budget; s.traits[id] = trait; s.rivals.push({ id, name: db.schools.get(c.schoolId)!.name, schoolId: c.schoolId, coachId: c.id, lineup: [], built: [{ kind: 'coach', id: c.id }] });
      }
      s.lots = buildLots(cfg().rivals + 1, cfg().extraLots, rng); s.step = 'auction'; const log: Log = []; advance(s, ctx, log); return { log };
    }
    if (s.step === 'auction') {
      if (a.type !== 'bid' && a.type !== 'limit' && a.type !== 'pass') return wrongStep(s);
      const l = s.lot!, log: Log = [], late = ctx.now > l.deadline + cfg().graceSeconds * 1000;
      if (a.type === 'bid' && !late) {
        bid(s, USER, a.amount, log);
      } else if (a.type === 'limit' && !late) {
        need(Number.isInteger(a.amount) && a.amount >= minNext(l) && a.amount <= maxBid(s, USER), `Enter a whole number from ${minNext(l)} to ${maxBid(s, USER)}`); l.limit = a.amount; bid(s, USER, minNext(l), log);
      } else { l.passed = true; log.push({ teamId: USER, kind: 'pass', playerId: l.playerId }); }
      advance(s, ctx, log); return { log };
    }
    if (s.step === 'freeAgents') {
      if (a.type !== 'sign') return wrongStep(s);
      const p = getPlayer(a.playerId); signFree(s, USER, p); if (s.lineup.length === 7) close(s, ctx); return { log: [{ teamId: USER, kind: 'sold', amount: cfg().minBid, playerId: p.id }] };
    }
    return sharedAct(s, a, ctx, { enter: (st, user, c) => createTournament('auction6', bySeed([user, ...st.rivals.map(asTeam)]), USER, c.seed + ':cup') });
  },
  view(s): AuctionView {
    const l = s.lot, upcoming = { S: 0, OH: 0, OPP: 0, MB: 0, LI: 0 }; for (const id of s.lots.slice(s.idx + 1)) upcoming[getPlayer(id).pos]++;
    return { kind: 'auction', ...squadView(s), coachPool: s.coachPool, budget: s.budgets[USER]!, userTeamId: USER, maxBid: maxBid(s, USER),
      rivals: s.rivals.map(r => ({ ...rivalView(r), budget: s.budgets[r.id]!, personality: TRAITS[s.traits[r.id]!][0], personalityNote: TRAITS[s.traits[r.id]!][1] })),
      lot: l && { index: s.idx + 1, total: s.lots.length, playerId: l.playerId, high: l.high, highTeamId: l.highTeamId, minNext: minNext(l), canBid: canUserBid(s), deadline: new Date(l.deadline).toISOString(), history: l.history },
      upcoming, sold: s.sold, unsold: s.unsold, freeAgents: s.step === 'freeAgents' ? s.unsold.filter(id => mayTake(s, USER, getPlayer(id))) : [] };
  },
};
