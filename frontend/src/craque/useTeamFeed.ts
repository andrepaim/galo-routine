import { useEffect, useState } from 'react';
import { cachedSchedule, hasSchedule, parseSchedule, scheduleKey, type Schedule } from './schedule';
import { cachedNews, newsKey, parseNews, type TeamNews } from './news';

interface Feed<T> {
  path: 'schedules' | 'news';
  key: string;
  hours: number;
  cached: (team: string) => T;
  parse: (team: string, data: unknown) => T;
}

type FeedStatus = 'loading' | 'ready' | 'error';
type FeedState<T> = T & {
  status: FeedStatus;
  refresh: () => void;
}

const hour = 3600000;
function useTeamFeed<T extends { team: string; updated: number }>(team: string, feed: Feed<T>): FeedState<T> | undefined {
  const [state, setState] = useState<FeedState<T>>();
  useEffect(() => {
    if (!hasSchedule(team)) return;
    let current = feed.cached(team);
    let controller: AbortController | undefined;
    let due = 0;
    let disposed = false;
    const show = (status: FeedStatus) => setState({ ...current, status, refresh });

    async function refresh() {
      if (controller || disposed) return;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 16000);
      show('loading');
      try {
        const response = await fetch('./' + feed.path + '/' + team + '.json', {
          signal: controller.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
        });
        if (!response.ok) throw Error('Conteúdo indisponível');
        const fresh = feed.parse(team, await response.json());
        if (disposed) return;
        current = fresh;
        try { localStorage.setItem(feed.key, JSON.stringify(current)); } catch { /* Keep the in-memory copy. */ }
        due = current.updated + feed.hours * hour;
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
  }, [team, feed]);
  return state?.team === team ? state : undefined;
}


const calendar: Feed<Schedule> = {
  path: 'schedules', key: scheduleKey, hours: 6, cached: cachedSchedule,
  parse: (team, data) => ({ team, matches: parseSchedule(team, data), updated: Date.now() }),
};
const news: Feed<TeamNews> = {
  path: 'news', key: newsKey, hours: 1, cached: cachedNews,
  parse: (team, data) => ({ team, stories: parseNews(team, data), updated: Date.now() }),
};

export type ScheduleState = FeedState<Schedule>;
export type NewsState = FeedState<TeamNews>;
export const useSchedule = (team: string) => useTeamFeed(team, calendar);
export const useNews = (team: string) => useTeamFeed(team, news);
