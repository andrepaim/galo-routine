import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../lib/api/db');
import { usePeriodStore } from '../../lib/stores/periodStore';
import { closePeriod, subscribePeriods, getActivePeriod } from '../../lib/api/db';

const FAMILY_ID = 'test-family';
const mockedGetActivePeriod = vi.mocked(getActivePeriod);

beforeEach(() => {
  vi.clearAllMocks();
  usePeriodStore.setState({ periods: [], activePeriod: null, isLoading: false, _ensureLock: false });
});

describe('periodStore', () => {
  describe('subscribe', () => {
    it('subscribes and finds active period', () => {
      const mockPeriod = {
        id: 'p1',
        status: 'active' as const,
        starBudget: 100,
        starsEarned: 0,
        starsPending: 0,
        startDate: new Date().toISOString(),
        endDate: new Date().toISOString(),
        thresholds: { rewardPercent: 80, penaltyPercent: 30, rewardDescription: '', penaltyDescription: '' },
      };
      vi.mocked(subscribePeriods).mockImplementation((fid: string, cb: Function) => {
        cb([mockPeriod]);
        return vi.fn();
      });
      usePeriodStore.getState().subscribe(FAMILY_ID);
      expect(usePeriodStore.getState().activePeriod).toBeDefined();
      expect(usePeriodStore.getState().activePeriod?.id).toBe('p1');
      expect(usePeriodStore.getState().isLoading).toBe(false);
    });

    it('sets activePeriod to null when no active period', () => {
      vi.mocked(subscribePeriods).mockImplementation((fid: string, cb: Function) => {
        cb([{ id: 'p1', status: 'completed' }]);
        return vi.fn();
      });
      usePeriodStore.getState().subscribe(FAMILY_ID);
      expect(usePeriodStore.getState().activePeriod).toBeNull();
    });
  });

  describe('ensureActivePeriod', () => {
    it('uses existing active period if found', async () => {
      const existing = { id: 'existing-p' } as any;
      mockedGetActivePeriod.mockResolvedValue(existing);
      await usePeriodStore.getState().ensureActivePeriod(FAMILY_ID);
      expect(usePeriodStore.getState().activePeriod?.id).toBe('existing-p');
    });

    it('returns no active period when the household calendar is closed', async () => {
      mockedGetActivePeriod.mockResolvedValue(null);
      await usePeriodStore.getState().ensureActivePeriod(FAMILY_ID);
      expect(usePeriodStore.getState().activePeriod).toBeNull();
    });

    it('does not create duplicate when lock is active', async () => {
      usePeriodStore.setState({ _ensureLock: true });
      await usePeriodStore.getState().ensureActivePeriod(FAMILY_ID);
      expect(mockedGetActivePeriod).not.toHaveBeenCalled();
    });

    it('releases lock after error', async () => {
      mockedGetActivePeriod.mockRejectedValue(new Error('network'));
      await expect(usePeriodStore.getState().ensureActivePeriod(FAMILY_ID)).rejects.toThrow('network');
      expect(usePeriodStore.getState()._ensureLock).toBe(false);
    });
  });

  describe('completePeriod', () => {
    it('uses the server period-close action', async () => {
      usePeriodStore.setState({
        periods: [{
          id: 'p1',
          starBudget: 100,
          starsEarned: 0,
          starsPending: 0,
          status: 'active' as const,
          startDate: new Date().toISOString(),
          endDate: new Date().toISOString(),
          thresholds: { rewardPercent: 80, penaltyPercent: 30, rewardDescription: '', penaltyDescription: '' },
        }],
      });
      await usePeriodStore.getState().completePeriod(FAMILY_ID, 'p1');
      expect(vi.mocked(closePeriod)).toHaveBeenCalledWith(FAMILY_ID, 'p1');
    });

    it('does nothing for non-existing period', async () => {
      usePeriodStore.setState({ periods: [] });
      await usePeriodStore.getState().completePeriod(FAMILY_ID, 'nonexistent');
      expect(vi.mocked(closePeriod)).not.toHaveBeenCalled();
    });
  });
});
