/**
 * Save a backup file from the browser and remember the date for the reminder.
 */
import { exportBackup, serializeBackup } from '../../db/backup';
import { getDb, setSetting } from '../../db/database';
import { todayInHelsinki } from '../../store/useAppStore';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Save a backup file and remember the date (for the reminder). */
export async function downloadBackupNow(): Promise<string> {
  const today = todayInHelsinki();
  const file = `kilahti-${today}.json`;
  download(file, serializeBackup(await exportBackup(getDb())));
  await setSetting('lastBackupAt', today);
  return file;
}

