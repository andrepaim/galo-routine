import { hasSchedule } from './schedule';

export interface Story {
  title: string;
  summary: string;
  published: number;
}
export interface TeamNews {
  team: string;
  stories: Story[];
  updated: number;
}
export const newsKey = 'rotina-de-craque.news';
const day = 86400000;

// Extra screening for a child-facing preview. Parents can disable the feed entirely.
const unsuitable = /\b(apostas?|apostador\w*|bets?|betano|bet365|odds|cassino|poker|assedi\w*|abus\w*|estupr\w*|sexu\w*|violenc\w*|agress\w*|homicid\w*|assassin\w*|suicid\w*|morte\w*|morre\w*|tiroteio\w*|drogas?)\b/;
function safeText(text: string) {
  return !/[<>\p{Cc}\p{Cf}]|https?:|www\./iu.test(text)
    && !unsuitable.test(text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());
}

export function recentStories(stories: Story[], now: number) {
  const seen = new Set<string>();
  return stories.filter(item => typeof item?.title === 'string' && item.title.trim() && item.title.length <= 220
      && typeof item.summary === 'string' && item.summary.length <= 320 && safeText(item.title + ' ' + item.summary)
      && Number.isFinite(item.published) && item.published <= now + 300000 && now - item.published <= 3 * day)
    .sort((a, b) => b.published - a.published)
    .filter(({ title }) => {
      const key = title.toLocaleLowerCase('pt-BR');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 8);
}

function text(node: Element | null) {
  return node?.textContent?.replace(/\s+/gu, ' ').trim() ?? '';
}

// Read only RSS text fields. Never render HTML descriptions, article links or enclosures.
export function parseNews(team: string, rss: unknown, now = Date.now()): Story[] {
  if (!hasSchedule(team) || typeof rss !== 'string' || rss.length > 1500000 || /<!DOCTYPE|<!ENTITY/i.test(rss)) {
    throw Error('Feed inválido');
  }
  const xml = new DOMParser().parseFromString(rss, 'application/xml');
  const channel = xml.querySelector('rss > channel');
  const slug = team === 'atletico' ? 'atletico-mg' : team;
  if (!channel || xml.querySelector('parsererror') ||
      text(channel.querySelector(':scope > link')) !== 'https://ge.globo.com/futebol/times/' + slug + '/') {
    throw Error('Canal incompatível');
  }
  const items = Array.from(channel.querySelectorAll(':scope > item')).map(item => ({
    title: text(item.querySelector('title')),
    summary: text(item.getElementsByTagNameNS('http://www.w3.org/2005/Atom', 'subtitle').item(0)),
    published: Date.parse(text(item.querySelector('pubDate'))),
  }));
  if (!items.some(item => item.title && Number.isFinite(item.published))) throw Error('Feed indisponível');
  return recentStories(items, now);
}

export function cachedNews(team: string): TeamNews {
  try {
    const value = JSON.parse(localStorage.getItem(newsKey) || 'null');
    if (value?.team === team && Number.isFinite(value.updated) && Array.isArray(value.stories)) {
      return { team, updated: value.updated, stories: recentStories(value.stories, Date.now()) };
    }
  } catch { /* A malformed news cache does not affect the routine. */ }
  return { team, stories: [], updated: 0 };
}
