import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { BackupValidationError, exportBackup, importBackup, parseBackup, serializeBackup, type BackupFile } from '../../db/backup';
import { getDb, setSetting } from '../../db/database';
import { changeLocale } from '../../i18n';
import { todayInHelsinki, useAppStore, type UiLocale } from '../../store/useAppStore';
import { fmtDate, fmtRangeShort } from '../lib/format';
import { ensureActiveProfile } from '../model/actions';
import { PersonSwitcher } from './PersonSwitcher';
import { usePaneeli } from '../model/PaneeliContext';
import './Header.css';

type BackupStatus =
  | { kind: 'idle' }
  | { kind: 'confirm'; backup: BackupFile }
  | { kind: 'busy' }
  | { kind: 'ok'; text: string }
  | { kind: 'error'; text: string; detail?: string };

function LockIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="11" width="16" height="10" rx="1.5" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12" />
      <path d="M7 10l5 5 5-5" />
      <path d="M4 19h16" />
    </svg>
  );
}

function downloadText(fileName: string, text: string) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function errorDetail(err: unknown): string | undefined {
  if (err instanceof BackupValidationError) {
    const first = err.issues.slice(0, 3).join('; ');
    return first ? `${err.message.split('\n')[0]} ${first}` : err.message;
  }
  return err instanceof Error ? err.message : undefined;
}

