/** Blue Lock: characters, positions, formations, tactics, chemistry and team ratings. No drawing, no server. */
import type { Body } from '../../shared/body.ts';
import players from './players.json' with { type: 'json' };
import groups from './groups.json' with { type: 'json' };
import pairs from './chemistry.json' with { type: 'json' };

export const ATTRS = ['shoot', 'offense', 'speed', 'defense', 'pass', 'dribble'] as const;
export type Attr = typeof ATTRS[number];
export const POSITIONS = ['FWD', 'MID', 'DEF'] as const;
export type Pos = typeof POSITIONS[number];
export type Trait = 'finisher' | 'longshot' | 'curve' | 'volley' | 'sprinter' | 'dribbler' | 'playmaker' | 'vision' | 'interceptor' | 'tackler' | 'aerial' | 'engine' | 'king';
const RENAMED: Record<string, Pos> = { ST: 'FWD', WG: 'FWD', AM: 'MID', DF: 'DEF' };
/** For JSON.parse: runs and matches saved before the three positions. */
export const upgrade = (k: string, v: unknown): unknown => k === 'pos' && typeof v === 'string' ? RENAMED[v] ?? v : k === 'also' && Array.isArray(v) ? [...new Set(v.map(x => RENAMED[x as string] ?? x))] : v;
export interface Player {
  id: string; name: string; short: string; /** null: no source states it */ nationality: string | null; group: string; number: number; pos: Pos; also: Pos[];
  attr: Record<Attr, number>; /** attributes estimated from the series instead of supplied */ estimated: Attr[]; traits: Trait[]; weapon: string; style: string; custom?: boolean; /** created players only */ body?: Body;
}
export interface Group { id: string; name: string; country: string | null; color: string }
export const ATTR_NAME: Record<Attr, string> = { shoot: 'Shoot', offense: 'Offense', speed: 'Speed', defense: 'Defense', pass: 'Pass', dribble: 'Dribble' };
export const POS_NAME: Record<Pos, string> = { FWD: 'Forward', MID: 'Midfielder', DEF: 'Defender' };
export const TRAIT: Record<Trait, { name: string; text: string }> = {
  finisher: { name: 'Finisher', text: 'More accurate close to goal' }, longshot: { name: 'Long shot', text: 'More accurate from range' }, curve: { name: 'Curved shot', text: 'Harder to block' }, volley: { name: 'First-time shot', text: 'Better when he shoots straight from a pass' },
  sprinter: { name: 'Sprinter', text: 'Faster on runs' }, dribbler: { name: 'Solo dribbler', text: 'Takes on and beats defenders more often' }, playmaker: { name: 'Playmaker', text: 'Passes more, and more accurately' }, vision: { name: 'Off the ball', text: 'Makes more runs into space' },
  interceptor: { name: 'Interceptor', text: 'Cuts out passes from further away' }, tackler: { name: 'Ball winner', text: 'Wins more tackles' }, aerial: { name: 'In the air', text: 'Strong on high balls' }, engine: { name: 'Stamina', text: 'Tires half as fast' }, king: { name: 'Goes alone', text: 'Shoots and dribbles before he passes' },
};
export const PLAYERS = players as Player[], GROUPS = groups as Group[], BY_ID = new Map(PLAYERS.map(p => [p.id, p])), GROUP = new Map(GROUPS.map(g => [g.id, g]));
export const nationality = (p: Player) => p.nationality ?? 'Unconfirmed';
export const NATIONS = [...new Set(PLAYERS.map(nationality))].sort((a, b) => a === 'Unconfirmed' ? 1 : b === 'Unconfirmed' ? -1 : a.localeCompare(b));
export const groupName = (p: Player) => GROUP.get(p.group)?.name ?? 'No club yet';

