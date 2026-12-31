/** HTTP layer: sessions, limits, routing. Game rules live in modes/, SQL in store.ts. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { MODES, type Action, type ActionResponse, type Home, type ModeId, type RunView, type SpinView } from '../shared/api.ts';
import { db } from '../shared/db.ts';
import { loadFromDisk } from '../shared/load-node.ts';
import { addDays, createClock, weekStart, type Clock } from './clock.ts';
import { GameError, type Base, type Ctx } from './modes/common.ts';
import { initRun, reduce, runView } from './modes/index.ts';
import { buildField } from './modes/spin.ts';
import { openHeadshots } from './headshots.ts';
import { BLUE_LOCK, openUniverse } from './universe.ts';
import { newId, openStore, type Run, type User } from './store.ts';

export interface AppOptions {
  dbPath: string; secret: string; clock?: Clock; distDir?: string; /** folder with the user's own pictures */ headshotDir?: string; cookieSecure?: boolean; trustProxy?: boolean;
  /** extra origins allowed to POST (the dev server) */ origins?: string[];
  /** requests per window: auth per IP per 10 minutes, actions per user per minute */ limits?: { auth: number; action: number };
}
class HttpError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
const fail = (status: number, message: string): never => { throw new HttpError(status, message); };

const derive = (pw: string, salt: Buffer) => new Promise<Buffer>((res, rej) => scrypt(pw, salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => e ? rej(e) : res(k)));
const hashPassword = async (pw: string) => { const salt = randomBytes(16); return `${salt.toString('base64')}.${(await derive(pw, salt)).toString('base64')}`; };
const checkPassword = async (pw: string, stored: string) => { const [s, h] = stored.split('.').map(x => Buffer.from(x, 'base64')) as [Buffer, Buffer]; return timingSafeEqual(await derive(pw, s), h); };
const NOBODY = `${randomBytes(16).toString('base64')}.${randomBytes(32).toString('base64')}`; // same work for unknown names

function limiter(max: number, windowMs: number) {
  const hits = new Map<string, { n: number; until: number }>();
  return (key: string) => {
    const t = Date.now(); if (hits.size > 10_000) for (const [k, v] of hits) if (v.until < t) hits.delete(k);
    let h = hits.get(key); if (!h || h.until < t) hits.set(key, h = { n: 0, until: t + windowMs });
    if (++h.n > max) fail(429, 'Too many requests. Wait a moment and try again.');
  };
}
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const FEATURED: Record<ModeId, string> = { draft: 'Draft against 15 schools.', auction: 'Bid against five rivals.', spin: 'The wheel picks your seven.', create: 'Build a player from six others.', dream: 'Pick one of four for every slot.' };