function BackupPopover({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation();
  const boxRef = useRef<HTMLDivElement>(null);
  // Move focus into the dialog when it opens, so keyboard users land on its first action.
  useEffect(() => {
    boxRef.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus();
  }, []);
  const locale = useAppStore((s) => s.locale);
  const setActiveProfileId = useAppStore((s) => s.setActiveProfileId);
  const [status, setStatus] = useState<BackupStatus>({ kind: 'idle' });
  const fileRef = useRef<HTMLInputElement>(null);

  const onExport = async () => {
    try {
      const backup = await exportBackup(getDb());
      const file = `kilahti-${todayInHelsinki()}.json`;
      downloadText(file, serializeBackup(backup));
      await setSetting('lastBackupAt', todayInHelsinki());
      setStatus({ kind: 'ok', text: t('ui.shell.exportDone', { file }) });
    } catch (err) {
      setStatus({ kind: 'error', text: t('ui.shell.exportError'), detail: errorDetail(err) });
    }
  };

  const onFile = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const backup = parseBackup(await file.text());
      setStatus({ kind: 'confirm', backup });
    } catch (err) {
      setStatus({ kind: 'error', text: t('ui.shell.importError'), detail: errorDetail(err) });
    }
  };

  const onConfirmImport = async (backup: BackupFile) => {
    setStatus({ kind: 'busy' });
    try {
      const res = await importBackup(getDb(), backup, { mode: 'replace' });
      const { id: profileId } = await ensureActiveProfile();
      setActiveProfileId(profileId);
      setStatus({
        kind: 'ok',
        text:
          t('ui.shell.importDone', { profiles: res.counts.profiles, entries: res.counts.entries }) +
          (res.counts.profiles === 0 ? ` ${t('ui.shell.importNoProfiles')}` : ''),
      });
    } catch (err) {
      setStatus({ kind: 'error', text: t('ui.shell.importError'), detail: errorDetail(err) });
    }
  };

  const exportedDate = (b: BackupFile) => {
    const d = b.exportedAt.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(d) ? fmtDate(d, locale) : b.exportedAt;
  };

  return (
    <div id={id} ref={boxRef} className="pop hdr-pop" role="dialog" aria-label={t('ui.shell.backupDialog')}>
      <div className="hdr-pop-head">
        <b className="hdr-pop-title">{t('ui.shell.local')}</b>
        <button type="button" className="ibtn hdr-pop-close" aria-label={t('ui.shell.close')} onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <span>{t('ui.shell.localLong')}</span>
      {status.kind === 'confirm' ? (
        <div className="hdr-confirm" role="alertdialog" aria-label={t('ui.shell.importJson')}>
          <span>
            {t('ui.shell.importConfirm', {
              date: exportedDate(status.backup),
              profiles: status.backup.profiles.length,
              entries: status.backup.entries.length,
            })}
          </span>
          <div className="hdr-pop-row">
            <button type="button" className="btn btn-ink" onClick={() => void onConfirmImport(status.backup)} autoFocus>
              {t('ui.shell.importReplace')}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setStatus({ kind: 'idle' })}>
              {t('ui.shell.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="hdr-pop-row">
          <button type="button" className="btn" onClick={() => void onExport()} disabled={status.kind === 'busy'}>
            {t('ui.shell.exportJson')}
          </button>
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => fileRef.current?.click()}
            disabled={status.kind === 'busy'}
          >
            {t('ui.shell.importJson')}
          </button>
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        tabIndex={-1}
        aria-label={t('ui.shell.importFile')}
        onChange={(ev) => void onFile(ev)}
      />
      <div aria-live="polite" className="hdr-status">
        {status.kind === 'busy' && <span>{t('ui.shell.importBusy')}</span>}
        {status.kind === 'ok' && <span className="hdr-ok">{status.text}</span>}
        {status.kind === 'error' && (
          <span className="hdr-err" role="alert">
            {status.text}
            {status.detail && <span className="hdr-err-detail">{status.detail}</span>}
          </span>
        )}
      </div>
      <span className="hdr-pop-note">{t('app.disclaimerShort')}</span>
    </div>
  );
}

export function Header() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const setLocale = useAppStore((s) => s.setLocale);
  const openTools = useAppStore((s) => s.openTools);
  const { period } = usePaneeli();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const toggle = (ev: { currentTarget: HTMLElement }) => {
    triggerRef.current = ev.currentTarget;
    setOpen((o) => !o);
  };
  // Close and give focus back to the button that opened the dialog.
  const closeAndRestore = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };
  const popId = useId();

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    if (!open) return;
    const onDown = (ev: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(ev.target as Node)) setOpen(false);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pickLocale = (l: UiLocale) => {
    setLocale(l);
    void changeLocale(l);
    document.documentElement.lang = l;
  };

  return (
    <header className="hdr">
      <div className="hdr-brand">
        <span className="hdr-title">Kilahti</span>
        <span className="hdr-tagline">{t('ui.shell.tagline')}</span>
        <span className="hdr-period">
          {t('ui.shell.periodShort')} <span className="mono">{fmtRangeShort(period.start, period.end, locale)}</span>
        </span>
      </div>
      <div className="hdr-tools" ref={wrapRef}>
        <span className="hdr-local">
          <LockIcon size={16} />
          {t('ui.shell.local')}
        </span>
        <PersonSwitcher />
        <button type="button" className="btn btn-quiet" onClick={() => openTools()}>
          {t('ui.shell.tools')}
        </button>
        <button
          type="button"
          className="btn btn-quiet hdr-backup-wide"
          aria-expanded={open}
          aria-controls={open ? popId : undefined}
          onClick={toggle}
        >
          <DownloadIcon />
          {t('ui.shell.backup')}
        </button>
        <button
          type="button"
          className="ibtn hdr-backup-icon"
          aria-label={t('ui.shell.backup')}
          aria-expanded={open}
          aria-controls={open ? popId : undefined}
          onClick={toggle}
        >
          <LockIcon size={18} />
        </button>
        <div className="segc" role="group" aria-label={t('ui.shell.language')}>
          <button type="button" lang="fi" aria-pressed={locale === 'fi'} onClick={() => pickLocale('fi')}>
            FI
          </button>
          <button type="button" lang="sv" aria-pressed={locale === 'sv'} onClick={() => pickLocale('sv')}>
            SV
          </button>
          <button type="button" lang="en" aria-pressed={locale === 'en'} onClick={() => pickLocale('en')}>
            EN
          </button>
        </div>
        {open && <BackupPopover id={popId} onClose={closeAndRestore} />}
      </div>
    </header>
  );
}