/** What each position is judged on. Each row adds up to 1. A forward counts as a finisher or as a runner, whichever suits him better. */
export const WEIGHTS: Record<Pos, Record<Attr, number>[]> = {
  FWD: [{ shoot: .35, offense: .30, dribble: .13, speed: .12, pass: .06, defense: .04 }, { offense: .24, speed: .26, dribble: .28, shoot: .12, pass: .08, defense: .02 }],
  MID: [{ pass: .32, offense: .28, dribble: .22, shoot: .08, speed: .06, defense: .04 }],
  DEF: [{ defense: .48, speed: .18, pass: .18, dribble: .08, offense: .06, shoot: .02 }],
};
const level = (a: Record<Attr, number>, pos: Pos) => Math.max(...WEIGHTS[pos].map(w => ATTRS.reduce((s, k) => s + a[k] * w[k], 0)));
export const overall = (p: Pick<Player, 'attr' | 'pos'>, pos: Pos = p.pos) => Math.round(level(p.attr, pos));
/** How much of his level a player keeps in a position. */
export const fit = (p: Player, pos: Pos) => p.pos === pos ? 1 : p.also.includes(pos) ? .97 : .88;
export const valueAt = (p: Player, pos: Pos) => overall(p, pos) * fit(p, pos);
export const tier = (n: number) => n >= 95 ? 'World-class' : n >= 90 ? 'Elite' : n >= 85 ? 'Excellent' : n >= 80 ? 'Very good' : n >= 75 ? 'Above average' : n >= 70 ? 'Average' : 'Weak';

/** Slots from the back to the front: position, distance up the pitch (0 own goal, 1 their goal), and side (0 to 1). */
export const FORMATIONS = {
  '2-1-2': { text: 'A solid pair behind one creator.', slots: [['DEF', .2, .3], ['DEF', .2, .7], ['MID', .46, .5], ['FWD', .68, .2], ['FWD', .74, .62]] },
  '1-2-2': { text: 'Two creators feed two forwards.', slots: [['DEF', .18, .5], ['MID', .38, .3], ['MID', .38, .7], ['FWD', .72, .26], ['FWD', .72, .74]] },
  '2-2-1': { text: 'Safe at the back, quick on both wings.', slots: [['DEF', .2, .32], ['DEF', .2, .68], ['MID', .54, .14], ['MID', .54, .86], ['FWD', .76, .5]] },
  '1-3-1': { text: 'Fills the middle and wins the ball there.', slots: [['DEF', .18, .5], ['MID', .48, .15], ['MID', .42, .5], ['MID', .48, .85], ['FWD', .76, .5]] },
  '1-1-3': { text: 'Three up front and little behind them.', slots: [['DEF', .18, .5], ['MID', .4, .5], ['FWD', .7, .14], ['FWD', .76, .5], ['FWD', .7, .86]] },
} as const satisfies Record<string, { text: string; slots: readonly (readonly [Pos, number, number])[] }>;
export type Formation = keyof typeof FORMATIONS;
export const FORMATION_IDS = Object.keys(FORMATIONS) as Formation[];
export const slotsOf = (f: Formation) => FORMATIONS[f].slots.map(s => s[0] as Pos);

export interface Tactic { name: string; text: string; /** defensive line, 0 deep to 1 high */ line: number; pressers: number; shoot: number; pass: number; dribble: number; runs: number; tire: number; beats: string[] }
export const TACTICS = {
  balanced: { name: 'Balanced', text: 'No extremes, no weakness.', line: .5, pressers: 1, shoot: 1, pass: 1, dribble: 1, runs: 1, tire: 1, beats: [] },
  press: { name: 'High press', text: 'Two players hunt the ball high up. Tiring.', line: .68, pressers: 2, shoot: 1, pass: 1, dribble: 1, runs: 1, tire: 2.3, beats: ['possession'] },
  counter: { name: 'Counter-attack', text: 'Sit back, win it, go fast.', line: .28, pressers: 1, shoot: 1.05, pass: .95, dribble: 1.1, runs: 1.5, tire: 1, beats: ['attack', 'press'] },
  possession: { name: 'Possession', text: 'Pass until the gap opens.', line: .55, pressers: 1, shoot: .97, pass: 1.12, dribble: .95, runs: 1, tire: .8, beats: ['block'] },
  attack: { name: 'All-out attack', text: 'Everyone forward, shoot on sight.', line: .72, pressers: 1, shoot: 1.25, pass: .95, dribble: 1.1, runs: 1.4, tire: 1.2, beats: ['balanced'] },
  block: { name: 'Low block', text: 'Guard the goal and wait.', line: .2, pressers: 1, shoot: 1.05, pass: 1, dribble: .95, runs: .95, tire: .7, beats: ['attack'] },
} satisfies Record<string, Tactic>;
export type TacticId = keyof typeof TACTICS;
export const TACTIC_IDS = Object.keys(TACTICS) as TacticId[];
export const beats = (a: TacticId, b: TacticId) => (TACTICS[a].beats as string[]).includes(b);

