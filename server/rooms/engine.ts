/**
 * The rules of an online room: who sits where, whose turn it is, what a bid may be, when the clock decides.
 * Plain data in and out. The server is the only one that runs it; browsers send wishes and show what comes back.
 */
import { mark, picks, replace, shown, type Place } from '../../shared/board.ts';
import { DEFAULTS, OPTIONS, playhead, snakeAt, SPEEDS, type AuctionView, type GameId, type Phase, type PickView, type RoomAction, type RoomKind, type RoomView, type Settings, type Setup, type SpinView } from '../../shared/online.ts';
import { makeRng, type Rng } from '../../shared/rng.ts';
import { GameError, need } from '../modes/common.ts';
import type { Game, Played, Ready } from './game.ts';

export interface Seat { id: string; /** the account; none for a bot */ user?: string; name: string; ready: boolean; ids: string[]; setup?: Setup; board?: Place[]; seen?: string[]; rerolls?: number; money?: number; prices?: Record<string, number>; passed?: boolean }
interface Auction { lots: string[]; at: number; price: number; leader?: string; over?: boolean; log: AuctionView['log']; sold: AuctionView['sold'] }
export interface Room {
  game: GameId; kind: RoomKind; phase: Phase; /** players in a team */ size: number; salt: string; /** games started here; each has its own luck */ games: number; /** steps in this game; each has its own luck */ n: number; host: string; next: number; seats: Seat[]; settings: Settings; notice?: string;
  deadline?: number; span?: number; from?: number; pool?: string[]; order?: string[]; picks?: PickView[]; spins?: SpinView[]; auction?: Auction; match?: RoomView['match']; last?: RoomView['last']; cup?: object; played?: { round: number; ids: Record<string, string> };
}
export interface Ctx { now: number; game: Game; seed(label: string): string; /** has been away so long that nobody should wait for him */ gone(user: string): boolean; online(user: string): boolean; /** keeps a finished match */ save(m: Played): string }
const SOLD = 2600, SPIN = 4200, BOT = 900, SETUP = 180_000, AWAY = 5000, REROLLS = 3, LEAGUE: Partial<Settings> = { method: 'draft', duplicates: false, pool: 'all' };

const people = (r: Room) => r.seats.filter(s => s.user), seatOf = (r: Room, id: string) => r.seats.find(s => s.id === id)!;
const rngOf = (r: Room, c: Ctx, label: string): Rng => makeRng(`${c.seed(`${r.salt}:${r.games}`)}:${label}:${r.n}`);
const clock = (r: Room, now: number, ms?: number) => { if (ms === undefined) { delete r.deadline; delete r.span; } else { r.deadline = now + ms; r.span = ms; } };
const rest = (r: Room, s: Seat) => r.seats.filter(x => x !== s).map(x => x.ids);
/** Everybody this team may still take. */
const free = (r: Room, s: Seat) => { const gone = new Set(r.settings.duplicates && r.settings.method !== 'draft' && r.settings.method !== 'auction' ? s.ids : r.seats.flatMap(x => x.ids)); return r.pool!.filter(id => !gone.has(id)); };
const legal = (r: Room, c: Ctx, s: Seat) => { const pool = free(r, s), others = rest(r, s); return pool.filter(id => c.game.canTake(id, s.ids, others, pool)); };

