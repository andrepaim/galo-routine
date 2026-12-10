'use strict';

const db = require('../db');
const { broadcast } = require('../sse');
const { fail } = require('./errors');

function getShownIds(familyId) {
  const row = db.prepare('SELECT shown_ids FROM galo_news_state WHERE family_id = ?').get(familyId);
  try {
    const ids = JSON.parse(row?.shown_ids || '[]');
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

const merge = db.transaction((familyId, values) => {
  if (!Array.isArray(values) || values.length > 250 || values.some(id =>
    typeof id !== 'string' || !id.trim() || id.length > 300)) {
    fail(400, 'INVALID_NEWS_IDS', 'Supply valid news IDs.');
  }
  const previous = getShownIds(familyId);
  const shownIds = [...new Set([...previous, ...values])].slice(-250);
  if (shownIds.length !== previous.length || shownIds.some((id, index) => id !== previous[index])) {
    db.prepare(`
      INSERT INTO galo_news_state (family_id, shown_ids) VALUES (?, ?)
      ON CONFLICT(family_id) DO UPDATE SET shown_ids = excluded.shown_ids
    `).run(familyId, JSON.stringify(shownIds));
  }
  return shownIds;
});

function mergeShownIds(familyId, values) {
  const shownIds = merge.immediate(familyId, values);
  broadcast('galoNewsState', familyId);
  return shownIds;
}

module.exports = { getShownIds, mergeShownIds };
