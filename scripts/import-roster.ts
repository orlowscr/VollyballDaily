/** node scripts/import-roster.ts <file.csv>  validates a roster and installs it as data/players.csv
 *  node scripts/import-roster.ts --check      validates the installed data only */
import fs from 'node:fs';
import { importRoster } from '../shared/csv.ts';
import { readCatalog, schoolLookup } from '../shared/load-node.ts';
import { validateCatalog } from '../shared/db.ts';
const arg = process.argv[2]; if (!arg) { console.error('Usage: import-roster.ts <file.csv> | --check'); process.exit(2); }
const target = new URL('../data/players.csv', import.meta.url);
const text = fs.readFileSync(arg === '--check' ? target : arg, 'utf8');
const schools = JSON.parse(fs.readFileSync(new URL('../data/schools.json', import.meta.url), 'utf8'));
const r = importRoster(text, schoolLookup(schools)); r.warnings.forEach(w => console.warn('warning:', w));
const errors = r.errors.length ? r.errors : validateCatalog(readCatalog(text));
if (errors.length) { console.error(errors.join('\n')); console.error(`\n${errors.length} problem(s). Nothing was changed.`); process.exit(1); }
const by: Record<string, number> = {}; r.players.forEach(p => by[p.pos] = (by[p.pos] ?? 0) + 1);
console.log(`${r.players.length} players OK`, by);
const need = { S: 16, OH: 32, OPP: 16, MB: 32 }; for (const [k, n] of Object.entries(need)) if ((by[k] ?? 0) < n) console.warn(`warning: a 16-team draft needs ${n} ${k}, roster has ${by[k] ?? 0}`);
if (arg !== '--check') { fs.copyFileSync(target, new URL('../data/players.backup.csv', import.meta.url)); fs.writeFileSync(target, text); console.log('Installed. Previous roster kept in data/players.backup.csv'); }