export function newRoom(game: GameId, size: number, kind: RoomKind, salt: string, user: { id: string; name: string }): Room {
  return { game, size, kind, phase: 'lobby', salt, games: 0, n: 0, host: 's1', next: 2, seats: [{ id: 's1', user: user.id, name: user.name, ready: false, ids: [] }], settings: { ...DEFAULTS, ...(kind === 'league' ? LEAGUE : {}) } };
}
export const places = (r: Room, game: Game) => r.kind === 'duel' ? 2 : game.teams;
export function join(r: Room, game: Game, user: { id: string; name: string }) {
  if (r.seats.some(s => s.user === user.id)) return; need(people(r).length < places(r, game), 'This room is full'); need(r.phase === 'lobby', 'This room is already playing');
  r.seats.push({ id: `s${r.next++}`, user: user.id, name: user.name, ready: false, ids: [] }); r.notice = `${user.name} joined.`;
}
/** Back to the room with the same people and settings. */
function toLobby(r: Room) {
  r.phase = 'lobby'; clock(r, 0); r.seats = people(r).map(s => ({ id: s.id, user: s.user, name: s.name, ready: false, ids: [] }));
  for (const k of ['from', 'pool', 'order', 'picks', 'spins', 'auction', 'match', 'cup', 'played'] as const) delete r[k];
}
/** Returns false when nobody is left. */
export function leave(r: Room, c: Ctx, userId: string, how = 'left the room'): boolean {
  const s = r.seats.find(x => x.user === userId); if (!s) return people(r).length > 0; const building = r.phase !== 'lobby'; r.notice = `${s.name} ${how}.`;
  delete s.user; s.ready = true;
  if (r.kind === 'duel' && r.phase === 'match') { /* the match goes on for whoever stays */ } else if (r.kind === 'duel' || !building) r.seats.splice(r.seats.indexOf(s), 1);
  const left = people(r); if (!left.length) return false; if (r.host === s.id) r.host = left[0]!.id;
  if (r.kind === 'duel' && building && r.phase !== 'match') toLobby(r);
  else if (r.kind === 'league' && building) { if (r.phase === 'select' && turnOf(r) === s.id) clock(r, c.now, BOT); if (r.phase === 'setup') { s.setup ??= c.game.setup(s.ids); if (r.seats.every(x => x.ready)) startCup(r, c); } }
  return true;
}
const full = (r: Room) => r.seats.every(s => s.ids.length === r.size);
const turnOf = (r: Room) => r.phase !== 'select' || !r.order || full(r) ? undefined : snakeAt(r.order, (r.picks ?? r.spins)!.length);

