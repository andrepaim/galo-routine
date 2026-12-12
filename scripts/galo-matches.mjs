#!/usr/bin/env node
/**
 * scripts/galo-matches.mjs
 * Daily cron: fetch Atlético Mineiro fixtures via ESPN API (no key needed),
 * classify them, build suggested rewards, and write to the local REST API.
 */

import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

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

function daysBetween(dateStr) {
  const ms = new Date(dateStr).getTime() - new Date(todayBRT()).getTime();
  return Math.round(ms / 86400000);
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

// ── Build suggested rewards ────────────────────────────────────────────────────

const STATIC_REWARDS = [
  { type: 'shirt',     name: '👕 Camisa do Galo',         icon: '👕', starCost: 80 },
  { type: 'fifa',      name: '🎮 2h de FIFA',              icon: '🎮', starCost: 15 },
  { type: 'videogame', name: '🕹️ 1h de videogame livre',  icon: '🕹️', starCost: 10 },
];

function buildSuggestedRewards(matches) {
  const suggested = [...STATIC_REWARDS];

  // Next home match (at Arena MRV)
  const nextHome = matches.find(m => m.isGaloHome);
  if (nextHome) {
    const days = daysBetween(nextHome.date);
    const dateFmt = nextHome.date.slice(8, 10) + '/' + nextHome.date.slice(5, 7);
    const opponent = nextHome.away;
    suggested.unshift({
      type:       'home_game',
      name:       `🏟️ Ir ao jogo: Galo x ${opponent} (${dateFmt})`,
      icon:       '🏟️',
      starCost:   100,
      expiresAt:  nextHome.date,
      matchDate:  nextHome.date,
      matchTime:  nextHome.timeBRT,
      competition: nextHome.competition,
      daysAway:   days,
    });
  }

  // Next late weekday game (Mon–Fri, kickoff >= 19:00 BRT)
  const nextLate = matches.find(m => m.weekday >= 1 && m.weekday <= 5 && parseInt(m.timeBRT) >= 19);
  if (nextLate) {
    const opponent = nextLate.isGaloHome ? nextLate.away : nextLate.home;
    const label = `${nextLate.weekdayPT} às ${nextLate.timeBRT}`;
    suggested.push({
      type:      'tv_game',
      name:      `📺 Ver Galo de noite: x ${opponent} (${label})`,
      icon:      '📺',
      starCost:  25,
      expiresAt: nextLate.date,
      matchDate: nextLate.date,
      matchTime: nextLate.timeBRT,
    });
  }

  return suggested;
}

export async function fetchSchedule() {
  const [matches, news] = await Promise.all([fetchMatches(), fetchGaloNews()]);
  return { matches: matches.slice(0, 20), news, lastUpdated: new Date().toISOString() };
}

export { buildSuggestedRewards };

async function main() {
  const { refreshGaloFeed } = await import('../backend/src/galo-feed.js').then(m => m.default);
  const data = await refreshGaloFeed();
  console.log(`[galo-feed] Saved ${data.news.length} headlines and ${data.matches.length} fixtures`);
  const game = data.suggestedRewards.find(r => r.type === 'home_game');
  if (game && game.daysAway <= 7 && process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    const response = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text: game.name }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Telegram HTTP ${response.status}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
