import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFromDisk } from '../shared/load-node.ts';
import { db, playSchools } from '../shared/db.ts';
import { makeRng } from '../shared/rng.ts';
import { schoolSquad } from '../shared/ai.ts';
import { simulateMatch } from '../shared/engine.ts';
import { describe as say, rallyLines } from '../shared/commentary.ts';
import type { MatchEvent, Rally } from '../shared/types.ts';

loadFromDisk();
const S = playSchools().map(s => s.id), rng = makeRng('talk'), name = (id: string) => db.players.get(id)!.name, team = (s: 0 | 1) => ['HOME', 'AWAY'][s]!;
const rallies: Rally[] = Array.from({ length: 80 }, (_, i) => simulateMatch(schoolSquad('a', S[i % 16]!, rng), schoolSquad('b', S[(i * 5 + 3) % 16]!, rng), 5, 'c' + i)).flatMap(m => m.rallies);
const lines = rallies.flatMap((r, i) => rallyLines(r, i, name, team).map(x => ({ ...x, r })));
const KILL = /crushes it|and it lands|for the point|detonates|over the top of everything|and scores|no chance|it drops|finds the floor|hammers|gone!/i;
const MISS = /misses|service error|cannot find the court|hits it out|overcooks|attack error/i, STUFF = /shuts the door|stuffed|monster block/i, ACE = /\bace\b|untouchable|nobody can keep it up/i, DIG = /keeps it alive|dives and digs|gets under it|reads it all the way/i;

test('sample is thousands of rallies and covers every kind of event', () => {
  assert.ok(rallies.length > 5000); const seen = new Set(lines.map(l => `${l.e.t}:${l.e.r}`));
  for (const k of ['serve:ace', 'serve:error', 'serve:in', 'receive:perfect', 'receive:ok', 'receive:poor', 'set:great', 'set:ok', 'set:poor', 'attack:kill', 'attack:error', 'attack:play', 'attack:blocked', 'block:point', 'block:touch', 'dig:up', 'timeout:undefined']) assert.ok(seen.has(k), k);
  assert.deepEqual([...new Set(rallies.flatMap(r => r.events.filter(e => e.t === 'attack' && e.r === 'kill').map(e => e.style)))].sort(), ['opposite', 'outside', 'pipe', 'quick', 'tip']);
});
test('no placeholders, undefined names or empty gaps', () => { for (const l of lines) { assert.doesNotMatch(l.text, /[{}]|undefined|null|NaN| {2}|^\s|\s$/); assert.match(l.text, /[.!]$/); } });
test('each line says what the event was, and nothing else', () => {
  for (const { e, text } of lines) { const is = (t: string, r: string) => e.t === t && e.r === r;
    assert.equal(KILL.test(text), is('attack', 'kill'), text); assert.equal(MISS.test(text), is('attack', 'error') || is('serve', 'error'), text); assert.equal(STUFF.test(text), is('block', 'point'), text); assert.equal(ACE.test(text), is('serve', 'ace'), text); assert.equal(DIG.test(text), is('dig', 'up'), text); }
});
test('every line names somebody who acted in the event', () => { for (const { e, text } of lines) if (e.t === 'timeout') assert.ok(text.includes(team(e.side))); else assert.ok(text.includes(name(e.p!)) || (e.p2 && text.includes(name(e.p2))), text); });
test('an ace line that names a passer names the one who was aced', () => { let n = 0; for (const { e, text, r } of lines) if (e.r === 'ace' && / past /.test(text)) { n++; assert.ok(text.includes(name(r.events.find(x => x.t === 'receive')!.p!)), text); } assert.ok(n > 20); });
test('back-row and side wording matches the hitter', () => { for (const { e, text } of lines) { if (/from the left/.test(text)) assert.equal(e.style, 'outside'); if (/right side/.test(text)) assert.equal(e.style, 'opposite'); if (/back row|pipe/i.test(text)) assert.equal(e.style, 'pipe'); if (/quick|first tempo/i.test(text)) assert.equal(e.style, 'quick'); } });
test('every event except the point, a failed pass and unknown types has a line', () => { for (const r of rallies) assert.equal(rallyLines(r, 0, name, team).length, r.events.filter(e => e.t !== 'point' && e.r !== 'fail').length); });
test('wording is stable for a key and varies between keys; substitutions read correctly', () => {
  const e: MatchEvent = { t: 'attack', side: 0, p: S[0]!, r: 'error' }, at = (k: string) => say(e, k, () => 'Ann', team); assert.equal(at('1:1'), at('1:1')); assert.ok(new Set(Array.from({ length: 30 }, (_, i) => at('k' + i))).size > 1);
  assert.equal(say({ t: 'sub', side: 0, p: 'in', p2: 'out', r: 'sub' }, 'x', id => id, team), 'in comes on for a tiring out.');
});
test('custom names with special characters are printed literally', () => {
  for (const n of ['Cash $$ Money', "A$'B", 'A$&B', '{q}']) { const t = say({ t: 'block', side: 0, p: 'a', p2: 'b', r: 'point' }, 'k', id => id === 'a' ? n : 'Bob', team); assert.ok(t.includes(n), `${n} -> ${t}`); }
});