/* ---------- choosing players ---------- */
function begin(r: Room, c: Ctx) {
  const g = c.game, set = r.settings; r.games++; r.n = 0; delete r.notice; delete r.last; r.phase = 'select'; const rng = rngOf(r, c, 'begin');
  if (r.kind === 'league') { const names = rng.shuffle(g.botNames().filter(n => !r.seats.some(s => s.name === n))); let i = 0; while (r.seats.length < g.teams) { const n = names[i++]!; r.seats.push({ id: `s${r.next++}`, name: n, ready: true, ids: [] }); } }
  for (const s of r.seats) { s.ids = []; s.ready = false; }
  r.pool = poolFor(set.pool, g, rng);
  if (set.method === 'manual') return clock(r, c.now, set.limit * 60_000);
  if (set.method === 'dream') {
    const gone = new Set<string>(); for (const s of r.seats) { if (set.duplicates) gone.clear(); s.board = g.deal(gone, rng); s.seen = shown(s.board); s.rerolls = REROLLS; } return clock(r, c.now, set.limit * 60_000);
  }
  if (set.method === 'auction') { const budget = Math.round(g.money.budget * set.budget / 100); for (const s of r.seats) { s.money = budget; s.prices = {}; } r.auction = { lots: g.lots(r.pool, rng), at: -1, price: 0, log: [], sold: [] }; return nextLot(r, c, c.now); }
  r.order = rng.shuffle(r.seats.map(s => s.id)); if (set.method === 'draft') r.picks = []; else r.spins = []; turn(r, c, c.now);
}
function poolFor(kind: Settings['pool'], g: Game, rng: Rng) {
  if (kind === 'all') return g.all(); const by = new Map<string, string[]>(); for (const id of g.all()) by.set(g.position(id), [...by.get(g.position(id)) ?? [], id]);
  return [...by.values()].flatMap(ids => kind === 'half' ? rng.shuffle(ids).slice(0, Math.ceil(ids.length / 2)) : [...ids].sort((a, b) => g.value(b) - g.value(a)).slice(Math.ceil(ids.length / 5)));
}
/** Starts the next turn of a draft or of the spins, or ends them. */
function turn(r: Room, c: Ctx, now: number) {
  if (full(r)) return r.settings.method === 'spin' ? clock(r, now, SPIN) : toSetup(r, c, now); // the last spin is shown to its end
  const s = seatOf(r, turnOf(r)!), spin = r.settings.method === 'spin', wait = spin && r.spins!.length ? SPIN : 0; r.from = now + wait;
  clock(r, now + wait, !s.user ? BOT : c.gone(s.user) ? AWAY : r.settings.turn * 1000);
}
function take(r: Room, c: Ctx, s: Seat, id: string, auto?: boolean) { s.ids.push(id); r.picks!.push({ seat: s.id, id, ...(auto ? { auto } : {}) }); turn(r, c, c.now); }
function spin(r: Room, c: Ctx, s: Seat) { const x = c.game.spin(legal(r, c, s), rngOf(r, c, 'spin')); s.ids.push(x.id); r.spins!.push({ seat: s.id, ...x }); turn(r, c, c.now); }
const auto = (r: Room, c: Ctx, s: Seat, rng: Rng) => c.game.choose(free(r, s), s.ids, rest(r, s), rng, !s.user);
/** Completes a team that ran out of time. */
function complete(r: Room, c: Ctx, s: Seat) {
  const rng = rngOf(r, c, 'time:' + s.id), g = c.game;
  if (s.board) { for (const p of s.board) p.pick ??= g.choose(p.ids, picks(s.board), [], rng); s.ids = picks(s.board); } else while (s.ids.length < g.size) s.ids.push(auto(r, c, s, rng));
  s.ready = true;
}
function toSetup(r: Room, c: Ctx, now: number) {
  r.phase = 'setup'; delete r.from; for (const s of r.seats) { s.setup = c.game.setup(s.ids, s.user ? undefined : s.name); s.ready = !s.user; } clock(r, now, SETUP);
}
/* ---------- auction ---------- */
const lotId = (a: Auction) => a.lots[a.at]!;
/** The most a team can pay and still fill every other open place. */
const most = (r: Room, c: Ctx, s: Seat) => s.money! - c.game.money.min * (c.game.size - s.ids.length - 1);
const nextBid = (a: Auction, g: Game) => a.leader ? a.price + g.money.steps[0]! : g.money.min;
const canBid = (r: Room, c: Ctx, s: Seat) => s.ids.length < c.game.size && c.game.canTake(lotId(r.auction!), s.ids, rest(r, s), r.pool!) && most(r, c, s) >= nextBid(r.auction!, c.game);
function nextLot(r: Room, c: Ctx, now: number) {
  const a = r.auction!, g = c.game; delete a.leader; delete a.over; a.price = 0; a.log = [];
  while (++a.at < a.lots.length) { if (!r.seats.some(s => canBid(r, c, s))) continue; for (const s of r.seats) s.passed = !canBid(r, c, s); return clock(r, now, r.settings.lot * 1000); }
  // no lots left: open places go to players drawn at random, at the lowest price
  if (!full(r)) r.notice = 'The auction is over. Open places were filled with random players at the lowest price.';
  const rng = rngOf(r, c, 'fill'); for (const s of r.seats) while (s.ids.length < g.size) { const id = rng.pick(legal(r, c, s)); s.ids.push(id); s.money! -= g.money.min; s.prices![id] = g.money.min; a.sold.push({ id, seat: s.id, price: g.money.min }); }
  toSetup(r, c, now);
}
function hammer(r: Room, now: number) {
  const a = r.auction!, id = lotId(a), s = a.leader ? seatOf(r, a.leader) : undefined; if (s) { s.ids.push(id); s.money! -= a.price; s.prices![id] = a.price; } a.sold.push({ id, ...(s ? { seat: s.id } : {}), price: a.price }); a.over = true; clock(r, now, SOLD);
}
/** Ends a lot as soon as nobody is left who could bid. */
const settle = (r: Room, c: Ctx, now: number) => { const a = r.auction!; for (const s of r.seats) if (s.id !== a.leader && !canBid(r, c, s)) s.passed = true; if (r.seats.every(s => s.id === a.leader || s.passed)) hammer(r, now); };

