/** Turns the files of data/ into a catalogue, wherever they were read. */
import type { Cast } from './csv.ts';
import type { Catalog } from './db.ts';
export function catalogOf(f: { schools: unknown; players: unknown; coaches: unknown; synergies: unknown; gameplans: unknown; config: unknown }): Catalog {
  return { ...f, schools: (f.schools as Cast['schools']).map(s => ({ colors: ['#24201C', '#F4EFE8'] as [string, string], ...s })) } as Catalog;
}
