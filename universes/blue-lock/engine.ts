/**
 * The match engine: five against five, no goalkeepers, on a small pitch.
 * It moves ten players and a ball in steps of a fifth of a second. Every decision comes from attributes, tactics, chemistry and seeded chance,
 * so the same teams with the same seed always play the same match. It knows nothing about drawing.
 */
import { makeRng } from '../../shared/rng.ts';
import { ATTRS, beats, FORMATIONS, linkBetween, onPitch, rate, TACTICS, type Attr, type Pos, type Side, type Tactic, type Trait } from './rules.ts';

export const PITCH = { L: 44, W: 28, GOAL: 3.4 }, DT = .2, HALF = 120, EXTRA = 90;
export type EventType = 'kickoff' | 'pass' | 'key' | 'run' | 'dribble' | 'shot' | 'goal' | 'miss' | 'block' | 'tackle' | 'intercept' | 'half' | 'extra' | 'end';
/** p and q are places in the ten players: 0 to 4 for the first team, 5 to 9 for the second. */
export interface Ev { t: number; type: EventType; side: 0 | 1; p?: number; q?: number; x: number; y: number; /** metres to goal, for shots */ d?: number; /** solo, combo, cross, first time, forced */ how?: string; score?: [number, number] }
export interface Line { goals: number; assists: number; shots: number; onTarget: number; passes: number; completed: number; dribbles: number; tackles: number; intercepts: number; blocks: number; lost: number; rating: number }
export interface Match {
  teams: [Side, Side]; seed: string; seconds: number; half: number; extra: boolean; /** decided by shots on target after extra time */ decided: boolean;
  /** ball owner (-1 none), ball x, y, height, then x, y of ten players, in decimetres, once every DT */ frames: number[]; events: Ev[]; score: [number, number]; winner: 0 | 1 | null; lines: Line[]; possession: [number, number]; ratings: [number, number]; best: number;
}
export const FRAME = 24;
interface Man { i: number; side: 0 | 1; pos: Pos; hx: number; hy: number; x: number; y: number; vx: number; vy: number; a: Record<Attr, number>; tr: Set<Trait>; stun: number; run: number; rx: number; ry: number; cool: number; since: number; safe: number; form: number; head: [number, number]; ran: number }
interface Flight { shot: boolean; from: Man; to?: Man; x0: number; y0: number; x1: number; y1: number; t: number; T: number; high: boolean; goal?: boolean; tried: Set<number>; key?: boolean; d?: number }

const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v, hyp = (x: number, y: number) => Math.sqrt(x * x + y * y);
/** 50 becomes 0 and 100 becomes 1. */
const unit = (v: number) => clamp((v - 50) / 50, 0, 1.05), odds = (v: number) => 1 / (1 + Math.exp(-v));

