import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadFromDisk, readCatalog, schoolLookup } from '../shared/load-node.ts';
import { db, validateCatalog } from '../shared/db.ts';
import { importRoster, parseCsv } from '../shared/csv.ts';
import { lineupErrors, openSlot, SLOTS } from '../shared/roster.ts';
import type { Player, Slot, StatKey } from '../shared/types.ts';

const cat = loadFromDisk(), lookup = schoolLookup(cat.schools);
const KEYS: StatKey[] = ['pwr', 'jmp', 'sta', 'tec', 'spd', 'srv'];
const HEAD = 'name,school,pos,number,year,height,weight,pwr,jmp,sta,tec,spd,srv,total,note';
const imp = (csv: string) => importRoster(csv, lookup);

test('catalogue sizes: 160 players, 16 schools, 16 coaches', () => {
  assert.equal(db.players.size, 160); assert.equal(db.schools.size, 16); assert.equal(db.coaches.size, 16);
  for (const s of db.schools.keys()) {
    const squad = cat.players.filter(p => p.schoolId === s);
    assert.equal(squad.length, 10, s);
    for (const [pos, n] of [['S', 1], ['OH', 2], ['OPP', 1], ['MB', 2], ['LI', 1]] as const) assert.ok(squad.filter(p => p.pos === pos).length >= n, `${s} can field ${pos}`);
    assert.equal(cat.coaches.filter(c => c.schoolId === s).length, 1, `${s} coach`);
  }
});
test('every row of the CSV became a player with exactly the file values', () => {
  const rows = parseCsv(fs.readFileSync(new URL('../data/players.csv', import.meta.url), 'utf8'));
  assert.equal(rows.length, 160);
  for (const r of rows) { const p = db.players.get(r.id!)!; assert.ok(p, r.id); assert.equal(p.name, r.name); assert.equal(p.pos, r.pos); assert.equal(p.total, Number(r.total)); for (const k of KEYS) assert.equal(p.stats[k], Number(r[k]), `${r.id} ${k}`); }
});
test('every attribute is valid and total is the rounded mean of the five core stats', () => {
  for (const p of cat.players) {
    assert.ok(['S', 'OH', 'OPP', 'MB', 'LI'].includes(p.pos)); assert.ok([1, 2, 3].includes(p.year), p.id);
    for (const k of KEYS) assert.ok(Number.isInteger(p.stats[k]) && p.stats[k] >= 1 && p.stats[k] <= 100, `${p.id} ${k}`);
    assert.ok(p.height >= 150 && p.height <= 215 && p.weight >= 45 && p.weight <= 120, p.id); assert.ok(p.number >= 1 && p.number <= 99);
    const s = p.stats; assert.equal(p.total, Math.round((s.pwr + s.jmp + s.sta + s.tec + s.spd) / 5), `${p.id} total`);
    assert.equal(p.derived, undefined, `${p.id} has estimated fields`);
  }
});
test('jersey numbers are unique inside a school and names are unique', () => {
  assert.equal(new Set(cat.players.map(p => p.schoolId + p.number)).size, 160);
  assert.equal(new Set(cat.players.map(p => p.name)).size, 160);
});
test('staff and coaches can never enter a line-up', () => {
  for (const x of [...cat.staff, ...cat.coaches]) {
    assert.ok(!db.players.has(x.id), x.id); assert.ok(!cat.players.some(p => p.name === x.name), x.name);
    const fake = x as unknown as Player;
    assert.ok([null, 'SUB'].includes(openSlot([], fake.pos)));
  }
  const by = (pos: string, i = 0) => cat.players.filter(p => p.pos === pos)[i]!;
  const legal = [['S', by('S')], ['OH1', by('OH')], ['OH2', by('OH', 1)], ['OPP', by('OPP')], ['MB1', by('MB')], ['MB2', by('MB', 1)], ['SUB', by('LI')]] as [Slot, Player][];
  const L = legal.map(([slot, player]) => ({ slot, player })); assert.deepEqual(lineupErrors(L), []);
  for (const x of [...cat.staff, ...cat.coaches]) for (const s of SLOTS) if (s !== 'SUB') assert.ok(lineupErrors(L.map(l => l.slot === s ? { slot: s, player: x as unknown as Player } : l)).length, `${x.name} at ${s}`);
});
test('lineupErrors rejects a non-player on the bench', () => {
  const by = (pos: string, i = 0) => cat.players.filter(p => p.pos === pos)[i]!;
  const L = [['S', by('S')], ['OH1', by('OH')], ['OH2', by('OH', 1)], ['OPP', by('OPP')], ['MB1', by('MB')], ['MB2', by('MB', 1)], ['SUB', cat.staff[0]]].map(([slot, player]) => ({ slot: slot as Slot, player: player as Player }));
  assert.ok(lineupErrors(L).length > 0, 'a manager was accepted as the seventh player');
});
test('validateCatalog catches broken references', () => {
  const c = () => structuredClone(readCatalog());
  assert.deepEqual(validateCatalog(c()), []);
  const cases: ((x: ReturnType<typeof c>) => void)[] = [x => { x.players[0]!.schoolId = 'nope'; }, x => { x.players[1]!.id = x.players[0]!.id; }, x => { x.players[0]!.stats.pwr = 101; }, x => { x.players[0]!.stats.pwr = NaN; }, x => { x.staff[0]!.id = x.players[0]!.id; }, x => { x.coaches[0]!.id = x.players[0]!.id; }, x => { x.synergies.push({ id: 'z', name: 'z', category: 'bond', description: '', icon: '', effects: [], conditions: [{ type: 'players', ids: ['ghost'] }] }); }];
  cases.forEach((f, i) => { const x = c(); f(x); assert.ok(validateCatalog(x).length > 0, `case ${i}`); });
});

