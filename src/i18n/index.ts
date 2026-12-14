/**
 * i18next setup. Finnish is the default and fallback language; the resource
 * Swedish ('sv', Finland Swedish) is the third UI language.
 */
import i18n, { type i18n as I18nInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import enBase from './en.json';
import fiBase from './fi.json';
import svBase from './sv.json';
import calendarEn from './ui/calendar.en.json';
import calendarFi from './ui/calendar.fi.json';
import calendarSv from './ui/calendar.sv.json';
import panelEn from './ui/panel.en.json';
import panelFi from './ui/panel.fi.json';
import panelSv from './ui/panel.sv.json';
import profileEn from './ui/profile.en.json';
import profileFi from './ui/profile.fi.json';
import profileSv from './ui/profile.sv.json';
import shellEn from './ui/shell.en.json';
import shellFi from './ui/shell.fi.json';
import shellSv from './ui/shell.sv.json';
import toolsEn from './ui/tools.en.json';
import toolsFi from './ui/tools.fi.json';
import toolsSv from './ui/tools.sv.json';

/**
 * Paneeli UI strings live in ./ui/<area>.<lng>.json and are mounted under
 * `ui.<area>` (e.g. t('ui.calendar.week')).
 */
export const fi = { ...fiBase, ui: { shell: shellFi, calendar: calendarFi, panel: panelFi, profile: profileFi, tools: toolsFi } };
export const sv = { ...svBase, ui: { shell: shellSv, calendar: calendarSv, panel: panelSv, profile: profileSv, tools: toolsSv } };
export const en = { ...enBase, ui: { shell: shellEn, calendar: calendarEn, panel: panelEn, profile: profileEn, tools: toolsEn } };

export const SUPPORTED_LOCALES = ['fi', 'sv', 'en'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: SupportedLocale = 'fi';
export const DEFAULT_NS = 'translation';

export const resources = {
  fi: { [DEFAULT_NS]: fi },
  en: { [DEFAULT_NS]: en },
  sv: { [DEFAULT_NS]: sv },
} as const;

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

/**
 * Initialise the shared i18next instance (idempotent). Resources are bundled,
 * so initialisation is synchronous; the returned promise resolves immediately.
 */
export async function initI18n(locale: string = DEFAULT_LOCALE): Promise<I18nInstance> {
  const lng = isSupportedLocale(locale) ? locale : DEFAULT_LOCALE;
  if (i18n.isInitialized) {
    if (i18n.language !== lng) await i18n.changeLanguage(lng);
    return i18n;
  }
  await i18n.use(initReactI18next).init({
    resources,
    lng,
    fallbackLng: DEFAULT_LOCALE,
    supportedLngs: [...SUPPORTED_LOCALES],
    defaultNS: DEFAULT_NS,
    ns: [DEFAULT_NS],
    initAsync: false,
    interpolation: { escapeValue: false }, // React already escapes
    returnNull: false,
  });
  return i18n;
}

/** Switch language; unsupported codes fall back to Finnish. */
export async function changeLocale(locale: string): Promise<void> {
  await initI18n(locale);
}

export { i18n };
export default i18n;
