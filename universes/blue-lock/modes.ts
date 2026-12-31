/** The five Blue Lock modes as pure rules: state plus action gives a new state. Rivals build under exactly the user's rules. */
import { validBody, type Body } from '../../shared/body.ts';
import { makeRng, type Rng } from '../../shared/rng.ts';
import type { Match } from './engine.ts';
import { fixtureOf, inPlayoffs, makeCup, PLACE, playRound, type Cup, type Stage } from './cup.ts';
import { ATTRS, bestFive, bestFormation, bestTactic, BY_ID, COLORS, FORMATIONS, GROUPS, NATIONS, overall, PLAYERS, POS_NAME, POSITIONS, rate, slotsOf, TACTICS, WEIGHTS, worth, type Attr, type Formation, type Player, type Pos, type Side, type TacticId } from './rules.ts';

export const MODES = ['draft', 'auction', 'spin', 'create', 'dream'] as const;
export type ModeId = typeof MODES[number];
export const CFG = { teams: 8, auction: { rivals: 5, budget: 100, step: 2 }, create: { rerolls: 2, offers: 3 }, dream: { deal: 4, rerolls: 3 }, points: { win: 5, champion: 100, runnerUp: 60, semi: 35, groups: 10, league: 10 } as Record<string, number> };
export const DREAM_SLOTS: Pos[] = ['FWD', 'FWD', 'MID', 'DEF', 'DEF'];
/** Made-up clubs for the computer teams. */
const CLUBS: [string, string][] = [['Harbor City', '#22B8CF'], ['Red Kites', '#E5484D'], ['Iron Vale', '#A3ADBD'], ['North Star', '#F5B83D'], ['Greenfield Nine', '#30A46C'], ['Violet Union', '#A875F0'], ['Sundown SC', '#F97316'], ['Coral Bay', '#FF8FA3'], ['Silver Coast', '#DDE5EE']];
export const USER = 'user';
export interface Entry { id: string; name: string; color: string; ids: string[]; money?: number; prices?: Record<string, number>; formation?: Formation; tactic?: TacticId; group?: string; hero?: Player }
export type Step = 'setup' | 'draft' | 'auction' | 'sign' | 'pull' | 'wheel' | 'hero' | 'take' | 'offer' | 'pick' | 'lineup' | 'cup' | 'done';
export interface Result { place: string; label: string; points: number; breakdown: { label: string; points: number }[] }
export interface State {
  mode: ModeId; step: Step; n: number; me: Entry; rivals: Entry[];
  /** draft: who picks, in snake order */ order?: string[]; picks?: { n: number; team: string; id: string }[];
  lots?: string[]; lot?: { id: string; price: number; leader?: string }; sold?: { id: string; team: string | null; price: number }[]; log?: { team: string; amount: number }[];
  /** auction: what the latest action did, for the page to play back. No team: the lot is still open. */ last?: { id: string; calls: { team: string; amount: number }[]; team?: string | null; price?: number };
  pulled?: { group: string; reel: string[] }; wheel?: string[]; landed?: string;
  hero?: { name: string; nationality: string; pos: Pos; body?: Body; taken: { attr: Attr; from: string; value: number }[] }; from?: string; rerolls?: number; offers?: string[];
  deal?: string[]; seen?: string[];
  cup?: Cup; matchIds: string[]; wins: number; result?: Result;
}
export type Action =
  | { type: 'setup'; name: string; color: string } | { type: 'pick'; id: string } | { type: 'bid' } | { type: 'limit'; amount: number } | { type: 'pass' } | { type: 'sign'; id: string } | { type: 'pull' } | { type: 'spin' } | { type: 'reroll' }
  | { type: 'hero'; name: string; nationality: string; pos: Pos; cm?: number; kg?: number } | { type: 'take'; attr: Attr } | { type: 'offer'; group: string }
  | { type: 'team'; ids: string[]; formation: Formation; tactic: TacticId } | { type: 'play' } | { type: 'skip'; to: 'playoffs' | 'end' } | { type: 'abandon' };
