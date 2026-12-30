/** Any roster file must be playable in all five modes: 1-5 scale, game sense, no serve or height, thin schools, non-players. */
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { loadFromDisk } from '../../shared/load-node.ts'; import { db, playSchools } from '../../shared/db.ts'; import { makeRng } from '../../shared/rng.ts';
import { simulateMatch } from '../../shared/engine.ts'; import { schoolSquad } from '../../shared/ai.ts'; import { teamErrors } from '../../shared/roster.ts';
import { boot, nextAction } from './helpers.ts'; import { MODES } from '../../shared/api.ts';
function synthetic() {
  const r = makeRng('pack'), d = () => 1 + r.int(5), out = ['name,school,position,weight,pwr,jmp,sta,gs,tec,spd,total']; let n = 0;
  const add = (school: string, pos: string) => { const v = [d(), d(), d(), d(), d(), d()]; out.push([`Person ${++n}`, school, pos, 60 + r.int(25), ...v, v.reduce((a, b) => a + b)].join(',')); };
  for (let s = 0; s < 14; s++) for (const p of ['S', 'OH', 'OH', 'OPP', 'MB', 'MB', 'LI', 'OH']) add(`Full ${s}`, p);
  for (const [s, ps] of [['Thin A', ['OH', 'S', 'LI', 'OPP']], ['Thin B', ['OH', 'LI', 'OH', 'S', 'OPP', 'MB', 'MB']], ['Solo A', ['MB']], ['Solo B', ['OH', 'MB', 'N/']]] as const) ps.forEach(p => add(s, p)); add('Full 0', 'COACH'); add('Full 1', 'MGR'); for (let i = 0; i < 4; i++) add('Thin A', 'MB'); return out.join('\n');
}
test('a custom roster runs every mode to the end', async () => {
  const given = process.env.PACK_FILE, file = given ?? path.join(os.tmpdir(), `pack-${process.pid}.csv`); if (!given) fs.writeFileSync(file, synthetic());
  loadFromDisk(file, process.env.PACK_COACHES); if (!given) fs.unlinkSync(file);
  const rows = given ? fs.readFileSync(given, 'utf8').trim().split('\n').length - 1 : 14 * 8 + 4 + 7 + 1 + 3 + 2 + 4;
  assert.equal(db.players.size + db.staff.size, rows, 'no row may be lost'); assert.equal(db.staff.size, 3); assert.equal(playSchools().length, 16);
  for (const s of playSchools()) assert.deepEqual(teamErrors(schoolSquad(s.id, s.id, makeRng(s.id))), []);
  const app = await boot(), done: string[] = [];
  try { for (const mode of MODES) for (let k = 0; k < (given ? 8 : 2); k++) { const c = await app.client(); let r = await c.start(mode); for (let i = 0; i < 900 && r.status !== 'done'; i++) r = (await c.act(r, nextAction(r)!)).run; assert.equal(r.status, 'done', mode); done.push(`${mode}:${r.result!.placement}`); } } finally { await app.close(); }
  if (given) { console.log(done.join(' ')); const wins = new Map<string, number>(), ts = playSchools().map(s => schoolSquad(s.id, s.id, makeRng(s.id))); for (const a of ts) for (const b of ts) if (a !== b) for (let j = 0; j < 4; j++) { const w = simulateMatch(a, b, 3, a.id + b.id + j).winner ? b : a; wins.set(w.name, (wins.get(w.name) ?? 0) + 1); } console.log([...wins].sort((a, b) => b[1] - a[1]).map(([n, w]) => `${n} ${(w / 1.2).toFixed(0)}%`).join(', ')); console.log('synergies', db.synergies.length); }
});
