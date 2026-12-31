/** The knockout rounds side by side, from the first round to the final. Used by every game. */
import type { ReactNode } from 'react';
import { Link } from './router.tsx';
import { You } from './ui.tsx';
export interface BracketSide { name?: ReactNode; score?: ReactNode; won?: boolean; you?: boolean }
export interface BracketGame { key: string; sides: [BracketSide, BracketSide]; note?: string; watch?: string; now?: boolean }
export interface BracketRound { name: string; games: BracketGame[] }
/** Rounds still to come are filled with open places, so the whole road to the final is visible from the start. */
export function fillRounds(known: BracketRound[], names: string[]): BracketRound[] {
  const size = 2 ** (names.length - 1);
  return names.map((name, r) => { const n = size / 2 ** r, have = known[r]?.games ?? []; return { name, games: have.length ? have : Array.from({ length: n }, (_, i): BracketGame => ({ key: `${name}-${i}`, sides: [{}, {}] })) }; });
}
export function Bracket({ rounds, champion }: { rounds: BracketRound[]; champion?: ReactNode }) {
  const side = (s: BracketSide, i: number) => <p key={i} className={(s.won ? 'won' : '') + (s.name ? '' : ' open') + (s.you ? ' yours' : '')}><span>{s.name ?? 'To be decided'}{s.you && <> <You /></>}</span><b>{s.score ?? ''}</b></p>;
  return <><div className="bracket" tabIndex={0} role="region" aria-label="Playoff bracket">{rounds.map(r => <section key={r.name}><h3 className="label">{r.name}</h3><ol>{r.games.map(g =>
    <li key={g.key}><div className={'tie' + (g.sides.some(s => s.you) ? ' mine' : '') + (g.now ? ' now' : '')}>{g.sides.map(side)}{(g.watch || g.note) && <div className="tie-foot"><small>{g.note}</small>{g.watch && <Link to={g.watch}>Watch</Link>}</div>}</div></li>)}</ol></section>)}</div>
    {champion && <p className="champ"><span className="label">Champion</span> <strong>{champion}</strong></p>}</>;
}
