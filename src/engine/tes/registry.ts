/**
 * TES registry: loads and validates every JSON file in ./data at build time.
 * Each file must be named `${tes.id}.json`.
 */
import type { JobTitle, Locale, TesSchema, VaativuustasoConfig } from '../types';
import { parseTes } from './schema';

export interface JobTitleMatch {
  vaativuustaso: VaativuustasoConfig;
  jobTitle: JobTitle;
}

/**
 * Build a registry from a `path -> module` map (shape of an eager
 * `import.meta.glob` result). Exported for tests.
 * @throws Error if a file is invalid, misnamed, or an id is duplicated.
 */
export function buildRegistry(modules: Record<string, unknown>): Map<string, TesSchema> {
  const map = new Map<string, TesSchema>();
  for (const [path, mod] of Object.entries(modules)) {
    const json =
      mod && typeof mod === 'object' && 'default' in mod ? (mod as { default: unknown }).default : mod;
    const fileName = path.slice(path.lastIndexOf('/') + 1);
    const tes = parseTes(json, `TES file '${fileName}'`);
    if (fileName !== `${tes.id}.json`) {
      throw new Error(`TES file '${fileName}' must be named '${tes.id}.json' (file name must equal the TES id)`);
    }
    if (map.has(tes.id)) throw new Error(`Duplicate TES id '${tes.id}' (${path})`);
    map.set(tes.id, tes);
  }
  return map;
}

const registry = buildRegistry(import.meta.glob('./data/*.json', { eager: true }));

/** All bundled TES definitions, sorted by Finnish name. */
export function listTes(): TesSchema[] {
  return [...registry.values()].sort((a, b) => a.name.fi.localeCompare(b.name.fi, 'fi'));
}

export function getTes(id: string): TesSchema | undefined {
  return registry.get(id);
}

/** Find a job title and its vaativuustaso within a TES. */
export function findJobTitle(tes: TesSchema, jobTitleId: string): JobTitleMatch | undefined {
  for (const vaativuustaso of tes.vaativuustasot) {
    const jobTitle = vaativuustaso.jobTitles.find((j) => j.id === jobTitleId);
    if (jobTitle) return { vaativuustaso, jobTitle };
  }
  return undefined;
}

function normalize(s: string): string {
  return s
    .toLocaleLowerCase('fi')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

function titleIn(j: JobTitle, locale: Locale): string {
  return (locale === 'sv' ? j.sv : j[locale]) ?? j.fi;
}

/**
 * Case- and diacritic-insensitive substring search over job titles in the
 * given locale (falls back to Finnish when a Swedish title is missing).
 * Also matches the job title id. An empty query returns every title.
 * Results are sorted alphabetically in the given locale.
 */
export function searchJobTitles(tes: TesSchema, query: string, locale: Locale): JobTitleMatch[] {
  const q = normalize(query);
  const all: JobTitleMatch[] = tes.vaativuustasot.flatMap((vaativuustaso) =>
    vaativuustaso.jobTitles.map((jobTitle) => ({ vaativuustaso, jobTitle })),
  );
  return all
    .filter(({ jobTitle }) => !q || normalize(titleIn(jobTitle, locale)).includes(q) || normalize(jobTitle.id).includes(q))
    .sort((a, b) => titleIn(a.jobTitle, locale).localeCompare(titleIn(b.jobTitle, locale), locale));
}
