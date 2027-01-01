/** The five Blue Lock modes as pure rules: state plus action gives a new state. Rivals build under exactly the user's rules. */
import { bodyOf } from './body.ts';
import { BODY_KEYS, isBody, type Body, type BodyKey } from '../../shared/body.ts';
import { makeRng, type Rng } from '../../shared/rng.ts';
import { mark, picks, replace, shown, type Place } from '../../shared/board.ts';
import type { Match } from './engine.ts';
import { fixtureOf, inPlayoffs, makeCup, PLACE, playRound, type Cup, type Stage } from './cup.ts';
import { arrange, ATTRS, bestFormation, bestTactic, BY_ID, COLORS, FORMATIONS, GROUP, GROUPS, NATIONS, overall, PLAYERS, POS_NAME, POSITIONS, rate, slotsOf, TACTICS, WEIGHTS, worth, type Attr, type Formation, type Player, type Pos, type Side, type TacticId } from './rules.ts';

export const MODES = ['draft', 'auction', 'spin', 'create', 'dream'] as const;
export type ModeId = typeof MODES[number];
export const CFG = { teams: 8, auction: { rivals: 5, budget: 100, step: 2 }, create: { rerolls: 2, offers: 3 }, dream: { deal: 4, rerolls: 3 }, points: { win: 5, champion: 100, runnerUp: 60, semi: 35, groups: 10, league: 10 } as Record<string, number> };
export const DREAM_SLOTS: Pos[] = ['FWD', 'FWD', 'MID', 'DEF', 'DEF'];
/** Made-up clubs for the computer teams. */
export const CLUBS: [string, string][] = [['Harbor City', '#22B8CF'], ['Red Kites', '#E5484D'], ['Iron Vale', '#A3ADBD'], ['North Star', '#F5B83D'], ['Greenfield Nine', '#30A46C'], ['Violet Union', '#A875F0'], ['Sundown SC', '#F97316'], ['Coral Bay', '#FF8FA3'], ['Silver Coast', '#DDE5EE']];
export const USER = 'user';
/** What one spin of Create can give: an attribute, the height or the weight. */
export type Take = Attr | BodyKey;
export interface Entry { id: string; name: string; color: string; ids: string[]; money?: number; prices?: Record<string, number>; formation?: Formation; tactic?: TacticId; group?: string; hero?: Player }
export type Step = 'setup' | 'draft' | 'auction' | 'sign' | 'pull' | 'wheel' | 'hero' | 'body' | 'take' | 'offer' | 'pick' | 'lineup' | 'cup' | 'done';
export interface Result { place: string; label: string; points: number; breakdown: { label: string; points: number }[] }
export interface State {
  mode: ModeId; step: Step; n: number; me: Entry; rivals: Entry[];
  /** draft: who picks, in snake order */ order?: string[]; picks?: { n: number; team: string; id: string }[];
  lots?: string[]; lot?: { id: string; price: number; leader?: string }; sold?: { id: string; team: string | null; price: number }[]; log?: { team: string; amount: number }[];
  /** auction: what the latest action did, for the page to play back. No team: the lot is still open. */ last?: { id: string; calls: { team: string; amount: number }[]; team?: string | null; price?: number };
  pulled?: { group: string; reel: string[] }; wheel?: string[]; landed?: string;
  hero?: { name: string; nationality: string; pos: Pos; /** only in runs from when one spin gave both */ body?: Body; /** the strip shown while spinning, `from` last */ reel?: string[]; taken: { attr: Take; from: string; value: number }[] }; from?: string; rerolls?: number; offers?: string[]; /** Create: the four random team-mates that come with each offer */ squads?: Record<string, string[]>;
  /** Dream Team: every place with its options and the choices so far */ board?: Place<Pos>[]; /** Dream Team before the board: the options for one place */ deal?: string[]; seen?: string[];
  cup?: Cup; matchIds: string[]; wins: number; result?: Result;
}
export type Action =
  | { type: 'setup'; name: string; color: string } | { type: 'pick'; id: string } | { type: 'bid' } | { type: 'limit'; amount: number } | { type: 'pass' } | { type: 'sign'; id: string } | { type: 'pull' } | { type: 'spin' } | { type: 'reroll'; /** Dream Team: the one player to swap */ id?: string } | { type: 'confirm' }
  | { type: 'hero'; name: string; nationality: string; pos: Pos } | { type: 'take'; attr: Take } | { type: 'offer'; group: string }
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
export const choose = (list: Player[], have: Player[], rng: Rng, luck = 2.2) => list.map(p => ({ p, v: worth(p, have) + (rng() - .5) * luck * 2 })).sort((a, b) => b.v - a.v)[0]!.p;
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
      if (s.mode === 'dream') { s.rerolls = CFG.dream.rerolls; s.step = 'pick'; s.board = dealBoard(new Set(), rng); s.seen = shown(s.board); return; }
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
      s.hero = { name, nationality: a.nationality, pos: a.pos, taken: [] }; s.rerolls = CFG.create.rerolls; s.seen = []; spinHero(s, rng); s.step = 'take'; return;
    }
    case 'body': { // runs from when height and weight had a spin of their own
      if (a.type !== 'spin' && a.type !== 'confirm') return never(s); s.rerolls = CFG.create.rerolls; s.seen = []; spinHero(s, rng); s.step = 'take'; return;
    }
    case 'take': {
      if (a.type === 'reroll') { need(s.rerolls! > 0, 'No rerolls left'); s.rerolls!--; spinHero(s, rng); return; }
      if (a.type !== 'take') return never(s); need(openTakes(s.hero!).includes(a.attr), 'You already have that'); const value = valueOf(s.from!, a.attr); need(value !== undefined, 'His height is not listed, so neither is his weight');
      s.hero!.taken.push({ attr: a.attr, from: s.from!, value }); if (openTakes(s.hero!).length) { spinHero(s, rng); return; }
      delete s.hero!.reel;
      s.me.hero = build(s.hero!, USER); s.offers = rng.shuffle(GROUPS).slice(0, CFG.create.offers).map(g => g.id); s.squads = makeSquads(s.me.hero, s.offers, rng); s.step = 'offer'; return;
    }
    case 'offer': {
      if (a.type !== 'offer') return never(s); need(s.offers!.includes(a.group), 'That club has not made an offer');
      const four = squadsOf(s)![a.group]!, others = GROUPS.filter(g => g.id !== a.group), heroes = others.map(g => botHero(`c-${g.id}`, makeRng(`${c.seed}:hero:${g.id}`))), dealt = mixedFours(heroes, PLAYERS.filter(p => !four.includes(p.id)), rng);
      const join = (e: Entry, g: typeof GROUPS[number], hero: Player, ids: string[]) => { hero.group = g.id; Object.assign(e, { hero, group: g.id, name: g.name, color: g.color }); e.ids = (arrange([hero, ...ids.map(id => BY_ID.get(id)!)], '2-1-2') as Player[]).map(p => p.id); return e; };
      join(s.me, GROUP.get(a.group)!, s.me.hero!, four); s.rivals = others.map((g, i) => join({ id: `c-${g.id}`, name: '', color: '', ids: [] }, g, heroes[i]!, dealt[i]!.map(p => p.id)));
      return toLineup(s, rng);
    }
    case 'pick': {
      const board = s.board = boardOf(s)!; delete s.deal; s.me.ids = [];
      if (a.type === 'pick') { need(mark(board, a.id), 'That player is not on your board'); return; }
      if (a.type === 'reroll') {
        need(s.rerolls! > 0, 'No rerolls left'); const place = board.find(p => p.ids.includes(a.id!)); need(place, 'Choose one player on your board to reroll');
        const next = another(place.slot, new Set([...s.seen ?? [], ...shown(board), ...s.rivals.flatMap(r => r.ids)]), rng); need(next, 'Nobody else is left for that place'); s.rerolls!--; s.seen = [...s.seen ?? [], next]; replace(board, a.id!, next); return;
      }
      if (a.type !== 'confirm') return never(s); need(board.every(p => p.pick), 'Choose one player for every place');
      s.me.ids = board.map(p => p.pick!); delete s.board; DREAM_SLOTS.forEach((slot, i) => { for (const r of i % 2 ? [...s.rivals].reverse() : s.rivals) if (r.ids.length === i) dreamPick(s, r, slot, rng); }); return toLineup(s, rng);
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
const able = (p: Player, slot: Pos) => p.pos === slot || p.also.includes(slot);
/** Four players for this place, three of them at home in it whenever possible. */
function dealt(list: Player[], slot: Pos, rng: Rng) { const home = rng.shuffle(list.filter(p => p.pos === slot)), rest = rng.shuffle(list.filter(p => p.pos !== slot && p.also.includes(slot))); return rng.shuffle([...home.slice(0, 3), ...rest, ...home.slice(3), ...rng.shuffle(list.filter(p => !able(p, slot)))].slice(0, CFG.dream.deal)); }
/** Options for every place. Nobody in `gone` is on the board, and nobody is on it twice. Online matches deal with it too. */
export function dealBoard(gone: Set<string>, rng: Rng, slots: readonly Pos[] = DREAM_SLOTS): Place<Pos>[] { return slots.map(slot => { const ids = dealt(PLAYERS.filter(p => !gone.has(p.id)), slot, rng).map(p => p.id); for (const id of ids) gone.add(id); return { slot, ids }; }); }
/** Somebody new for a place, at home in it while anybody is. */
export function another(slot: string, gone: Set<string>, rng: Rng): string | undefined { const list = PLAYERS.filter(p => !gone.has(p.id)), home = list.filter(p => able(p, slot as Pos)); return home.length ? rng.pick(home).id : list.length ? rng.pick(list).id : undefined; }
/** The board. Runs from before it existed get one that keeps the players already chosen, the same one every time it is looked at. */
export function boardOf(s: State): Place<Pos>[] | undefined {
  if (s.board || s.step !== 'pick') return s.board; const have = s.me.ids, n = have.length, gone = new Set([...everyone(s).flatMap(e => e.ids), ...s.deal ?? []]), rng = makeRng('board:' + have.join() + ':' + s.deal?.join());
  return DREAM_SLOTS.map((slot, i) => i < n ? { slot, ids: [have[i]!], pick: have[i]! } : i === n && s.deal?.length ? { slot, ids: s.deal } : dealBoard(gone, rng, [slot])[0]!);
}
/** A rival's turn at one place under the same rules: four options, and three single rerolls for the whole team. */
function dreamPick(s: State, r: Entry, slot: Pos, rng: Rng) {
  const have = team(s, r), d = dealt(free(s), slot, rng), seen = new Set([...everyone(s).flatMap(e => e.ids), ...d.map(p => p.id)]); r.money ??= CFG.dream.rerolls;
  while (r.money > 0 && Math.max(...d.map(p => worth(p, have))) < 85) { const next = another(slot, seen, rng); if (!next) break; r.money--; seen.add(next); const low = d.reduce((a, b) => worth(a, have) <= worth(b, have) ? a : b); d[d.indexOf(low)] = BY_ID.get(next)!; }
  r.ids.push(choose(d, have, rng, .8).id);
}
/* ---------- create ---------- */
/** Each of the eight once: six attributes, height and weight. */
export const openTakes = (h: Pick<NonNullable<State['hero']>, 'taken' | 'body'>): Take[] => [...ATTRS, ...(h.body ? [] : BODY_KEYS)].filter(k => !h.taken.some(t => t.attr === k));
const valueOf = (id: string, k: Take) => k === 'height' ? bodyOf(id)?.cm : k === 'weight' ? bodyOf(id)?.kg : BY_ID.get(id)!.attr[k];
/** Somebody new who has at least one of the open picks to give. */
function heroSpin(seen: string[], open: Take[], rng: Rng) { const only = open.every(isBody), id = rng.pick(PLAYERS.filter(p => !seen.includes(p.id) && (!only || bodyOf(p.id)))).id; seen.push(id); return id; }
function spinHero(s: State, rng: Rng) { s.from = heroSpin(s.seen!, openTakes(s.hero!), rng); s.hero!.reel = [...Array.from({ length: 21 }, () => rng.pick(PLAYERS).id), s.from]; }
export function build(h: NonNullable<State['hero']>, id: string): Player {
  const attr = Object.fromEntries(ATTRS.map(k => [k, h.taken.find(t => t.attr === k)?.value ?? 60])) as Record<Attr, number>, rated = h.taken.filter(t => !isBody(t.attr)), src = rated.map(t => BY_ID.get(t.from)!), got = (k: Take) => h.taken.find(t => t.attr === k)?.value, body = h.body ?? (got('height') && got('weight') ? { cm: got('height')!, kg: got('weight')!, about: true } : undefined), best = [...rated].sort((a, b) => b.value - a.value)[0], traits = best ? BY_ID.get(best.from)!.traits.slice(0, 1) : [];
  return { id: `hero-${id}`, name: h.name, short: h.name.split(' ')[0]!.slice(0, 12), nationality: h.nationality === 'Unconfirmed' ? null : h.nationality, group: '', number: 0, pos: h.pos, also: [], attr, estimated: [], traits, weapon: src[0]?.weapon ?? 'shot', style: `Built from ${src.map(p => p.short).join(', ')}.`, custom: true, ...(body ? { body } : {}) };
}
/** The computer's own player: the same eight spins and two rerolls, taking the most useful attribute each time. A poor match gives him his height or weight. */
function botHero(id: string, rng: Rng): Player {
  const pos = rng.pick(POSITIONS), h: NonNullable<State['hero']> = { name: '', nationality: rng.pick(NATIONS.filter(n => n !== 'Unconfirmed')), pos, taken: [] }, seen: string[] = []; let re = CFG.create.rerolls;
  const good = (p: Player) => ATTRS.filter(k => !h.taken.some(t => t.attr === k)).map(k => ({ k, v: (p.attr[k] - 80) * Math.max(...WEIGHTS[pos].map(w => w[k])) })).sort((a, b) => b.v - a.v)[0]!;
  for (let open = openTakes(h); open.length; open = openTakes(h)) {
    const rated = open.some(k => !isBody(k)), pick = (id: string): Take | undefined => { const b = bodyOf(id) && open.find(isBody); if (!rated) return b; const g = good(BY_ID.get(id)!); return g.v >= .3 ? g.k : b; };
    let from = heroSpin(seen, open, rng), k = pick(from); if (!k && re) { re--; from = heroSpin(seen, open, rng); k = pick(from); }
    k ??= good(BY_ID.get(from)!).k; h.taken.push({ attr: k, from, value: valueOf(from, k)! });
  }
  h.name = `New ${POS_NAME[pos]}`; return build(h, id);
}
/** The four places left once `hero` has his. */
const around = (hero: Player) => { const p = [...DREAM_SLOTS]; p.splice(p.indexOf(hero.pos), 1); return p; };
/** Four random team-mates for the user's player: one from the best third, two from the middle, one from the rest. Of several such teams it keeps an average one that is level between attack and defense. */
function mixedFour(hero: Player, pool: Player[], rng: Rng): Player[] {
  const by = (pos: Pos) => pool.filter(p => p.pos === pos).sort((a, b) => overall(b) - overall(a));
  const tries = Array.from({ length: 24 }, () => { const third = rng.shuffle([0, 1, 1, 2]), ps: Player[] = []; around(hero).forEach((pos, i) => { const all = by(pos), n = all.length, band = all.slice(Math.floor(third[i]! * n / 3), Math.ceil((third[i]! + 1) * n / 3)).filter(p => !ps.includes(p)); ps.push(rng.pick(band.length ? band : all.filter(p => !ps.includes(p)))); });
    if (new Set(ps.map(p => p.group)).size === 1) return { ps, v: 0, uneven: 1e3 };
    const r = rate({ players: arrange([hero, ...ps], '2-1-2') as Player[], formation: '2-1-2' }), a = r.attrs; return { ps, v: r.overall, uneven: Math.abs((a.shoot + a.offense + a.dribble) / 3 - (a.defense + a.speed + a.pass) / 3) }; });
  const middle = tries.map(x => x.v).sort((a, b) => a - b)[tries.length >> 1]!; return tries.map(x => ({ ps: x.ps, v: x.uneven * .5 + Math.abs(x.v - middle) + rng() })).sort((a, b) => a.v - b.v)[0]!.ps;
}
function makeSquads(hero: Player, offers: string[], rng: Rng) { let left = PLAYERS; return Object.fromEntries(offers.map(g => { const four = mixedFour({ ...hero, group: g }, left, rng); left = left.filter(p => !four.includes(p)); return [g, four.map(p => p.id)]; })); }
/** Runs that reached the offers under the older rules get their teams now, the same ones every time they are looked at. */
const squadsOf = (s: State) => s.squads ?? (s.offers && s.step === 'offer' ? makeSquads(s.me.hero!, s.offers, makeRng('squads:' + JSON.stringify(s.hero))) : undefined);
/** Deals random players to the other clubs. Whoever is behind on quality gets the next best player, so no club collects the stars. */
function mixedFours(heroes: Player[], pool: Player[], rng: Rng): Player[][] {
  const out = heroes.map(h => ({ need: around(h), ps: [] as Player[], sum: overall(h) - 84 }));
  for (const pos of rng.shuffle([...POSITIONS])) { const n = out.reduce((a, x) => a + x.need.filter(p => p === pos).length, 0), all = rng.shuffle(pool.filter(p => p.pos === pos)).slice(0, n).sort((a, b) => overall(b) - overall(a)), mean = all.reduce((a, p) => a + overall(p), 0) / Math.max(1, n);
    for (const p of all) { const t = out.filter(x => x.need.includes(pos)).map(x => ({ x, v: x.sum + rng.range(-4, 4) })).sort((a, b) => a.v - b.v)[0]!.x; t.need.splice(t.need.indexOf(pos), 1); t.ps.push(p); t.sum += overall(p) - mean; } }
  return out.some(x => new Set(x.ps.map(p => p.group)).size === 1) ? mixedFours(heroes, pool, rng) : out.map(x => x.ps); // four friends from one club is not a mix
}
export const slotNames = (f: Formation) => slotsOf(f).map(p => POS_NAME[p]);

/* ---------- view ---------- */
/** What the browser may know: everything on the table, never the seed or what a rival is ready to pay. */
export interface View extends Omit<State, 'seen' | 'lots'> { left?: number; pool?: string[] }
export function view(s: State): View { const { seen: _, lots, ...v } = s; return { ...v, ...(s.step === 'pick' ? { board: boardOf(s), me: { ...s.me, ids: picks(boardOf(s)!) } } : {}), ...(s.step === 'offer' ? { squads: squadsOf(s) } : {}), ...(lots ? { left: lots.length } : {}), ...(s.step === 'draft' || s.step === 'sign' ? { pool: free(s).map(p => p.id) } : {}) }; }
export { at as teamAt };
