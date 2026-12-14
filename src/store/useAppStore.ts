/**
 * UI / session state (Zustand). NOT the source of truth for persisted data —
 * profiles, entries etc. live in IndexedDB (see ../db/database.ts).
 *
 * Only `locale` and `panelTab` are persisted (localStorage). In non-browser
 * environments (SSR, Node tests) an in-memory storage is used instead.
 */
import { create } from 'zustand';
import { isValidIsoDate } from '../engine/isoDate';
import { createStore } from 'zustand/vanilla';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';

export type UiLocale = 'fi' | 'sv' | 'en';

export const UI_LOCALES: readonly UiLocale[] = ['fi', 'sv', 'en'];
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
  /** Active tab of the data panel. */
  panelTab: PanelTab;
  /** Profile / TES side sheet. */
  isProfileSheetOpen: boolean;
  /** Tool shown in the tools sheet, or null when it is closed. */
  toolsSheet: ToolId | null;
}

/** Tools in the tools sheet. */
export type ToolId =
  | 'templates'
  | 'calendarFile'
  | 'annualLeave'
  | 'employmentCondition'
  | 'commute'
  | 'wellbeing'
  | 'milestones'
  | 'employer'
  | 'customTes';
export const TOOL_IDS: readonly ToolId[] = ['templates', 'calendarFile', 'annualLeave', 'employmentCondition', 'commute', 'wellbeing', 'milestones', 'employer', 'customTes'];

export interface AppActions {
  setLocale: (locale: UiLocale) => void;
  setActiveProfileId: (id: string | null) => void;
  setSelectedMonth: (month: string) => void;
  goToPreviousMonth: () => void;
  goToNextMonth: () => void;
  goToToday: () => void;
  /** Select a day; also moves `selectedMonth` to that day's month. */
  setSelectedDate: (date: string | null) => void;
  setPanelTab: (tab: PanelTab) => void;
  openProfileSheet: () => void;
  closeProfileSheet: () => void;
  openTools: (tool?: ToolId) => void;
  closeTools: () => void;
  /** Reset session state (keeps locale). */
  resetSession: () => void;
}

export type AppState = AppStateData & AppActions;
export type PersistedAppState = Pick<AppStateData, 'locale' | 'panelTab'>;

// ---------------------------------------------------------------------------
// Date helpers (Europe/Helsinki)
// ---------------------------------------------------------------------------

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidMonth(month: string): boolean {
  return MONTH_RE.test(month);
}

export function isValidDate(date: string): boolean {
  return isValidIsoDate(date);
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
    panelTab: 'day',
    isProfileSheetOpen: false,
    toolsSheet: null,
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
      setPanelTab: (tab) => {
        if (PANEL_TABS.includes(tab)) set({ panelTab: tab });
      },
      openProfileSheet: () => set({ isProfileSheetOpen: true }),
      closeProfileSheet: () => set({ isProfileSheetOpen: false }),
      openTools: (tool) => set((s) => ({ toolsSheet: tool && TOOL_IDS.includes(tool) ? tool : (s.toolsSheet ?? TOOL_IDS[0]) })),
      closeTools: () => set({ toolsSheet: null }),
      resetSession: () => {
        const { locale } = get();
        set({ ...getInitialAppState(), locale });
      },
    }),
    {
      name: APP_STORE_PERSIST_KEY,
      version: 1,
      storage: createJSONStorage(() => storage),
      partialize: (state) => ({ locale: state.locale, panelTab: state.panelTab }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<PersistedAppState>;
        return {
          ...current,
          ...(p.locale && UI_LOCALES.includes(p.locale) ? { locale: p.locale } : {}),
          ...(p.panelTab && PANEL_TABS.includes(p.panelTab) ? { panelTab: p.panelTab } : {}),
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
