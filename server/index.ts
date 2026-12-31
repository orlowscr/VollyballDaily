import http from 'node:http';
import { createApp } from './app.ts';
import { createClock } from './clock.ts';

try { process.loadEnvFile(); } catch { /* no .env file: defaults and real environment variables apply */ }
const env = process.env, secret = env.SEED_SECRET ?? 'change-me', port = Number(env.PORT ?? 8787);
if (secret === 'change-me') console.warn('\n*** WARNING: SEED_SECRET is not set. Put a long random value in .env before letting anyone else play. ***\n');
const clock = createClock(env.GAME_TZ || 'America/New_York');
const app = createApp({ dbPath: env.DB_PATH || './sixth-rotation.sqlite', clock, secret, headshotDir: env.HEADSHOT_DIR || './headshots', cookieSecure: env.COOKIE_SECURE === '1', trustProxy: env.TRUST_PROXY === '1', origins: env.ALLOWED_ORIGINS?.split(',').filter(Boolean) });
const server = http.createServer(app);
server.listen(port, () => console.log(`Sixth Rotation on http://localhost:${port}  (game day ${clock.day()}, resets ${clock.nextReset()})`));

let timer: NodeJS.Timeout;
const roll = () => { try { app.rollover(); } catch (e) { console.error('Building the daily field failed; it will be built on first use', e); } timer = setTimeout(roll, Math.max(1000, Date.parse(clock.nextReset()) - Date.now() + 50)); };
roll();
const stop = () => { clearTimeout(timer); server.close(() => { app.close(); process.exit(0); }); server.closeIdleConnections(); setTimeout(() => process.exit(0), 2000).unref(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
