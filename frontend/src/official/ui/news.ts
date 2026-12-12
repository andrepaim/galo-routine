import type { GaloNewsItem } from '../../lib/types';

export function newsDate(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

/** The summary is hidden when it only repeats the title, or is too short to add anything. */
export function newsSummary(news: GaloNewsItem) {
  const summary = news.summary;
  if (!summary || summary.trim().toLowerCase() === news.title.trim().toLowerCase() || summary.length <= 20) return undefined;
  return summary;
}
