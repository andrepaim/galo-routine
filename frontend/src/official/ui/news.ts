import type { GaloNewsItem } from '../../lib/types';
import type { OfficialNewsHistory } from '../contract';

export function recentlyShownArticles(pending: Map<string, string | undefined>, history?: OfficialNewsHistory) {
  // Once the server confirms a view, use the household's shared order for it.
  for (const [id, previous] of pending) {
    const confirmed = history?.seenAt?.[id];
    if (typeof confirmed === 'string' && confirmed !== previous) pending.delete(id);
  }
  return [...new Set([...Array.from(pending.keys()).reverse(), ...(history?.items ?? [])])];
}

export function pickHeadline(items: GaloNewsItem[], shown: string[]) {
  const firstUnseen = items.find(item => !shown.includes(item.id));
  if (firstUnseen) return { id: firstUnseen.id, alreadyRead: false };

  const leastRecent = shown.filter(id => items.some(item => item.id === id)).at(-1);
  return leastRecent ? { id: leastRecent, alreadyRead: true } : undefined;
}

export function newsDate(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

/** The summary is hidden when it only repeats the title, or is too short to add anything. */
export function newsSummary(news: GaloNewsItem) {
  const summary = news.summary;
  if (!summary || summary.trim().toLowerCase() === news.title.trim().toLowerCase() || summary.length <= 20) return undefined;
  return summary;
}
