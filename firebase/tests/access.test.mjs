import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  Timestamp, collection, collectionGroup, deleteDoc, doc, getDocFromServer, getDocsFromServer,
  setDoc, setLogLevel, updateDoc, where, query,
} from 'firebase/firestore';

const projectId = 'demo-galo-spark';
const tasks = [
  { id: 'bag', name: 'Arrumar a mochila', starValue: 2, status: 'done' },
  { id: 'read', name: 'Ler por 15 minutos', starValue: 3 },
];
const snapshotA = { childName: 'Galo Mirim', starBalance: 18, tasks };
const snapshotB = { childName: 'Pinto de Ouro', starBalance: 6, tasks: [] };
const verifiedGoogle = { email_verified: true, firebase: { sign_in_provider: 'google.com' } };

let environment;

function client(uid, claims = verifiedGoogle) {
  return environment.authenticatedContext(uid, claims).firestore();
}

function read(firestore, path) {
  return getDocFromServer(doc(firestore, path));
}

function putFixture(path, data) {
  return environment.withSecurityRulesDisabled((context) => setDoc(doc(context.firestore(), path), data));
}

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Run npm run test:emulator');
  setLogLevel('silent');
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});

beforeEach(async () => {
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const firestore = context.firestore();
    const documents = {
      'memberships/alice': { active: true, familyId: 'family-a' },
      'memberships/bob': { active: true, familyId: 'family-b' },
      'memberships/revoked': { active: false, familyId: 'family-a' },
      'families/family-a': { privateLabel: 'Private family metadata' },
      'families/family-a/views/today': snapshotA,
      'families/family-b/views/today': snapshotB,
      'families/family-a/views/parent': { reviewQueue: [1] },
      'families/family-a/views/today/private/child': { privateName: 'Private child metadata' },
      'families/family-a/proofs/first': { note: 'Private proof' },
      'families/family-a/pins/parent': { verifier: 'Private verifier' },
      'families/family-a/ledger/first': { amount: 2 },
    };
    await Promise.all(Object.entries(documents).map(([path, data]) => setDoc(doc(firestore, path), data)));
  });
});

after(async () => {
  await environment?.cleanup();
});

test('active Google members can read their membership and only their own snapshot', async () => {
  const alice = client('alice');
  const bob = client('bob');
  assert.deepEqual((await assertSucceeds(read(alice, 'memberships/alice'))).data(), {
    active: true, familyId: 'family-a',
  });
  assert.deepEqual((await assertSucceeds(read(alice, 'families/family-a/views/today'))).data(), snapshotA);
  assert.deepEqual((await assertSucceeds(read(bob, 'families/family-b/views/today'))).data(), snapshotB);
  await assertFails(read(alice, 'memberships/bob'));
  await assertFails(read(bob, 'memberships/alice'));
  await assertFails(read(alice, 'families/family-b/views/today'));
  await assertFails(read(bob, 'families/family-a/views/today'));
});

test('missing membership or snapshot and inactive membership are distinguishable', async () => {
  const outsider = client('outsider');
  const revoked = client('revoked');
  assert.equal((await assertSucceeds(read(outsider, 'memberships/outsider'))).exists(), false);
  await assertFails(read(outsider, 'families/family-a/views/today'));
  assert.equal((await assertSucceeds(read(revoked, 'memberships/revoked'))).data().active, false);
  await assertFails(read(revoked, 'families/family-a/views/today'));

  await putFixture('memberships/empty', { active: true, familyId: 'empty' });
  assert.equal((await assertSucceeds(read(client('empty'), 'families/empty/views/today'))).exists(), false);
});

test('an existing membership grants nothing to signed-out, unverified or non-Google sessions', async () => {
  const denied = [
    environment.unauthenticatedContext().firestore(),
    client('alice', { email_verified: false, firebase: { sign_in_provider: 'google.com' } }),
    client('alice', { firebase: { sign_in_provider: 'google.com' } }),
    client('alice', { email_verified: true, firebase: { sign_in_provider: 'password' } }),
    client('alice', { email_verified: true, firebase: { sign_in_provider: 'anonymous' } }),
  ];
  await Promise.all(denied.flatMap((firestore) => [
    assertFails(read(firestore, 'memberships/alice')),
    assertFails(read(firestore, 'families/family-a/views/today')),
  ]));
});

