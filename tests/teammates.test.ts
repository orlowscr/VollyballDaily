import test from 'node:test'; import assert from 'node:assert/strict';
import { loadFromDisk } from '../shared/load-node.ts'; import { db, playSchools } from '../shared/db.ts'; import { activeSynergies } from '../shared/synergy.ts'; import { schoolSquad } from '../shared/ai.ts'; import { simulateMatch } from '../shared/engine.ts'; import { makeRng } from '../shared/rng.ts';
import type { Player, Pos, TeamSetup } from '../shared/types.ts';
loadFromDisk();
const P = (pos: Pos, schoolId: string, i: number): Player => ({ ...[...db.players.values()].find(p => p.pos === pos)!, id: `t${i}`, schoolId }), [a, b] = playSchools().map(s => s.id) as [string, string], ids = (...ps: Player[]) => activeSynergies(ps).map(s => s.id);
test('all six teammate pairs count only when both players are from one school', () => {
  for (const [id, x, y] of [['mates-setter-wing', 'S', 'OH'], ['mates-setter-middle', 'S', 'MB'], ['mates-setter-opposite', 'S', 'OPP'], ['mates-middles', 'MB', 'MB'], ['mates-passers', 'LI', 'OH'], ['mates-wings', 'OH', 'OH']] as const) {
    assert.ok(ids(P(x, a, 1), P(y, a, 2)).includes(id), id); assert.ok(!ids(P(x, a, 1), P(y, b, 2)).includes(id), id); assert.ok(!ids(P(x, a, 1)).includes(id), 'one player cannot fill both places'); }
});
test('two teammates from any competing school already switch on a school boost', () => { for (const { id } of playSchools()) assert.ok(ids(P('S', id, 1), P('LI', id, 2)).includes(`school-${id}-2`), id); });
test('two pairs from two schools give two boosts', () => { const on = ids(P('S', a, 1), P('OH', a, 2), P('MB', b, 3), P('OPP', b, 4)); assert.ok(on.includes(`school-${a}-2`) && on.includes(`school-${b}-2`)); });
test('teammates win more, and more of them win more often, with the same players', () => {
  const S = playSchools(), field = S.map(s => schoolSquad(s.id, s.id, makeRng(s.id))), mix = (t: TeamSetup, n: number, k: number): TeamSetup => { const o = makeRng(t.id + k).shuffle([0, 1, 2, 3, 4, 5, 6]); return { ...t, id: 't' + n, coachId: 'coach-shintaro-ninomiya', lineup: t.lineup.map((l, i) => ({ ...l, player: { ...l.player, schoolId: o.indexOf(i) < n ? a : 'none' + i } })) }; };
  const rate = (n: number) => { let w = 0; for (let i = 0; i < 1600; i++) { const t = field[i % 16]!, x = mix(t, n, i), y = mix(t, 0, i); if ((i & 16 ? 1 - simulateMatch(y, x, 3, `${n}${i}`).winner : simulateMatch(x, y, 3, `${n}${i}`).winner) === 0) w++; } return w / 1600; };
  const two = rate(2), five = rate(5); assert.ok(two > .51 && two < .6, `2 teammates ${two}`); assert.ok(five > .62 && five < .75, `5 teammates ${five}`);
});
