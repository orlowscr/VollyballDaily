/** Starts the API (restarting on changes) and the Vite dev server together. */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
try { process.loadEnvFile(); } catch { /* optional */ }
const root = fileURLToPath(new URL('..', import.meta.url)), web = 'http://localhost:5173,http://127.0.0.1:5173';
const start = (...args: string[]) => spawn(process.execPath, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS ?? web } });
const kids: ChildProcess[] = [start('--watch', 'server/index.ts'), start('node_modules/vite/bin/vite.js')];
let stopping = false;
function stop(code = 0) {
  if (stopping) return; stopping = true;
  // On Windows a plain kill leaves the grandchild of `node --watch` running, so take down the whole tree.
  for (const k of kids) if (k.pid && k.exitCode === null) { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(k.pid), '/T', '/F'], { stdio: 'ignore' }); else k.kill('SIGTERM'); }
  process.exit(code);
}
for (const k of kids) k.on('exit', code => stop(code ?? 1));
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => stop());