/** A team ready to play. `players` are in slot order of the formation. */
export interface Side { id: string; name: string; color: string; players: Player[]; formation: Formation; tactic: TacticId }

/* ---------- chemistry ---------- */
export interface Link { a: string; b: string; power: number; name: string }
export interface Bonus { name: string; text: string; attr: Partial<Record<Attr, number>>; /** player ids it applies to */ who: string[] }
const PAIRS = pairs as Link[];
export const linksOf = (id: string) => PAIRS.filter(p => p.a === id || p.b === id);
export const linkBetween = (a: string, b: string) => PAIRS.find(p => (p.a === a && p.b === b) || (p.a === b && p.b === a));
/** Known pairs, clubmates and players who bring out the best in each other. It tilts a match and never decides it. */
export function chemistry(list: Player[]): { links: Link[]; bonuses: Bonus[]; score: number } {
  const ids = new Set(list.map(p => p.id)), links = PAIRS.filter(p => ids.has(p.a) && ids.has(p.b)), bonuses: Bonus[] = [];
  for (const g of GROUPS) { const m = list.filter(p => p.group === g.id), n = m.length; if (n > 1) bonuses.push({ name: `${g.name} ${n}`, text: `Pass and Offense +${n - 1} for ${n} clubmates`, attr: { pass: n - 1, offense: n - 1 }, who: m.map(p => p.id) }); }
  const passer = [...list].sort((a, b) => b.attr.pass - a.attr.pass)[0], front = list.filter(p => p !== passer && p.pos !== 'DEF');
  if (passer && passer.attr.pass >= 88 && front.length) bonuses.push({ name: 'Supply line', text: `Shoot +2 for the attackers ${passer.short} feeds`, attr: { shoot: 2 }, who: front.map(p => p.id) });
  const ace = [...list].sort((a, b) => b.attr.shoot - a.attr.shoot)[0], solo = list.filter(p => p !== ace && p.traits.includes('dribbler') && p.pos !== 'DEF');
  if (ace && ace.attr.shoot >= 90 && solo.length) bonuses.push({ name: 'Room to dribble', text: `Dribble and Offense +2 for ${solo.map(p => p.short).join(' and ')}: defenders have to watch ${ace.short}`, attr: { dribble: 2, offense: 2 }, who: solo.map(p => p.id) });
  for (const l of links) bonuses.push({ name: l.name, text: `${BY_ID.get(l.a)!.short} and ${BY_ID.get(l.b)!.short}: Pass and Offense ${l.power > 0 ? '+' : '−'}${Math.abs(l.power)}${l.power > 0 ? ', and they look for each other' : ', and they rarely pass to each other'}`, attr: { pass: l.power, offense: l.power }, who: [l.a, l.b] });
  return { links, bonuses, score: bonuses.reduce((s, b) => s + Object.values(b.attr).reduce((x, y) => x + y, 0) / 2 * b.who.length / 5, 0) };
}
/** Attributes on the pitch: position fit first, then chemistry. */
export function onPitch(side: Pick<Side, 'players' | 'formation'>): Record<Attr, number>[] {
  const { bonuses } = chemistry(side.players), pos = slotsOf(side.formation);
  return side.players.map((p, i) => Object.fromEntries(ATTRS.map(k => [k, Math.max(40, p.attr[k] * fit(p, pos[i]!) + bonuses.reduce((s, b) => s + (b.who.includes(p.id) ? b.attr[k] ?? 0 : 0), 0))])) as Record<Attr, number>);
}
/** Team overall, and the average of every attribute, as they will be on the pitch. */
export function rate(side: Pick<Side, 'players' | 'formation'>) {
  const list = onPitch(side), pos = slotsOf(side.formation), n = Math.max(1, list.length);
  return { overall: Math.min(99, Math.round(list.reduce((s, a, i) => s + level(a, pos[i]!), 0) / n)), attrs: Object.fromEntries(ATTRS.map(k => [k, Math.min(99, Math.round(list.reduce((s, a) => s + a[k], 0) / n))])) as Record<Attr, number> };
}

