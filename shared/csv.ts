import type { Staff, Player, Pos, StatKey, Stats } from './types.ts';
/** Minimal RFC-4180 reader that remembers which file line each record started on. */
function readCsv(text: string): { records: Record<string, string>[]; lines: number[]; error?: string } {
  const rows: string[][] = [], at: number[] = []; let row: string[] = [], cell = '', q = false, line = 1, start = 1, quoteLine = 0;
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const end = () => { row.push(cell); rows.push(row); at.push(start); row = []; cell = ''; };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (q) { if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') { q = true; quoteLine = line; }
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') end();
    else cell += ch;
    if (ch === '\n') { line++; if (!q) start = line; }
  }
  if (cell || row.length) end();
  const head = (rows.shift() ?? []).map(h => h.trim().toLowerCase()); at.shift();
  const keep = rows.map((r, i) => ({ r, line: at[i]! })).filter(x => x.r.some(c => c.trim()));
  return { records: keep.map(x => Object.fromEntries(head.map((h, i) => [h, (x.r[i] ?? '').trim()]))), lines: keep.map(x => x.line), ...(q ? { error: `line ${quoteLine}: a quote is opened but never closed` } : {}) };
}
export function parseCsv(text: string): Record<string, string>[] { const r = readCsv(text); if (r.error) throw new Error(r.error); return r.records; }
const ALIAS: Record<string, string[]> = {
  name: ['name', 'character', 'character name'], school: ['school', 'team', 'school id'], pos: ['pos', 'position'],
  number: ['number', 'no', 'no.', 'jersey', '#'], year: ['year', 'grade'], height: ['height', 'height cm', 'height (cm)', 'ht'], weight: ['weight', 'weight kg', 'weight (kg)', 'wt'],
  pwr: ['pwr', 'power'], jmp: ['jmp', 'jump', 'jumping'], sta: ['sta', 'stamina'], tec: ['tec', 'technique'], spd: ['spd', 'speed'],
  srv: ['srv', 'serve'], sense: ['gs', 'game sense', 'sen', 'sense'], total: ['total', 'total rating', 'ovr', 'overall'], note: ['note', 'notes'], id: ['id'],
};
const POS: Record<string, Pos> = { S: 'S', SETTER: 'S', OH: 'OH', 'OUTSIDE HITTER': 'OH', OPP: 'OPP', OP: 'OPP', OPPOSITE: 'OPP', 'OPPOSITE HITTER': 'OPP', MB: 'MB', 'MIDDLE BLOCKER': 'MB', LI: 'LI', L: 'LI', LIBERO: 'LI' };
/** Rows that are kept, but can never enter a line-up. */
const STAFF: Record<string, string> = { COACH: 'Coach', MGR: 'Manager', MANAGER: 'Manager', 'N/': 'Unlisted position', 'N/A': 'Unlisted position' };
const BASE_H: Record<Pos, number> = { S: 180, OH: 184, OPP: 189, MB: 192, LI: 169 };
export const slug = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Turns roster rows into players. Never drops a row silently: every problem is returned with its line number. */
export function importRoster(csv: string, schoolIds: Map<string, string>): { players: Player[]; errors: string[]; warnings: string[]; staff: Staff[] } {
  const staff: Staff[] = [];
  const file = readCsv(csv), rows = file.records, players: Player[] = [], errors: string[] = [], warnings: string[] = [], seen = new Set<string>();
  if (file.error) errors.push(file.error);
  if (!rows.length) errors.push('The file has no player rows');
  const get = (r: Record<string, string>, k: string) => { for (const a of ALIAS[k]!) if (r[a] !== undefined && r[a] !== '') return r[a]!; return ''; };
  const keys: StatKey[] = ['pwr', 'jmp', 'sta', 'tec', 'spd', 'srv'];
  const all = rows.flatMap(r => keys.map(k => Number(get(r, k)))).filter(n => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  const top = all[Math.floor(all.length * .5)] ?? 100, high = all[Math.floor(all.length * .8)] ?? 100, mult = top <= 5 && high <= 5 ? 20 : top <= 10 && high <= 10 ? 10 : 1; // 1-5 and 1-10 rosters are scaled to 0-100
  if (mult > 1) warnings.push(`Stats look like a 1-${100 / mult} scale; multiplied by ${mult}.`);
  rows.forEach((r, i) => {
    const line = file.lines[i]!, name = get(r, 'name'), bad = (m: string) => errors.push(`line ${line} (${name || '?'}): ${m}`);
    if (!name) return bad('missing name');
    const role = STAFF[get(r, 'pos').toUpperCase()], sid = schoolIds.get(get(r, 'school').toLowerCase());
    if (role && sid) { staff.push({ id: 'staff-' + slug(name), name, schoolId: sid, role, note: role === 'Unlisted position' ? 'The roster gives no position, so this character cannot be placed in a line-up' : '' }); warnings.push(`line ${line} (${name}): kept as non-player, ${role}`); return; }
    const pos = POS[get(r, 'pos').toUpperCase()]; if (!pos) return bad(`unknown position "${get(r, 'pos')}"`);
    const schoolId = schoolIds.get(get(r, 'school').toLowerCase()); if (!schoolId) return bad(`unknown school "${get(r, 'school')}"`);
    const derived: string[] = []; const stats = {} as Stats;
    for (const k of keys) {
      const raw = get(r, k), v = Number(raw);
      if (raw === '' && k === 'srv') continue;
      if (raw === '' || !Number.isFinite(v) || v < 0 || v * mult > 100) return bad(`bad ${k} "${raw}"`);
      stats[k] = v * mult;
    }
    if (stats.srv === undefined) { stats.srv = Math.round(stats.pwr * 0.5 + stats.tec * 0.5); derived.push('serve'); }
    const num = (k: string, d: number) => { const s = get(r, k); const v = Number(s); if (s === '' || !Number.isFinite(v)) { derived.push(k); return d; } return v; };
    const gs = get(r, 'sense'), sense = gs === '' ? undefined : Number(gs) * mult; if (sense !== undefined && !(sense >= 0 && sense <= 100)) return bad(`bad game sense "${gs}"`);
    const n0 = errors.length, range = (k: string, v: number, lo: number, hi: number, whole = false) => { if (v < lo || v > hi || (whole && !Number.isInteger(v))) bad(`impossible ${k} "${v}"`); return v; };
    const height = num('height', BASE_H[pos]), weight = num('weight', Math.round(height * 0.42));
    const year = range('year', num('year', 2), 1, 3, true) as 1 | 2 | 3, number = num('number', (i % 18) + 1);
    const mean = Math.round((stats.pwr + stats.jmp + stats.sta + stats.tec + stats.spd + (sense ?? 0)) / (sense === undefined ? 5 : 6));
    let total = num('total', mean); range('height', height, 120, 230); range('weight', weight, 30, 180); range('total', total, 0, 600); if (errors.length > n0) return;
    if (mult > 1 && total <= 100 / mult) total *= mult; else if (mult > 1 || total > 100) total = mean; // summed totals are shown as an average
    const id = get(r, 'id') || slug(name) || `${schoolId}-${number}`; if (seen.has(id)) return bad(`duplicate id "${id}"`); seen.add(id);
    const note = get(r, 'note');
    players.push({ id, name, schoolId, number, year, pos, height, weight, stats, total, ...(sense === undefined ? {} : { sense }), ...(note ? { note } : {}), ...(derived.length ? { derived } : {}) });
  });
  return { players, errors, warnings, staff };
}