/* ---------- matches ---------- */
const ready = (s: Seat): Ready => ({ id: s.id, name: s.name, ids: s.ids, setup: s.setup!, bot: !s.user });
function startMatch(r: Room, c: Ctx) {
  const [a, b] = r.seats as [Seat, Seat], x = c.game.play([ready(a), ready(b)], r.settings, c.seed(`${r.salt}:${r.games}:match`)); clock(r, 0);
  r.phase = 'match'; r.match = { id: c.save({ stage: 'Online match', sides: [a.id, b.id], log: x.log }), at: c.now + 4000, pos: 0, speed: 1, skip: [] }; r.last = { names: [a.name, b.name], score: x.score, winner: x.winner };
}
function startCup(r: Room, c: Ctx) { clock(r, 0); r.phase = 'cup'; r.cup = c.game.startCup(r.seats.map(ready), c.seed(`${r.salt}:${r.games}:cup`)); r.played = { round: 0, ids: {} }; }
function playRound(r: Room, c: Ctx) {
  const ids: Record<string, string> = {};
  c.game.round(r.cup!, c.seed(`${r.salt}:${r.games}:cup`), people(r).map(s => s.id), m => { const id = c.save(m); for (const s of m.sides) ids[s] = id; return id; }); r.played = { round: r.played!.round + 1, ids };
}

/* ---------- the clock ---------- */
/** Lets everything happen that was due by now. Returns whether anything did. */
export function tick(r: Room, c: Ctx): boolean {
  let any = false;
  for (let i = 0; r.deadline !== undefined && r.deadline <= c.now && i < 400; i++) { any = true; r.n++; expire(r, { ...c, now: r.deadline }); }
  return any;
}
function expire(r: Room, c: Ctx) {
  if (r.phase === 'setup') { for (const s of r.seats) s.ready = true; clock(r, 0); if (r.kind === 'league') startCup(r, c); return; }
  if (r.phase !== 'select') return clock(r, 0);
  switch (r.settings.method) {
    case 'draft': { const s = seatOf(r, turnOf(r)!); return take(r, c, s, auto(r, c, s, rngOf(r, c, 'auto')), true); }
    case 'spin': return full(r) ? toSetup(r, c, c.now) : spin(r, c, seatOf(r, turnOf(r)!));
    case 'auction': return r.auction!.over ? nextLot(r, c, c.now) : hammer(r, c.now);
    default: for (const s of r.seats) if (!s.ready) complete(r, c, s); return toSetup(r, c, c.now);
  }
}

