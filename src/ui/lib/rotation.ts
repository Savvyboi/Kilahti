/**
 * Rotation brush: repeat a 1–3 week shift pattern over a date range. Pure.
 */
import type { ShiftTemplate } from '../../db/database';
import { addDays, diffDays } from './time';

/** One cell of a rotation: a template id, or null for a day off. */
export type RotationDay = string | null;

export interface RotationDraft {
  date: string;
  template: ShiftTemplate;
}

/**
 * Days to fill when `pattern` (one entry per day, starting on `start`) is
 * repeated until `until` (inclusive). Days off produce nothing; unknown
 * template ids are skipped.
 */
export function expandRotation(start: string, until: string, pattern: RotationDay[], templates: ShiftTemplate[]): RotationDraft[] {
  if (pattern.length === 0 || until < start) return [];
  const byId = new Map(templates.map((t) => [t.id, t]));
  const out: RotationDraft[] = [];
  const days = diffDays(start, until);
  for (let i = 0; i <= days; i++) {
    const id = pattern[i % pattern.length];
    const template = id ? byId.get(id) : undefined;
    if (template) out.push({ date: addDays(start, i), template });
  }
  return out;
}
