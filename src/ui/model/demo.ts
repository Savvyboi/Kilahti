/**
 * Demo dataset ("Kokeile esimerkkivuoroilla"): a realistic month of shifts for
 * a separate example person, so the user's own data is never touched.
 */
import { getDb, saveProfile, setSetting, type KilahtiDB } from '../../db/database';
import type { UserProfile } from '../../engine/types';
import { addDays, isoWeekday } from '../lib/time';
import { addShifts, defaultProfile, templateShift, type BulkShift } from './actions';

/**
 * Shifts for the month `month` ('YYYY-MM'), starting on its first Monday:
 * - week 1: Mon–Fri morning shifts 07–15, Sat evening 14–22;
 * - week 2: evenings 14–22 Mon–Thu, a 10-hour Friday 08–18 (daily overtime),
 *   a Sunday 10–18;
 * - week 3: night shifts 22–06 Mon–Wed (crossing midnight), Sat 09–17;
 * - week 4: Mon–Fri 07–15 with a 30-minute unpaid break.
 */
export function demoShifts(month: string): BulkShift[] {
  let d = `${month}-01`;
  while (isoWeekday(d) !== 1) d = addDays(d, 1);
  const w = (week: number, weekday: number) => addDays(d, (week - 1) * 7 + weekday - 1);
  const s = (date: string, startTime: string, endTime: string, unpaidBreakMinutes = 0) => templateShift(date, { startTime, endTime, unpaidBreakMinutes });
  return [
    ...[1, 2, 3, 4, 5].map((wd) => s(w(1, wd), '07:00', '15:00')),
    s(w(1, 6), '14:00', '22:00'),
    ...[1, 2, 3, 4].map((wd) => s(w(2, wd), '14:00', '22:00')),
    s(w(2, 5), '08:00', '18:00'),
    s(w(2, 7), '10:00', '18:00'),
    ...[1, 2, 3].map((wd) => s(w(3, wd), '22:00', '06:00')),
    s(w(3, 6), '09:00', '17:00'),
    ...[1, 2, 3, 4, 5].map((wd) => s(w(4, wd), '07:00', '15:00', 30)),
  ];
}

/** Create the example person with a month of shifts, make it active and return it. */
export async function loadDemo(month: string, displayName: string, db: KilahtiDB = getDb()): Promise<UserProfile> {
  const p = await saveProfile({ ...defaultProfile(), displayName, region: 'PKS' }, db);
  await setSetting('activeProfileId', p.id, db);
  await addShifts(demoShifts(month), true, db);
  return p;
}
