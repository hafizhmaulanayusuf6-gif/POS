import { create } from 'zustand';

const STORAGE_KEY = 'ziemarket:device-prefs:v1';

export interface DevicePreferences {
  receiptShowCashierName: boolean;
  receiptShowFooterNote: boolean;
}

const DEFAULT_PREFERENCES: DevicePreferences = {
  receiptShowCashierName: true,
  receiptShowFooterNote: true,
};

function readStoredPreferences(): DevicePreferences {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_PREFERENCES;
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<DevicePreferences>;
    return {
      receiptShowCashierName:
        typeof parsed.receiptShowCashierName === 'boolean'
          ? parsed.receiptShowCashierName
          : DEFAULT_PREFERENCES.receiptShowCashierName,
      receiptShowFooterNote:
        typeof parsed.receiptShowFooterNote === 'boolean'
          ? parsed.receiptShowFooterNote
          : DEFAULT_PREFERENCES.receiptShowFooterNote,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function persistPreferences(prefs: DevicePreferences): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    }
  } catch {
    // Ignore storage quota/privacy mode errors gracefully.
  }
}

interface PreferencesStoreState extends DevicePreferences {
  setReceiptShowCashierName: (value: boolean) => void;
  setReceiptShowFooterNote: (value: boolean) => void;
  resetPreferences: () => void;
}

const initial = readStoredPreferences();

export const usePreferencesStore = create<PreferencesStoreState>((set, get) => ({
  ...initial,

  setReceiptShowCashierName: (receiptShowCashierName) => {
    const next: DevicePreferences = {
      receiptShowCashierName,
      receiptShowFooterNote: get().receiptShowFooterNote,
    };
    persistPreferences(next);
    set(next);
  },

  setReceiptShowFooterNote: (receiptShowFooterNote) => {
    const next: DevicePreferences = {
      receiptShowCashierName: get().receiptShowCashierName,
      receiptShowFooterNote,
    };
    persistPreferences(next);
    set(next);
  },

  resetPreferences: () => {
    persistPreferences(DEFAULT_PREFERENCES);
    set(DEFAULT_PREFERENCES);
  },
}));
