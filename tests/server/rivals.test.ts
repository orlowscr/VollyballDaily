/** Every opponent is built under the user's own rules. The builds are replayed here step by step. */
import test from 'node:test'; import assert from 'node:assert/strict';
import type { Action, AuctionView, BuildStep, CreateView, DraftView, DreamView, ModeId, RunView, SpinView } from '../../shared/api.ts';
import type { LineupPlayer, Player, StatKey, TeamSetup } from '../../shared/types.ts';
import { db, STATS } from '../../shared/db.ts'; import { loadFromDisk } from '../../shared/load-node.ts'; import { shown } from '../../shared/board.ts';
import { addPlayer, canTake, lineupErrors, openSlot, slotPos, SLOTS, teamErrors } from '../../shared/roster.ts';
import { asTeam, buildRival, rivalCtx, type Base, type Ctx, type Decide, type Entrant, type Mode, type Rival } from '../../server/modes/common.ts';
import { initRun, reduce, runView } from '../../server/modes/index.ts'; import { decideDream, decideSpin } from '../../server/modes/bots.ts';
import { buildField, spin } from '../../server/modes/spin.ts'; import { dream } from '../../server/modes/dream.ts'; import { create, createEntrants } from '../../server/modes/create.ts';
import { snake } from '../../server/modes/draft.ts'; import { nextAction } from './helpers.ts';
loadFromDisk(); const P = (id: string) => { const p = db.players.get(id); assert.ok(p, `${id} is on the sheet`); return p; };
const users = ['Tester', 'Ada Quill'], names = new Set([...users, ...[...db.players.values()].map(p => p.name), ...[...db.schools.values()].map(s => s.name)]);
const ctxOf = (mode: ModeId, i: number): Ctx => { const seed = `rivals:${mode}:${i}`; return { seed, now: 0, runId: `r${i}`, userName: 'Tester', ranked: true, field: mode === 'spin' ? buildField([], seed) : [] }; };
const show = (s: Base, c: Ctx) => ({ ...runView({ id: c.runId, day: '', ranked: true }, s, c), rev: 0 }) as RunView;
/** Plays a whole run and returns every state the user saw. */
function play(mode: ModeId, i: number) {
  const ctx = ctxOf(mode, i), seen: RunView[] = []; let s = initRun(mode, ctx);
  for (;;) { const r = show(s, ctx); seen.push(r); const a = nextAction(r); if (!a) break; s = reduce(s, a, ctx).state; }
  for (const r of seen) { const v = r.view, squads: { name: string; lineup: LineupPlayer[] }[] = [...('rivals' in v ? v.rivals : v.field.map(f => f.team)), ...(r.tournament?.teams ?? [])];
    for (const t of squads) { assert.ok(names.has(t.name), t.name); for (const l of t.lineup) { assert.ok(names.has(l.player.name), l.player.name); if (!l.player.custom) assert.deepEqual(l.player, P(l.player.id)); } }
    assert.equal(v.teamName === 'Tester' || (mode === 'draft' && (!v.teamName || v.teamName === db.schools.get(v.schoolId!)!.name)), true, v.teamName); }
  return { ctx, seen, at: (step: string) => seen.find(r => r.step === step)!, last: seen.at(-1)! };
}
const sound = (r: Rival) => { assert.deepEqual(teamErrors(asTeam(r)), []); assert.ok(r.built?.length); };
/** Repeats a private build through the public reducer, with `check` looking at each step as a user would see it. */
function replay<S extends Base>(mode: Mode<S>, id: ModeId, ctx: Ctx, who: Entrant, decide: Decide, check: (view: RunView, a: Action) => void): Rival {
  const actions: Action[] = [], rival = buildRival(mode, ctx, who, decide, a => actions.push(a)), c = rivalCtx(ctx, who); let s = initRun(id, c);
  for (const a of actions) { check(show(s, c), a); s = reduce(s, a, c).state; }
  assert.equal(s.step, 'lineup'); assert.deepEqual(s.lineup, rival.lineup); assert.deepEqual(s.steps, rival.built); assert.equal(s.coachId, rival.coachId); return rival;
}
const strip = (r: { id: string; lineup: LineupPlayer[]; coachId?: string; built?: BuildStep[] }) => ({ id: r.id, lineup: r.lineup, coachId: r.coachId, built: r.built });

