import type { GaloNewsItem } from '../types';

export function pickNextNews(news: GaloNewsItem[], shownIds: string[], includeArchived = false): GaloNewsItem | null {
  if (!news || news.length === 0) return null;

  const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const candidates = includeArchived ? news : news.filter((n) => n.publishedAt >= threeDaysAgo);
  if (candidates.length === 0) return null;

  // Prefer unshown
  const unshown = candidates.filter((n) => !shownIds.includes(n.id));
  if (unshown.length > 0) {
    return unshown[Math.floor(Math.random() * unshown.length)];
  }

  // All shown: pick the oldest shown eligible article.
  for (const id of shownIds) {
    const found = candidates.find((n) => n.id === id);
    if (found) return found;
  }

  return candidates[0];
}
