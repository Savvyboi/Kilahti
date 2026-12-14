/**
 * Banners above the calendar: try the demo shifts (empty app), and the
 * 30-day backup reminder.
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { getDb, getSetting, setSetting } from '../../db/database';
import { todayInHelsinki, useAppStore } from '../../store/useAppStore';
import { backupNudgeDue } from '../lib/backupNudge';
import { useLiveQuery } from '../lib/useLiveQuery';
import { downloadBackupNow } from '../model/backupFile';
import { loadDemo } from '../model/demo';

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

export function Banners() {
  const { t } = useTranslation();
  const today = todayInHelsinki();
  const setActiveProfileId = useAppStore((s) => s.setActiveProfileId);
  const setSelectedMonth = useAppStore((s) => s.setSelectedMonth);
  const count = useLiveQuery(() => getDb().entries.count(), [], -1);
  const since = useLiveQuery(() => getSetting('firstSeenAt').then(str), [], undefined);
  const lastBackupAt = useLiveQuery(() => getSetting('lastBackupAt').then(str), [], undefined);
  const dismissedAt = useLiveQuery(() => getSetting('backupNudgeDismissedAt').then(str), [], undefined);

  useEffect(() => {
    void getSetting('firstSeenAt').then((v) => {
      if (v === undefined) void setSetting('firstSeenAt', today);
    });
  }, [today]);

  if (count === 0) {
    return (
      <div className="banner" role="region" aria-label={t('ui.shell.demoTitle')}>
        <p>{t('ui.shell.demoText')}</p>
        <button
          type="button"
          className="btn btn-ink"
          onClick={() => {
            const month = today.slice(0, 7);
            void loadDemo(month, t('ui.shell.demoName')).then((p) => {
              setActiveProfileId(p.id);
              setSelectedMonth(month);
            });
          }}
        >
          {t('ui.shell.demoButton')}
        </button>
      </div>
    );
  }
  if (count > 0 && since !== undefined && backupNudgeDue({ today, hasData: true, since, lastBackupAt, dismissedAt })) {
    return (
      <div className="banner" role="region" aria-label={t('ui.shell.backupNudgeTitle')}>
        <p>{t('ui.shell.backupNudge')}</p>
        <div className="banner-actions">
          <button type="button" className="btn btn-ink" onClick={() => void downloadBackupNow()}>
            {t('ui.shell.exportJson')}
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => void setSetting('backupNudgeDismissedAt', today)}>
            {t('ui.shell.later')}
          </button>
        </div>
      </div>
    );
  }
  return null;
}
