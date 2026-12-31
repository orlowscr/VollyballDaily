/** What an online room needs from a game. The room rules in engine.ts know nothing else about players, teams or matches. */
import type { Place } from '../../shared/board.ts';
import type { Settings, Setup } from '../../shared/online.ts';
import type { Rng } from '../../shared/rng.ts';
export interface Ready { id: string; name: string; ids: string[]; setup: Setup; bot: boolean }
export interface Played { stage: string; sides: [string, string]; log: unknown }
export interface Game {
  size: number; /** teams in the online draft */ teams: number; botNames(): string[];
  money: { budget: number; min: number; steps: number[] };
  all(): string[]; position(id: string): string; value(id: string): number;
  /** may a team with `mine` still take him, leaving the other teams able to finish? */ canTake(id: string, mine: string[], others: string[][], pool: string[]): boolean;
  choose(pool: string[], mine: string[], others: string[][], rng: Rng, bot?: boolean): string;
  lots(pool: string[], rng: Rng): string[];
  spin(pool: string[], rng: Rng): { group: string; groups: string[]; id: string; names: string[] };
  deal(gone: Set<string>, rng: Rng): Place[]; another(id: string, slot: string, gone: Set<string>, rng: Rng): string | undefined;
  /** team rating while it is being built */ rating(ids: string[]): number;
  /** a sensible line-up; a bot named after a school keeps that school's coach */ setup(ids: string[], bot?: string): Setup; /** throws GameError when the line-up is not allowed */ check(ids: string[], s: Setup): Setup;
  play(teams: [Ready, Ready], s: Settings, seed: string): { log: unknown; score: [number, number]; winner: 0 | 1 | null };
  startCup(teams: Ready[], seed: string): object; /** plays one round; `save` keeps the matches of `people` and names them */ round(cup: object, seed: string, people: string[], save: (m: Played) => string): void; over(cup: object): boolean; setTeam(cup: object, t: Ready): void;
  /** the cup and a stored match as one player may see them: marks his team, hides the seed */ cupFor(cup: object, me: string): object; matchFor(log: unknown, me: string): { side: 0 | 1 | null; log: unknown };
}