export interface Played { id: string; stage: string; side: 0 | 1; match: Match }
export interface Out { state: State; played: Played[] }
export class RuleError extends Error {}
function need(ok: unknown, m: string): asserts ok { if (!ok) throw new RuleError(m); }
export interface Ctx { seed: string; runId: string; ranked: boolean }

export const playerIn = (s: Pick<State, 'me' | 'rivals'>, id: string): Player | undefined => BY_ID.get(id) ?? [s.me, ...s.rivals].find(e => e.hero?.id === id)?.hero;
const team = (s: Pick<State, 'me' | 'rivals'>, e: Entry) => e.ids.map(id => playerIn(s, id)!);
const everyone = (s: State) => [s.me, ...s.rivals];
const free = (s: State) => { const gone = new Set(everyone(s).flatMap(e => e.ids)); return PLAYERS.filter(p => !gone.has(p.id)); };
export function sideOf(s: Pick<State, 'me' | 'rivals'>, e: Entry): Side { return { id: e.id, name: e.name, color: e.color, players: team(s, e), formation: e.formation!, tactic: e.tactic! }; }
const cleanName = (v: unknown, max: number) => { const n = typeof v === 'string' ? v.normalize('NFC').replace(/\s+/g, ' ').trim() : ''; need(n.length >= 2 && n.length <= max && /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .'&-]*$/u.test(n), `Use 2 to ${max} letters or digits for the name`); return n; };
const color = (v: unknown) => { need(COLORS.some(c => c[0] === v), 'Choose one of the jersey colors'); return v as string; };
/** A computer picks what helps its team most, with a mind of its own. */
const choose = (list: Player[], have: Player[], rng: Rng, luck = 2.2) => list.map(p => ({ p, v: worth(p, have) + (rng() - .5) * luck * 2 })).sort((a, b) => b.v - a.v)[0]!.p;
const at = (order: string[], n: number) => { const r = Math.floor(n / order.length), i = n % order.length; return order[r % 2 ? order.length - 1 - i : i]!; };
function settle(s: State, e: Entry, rng: Rng) { const b = bestFormation(team(s, e)); e.ids = b.players.map(p => p.id); e.formation = b.f; e.tactic = rng() < .7 ? bestTactic(b.players) : rng.pick(Object.keys(TACTICS)) as TacticId; }

export function init(mode: ModeId, c: Ctx): State {
  const rng = makeRng(c.seed + ':init'), n = mode === 'auction' ? CFG.auction.rivals : mode === 'create' ? 0 : CFG.teams - 1;
  const rivals = rng.shuffle(CLUBS).slice(0, n).map(([name, color], i): Entry => ({ id: `r${i + 1}`, name, color, ids: [] }));
  return { mode, step: mode === 'create' ? 'hero' : 'setup', n: 0, me: { id: USER, name: 'Your team', color: COLORS[0][0], ids: [] }, rivals, matchIds: [], wins: 0 };
}
export function reduce(state: State, a: Action, c: Ctx): Out {
  const s = structuredClone(state), played: Played[] = []; s.n++; need(s.step !== 'done', 'This run is finished');
  if (a.type === 'abandon') { s.step = 'done'; s.result = { place: 'abandoned', label: PLACE.abandoned!, points: 0, breakdown: [] }; return { state: s, played }; }
  act(s, a, c, makeRng(`${c.seed}:act:${s.n}`), played); return { state: s, played };
}
const never = (s: State): never => { throw new RuleError(`That is not possible in the ${s.step} step`); };
function toLineup(s: State, rng: Rng) { for (const r of s.rivals) settle(s, r, rng); const b = bestFormation(team(s, s.me)); s.me.ids = b.players.map(p => p.id); s.me.formation = b.f; s.me.tactic = 'balanced'; s.step = 'lineup'; }

function act(s: State, a: Action, c: Ctx, rng: Rng, played: Played[]) {
  switch (s.step) {
    case 'setup': {
      if (a.type !== 'setup') return never(s); const name = cleanName(a.name, 20); need(!s.rivals.some(r => r.name.toLowerCase() === name.toLowerCase()), 'A rival already has that name'); s.me.name = name; s.me.color = color(a.color); const clash = s.rivals.find(r => r.color === a.color); if (clash) clash.color = '#C9D3E0';
      if (s.mode === 'draft') { s.order = rng.shuffle(everyone(s).map(e => e.id)); s.picks = []; s.step = 'draft'; return draftOn(s, rng); }
      if (s.mode === 'auction') { s.lots = rng.shuffle(PLAYERS).map(p => p.id); s.sold = []; for (const e of everyone(s)) { e.money = CFG.auction.budget; e.prices = {}; } s.step = 'auction'; return nextLot(s); }
      if (s.mode === 'dream') { s.rerolls = CFG.dream.rerolls; s.step = 'pick'; return deal(s, rng); }
      s.step = 'pull'; return;
    }
    case 'draft': {
      if (a.type !== 'pick') return never(s); need(free(s).some(p => p.id === a.id), 'That player is already taken'); s.picks!.push({ n: s.picks!.length + 1, team: USER, id: a.id }); s.me.ids.push(a.id); return draftOn(s, rng);
    }
    case 'auction': return auction(s, a, c);
    case 'sign': {
      if (a.type !== 'sign') return never(s); need(free(s).some(p => p.id === a.id), 'That player is already taken'); s.me.ids.push(a.id); s.me.prices![a.id] = 1; s.me.money!--; if (s.me.ids.length === 5) toLineup(s, rng); return;
    }
    case 'pull': { // a club, then one of its free players
      if (a.type !== 'pull') return never(s); const open = GROUPS.filter(g => free(s).some(p => p.group === g.id)), g = rng.pick(open).id;
      s.pulled = { group: g, reel: [...Array.from({ length: 22 }, () => rng.pick(GROUPS).id), g] }; s.wheel = rng.shuffle(free(s).filter(p => p.group === g)).slice(0, 10).map(p => p.id); s.step = 'wheel'; return;
    }
    case 'wheel': {
      if (a.type !== 'spin') return never(s); s.landed = rng.pick(s.wheel!); s.me.ids.push(s.landed);
      for (const r of s.rivals) { const open = GROUPS.filter(g => free(s).some(p => p.group === g.id)), g = rng.pick(open); r.ids.push(rng.pick(free(s).filter(p => p.group === g.id)).id); }
      if (s.me.ids.length === 5) toLineup(s, rng); else s.step = 'pull'; return;
    }
    case 'hero': {
      if (a.type !== 'hero') return never(s); need(POSITIONS.includes(a.pos), 'Choose a position'); need([...NATIONS, 'Unconfirmed'].includes(a.nationality), 'Choose a nationality'); const name = cleanName(a.name, 24);
      const body = { cm: a.cm, kg: a.kg }, given = a.cm !== undefined || a.kg !== undefined; need(!given || validBody(body), 'Choose a height and a weight from the lists');
      s.hero = { name, nationality: a.nationality, pos: a.pos, ...(given ? { body: body as Body } : {}), taken: [] }; s.rerolls = CFG.create.rerolls; s.seen = []; s.from = heroSpin(s.seen, rng); s.step = 'take'; return;
    }
    case 'take': {
      if (a.type === 'reroll') { need(s.rerolls! > 0, 'No rerolls left'); s.rerolls!--; s.from = heroSpin(s.seen!, rng); return; }
      if (a.type !== 'take') return never(s); need(ATTRS.includes(a.attr) && !s.hero!.taken.some(t => t.attr === a.attr), 'You already have that attribute');
      s.hero!.taken.push({ attr: a.attr, from: s.from!, value: BY_ID.get(s.from!)!.attr[a.attr] }); if (s.hero!.taken.length < 6) { s.from = heroSpin(s.seen!, rng); return; }
      const hero = build(s.hero!, USER); s.me.hero = hero; const v = overall(hero), rank = GROUPS.map(g => ({ g: g.id, v: Math.abs(clubLevel(g.id) - v - 3) + rng() * 4 })).sort((x, y) => x.v - y.v);
      s.offers = rank.slice(0, CFG.create.offers).map(x => x.g); s.step = 'offer'; return;
    }
    case 'offer': {
      if (a.type !== 'offer') return never(s); need(s.offers!.includes(a.group), 'That club has not made an offer');
      for (const g of GROUPS) { const mine = g.id === a.group, id = `c-${g.id}`, hero = mine ? s.me.hero! : botHero(id, makeRng(`${c.seed}:hero:${g.id}`)), e: Entry = mine ? s.me : { id, name: g.name, color: g.color, ids: [] };
        hero.group = g.id; e.hero = hero; e.group = g.id; e.name = g.name; e.color = g.color; if (!mine) s.rivals.push(e); e.ids = bestFive(g.id, hero).map(p => p.id); }
      return toLineup(s, rng);
    }
    case 'pick': {
      if (a.type === 'reroll') { need(s.rerolls! > 0, 'No rerolls left'); s.rerolls!--; return deal(s, rng); }
      if (a.type !== 'pick') return never(s); need(s.deal!.includes(a.id), 'That player is not in this deal'); s.me.ids.push(a.id); s.seen = [];
      const slot = DREAM_SLOTS[s.me.ids.length - 1]!; for (const r of s.rivals) dreamPick(s, r, slot, rng);
      if (s.me.ids.length === 5) { s.deal = []; return toLineup(s, rng); } return deal(s, rng);
    }
    case 'lineup': { if (a.type !== 'team') return never(s); setTeam(s, a); s.cup = makeCup(everyone(s).map(e => sideOf(s, e)), c.seed); s.step = 'cup'; return; }
    case 'cup': {
      if (a.type === 'team') { setTeam(s, a); const i = s.cup!.teams.findIndex(t => t.id === USER); s.cup!.teams[i] = sideOf(s, s.me); return; }
      if (a.type === 'play') { played.push(playOne(s, c)); return; }
      if (a.type !== 'skip') return never(s); need(a.to === 'end' || a.to === 'playoffs', 'Skip to where?'); need(a.to === 'end' || !inPlayoffs(s.cup!), 'The playoffs have already started');
      while (!s.result && !(a.to === 'playoffs' && inPlayoffs(s.cup!))) played.push(playOne(s, c)); return;
    }
  }
}
function setTeam(s: State, a: Extract<Action, { type: 'team' }>) {
  need(Object.hasOwn(FORMATIONS, a.formation), 'Unknown formation'); need(Object.hasOwn(TACTICS, a.tactic), 'Unknown tactic'); need(Array.isArray(a.ids) && a.ids.length === 5 && new Set(a.ids).size === 5 && a.ids.every(id => s.me.ids.includes(id)), 'Place each of your five players once');
  s.me.ids = [...a.ids]; s.me.formation = a.formation; s.me.tactic = a.tactic;
}
function playOne(s: State, c: Ctx): Played {
  const cup = s.cup!, stage: Stage = cup.stage; for (let i = 0; !fixtureOf(cup, USER); i++) { if (i > 9 || cup.done) throw new Error('No fixture for the user'); playRound(cup, c.seed, USER); } // a round off in a league of seven
  const { match, fix } = playRound(cup, c.seed, USER); if (!match || !fix) throw new Error('No match'); const id = `${c.runId}-${s.matchIds.length + 1}`; fix.matchId = id; s.matchIds.push(id); if (fix.win === USER) s.wins++;
  while (!cup.done && !(USER in cup.places) && !fixtureOf(cup, USER)) playRound(cup, c.seed, USER); while (!cup.done && USER in cup.places) playRound(cup, c.seed, USER);
  if (cup.done) { const place = cup.places[USER]!, label = PLACE[place]!, breakdown = c.ranked ? [{ label: `Wins (${s.wins})`, points: s.wins * CFG.points.win! }, { label, points: CFG.points[place]! }] : []; s.step = 'done'; s.result = { place, label, points: breakdown.reduce((n, x) => n + x.points, 0), breakdown }; }
  return { id, stage, side: fix.a === USER ? 0 : 1, match };
}

/* ---------- draft ---------- */
function draftOn(s: State, rng: Rng) {
  const total = s.order!.length * 5; while (s.picks!.length < total && at(s.order!, s.picks!.length) !== USER) { const e = s.rivals.find(r => r.id === at(s.order!, s.picks!.length))!, p = choose(free(s), team(s, e), rng); e.ids.push(p.id); s.picks!.push({ n: s.picks!.length + 1, team: e.id, id: p.id }); }
  if (s.picks!.length === total) toLineup(s, rng);
}
/* ---------- auction ---------- */
/** The most a rival pays. It keeps one credit for each place it still has to fill. */
function limit(s: State, e: Entry, p: Player, c: Ctx) {
  if (e.ids.length >= 5) return 0; const left = 5 - e.ids.length, cap = e.money! - (left - 1), rng = makeRng(`${c.seed}:mind:${e.id}:${p.id}:${s.sold!.length}`), v = worth(p, team(s, e));
  return Math.max(1, Math.min(cap, Math.round((e.money! / left) * Math.exp((v - 87) / 4.2) * rng.range(.85, 1.35))));
}
function nextLot(s: State) {
  s.log = []; 
  if (s.rivals.every(r => r.ids.length === 5)) { delete s.lot; s.step = 'sign'; return; }
  const id = s.lots!.shift()!; s.lot = { id, price: 0 };
}
function auction(s: State, a: Action, c: Ctx) {
  const lot = s.lot!, p = BY_ID.get(lot.id)!, rivals = () => s.rivals.map(e => ({ e, m: limit(s, e, p, c) })).filter(x => x.m > 0).sort((x, y) => y.m - x.m);
  const last: NonNullable<State['last']> = s.last = { id: lot.id, calls: [] }, call = (team: string, amount: number) => { lot.price = amount; lot.leader = team; s.log!.push({ team, amount }); last.calls.push({ team, amount }); };
  const sell = (e: Entry | undefined, price: number) => { last.team = e?.id ?? null; last.price = price; s.sold!.push({ id: p.id, team: e?.id ?? null, price }); if (e) { e.ids.push(p.id); e.money! -= price; e.prices![p.id] = price; } else s.lots!.push(p.id); };
  if (a.type === 'bid' || a.type === 'limit') { // a limit bids for the user in the usual steps, and last with exactly that amount
    const step = CFG.auction.step, next = lot.price ? lot.price + step : 1, most = s.me.money! - (4 - s.me.ids.length); need(next <= most, 'Keep one credit for each place you still have to fill'); need(lot.leader !== USER, 'You already lead');
    const max = a.type === 'bid' ? next : a.amount; need(Number.isInteger(max) && max >= next && max <= most, `Enter a whole number from ${next} to ${most}`); const top = rivals()[0];
    for (;;) {
      const price = Math.min(max, lot.price ? lot.price + step : 1); if (price <= lot.price) return; call(USER, price);
      if (!top || top.m < price + step) break; call(top.e.id, price + step);
    }
    sell(s.me, lot.price);
  } else if (a.type === 'pass') {
    const r = rivals(), top = lot.leader ? s.rivals.find(e => e.id === lot.leader) : r[0]?.e; if (!top) sell(undefined, 0); else { const other = r.find(x => x.e !== top)?.m ?? 0, own = r.find(x => x.e === top)?.m ?? lot.price; sell(top, Math.max(lot.price, 1, Math.min(own, other ? other + 1 : 1))); }
  } else return never(s);
  if (s.me.ids.length === 5) { const rng = makeRng(`${c.seed}:end:${s.n}`); s.lots = rng.shuffle(s.lots!); finishAuction(s, c); return toLineup(s, rng); }
  nextLot(s);
}
/** Once the user is full the others bid on among themselves until every team has five. */
function finishAuction(s: State, c: Ctx) {
  for (let i = 0; s.rivals.some(r => r.ids.length < 5) && i < 400; i++) { const id = s.lots!.shift(); if (!id) break; const p = BY_ID.get(id)!, r = s.rivals.map(e => ({ e, m: limit(s, e, p, c) })).filter(x => x.m > 0).sort((x, y) => y.m - x.m); const top = r[0]!; const price = Math.max(1, Math.min(top.m, (r[1]?.m ?? 0) + 1)); top.e.ids.push(id); top.e.money! -= price; top.e.prices![id] = price; s.sold!.push({ id, team: top.e.id, price }); }
}
/* ---------- dream ---------- */
/** Four players for this place, two of them at home in it whenever possible. */
function dealt(list: Player[], slot: Pos, rng: Rng) { const home = rng.shuffle(list.filter(p => p.pos === slot)), rest = rng.shuffle(list.filter(p => p.pos !== slot && p.also.includes(slot))); return rng.shuffle([...home.slice(0, 3), ...rest, ...home.slice(3), ...rng.shuffle(list.filter(p => p.pos !== slot && !p.also.includes(slot)))].slice(0, CFG.dream.deal)); }
function deal(s: State, rng: Rng) { const list = free(s).filter(p => !s.seen?.includes(p.id)); s.deal = dealt(list, DREAM_SLOTS[s.me.ids.length]!, rng).map(p => p.id); s.seen = [...s.seen ?? [], ...s.deal]; }
function dreamPick(s: State, r: Entry, slot: Pos, rng: Rng) { const have = team(s, r); let d = dealt(free(s), slot, rng), p = choose(d, have, rng, .8); r.money ??= CFG.dream.rerolls; while (r.money > 0 && worth(p, have) < 85) { r.money--; d = dealt(free(s), slot, rng); p = choose(d, have, rng, .8); } r.ids.push(p.id); }
/* ---------- create ---------- */
function heroSpin(seen: string[], rng: Rng) { const id = rng.pick(PLAYERS.filter(p => !seen.includes(p.id))).id; seen.push(id); return id; }
export function build(h: NonNullable<State['hero']>, id: string): Player {
  const attr = Object.fromEntries(ATTRS.map(k => [k, h.taken.find(t => t.attr === k)?.value ?? 60])) as Record<Attr, number>, src = h.taken.map(t => BY_ID.get(t.from)!), best = [...h.taken].sort((a, b) => b.value - a.value)[0], traits = best ? BY_ID.get(best.from)!.traits.slice(0, 1) : [];
  return { id: `hero-${id}`, name: h.name, short: h.name.split(' ')[0]!.slice(0, 12), nationality: h.nationality === 'Unconfirmed' ? null : h.nationality, group: '', number: 0, pos: h.pos, also: [], attr, estimated: [], traits, weapon: src[0]?.weapon ?? 'shot', style: `Built from ${src.map(p => p.short).join(', ')}.`, custom: true, ...(h.body ? { body: h.body } : {}) };
}
/** The computer's own player: the same six spins and two rerolls, taking the most useful attribute each time. */
function botHero(id: string, rng: Rng): Player {
  const pos = rng.pick(POSITIONS), h: NonNullable<State['hero']> = { name: '', nationality: rng.pick(NATIONS.filter(n => n !== 'Unconfirmed')), pos, taken: [] }, seen: string[] = []; let re = CFG.create.rerolls;
  const good = (p: Player) => ATTRS.filter(k => !h.taken.some(t => t.attr === k)).map(k => ({ k, v: (p.attr[k] - 80) * Math.max(...WEIGHTS[pos].map(w => w[k])) })).sort((a, b) => b.v - a.v)[0]!;
  while (h.taken.length < 6) { let from = heroSpin(seen, rng); if (re && good(BY_ID.get(from)!).v < .3) { re--; from = heroSpin(seen, rng); } const k = good(BY_ID.get(from)!).k; h.taken.push({ attr: k, from, value: BY_ID.get(from)!.attr[k] }); }
  h.name = `New ${POS_NAME[pos]}`; return build(h, id);
}
const clubLevel = (g: string) => rate({ players: bestFive(g), formation: '2-1-2' }).overall;
export const slotNames = (f: Formation) => slotsOf(f).map(p => POS_NAME[p]);

/* ---------- view ---------- */
/** What the browser may know: everything on the table, never the seed or what a rival is ready to pay. */
export interface View extends Omit<State, 'seen' | 'lots'> { left?: number; pool?: string[] }
export function view(s: State): View { const { seen: _, lots, ...v } = s; return { ...v, ...(lots ? { left: lots.length } : {}), ...(s.step === 'draft' || s.step === 'sign' ? { pool: free(s).map(p => p.id) } : {}) }; }
export { at as teamAt };