export function createApp(o: AppOptions) {
  if (!db.config) loadFromDisk();
  const store = openStore(o.dbPath), clock = o.clock ?? createClock(), limits = o.limits ?? { auth: 30, action: 600 };
  const authLimit = limiter(limits.auth, 600_000), actionLimit = limiter(limits.action, 60_000), dist = path.resolve(o.distDir ?? fileURLToPath(new URL('../dist', import.meta.url)));
  const headshots = openHeadshots(o.headshotDir ?? fileURLToPath(new URL('../headshots', import.meta.url)));
  const catalogJson = Buffer.from(JSON.stringify(db.catalog)), catalogGz = gzipSync(catalogJson), catalogTag = `"${createHash('sha256').update(catalogJson).digest('hex').slice(0, 20)}"`;

  const secretSeed = (label: string) => createHmac('sha256', o.secret).update(label).digest('hex');
  /** Every other universe by its id. Volleyball keeps the plain /api addresses. */
  const universes = new Map([BLUE_LOCK].map(u => [u.id, openUniverse(u, store, clock, secretSeed, fail)]));
  /** One field per day for everybody: built once from yesterday's submissions, then only read. */
  function field(day: string) {
    const hit = store.savedField(day); if (hit) return hit;
    store.saveField(day, buildField(store.submissions(addDays(day, -1)), secretSeed(`field:${day}`)), clock.now()); return store.savedField(day)!;
  }
  const ctxFor = (r: Pick<Run, 'id' | 'salt' | 'mode' | 'day' | 'ranked'>, u: User): Ctx => ({ seed: secretSeed(`run:${r.id}:${r.salt}`), now: clock.now(), runId: r.id, userName: u.name, ranked: !!r.ranked, field: r.mode === 'spin' ? field(r.day) : [] });
  function view(r: Run, s: Base, c: Ctx, rev: number): RunView {
    const v = runView({ id: r.id, day: r.day, ranked: !!r.ranked }, s, c);
    if (r.mode === 'spin' && r.ranked && s.result && s.result.placement !== 'abandoned') (v.view as SpinView).ranking = store.ranking(r);
    return { ...v, rev };
  }
  const show = (r: Run, u: User) => view(r, JSON.parse(r.state) as Base, ctxFor(r, u), r.rev);
  const me = (u: { id: string }) => store.me(u.id, clock.day(), clock.nextReset(), clock.timezone);

  function startRun(u: User, mode: ModeId) {
    if (mode === 'spin') field(clock.day()); // outside the transaction, so the cache never holds an uncommitted field
    return store.tx(() => {
      const active = store.activeRun(u.id, mode); if (active) return show(active, u);
      const day = clock.day(), r = { id: newId(), user_id: u.id, mode, day, ranked: store.rankedLeft(u, mode, day) ? 1 : 0, salt: newId(16) };
      store.insertRun(r, initRun(mode, ctxFor(r, u)), clock.now()); return show(store.getRun(r.id)!, u);
    });
  }
  function act(u: User, id: string, body: Record<string, unknown>, revAtArrival: number | undefined): ActionResponse {
    return store.tx(() => {
      const r = store.getRun(id) ?? fail(404, 'No such run'); if (r.user_id !== u.id) fail(403, 'That run belongs to someone else');
      // A second click sent before the first answer arrived must not act twice.
      if (revAtArrival !== r.rev || (body.rev !== undefined && body.rev !== r.rev)) fail(409, 'This run has already moved on');
      const c = ctxFor(r, u), out = reduce(JSON.parse(r.state) as Base, body as unknown as Action, c);
      if (!store.saveAction(r, out, clock.day(), c.now)) fail(409, 'This run has already moved on');
      return { run: view(r, out.state, c, r.rev + 1), ...(out.match ? { matchId: out.match.id } : {}), ...(out.log ? { log: out.log } : {}) };
    });
  }
  function home(u: User): Home {
    const day = clock.day(), n = Math.floor(Date.parse(day) / 86400_000), players = db.catalog.players, schools = db.catalog.schools, mode = MODES[n % MODES.length]!;
    return { me: me(u), featured: { mode, line: FEATURED[mode] }, featuredPlayerId: players[n * 37 % players.length]!.id, featuredSchoolId: schools[n * 5 % schools.length]!.id, recent: store.recentRuns(u.id), board: store.leaderboard(day, day, 'all', u.id, 10).rows, champions: store.champions() };
  }

  /* ---------- requests ---------- */
  const token = (req: IncomingMessage) => /(?:^|;\s*)sid=([\w-]{20,})/.exec(req.headers.cookie ?? '')?.[1];
  const ip = (req: IncomingMessage) => (o.trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim()) || req.socket.remoteAddress || '?';
  const setCookie = (res: ServerResponse, value: string, age: number) => res.setHeader('Set-Cookie', `sid=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${o.cookieSecure ? '; Secure' : ''}`);
  const signIn = (req: IncomingMessage, res: ServerResponse, userId: string) => { const old = token(req); if (old) store.closeSession(old); setCookie(res, store.openSession(userId, clock.now()), 90 * 86400); return me({ id: userId }); };
  function sameOrigin(req: IncomingMessage) {
    const origin = req.headers.origin; if (!origin) return req.headers['sec-fetch-site'] !== 'cross-site';
    if (o.origins?.includes(origin)) return true;
    const host = (o.trustProxy && req.headers['x-forwarded-host']) || req.headers.host; try { return new URL(origin).host === host; } catch { return false; }
  }
  async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
    const parts: Buffer[] = []; let size = 0;
    for await (const c of req as AsyncIterable<Buffer>) { size += c.length; if (size > 16_384) fail(413, 'Request too large'); parts.push(c); }
    if (!size) return {}; if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) fail(400, 'Send JSON');
    let v: unknown; try { v = JSON.parse(Buffer.concat(parts).toString()); } catch { fail(400, 'Invalid JSON'); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) fail(400, 'Send a JSON object'); return v as Record<string, unknown>;
  }
  function json(req: IncomingMessage, res: ServerResponse, status: number, value: unknown) {
    let buf = Buffer.from(JSON.stringify(value)); res.setHeader('Content-Type', 'application/json; charset=utf-8'); if (!res.hasHeader('Cache-Control')) res.setHeader('Cache-Control', 'no-store');
    if (buf.length > 2048) { res.setHeader('Vary', 'Accept-Encoding'); if (/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) { buf = gzipSync(buf, { level: 5 }); res.setHeader('Content-Encoding', 'gzip'); } }
    res.setHeader('Content-Length', buf.length); res.writeHead(status); res.end(buf);
  }
  async function auth(kind: string, req: IncomingMessage, res: ServerResponse, u: User | undefined) {
    const body = await readBody(req);
    if (kind === 'logout') { const t = token(req); if (t) store.closeSession(t); setCookie(res, '', 0); return { ok: true }; }
    if (kind === 'guest' && u) return me(u);
    authLimit(ip(req));
    if (kind === 'guest') { let name: string; do name = `Guest ${1000 + randomBytes(4).readUInt32LE() % 9_000_000}`; while (store.userByName(name)); return signIn(req, res, store.createUser(name, null, clock.now())); }
    const name = typeof body.name === 'string' ? body.name.normalize('NFC').replace(/\s+/g, ' ').trim() : '', password = typeof body.password === 'string' ? body.password : '';
    if (password.length > 200) fail(400, 'That password is too long');
    if (kind === 'login') {
      const found = store.userByName(name), ok = await checkPassword(password, found?.pass ?? NOBODY);
      return found?.pass && ok ? signIn(req, res, found.id) : fail(401, 'Wrong name or password');
    }
    if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _.'-]{1,18}[\p{L}\p{N}]$/u.test(name)) fail(400, 'Names are 3 to 20 letters or digits');
    if (/^(guest|computer)/i.test(name)) fail(400, 'That name is reserved'); if (password.length < 8) fail(400, 'Use a password of at least 8 characters');
    if (store.userByName(name)) fail(409, 'That name is taken');
    const pass = await hashPassword(password); // the name may have been taken meanwhile, hence the second check
    if (store.userByName(name)) fail(409, 'That name is taken');
    return signIn(req, res, u?.guest && store.upgradeGuest(u.id, name, pass) ? u.id : store.createUser(name, pass, clock.now()));
  }
  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<unknown> {
    const t = token(req), u = t ? store.sessionUser(t, clock.now()) : undefined, signedIn = () => u ?? fail(401, 'Sign in or continue as a guest first');
    const p = url.pathname.split('/').slice(2), route = `${req.method} ${p[0]}`;
    if (req.method === 'POST') {
      if (!sameOrigin(req)) fail(403, 'Cross-origin request refused');
      if (p[0] === 'auth' && p.length === 2 && ['guest', 'signup', 'login', 'logout'].includes(p[1]!)) return auth(p[1]!, req, res, u);
      if (p[0] === 'u') {
        const un = universes.get(p[1]!) ?? fail(404, 'Not found'); if (p[2] !== 'runs' || !(p.length === 3 || (p.length === 5 && p[4] === 'action'))) fail(404, 'Not found');
        const who = signedIn(); actionLimit(who.id); if (p.length === 3) return un.start(who, (await readBody(req)).mode);
        const rev = un.revOf(p[3]!), body = await readBody(req); if (typeof body.type !== 'string') fail(400, 'Unknown action'); return un.act(who, p[3]!, body, rev);
      }
      if (p[0] !== 'runs' || !(p.length === 1 || (p.length === 3 && p[2] === 'action'))) fail(404, 'Not found');
      const who = signedIn(); actionLimit(who.id);
      if (p.length === 1) { const { mode } = await readBody(req); return MODES.includes(mode as ModeId) ? startRun(who, mode as ModeId) : fail(400, 'Unknown mode'); }
      const rev = store.revOf(p[1]!), body = await readBody(req); if (typeof body.type !== 'string') fail(400, 'Unknown action'); return act(who, p[1]!, body, rev);
    }
    if (req.method === 'GET' && p[0] === 'u') return (universes.get(p[1]!) ?? fail(404, 'Not found')).get(p.slice(2), url, u, signedIn);
    if (p.length === 1) switch (route) {
      case 'GET home': return home(signedIn());
      case 'GET me': return me(signedIn());
      case 'GET stats': return store.stats();
      case 'GET headshots': return headshots.list();
      case 'GET field': return { day: clock.day(), squads: field(clock.day()) };
      case 'GET leaderboard': {
        const period = url.searchParams.get('period') ?? 'daily', mode = url.searchParams.get('mode') ?? 'all', day = clock.day();
        if (!['daily', 'weekly', 'all'].includes(period) || !['all', ...MODES].includes(mode)) fail(400, 'Unknown leaderboard');
        return { ...store.leaderboard(period === 'daily' ? day : period === 'weekly' ? weekStart(day) : '0000', day, mode as ModeId | 'all', u?.id), day };
      }
    }
    if (p.length === 2) switch (route) {
      case 'GET runs': { const who = signedIn(), r = store.getRun(p[1]!) ?? fail(404, 'No such run'); return r.user_id === who.id ? show(r, who) : fail(403, 'That run belongs to someone else'); }
      case 'GET matches': { const m = store.getMatch(p[1]!, u?.id); return m === 'private' ? fail(403, 'That run is still being played') : m ?? fail(404, 'No such match'); }
      case 'GET profile': return store.profile(p[1] === 'me' ? signedIn().id : p[1]!, clock.day()) ?? fail(404, 'No such player');
    }
    return fail(404, 'Not found');
  }
  function serveStatic(req: IncomingMessage, res: ServerResponse, url: URL) {
    if (req.method !== 'GET' && req.method !== 'HEAD') fail(404, 'Not found');
    let rel = ''; try { rel = decodeURIComponent(url.pathname); } catch { fail(400, 'Bad path'); }
    let file = path.resolve(dist, '.' + path.posix.normalize('/' + rel.replaceAll('\\', '/'))); if (rel.includes('\0') || (file !== dist && !file.startsWith(dist + path.sep))) fail(404, 'Not found');
    const isFile = (f: string) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
    if (!isFile(file)) { if (path.extname(rel)) fail(404, 'Not found'); file = path.join(dist, 'index.html'); if (!isFile(file)) fail(404, 'The web app is not built yet. Run: npm run build'); }
    res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream'); res.setHeader('Cache-Control', rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    res.writeHead(200); if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  }
  async function handler(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'same-origin'); res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
    if (o.cookieSecure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    try {
      if (!URL.canParse(req.url ?? '/', 'http://local')) fail(400, 'Bad address');
      const url = new URL(req.url ?? '/', 'http://local');
      if (url.pathname === '/api/catalog' && req.method === 'GET') {
        res.setHeader('ETag', catalogTag); res.setHeader('Cache-Control', 'no-cache'); res.setHeader('Vary', 'Accept-Encoding'); if (req.headers['if-none-match'] === catalogTag) { res.writeHead(304); res.end(); return; }
        const gz = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')); if (gz) res.setHeader('Content-Encoding', 'gzip'); res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.writeHead(200); res.end(gz ? catalogGz : catalogJson); return;
      }
      if (url.pathname.startsWith('/headshots/') && (req.method === 'GET' || req.method === 'HEAD')) { if (!headshots.serve(url.pathname.slice(11), req, res)) fail(404, 'No picture'); return; }
      if (url.pathname.startsWith('/api/')) json(req, res, 200, await api(req, res, url)); else serveStatic(req, res, url);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : e instanceof GameError ? 400 : 500; if (status === 500) console.error(`${req.method} ${req.url}`, e);
      if (res.headersSent) { res.destroy(); return; } if (status === 413) res.setHeader('Connection', 'close');
      json(req, res, status, { error: status === 500 ? 'Something went wrong on our side' : (e as Error).message });
    }
  }
  return Object.assign(handler, { store, clock, /** builds today's field; called at boot and at every reset */ rollover: () => { field(clock.day()); }, close: () => store.close() });
}
