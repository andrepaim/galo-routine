'use strict';

const db = require('./db');
const { broadcast } = require('./sse');

db.exec('CREATE TABLE IF NOT EXISTS club_feed (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)');

function readData(row) {
  if (!row) return null;
  try { return JSON.parse(row.data); } catch { return null; }
}

function sharedSchedule() {
  return readData(db.prepare('SELECT data FROM club_feed WHERE id = 1').get());
}

function getGaloSchedule(familyId) {
  const shared = sharedSchedule();
  const legacy = readData(db.prepare('SELECT data FROM galo_schedule WHERE family_id = ?').get(familyId));
  if (!shared) return legacy;
  if (!legacy) return shared;
  return { ...shared, news: shared.news.length ? shared.news : legacy.news || [] };
}

async function refreshGaloFeed() {
  const { fetchSchedule, buildSuggestedRewards } = await import('../../scripts/galo-matches.mjs');
  const fresh = await fetchSchedule();
  const old = sharedSchedule();
  if (!fresh.news.length && !fresh.matches.length) throw new Error('Club feeds unavailable');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const matches = fresh.matches.length ? fresh.matches : (old?.matches || []).filter(m => m.date >= today);
  const byId = new Map();
  for (const item of [...fresh.news, ...(old?.news || [])]) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }
  const data = {
    lastUpdated: fresh.lastUpdated, matches, suggestedRewards: buildSuggestedRewards(matches),
    news: [...byId.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 60),
  };
  db.prepare('INSERT INTO club_feed (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data')
    .run(JSON.stringify(data));
  for (const { id } of db.prepare('SELECT id FROM families').all()) broadcast('galoSchedule', id);
  return data;
}

function startFeedUpdates() {
  if (process.env.NODE_ENV === 'test' || process.env.GALO_FEED_ENABLED === 'false') return;
  let running = false;
  async function update() {
    const last = sharedSchedule();
    if (running || (last?.news?.length && Date.now() - Date.parse(last.lastUpdated) < 6 * 3600000)) return;
    running = true;
    try { await refreshGaloFeed(); } catch (error) { console.warn('[galo-feed]', error.message); }
    finally { running = false; }
  }
  void update();
  setInterval(update, 30 * 60000).unref();
}

module.exports = { getGaloSchedule, refreshGaloFeed, startFeedUpdates };
