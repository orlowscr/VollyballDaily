import test from 'node:test';
import assert from 'node:assert/strict';
import { init, MODES, reduce, USER, view, type Action, type State } from '../../universes/blue-lock/modes.ts';
import { bodyOf } from '../../universes/blue-lock/body.ts';
import { BY_ID, overall, slotsOf } from '../../universes/blue-lock/rules.ts';
export function next(s: State): Action {
  switch (s.step) {
    case 'setup': return { type: 'setup', name: 'Test United', color: '#3B82F6' };
    case 'draft': case 'sign': return { type: s.step === 'draft' ? 'pick' : 'sign', id: view(s).pool!.sort((a, b) => overall(BY_ID.get(b)!) - overall(BY_ID.get(a)!))[0]! };
    case 'auction': return s.lot!.price < 16 && s.me.money! - (4 - s.me.ids.length) >= s.lot!.price + 2 ? { type: 'bid' } : { type: 'pass' };
    case 'pull': return { type: 'pull' }; case 'wheel': return { type: 'spin' };
    case 'hero': return { type: 'hero', name: 'Ren Asano', nationality: 'Japan', pos: 'FWD' };
    case 'take': return { type: 'take', attr: ([...(bodyOf(s.from!) ? ['height', 'weight'] as const : []), 'shoot', 'offense', 'dribble', 'speed', 'pass', 'defense'] as const).find(k => !s.hero!.taken.some(t => t.attr === k))! };
    case 'offer': return { type: 'offer', group: s.offers![0]! }; case 'pick': { const open = s.board!.find(p => !p.pick); return open ? { type: 'pick', id: open.ids[0]! } : { type: 'confirm' }; }
    case 'lineup': return { type: 'team', ids: s.me.ids, formation: s.me.formation!, tactic: s.me.tactic! };
    default: return { type: 'play' };
  }
}
const ctx = (i: number) => ({ seed: `t${i}`, runId: `run${i}`, ranked: true });
function through(mode: typeof MODES[number], i: number, stop?: (s: State) => boolean) { let s = init(mode, ctx(i)), n = 0; const played = []; while (s.step !== 'done' && !stop?.(s)) { if (n++ > 300) throw new Error(`${mode} never ends, step ${s.step}`); const o = reduce(s, next(s), ctx(i)); s = o.state; played.push(...o.played); } return { s, played }; }

