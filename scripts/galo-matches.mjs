/**
 * scripts/galo-matches.mjs
 * Fetch Atlético Mineiro fixtures from the ESPN API (no key needed) and club headlines from RSS.
 * The Firebase publishers in firebase/ import these readers.
 */

import { createHash } from 'node:crypto';

const ESPN_ATLETICO_ID = '7632';
const ESPN_LEAGUES = ['bra.1', 'conmebol.libertadores', 'conmebol.sudamericana'];
const BRT_OFFSET_MS = -3 * 60 * 60 * 1000;

async function readSource(url, format) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return format === 'json' ? response.json() : response.text();
}

// ── Date helpers ──────────────────────────────────────────────────────────────

function toBRT(isoStr) {
  const d = new Date(new Date(isoStr).getTime() + BRT_OFFSET_MS);
  return {
    date:    d.toISOString().slice(0, 10),
    time:    d.toISOString().slice(11, 16),
    weekday: d.getUTCDay(), // 0=Sun 1=Mon … 6=Sat
    weekdayPT: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d.getUTCDay()],
  };
}

function todayBRT() {
  return new Date(Date.now() + BRT_OFFSET_MS).toISOString().slice(0, 10);
}

export function parseNews(xml, defaultSource, now = new Date()) {
  const threeDaysAgo = new Date(now.getTime() - 3 * 86400000);
  const items = [];
  const itemBlocks = xml.match(/<item>([\s\S]*?)<\/item>/g) || [];

  for (const block of itemBlocks) {
    const getTag = (tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`));
      return m ? m[1].trim() : '';
    };

    const rawTitle = getTag('title')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/, '$1')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
      .replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const link = getTag('link').replace(/&amp;/g, '&');
    if (!/^https?:\/\//i.test(link)) continue;
    const pubDateRaw = getTag('pubDate');
    const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/);
    const source = sourceMatch ? sourceMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/, '$1').trim() : defaultSource;

    // Helper: strip source name suffix appended by Google News (" - SOURCE" or " SOURCE")
    const stripSourceSuffix = (text) => {
      if (!source || source === 'Google News') return text;
      const escaped = source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return text
        .replace(new RegExp(`\\s*-\\s*${escaped}\\s*$`, 'i'), '')
        .replace(new RegExp(`\\s+${escaped}\\s*$`, 'i'), '')
        .trim();
    };

    const title = stripSourceSuffix(rawTitle);

    const description = stripSourceSuffix(
      getTag('description')
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/, '$1')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    );

    if (!title || !link) continue;

    const date = new Date(pubDateRaw);
    if (!Number.isFinite(date.getTime()) || date < threeDaysAgo) continue;
    const publishedAt = date.toISOString();

    const id = createHash('sha256').update(link).digest('hex').slice(0, 16);
    // A Google RSS excerpt often contains only the headline and its publisher.
    const summary = title.localeCompare(description, 'pt-BR', { sensitivity: 'base', ignorePunctuation: true }) === 0
      ? '' : description;
    items.push({ id, title, summary, url: link, source, publishedAt });
  }

  return items;
}

export async function fetchGaloNews() {
  for (const [name, url] of [
    ['Google News', 'https://news.google.com/rss/search?q=Atl%C3%A9tico+Mineiro&hl=pt-BR&gl=BR&ceid=BR:pt-BR'],
    ['Atlético Mineiro', 'https://atletico.com.br/feed/'],
  ]) {
    try {
      const items = parseNews(await readSource(url, 'text'), name);
      if (items.length) return items;
    } catch (error) {
      console.warn(`[galo-feed] ${name}: ${error.message}`);
    }
  }
  return [];
}

// ── ESPN fetch ────────────────────────────────────────────────────────────────

export async function fetchMatches() {
  const matches = [];

  for (const league of ESPN_LEAGUES) {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/teams/${ESPN_ATLETICO_ID}/schedule?fixture=true`;
    try {
      const d = await readSource(url, 'json');
      for (const e of (d.events || [])) {
        const comp = e.competitions?.[0];
        if (!comp) continue;
        const competitors = comp.competitors || [];
        const teamIds = competitors.map(c => c.team?.id);
        if (!teamIds.includes(ESPN_ATLETICO_ID)) continue;

        const home = competitors.find(c => c.homeAway === 'home');
        const away = competitors.find(c => c.homeAway === 'away');
        const brt  = toBRT(e.date);

        if (brt.date < todayBRT()) continue; // skip past matches

        matches.push({
          date:       brt.date,
          timeBRT:    brt.time,
          weekday:    brt.weekday,
          weekdayPT:  brt.weekdayPT,
          home:       home?.team?.displayName || '?',
          away:       away?.team?.displayName || '?',
          isGaloHome: home?.team?.id === ESPN_ATLETICO_ID,
          venue:      comp.venue?.fullName || '',
          competition: league === 'bra.1' ? 'Brasileirão' :
                       league === 'conmebol.libertadores' ? 'Libertadores' : 'Sul-Americana',
        });
      }
    } catch (err) {
      console.warn(`ESPN ${league} error: ${err.message}`);
    }
  }

  matches.sort((a, b) => a.date.localeCompare(b.date) || a.timeBRT.localeCompare(b.timeBRT));
  return matches;
}
