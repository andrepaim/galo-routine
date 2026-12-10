import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../lib/api/db');

import { useRewardStore } from '../../lib/stores/rewardStore';
import {
  createReward,
  updateReward,
  deleteReward,
  subscribeRewards,
  redeemReward,
  reviewRedemption,
  subscribeRedemptions,
} from '../../lib/api/db';
import type { Reward, RewardFormData } from '../../lib/types';

const mockedCreateReward = vi.mocked(createReward);
const mockedUpdateReward = vi.mocked(updateReward);
const mockedDeleteReward = vi.mocked(deleteReward);

const FAMILY_ID = 'test-family';

beforeEach(() => {
  vi.clearAllMocks();
  useRewardStore.setState({ rewards: [], redemptions: [], isLoading: false });
});

describe('rewardStore', () => {
  describe('addReward', () => {
    it('creates unlimited reward without quantity', async () => {
      mockedCreateReward.mockResolvedValue('new-reward-id');
      const data: RewardFormData = {
        name: 'Game Time',
        description: '30 min video game',
        starCost: 10,
        icon: '🎮',
        availability: 'unlimited',
        requiresApproval: true,
      };
      const id = await useRewardStore.getState().addReward(FAMILY_ID, data);
      expect(id).toBe('new-reward-id');
      expect(mockedCreateReward).toHaveBeenCalledWith(FAMILY_ID, expect.objectContaining({
        name: 'Game Time',
        availability: 'unlimited',
        isActive: true,
      }));
      // Should NOT have quantity field for unlimited
      const callArgs = mockedCreateReward.mock.calls[0][1];
      expect(callArgs).not.toHaveProperty('quantity');
    });

    it('creates limited reward with quantity', async () => {
      mockedCreateReward.mockResolvedValue('limited-reward-id');
      const data: RewardFormData = {
        name: 'Ice Cream',
        description: 'One ice cream',
        starCost: 8,
        icon: '🍦',
        availability: 'limited',
        quantity: 3,
        requiresApproval: false,
      };
      const id = await useRewardStore.getState().addReward(FAMILY_ID, data);
      expect(id).toBe('limited-reward-id');
      const callArgs = mockedCreateReward.mock.calls[0][1];
      expect(callArgs).toHaveProperty('quantity', 3);
    });

    it('does not include quantity when unlimited even if quantity provided', async () => {
      mockedCreateReward.mockResolvedValue('id');
      const data: RewardFormData = {
        name: 'Movie',
        description: '',
        starCost: 15,
        icon: '🎬',
        availability: 'unlimited',
        quantity: 5,
        requiresApproval: true,
      };
      await useRewardStore.getState().addReward(FAMILY_ID, data);
      const callArgs = mockedCreateReward.mock.calls[0][1];
      expect(callArgs).not.toHaveProperty('quantity');
    });
  });

  describe('editReward', () => {
    it('updates specified fields only', async () => {
      await useRewardStore.getState().editReward(FAMILY_ID, 'reward-1', { name: 'New Name', starCost: 20 });
      expect(mockedUpdateReward).toHaveBeenCalledWith(FAMILY_ID, 'reward-1', expect.objectContaining({
        name: 'New Name',
        starCost: 20,
      }));
    });

    it('strips undefined fields before API update', async () => {
      await useRewardStore.getState().editReward(FAMILY_ID, 'reward-1', { name: 'Updated' });
      const callArgs = mockedUpdateReward.mock.calls[0][2];
      for (const value of Object.values(callArgs as Record<string, unknown>)) {
        expect(value).not.toBeUndefined();
      }
    });

    it('includes quantity when changing to limited', async () => {
      await useRewardStore.getState().editReward(FAMILY_ID, 'r1', {
        availability: 'limited',
        quantity: 5,
      });
      const callArgs = mockedUpdateReward.mock.calls[0][2];
      expect(callArgs).toHaveProperty('quantity', 5);
    });

    it('does not include quantity when changing to unlimited', async () => {
      await useRewardStore.getState().editReward(FAMILY_ID, 'r1', {
        availability: 'unlimited',
      });
      const callArgs = mockedUpdateReward.mock.calls[0][2];
      expect(callArgs).not.toHaveProperty('quantity');
    });
  });

  describe('removeReward', () => {
    it('calls deleteReward', async () => {
      await useRewardStore.getState().removeReward(FAMILY_ID, 'reward-1');
      expect(mockedDeleteReward).toHaveBeenCalledWith(FAMILY_ID, 'reward-1');
    });
  });

  describe('toggleReward', () => {
    it('toggles isActive', async () => {
      await useRewardStore.getState().toggleReward(FAMILY_ID, 'reward-1', false);
      expect(mockedUpdateReward).toHaveBeenCalledWith(FAMILY_ID, 'reward-1', { isActive: false });
    });
  });

  it('requests a redemption by reward ID and leaves the price and stock to the server', async () => {
    const reward: Reward = {
      id: 'r1', name: 'Game Time', description: '', starCost: 10, icon: '🎮',
      isActive: true, availability: 'limited', quantity: 1, requiresApproval: true,
    };
    await useRewardStore.getState().redeemReward(FAMILY_ID, reward);
    expect(vi.mocked(redeemReward)).toHaveBeenCalledWith('r1');
    expect(mockedUpdateReward).not.toHaveBeenCalled();
  });

  it('uses explicit commands to fulfill and reject a redemption', async () => {
    await useRewardStore.getState().fulfillRedemption(FAMILY_ID, 'red-1');
    await useRewardStore.getState().rejectRedemption(FAMILY_ID, 'red-2');
    expect(vi.mocked(reviewRedemption)).toHaveBeenNthCalledWith(1, 'red-1', 'fulfill');
    expect(vi.mocked(reviewRedemption)).toHaveBeenNthCalledWith(2, 'red-2', 'reject');
  });

  describe('subscribeRewards', () => {
    it('sets loading true then false on callback', () => {
      vi.mocked(subscribeRewards).mockImplementation((fid: string, cb: Function) => {
        cb([{ id: 'r1', name: 'Test' }]);
        return vi.fn();
      });
      const unsub = useRewardStore.getState().subscribeRewards(FAMILY_ID);
      expect(useRewardStore.getState().rewards).toHaveLength(1);
      expect(useRewardStore.getState().isLoading).toBe(false);
      expect(typeof unsub).toBe('function');
    });
  });
});
