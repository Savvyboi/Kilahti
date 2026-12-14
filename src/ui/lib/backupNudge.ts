/**
 * When to remind the user to save a backup: browsers (Safari above all) can
 * clear IndexedDB of sites not visited for a while. Pure.
 */
export const BACKUP_NUDGE_DAYS = 30;

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/**
 * True when there is data and neither a backup nor a "later" was made in the
 * last 30 days. `since` is when Kilahti first saw this browser (no nagging on
 * day one).
 */
export function backupNudgeDue(input: { today: string; hasData: boolean; since?: string; lastBackupAt?: string; dismissedAt?: string }): boolean {
  if (!input.hasData) return false;
  const latest = [input.since, input.lastBackupAt, input.dismissedAt].filter((x): x is string => typeof x === 'string').sort().pop();
  return latest === undefined || daysBetween(latest, input.today) >= BACKUP_NUDGE_DAYS;
}