/* ---------- what people do ---------- */
export function act(r: Room, c: Ctx, userId: string, a: RoomAction) {
  const s = r.seats.find(x => x.user === userId); need(s, 'You are not in this room'); const host = r.host === s.id, set = r.settings, sel = r.phase === 'select', only = (ok: boolean) => need(ok, 'That is not possible right now'); r.n++;
  switch (a.type) {
    case 'settings': {
      need(host, 'Only the host can change the settings'); only(r.phase === 'lobby'); need(a.set && typeof a.set === 'object', 'Which setting?');
      for (const [k, v] of Object.entries(a.set)) { need(Object.hasOwn(OPTIONS, k) && (OPTIONS[k as keyof Settings] as readonly unknown[]).includes(v), 'That setting does not exist'); need(r.kind === 'duel' || k === 'turn', 'That setting is fixed in an online draft'); (set as Record<string, unknown>)[k] = v; }
      for (const x of r.seats) x.ready = false; delete r.notice; return;
    }
    case 'ready': only(r.phase === 'lobby'); s.ready = a.on === true; delete r.notice; return;
    case 'kick': { need(host, 'Only the host can do that'); only(r.phase === 'lobby'); const x = r.seats.find(y => y.id === a.seat); need(x?.user && x !== s, 'Nobody sits there'); leave(r, c, x.user, 'was removed'); return; }
    case 'start': {
      need(host, 'Only the host can start'); const all = people(r);
      if (r.phase === 'lobby') { need(all.length > 1, 'Wait for somebody to join'); need(all.every(x => x.ready), 'Everybody has to be ready first'); need(all.every(x => c.online(x.user!)), 'Somebody is not connected'); return begin(r, c); }
      only(r.phase === 'setup' && r.kind === 'duel'); need(all.length === 2 && all.every(x => x.ready), 'Both teams have to be confirmed first'); need(all.every(x => c.online(x.user!)), 'Your opponent is not connected'); return startMatch(r, c);
    }
    case 'add': only(sel && set.method === 'manual'); need(s.ids.length < c.game.size, 'Your team is full'); need(r.pool!.includes(a.id), 'That player is not in the pool'); need(!s.ids.includes(a.id), 'He is already on your team'); need(free(r, s).includes(a.id), 'He is already on the other team'); need(legal(r, c, s).includes(a.id), 'You have no open place for him'); s.ready = false; s.ids.push(a.id); return;
    case 'remove': only(sel && set.method === 'manual'); need(s.ids.includes(a.id), 'He is not on your team'); s.ready = false; s.ids = s.ids.filter(id => id !== a.id); return;
    case 'pick':
      only(sel); if (set.method === 'dream') { need(!s.ready, 'Your team is confirmed'); need(mark(s.board!, a.id), 'That player is not on your board'); return; }
      only(set.method === 'draft'); need(turnOf(r) === s.id && (a.n === undefined || a.n === r.picks!.length), 'It is not your turn'); need(free(r, s).includes(a.id), 'That player is already drafted'); need(legal(r, c, s).includes(a.id), 'You cannot take that player: no open place, or another team would be left short'); return take(r, c, s, a.id);
    case 'reroll': {
      only(sel && set.method === 'dream'); need(!s.ready, 'Your team is confirmed'); need(s.rerolls! > 0, 'No rerolls left'); const p = s.board!.find(x => x.ids.includes(a.id)); need(p, 'That player is not on your board');
      const next = c.game.another(a.id, p.slot, new Set([...s.seen!, ...(set.duplicates ? [] : r.seats.flatMap(x => x.seen!))]), rngOf(r, c, 'reroll')); need(next, 'Nobody else is left for that place'); s.rerolls!--; s.seen!.push(next); replace(s.board!, a.id, next); return;
    }
    case 'confirm':
      only(sel && (set.method === 'manual' || set.method === 'dream')); if (a.on !== true) { s.ready = false; return; }
      if (s.board) { need(s.board.every(p => p.pick), 'Choose one player for every place'); s.ids = picks(s.board); } need(s.ids.length === c.game.size, 'Your team is not complete'); s.ready = true; if (r.seats.every(x => x.ready)) toSetup(r, c, c.now); return;
    case 'bid': {
      only(sel && set.method === 'auction'); const x = r.auction!, g = c.game; need(a.lot === x.at && !x.over, 'That player is already sold'); need(x.leader !== s.id, 'You already have the highest bid'); need(!s.passed && canBid(r, c, s), 'You are out of this one');
      need(Number.isInteger(a.amount), 'Bid a whole number'); need(a.amount >= nextBid(x, g), `The next bid is ${nextBid(x, g)}`); need(a.amount <= most(r, c, s), `You can bid up to ${most(r, c, s)}: every other place still needs ${g.money.min}`);
      x.price = a.amount; x.leader = s.id; x.log.push({ seat: s.id, amount: a.amount }); clock(r, c.now, set.lot * 1000); return settle(r, c, c.now);
    }
    case 'pass': { only(sel && set.method === 'auction'); const x = r.auction!; need(a.lot === x.at && !x.over, 'That player is already sold'); need(x.leader !== s.id, 'You have the highest bid'); s.passed = true; return settle(r, c, c.now); }
    case 'spin': only(sel && set.method === 'spin'); need(turnOf(r) === s.id && a.n === r.spins!.length, 'It is not your turn'); need(c.now >= r.from! - 700, 'The last spin is still turning'); return spin(r, c, s);
    case 'setup': {
      only(r.phase === 'setup' || (r.phase === 'cup' && !c.game.over(r.cup!))); s.setup = c.game.check(s.ids, a.setup); if (r.phase === 'cup') return c.game.setTeam(r.cup!, ready(s));
      s.ready = true; if (r.kind === 'league' && r.seats.every(x => x.ready)) startCup(r, c); return;
    }
    case 'speed': need(host, 'Only the host can change the speed'); only(r.phase === 'match' && SPEEDS.includes(a.speed)); r.match!.pos = Math.max(0, playhead(r.match!, c.now)); r.match!.at = c.now; r.match!.speed = a.speed; return;
    case 'skip': { only(r.phase === 'match'); const m = r.match!; if (!m.skip.includes(s.id)) m.skip.push(s.id); if (people(r).every(x => m.skip.includes(x.id) || !c.online(x.user!))) { m.pos = 1e9; m.at = c.now; } return; }
    case 'next': need(host, 'Only the host can play the next round'); only(r.phase === 'cup' && !c.game.over(r.cup!)); do playRound(r, c); while (a.all === true && !c.game.over(r.cup!)); return;
    case 'again': only(r.phase === 'match' || (r.phase === 'cup' && c.game.over(r.cup!))); if (r.kind === 'league') need(host, 'Only the host can start a new draft'); return toLobby(r);
    default: throw new GameError('Unknown action');
  }
}

