import { useEffect, useState } from 'react';
import { cachedSchedule, hasSchedule, parseSchedule, scheduleKey, type Schedule } from './schedule';

export interface ScheduleState extends Schedule {
  status: 'loading' | 'ready' | 'error';
  refresh: () => void;
}

const hour = 3600000;
export function useSchedule(team: string): ScheduleState | undefined {
  const [state, setState] = useState<ScheduleState>();
  useEffect(() => {
    if (!hasSchedule(team)) return;
    let current = cachedSchedule(team);
    let controller: AbortController | undefined;
    let due = 0;
    let disposed = false;
    const show = (status: ScheduleState['status']) => setState({ ...current, status, refresh });

    async function refresh() {
      if (controller || disposed) return;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 16000);
      show('loading');
      try {
        const response = await fetch('./schedules/' + team + '.json', {
          signal: controller.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
        });
        if (!response.ok) throw Error('Agenda indisponível');
        const matches = parseSchedule(team, await response.json());
        if (disposed) return;
        current = { team, matches, updated: Date.now() };
        try { localStorage.setItem(scheduleKey, JSON.stringify(current)); } catch { /* Keep the in-memory copy. */ }
        due = current.updated + 6 * hour;
        show('ready');
      } catch {
        if (disposed) return;
        due = Date.now() + hour / 4;
        show('error');
      } finally {
        window.clearTimeout(timeout);
        controller = undefined;
      }
    }

    function check() {
      if (!document.hidden && Date.now() >= due) void refresh();
    }
    void refresh();
    const timer = window.setInterval(check, 60000);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', check);
    return () => {
      disposed = true;
      controller?.abort();
      window.clearInterval(timer);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', check);
    };
  }, [team]);
  return state?.team === team ? state : undefined;
}
