/**
 * Label lookup for payslip / bonus keys, with panel-local fallbacks for TES
 * bonus names that have no shared translation (e.g. 'bonus.eveningSunday').
 */
import type { i18n as I18n, TFunction } from 'i18next';

export type LabelFn = (labelKey: string | undefined, fallback?: string) => string;

export function makeLabelFn(t: TFunction, i18n: I18n, lng?: string): LabelFn {
  const opts = lng ? { lng } : undefined;
  return (labelKey, fallback) => {
    if (labelKey && i18n.exists(labelKey, opts)) return t(labelKey);
    if (labelKey?.startsWith('bonus.')) {
      const extra = `ui.panel.extraLabel.${labelKey.slice('bonus.'.length)}`;
      if (i18n.exists(extra, opts)) return t(extra);
    }
    return fallback ?? labelKey ?? '';
  };
}