test('draft: every pick comes off the shared board in snake order', () => { for (let i = 0; i < 4; i++) {
  const v = play('draft', i).at('lineup').view as DraftView, teams = new Map<string, LineupPlayer[]>(v.order.map(id => [id, []])), gone = new Set<string>();
  assert.equal(v.rivals.length, 15); assert.equal(new Set([v.coachId, ...v.rivals.map(r => r.coachId)]).size, 16);
  v.picks.forEach((p, n) => { assert.equal(p.teamId, snake(v.order, n)); assert.ok(!gone.has(p.playerId)); const pool = [...db.players.values()].filter(x => !gone.has(x.id)), others = v.order.filter(id => id !== p.teamId).map(id => teams.get(id)!);
    assert.ok(canTake(P(p.playerId), teams.get(p.teamId)!, others, pool)); teams.set(p.teamId, addPlayer(teams.get(p.teamId)!, P(p.playerId))); gone.add(p.playerId); });
  for (const r of v.rivals) { sound(r); assert.deepEqual(r.lineup, teams.get(r.id)); assert.deepEqual(r.built, [{ kind: 'coach', id: r.coachId }, ...v.picks.filter(p => p.teamId === r.id).map(p => ({ kind: 'player', id: p.playerId }))]); }
} });
test('auction: same purse, same floor, always enough left to fill the squad', () => { for (let i = 0; i < 12; i++) {
  const v = play('auction', i).at('lineup').view as AuctionView, ids = [v.userTeamId, ...v.rivals.map(r => r.id)], left = new Map(ids.map(id => [id, 1000])), n = new Map(ids.map(id => [id, 0]));
  assert.equal(new Set([v.coachId, ...v.rivals.map(r => r.coachId)]).size, 6); assert.equal(new Set(v.sold.map(s => s.playerId)).size, 42);
  for (const s of v.sold) { assert.ok(Number.isInteger(s.price) && s.price >= 10); const most = left.get(s.teamId)! - 10 * (6 - n.get(s.teamId)!); assert.ok(s.price <= most, `${s.teamId} paid ${s.price}, limit ${most}`); left.set(s.teamId, left.get(s.teamId)! - s.price); n.set(s.teamId, n.get(s.teamId)! + 1); }
  for (const r of v.rivals) { sound(r); assert.equal(r.budget, left.get(r.id)); assert.deepEqual(r.built, [{ kind: 'coach', id: r.coachId }, ...v.sold.filter(s => s.teamId === r.id).map(s => ({ kind: 'player', id: s.playerId, price: s.price }))]); assert.ok(r.lineup.every(l => v.sold.some(s => s.teamId === r.id && s.playerId === l.player.id))); }
} });
test('spin: every computer squad came off the same wheels', () => { for (let i = 0; i < 6; i++) {
  const { ctx, last } = play('spin', i), field = (last.view as SpinView).field; assert.equal(field.length, 19); assert.equal(new Set(field.map(f => f.team.name)).size, 19); assert.equal(field.filter(f => f.seed).length, 8);
  for (const f of field) { let lineup: LineupPlayer[] = [], coach = 0;
    const r = replay(spin, 'spin', { ...ctx, runId: 'field', userName: '', ranked: false, field: [] }, { id: f.teamId, schoolId: f.team.schoolId }, decideSpin, (x, a) => { assert.ok(a.type === 'pull' || a.type === 'spin'); if (x.step === 'wheel') assert.ok((x.view as SpinView).wheel.length); });
    assert.deepEqual(strip({ ...f.team, built: f.built }), strip(r)); assert.equal(f.built!.length, 8);
    for (const b of f.built!) if (b.kind === 'coach') { coach++; assert.ok(db.coaches.has(b.id)); } else { assert.ok(openSlot(lineup, P(b.id).pos)); lineup = addPlayer(lineup, P(b.id)); } assert.equal(coach, 1); assert.deepEqual(lineup, f.team.lineup); }
} });
test('dream: three coaches, four options a place, three single rerolls, in the qualifier and at nationals', () => { let nationals = 0; for (let i = 0; i < 12; i++) {
  const { ctx, seen, last } = play('dream', i), rivals = new Map(seen.flatMap(r => (r.view as DreamView).rivals.map(x => [x.id, x] as const))); if ((last.view as DreamView).qualified) { nationals++; assert.equal(rivals.size, 17); assert.equal(last.tournament!.teams.length, 16); } else assert.equal(rivals.size, 3);
  assert.equal(new Set([...rivals.values()].map(r => r.name)).size, rivals.size);
  for (const r of rivals.values()) { let rerolls = 0; const again = replay(dream, 'dream', ctx, { id: r.id, schoolId: r.schoolId }, decideDream, (x, a) => { const v = x.view as DreamView;
      if (a.type === 'coach') { assert.equal(v.coachDeal.length, 3); assert.ok(v.coachDeal.includes(a.coachId)); } else { assert.deepEqual(v.board.map(p => p.slot), SLOTS); for (const p of v.board) { assert.equal(p.ids.length, 4); if (p.slot !== 'SUB') assert.ok(p.ids.every(id => P(id).pos === slotPos(p.slot))); } if (a.type === 'reroll') rerolls++; else assert.ok(a.type === 'confirm' || (a.type === 'pick' && shown(v.board).includes(a.playerId))); } });
    assert.ok(rerolls <= 3); assert.deepEqual(strip(r), strip(again)); assert.equal(r.built!.length, 8); }
} assert.ok(nationals > 0); });
test('create: each team rebuilds one of its own with eight spins and three rerolls', () => { const coaches = new Set<string>(); for (let i = 0; i < 6; i++) {
  const { ctx, at } = play('create', i), v = at('lineup').view as CreateView; assert.equal(v.rivals.length, 15); assert.equal(new Set([v.coachId, ...v.rivals.map(r => r.coachId)]).size, 16, 'sixteen schools, sixteen coaches');
  for (const r of v.rivals) { let spins = 0, rerolls = 0; const e = createEntrants(ctx, v.schoolId!, v.lineup.filter(l => !l.player.custom).map(l => l.player.id)).find(x => x.who.schoolId === r.schoolId)!, again = replay(create, 'create', ctx, e.who, e.decide, (_, a) => { if (a.type === 'spin') spins++; if (a.type === 'reroll') rerolls++; });
    sound(r); assert.deepEqual(strip(r), strip(again)); assert.equal(spins, 8); assert.ok(rerolls <= 3); coaches.add(r.coachId!);
    const own = P(r.built![0]!.id), steps = r.built!.filter(b => b.kind === 'stat'), isBody = (b: { stat?: string }) => b.stat === 'height' || b.stat === 'weight', stats = steps.filter(b => !isBody(b)), now = r.lineup.filter(l => l.player.custom).map(l => l.player); assert.equal(now.length, 1);
    assert.equal(steps.length, 8); assert.equal(stats.length, 6); assert.equal(new Set(steps.map(b => b.id)).size, 8, 'eight different characters'); assert.deepEqual(new Set(stats.map(b => b.stat)), new Set(STATS)); for (const b of stats) assert.equal(b.value, P(b.id).stats[b.stat as StatKey]);
    const want: Player = { ...own, custom: true, stats: Object.fromEntries(stats.map(b => [b.stat, b.value])) as Player['stats'], total: stats.reduce((a, b) => a + b.value!, 0), body: { cm: steps.find(b => b.stat === 'height')!.value!, kg: steps.find(b => b.stat === 'weight')!.value! } }; assert.deepEqual(now[0], want); assert.deepEqual(lineupErrors(r.lineup), []); }
} assert.equal(coaches.size, 16); });
test('real squads keep their build, and a squad from another cast is left out', () => {
  const f = buildField([], 'x')[0]!, team = f.team as TeamSetup, gone = { ...team, lineup: team.lineup.map((l, i) => i ? l : { ...l, player: { ...l.player, id: 'somebody-else' } }) };
  const out = buildField([{ runId: 'a', owner: 'Mira', placement: 'champion', team, built: f.built }, { runId: 'b', owner: 'Old', placement: 'semi', team: gone }], 'y'); assert.equal(out.length, 19); assert.deepEqual(out.filter(x => !x.house).map(x => x.owner), ['Mira']); assert.deepEqual(out[0]!.built, f.built);
});
