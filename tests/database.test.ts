import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadFromDisk, readCatalog } from '../shared/load-node.ts';
import { coachOf, db, playSchools, STATS, validateCatalog } from '../shared/db.ts';
import { buildCast, parseCsv, reach, reachWithRecruit, schoolSynergies, slug } from '../shared/csv.ts';
import { lineupErrors, SLOTS } from '../shared/roster.ts';
import { schoolSquad } from '../shared/ai.ts';
import { makeRng } from '../shared/rng.ts';
import type { Player, Slot } from '../shared/types.ts';

const cat = loadFromDisk(), file = (f: string) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), json = (f: string) => JSON.parse(file('data/' + f)), styles = json('coach-styles.json');
const has = fs.existsSync(new URL('../rosters/my-roster.csv', import.meta.url)), sheet = { skip: has ? false : 'rosters/ is not in this checkout' };
const roster = has ? parseCsv(file('rosters/my-roster.csv')) : [], staff = has ? parseCsv(file('rosters/my-coaches.csv')) : [], NON = ['COACH', 'MGR', 'N/'];

test('129 players, 20 schools, 16 coaches, 16 schools that compete', () => { assert.deepEqual([db.players.size, db.schools.size, db.coaches.size, playSchools().length], [129, 20, 16, 16]); });
test('every player equals its row in the sheet: name, school, position, six stats and total', sheet, () => {
  const rows = roster.filter(r => !NON.includes(r.position!)); assert.equal(rows.length, 129); assert.equal(roster.length, 132);
  for (const r of rows) { const p = cat.players.find(x => x.name === r.name)!; assert.ok(p, r.name); assert.equal(db.schools.get(p.schoolId)!.name, r.school); assert.equal(p.pos, r.position); assert.equal(p.total, Number(r.total), r.name); for (const k of STATS) assert.equal(p.stats[k], Number(r[k]), `${r.name} ${k}`); }
});
test('every coach equals its row in the sheet, with the style of that specialty', sheet, () => {
  assert.equal(staff.length, 16); for (const r of staff) { const c = cat.coaches.find(x => x.name === r.name)!; assert.ok(c, r.name); assert.equal(db.schools.get(c.schoolId)!.name, r.school); assert.equal(c.specialty, styles[r.specialty!].label); assert.deepEqual(c.effects, styles[r.specialty!].effects); assert.deepEqual(c.passive, styles[r.specialty!].passive); }
  assert.deepEqual(playSchools().filter(s => !coachOf(s.id)).map(s => s.name), ['Itachiyama']);
});
test('the data files are what the import script makes of the sheets', sheet, () => {
  const c = buildCast(file('rosters/my-roster.csv'), file('rosters/my-coaches.csv'), styles); assert.deepEqual(c.skipped.sort(), ['Keishin Ukai', 'Kiyoko Shimizu', 'Noboru Akimiya']);
  assert.deepEqual([json('players.json'), json('schools.json'), json('coaches.json')], [c.players, c.schools, c.coaches]); assert.deepEqual(json('synergies.json').filter((s: { category: string }) => s.category === 'school'), schoolSynergies(c));
});
test('no field outside the contract', () => {
  const only = (xs: object[], need: string[], may: string[] = []) => { for (const x of xs) { const k = Object.keys(x); for (const n of need) assert.ok(k.includes(n), `${JSON.stringify(x).slice(0, 60)} misses ${n}`); assert.deepEqual(k.filter(n => !need.includes(n) && !may.includes(n)), [], JSON.stringify(x).slice(0, 60)); } };
  only(json('players.json'), ['id', 'name', 'schoolId', 'pos', 'stats', 'total']); for (const p of cat.players) { assert.deepEqual(Object.keys(p.stats), STATS); assert.equal(p.total, STATS.reduce((a, k) => a + p.stats[k], 0)); }
  only(json('schools.json'), ['id', 'name', 'short'], ['partial']); only(json('coaches.json'), ['id', 'name', 'schoolId', 'specialty', 'strengths', 'weaknesses', 'preferred', 'effects', 'passive']);
  only(json('synergies.json'), ['id', 'name', 'category', 'description', 'conditions', 'effects', 'icon'], ['group']);
  const stats = (x: unknown): string[] => x && typeof x === 'object' ? Object.entries(x).flatMap(([k, v]) => k === 'stat' ? [v as string] : stats(v)) : []; for (const s of stats([json('synergies.json'), json('gameplans.json')])) assert.ok((STATS as string[]).includes(s), s);
});
test('no name in data/ that is not on the sheets', sheet, () => {
  const people = new Set([...roster.filter(r => !NON.includes(r.position!)), ...staff].map(r => r.name)), schools = new Set(roster.map(r => r.school));
  for (const x of [...json('players.json'), ...json('coaches.json')]) { assert.ok(people.has(x.name), x.name); assert.ok(x.id.endsWith(slug(x.name)), x.id); } for (const s of json('schools.json')) { assert.ok(schools.has(s.name) && schools.has(s.short), s.name); assert.equal(s.id, slug(s.name)); }
  assert.deepEqual(fs.readdirSync(new URL('../data', import.meta.url)).sort(), ['bodies.json', 'coach-styles.json', 'coaches.json', 'config.json', 'gameplans.json', 'players.json', 'schools.json', 'synergies.json']);
  for (const s of json('synergies.json')) for (const c of s.conditions) { assert.ok(!['players', 'coach'].includes(c.type), s.id); if (c.type === 'school') { assert.ok(db.schools.has(c.schoolId)); assert.ok(schools.has(s.name.replace(/ \d$/, '')), s.name); } }
  const all = fs.readdirSync(new URL('../data', import.meta.url)).map(f => file('data/' + f)).join(); for (const n of ['Kiyoko', 'Akimiya']) assert.ok(!all.includes(n), n);
});
test('school boosts exist exactly for the sizes a legal seven can reach', () => {
  for (const s of cat.schools) { const n = (s.partial ? reach : reachWithRecruit)(cat.players.filter(p => p.schoolId === s.id)); assert.deepEqual(cat.synergies.filter(x => x.group === `school-${s.id}`).map(x => (x.conditions[0] as { count: number }).count), [5, 4, 3, 2].filter(k => k <= n), s.id); }
});
test('every competing school, with or without a coach, gives a legal team', () => { for (const s of playSchools()) { const t = schoolSquad('x', s.id, makeRng(s.id)); assert.deepEqual(lineupErrors(t.lineup), []); assert.ok(db.coaches.has(t.coachId)); if (coachOf(s.id)) assert.equal(t.coachId, coachOf(s.id)!.id); } });
test('a coach can never enter a line-up', () => {
  const by = (pos: string, i = 0) => cat.players.filter(p => p.pos === pos)[i]!, L = ([['S', by('S')], ['OH1', by('OH')], ['OH2', by('OH', 1)], ['OPP', by('OPP')], ['MB1', by('MB')], ['MB2', by('MB', 1)], ['SUB', by('LI')]] as [Slot, Player][]).map(([slot, player]) => ({ slot, player })); assert.deepEqual(lineupErrors(L), []);
  for (const x of cat.coaches) { assert.ok(!db.players.has(x.id)); for (const s of SLOTS) assert.ok(lineupErrors(L.map(l => l.slot === s ? { slot: s, player: x as unknown as Player } : l)).length, `${x.name} at ${s}`); }
});
test('validateCatalog catches broken references and bad stats', () => {
  type Cat = ReturnType<typeof readCatalog>; assert.deepEqual(validateCatalog(readCatalog()), []);
  const cases: ((x: Cat) => void)[] = [x => { x.players[0]!.schoolId = 'nope'; }, x => { x.players[1]!.id = x.players[0]!.id; }, x => { x.players[0]!.stats.pwr = 6; }, x => { x.players[0]!.stats.gs = 0; }, x => { x.players[0]!.stats.pwr = NaN; }, x => { x.players[0]!.stats.pwr = 2.5; }, x => { x.players[0]!.total++; }, x => { x.coaches[0]!.id = x.players[0]!.id; }, x => { x.coaches[0]!.schoolId = 'nope'; }, x => { x.synergies[0]!.conditions = [{ type: 'school', schoolId: 'nope', count: 2 }]; }];
  cases.forEach((f, i) => { const x = readCatalog(); f(x); assert.ok(validateCatalog(x).length > 0, `case ${i}`); });
});