for (const mode of MODES) test(`${mode}: full run, five players each, nobody twice, legal result`, () => {
  for (let i = 0; i < 6; i++) {
    const { s, played } = through(mode, i), teams = [s.me, ...s.rivals], ids = teams.flatMap(e => e.ids);
    assert.equal(teams.length, { draft: 8, spin: 8, dream: 8, auction: 6, create: 7 }[mode]); for (const e of teams) assert.equal(e.ids.length, 5, `${e.name} has ${e.ids.length}`); assert.equal(new Set(ids).size, ids.length);
    assert.equal(played.length, s.matchIds.length); assert.ok(played.length >= 3); assert.equal(Object.keys(s.cup!.places).length, teams.length); assert.equal(Object.values(s.cup!.places).filter(p => p === 'champion').length, 1);
    for (const p of played) { const t = p.match.teams[p.side]; assert.equal(t.id, USER); for (const x of p.match.teams) assert.equal(slotsOf(x.formation).length, 5); }
    if (mode === 'auction') for (const e of teams) assert.ok(e.money! >= 0 && Object.keys(e.prices!).length === 5, `${e.name} ${e.money}`);
    if (mode === 'create') for (const e of teams) assert.ok(e.hero && e.ids.includes(e.hero.id));
    assert.equal(s.result!.points, s.wins * 5 + { champion: 100, runnerUp: 60, semi: 35, groups: 10, league: 10 }[s.result!.place]!);
  }
});
test('the same seed and choices give the same run, whether played or skipped', () => {
  const a = through('draft', 3).s, b = through('draft', 3).s; assert.deepEqual(a, b);
  const at = through('draft', 3, s => s.step === 'cup').s; const mid = reduce(at, { type: 'skip', to: 'playoffs' }, ctx(3)); if (!mid.state.result) { assert.equal(mid.state.cup!.stage, 'semi'); assert.throws(() => reduce(mid.state, { type: 'skip', to: 'playoffs' }, ctx(3))); }
  const end = mid.state.result ? mid.state : reduce(mid.state, { type: 'skip', to: 'end' }, ctx(3)).state; assert.deepEqual(end.cup!.fixtures, a.cup!.fixtures); assert.deepEqual(end.result, a.result);
});
test('illegal actions are refused', () => {
  const s = through('draft', 1, x => x.step === 'draft').s, c = ctx(1), gone = s.rivals.flatMap(r => r.ids)[0];
  if (gone) assert.throws(() => reduce(s, { type: 'pick', id: gone }, c)); for (const a of [{ type: 'pick', id: 'nobody' }, { type: 'play' }, { type: 'skip', to: 'end' }, { type: 'nonsense' }, { type: 'team', ids: [], formation: '9-9-9', tactic: 'x' }]) assert.throws(() => reduce(s, a as Action, c));
  const l = through('dream', 1, x => x.step === 'lineup').s; for (const ids of [l.me.ids.slice(1), [...l.me.ids.slice(1), 'michael-kaiser-x'], Array(5).fill(l.me.ids[0]), null]) assert.throws(() => reduce(l, { type: 'team', ids: ids as string[], formation: '2-1-2', tactic: 'balanced' }, c)); assert.throws(() => reduce(l, { type: 'team', ids: l.me.ids, formation: 'constructor' as '2-1-2', tactic: 'balanced' }, c));
  const p = init('spin', c); assert.throws(() => reduce(p, { type: 'setup', name: '<b>', color: '#3B82F6' }, c)); assert.throws(() => reduce(p, { type: 'setup', name: 'Fine', color: 'red;}' }, c));
});
test('the view never shows what is coming', () => { const s = through('auction', 2, x => x.step === 'auction').s, v = JSON.stringify(view(s)); assert.ok(!v.includes('"lots"')); assert.ok(!v.includes('seed')); });
test('auction: a highest bid ends exactly where single bids would, or at the amount', () => {
  let won = 0, beaten = 0;
  for (let i = 0; i < 30; i++) {
    let s = through('auction', i, x => x.step === 'auction').s;
    while (s.step === 'auction') {
      const c = ctx(i), id = s.lot!.id, most = s.me.money! - (4 - s.me.ids.length), max = Math.min(most, 6 + i % 20); for (const amount of [0, most + 1, 1.5, '5', null]) assert.throws(() => reduce(s, { type: 'limit', amount } as Action, c));
      const o = reduce(s, { type: 'limit', amount: max }, c).state, x = o.last!; assert.equal(x.id, id); assert.ok(x.calls.every((k, n) => !n || k.amount > x.calls[n - 1]!.amount)); assert.ok(x.calls.filter(k => k.team === USER).every(k => k.amount <= max));
      if (x.team === USER) { won++; assert.ok(x.price! <= max); assert.equal(o.me.prices![id], x.price); let one = s; while (one.step === 'auction' && one.lot!.id === id && one.lot!.price + 2 <= max) one = reduce(one, { type: 'bid' }, c).state; if (one.me.ids.includes(id)) assert.equal(one.me.prices![id], x.price); s = o; }
      else { beaten++; assert.equal(x.team, undefined); assert.equal(o.lot!.id, id); assert.ok(o.lot!.price >= max); s = reduce(o, { type: 'pass' }, c).state; }
      assert.ok(s.me.money! >= 5 - s.me.ids.length || s.me.ids.length === 5);
    }
  }
  assert.ok(won > 20 && beaten > 20, `won ${won}, beaten ${beaten}`);
});
