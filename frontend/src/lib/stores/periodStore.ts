import { create } from 'zustand';
import type { Period } from '../types';
import { closePeriod, subscribePeriods, getActivePeriod } from '../api/db';

interface PeriodStore {
  periods: Period[];
  activePeriod: Period | null;
  isLoading: boolean;
  _ensureLock: boolean;
  subscribe: (familyId: string) => () => void;
  ensureActivePeriod: (familyId: string) => Promise<void>;
  completePeriod: (familyId: string, periodId: string) => Promise<void>;
}

export const usePeriodStore = create<PeriodStore>((set, get) => ({
  periods: [],
  activePeriod: null,
  isLoading: true,
  _ensureLock: false,

  subscribe: (familyId) => {
    set({ isLoading: true });
    return subscribePeriods(familyId, (periods) => {
      const active = periods.find((period) => period.status === 'active') ?? null;
      set({ periods, activePeriod: active, isLoading: false });
    });
  },

  ensureActivePeriod: async (familyId) => {
    if (get()._ensureLock) return;
    set({ _ensureLock: true });
    try {
      set({ activePeriod: await getActivePeriod(familyId) });
    } finally {
      set({ _ensureLock: false });
    }
  },

  completePeriod: async (familyId, periodId) => {
    if (get().periods.some((period) => period.id === periodId)) await closePeriod(familyId, periodId);
  },
}));
