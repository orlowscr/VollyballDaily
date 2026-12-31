/**
 * The only match engine. Pure and deterministic: the same teams, seed and format always give the same match,
 * so "instant" results and the animated replay can never disagree.
 */
import type { Gameplan, MatchEvent, MatchResult, Player, PlayerLine, Rally, Side, Slot, TeamSetup } from './types.ts';
import { db } from './db.ts';
import { makeRng } from './rng.ts';
import { teamErrors } from './roster.ts';
import { prepareTeam, unit, type Prepared, type SkillSet } from './synergy.ts';

export const ENGINE_VERSION = 3;
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const logit = (p: number) => Math.log(p / (1 - p));
/** Moves a base probability by a skill difference. SCALE is the single "how much does skill matter" dial. */
const SCALE = 27;
const odds = (base: number, diff: number) => 1 / (1 + Math.exp(-(logit(base) + diff / SCALE)));

interface TeamState {
  setup: TeamSetup; prep: Prepared; plan: Gameplan; byId: Map<string, Player>;
  order: string[]; // rotation spots 1..6, index 0 serves
  energy: Map<string, number>; libero?: string; bench?: string; benchFor?: string; benchUsed: boolean; timeouts: number; run: number;
}
export function simulateMatch(home: TeamSetup, away: TeamSetup, bestOf: 1 | 3 | 5, seed: string, /** points a set is played to */ points: 15 | 25 = 25): MatchResult {
  for (const t of [home, away]) { const e = teamErrors(t); if (e.length) throw new Error(`${t.name}: ${e.join('; ')}`); }
  const rng = makeRng(seed), B = db.config.balance;
  const init = (t: TeamSetup, o: TeamSetup): TeamState => {
    const sub = t.lineup.find(l => l.slot === 'SUB')!.player;
    return { setup: t, prep: prepareTeam(t, o.plan), plan: db.plans.get(t.plan)!, byId: new Map(t.lineup.map(l => [l.player.id, l.player])), order: [],
      energy: new Map(t.lineup.map(l => [l.player.id, 100])), libero: sub.pos === 'LI' ? sub.id : undefined, bench: sub.pos === 'LI' ? undefined : sub.id, benchUsed: false, timeouts: 2, run: 0 };
  };
  const T: [TeamState, TeamState] = [init(home, away), init(away, home)];
  const lines = new Map<string, PlayerLine>(); // keyed side:id, since both teams may field the same character
  ([0, 1] as Side[]).forEach(side => T[side].byId.forEach((_, id) => lines.set(side + id, { id, side, points: 0, kills: 0, attempts: 0, attackErrors: 0, blocks: 0, aces: 0, serves: 0, serveErrors: 0, digs: 0, receptions: 0, goodReceptions: 0, receptionErrors: 0, assists: 0, rating: 0, energy: 100 })));
  const L = (s: Side, id: string) => lines.get(s + id)!;
  const rallies: Rally[] = [], sets: [number, number][] = [], won: [number, number] = [0, 0];
  let momentum = 0, score: [number, number] = [0, 0], setNo = 0, longest = 0;
  const deciding = () => won[0] + won[1] === bestOf - 1, target = () => bestOf === 5 && deciding() ? 15 : points;

  /** Situational multiplier shared by all of a side's skills this rally. */
  const situ = (s: Side) => {
    const c = T[s].prep.coach.passive, d = score[s] - score[1 - s as Side]; let m = 1 + B.momentum * (s ? -momentum : momentum);
    if (c.kind === 'comeback' && d <= -3) m += c.value;
    if (c.kind === 'frontrunner' && d > 0) m += c.value;
    if (c.kind === 'lateSet' && Math.max(...score) >= target() - (target() === 15 ? 2 : 5)) m += c.value;
    if (c.kind === 'adapt') m += c.value * Math.min(setNo, 3);
    if (c.kind === 'underdog' && T[s].prep.report.overall < T[1 - s as Side].prep.report.overall) m += c.value;
    return m;
  };
  let sm: [number, number] = [1, 1];
  const sk = (s: Side, id: string, k: keyof SkillSet) => T[s].prep.skills.get(id)![k] * (1 - B.fatigueMax * (1 - T[s].energy.get(id)! / 100)) * sm[s];
  const tire = (s: Side, id: string, cost: number) => {
    const t = T[s], c = t.prep.coach.passive, sta = t.prep.skills.get(id)!.stamina;
    const f = (1.75 - sta / 80) * t.plan.fatigue * (c.kind === 'freshLegs' ? 1 - c.value : 1);
    t.energy.set(id, Math.max(0, t.energy.get(id)! - cost * Math.max(.25, f)));
  };
  const front = (i: number) => i >= 1 && i <= 3;
  /** Players on court with the libero standing in for a back-row middle who is not serving. */
  const court = (s: Side, serving: boolean) => T[s].order.map((id, i) => T[s].libero && !front(i) && !(serving && i === 0) && T[s].byId.get(id)!.pos === 'MB' ? T[s].libero! : id);
  const spotXY = (s: Side, i: number): [number, number] => { // base coordinates for a rotation spot
    const x = front(i) ? 7.4 : 2.6, y = [8, 8, 4.5, 1, 1, 4.5][i]!; return s === 0 ? [x, y] : [18 - x, 9 - y]; };
  const rnd = (n: number) => Math.round(n * 10) / 10;
  const landing = (s: Side): [number, number] => { const x = rng.range(1, 8), y = rng.range(.6, 8.4); return s === 0 ? [rnd(x), rnd(y)] : [rnd(18 - x), rnd(y)]; };

  function playRally(server: Side): { winner: Side; events: MatchEvent[]; on: [string[], string[]]; touches: number } {
    const ev: MatchEvent[] = [], on: [string[], string[]] = [court(0, server === 0), court(1, server === 1)];
    sm = [situ(0), situ(1)];
    const pt = (side: Side, r: string, p?: string) => { ev.push({ t: 'point', side, r, ...(p ? { p } : {}) }); return { winner: side, events: ev, on, touches }; };
    let touches = 0;
    const recv = (1 - server) as Side, sid = on[server][0]!, sv = T[server], plan = sv.plan;
    // --- serve
    L(server, sid).serves++; tire(server, sid, .5);
    const serve = sk(server, sid, 'serve'), steady = sv.prep.coach.passive.kind === 'steadyServe' ? 1 - sv.prep.coach.passive.value : 1;
    if (rng() < odds(.12, -(serve - 66) * .55) * (1 + plan.serveRisk * .55) * steady) {
      L(server, sid).serveErrors++; ev.push({ t: 'serve', side: server, p: sid, r: 'error', to: rng() < .5 ? [9, rnd(rng.range(1, 8))] : [recv ? 18.8 : -.8, rnd(rng.range(0, 9))] });
      return pt(recv, 'serveError', sid);
    }
    const spot = landing(recv), passers = on[recv].map((id, i) => ({ id, i })).filter(x => { const pos = T[recv].byId.get(x.id)!.pos; return pos === 'LI' || pos === 'OH' || (!T[recv].libero && pos === 'OPP'); }) // without a libero the opposite helps out and the middle hides;
    const passer = rng.weighted(passers, x => { const [a, b] = spotXY(recv, x.i); return (T[recv].byId.get(x.id)!.pos === 'LI' ? 1.05 : 1) / (1.5 + Math.hypot((a - spot[0]) * .5, b - spot[1])) / (sk(recv, x.id, 'receive') / 70); }).id;
    const pl = L(recv, passer); pl.receptions++; tire(recv, passer, .45);
    const push = (serve - sk(recv, passer, 'receive')) + plan.serveRisk * 5;
    if (rng() < odds(.056, push * 1)) {
      L(server, sid).aces++; L(server, sid).points++; pl.receptionErrors++;
      ev.push({ t: 'serve', side: server, p: sid, r: 'ace', to: spot }, { t: 'receive', side: recv, p: passer, r: 'fail', to: spot }); return pt(server, 'ace', sid);
    }
    let q = clamp(.67 - push / 82 + rng.range(-.33, .33)); if (q >= .55) pl.goodReceptions++;
    ev.push({ t: 'serve', side: server, p: sid, r: 'in', to: spot }, { t: 'receive', side: recv, p: passer, r: q >= .72 ? 'perfect' : q >= .4 ? 'ok' : 'poor', to: spot });
    // --- rally
    let side = recv, first = passer;
    for (;;) {
      touches++; const me = T[side], opp = (1 - side) as Side, cur = on[side], P = me.plan;
      // setting: the setter, unless they played the first ball
      const isS = (id: string) => me.byId.get(id)!.pos === 'S';
      let setter = cur.find(id => isS(id) && id !== first) ?? cur.filter(id => id !== first).sort((a, b) => me.prep.skills.get(b)!.set - me.prep.skills.get(a)!.set)[0]!;
      const ss = sk(side, setter, 'set'), sq = clamp(.26 + q * .42 + (ss - 60) / 115 + rng.range(-.16, .16)); tire(side, setter, .35);
      // attack options
      type Opt = { id: string; style: string; w: number; y: number; back: boolean };
      const opts: Opt[] = cur.flatMap((id, i): Opt[] => { const p = me.byId.get(id)!, f = front(i); if (id === setter || p.pos === 'LI') return [];
        const share = (id === me.setup.aceId ? B.aceShare : 1), s = sk(side, id, p.pos === 'MB' ? 'quick' : 'attack'), pw = Math.pow(s / 70, 2.2) * share;
        if (p.pos === 'MB') return f && q > .45 ? [{ id, style: 'quick', w: .95 * P.quickShare * pw * (q + .15), y: 4.5, back: false }] : [];
        if (f) return [{ id, style: p.pos === 'OPP' ? 'opposite' : 'outside', w: 1.15 * pw, y: p.pos === 'OPP' ? 7.8 : 1.2, back: false }];
        return q > .35 && p.pos !== 'S' ? [{ id, style: p.pos === 'OPP' ? 'opposite' : 'pipe', w: (p.pos === 'OPP' ? .6 : .32) * pw, y: p.pos === 'OPP' ? 7 : 4.5, back: true }] : []; });
      if (!opts.length) { const id = cur.find((x, i) => front(i) && x !== setter) ?? cur.find(x => x !== setter)!; opts.push({ id, style: 'outside', w: 1, y: 1.2, back: false }); }
      const o = rng.weighted(opts, x => x.w), hx = o.back ? 6 : 8.2, hit: [number, number] = side === 0 ? [hx, o.y] : [18 - hx, 9 - o.y];
      ev.push({ t: 'set', side, p: setter, r: sq >= .74 ? 'great' : sq >= .42 ? 'ok' : 'poor', style: o.style, p2: o.id, to: hit });
      const al = L(side, o.id); al.attempts++; tire(side, o.id, 1.25);
      const quick = o.style === 'quick', atk = sk(side, o.id, quick ? 'quick' : 'attack') + (sq - .55) * 24 + (o.back ? -3 : 0) + (quick ? 3.5 : 0);
      const tec = unit(me.byId.get(o.id)!.stats.tec), tip = rng() < .04 + Math.max(0, tec - 60) / 420 + (P.attackRisk < 0 ? .04 : 0) + (sq < .35 ? .08 : 0);
      const style = tip ? 'tip' : o.style;
      // error
      if (rng() < odds(.125, -(atk - 70) * .4 - (tec - 68) * .1) * (1 + P.attackRisk * .4) * (tip ? .5 : 1)) {
        al.attackErrors++; ev.push({ t: 'attack', side, p: o.id, r: 'error', style, to: rng() < .4 ? [9, hit[1]] : [opp ? 18.7 : -.7, rnd(rng.range(-.5, 9.5))] });
        return pt(opp, 'attackError', o.id);
      }
      // block: two blockers, one when the ball is quick and well set
      const wall = on[opp].filter((_, i) => front(i)), mid = wall.find(id => T[opp].byId.get(id)!.pos === 'MB') ?? wall[1]!;
      const near = quick ? [mid] : [mid, wall.filter(id => id !== mid).sort((a, b) => sk(opp, b, 'block') - sk(opp, a, 'block'))[rng() < .6 ? 0 : 1]!];
      near.forEach(id => tire(opp, id, .55));
      const bs = near.map(id => sk(opp, id, 'block')), blk = Math.max(...bs) * .65 + bs.reduce((a, b) => a + b, 0) / bs.length * .35 - (quick ? 5 : 0);
      if (!tip && rng() < odds(.098, (blk - atk) * .9)) {
        const b = near[bs.indexOf(Math.max(...bs))]!; L(opp, b).blocks++; L(opp, b).points++; const to = landing(side);
        ev.push({ t: 'attack', side, p: o.id, r: 'blocked', style, to: [9, hit[1]] }, { t: 'block', side: opp, p: b, r: 'point', p2: o.id, to }); return pt(opp, 'block', b);
      }
      const touched = !tip && rng() < odds(.22, (blk - atk) * .7), land = landing(opp);
      // floor defence
      const diggers = on[opp].map((id, i) => ({ id, i })).filter(x => !near.includes(x.id));
      const dg = rng.weighted(diggers, x => { const [a, b] = spotXY(opp, x.i); return Math.pow(sk(opp, x.id, 'dig') / 70, 2) / (1.2 + Math.hypot(a - land[0], b - land[1])); }).id;
      const def = sk(opp, dg, 'dig') * .6 + (on[opp].reduce((a, id) => a + sk(opp, id, 'dig'), 0) / 6) * .4;
      const pKill = odds(.49, (atk - def) * .95 - 3 + (touched ? -15 : 0) + (tip ? (def > 72 ? -9 : 1) : 0) - Math.min(12, touches * .6));
      if (rng() < pKill || touches > 40) {
        al.kills++; al.points++; L(side, setter).assists++; ev.push({ t: 'attack', side, p: o.id, r: 'kill', style, to: land }); return pt(side, 'kill', o.id);
      }
      ev.push({ t: 'attack', side, p: o.id, r: 'play', style, to: land }); if (touched) ev.push({ t: 'block', side: opp, p: near[bs.indexOf(Math.max(...bs))]!, r: 'touch', p2: o.id, to: land });
      L(opp, dg).digs++; tire(opp, dg, .75); ev.push({ t: 'dig', side: opp, p: dg, r: 'up', to: land });
      q = clamp(.45 + (def - atk) / 110 + (touched ? .12 : 0) + rng.range(-.28, .28)); first = dg; side = opp;
    }
  }

  function substitutions(s: Side): MatchEvent[] {
    const t = T[s], out: MatchEvent[] = []; if (!t.bench) return out;
    const swap = (inn: string, outId: string, r: string) => { t.order = t.order.map(x => x === outId ? inn : x); out.push({ t: 'sub', side: s, p: inn, p2: outId, r }); };
    if (!t.benchFor && !t.benchUsed) {
      const pos = t.byId.get(t.bench)!.pos, fits = (id: string) => { const q = t.byId.get(id)!.pos; return q === pos || (pos !== 'S' && pos !== 'MB' && q !== 'S' && q !== 'MB'); };
      const now = (id: string) => { const k = t.prep.skills.get(id)!, main = t.byId.get(id)!.pos; const v = main === 'S' ? k.set : main === 'MB' ? (k.quick + k.block) / 2 : (k.attack * 2 + k.receive) / 3; return v * (1 - B.fatigueMax * (1 - t.energy.get(id)! / 100)); };
      const tired = t.order.filter(id => fits(id) && t.energy.get(id)! < 82).sort((a, b) => now(a) - now(b))[0];
      if (tired && now(t.bench) > now(tired)) { t.benchFor = tired; t.benchUsed = true; swap(t.bench, tired, 'sub'); }
    } else if (t.benchFor && t.energy.get(t.benchFor)! > 92) { swap(t.benchFor, t.bench, 'return'); t.benchFor = undefined; }
    return out;
  }

  const rotationFor = (t: TeamState) => { const by = new Map(t.setup.lineup.map(l => [l.slot, l.player.id])); return (['S', 'OH1', 'MB1', 'OPP', 'OH2', 'MB2'] as Slot[]).map(x => by.get(x)!); };
  let firstServe: Side = rng() < .5 ? 0 : 1; const need = (bestOf + 1) / 2;
  while (won[0] < need && won[1] < need) {
    score = [0, 0]; momentum *= .3; let server: Side = deciding() ? (rng() < .5 ? 0 : 1) : ((firstServe + setNo) % 2) as Side;
    T.forEach(t => { const o = rotationFor(t), k = rng.int(6); t.order = [...o.slice(k), ...o.slice(0, k)]; t.benchFor = undefined; t.benchUsed = false; t.timeouts = 2; t.run = 0; });
    const goal = target();
    while (!((score[0] >= goal || score[1] >= goal) && Math.abs(score[0] - score[1]) >= 2)) {
      const pre = [...substitutions(0), ...substitutions(1)];
      for (const s of [0, 1] as Side[]) { const o = T[1 - s as Side]; if (o.run >= 4 && T[s].timeouts > 0 && Math.max(...score) < goal) { // stop the bleeding
        T[s].timeouts--; o.run = 0; const c = T[s].prep.coach.passive; momentum *= .55; if (c.kind === 'timeoutReset') momentum = clamp(momentum + (s ? -1 : 1) * c.value, -1, 1);
        T[s].order.forEach(id => T[s].energy.set(id, Math.min(100, T[s].energy.get(id)! + 2))); pre.push({ t: 'timeout', side: s }); } }
      const r = playRally(server), w = r.winner; score[w]++; longest = Math.max(longest, r.touches);
      T[w].run++; T[1 - w as Side].run = 0; momentum = clamp(momentum * .86 + (w ? -1 : 1) * (.13 + (r.touches > 4 ? .06 : 0)), -1, 1);
      rallies.push({ set: setNo, score: [...score], server, serverId: r.on[server][0]!, on: r.on, events: [...pre, ...r.events], winner: w, momentum: Math.round(momentum * 100) / 100 });
      T.forEach(t => t.byId.forEach((_, id) => t.energy.set(id, Math.min(100, t.energy.get(id)! + (t.order.includes(id) ? .05 : .5)))));
      if (w !== server) { server = w; const o = T[w].order; o.push(o.shift()!); }
    }
    sets.push([...score]); won[score[0] > score[1] ? 0 : 1]++; setNo++;
    if (won[0] < need && won[1] < need) T.forEach(t => t.byId.forEach((_, id) => t.energy.set(id, Math.min(100, t.energy.get(id)! + 6))));
  }
  const winner: Side = won[0] > won[1] ? 0 : 1, all = [...lines.values()], n = sets.length;
  for (const l of all) {
    const pos = T[l.side].byId.get(l.id)!.pos, badPass = l.receptions - l.goodReceptions - l.receptionErrors;
    const raw = l.kills * 1 + l.blocks * 1.15 + l.aces * 1.15 + l.digs * .32 + l.assists * (pos === 'S' ? .2 : .3) + l.goodReceptions * .28 - badPass * .06 - l.attackErrors * .75 - l.serveErrors * .4 - l.receptionErrors * .8 - (l.attempts - l.kills - l.attackErrors) * .1;
    l.rating = l.serves + l.attempts + l.receptions + l.digs === 0 ? 0 : Math.round(clamp(5.4 + raw / n * .55, 3, 10) * 10) / 10; l.energy = Math.round(T[l.side].energy.get(l.id)!);
  }
  const mvp = all.filter(l => l.side === winner).sort((a, b) => b.rating - a.rating || b.points - a.points || a.id.localeCompare(b.id))[0]!;
  return { seed, bestOf, ...(points === 25 ? {} : { points }), teams: [home, away], reports: [T[0].prep.report, T[1].prep.report], rallies, winner, sets, setsWon: won, mvpId: mvp.id, lines: all, longestRally: longest };
}
