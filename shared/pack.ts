/** Builds a playable catalogue around any roster file, whatever schools it contains. The built-in cast is untouched. */
import { importRoster, parseCsv, slug } from './csv.ts';
import type { Catalog } from './db.ts';
import { STARTERS, slotPos } from './roster.ts';
import type { Coach, School, Synergy } from './types.ts';

const PALETTE: [string, string][] = [['#1F6F8B', '#F6F1E1'], ['#B23A48', '#F9DCC4'], ['#3A7D44', '#F2E863'], ['#6C4AB6', '#E7E0FA'], ['#D9822B', '#20283A'], ['#28666E', '#FEDC97'], ['#9A348E', '#F4E4F1'], ['#33567F', '#F5B841'], ['#7A5C3E', '#EFE6D8'], ['#0E7C7B', '#FFE8D6'], ['#C1446A', '#1D2B3A'], ['#5B7B2E', '#F7F7E8'], ['#444E86', '#FFB6A3'], ['#A4632A', '#DDEFF0'], ['#2F7F9E', '#FFD6BA'], ['#7D3C5C', '#E3F0D8'], ['#566573', '#F7DC6F']];
export type CoachStyles = Record<string, Omit<Coach, 'id' | 'name' | 'schoolId'> & { label: string }>;
/** Optional coaches file: name, school, specialty (a key of data/coach-styles.json). */
function packCoaches(csv: string, styles: CoachStyles, ids: Map<string, string>): Coach[] {
  const seen = new Set<string>();
  return parseCsv(csv).map((r, i) => { const schoolId = ids.get((r.school ?? '').toLowerCase()), style = styles[r.specialty ?? '']; if (!r.name || !schoolId || !style || seen.has(schoolId)) throw new Error(`Coaches file, row ${i + 1} (${r.name || '?'}): ${!r.name ? 'missing name' : !schoolId ? `unknown school "${r.school}"` : !style ? `unknown specialty "${r.specialty}"` : 'this school already has a coach'}`);
    seen.add(schoolId); const { label, ...rest } = style; return { id: `coach-${slug(r.name)}`, name: r.name, schoolId, specialty: label, ...rest }; });
}
export function buildPack(base: Catalog, csv: string, coachFile?: { csv: string; styles: CoachStyles }): { catalog: Catalog; warnings: string[] } {
  const names = [...new Set(parseCsv(csv).map(r => r.school ?? r.team ?? '').filter(Boolean))], ids = new Map(names.map(n => [n.toLowerCase(), slug(n) || 'school']));
  const { players, staff, errors, warnings } = importRoster(csv, ids); if (errors.length) throw new Error('Roster import failed:\n' + errors.join('\n'));
  // the 16 schools that can fill the most starting places compete; the rest only supply players
  const filled = (id: string) => { const left = players.filter(p => p.schoolId === id).map(p => p.pos); let n = 0; for (const s of STARTERS) { const i = left.indexOf(slotPos(s)!); if (i >= 0) { left.splice(i, 1); n++; } } return n * 100 + players.filter(p => p.schoolId === id).length; };
  const order = names.map(n => ids.get(n.toLowerCase())!).sort((a, b) => filled(b) - filled(a)), main = order.slice(0, 16), size = base.config.draft.teams;
  if (main.length < size) throw new Error(`The roster needs at least ${size} schools, it has ${main.length}`);
  for (const [pos, n] of [['S', 1], ['OH', 2], ['OPP', 1], ['MB', 2]] as const) { const have = players.filter(p => p.pos === pos).length; if (have < n * size) throw new Error(`A ${size}-team draft needs ${n * size} ${pos}, the roster has ${have}`); }
  // two letters per school, never the same pair twice
  const badges = new Set<string>(), badge = (n: string, w: string[]) => { const L = [...n.replace(/[^\p{L}\p{N}]/gu, '')].map(x => x.toUpperCase()), opts = [(w.length > 1 ? w[0]![0]! + w[1]![0]! : L.slice(0, 2).join('')).toUpperCase(), ...L.slice(1).map(x => L[0]! + x)], b = opts.find(x => !badges.has(x)) ?? opts[0]!; badges.add(b); return b; };
  const schools: School[] = names.map((n, i) => { const id = ids.get(n.toLowerCase())!, w = n.split(/\s+/); return { id, name: n, short: n, motto: '', style: '', colors: PALETTE[i % PALETTE.length]!, emblem: badge(n, w), ...(main.includes(id) ? {} : { partial: true }) }; });
  const named = coachFile ? packCoaches(coachFile.csv, coachFile.styles, ids) : [], open = main.filter(id => !named.some(c => c.schoolId === id));
  // schools without a named coach keep one of the built-in coaches
  const coaches = [...named, ...open.map((id, i) => ({ ...base.coaches[i]!, schoolId: id }))], cid = new Set(coaches.map(c => c.id)), pid = new Set(players.map(p => p.id));
  // school tiers are regenerated for these schools; rules about stats, height, year and coaches carry over; named pairs only if everyone exists
  const tiers = base.synergies.filter(s => s.category === 'school'), groups = [...new Set(tiers.map(t => t.group))];
  const heights = players.some(p => !p.derived?.includes('height')), years = players.some(p => !p.derived?.includes('year'));
  const own: Synergy[] = main.flatMap((id, i) => { const sc = schools.find(s => s.id === id)!; return tiers.filter(t => t.group === groups[i % groups.length]).map((t, j): Synergy => { const c = t.conditions[0] as { count: number }; return { ...t, id: `school-${id}-${c.count}`, group: `school-${id}`, icon: sc.emblem, name: `${sc.short} Core ${['IV', 'III', 'II', 'I'][j]}`, description: `Field ${c.count} players from ${sc.name}.`, conditions: [{ type: 'school', schoolId: id, count: c.count }] }; }); });
  const rest = base.synergies.filter(s => s.category !== 'school' && s.conditions.every(c => c.type === 'players' ? c.ids.every(x => pid.has(x)) : c.type === 'coach' ? cid.has(c.id) : c.type === 'height' ? heights : c.type === 'year' ? years : true));
  return { catalog: { ...base, schools, players, staff, coaches, synergies: [...own, ...rest] }, warnings };
}
