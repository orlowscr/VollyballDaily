import test, { after, before } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import http from 'node:http'; import vm from 'node:vm'; import { once } from 'node:events'; import type { AddressInfo } from 'node:net';
import { sendBoards, type SheetBoard } from '../../server/sheet.ts'; import { db } from '../../shared/db.ts'; import { boot, playThrough } from './helpers.ts';
let app: Awaited<ReturnType<typeof boot>>; before(async () => { app = await boot(); }); after(() => app.close());
/** Just enough of Google's services to run the real script. */
function google() {
  const tabs = new Map<string, unknown[][]>(), props = new Map<string, string>();
  const sheet = (g: unknown[][]) => ({ setFrozenRows() {}, getLastRow: () => g.findLastIndex(r => r?.some(c => c !== '' && c !== undefined)) + 1, getLastColumn: () => Math.max(...g.map(r => r?.length ?? 0)),
    getRange: (r: number, c: number, n: number, m: number) => ({ setValues(v: unknown[][]) { v.forEach((row, i) => { const t = g[r - 1 + i] ??= []; row.forEach((x, k) => { t[c - 1 + k] = x; }); }); return this; }, setFontWeight() { return this; }, setNumberFormat() { return this; }, clearContent() { for (let i = 0; i < n; i++) g[r - 1 + i] = Array(m).fill(''); } }) });
  const ctx = vm.createContext({ PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props.get(k) ?? null, setProperty: (k: string, v: string) => props.set(k, v) }) }, Utilities: { getUuid: () => crypto.randomUUID() }, LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n: string) => tabs.has(n) ? sheet(tabs.get(n)!) : null, insertSheet: (n: string) => { tabs.set(n, []); return sheet(tabs.get(n)!); } }) }, ContentService: { MimeType: { JSON: 'j' }, createTextOutput: (t: string) => ({ t, setMimeType() { return this; } }) } });
  vm.runInContext(fs.readFileSync(new URL('../../sheets/Leaderboard.gs', import.meta.url), 'utf8'), ctx);
  return { rows: (n: string) => (tabs.get(n) ?? []).slice(1).filter(r => r.some(c => c !== '')), key: () => vm.runInContext('key()', ctx) as string, post: (key: string, body: string) => (ctx.doPost as (e: unknown) => { t: string })({ parameter: { key }, postData: { contents: body } }).t };
}
test('the sheet keeps the top 50 and deletes everybody else', async () => {
  const g = google(), s = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; r.end(g.post(new URL(q.url!, 'http://x').searchParams.get('key') ?? '', b)); }).listen(0, '127.0.0.1'); await once(s, 'listening');
  try {
    const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}/?key=`, tab = 'Haikyuu today', list = (n: number, from = 0): SheetBoard[] => [{ tab, rows: Array.from({ length: n }, (_, i) => [`P${i + from}`, 1000 - i, 1, 0, '', '', '']) }];
    await assert.rejects(sendBoards(url + 'wrong', list(1)), /Wrong key/); await sendBoards(url + g.key(), list(70)); assert.equal(g.rows(tab).length, 50); assert.deepEqual(g.rows(tab)[49]!.slice(0, 3), [50, 'P49', 951]);
    await sendBoards(url + g.key(), list(50, 1)); assert.ok(!g.rows(tab).some(r => r[1] === 'P0'), 'whoever drops out is gone'); await sendBoards(url + g.key(), [{ tab, rows: [['=1+1', 5, 1, 0, '', '', '']] }, { tab: 'Elsewhere', rows: [['x', 1, 1, 1, '', '', '']] }]); assert.equal(g.rows(tab).length, 1); assert.equal(g.rows(tab)[0]![1], "'=1+1"); assert.equal(g.rows('Elsewhere').length, 0);
    const me = await app.client(), run = await playThrough(me, await me.start('spin')); assert.equal(run.status, 'done'); const boards = app.app.boards(); assert.equal(boards.length, 6); await sendBoards(url + g.key(), boards);
    for (const n of ['Haikyuu today', 'Haikyuu this week', 'Haikyuu all time']) assert.deepEqual(g.rows(n)[0]!.slice(0, 3), [1, me.name, run.result!.points]); assert.equal(g.rows('Blue Lock today').length, 0);
    const row = g.rows('Haikyuu today')[0]!, best = app.app.store.leaderboard(app.app.clock.day(), app.app.clock.day(), 'all').rows[0]!.best!; assert.equal(best.points, run.result!.points); assert.equal(best.team.lineup.length, 7);
    assert.equal(row[6], db.plans.get(best.team.plan)!.name); assert.equal(row[7], db.coaches.get(best.team.coachId)!.name); for (const l of best.team.lineup) assert.ok(String(row[8]).includes(`${l.player.name} (${db.schools.get(l.player.schoolId)!.name})`), l.player.name);
  } finally { s.close(); }
});
