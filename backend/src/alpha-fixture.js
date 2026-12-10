'use strict';

// Use a new temp database every time. All accounts and records are fictitious.
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const express = require('express');

const tempDirectory = mkdtempSync(path.join(tmpdir(), 'galo-alpha-'));
process.env.DB_PATH = path.join(tempDirectory, 'family.sqlite');
process.env.SESSION_SECRET = randomBytes(32).toString('hex');

const app = require('./app');
const db = require('./db');
const { createToken, COOKIE } = require('./middleware/auth');
const { hashPin, makePairing } = require('./services/access');
const { refreshGaloFeed } = require('./galo-feed');
const fixture = express();
const familyId = 'familia-demo';
const userId = 'responsavel-demo';
const now = new Date().toISOString();

db.prepare(`
  INSERT INTO families (id, parent_name, child_name, child_pin, parent_pin_hash, star_balance, lifetime_stars_earned)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`).run(familyId, 'Responsável', 'Bia', hashPin('1234'), hashPin('2468'), 12, 12);
db.prepare(`
  INSERT INTO users (id, google_id, email, name, created_at, family_id) VALUES (?, ?, ?, ?, ?, ?)
`).run(userId, 'fixture-google', 'demo@example.test', 'Responsável', now, familyId);
db.prepare(`
  INSERT INTO star_ledger (id, family_id, kind, reference_id, amount, balance_after, created_at)
  VALUES ('fixture-opening', ?, 'opening_balance', ?, 12, 12, ?)
`).run(familyId, familyId, now);

const addTask = db.prepare(`
  INSERT INTO tasks (id, family_id, name, description, star_value, icon, recurrence, start_time, end_time)
  VALUES (?, ?, ?, ?, ?, ?, '{"type":"daily"}', ?, ?)
`);
addTask.run('organizar-mochila', familyId, 'Organizar a mochila', 'Conferir o material para amanhã', 3, '🎒', '07:00', '19:00');
addTask.run('praticar-leitura', familyId, 'Praticar leitura', 'Ler por 15 minutos', 2, '📖', null, null);
addTask.run('arrumar-quarto', familyId, 'Arrumar o quarto', '', 2, '🧹', '18:00', '20:00');

const addReward = db.prepare(`
  INSERT INTO rewards (id, family_id, name, description, star_cost, icon, availability, quantity)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);
addReward.run('escolher-filme', familyId, 'Escolher o próximo filme', 'Uma sessão de cinema em família', 8, '🍿', 'limited', 1);
addReward.run('tempo-jogo', familyId, '30 min de videogame', '', 5, '🎮', 'unlimited', null);

db.prepare('INSERT INTO galo_schedule (family_id, data) VALUES (?, ?)').run(familyId, JSON.stringify({
  lastUpdated: now,
  news: [{
    id: 'news-demo-1', source: 'Notícia de demonstração', title: 'Demonstração: Galo apresenta a agenda de treinos',
    url: 'https://example.test/galo', publishedAt: now,
  }],
  matches: [],
}));

fixture.get('/__fixture/login', (req, res) => {
  res.cookie(COOKIE, createToken({ userId, oauthAt: Date.now() }), { httpOnly: true, sameSite: 'lax', path: '/' });
  res.redirect('/');
});
fixture.use(app);

const dist = path.resolve(__dirname, '../../frontend/dist');
fixture.use(express.static(dist));
fixture.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
const port = Number(process.env.ALPHA_FIXTURE_PORT || 3203);
const server = fixture.listen(port, '127.0.0.1', () => {
  const child = makePairing(familyId, 'child');
  const parent = makePairing(familyId, 'parent');
  console.log(`Disposable fixture http://127.0.0.1:${port}/__fixture/login`);
  console.log(`Child pairing code: ${child.code}; parent pairing code: ${parent.code}. Codes expire after five minutes.`);
  console.log('Parent PIN: 2468. Child PIN: 1234.');
  if (process.argv.includes('--live-news')) {
    refreshGaloFeed().then(
      schedule => console.log(`Live Galo feed cached: ${schedule.news.length} articles and ${schedule.matches.length} fixtures.`),
      error => console.warn('[fixture] Live feed unavailable. Using the labeled demonstration article.', error.message),
    );
  }
});

function cleanup() {
  db.close();
  rmSync(tempDirectory, { recursive: true, force: true });
}
process.on('exit', cleanup);
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close();
    process.exit();
  });
}
