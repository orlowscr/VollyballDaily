import test from 'node:test';
import assert from 'node:assert/strict';
import { DT, FRAME, PITCH, simulate } from '../../universes/blue-lock/engine.ts';
import { commentate } from '../../universes/blue-lock/commentary.ts';
import { arrange, BY_ID, bestFormation, chemistry, PLAYERS, type Attr, type Player, type Side } from '../../universes/blue-lock/rules.ts';
import { makeRng } from '../../shared/rng.ts';
const five = (...ids: string[]) => ids.map(i => BY_ID.get(i)!), side = (id: string, ps: Player[]): Side => ({ id, name: id, color: '#fff', players: arrange(ps, '2-1-2') as Player[], formation: '2-1-2', tactic: 'balanced' });
const A = five('michael-kaiser', 'alexis-ness', 'meguru-bachira', 'don-lorenzo', 'oliver-aiku'), B = five('seishiro-nagi', 'reo-mikage', 'hyoma-chigiri', 'gin-gagamaru', 'jingo-raichi');
const rate = (x: Player[], y: Player[], n: number, tag: string) => { let w = 0; for (let i = 0; i < n; i++) w += simulate(i % 2 ? [side('x', x), side('y', y)] : [side('y', y), side('x', x)], tag + i, { knockout: true, record: false }).winner === (i % 2 ? 0 : 1) ? 1 : 0; return w / n; };
test('same seed, same match; another seed, another match', () => {
  const a = simulate([side('a', A), side('b', B)], 'one'), b = simulate([side('a', A), side('b', B)], 'one', { record: false }), c = simulate([side('a', A), side('b', B)], 'two');
  assert.deepEqual(a.events, b.events); assert.deepEqual(a.score, b.score); assert.notDeepEqual(a.events, c.events); assert.equal(b.frames.length, 0);
});
test('record, score, statistics and commentary agree', () => {
  for (let i = 0; i < 25; i++) {
    const m = simulate([side('a', A), side('b', B)], 'r' + i, { knockout: i % 2 === 0 }), goals = m.events.filter(e => e.type === 'goal');
    assert.equal(m.frames.length % FRAME, 0); assert.ok(Math.abs(m.frames.length / FRAME * DT - m.seconds) < .5); assert.ok(m.frames.every(Number.isFinite));
    for (let f = 0; f < m.frames.length; f += FRAME) for (let k = 0; k < 10; k++) { const x = m.frames[f + 4 + k * 2]!, y = m.frames[f + 5 + k * 2]!; assert.ok(x >= 0 && x <= PITCH.L * 10 && y >= 0 && y <= PITCH.W * 10); }
    for (const s of [0, 1]) { assert.equal(goals.filter(e => e.side === s).length, m.score[s]); assert.equal(m.lines.slice(s * 5, s * 5 + 5).reduce((n, l) => n + l.goals, 0), m.score[s]); }
    const said = commentate(m); assert.equal(said.filter(l => l.ev.type === 'goal').length, goals.length); const men = [...m.teams[0].players, ...m.teams[1].players];
    for (const l of said) { assert.ok(m.events.includes(l.ev)); assert.ok(!/undefined|NaN|null/.test(l.text), l.text); if (l.ev.type === 'goal') assert.ok(l.text.includes(men[l.ev.p!]!.short) && l.text.includes(`${l.ev.score![0]}`)); }
    if (i % 2 === 0) assert.notEqual(m.winner, null); else if (m.score[0] === m.score[1]) assert.equal(m.winner, null);
  }
});
test('every attribute helps, chemistry helps, and the better team does not always win', () => {
  const base = five('yoichi-isagi', 'kenyu-yukimiya', 'yo-hiori', 'jingo-raichi', 'oliver-aiku');
  for (const k of ['shoot', 'offense', 'speed', 'defense', 'pass', 'dribble'] as Attr[]) { const flat = base.map(p => ({ ...p, attr: { shoot: 78, offense: 78, speed: 78, defense: 78, pass: 78, dribble: 78 } })), up = flat.map(p => ({ ...p, attr: { ...p.attr, [k]: 92 } })); const r = rate(up, flat, 400, k); assert.ok(r > .52, `${k} ${r}`); } // average players, so nobody is at the ceiling
  const strangers = base.map((p, i) => ({ ...p, id: 'z' + i, group: 'z' + i })); assert.ok(chemistry(base).score > 0); assert.equal(chemistry(five('yoichi-isagi', 'michael-kaiser')).links[0]!.power, -2); assert.ok(chemistry(five('seishiro-nagi', 'reo-mikage')).links[0]!.power === 3); assert.ok(rate(base, strangers, 240, 'chem') > .5);
  const rng = makeRng('up'); let fav = 0, n = 0; for (let i = 0; i < 160; i++) { const s = rng.shuffle(PLAYERS), t = [0, 5].map((o, k) => { const b = bestFormation(s.slice(o, o + 5)); return { id: 't' + k, name: 't' + k, color: '#fff', players: b.players, formation: b.f, tactic: 'balanced' } as Side; }) as [Side, Side], m = simulate(t, 'u' + i, { knockout: true, record: false }), d = m.ratings[0] - m.ratings[1]; if (Math.abs(d) < 3) continue; n++; if ((d > 0) === (m.winner === 0)) fav++; }
  assert.ok(fav / n > .62 && fav / n < .95, `favourites win ${fav / n}`);
});
