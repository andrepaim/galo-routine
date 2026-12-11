import { useEffect, useState } from 'react';
import { useAuthStore } from '../stores/authStore';
import { subscribeGaloSchedule } from '../api/db';
import type { GaloSchedule, GaloSuggestedReward } from '../types';

const todayStr = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);

export function useGaloSchedule() {
  const familyId = useAuthStore((s) => s.familyId);
  const [schedule, setSchedule] = useState<GaloSchedule | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!familyId || familyId === 'dev-family-123') {
      setLoading(false);
      return;
    }
    const unsub = subscribeGaloSchedule(familyId, (s) => {
      setSchedule(s);
      setLoading(false);
    });
    return unsub;
  }, [familyId]);

  // Filter out expired rewards (past their match date)
  const today = todayStr();
  const activeSuggestions: GaloSuggestedReward[] = (schedule?.suggestedRewards ?? []).filter(
    (r) => !r.expiresAt || r.expiresAt >= today,
  );

  return { schedule, activeSuggestions, loading };
}

export { pickNextNews } from '../utils/news';
