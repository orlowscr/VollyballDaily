import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { loadFromDisk } from '../shared/load-node.ts'; import { db } from '../shared/db.ts'; import { activeSynergies } from '../shared/synergy.ts'; import { buildPack } from '../shared/pack.ts'; import type { Player, Pos } from '../shared/types.ts';
loadFromDisk('');
const P = (pos: Pos, schoolId: string, i: number): Player => ({ ...[...db.players.values()].find(p => p.pos === pos)!, id: `t${i}`, schoolId, traits: [] } as Player), [a, b, c] = [...db.schools.keys()] as [string, string, string], ids = (ps: Player[]) => activeSynergies(ps).map(s => s.id);
test('a teammate pair counts only when both are from one school', () => {
  assert.ok(ids([P('S', a, 1), P('OH', a, 2)]).includes('mates-setter-wing')); assert.ok(!ids([P('S', a, 1), P('OH', b, 2)]).includes('mates-setter-wing'));
  assert.ok(ids([P('MB', a, 1), P('MB', a, 2)]).includes('mates-middles')); assert.ok(!ids([P('MB', a, 1), P('MB', b, 2)]).includes('mates-middles'), 'one middle cannot fill both places');
});
test('two teammates from any school already switch on a school boost', () => {
  for (const id of db.schools.keys()) assert.ok(activeSynergies([P('S', id, 1), P('LI', id, 2), P('OH', id === c ? a : c, 3)]).some(s => s.category === 'school'), id);
});
test('a coaches file gives named coaches a style, and bad rows are refused by name', () => {
  const base = { schools: [...db.schools.values()], players: [...db.players.values()], coaches: [...db.coaches.values()], staff: [], synergies: [...db.synergies.values()], plans: [...db.plans.values()], config: db.config } as unknown as Parameters<typeof buildPack>[0], styles = JSON.parse(fs.readFileSync('data/coach-styles.json', 'utf8'));
  const roster = 'Character,School,Pos,Weight,PWR,JMP,STA,GS,TEC,SPD,Total\n' + ['Alpha', ...Array.from({ length: 15 }, (_, i) => `Team${String.fromCharCode(65 + i)}`)].flatMap(s => ['S', 'OH', 'OH', 'MB', 'MB', 'OPP', 'LI'].map((p, i) => `${s} P${i},${s},${p},70,3,3,3,3,3,3,18`)).join('\n'), go = (csv: string) => buildPack(base, roster, { csv: 'name,school,specialty\n' + csv, styles });
  const { coaches } = go('Test Coach,Alpha,wall').catalog, mine = coaches.find(x => x.name === 'Test Coach')!; assert.equal(mine.specialty, 'The block'); assert.ok(mine.effects.some(e => e.skill === 'block')); assert.equal(new Set(coaches.map(x => x.schoolId)).size, 16);
  assert.throws(() => go('Test Coach,Nowhere,wall'), /Nowhere/); assert.throws(() => go('Test Coach,Alpha,magic'), /magic/);
});
