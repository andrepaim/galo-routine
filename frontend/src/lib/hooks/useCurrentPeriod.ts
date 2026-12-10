import { useEffect } from 'react';
import { useAuthStore, usePeriodStore } from '../stores';

export function useCurrentPeriod() {
  const familyId = useAuthStore((store) => store.familyId);
  const activePeriod = usePeriodStore((store) => store.activePeriod);
  const isLoading = usePeriodStore((store) => store.isLoading);
  const ensureActivePeriod = usePeriodStore((store) => store.ensureActivePeriod);
  // Refresh on return to the tab and across a household midnight.
  useEffect(() => {
    if (!familyId || familyId === 'dev-family-123') return;
    const refresh = () => { void ensureActivePeriod(familyId).catch(console.error); };
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, [familyId, ensureActivePeriod]);

  return { activePeriod, isLoading };
}
