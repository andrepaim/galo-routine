import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { parseNews } from './galo-matches.mjs';

function story(title, date, url) {
  return `<item><title>${title}</title><pubDate>${date}</pubDate><link>${url}</link><source>Jornal</source></item>`;
}

test('headlines keep a stable identity, source and publication date, even when another entry is malformed', () => {
  const now = new Date('2026-12-10T20:00:00Z');
  const valid = story('Hoje no Galo - Jornal', now.toUTCString(), 'https://example.org/stories/one')
    .replace('</item>', '<description>Hoje no Galo — Jornal</description></item>');
  const xml = story('Data inválida', 'n/a', 'https://example.org/stories/two') + valid +
    story('Antiga', '01 Jan 2024 00:00:00 GMT', 'https://example.org/stories/three');
  const [item] = parseNews(xml, 'Fonte', now);
  assert.equal(parseNews(xml, 'Fonte', now).length, 1);
  assert.equal(item.source, 'Jornal');
  assert.equal(item.title, 'Hoje no Galo');
  assert.equal(item.summary, '');
  assert.equal(item.publishedAt, now.toISOString());
  assert.equal(item.id, parseNews(valid, 'Fonte', now)[0].id);
});

test('an RSS outage preserves the last saved headline across server restarts', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'galo-feed-test-'));
  process.env.DB_PATH = join(dir, 'test.db');
  const { default: db } = await import('../backend/src/db.js');
  const { default: feed } = await import('../backend/src/galo-feed.js');
  t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  const rss = story('Manchete de teste', new Date().toUTCString(), 'https://example.org/a');
  let up = true;
  t.mock.method(globalThis, 'fetch', async url => {
    if (String(url).includes('espn.com')) return Response.json({ events: [] });
    return new Response(up ? rss : '', {status: up ? 200 : 503});
  });
  const first = await feed.refreshGaloFeed();
  assert.equal(first.news[0].title, 'Manchete de teste');
  up = false;
  await assert.rejects(feed.refreshGaloFeed(), /unavailable/);
  const Sqlite = createRequire(new URL('../backend/package.json', import.meta.url))('better-sqlite3');
  const reopened = new Sqlite(process.env.DB_PATH, {readonly:true});
  try { assert.deepEqual(JSON.parse(reopened.prepare('SELECT data FROM club_feed').get().data), first); }
  finally { reopened.close(); }
});
