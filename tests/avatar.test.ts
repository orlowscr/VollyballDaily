import test from 'node:test'; import assert from 'node:assert/strict';
import { avatar } from '../web/src/avatar.ts'; import { db } from '../shared/db.ts'; import { loadFromDisk } from '../shared/load-node.ts';
loadFromDisk(); const P = [...db.players.values()], S = [...db.schools.keys()];
test('every player has his own avatar and it never changes', () => {
  assert.equal(new Set(P.map(p => avatar(p.name).key)).size, P.length); for (const p of P) assert.deepEqual(avatar(p.name, 3), avatar(p.name, 3));
});
test('every team has its own shirt', () => { assert.equal(new Set(S.map((_, i) => JSON.stringify(avatar('Same Name', i).shapes))).size, S.length); });
test('any name a user can type gives a complete avatar', () => { for (const n of ['Ab', 'Ōé', "O'Neil-7", '名前', '']) for (const s of avatar(n, 40).shapes) assert.ok(s.d.startsWith('M') && !/NaN|undefined/.test(JSON.stringify(s)) && (s.fill || s.stroke)); });
