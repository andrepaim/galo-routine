function publishedStory(item) {
  if (!item || typeof item.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(item.id) ||
      typeof item.title !== 'string' || !item.title.trim() || typeof item.source !== 'string' ||
      !item.source.trim() || !Number.isFinite(Date.parse(item.publishedAt)) ||
      Date.parse(item.publishedAt) > Date.now() + 5 * 60_000) return null;
  const url = URL.canParse(item.url) ? new URL(item.url) : null;
  if (url?.protocol !== 'https:' || url.username || url.password || item.url.length > 2048) return null;
  return {
    id: item.id, title: item.title.trim().slice(0, 220), source: item.source.trim().slice(0, 90),
    summary: typeof item.summary === 'string' ? item.summary.slice(0, 280) : '',
    publishedAt: new Date(item.publishedAt).toISOString(), url: url.href,
  };
}

// Keep the last successful edition if the sources fail. A new edition may contain
// the same story under different tracking links, so deduplicate the display title too.
export function mergeClubNews(fresh, current) {
  const valid = fresh.map(publishedStory).filter(Boolean);
  if (!valid.length) return null;
  const byId = new Map();
  for (const item of [...valid, ...current.map(publishedStory).filter(Boolean)]) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }
  const titles = new Set();
  return [...byId.values()]
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id))
    .filter(item => {
      const title = item.title.toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ');
      if (titles.has(title)) return false;
      titles.add(title);
      return true;
    })
    .slice(0, 30);
}
