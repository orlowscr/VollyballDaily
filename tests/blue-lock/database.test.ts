import test from 'node:test';
import assert from 'node:assert/strict';
import { ATTRS, BY_ID, FORMATIONS, GROUPS, linksOf, nationality, overall, PLAYERS, POSITIONS, TRAIT, WEIGHTS } from '../../universes/blue-lock/rules.ts';
import { readCatalog } from '../../shared/load-node.ts';
/** The ratings as supplied. null: marked as an estimate there. Isagi, Noa, Lavinho, Prince and Snuffy were raised later at the owner's request. */
const GIVEN = `Alexis Ness -,94,74,71,97,90|Don Lorenzo 82,84,83,99,87,93|Gin Gagamaru 80,79,87,93,88,84|Hyoma Chigiri 88,88,98,68,80,93|Ikki Niko 76,82,78,84,88,67|Jingo Raichi 82,79,77,90,81,82|Jyubei Aryu 69,68,74,90,76,79|Kenyu Yukimiya 86,88,89,76,77,91|Meguru Bachira -,95,84,68,88,95|Michael Kaiser 98,96,91,74,81,85|Oliver Aiku 72,76,81,93,83,77|Ranze Kurona -,74,90,75,81,86|Rensuke Kunigami 95,94,65,75,71,75|Reo Mikage 82,86,81,86,89,83|Seishiro Nagi 92,91,86,75,85,86|Shoei Barou 96,95,68,61,68,88|Shuto Sendo 77,84,82,73,76,84`.split('|').map(l => { const i = l.lastIndexOf(' '); return [l.slice(0, i), l.slice(i + 1).split(',').map(x => x === '-' ? null : +x)] as const; });
test('every supplied rating is unchanged and only the open ones are estimated', () => {
  assert.equal(GIVEN.length, 17);
  for (const [name, v] of GIVEN) { const p = PLAYERS.find(x => x.name === name); assert.ok(p, name); ATTRS.forEach((k, i) => { if (v[i] === null) assert.ok(p.estimated.includes(k), `${name} ${k}`); else { assert.equal(p.attr[k], v[i], `${name} ${k}`); assert.ok(!p.estimated.includes(k), `${name} ${k}`); } }); }
  for (const p of PLAYERS) if (!GIVEN.some(g => g[0] === p.name)) assert.equal(p.estimated.length, 6, p.name);
});
test('the players the owner asked to raise are where they were asked to be', () => {
  const at = (id: string) => overall(BY_ID.get(id)!), best = Math.max(...PLAYERS.map(p => overall(p)));
  assert.ok(at('noel-noa') >= 93 && at('noel-noa') === best); assert.ok(at('yoichi-isagi') >= 88 && at('yoichi-isagi') <= 91); assert.ok(at('lavinho') >= 88 && at('lavinho') <= 90); assert.ok(at('chris-prince') >= 86 && at('chris-prince') <= 89); assert.ok(at('adam-blake') > 89); assert.equal(at('marc-snuffy'), 88);
});
test('characters are complete, unique and separate from volleyball', () => {
  const v = readCatalog(), other = new Set([...v.players, ...v.coaches].map(p => p.id));
  for (const key of ['id', 'name'] as const) assert.equal(new Set(PLAYERS.map(p => p[key])).size, PLAYERS.length); for (const p of PLAYERS) { assert.ok(!other.has(p.id)); assert.ok(POSITIONS.includes(p.pos)); assert.ok(!p.also.includes(p.pos)); for (const k of ATTRS) assert.ok(Number.isInteger(p.attr[k]) && p.attr[k] >= 1 && p.attr[k] <= 99); assert.ok(nationality(p)); assert.ok(p.style && p.weapon && p.traits.length && p.traits.every(t => TRAIT[t])); assert.ok(GROUPS.some(g => g.id === p.group)); for (const l of linksOf(p.id)) assert.ok(BY_ID.has(l.a) && BY_ID.has(l.b)); }
  for (const n of ['Rin Itoshi', 'Sae Itoshi', 'Ryusei Shidou', 'Tabito Karasu', 'Eita Otoya', 'Aoshi Tokimitsu', 'Zantetsu Tsurugi', 'Yo Hiori', 'Nijiro Nanase', 'Charles Chevalier', 'Julian Loki', 'Adam Blake']) assert.ok(PLAYERS.some(p => p.name === n), n);
  assert.equal(PLAYERS.find(p => p.name === 'Marc Snuffy')!.nationality, 'Malta'); assert.equal(PLAYERS.find(p => p.name === 'Noel Noa')!.nationality, 'France');
});
test('overall follows the position and there is no goalkeeper anywhere', () => {
  for (const w of Object.values(WEIGHTS).flat()) assert.ok(Math.abs(Object.values(w).reduce((a, b) => a + b) - 1) < 1e-9);
  const barou = BY_ID.get('shoei-barou')!; assert.ok(overall(barou, 'FWD') > overall(barou, 'DEF') + 15); assert.deepEqual([...POSITIONS], ['FWD', 'MID', 'DEF']);
  for (const [f, x] of Object.entries(FORMATIONS)) assert.equal((['DEF', 'MID', 'FWD'] as const).map(p => x.slots.filter(s => s[0] === p).length).join('-'), f); // the name is the shape
  assert.ok(!(POSITIONS as readonly string[]).includes('GK')); for (const f of Object.values(FORMATIONS)) { assert.equal(f.slots.length, 5); assert.ok(f.slots.every(s => POSITIONS.includes(s[0]))); }
});
