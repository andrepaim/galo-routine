import { isDeepStrictEqual, parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { demoFamilyId, demoKind, requireDemoTester } from './enroll-demo.mjs';
import { validateDemoTarget } from './demo-target.mjs';
import { fetchGaloNews } from '../scripts/galo-matches.mjs';

const rewards = [
  { id: 'videogame', name: '30 min de videogame', emoji: '🎮', description: '', starCost: 10 },
  { id: 'filme', name: 'Filme à noite', emoji: '🎬', description: '', starCost: 15 },
  { id: 'sorvete', name: 'Sorvete', emoji: '🍦', description: '', starCost: 8 },
];
const taskDetails = [
  { id: 'mochila', emoji: '🎒', startTime: '07:00' },
  { id: 'leitura', emoji: '📖', startTime: '17:00' },
  { id: 'brinquedos', emoji: '🧸', startTime: '18:00' },
];

function publishedStory(item) {
  if (!item || typeof item.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(item.id) ||
      typeof item.title !== 'string' || !item.title.trim() || typeof item.source !== 'string' ||
      !item.source.trim() || !Number.isFinite(Date.parse(item.publishedAt))) return null;
  const url = URL.canParse(item.url) ? new URL(item.url) : null;
  if (url?.protocol !== 'https:' || url.username || url.password || item.url.length > 2048) return null;
  return {
    id: item.id, title: item.title.trim().slice(0, 220), source: item.source.trim().slice(0, 90),
    summary: typeof item.summary === 'string' ? item.summary.slice(0, 280) : '',
    publishedAt: new Date(item.publishedAt).toISOString(), url: url.href,
  };
}

export async function refreshClubNews(db, fetchNews = fetchGaloNews) {
  const fresh = (await fetchNews()).map(publishedStory).filter(Boolean);
  const feed = db.doc('clubFeed/current');
  return db.runTransaction(async tx => {
    const current = (await tx.get(feed)).data()?.items ?? [];
    if (!fresh.length) {
      if (!current.length) throw Error('No sourced club news is available.');
      return 'Retained previous headlines.';
    }
    const byId = new Map();
    for (const item of [...fresh, ...current]) {
      const clean = publishedStory(item);
      if (clean && !byId.has(clean.id)) byId.set(clean.id, clean);
    }
    const items = [...byId.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 30);
    if (!isDeepStrictEqual(items, current)) tx.set(feed, { items, updatedAt: FieldValue.serverTimestamp() });
    return 'Verified ' + items.length + ' sourced club headlines.';
  });
}

// This operator command never changes an established household's catalog or queue.
export async function publishDemoExtras(app, uid, db = getFirestore(app)) {
  validateDemoTarget(app.options.projectId, uid);
  await requireDemoTester(app, uid);
  const id = demoFamilyId(uid);
  const family = db.doc('families/' + id);
  const documents = [
    [family.collection('views').doc('taskDetails'), { items: taskDetails }],
    [family.collection('views').doc('rewards'), { items: rewards }],
    ...rewards.map(r => [family.collection('rewardOffers').doc(r.id), { starCost: r.starCost }]),
  ];
  await db.runTransaction(async tx => {
    const [metadata, membership, ...previous] = await tx.getAll(family, db.doc('memberships/' + uid), ...documents.map(([ref]) => ref));
    if (metadata.get('kind') !== demoKind || metadata.get('ownerUid') !== uid ||
        membership.get('active') !== true || membership.get('familyId') !== id) throw Error('Expected an enrolled synthetic household.');
    documents.forEach(([ref, value], i) => {
      if (!previous[i].exists) tx.create(ref, value);
      else if (!isDeepStrictEqual(previous[i].data(), value)) throw Error('Existing demo content differs. Verify it before updating.');
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: { project, uid } } = parseArgs({ options: { project: { type: 'string' }, uid: { type: 'string' } } });
  validateDemoTarget(project, uid);
  const app = initializeApp({projectId: project});
  try {
    await publishDemoExtras(app, uid);
    console.log(await refreshClubNews(getFirestore(app)));
  } finally { await deleteApp(app); }
}