export function simulate(teams: [Side, Side], seed: string, o: { knockout?: boolean; record?: boolean } = {}): Match {
  const rng = makeRng(`bl:${seed}`), { L, W, GOAL } = PITCH, record = o.record !== false;
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(6.283185307179586 * rng());
  const tac = teams.map(t => TACTICS[t.tactic]) as [Tactic, Tactic], edge = [0, 1].map(s => beats(teams[s]!.tactic, teams[1 - s]!.tactic) ? 2.5 : 0);
  const men: Man[] = teams.flatMap((t, s) => { const eff = onPitch(t), day = gauss() * 1.6; return t.players.map((p, k): Man => { const [pos, hx, hy] = FORMATIONS[t.formation].slots[k]!, form = clamp(gauss() * 2.4, -5, 5) + day;
    const a = Object.fromEntries(ATTRS.map(x => [x, eff[k]![x] + form + edge[s]!])) as Record<Attr, number>; return { i: s * 5 + k, side: s as 0 | 1, pos, hx, hy, x: 0, y: 0, vx: 0, vy: 0, a, tr: new Set(p.traits), stun: 0, run: 0, rx: 0, ry: 0, cool: 0, since: 0, safe: 0, form, head: [1, 0], ran: -9 }; }); });
  const link = men.map(m => men.map(n => m.side === n.side && m !== n ? linkBetween(teams[m.side].players[m.i % 5]!.id, teams[n.side].players[n.i % 5]!.id)?.power ?? 0 : 0));
  const lines = men.map((): Line => ({ goals: 0, assists: 0, shots: 0, onTarget: 0, passes: 0, completed: 0, dribbles: 0, tackles: 0, intercepts: 0, blocks: 0, lost: 0, rating: 0 }));
  const frames: number[] = [], events: Ev[] = [], score: [number, number] = [0, 0], held = [0, 0];
  let t = 0, began = 0, owner: Man | null = null, fly: Flight | null = null, bx = L / 2, by = W / 2, bz = 0, bvx = 0, bvy = 0, last: 0 | 1 = 0, pause = 0, kick: 0 | 1 = rng() < .5 ? 0 : 1, passer: { m: Man; t: number } | null = null, chain = 0, end = HALF * 2, half = false, extra = false, decided = false, scorer: Man | null = null, over = false, resume: (() => void) | null = null;

  const up = (m: { side: 0 | 1 }, x: number) => m.side ? L - x : x; // distance from the own goal line
  const gx = (s: 0 | 1) => s ? 0 : L; // the goal a side attacks
  const toGoal = (s: 0 | 1, x: number, y: number) => hyp(gx(s) - x, W / 2 - y);
  const foes = (s: 0 | 1) => s ? men.slice(0, 5) : men.slice(5), mates = (m: Man) => (m.side ? men.slice(5) : men.slice(0, 5)).filter(x => x !== m);
  const ev = (type: EventType, m: Man | null, q?: Man, more: Partial<Ev> = {}) => { events.push({ t: Math.round(t * 10) / 10, type, side: m ? m.side : last, ...(m ? { p: m.i } : {}), ...(q ? { q: q.i } : {}), x: Math.round(bx * 10) / 10, y: Math.round(by * 10) / 10, ...more }); };
  const tired = (m: Man) => 1 - .15 * Math.min(1.2, t / (HALF * 2)) * tac[m.side].tire * (m.tr.has('engine') ? .5 : 1);
  const pace = (m: Man) => (3.7 + 4.9 * unit(m.a.speed + (m.run > 0 && m.tr.has('sprinter') ? 6 : 0))) * tired(m);
  const nearest = (list: Man[], x: number, y: number) => { let b = list[0]!, d = 1e9; for (const m of list) { const k = hyp(m.x - x, m.y - y); if (k < d) { d = k; b = m; } } return { m: b, d }; };
  /** How dangerous it is to have the ball here, 0 to 1. */
  const threat = (s: 0 | 1, x: number, y: number) => Math.exp(-Math.max(0, toGoal(s, x, y) - 3) / 11);
  const pressure = (m: Man) => foes(m.side).reduce((n, f) => n + (f.stun > 0 ? 0 : Math.max(0, 1 - hyp(f.x - m.x, f.y - m.y) / 2.6)), 0);
  /** Distance from a point to the line between two others, and how far along it lies. */
  const along = (px: number, py: number, x0: number, y0: number, x1: number, y1: number) => { const dx = x1 - x0, dy = y1 - y0, k = clamp(((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy || 1), 0, 1); return { d: hyp(px - x0 - k * dx, py - y0 - k * dy), k }; };

  function line(first: 0 | 1) { // everyone back to his place for a kick-off
    for (const m of men) { const x = Math.min(.47, m.hx * .62) * L; m.x = m.side ? L - x : x; m.y = m.hy * W; m.vx = m.vy = m.stun = m.run = m.safe = 0; }
    const s = men.filter(m => m.side === first).sort((a, b) => b.hx - a.hx)[0]!; s.x = L / 2; s.y = W / 2; owner = s; s.cool = .4; s.since = 0; fly = null; bx = L / 2; by = W / 2; bz = 0; last = first; began = t; passer = null; chain = 0; ev('kickoff', s);
  }
  function take(m: Man) { if (last !== m.side) { passer = null; chain = 0; } owner = m; fly = null; last = m.side; bz = 0; m.since = 0; m.run = 0; m.cool = Math.max(.2, .55 - .35 * unit(m.a.pass)); m.safe = Math.max(m.safe, .3); }
  function loose(vx: number, vy: number) { owner = null; fly = null; bvx = vx; bvy = vy; bz = 0; }

  /** Chance that a shot from here is on target and gets through. */
  function shotOdds(m: Man) {
    const d = toGoal(m.side, m.x, m.y), dx = Math.abs(gx(m.side) - m.x), first = m.since < .5 && passer && passer.m !== m;
    const skill = m.a.shoot + (d < 11 && m.tr.has('finisher') ? 5 : 0) + (d >= 11 && m.tr.has('longshot') ? 6 : 0) + (first && m.tr.has('volley') ? 7 : 0);
    const fed = passer && passer.m !== m && m.since < 1.4 ? 1.45 - .7 * unit(passer.m.a.pass) : 1; // a good pass makes the shot easier
    const sigma = (.15 + .72 * (1 - unit(skill))) * fed * (1.5 - .78 * unit(m.a.offense)) * (1 + (1.2 - 1.1 * unit(m.a.offense)) * Math.min(1.5, pressure(m))) * (first && !m.tr.has('volley') ? 1.15 : 1), halfAngle = Math.atan2(GOAL / 2 * dx / Math.max(.5, d), Math.max(.5, d));
    const z = halfAngle / sigma, on = z < 3 ? Math.tanh(z * .9) : 1; let through = 1;
    for (const f of foes(m.side)) { const q = along(f.x, f.y, m.x, m.y, gx(m.side), W / 2); if (q.d < 1.2 && q.k > .02) through *= 1 - (.3 + .45 * unit(f.a.defense)) * (1 - q.d / 1.7) * (m.tr.has('curve') ? .65 : 1); }
    return { d, sigma, p: on * through, first: !!first };
  }
  function shoot(m: Man, o: ReturnType<typeof shotOdds>) {
    const err = gauss() * o.sigma, aim = (rng() - .5) * GOAL * .45, ty = W / 2 + aim + o.d * Math.tan(clamp(err, -.9, .9)), high = Math.abs(gauss()) * o.sigma * o.d > 2.6, goal = Math.abs(ty - W / 2) < GOAL / 2 && !high, speed = 17 + 9 * unit(m.a.shoot), l = lines[m.i]!;
    l.shots++; if (goal) l.onTarget++; bx = m.x; by = m.y;
    ev('shot', m, undefined, { d: Math.round(o.d), how: o.first ? 'first' : chain >= 3 ? 'combo' : lines[m.i]!.dribbles && t - m.ran < 3 ? 'solo' : o.d > 13 ? 'long' : 'open' });
    fly = { shot: true, from: m, x0: m.x, y0: m.y, x1: gx(m.side), y1: clamp(ty, .3, W - .3), t: 0, T: hyp(gx(m.side) - m.x, ty - m.y) / speed, high, goal, tried: new Set(), d: o.d }; owner = null;
  }
  function pass(m: Man, r: Man, high: boolean, key: boolean) {
    const s = 10.5 + 8.1 * unit(m.a.pass), d0 = hyp(r.x - m.x, r.y - m.y), lead = Math.min(1.1, d0 / s), w = 2.9 * Math.max(.06, .94 - unit(m.a.pass + (m.tr.has('playmaker') ? 4 : 0) + link[m.i]![r.i]! * 1.5)) * (1 + .35 * pressure(m)) * d0 / 8;
    const x = clamp(r.x + r.vx * lead + gauss() * w, 1, L - 1), y = clamp(r.y + r.vy * lead + gauss() * w, 1, W - 1), d = hyp(x - m.x, y - m.y);
    fly = { shot: false, from: m, to: r, x0: m.x, y0: m.y, x1: x, y1: y, t: 0, T: Math.max(.2, d / (high ? s * .82 : s)), high, tried: new Set(), key }; owner = null; lines[m.i]!.passes++; bx = m.x; by = m.y; ev(key ? 'key' : 'pass', m, r, d0 > 14 ? { how: 'long' } : {});
  }
  /** The man on the ball weighs a shot, every pass and a dribble, then does what looks best to him. */
  function decide(m: Man) {
    const T = tac[m.side], shot = shotOdds(m), king = m.tr.has('king'), here = threat(m.side, m.x, m.y), press = pressure(m), luck = (s = .16) => 1 + gauss() * s, late = extra ? 1.15 : 1;
    let best = -1, act: () => void = () => {};
    const want = (u: number, f: () => void) => { if (u > best) { best = u; act = f; } };
    if (shot.d < 21 && t - began > 3) want(shot.p * (shot.d < 8 ? 1.5 : shot.d < 14 ? 1.45 : 1.25) * (.8 + .22 * unit(m.a.offense)) * T.shoot * late * (king ? 1.25 : 1) * luck(), () => shoot(m, shot));
    for (const r of mates(m)) {
      const d = hyp(r.x - m.x, r.y - m.y); if (d < 2.5 || d > 27 || r.stun > 0) continue; const high = d > 13; let cut = 1;
      for (const f of foes(m.side)) { const q = along(f.x, f.y, m.x, m.y, r.x + r.vx * .5, r.y + r.vy * .5); if (q.k > .08) cut *= 1 - Math.max(0, 1 - q.d / (high ? 1.5 : 2)) * (high && q.k < .8 ? .25 : .75) * (.55 + .45 * unit(f.a.defense)); }
      const ok = cut * (1 - (1.02 - unit(m.a.pass)) * d / 26), open = Math.min(1, nearest(foes(m.side), r.x, r.y).d / 5), there = threat(m.side, r.x, r.y);
      const gain = there * (.55 + .5 * open) * (.7 + .4 * unit(r.a.offense)) + .1 * open + (r.run > 0 ? .1 : 0), u = (ok * gain - (1 - ok) * here * .45 + .05 * press) * T.pass * (m.tr.has('playmaker') ? 1.14 : 1) * (king ? .72 : 1) * (1 + link[m.i]![r.i]! * .07) * (passer?.m === r && t - passer.t < 2 ? .85 : 1);
      want(u * luck(), () => pass(m, r, high, there > here + .13 && there > .3));
    }
    // dribble: the best of a few directions
    const base = Math.atan2(W / 2 + (m.pos !== 'DEF' && Math.abs(m.hy - .5) >= .3 && toGoal(m.side, m.x, m.y) > 13 ? (m.hy - .5) * W * .6 : 0) - m.y, gx(m.side) - m.x); let dir = base, val = -9;
    for (const da of [0, .5, -.5, 1, -1, 1.6, -1.6]) { const x = m.x + Math.cos(base + da) * 3.2, y = m.y + Math.sin(base + da) * 3.2; if (x < .8 || x > L - .8 || y < .8 || y > W - .8) continue; const n = nearest(foes(m.side), x, y), v = threat(m.side, x, y) + Math.min(.22, n.d * .055) - Math.abs(da) * .02; if (v > val) { val = v; dir = base + da; } }
    const f = nearest(foes(m.side), m.x + Math.cos(dir) * 1.5, m.y + Math.sin(dir) * 1.5), keep = f.d > 3 ? .95 : odds((m.a.dribble + (m.tr.has('dribbler') ? 5 : 0) - f.m.a.defense + 9) / 9);
    want(keep * (threat(m.side, m.x + Math.cos(dir) * 3.2, m.y + Math.sin(dir) * 3.2) + .04) * (.62 + .42 * unit(m.a.dribble)) * T.dribble * (m.tr.has('dribbler') ? 1.18 : 1) * (king ? 1.15 : 1) * (m.since > 3.5 ? .7 : 1) * luck(), () => { m.head = [Math.cos(dir), Math.sin(dir)]; m.cool = .35 + rng() * .35; });
    if (best < 0) { m.head = [Math.cos(dir), Math.sin(dir)]; m.cool = .4; } else act();
  }
  function goal(m: Man) {
    score[m.side]++; lines[m.i]!.goals++; const by5 = passer && passer.m !== m && t - passer.t < 8 ? passer.m : undefined; if (by5) lines[by5.i]!.assists++;
    scorer = m; ev('goal', m, by5, { d: Math.round(fly!.d!), how: events.findLast((e: Ev) => e.type === 'shot')?.how, score: [...score] }); const s = m.side; bvx = bvy = 0; owner = null; fly = null; bx = gx(s) + (s ? -.9 : .9);
    if (extra) { over = true; pause = 3; resume = null; } else { pause = 3.6; resume = () => { scorer = null; line(s ? 0 : 1); }; }
  }

  /* ---------- movement ---------- */
  function move(m: Man, x: number, y: number, k = 1) {
    if (m.stun > 0) { m.stun -= DT; m.vx *= .4; m.vy *= .4; } else { const dx = x - m.x, dy = y - m.y, d = hyp(dx, dy), v = Math.min(pace(m) * k, d / DT / 2.2), nx = d > .05 ? dx / d * v : 0, ny = d > .05 ? dy / d * v : 0, g = .45 + .2 * unit(m.a.speed); m.vx += (nx - m.vx) * g; m.vy += (ny - m.vy) * g; }
    m.x = clamp(m.x + m.vx * DT, .4, L - .4); m.y = clamp(m.y + m.vy * DT, .4, W - .4);
  }
  function step() {
    const att = last, ball = up({ side: att }, bx) / L, chasing = !owner && !fly;
    for (const s of [0, 1] as const) {
      const team = s ? men.slice(5) : men.slice(0, 5), T = tac[s], mine = s === att && !chasing;
      if (scorer) { const hero: Man = scorer; for (const m of team) m.side === hero.side ? move(m, hero === m ? clamp(m.x + (m.side ? 1 : -1) * 3, 6, L - 6) : hero.x + (m.i % 5 - 2) * 1.1, hero === m ? (m.y < W / 2 ? 2.5 : W - 2.5) : hero.y + (m.i % 2 ? 1.2 : -1.2), hero === m ? .8 : .9) : move(m, m.x + (up(m, m.x) > m.hx * L * .6 ? m.side ? 1 : -1 : 0), m.y, .3); continue; }
      if (chasing) { const two = [...team].sort((a, b) => hyp(a.x - bx, a.y - by) - hyp(b.x - bx, b.y - by)); two.forEach((m, k) => k < 2 ? move(m, bx + bvx * .3, by + bvy * .3) : move(m, home(m, ball), m.hy * W, .7)); continue; }
      if (mine) for (const m of team) {
        if (m === owner) { const f = nearest(foes(s), m.x, m.y); move(m, m.x + m.head[0] * 5, m.y + m.head[1] * 5, f.d < 2 ? .8 : .88); m.since += DT; continue; }
        if (fly?.to === m) { move(m, fly.x1, fly.y1); continue; }
        if (m.run > 0) { m.run -= DT; move(m, m.rx, m.ry); continue; }
        const rate = (m.pos === 'DEF' ? .05 : .2) * T.runs * (.8 + .43 * unit(m.a.offense)) * (m.tr.has('vision') ? 1.6 : 1); // runs into space, per second
        if (owner && ball > .28 && t - m.ran > 4 && rng() < rate * DT) {
          let bv = -1; for (let k = 0, tries = 3 + Math.round(3.5 * unit(m.a.offense)); k < tries; k++) { const x = (s ? -1 : 1) * (4 + rng() * 9) + m.x, y = m.y + (rng() - .5) * 14; if (x < 2 || x > L - 2 || y < 2 || y > W - 2) continue; const v = threat(s, x, y) + Math.min(5, nearest(foes(s), x, y).d) * .09; if (v > bv) { bv = v; m.rx = x; m.ry = y; } }
          if (bv > .35) { m.run = 1.6; m.ran = t; if (threat(s, m.rx, m.ry) > .3) events.push({ t: Math.round(t * 10) / 10, type: 'run', side: s, p: m.i, x: Math.round(m.x * 10) / 10, y: Math.round(m.y * 10) / 10 }); continue; }
        }
        const f = nearest(foes(s), m.x, m.y), away = f.d < 2.5 ? (2.5 - f.d) * .8 : 0; // drift out of cover
        move(m, home(m, ball) + (m.x - f.m.x) / (f.d || 1) * away, clamp(m.hy * W + (by - W / 2) * .12 + (m.y - f.m.y) / (f.d || 1) * away * 1.6 + Math.sin(t * .7 + m.i * 2) * 1.6, 1.5, W - 1.5), .72);
      } else {
        const tx = owner ? owner.x : fly?.x1 ?? bx, ty = owner ? owner.y : fly?.y1 ?? by, own = gx(s ? 0 : 1), away = Math.abs(tx - own), high = T.line > .6, free = new Set(team.filter(m => m.stun <= 0));
        // the last man covers the goal, the nearest press, the rest mark
        const guard = [...free].sort((a, b) => up(a, a.x) - up(b, b.x) - (a.pos === 'DEF' ? 3 : 0) + (b.pos === 'DEF' ? 3 : 0))[0];
        const press = [...free].filter(m => m !== guard || away < 7).sort((a, b) => hyp(a.x - tx, a.y - ty) - hyp(b.x - tx, b.y - ty)).slice(0, away > 17 ? T.pressers : 1), range = 8 + T.line * 26 + (T.pressers > 1 ? 8 : 0);
        for (const m of press) { free.delete(m); if (away > range + 10) move(m, own + (tx - own) * .72, W / 2 + (ty - W / 2) * .7, .7); else { const k = 1.1 / Math.max(1, away); move(m, tx + (own - tx) * k + (owner ? owner.vx * .3 : 0), ty + (W / 2 - ty) * k + (owner ? owner.vy * .3 : 0)); } }
        if (guard && free.has(guard)) { free.delete(guard); const k = clamp(.2 + T.line * .22 + (away < 14 ? -.02 : .06), .16, .55), depth = Math.max(2.2, away * k); move(guard, own + (tx - own) / Math.max(1, away) * depth, W / 2 + (ty - W / 2) * depth / Math.max(1, away), .95); }
        const danger = foes(s).filter(x => x !== owner).sort((a, b) => threat(b.side, b.x, b.y) - threat(a.side, a.x, a.y));
        for (const x of danger) { if (!free.size) break; const m = nearest([...free], x.x, x.y).m; free.delete(m); const k = .14 + (1 - T.line) * .16; move(m, x.x + (own - x.x) * k, x.y + (W / 2 - x.y) * k + (ty - x.y) * .08, .9); }
        for (const m of free) move(m, home(m, ball), m.hy * W, .7);
        for (const m of team) if (m.stun > 0) move(m, m.x, m.y);
      }
    }
    for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) { const a = men[i]!, b = men[j]!, dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy); if (d < .9 && d > 0) { const k = (.9 - d) / 2 / d; a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k; } }
    for (const m of men) { m.x = clamp(m.x, .4, L - .4); m.y = clamp(m.y, .4, W - .4); }
  }
  /** Where a man stands when he has nothing better to do. */
  const home = (m: Man, ball: number) => { const own = m.side === last ? ball : 1 - ball, x = clamp(m.hx * .55 + own * .45 + (m.side === last ? .06 : -.08) + (tac[m.side].line - .5) * .14, .06, .93) * L; return m.side ? L - x : x; };

  function contest() { // tackles on the man with the ball
    const m = owner!; if (m.safe > 0) { m.safe -= DT; return; }
    for (const f of foes(m.side)) { if (f.stun > 0) continue; const d = hyp(f.x - m.x, f.y - m.y); if (d > 1.5 || rng() > 1.35 * DT) continue;
      const win = odds((f.a.defense + (f.tr.has('tackler') ? 5 : 0) - m.a.dribble - (m.tr.has('dribbler') ? 5 : 0) + 5) / 14);
      if (rng() < win) { lines[f.i]!.tackles++; lines[m.i]!.lost++; m.stun = .5; bx = m.x; by = m.y; ev('tackle', f, m); if (rng() < .7) { take(f); f.safe = .6; } else { last = f.side; loose((rng() - .5) * 8, (rng() - .5) * 8); } return; }
      f.stun = .75 + rng() * .4; m.safe = .55; m.ran = t; lines[m.i]!.dribbles++; bx = m.x; by = m.y; ev('dribble', m, f); m.head = [m.head[0], m.head[1]]; return;
    }
  }
  function flight() {
    const f = fly!; f.t += DT; const k = Math.min(1, f.t / f.T), px = bx, py = by; bx = f.x0 + (f.x1 - f.x0) * k; by = f.y0 + (f.y1 - f.y0) * k; bz = f.shot ? f.high ? 3 * k : .9 * k : f.high ? 9.6 * k * (1 - k) : 0;
    for (const m of foes(f.from.side)) {
      if (m.stun > 0 || f.tried.has(m.i)) continue; const q = along(m.x, m.y, px, py, bx, by), reach = f.shot ? 1 : m.tr.has('interceptor') ? 1.45 : 1.1;
      if (q.d > reach || (f.t < .25 && hyp(m.x - f.x0, m.y - f.y0) < 1) || (f.high && !f.shot && bz > (m.tr.has('aerial') ? 2.3 : 1.7))) continue; f.tried.add(m.i);
      const chance = f.shot ? f.high && k > .5 ? 0 : (.36 + .52 * unit(m.a.defense)) * (1 - q.d / 1.7) * (f.from.tr.has('curve') ? .65 : 1) : (.2 + .55 * unit(m.a.defense)) * (1 - q.d / (reach * 2)) * (1.65 - 1.06 * unit(f.from.a.pass));
      if (rng() >= chance) continue; bx = m.x; by = m.y;
      if (f.shot) { lines[m.i]!.blocks++; ev('block', m, f.from); last = m.side; if (rng() < .4) { take(m); m.safe = .5; } else loose((rng() - .5) * 12 + (m.side ? -4 : 4), (rng() - .5) * 14); return; }
      lines[m.i]!.intercepts++; lines[f.from.i]!.lost++; take(m); m.safe = .5; ev('intercept', m, f.from); return;
    }
    if (k < 1) return;
    if (f.shot) { if (f.goal) return goal(f.from); const s = f.from.side; ev('miss', f.from, undefined, { d: Math.round(f.d!), how: f.high ? 'over' : 'wide' }); owner = null; fly = null; pause = 1.4; const k5: Man = men.filter(m => m.side !== s).sort((a, b) => a.hx - b.hx)[0]!; resume = () => { k5.x = gx(s) + (s ? 1.5 : -1.5); k5.y = W / 2; k5.vx = k5.vy = 0; k5.stun = 0; bx = k5.x; by = k5.y; take(k5); passer = null; chain = 0; k5.safe = 1.2; }; return; }
    const r = f.to!, d = hyp(r.x - bx, r.y - by), foe = nearest(foes(r.side), bx, by);
    if (d < 2.1 && r.stun <= 0 && (foe.d > d - .2 || rng() < (f.high && r.tr.has('aerial') ? .8 : .5)) && rng() < .9 + .1 * unit(r.a.dribble) - (f.high ? .1 * (1 - unit(r.a.dribble)) : 0)) { lines[f.from.i]!.completed++; const c = chain + 1; take(r); chain = c; passer = { m: f.from, t }; if (f.key) r.cool = .2; return; }
    lines[f.from.i]!.lost++; loose((f.x1 - f.x0) / f.T * .22, (f.y1 - f.y0) / f.T * .22);
  }

  line(kick); let guardTicks = 0;
  while (guardTicks++ < 4000) {
    if (record) { const o = owner as Man | null; frames.push(o ? o.i : -1, Math.round(bx * 10), Math.round(by * 10), Math.round(bz * 10)); for (const m of men) frames.push(Math.round(m.x * 10), Math.round(m.y * 10)); }
    t += DT; held[last]! += DT;
    if (pause > 0) { pause -= DT; step(); if (pause <= 0) { if (over) break; const r = resume as (() => void) | null; resume = null; r?.(); } continue; }
    if (!half && t >= HALF && !fly) { half = true; ev('half', null, undefined, { score: [...score] }); kick = kick ? 0 : 1; owner = null; loose(0, 0); pause = 1.6; resume = () => line(kick); continue; }
    if (t >= end && !fly) {
      if (o.knockout && score[0] === score[1] && !extra) { extra = true; end = t + EXTRA; ev('extra', null, undefined, { score: [...score] }); owner = null; loose(0, 0); pause = 1.6; resume = () => line(kick); continue; }
      break;
    }
    step();
    if (owner) { const m: Man = owner; bx = m.x + m.vx * .06 + m.head[0] * .45; by = m.y + m.vy * .06 + m.head[1] * .45; contest(); if (owner === m) { m.cool -= DT; if (m.cool <= 0) decide(m); } }
    else if (fly) flight();
    else { bx = clamp(bx + bvx * DT, .5, L - .5); by = clamp(by + bvy * DT, .5, W - .5); bvx *= .8; bvy *= .8; const n = nearest(men.filter(m => m.stun <= 0), bx, by); if (n.d < 1) { if (n.m.side !== last) passer = null; take(n.m); } }
  }
  const target = (s: number) => lines.slice(s * 5, s * 5 + 5).reduce((n, l) => n + l.onTarget * 100 + l.shots, 0); let winner: 0 | 1 | null = score[0] === score[1] ? null : score[0] > score[1] ? 0 : 1;
  if (winner === null && o.knockout) { decided = true; const a = target(0), b = target(1); winner = a === b ? rng() < .5 ? 0 : 1 : a > b ? 0 : 1; }
  ev('end', null, undefined, { score: [...score] });
  lines.forEach((l, i) => { l.rating = Math.round(clamp(6 + l.goals * 1.1 + l.assists * .7 + l.dribbles * .1 + l.tackles * .18 + l.intercepts * .18 + l.blocks * .22 + l.onTarget * .1 + l.completed * .02 - l.lost * .06 + (winner === null ? 0 : winner === (i < 5 ? 0 : 1) ? .3 : -.2), 3, 10) * 10) / 10; });
  const sum = held[0]! + held[1]!, p0 = Math.round(held[0]! / sum * 100);
  return { teams, seed, seconds: Math.round(t * 10) / 10, half: events.find(e => e.type === 'half')?.t ?? HALF, extra, decided, frames, events, score, winner, lines, possession: [p0, 100 - p0], ratings: [rate(teams[0]).overall, rate(teams[1]).overall], best: lines.reduce((b, l, i) => l.rating > lines[b]!.rating ? i : b, 0) };
}
