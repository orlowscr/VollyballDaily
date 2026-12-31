/** Rebuilds the cast in data/ from the two sheets.
 *  node scripts/import-roster.ts [players.csv] [coaches.csv]   default: rosters/my-roster.csv rosters/my-coaches.csv
 *  Writes players.json, schools.json, coaches.json and the school boosts in synergies.json. Nothing is written if a row is wrong. */
import fs from 'node:fs';
import { buildCast, schoolSynergies } from '../shared/csv.ts';
import { validateCatalog } from '../shared/db.ts';
import { readCatalog } from '../shared/load-node.ts';
import type { Synergy } from '../shared/types.ts';
const root = new URL('../', import.meta.url), data = (f: string) => new URL('data/' + f, root), [roster = new URL('rosters/my-roster.csv', root), coaches = new URL('rosters/my-coaches.csv', root)] = process.argv.slice(2);
const json = (f: string) => JSON.parse(fs.readFileSync(data(f), 'utf8')), write = (f: string, rows: object[]) => fs.writeFileSync(data(f), '[\n' + rows.map(r => JSON.stringify(r)).join(',\n') + '\n]\n');
try {
  const cast = buildCast(fs.readFileSync(roster, 'utf8'), fs.readFileSync(coaches, 'utf8'), json('coach-styles.json')), rest = (json('synergies.json') as Synergy[]).filter(s => s.category !== 'school'), synergies = [...schoolSynergies(cast), ...rest];
  const errors = validateCatalog({ ...readCatalog(cast), synergies }); if (errors.length) throw new Error(errors.join('\n'));
  write('players.json', cast.players); write('schools.json', cast.schools); write('coaches.json', cast.coaches); write('synergies.json', synergies);
  console.log(`${cast.players.length} players, ${cast.schools.length} schools, ${cast.coaches.length} coaches. Not players, left out: ${cast.skipped.join(', ') || 'none'}`);
} catch (e) { console.error((e as Error).message + '\nNothing was changed.'); process.exit(1); }