/* ---------- building teams ---------- */
/** Best slot for every player; empty slots are undefined. */
export function arrange(list: Player[], f: Formation): (Player | undefined)[] {
  const pos = slotsOf(f); let best: (Player | undefined)[] = [], top = -1;
  const go = (i: number, got: (Player | undefined)[], sum: number) => { if (i === list.length) { if (sum > top) { top = sum; best = [...got]; } return; } for (let s = 0; s < pos.length; s++) if (!got[s]) { got[s] = list[i]; go(i + 1, got, sum + valueAt(list[i]!, pos[s]!)); got[s] = undefined; } };
  go(0, Array(pos.length).fill(undefined), 0); return best;
}
export const bestFormation = (list: Player[]) => FORMATION_IDS.map(f => { const players = arrange(list, f) as Player[]; return { f, players, v: rate({ players, formation: f }).overall + rate({ players, formation: f }).attrs.defense * .12 }; }).sort((a, b) => b.v - a.v)[0]!;
/** The style that suits a team. */
export function bestTactic(list: Player[]): TacticId {
  const a = Object.fromEntries(ATTRS.map(k => [k, list.reduce((s, p) => s + p.attr[k], 0) / Math.max(1, list.length)])) as Record<Attr, number>;
  return ([['possession', a.pass], ['counter', a.speed], ['press', (a.defense + a.speed) / 2 + 1], ['attack', (a.shoot + a.offense) / 2 - 2], ['block', a.defense - 1]] as [TacticId, number][]).sort((x, y) => y[1] - x[1])[0]![0];
}
/** What a player adds to a team that is still being built. */
export function worth(p: Player, team: Player[], f: Formation = '2-1-2'): number {
  const now = arrange(team, f), pos = slotsOf(f), open = pos.filter((_, i) => !now[i]);
  return Math.max(...open.map(x => valueAt(p, x)), 0) + (chemistry([...team, p]).score - chemistry(team).score) * 1.2;
}
/** The five of a club that fit together best, chosen one at a time. A newcomer always plays. */
export function bestFive(group: string, hero?: Player): Player[] { const list = PLAYERS.filter(p => p.group === group), team = hero ? [hero] : []; while (team.length < 5) team.push(list.filter(p => !team.includes(p)).sort((a, b) => worth(b, team) - worth(a, team))[0]!); return arrange(team, '2-1-2') as Player[]; }
export const COLORS = [['#3B82F6', 'Blue'], ['#E5484D', 'Red'], ['#F5F7FA', 'White'], ['#F5B83D', 'Gold'], ['#30A46C', 'Green'], ['#A855F7', 'Purple'], ['#F97316', 'Orange'], ['#22D3EE', 'Cyan']] as const;
/** The jersey of a seat in an online room. Seats are numbered from 1, so nobody shares one. */
export const seatColor = (id: string) => COLORS[(Number(id.slice(1)) - 1) % COLORS.length]![0];
