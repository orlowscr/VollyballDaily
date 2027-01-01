import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Action, ActionResponse, AuctionView, CreateView, DraftView, DreamView, Me, ModeId, RunView } from '../../shared/api.ts';
import type { Player, StatKey } from '../../shared/types.ts';
import { db, STATS } from '../../shared/db.ts';
import { bestPlan, fitValue, roleValue } from '../../shared/ai.ts';
import { openPositions } from '../../shared/roster.ts';
import { createApp } from '../../server/app.ts';
import { createClock } from '../../server/clock.ts';

export const NOON = Date.parse('2026-03-02T17:00:00Z'); // noon in New York
export interface Client { id: string; name: string; me: Me; cookie: string; req<T = any>(method: string, url: string, body?: unknown, headers?: Record<string, string>): Promise<{ status: number; body: T; headers: Headers }>;
  start(mode: ModeId): Promise<RunView>; act(run: RunView | string, a: Action): Promise<ActionResponse>; fails(run: RunView | string, a: unknown, status?: number): Promise<string>; get(id: string): Promise<RunView> }

export async function boot(at = NOON) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sixth-')), time = { now: at };
  const app = createApp({ dbPath: path.join(dir, 'test.sqlite'), clock: createClock('America/New_York', () => time.now), secret: 'test-secret-value', limits: { auth: 1e6, action: 1e6 } });
  const server = http.createServer(app).listen(0, '127.0.0.1'); await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; let n = 0;
  const client = async (guest = false, name = `Tester ${++n}`): Promise<Client> => {
    const c = { id: '', name, cookie: '' } as Client;
    c.req = async (method, p, body, headers = {}) => {
      const r = await fetch(url + p, { method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(c.cookie ? { cookie: c.cookie } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = r.headers.getSetCookie()[0]; if (set) c.cookie = set.split(';')[0]!;
      const text = await r.text(); let parsed: any = text; try { parsed = JSON.parse(text); } catch { /* not JSON */ } return { status: r.status, body: parsed, headers: r.headers };
    };
    const ok = async (method: string, p: string, body?: unknown) => { const r = await c.req(method, p, body); if (r.status !== 200) throw new Error(`${p} ${JSON.stringify(body)} -> ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
    c.start = mode => ok('POST', '/api/runs', { mode }); c.get = id => ok('GET', `/api/runs/${id}`);
    const rid = (r: RunView | string) => typeof r === 'string' ? r : r.id;
    c.act = (r, a) => ok('POST', `/api/runs/${rid(r)}/action`, a);
    c.fails = async (r, a, status = 400) => { const before = JSON.stringify(await c.get(rid(r))), x = await c.req('POST', `/api/runs/${rid(r)}/action`, a); if (x.status !== status) throw new Error(`expected ${status}, got ${x.status} for ${JSON.stringify(a)}: ${JSON.stringify(x.body).slice(0, 200)}`); if (JSON.stringify(await c.get(rid(r))) !== before) throw new Error('a refused action changed the run'); return x.body.error; };
    c.me = guest ? await ok('POST', '/api/auth/guest') : await ok('POST', '/api/auth/signup', { name, password: 'correct horse' }); c.id = c.me.id; return c;
  };
  return { url, app, time, dir, client, async close() { server.closeAllConnections(); server.close(); app.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

const P = (id: string): Player => db.players.get(id)!;
const best = (ids: string[], f: (p: Player) => number) => [...ids].sort((a, b) => f(P(b)) - f(P(a)))[0]!;
const coach = (ids: string[]) => { const v = (id: string) => db.coaches.get(id)!.effects.reduce((a, e) => a + e.pct * (e.scope === 'all' ? 2 : 1), 0); return [...ids].sort((a, b) => v(b) - v(a))[0]!; };
/** What an average player of this position is worth. */
const average = (pos: string) => { const v = [...db.players.values()].filter(p => p.pos === pos).map(roleValue); return v.reduce((a, b) => a + b, 0) / v.length; };
/** A sensible bot: only looks at what the API shows. Returns null when the run is done. */
export function nextAction(r: RunView): Action | null {
  const v = r.view, fit = (p: Player) => fitValue(p, v.lineup, v.coachId) - (p.pos === 'LI' && v.lineup.length < 4 ? 12 : 0);
  if (r.step === 'done') return null;
  if (r.step === 'lineup') return { type: 'lock', captainId: v.captainId!, aceId: v.aceId!, plan: v.plan! };
  if (r.status === 'tournament') { // look at the next opponent, then choose a gameplan
    const t = r.tournament!, f = r.userFixture!, team = (id: string) => t.teams.find(x => x.id === id)!; return { type: 'play', plan: bestPlan(team(t.userTeamId), team(f.a === t.userTeamId ? f.b : f.a).plan) }; }
  switch (r.mode) {
    case 'draft': { const d = v as DraftView; if (r.step === 'school') return { type: 'school', schoolId: [...db.schools.values()].find(x => !x.partial)!.id }; if (r.step === 'coach') return { type: 'coach', coachId: coach(d.coachPool) };
      return { type: 'pick', playerId: best(d.pool.filter(x => !d.blocked.includes(x)), fit) }; }
    case 'auction': { const a = v as AuctionView; if (r.step === 'coach') return { type: 'coach', coachId: coach(a.coachPool) }; if (r.step === 'freeAgents') return { type: 'sign', playerId: best(a.freeAgents, fit) };
      const l = a.lot!, p = P(l.playerId), worth = a.budget / (7 - a.lineup.length) * Math.exp((roleValue(p) - average(p.pos)) / 8); return l.canBid && l.minNext <= Math.min(worth, a.maxBid) ? { type: 'bid', amount: l.minNext } : { type: 'pass' }; }
    case 'spin': return { type: r.step === 'school' ? 'pull' : 'spin' };
    case 'create': { const c = v as CreateView; if (r.step === 'setup') return { type: 'setup', name: 'Ada Quill', pos: 'OH' }; if (r.step === 'spin') return { type: 'spin' }; if (r.step === 'sign') return { type: 'offer', schoolId: c.offers![0]!.schoolId };
      const p = P(c.landed!), gain = (k: StatKey) => { const flat = Object.fromEntries(STATS.map(s => [s, 3])) as Player['stats'], at = (v: number) => roleValue({ ...p, pos: c.pos!, stats: { ...flat, [k]: v } }); return at(p.stats[k]) - at(3); };
      const key = (c.remaining.filter(k => k !== 'height' && k !== 'weight') as StatKey[]).sort((a, b) => gain(b) - gain(a))[0], body = c.remaining.find(k => k === 'height' || k === 'weight'); if (body && (!key || gain(key) <= 0)) return { type: 'take', key: body }; if (!key) throw new Error('nothing to take'); return c.rerollsLeft && gain(key) <= 0 ? { type: 'reroll' } : { type: 'take', key }; }
    case 'dream': { const d = v as DreamView; if (r.step === 'coach') return { type: 'coach', coachId: coach(d.coachDeal) };
      const open = d.board.filter(p => !p.pick); if (!open.length) return { type: 'confirm' };
      const better = (id: string) => [...db.players.values()].filter(p => p.pos === P(id).pos && roleValue(p) > roleValue(P(id))).length, poor = open.map(p => ({ p, n: Math.min(...p.ids.map(better)) })).sort((a, b) => b.n - a.n)[0]!;
      return d.rerollsLeft && poor.n > 2 ? { type: 'reroll', playerId: [...poor.p.ids].sort((a, b) => roleValue(P(a)) - roleValue(P(b)))[0]! } : { type: 'pick', playerId: best(open[0]!.ids, fit) }; }
  }
}
/** Plays until done or until `stop` says so. `each` sees every state. */
export async function playThrough(c: Client, run: RunView, o: { stop?: (r: RunView) => boolean; each?: (r: RunView, a: ActionResponse | null) => void } = {}) {
  o.each?.(run, null);
  for (let i = 0; i < 400; i++) { if (o.stop?.(run)) return run; const a = nextAction(run); if (!a) return run; const res = await c.act(run, a); run = res.run; o.each?.(run, res); }
  throw new Error('run never finished');
}
export { openPositions };