/* ---------- what each person may see ---------- */
export function view(r: Room, c: Ctx, userId: string, code: string, tag: string): RoomView {
  const me = r.seats.find(s => s.user === userId)!, g = c.game, a = r.auction, secret = r.phase === 'select' && r.settings.method === 'dream';
  return { code, tag, game: r.game, kind: r.kind, phase: r.phase, you: me.id, places: places(r, g), size: g.size, settings: r.settings, notice: r.notice, deadline: r.deadline, span: r.span, from: r.from,
    seats: r.seats.map(s => { const mine = s === me, ids = secret ? mine ? picks(s.board!) : [] : s.ids; return { id: s.id, name: s.name, host: s.id === r.host, you: mine, bot: !s.user, online: !!s.user && c.online(s.user), ready: s.ready, ids, count: secret ? picks(s.board!).length : ids.length, ...(ids.length ? { rating: g.rating(ids) } : {}),
      ...(s.money === undefined ? {} : { money: s.money, prices: s.prices, passed: s.passed, most: s.ids.length < g.size ? most(r, c, s) : 0 }), ...(mine ? { board: r.phase === 'select' ? s.board : undefined, rerolls: s.rerolls, setup: s.setup } : {}) }; }),
    ...(r.phase === 'select' ? { pool: r.settings.method === 'manual' ? r.pool : r.settings.method === 'draft' ? free(r, me) : undefined, turn: turnOf(r) } : {}), order: r.order, picks: r.picks, spins: r.spins,
    ...(a && r.phase === 'select' ? { auction: { lot: a.at, of: a.lots.length, id: lotId(a), price: a.price, min: nextBid(a, g), steps: g.money.steps, leader: a.leader, log: a.log.slice(-6), over: a.over, sold: a.sold } } : {}),
    ...(r.match ? { match: r.match } : {}), ...(r.phase === 'lobby' ? { last: r.last } : {}), ...(r.cup ? { cup: g.cupFor(r.cup, me.id), played: { round: r.played!.round, matchId: r.played!.ids[me.id] } } : {}) };
}
