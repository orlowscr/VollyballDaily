/** Node-only loader: reads data/ from disk into the shared catalogue. */
import fs from 'node:fs';
import { importRoster } from './csv.ts';
import { buildPack } from './pack.ts';
import { loadCatalog, type Catalog } from './db.ts';
import type { School } from './types.ts';
const read = (f: string) => fs.readFileSync(new URL('../data/' + f, import.meta.url), 'utf8');
export function schoolLookup(schools: School[]) { const map = new Map<string, string>(); for (const s of schools) for (const k of [s.id, s.name, s.short]) map.set(k.toLowerCase(), s.id); return map; }
export function readCatalog(rosterCsv = read('players.csv')): Catalog {
  const j = (f: string) => JSON.parse(read(f)); const schools: School[] = j('schools.json');
  const { players, errors } = importRoster(rosterCsv, schoolLookup(schools));
  if (errors.length) throw new Error('Roster import failed:\n' + errors.join('\n'));
  return { schools, players, staff: j('staff.json'), coaches: j('coaches.json'), synergies: j('synergies.json'), gameplans: j('gameplans.json'), config: j('config.json') };
}
/** `rosterFile` (or ROSTER_FILE) swaps in another cast; otherwise the built-in one is used. */
export function loadFromDisk(rosterFile = process.env.ROSTER_FILE, coachFile = process.env.COACH_FILE) {
  let c = readCatalog(); if (rosterFile) { const p = buildPack(c, fs.readFileSync(rosterFile, 'utf8'), coachFile ? { csv: fs.readFileSync(coachFile, 'utf8'), styles: JSON.parse(read('coach-styles.json')) } : undefined); p.warnings.forEach(w => console.warn('roster:', w)); c = p.catalog; }
  loadCatalog(c); return c;
}
