import { describe, expect, it } from 'vitest';
import {
  APP_STORE_PERSIST_KEY,
  addMonths,
  createAppStore,
  createMemoryStorage,
  getInitialAppState,
  getSafeStorage,
  todayInHelsinki,
  useAppStore,
} from '../../store/useAppStore';

describe('date helpers', () => {
  it('todayInHelsinki uses Europe/Helsinki time zone', () => {
    // 22:30 UTC on 31 Dec is already 1 Jan in Helsinki (UTC+2).
    expect(todayInHelsinki(new Date('2026-12-31T22:30:00Z'))).toBe('2027-01-01');
    expect(todayInHelsinki(new Date('2026-06-15T12:00:00Z'))).toBe('2026-06-15');
  });

  it('addMonths crosses year boundaries', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-03', 14)).toBe('2027-05');
  });

  it('initial state defaults', () => {
    const s = getInitialAppState(new Date('2026-03-10T10:00:00Z'));
    expect(s).toEqual({
      locale: 'fi',
      activeProfileId: null,
      selectedMonth: '2026-03',
      selectedDate: null,
      activeTab: 'calendar',
      isEntryModalOpen: false,
      editingEntryId: null,
      panelTab: 'day',
      isProfileSheetOpen: false,
    });
  });
});

describe('app store', () => {
  it('updates session state through actions', () => {
    const store = createAppStore();
    const s = () => store.getState();

    s().setLocale('en');
    expect(s().locale).toBe('en');
    s().setLocale('de' as never);
    expect(s().locale).toBe('en');

    s().setActiveProfileId('p1');
    expect(s().activeProfileId).toBe('p1');

    s().setSelectedMonth('2026-02');
    s().goToNextMonth();
    expect(s().selectedMonth).toBe('2026-03');
    s().goToPreviousMonth();
    s().goToPreviousMonth();
    expect(s().selectedMonth).toBe('2026-01');
    s().setSelectedMonth('2026-13');
    expect(s().selectedMonth).toBe('2026-01');

    s().setSelectedDate('2026-05-20');
    expect(s().selectedDate).toBe('2026-05-20');
    expect(s().selectedMonth).toBe('2026-05');
    s().setSelectedDate('20.5.2026');
    expect(s().selectedDate).toBe('2026-05-20');
    s().setSelectedDate(null);
    expect(s().selectedDate).toBeNull();

    s().setActiveTab('verify');
    expect(s().activeTab).toBe('verify');
    s().setActiveTab('nope' as never);
    expect(s().activeTab).toBe('verify');
  });

  it('opens and closes the entry modal', () => {
    const store = createAppStore();
    store.getState().openEntryModal({ date: '2026-07-04', entryId: 'e1' });
    expect(store.getState()).toMatchObject({
      isEntryModalOpen: true,
      editingEntryId: 'e1',
      selectedDate: '2026-07-04',
      selectedMonth: '2026-07',
    });
    store.getState().closeEntryModal();
    expect(store.getState()).toMatchObject({ isEntryModalOpen: false, editingEntryId: null });
    store.getState().openEntryModal();
    expect(store.getState()).toMatchObject({ isEntryModalOpen: true, editingEntryId: null, selectedDate: '2026-07-04' });
  });

  it('goToToday and resetSession', () => {
    const store = createAppStore();
    store.getState().setLocale('en');
    store.getState().setSelectedMonth('2000-01');
    store.getState().goToToday();
    const today = todayInHelsinki();
    expect(store.getState().selectedDate).toBe(today);
    expect(store.getState().selectedMonth).toBe(today.slice(0, 7));

    store.getState().setActiveTab('profile');
    store.getState().openEntryModal();
    store.getState().resetSession();
    expect(store.getState()).toMatchObject({ locale: 'en', activeTab: 'calendar', isEntryModalOpen: false, selectedDate: null });
  });

  it('persists only locale and activeTab', () => {
    const storage = createMemoryStorage();
    const store = createAppStore(storage);
    store.getState().setLocale('en');
    store.getState().setActiveTab('payslip');
    store.getState().setActiveProfileId('p1');
    store.getState().openEntryModal({ date: '2026-01-02' });

    const raw = storage.getItem(APP_STORE_PERSIST_KEY) as string;
    expect(JSON.parse(raw).state).toEqual({ locale: 'en', activeTab: 'payslip' });
  });

  it('rehydrates persisted values and ignores invalid ones', () => {
    const storage = createMemoryStorage();
    storage.setItem(APP_STORE_PERSIST_KEY, JSON.stringify({ state: { locale: 'en', activeTab: 'verify' }, version: 1 }));
    const store = createAppStore(storage);
    expect(store.getState().locale).toBe('en');
    expect(store.getState().activeTab).toBe('verify');
    expect(store.getState().activeProfileId).toBeNull();

    const bad = createMemoryStorage();
    bad.setItem(APP_STORE_PERSIST_KEY, JSON.stringify({ state: { locale: 'xx', activeTab: 1, isEntryModalOpen: true }, version: 1 }));
    const store2 = createAppStore(bad);
    expect(store2.getState()).toMatchObject({ locale: 'fi', activeTab: 'calendar', isEntryModalOpen: false });
  });

  it('works without browser storage (node)', () => {
    const storage = getSafeStorage();
    storage.setItem('k', 'v');
    expect(storage.getItem('k')).toBe('v');
    expect(typeof useAppStore.getState().setLocale).toBe('function');
    useAppStore.getState().setActiveTab('profile');
    expect(useAppStore.getState().activeTab).toBe('profile');
  });
});