/* ---- import ---- */
const HEAD = 'name,school,position,pwr,jmp,sta,gs,tec,spd,total\n', go = (rows: string, coaches = '') => buildCast(HEAD + rows, 'name,school,specialty\n' + coaches, styles);
test('import: quoted commas, CRLF, BOM, blank lines and names without latin letters', () => {
  const c = buildCast('\uFEFF' + (HEAD + '"Vale, ""O""",A,S,3,3,3,3,3,3,18\n\n佐藤,A,OH,1,2,3,4,5,1,16\n鈴木,A,OH,1,2,3,4,5,1,16\n').replaceAll('\n', '\r\n'), 'name,school,specialty\nCoach,A,wall', styles);
  assert.deepEqual(c.players.map(p => p.name), ['Vale, "O"', '佐藤', '鈴木']); assert.equal(new Set(c.players.map(p => p.id)).size, 3); assert.equal(c.coaches[0]!.specialty, 'The block');
});
test('import: every bad row is reported with its line, nothing is dropped silently', () => {
  for (const [row, re] of [[',A,S,3,3,3,3,3,3,18', /line 3.*missing name/], ['B,,S,3,3,3,3,3,3,18', /line 3.*missing school/], ['B,A,GOALIE,3,3,3,3,3,3,18', /line 3.*GOALIE/], ['B,A,S,6,3,3,3,3,3,21', /line 3.*pwr/], ['B,A,S,3,3,3,,3,3,15', /line 3.*gs/], ['B,A,S,3,3,3,2.5,3,3,17.5', /line 3.*gs/], ['B,A,S,3,3,3,3,3,3,19', /line 3.*total is 19.*18/], ['A,A,S,3,3,3,3,3,3,18', /line 3.*twice/], ['B,A,S', /line 3/], ['"B,A,S,3,3,3,3,3,3,18', /line 3.*quote/]] as const) assert.throws(() => go('A,A,S,3,3,3,3,3,3,18\n' + row), re, row);
  for (const [c, re] of [['X,Nowhere,wall', /Nowhere/], ['X,A,magic', /magic/], ['X,A,toString', /toString/], [',A,wall', /missing name/], ['X,A,wall\nY,A,ace', /already/]] as const) assert.throws(() => go('A,A,S,3,3,3,3,3,3,18', c), re, c);
});
