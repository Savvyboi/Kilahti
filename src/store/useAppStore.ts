/**
 * UI / session state (Zustand). NOT the source of truth for persisted data —
 * profiles, entries etc. live in IndexedDB (see ../db/database.ts).
 *
 * Only `locale` and `activeTab` are persisted (localStorage). In non-browser
 * environments (SSR, Node tests) an in-memory storage is used instead.
 */
import { create } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';

export type UiLocale = 'fi' | 'en';
export type AppTab = 'calendar' | 'payslip' | 'verify' | 'profile';

export const UI_LOCALES: readonly UiLocale[] = ['fi', 'en'];
export const APP_TABS: readonly AppTab[] = ['calendar', 'payslip', 'verify', 'profile'];
/** Tabs of the Paneeli data panel: Päivä / Jakso / Tarkistus. */
export type PanelTab = 'day' | 'period' | 'check';
export const PANEL_TABS: readonly PanelTab[] = ['day', 'period', 'check'];
export const APP_STORE_PERSIST_KEY = 'kilahti-ui';
const APP_TIME_ZONE = 'Europe/Helsinki';

export interface AppStateData {
  locale: UiLocale;
  activeProfileId: string | null;
  /** 'YYYY-MM' */
  selectedMonth: string;
  /** 'YYYY-MM-DD' or null when no day is selected. */
  selectedDate: string | null;
  activeTab: AppTab;
  isEntryModalOpen: boolean;
  /** Entry being edited in the modal; null means "create new". */
  editingEntryId: string | null;
  /** Active tab of the data panel. */
  panelTab: PanelTab;
  /** Profile / TES side sheet. */
  isProfileSheetOpen: boolean;
}

export interface AppActions {
  setLocale: (locale: UiLocale) => void;
  setActiveProfileId: (id: string | null) => void;
  setSelectedMonth: (month: string) => void;
  goToPreviousMonth: () => void;
  goToNextMonth: () => void;
  goToToday: () => void;
  /** Select a day; also moves `selectedMonth` to that day's month. */
  setSelectedDate: (date: string | null) => void;
  setActiveTab: (tab: AppTab) => void;
  /** Open the entry modal, optionally for a date and/or an existing entry. */
  openEntryModal: (opts?: { date?: string; entryId?: string }) => void;
  closeEntryModal: () => void;
  setPanelTab: (tab: PanelTab) => void;
  openProfileSheet: () => void;
  closeProfileSheet: () => void;
  /** Reset session state (keeps locale). */
  resetSession: () => void;
}

export type AppState = AppStateData & AppActions;
export type PersistedAppState = Pick<AppStateData, 'locale' | 'activeTab'>;

// ---------------------------------------------------------------------------
// Date helpers (Europe/Helsinki)
// ---------------------------------------------------------------------------

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function isValidMonth(month: string): boolean {
  return MONTH_RE.test(month);
}

export function isValidDate(date: string): boolean {
  return DATE_RE.test(date);
}

/** Today's date in Europe/Helsinki as YYYY-MM-DD. */
export function todayInHelsinki(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Shift a 'YYYY-MM' month by `delta` months. */
export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + delta;
  const year = Math.floor(index / 12);
  const mon = (index % 12) + 1;
  return `${String(year).padStart(4, '0')}-${String(mon).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

export function createMemoryStorage(): StateStorage {
  const map = new Map<string, string>();
  return {
    getItem: (name) => map.get(name) ?? null,
    setItem: (name, value) => {
      map.set(name, value);
    },
    removeItem: (name) => {
      map.delete(name);
    },
  };
}

/** localStorage when usable (browser, not blocked), else in-memory storage. */
export function getSafeStorage(): StateStorage {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const probe = '__kilahti_probe__';
      window.localStorage.setItem(probe, probe);
      window.localStorage.removeItem(probe);
      return window.localStorage;
    }
  } catch {
    // Private mode / disabled storage: fall through.
  }
  return createMemoryStorage();
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export function getInitialAppState(now: Date = new Date()): AppStateData {
  const today = todayInHelsinki(now);
  return {
    locale: 'fi',
    activeProfileId: null,
    selectedMonth: today.slice(0, 7),
    selectedDate: null,
    activeTab: 'calendar',
    isEntryModalOpen: false,
    editingEntryId: null,
    panelTab: 'day',
    isProfileSheetOpen: false,
  };
}

function buildStore(storage: StateStorage) {
  return persist<AppState, [], [], PersistedAppState>(
    (set, get) => ({
      ...getInitialAppState(),

      setLocale: (locale) => {
        if (UI_LOCALES.includes(locale)) set({ locale });
      },
      setActiveProfileId: (activeProfileId) => set({ activeProfileId }),
      setSelectedMonth: (month) => {
        if (isValidMonth(month)) set({ selectedMonth: month });
      },
      goToPreviousMonth: () => set({ selectedMonth: addMonths(get().selectedMonth, -1) }),
      goToNextMonth: () => set({ selectedMonth: addMonths(get().selectedMonth, 1) }),
      goToToday: () => {
        const today = todayInHelsinki();
        set({ selectedMonth: today.slice(0, 7), selectedDate: today });
      },
      setSelectedDate: (date) => {
        if (date === null) set({ selectedDate: null });
        else if (isValidDate(date)) set({ selectedDate: date, selectedMonth: date.slice(0, 7) });
      },
      setActiveTab: (tab) => {
        if (APP_TABS.includes(tab)) set({ activeTab: tab });
      },
      openEntryModal: (opts = {}) => {
        const date = opts.date !== undefined && isValidDate(opts.date) ? opts.date : undefined;
        set({
          isEntryModalOpen: true,
          editingEntryId: opts.entryId ?? null,
          ...(date ? { selectedDate: date, selectedMonth: date.slice(0, 7) } : {}),
        });
      },
      closeEntryModal: () => set({ isEntryModalOpen: false, editingEntryId: null }),
      setPanelTab: (tab) => {
        if (PANEL_TABS.includes(tab)) set({ panelTab: tab });
      },
      openProfileSheet: () => set({ isProfileSheetOpen: true }),
      closeProfileSheet: () => set({ isProfileSheetOpen: false }),
      resetSession: () => {
        const { locale } = get();
        set({ ...getInitialAppState(), locale });
      },
    }),
    {
      name: APP_STORE_PERSIST_KEY,
      version: 1,
      storage: createJSONStorage(() => storage),
      partialize: (state) => ({ locale: state.locale, activeTab: state.activeTab }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<PersistedAppState>;
        return {
          ...current,
          ...(p.locale && UI_LOCALES.includes(p.locale) ? { locale: p.locale } : {}),
          ...(p.activeTab && APP_TABS.includes(p.activeTab) ? { activeTab: p.activeTab } : {}),
        };
      },
    },
  );
}

/** Create an isolated store (tests, storybook, alternative storage). */
export function createAppStore(storage: StateStorage = createMemoryStorage()) {
  return createStore<AppState>()(buildStore(storage));
}

/** App-wide hook. */
export const useAppStore = create<AppState>()(buildStore(getSafeStorage()));