/* ---- importer ---- */
test('importer: alias headers and long position names', () => {
  const r = imp('Character Name,Team,Position,Jersey,Grade,Height (cm),Weight (kg),Power,Jumping,Stamina,Technique,Speed,Serve,Overall\nAnn,Beacon Point Academy,Outside Hitter,7,2,180,70,70,71,72,73,74,75,72\nBo,BEACON,libero,8,1,165,58,30,60,80,80,80,30,66');
  assert.deepEqual(r.errors, []); assert.deepEqual(r.players.map(p => [p.pos, p.schoolId, p.number]), [['OH', 'beacon', 7], ['LI', 'beacon', 8]]);
  assert.deepEqual(r.players[0]!.stats, { pwr: 70, jmp: 71, sta: 72, tec: 73, spd: 74, srv: 75 });
});
test('importer: a 1-5 roster is scaled to 0-100', () => {
  const r = imp('name,school,pos,pwr,jmp,sta,tec,spd,srv,total\nA,beacon,S,3,4,3,5,4,2,4\nB,beacon,OH,3.5,4,3,5,4,2,4');
  assert.deepEqual(r.errors, []); assert.deepEqual(r.players[0]!.stats, { pwr: 60, jmp: 80, sta: 60, tec: 100, spd: 80, srv: 40 });
  assert.equal(r.players[0]!.total, 80); assert.equal(r.players[1]!.stats.pwr, 70); assert.ok(r.warnings.length);
});
test('importer: summed totals become an average on a 0-100 roster', () => {
  assert.equal(imp('name,school,pos,pwr,jmp,sta,tec,spd,total\nA,beacon,S,60,70,80,70,70,350').players[0]!.total, 70);
});
test('importer: summed totals become an average on a 1-5 roster', () => {
  assert.equal(imp('name,school,pos,pwr,jmp,sta,tec,spd,total\nA,beacon,S,3,4,3,4,4,18').players[0]!.total, 72);
});
test('importer: missing serve/height/weight/number are estimated and flagged', () => {
  const p = imp('name,school,pos,pwr,jmp,sta,tec,spd\nA,beacon,MB,60,70,80,70,70').players[0]!;
  for (const f of ['serve', 'height', 'weight', 'number', 'year', 'total']) assert.ok(p.derived!.includes(f), f);
  assert.equal(p.stats.srv, 65); assert.ok(p.height > 150 && p.weight > 40 && p.number >= 1);
});
test('importer: quoted commas, escaped quotes, CRLF and BOM', () => {
  const r = imp('\uFEFF' + HEAD + '\r\n"Vale, Orrin",beacon,S,1,1,180,70,60,60,60,60,60,60,60,"Says ""hi"", then\nleaves"\r\n\r\nB,beacon,S,1,1,180,70,60,60,60,60,60,60,60,\r\n');
  assert.deepEqual(r.errors, []); assert.equal(r.players.length, 2); assert.equal(r.players[0]!.name, 'Vale, Orrin'); assert.equal(r.players[0]!.note, 'Says "hi", then\nleaves');
});
test('importer: bad rows are reported, never dropped (every row is a player or an error)', () => {
  const good = (n: string) => `${n},beacon,S,1,1,180,70,60,60,60,60,60,60,60,`;
  const bad = [good('A'), good('A'), 'C,atlantis,S,1,1,180,70,60,60,60,60,60,60,60,', 'D,beacon,GOALIE,1,1,180,70,60,60,60,60,60,60,60,', ',beacon,S,1,1,180,70,60,60,60,60,60,60,60,', 'E,beacon,S,1,1,180,70,abc,60,60,60,60,60,60,', 'F,beacon,S,1,1,180,70,,60,60,60,60,60,60,', 'G,beacon,S,1,1,180,70,160,60,60,60,60,60,60,', 'H,beacon,S,1,1,180,70,-1,60,60,60,60,60,60,', 'I', good('J')];
  const r = imp([HEAD, ...bad].join('\n')); assert.equal(r.players.length, 2); assert.equal(r.errors.length, 9);
  for (const [i, re] of [[0, /line 3.*duplicate/], [1, /line 4.*school/], [2, /line 5.*position/], [3, /line 6.*name/], [4, /line 7.*pwr/]] as const) assert.match(r.errors[i]!, re);
});
test('importer: an unclosed quote must not swallow the following rows silently', () => {
  const r = imp('name,school,pos,pwr,jmp,sta,tec,spd,note\nA,beacon,S,60,60,60,60,60,"oops\nB,beacon,S,60,60,60,60,60,x\nC,beacon,S,60,60,60,60,60,x');
  assert.ok(r.players.length === 3 || r.errors.length > 0, `3 rows in, ${r.players.length} player(s) out, no error`);
});
test('importer: CR-only line endings must not produce an empty roster silently', () => {
  const r = imp('name,school,pos,pwr,jmp,sta,tec,spd\rA,beacon,S,60,60,60,60,60'); assert.ok(r.players.length || r.errors.length);
});
test('importer: one typo in a 1-5 roster must be reported, not turn everybody into a 4/100 player', () => {
  const r = imp('name,school,pos,pwr,jmp,sta,tec,spd\nA,beacon,S,3,4,3,4,4\nB,beacon,S,3,4,3,44,4\nC,beacon,S,3,4,3,4,4');
  assert.ok(r.errors.length + r.warnings.length > 0, `A imported with power ${r.players[0]?.stats.pwr}, no error or warning`);
});
test('importer: error line numbers match the file when it has blank lines', () => {
  assert.match(imp('name,school,pos,pwr,jmp,sta,tec,spd\n\n\nA,beacon,XX,60,60,60,60,60').errors[0]!, /line 4/);
});
test('importer: names without latin letters get usable, distinct ids', () => {
  const r = imp('name,school,pos,pwr,jmp,sta,tec,spd\n佐藤,beacon,S,60,60,60,60,60\n鈴木,beacon,S,60,60,60,60,60');
  assert.deepEqual(r.errors, []); assert.ok(r.players.every(p => p.id !== ''));
});
test('importer: impossible height, weight, year or total is not accepted as is', () => {
  const r = imp('name,school,pos,pwr,jmp,sta,tec,spd,height,weight,year,total\nA,beacon,S,60,60,60,60,60,-5,0,1.5,-9'), p = r.players[0];
  assert.ok(!p || (p.height > 0 && p.weight > 0 && Number.isInteger(p.year) && p.total >= 0), JSON.stringify(p));
});
