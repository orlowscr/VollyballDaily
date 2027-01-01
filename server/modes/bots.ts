/** How the computer decides. Every function sees only what the API shows a user in the same step. */
import type { CreateView, DreamView } from '../../shared/api.ts';
import type { Coach, Player, Pos, StatKey } from '../../shared/types.ts';
import { isBody } from '../../shared/body.ts';
import { db, STATS } from '../../shared/db.ts';
import { fitValue, roleValue } from '../../shared/ai.ts';
import type { Rng } from '../../shared/rng.ts';
import type { Decide } from './common.ts';

/** How far a bot may misjudge a player, on the 0-100 role scale. The only strength setting there is. */
export const MISJUDGE: Record<'draft' | 'dream' | 'create', number> = { draft: 9, dream: 13, create: 1 };
const off = (rng: Rng, n: number) => rng.range(-n, n);
const top = <T>(xs: T[], v: (x: T) => number) => xs.map(x => ({ x, v: v(x) })).sort((a, b) => b.v - a.v)[0]!;
export const coachHelp = (c: Coach) => c.effects.reduce((a, e) => a + e.pct * (e.scope === 'all' ? 100 : 40), 0);

export const decideSpin: Decide = step => ({ type: step === 'school' ? 'pull' : 'spin' });

/** Share of the cast at this position that is no better than p. */
const standing = (p: Player) => { const v = [...db.players.values()].filter(x => x.pos === p.pos); return v.filter(x => roleValue(x) <= roleValue(p)).length / v.length; };
export const decideDream: Decide = (step, view, rng) => {
  const v = view as DreamView;
  if (step === 'coach') return { type: 'coach', coachId: top(v.coachDeal, id => coachHelp(db.coaches.get(id)!) + off(rng, MISJUDGE.dream)).x };
  const P = (id: string) => db.players.get(id)!, open = v.board.filter(p => !p.pick); if (!open.length) return { type: 'confirm' };
  // first swap the weakest option of the poorest place, then choose place by place
  const poor = open.map(p => ({ p, v: Math.max(...p.ids.map(id => standing(P(id)))) })).sort((a, b) => a.v - b.v)[0]!;
  if (v.rerollsLeft && poor.v < .9) return { type: 'reroll', playerId: top(poor.p.ids, id => -roleValue(P(id))).x };
  return { type: 'pick', playerId: top(open[0]!.ids, id => fitValue(P(id), v.lineup, v.coachId) + off(rng, MISJUDGE.dream)).x };
};

/** What one more point of each stat is worth to a position. */
const weights = new Map<Pos, Record<StatKey, number>>();
function weight(pos: Pos) {
  let w = weights.get(pos); if (w) return w;
  const at = (k?: StatKey) => roleValue({ id: '', name: '', schoolId: '', pos, total: 18, stats: Object.fromEntries(STATS.map(s => [s, s === k ? 4 : 3])) as Player['stats'] });
  weights.set(pos, w = Object.fromEntries(STATS.map(k => [k, at(k) - at()])) as Record<StatKey, number>); return w;
}
const mean = (k: StatKey) => { let n = 0; for (const p of db.players.values()) n += p.stats[k]; return n / db.players.size; };
/** `hero` is the character this team rebuilds. */
export const decideCreate = (hero: Player): Decide => (step, view, rng) => {
  const v = view as CreateView;
  if (step === 'setup') return { type: 'setup', name: hero.name, pos: hero.pos };
  if (step === 'spin') return { type: 'spin' };
  if (step === 'sign') return { type: 'offer', schoolId: v.offers![0]!.schoolId };
  const p = db.players.get(v.landed!)!, w = weight(hero.pos), stats = v.remaining.filter(k => !isBody(k)) as StatKey[], body = v.remaining.find(isBody); if (!stats.length) return { type: 'take', key: body! };
  const best = top(stats, k => w[k] * (p.stats[k] - mean(k)) + off(rng, MISJUDGE.create));
  // a poor match is where height and weight cost him least
  if (body && best.v < 1.5) return { type: 'take', key: body };
  return v.rerollsLeft && best.v < 1.5 ? { type: 'reroll' } : { type: 'take', key: best.x };
};
