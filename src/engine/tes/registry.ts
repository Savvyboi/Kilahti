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

/** Ids of user-made TES files start with this prefix, so they never clash with bundled ones. */
export const CUSTOM_TES_PREFIX = 'oma-';

let custom = new Map<string, TesSchema>();

/**
 * Replace the user's custom TES definitions (Oma sopimus) known to `getTes` and
 * `listTes`. The UI calls this with what it loads from IndexedDB. Ids that
 * collide with a bundled TES are ignored.
 */
export function setCustomTes(list: readonly TesSchema[]): void {
  const next = new Map<string, TesSchema>();
  for (const t of list) if (!registry.has(t.id)) next.set(t.id, t);
  custom = next;
}

export function isCustomTes(id: string): boolean {
  return custom.has(id);
}

/** All bundled TES definitions plus the user's own, sorted by Finnish name. */
export function listTes(): TesSchema[] {
  return [...registry.values(), ...custom.values()].sort((a, b) => a.name.fi.localeCompare(b.name.fi, 'fi'));
}

export function getTes(id: string): TesSchema | undefined {
  return registry.get(id) ?? custom.get(id);
}

/**
 * A copy of `tes` to edit as the user's own: new id, "(oma)" name, and no
 * source note. The copy is valid whenever the original is.
 */
export function forkTes(tes: TesSchema, suffix: string): TesSchema {
  const base = tes.id.replace(/^oma-/, '').replace(/-[a-z0-9]{6}$/, '');
  const copy: TesSchema = JSON.parse(JSON.stringify(tes));
  copy.id = `${CUSTOM_TES_PREFIX}${base}-${suffix}`;
  copy.name = { fi: `${tes.name.fi} (oma)`, en: `${tes.name.en} (own)`, ...(tes.name.sv ? { sv: `${tes.name.sv} (egen)` } : {}) };
  delete copy.sourceNote;
  return copy;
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
