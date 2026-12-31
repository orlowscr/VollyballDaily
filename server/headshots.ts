/** Pictures the owner of the site drops into one folder, matched to characters by file name. */
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { db } from '../shared/db.ts';
import { PLAYERS } from '../universes/blue-lock/rules.ts';

const MAX = 5 * 1024 * 1024, EXT = ['.png', '.jpg', '.jpeg', '.webp'];
/** "Kōrai Hoshiumi", "korai_hoshiumi" and "korai-hoshiumi" are all the same key. */
const key = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** The type comes from the content, so a WebP saved as .jpg still shows and anything else is ignored. */
function sniff(file: string): string | undefined {
  const fd = fs.openSync(file, 'r'); try { const b = Buffer.alloc(12); fs.readSync(fd, b, 0, 12, 0);
    if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]))) return 'image/png';
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  } finally { fs.closeSync(fd); } return undefined;
}
interface Shot { file: string; type: string; tag: string }
export function openHeadshots(dir: string, everyMs = 3000) {
  const root = path.resolve(dir); let shots = new Map<string, Shot>(), at = -Infinity;
  function scan() {
    if (performance.now() - at < everyMs) return shots; at = performance.now();
    const names = new Map([...PLAYERS, ...db.players.values()].flatMap(p => [[key(p.id), p.id], [key(p.name), p.id]] as const)), found = new Map<string, Shot>();
    let files: fs.Dirent[] = []; try { files = fs.readdirSync(root, { withFileTypes: true }); } catch { /* no folder, no pictures */ }
    for (const f of files.sort((a, b) => a.name < b.name ? -1 : 1)) {
      const ext = path.extname(f.name).toLowerCase(), id = names.get(key(f.name.slice(0, f.name.length - ext.length))); if (!f.isFile() || !EXT.includes(ext) || !id || found.has(id)) continue; // isFile is false for links
      const file = path.join(root, f.name); try { const s = fs.lstatSync(file); if (!s.isFile() || !s.size || s.size > MAX) continue; const type = sniff(file); if (type) found.set(id, { file, type, tag: `${s.size.toString(36)}-${Math.floor(s.mtimeMs).toString(36)}` }); } catch { /* unreadable or just removed */ }
    }
    return shots = found;
  }
  return {
    list: (): Record<string, string> => Object.fromEntries([...scan()].map(([id, s]) => [id, `/headshots/${id}?v=${s.tag}`])),
    /** False when there is no picture. `id` is only ever looked up in the scanned list, never used as a path. */
    serve(id: string, req: IncomingMessage, res: ServerResponse): boolean {
      const s = scan().get(id); if (!s) return false; let body: Buffer; try { if (!fs.lstatSync(s.file).isFile()) return false; body = fs.readFileSync(s.file); } catch { return false; } if (body.length > MAX) return false;
      const tag = `"${s.tag}"`; res.setHeader('ETag', tag); res.setHeader('Cache-Control', 'no-cache'); if (req.headers['if-none-match'] === tag) { res.writeHead(304); res.end(); return true; }
      res.setHeader('Content-Type', s.type); res.setHeader('Content-Length', body.length); res.writeHead(200); res.end(req.method === 'HEAD' ? undefined : body); return true;
    },
  };
}
