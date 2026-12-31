/** Turns the two sheets (players and coaches) into the cast in data/. Only scripts/import-roster.ts and the tests use it. */
import type { Coach, LineupPlayer, Player, Pos, School, Stats, Synergy } from './types.ts';
import { openSlot } from './roster.ts';
import { STATS } from './db.ts';

/** Minimal RFC-4180 reader that remembers which file line each record started on. */
function readCsv(text: string): { r: Record<string, string>; line: number }[] {
  const rows: string[][] = [], at: number[] = []; let row: string[] = [], cell = '', q = false, line = 1, start = 1, quoteLine = 0;
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), end = () => { row.push(cell); rows.push(row); at.push(start); row = []; cell = ''; };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (q) { if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') { q = true; quoteLine = line; }
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') end();
    else cell += ch;
    if (ch === '\n') { line++; if (!q) start = line; }
  }
  if (q) throw new Error(`line ${quoteLine}: a quote is opened but never closed`);
  if (cell || row.length) end();
  const head = (rows.shift() ?? []).map(h => h.trim().toLowerCase()); at.shift();
  return rows.map((r, i) => ({ r: Object.fromEntries(head.map((h, j) => [h, (r[j] ?? '').trim()])), line: at[i]! })).filter(x => Object.values(x.r).some(Boolean));
}
export const parseCsv = (text: string) => readCsv(text).map(x => x.r);
export const slug = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

const POS: Pos[] = ['S', 'OH', 'OPP', 'MB', 'LI'];
/** Sheet positions that are not players: coach, manager, none. These rows are left out. */
const NOT_PLAYERS = ['COACH', 'MGR', 'N/'];
export type CoachStyles = Record<string, Omit<Coach, 'id' | 'name' | 'schoolId' | 'specialty'> & { label: string }>;
export interface Cast { schools: Pick<School, 'id' | 'name' | 'short' | 'partial'>[]; players: Player[]; coaches: Coach[]; skipped: string[] }

/** Throws one error that lists every bad row with its line number. */
export function buildCast(rosterCsv: string, coachesCsv: string, styles: CoachStyles, competing = 16): Cast {
  const errors: string[] = [], skipped: string[] = [], players: Player[] = [], coaches: Coach[] = [], names = new Set<string>(), ids = new Set<string>();
  for (const { r, line } of readCsv(rosterCsv)) {
    const bad = (m: string) => { errors.push(`roster line ${line} (${r.name || '?'}): ${m}`); }, id = slug(r.name ?? '');
    if (!id) { bad('missing name'); continue; } if (!r.school) { bad('missing school'); continue; }
    if (NOT_PLAYERS.includes(r.position ?? '')) { skipped.push(r.name!); continue; }
    if (!POS.includes(r.position as Pos)) { bad(`unknown position "${r.position ?? ''}"`); continue; }
    const wrong = STATS.filter(k => !/^[1-5]$/.test(r[k] ?? '')); if (wrong.length) { bad(`${wrong.join(', ')} must be a whole number from 1 to 5`); continue; }
    const stats = Object.fromEntries(STATS.map(k => [k, Number(r[k])])) as Stats, total = STATS.reduce((a, k) => a + stats[k], 0);
    if (Number(r.total) !== total) { bad(`total is ${r.total || 'missing'}, the six stats add up to ${total}`); continue; }
    if (ids.has(id)) { bad('listed twice'); continue; }
    ids.add(id); names.add(r.school); players.push({ id, name: r.name!, schoolId: slug(r.school), pos: r.position as Pos, stats, total });
  }
  const seen = new Set<string>();
  for (const { r, line } of readCsv(coachesCsv)) {
    const bad = (m: string) => { errors.push(`coaches line ${line} (${r.name || '?'}): ${m}`); }, style = Object.hasOwn(styles, r.specialty ?? '') ? styles[r.specialty!] : undefined;
    if (!r.name) { bad('missing name'); continue; } if (!names.has(r.school ?? '')) { bad(`unknown school "${r.school ?? ''}"`); continue; }
    if (!style) { bad(`unknown specialty "${r.specialty ?? ''}"`); continue; } if (seen.has(r.school!)) { bad('this school already has a coach'); continue; }
    seen.add(r.school!); const { label, ...rest } = style; coaches.push({ id: 'coach-' + slug(r.name), name: r.name, schoolId: slug(r.school!), specialty: label, ...rest });
  }
  if (errors.length) throw new Error(errors.join('\n'));
  // the schools that can fill the most places compete; the others only supply players
  const filled = (s: string) => { let l: LineupPlayer[] = []; for (const p of players) if (p.schoolId === s) { const slot = openSlot(l, p.pos); if (slot && slot !== 'SUB') l = [...l, { slot, player: p }]; } return l.length * 100 + players.filter(p => p.schoolId === s).length; };
  const order = [...names].sort((a, b) => filled(slug(b)) - filled(slug(a))), main = new Set(order.slice(0, competing));
  const schools = [...names].sort((a, b) => a.localeCompare(b, 'en')).map(name => ({ id: slug(name), name, short: name, ...(main.has(name) ? {} : { partial: true }) }));
  return { schools, players, coaches, skipped };
}

/** Teammate boosts by number of schoolmates in the squad. */
export const TIERS: [count: number, pct: number][] = [[5, .05], [4, .041], [3, .032], [2, .022]];
const MOST: Record<Pos, number> = { S: 2, OH: 3, OPP: 2, MB: 3, LI: 1 };
/** Most players of one school that a legal seven can hold. */
export function reach(players: Player[]): number {
  const starts: Record<Pos, number> = { S: 1, OH: 2, OPP: 1, MB: 2, LI: 0 }, n = (p: Pos) => players.filter(x => x.pos === p).length;
  return POS.reduce((a, p) => a + Math.min(n(p), starts[p]), 0) + (POS.some(p => n(p) > starts[p] && MOST[p] > starts[p]) ? 1 : 0);
}
/** The same, when the school may also sign one created player of any position. */
export const reachWithRecruit = (players: Player[]) => Math.max(...POS.map(pos => reach([...players, { pos } as Player])));
export function schoolSynergies(cast: Pick<Cast, 'schools' | 'players'>): Synergy[] {
  return cast.schools.flatMap(s => TIERS.filter(([n]) => n <= (s.partial ? reach : reachWithRecruit)(cast.players.filter(p => p.schoolId === s.id))).map(([count, pct]): Synergy => ({
    id: `school-${s.id}-${count}`, name: `${s.name} ${count}`, category: 'school', icon: '', group: `school-${s.id}`, description: `${count} players from ${s.name}.`,
    conditions: [{ type: 'school', schoolId: s.id, count }], effects: (['attack', 'receive', 'set', 'block', 'dig'] as const).map(skill => ({ skill, pct, scope: 'all' })) })));
}
