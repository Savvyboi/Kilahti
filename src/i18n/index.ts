/**
 * i18next setup. Finnish is the default and fallback language; the resource
 * map is ready for Swedish ('sv') — add `sv.json` and register it below.
 */
import i18n, { type i18n as I18nInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json';
import fi from './fi.json';

export const SUPPORTED_LOCALES = ['fi', 'en'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: SupportedLocale = 'fi';
export const DEFAULT_NS = 'translation';

export const resources = {
  fi: { [DEFAULT_NS]: fi },
  en: { [DEFAULT_NS]: en },
  // sv: { [DEFAULT_NS]: sv },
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
