/** The game on Node: one SQLite file, the built pages and the picture folder on disk. */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { db } from '../shared/db.ts';
import { loadFromDisk } from '../shared/load-node.ts';
import { createCore, fail, type CoreOptions } from './core.ts';
import { openHeadshots } from './headshots.ts';
import type { Migrations } from './store.ts';

export interface AppOptions extends Omit<CoreOptions, 'sql' | 'migrations' | 'serveStatic' | 'headshots'> { dbPath: string; distDir?: string; /** folder with the user's own pictures */ headshotDir?: string }
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };

function readMigrations(): Migrations { const dir = new URL('./migrations/', import.meta.url); return fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort().map(f => [f, fs.readFileSync(new URL(f, dir), 'utf8')] as const); }

export function createApp(o: AppOptions) {
  if (!db.config) loadFromDisk();
  const dist = path.resolve(o.distDir ?? fileURLToPath(new URL('../dist', import.meta.url))), sql = new DatabaseSync(o.dbPath);
  sql.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL');
  function serveStatic(req: IncomingMessage, res: ServerResponse, url: URL) {
    if (req.method !== 'GET' && req.method !== 'HEAD') fail(404, 'Not found');
    let rel = ''; try { rel = decodeURIComponent(url.pathname); } catch { fail(400, 'Bad path'); }
    let file = path.resolve(dist, '.' + path.posix.normalize('/' + rel.replaceAll('\\', '/'))); if (rel.includes('\0') || (file !== dist && !file.startsWith(dist + path.sep))) fail(404, 'Not found');
    const isFile = (f: string) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
    if (!isFile(file)) { if (path.extname(rel)) fail(404, 'Not found'); file = path.join(dist, 'index.html'); if (!isFile(file)) fail(404, 'The web app is not built yet. Run: npm run build'); }
    res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream'); res.setHeader('Cache-Control', rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    res.writeHead(200); if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  }
  return createCore({ ...o, sql, migrations: readMigrations(), serveStatic, headshots: openHeadshots(o.headshotDir ?? fileURLToPath(new URL('../headshots', import.meta.url))) });
}