test('client lists, parent records and child document descendants are denied', async () => {
  const alice = client('alice');
  const privatePaths = [
    'families/family-a', 'families/family-a/views/parent', 'families/family-a/proofs/first',
    'families/family-a/views/today/private/child', 'families/family-a/pins/parent', 'families/family-a/ledger/first',
  ];
  await Promise.all(privatePaths.map((path) => assertFails(read(alice, path))));
  await assertFails(getDocsFromServer(collection(alice, 'memberships')));
  await assertFails(getDocsFromServer(query(collection(alice, 'memberships'), where('familyId', '==', 'family-a'))));
  await assertFails(getDocsFromServer(collection(alice, 'families')));
  await assertFails(getDocsFromServer(collection(alice, 'families/family-a/views')));
  await assertFails(getDocsFromServer(collectionGroup(alice, 'views')));
});

test('all client writes are denied, including self-enrollment and updates to own docs', async () => {
  const outsider = client('outsider');
  const alice = client('alice');
  await assertFails(setDoc(doc(outsider, 'memberships/outsider'), { active: true, familyId: 'family-a' }));
  await assertFails(setDoc(doc(alice, 'families/family-a/views/tomorrow'), snapshotA));
  await assertFails(updateDoc(doc(alice, 'memberships/alice'), { familyId: 'family-b' }));
  await assertFails(updateDoc(doc(alice, 'families/family-a/views/today'), { starBalance: 999 }));
  await assertFails(deleteDoc(doc(alice, 'memberships/alice')));
  await assertFails(deleteDoc(doc(alice, 'families/family-a/views/today')));
  await assertFails(setDoc(doc(alice, 'families/family-a/proofs/new'), { note: 'Client write' }));
});

test('membership with a malformed or private field denies all client access', async () => {
  await putFixture('memberships/alice', { active: true, familyId: 'family-a', parentRole: 'owner' });
  const alice = client('alice');
  await assertFails(read(alice, 'memberships/alice'));
  await assertFails(read(alice, 'families/family-a/views/today'));
  await putFixture('memberships/alice', { active: 'true', familyId: 'family-a' });
  await assertFails(read(alice, 'memberships/alice'));
  await assertFails(read(alice, 'families/family-a/views/today'));
});

test('snapshot rules check nested task fields and cap disclosure across the whole list', async () => {
  const alice = client('alice');
  const path = 'families/family-a/views/today';
  const fullList = Array.from({ length: 12 }, (_, index) => ({ ...tasks[0], id: `task-${index}` }));
  await putFixture(path, { ...snapshotA, tasks: fullList, updatedAt: Timestamp.fromMillis(0) });
  assert.equal((await assertSucceeds(read(alice, path))).data().tasks.length, 12);

  const invalidSnapshots = [
    { ...snapshotA, email: 'private@example.test' },
    { ...snapshotA, childName: 'A'.repeat(81) },
    { ...snapshotA, starBalance: -1 },
    { ...snapshotA, updatedAt: '2026-12-11' },
    { ...snapshotA, tasks: [...fullList, tasks[0]] },
    { ...snapshotA, tasks: [...fullList.slice(0, 11), { ...fullList[11], proofNote: 'Private' }] },
    { ...snapshotA, tasks: [{ ...tasks[0], starValue: 1.5 }] },
    { ...snapshotA, tasks: [{ ...tasks[0], status: 'approved' }] },
    { ...snapshotA, tasks: [{ ...tasks[0], name: 'A'.repeat(121) }] },
    { ...snapshotA, tasks: ['raw string'] },
  ];
  for (const snapshot of invalidSnapshots) {
    await putFixture(path, snapshot);
    await assertFails(read(alice, path));
  }
});

test('revocation and family changes take effect on the next server read', async () => {
  const alice = client('alice');
  const path = 'families/family-a/views/today';
  await assertSucceeds(read(alice, path));
  await putFixture('memberships/alice', { active: false, familyId: 'family-a' });
  await assertFails(read(alice, path));
  await putFixture('memberships/alice', { active: true, familyId: 'family-b' });
  await assertFails(read(alice, path));
  await assertSucceeds(read(alice, 'families/family-b/views/today'));
});
