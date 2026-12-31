/** Node-only loader: reads data/ from disk into the shared catalogue. */
import fs from 'node:fs';
import type { Cast } from './csv.ts';
import { loadCatalog, type Catalog } from './db.ts';
const read = (f: string) => JSON.parse(fs.readFileSync(new URL('../data/' + f, import.meta.url), 'utf8'));
/** `cast` replaces the files on disk, for the import script. */
export function readCatalog(cast?: Pick<Cast, 'schools' | 'players' | 'coaches'>): Catalog {
  const { schools, players, coaches } = cast ?? { schools: read('schools.json'), players: read('players.json'), coaches: read('coaches.json') };
  return { schools: (schools as Cast['schools']).map(s => ({ colors: ['#24201C', '#F4EFE8'] as [string, string], ...s })), players, coaches, synergies: read('synergies.json'), gameplans: read('gameplans.json'), config: read('config.json') };
}
export function loadFromDisk() { const c = readCatalog(); loadCatalog(c); return c; }
