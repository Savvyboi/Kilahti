/**
 * Region lookup shared by the pay table resolver, the bonus allocator and the UI.
 * PURE TypeScript.
 */
import type { Region } from './types';

/** PKS and KL_1 (kalleusluokka 1) name the same area; so do MUU_SUOMI and KL_2. */
export const REGION_ALIASES: Record<Region, Region[]> = {
  PKS: ['KL_1'],
  KL_1: ['PKS'],
  MUU_SUOMI: ['KL_2'],
  KL_2: ['MUU_SUOMI'],
};

/**
 * Value for `region` in a region-keyed record: the exact key, else its alias
 * (PKS <-> KL_1, MUU_SUOMI <-> KL_2), else the only value when the TES (or the
 * record, when `tesRegions` is not given) has exactly one region.
 */
export function resolveRegionValue(
  values: Record<string, number>,
  region: string,
  tesRegions?: readonly string[],
): number | undefined {
  if (values[region] !== undefined) return values[region];
  for (const alias of REGION_ALIASES[region as Region] ?? []) {
    if (values[alias] !== undefined) return values[alias];
  }
  const regions = tesRegions ?? Object.keys(values);
  if (regions.length === 1) return values[regions[0]];
  return undefined;
}
