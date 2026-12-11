import type { Page } from '@playwright/test';
import { originalCompletions, originalFamily, originalRewards, originalSchedule, originalTasks } from '../src/original/data/fixture';
import type { Redemption } from '../src/lib/types';

// Match the input data, while keeping the original router, React pages, stores and CSS intact.
export const testTime = new Date('2026-12-05T15:00:00-03:00');

export async function installReferenceApi(page: Page) {
  const family = { ...originalFamily };
  const day = testTime.toISOString().slice(0, 10);
  const period = { id: 'comparison-week', status: 'active', startDate: day, endDate: '2026-12-06' };
  const completions = originalCompletions(day, period.id, testTime.toISOString());
  const redemptions: Redemption[] = [];
  // The original UI consumes collection invalidations from its EventSource connection.
  await page.addInitScript(() => {
    class FixtureEvents extends EventTarget {
      static CLOSED = 2;
      readyState = 1;
      constructor() {
        super();
        window.addEventListener('fixture-invalidate', e => this.dispatchEvent(new MessageEvent('message', {
          data: JSON.stringify({ type: 'invalidate', collection: (e as CustomEvent<string>).detail }),
        })));
      }
    }
    Object.defineProperty(window, 'EventSource', { value: FixtureEvents });
  });
  await page.route('http://127.0.0.1:5193/api/**', async route => {
    const path = new URL(route.request().url()).pathname.slice('/api'.length);
    if (route.request().method() === 'GET') {
      const data: Record<string, unknown> = {
        '/auth/me': { userId: 'child-preview', familyId: family.id }, '/family': family,
        '/tasks': originalTasks, '/rewards': originalRewards, '/redemptions': redemptions,
        '/periods': [period], '/periods/active': period, [`/completions/${period.id}`]: completions,
        '/galo/schedule': originalSchedule, '/galo/news-state': { shownIds: [] },
      };
      if (!(path in data)) throw Error(`Unexpected original API read ${path}`);
      return route.fulfill({ json: data[path] });
    }
    if (path === '/v1/tasks/brincar/complete') {
      const task = originalTasks.find(t => t.id === 'brincar')!;
      const completion = { taskId: task.id!, taskName: task.name, taskStarValue: task.starValue, date: day,
        localDate: day, id: 'completed-in-test', completedAt: testTime.toISOString(), status: 'pending' as const };
      completions.push(completion);
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('fixture-invalidate', { detail: 'completions' })));
      return route.fulfill({ json: { completion } });
    }
    if (path === '/galo/news-state') return route.fulfill({ json: {} });
    if (path === '/v1/rewards/videogame/redeem') {
      const reward = originalRewards.find(r => r.id === 'videogame')!;
      const redemption = { rewardId: reward.id!, rewardName: reward.name, starCost: reward.starCost,
        redeemedAt: testTime.toISOString(), status: 'pending' as const };
      redemptions.push(redemption);
      family.starBalance -= reward.starCost;
      await page.evaluate(() => {
        for (const detail of ['family', 'redemptions']) window.dispatchEvent(new CustomEvent('fixture-invalidate', { detail }));
      });
      return route.fulfill({ json: { redemption } });
    }
    throw Error(`Unexpected original API write ${path}`);
  });
}
