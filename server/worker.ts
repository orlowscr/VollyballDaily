/**
 * The game on Cloudflare. Pages and scripts are static files; everything under /api goes to one Durable Object,
 * which holds the whole database and answers one request at a time, just as the Node server does.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import coaches from '../data/coaches.json';
import config from '../data/config.json';
import gameplans from '../data/gameplans.json';
import players from '../data/players.json';
import schools from '../data/schools.json';
import synergies from '../data/synergies.json';
import { db, loadCatalog } from '../shared/db.ts';
import { catalogOf } from '../shared/load.ts';
import m1 from './migrations/001_init.sql';
import m2 from './migrations/002_new_cast.sql';
import m3 from './migrations/003_universes.sql';
import m4 from './migrations/004_rooms.sql';
import { createClock } from './clock.ts';
import { createCore, fail } from './core.ts';
import { sendBoards } from './sheet.ts';
import type { Sql, SqlValue } from './store.ts';

type Row = Record<string, string | number | null | ArrayBuffer>;
/** The parts of Cloudflare's API used here. */
interface State { storage: { sql: { exec(text: string, ...a: unknown[]): { toArray(): Row[] } }; transactionSync<T>(fn: () => T): T; getAlarm(): Promise<number | null>; setAlarm(at: number): Promise<void> } }
interface Env { GAME: { idFromName(name: string): unknown; get(id: unknown): { fetch(r: Request): Promise<Response> } }; ASSETS: { fetch(r: Request): Promise<Response> }; GAME_TZ?: string; /** secret: where the leaderboard sheet listens */ SHEET_URL?: string }

function adapt({ storage }: State): Sql {
  const put = (a: SqlValue[]) => a.map(v => v instanceof Uint8Array ? new Uint8Array(v).buffer : v), take = (r: Row) => { for (const k in r) if (r[k] instanceof ArrayBuffer) (r as Record<string, unknown>)[k] = new Uint8Array(r[k]); return r; };
  const all = (text: string, a: SqlValue[]) => storage.sql.exec(text, ...put(a)).toArray().map(take);
  return { exec: text => { storage.sql.exec(text); }, close: () => {}, transaction: fn => storage.transactionSync(fn),
    prepare: text => ({ all: (...a) => all(text, a), get: (...a) => all(text, a)[0], run: (...a) => { all(text, a); return { changes: Number(all('SELECT changes() n', [])[0]!.n) }; } }) };
}
/** Made up once and kept in the database, so nobody has to set it and no deploy can change it. Every result depends on it. */
function secretOf(sql: Sql): string {
  sql.exec('CREATE TABLE IF NOT EXISTS server_secret (value TEXT NOT NULL)');
  const get = () => (sql.prepare('SELECT value FROM server_secret').get() as { value: string } | undefined)?.value;
  if (!get()) sql.prepare('INSERT INTO server_secret VALUES (?)').run([...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('')); return get()!;
}
/** Lets the Node-style handler answer a web Request. */
function answer(handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>, r: Request): Promise<Response> {
  return new Promise((resolve, reject) => {
    const url = new URL(r.url), headers: Record<string, string> = Object.fromEntries(r.headers); headers.host = url.host;
    headers['x-forwarded-for'] = r.headers.get('cf-connecting-ip') ?? ''; // set by Cloudflare, never taken from the visitor
    delete headers['x-forwarded-host']; delete headers['accept-encoding']; // Cloudflare compresses on the way out
    const out = new Headers(); let status = 200, sent = false; const body = r.body;
    const req = { method: r.method, url: url.pathname + url.search, headers, socket: {}, async *[Symbol.asyncIterator]() { if (!body) return; const from = body.getReader(); try { for (;;) { const x = await from.read(); if (x.done) return; yield x.value; } } finally { from.releaseLock(); } } };
    const res = {
      get headersSent() { return sent; }, setHeader: (k: string, v: string | number) => { out.set(k, String(v)); }, hasHeader: (k: string) => out.has(k), writeHead: (n: number) => { status = n; sent = true; },
      end: (b?: Uint8Array | string) => { sent = true; out.delete('content-length'); resolve(new Response(b === undefined || status === 304 ? null : b as BodyInit, { status, headers: out })); }, destroy: () => reject(new Error('The answer was cut off')),
    };
    handler(req as unknown as IncomingMessage, res as unknown as ServerResponse).catch(reject);
  });
}
export class Game {
  private app: ReturnType<typeof createCore>;
  private state: State;
  private env: Env;
  constructor(state: State, env: Env) {
    this.state = state; this.env = env;
    if (!db.config) loadCatalog(catalogOf({ schools, players, coaches, synergies, gameplans, config }));
    const sql = adapt(state);
    this.app = createCore({ sql, migrations: [['001_init.sql', m1], ['002_new_cast.sql', m2], ['003_universes.sql', m3], ['004_rooms.sql', m4]], secret: secretOf(sql), clock: createClock(env.GAME_TZ || 'America/New_York'), cookieSecure: true, trustProxy: true, onBoards: () => { if (env.SHEET_URL) void state.storage.setAlarm(Date.now() + 10_000); },
      serveStatic: () => fail(404, 'Not found'), headshots: { list: () => ({}), serve: () => false } });
    if (env.SHEET_URL) void state.storage.getAlarm().then(at => { if (at === null) return state.storage.setAlarm(Date.now() + 10_000); });
  }
  /** Updates the sheet soon after a ranked run ends, and at the start of every game day. */
  async alarm() {
    if (!this.env.SHEET_URL) return; await this.state.storage.setAlarm(Date.parse(this.app.clock.nextReset()) + 5000); // first, so a run that ends meanwhile can bring it forward
    try { await sendBoards(this.env.SHEET_URL, this.app.boards()); } catch (e) { console.error((e as Error).message); await this.state.storage.setAlarm(Date.now() + 300_000); }
  }
  fetch(r: Request) { return answer(this.app, r); }
}
export default {
  fetch(r: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(r.url); if (!/^\/(api|headshots)\//.test(pathname)) return env.ASSETS.fetch(r);
    return env.GAME.get(env.GAME.idFromName('main')).fetch(r);
  },
};
