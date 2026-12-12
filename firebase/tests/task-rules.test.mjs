import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteApp, initializeApp } from 'firebase/app';
import { GoogleAuthProvider, connectAuthEmulator, getAuth, signInWithCredential } from 'firebase/auth';
import {
  Bytes, Timestamp, collection, collectionGroup, connectFirestoreEmulator, deleteDoc, doc, getDocFromServer,
  getDocsFromServer, getFirestore, limit, orderBy, query, serverTimestamp, setDoc, setLogLevel, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { routineDayId, routineWeekday } from '../routine-schedule.mjs';

const projectId = 'demo-galo-spark';
const family = 'families/family-a';
const otherFamily = 'families/family-b';
const dayId = '2026-12-11';
const day = `${family}/taskDays/${dayId}`;
const today = `${family}/views/today`;
const guard = `${family}/private/taskApproval`;
const verifiedGoogle = { email_verified: true, firebase: { sign_in_provider: 'google.com' } };
const snapshot = {
  childName: 'Galo Mirim', starBalance: 18,
  tasks: Array.from({ length: 12 }, (_, i) => ({ id: `legacy-${i}`, name: 'Tarefa', starValue: 1 })),
  updatedAt: Timestamp.fromMillis(0),
};

const assignment = (task) => `${day}/tasks/${task}`;
const completion = (task) => `${day}/completions/${task}`;
const receipt = (task, submissionId) => `${assignment(task)}/submissions/${submissionId}`;
const proofPath = (task, submissionId) => `${receipt(task, submissionId)}/private/proof`;
const ledger = (task) => `${family}/taskLedger/${dayId}_${task}`;

let environment;

function client(uid, claims = verifiedGoogle) {
  return environment.authenticatedContext(uid, claims).firestore();
}

function read(database, path) {
  return getDocFromServer(doc(database, path));
}

function fixtures(documents) {
  return environment.withSecurityRulesDisabled((context) => {
    const database = context.firestore();
    const batch = writeBatch(database);
    for (const [path, data] of Object.entries(documents)) batch.set(doc(database, path), data);
    return batch.commit();
  });
}

function windowAt(opensAt, closesAt) {
  return { opensAt: Timestamp.fromMillis(opensAt), closesAt: Timestamp.fromMillis(closesAt) };
}

function submit(database, uid, task, submissionId, overrides = {}) {
  const batch = writeBatch(database);
  batch.set(doc(database, completion(task)), {
    status: 'pending', submittedBy: uid, submissionId, submittedAt: serverTimestamp(), ...overrides,
  });
  batch.set(doc(database, receipt(task, submissionId)), { submittedBy: uid, createdAt: serverTimestamp() });
  return batch.commit();
}

function submitWithProof(database, uid, task, submissionId, proof, { omit, markCompletion = true, markReceipt = true } = {}) {
  const batch = writeBatch(database);
  if (omit !== 'completion') batch.set(doc(database, completion(task)), {
    status: 'pending', submittedBy: uid, submissionId, submittedAt: serverTimestamp(),
    ...(markCompletion ? { hasProof: true } : {}),
  });
  if (omit !== 'receipt') batch.set(doc(database, receipt(task, submissionId)), {
    submittedBy: uid, createdAt: serverTimestamp(), ...(markReceipt ? { hasProof: true } : {}),
  });
  if (omit !== 'proof') batch.set(doc(database, proofPath(task, submissionId)), proof);
  return batch.commit();
}

function review(database, uid, task, status, overrides = {}) {
  return updateDoc(doc(database, completion(task)), { status, reviewedBy: uid, reviewedAt: serverTimestamp(), ...overrides });
}

function addApproval(batch, database, uid, task, submissionId, options = {}) {
  const { stars = 2, balance = 20, omit, ledgerFields, todayFields } = options;
  if (omit !== 'completion') {
    batch.update(doc(database, completion(task)), { status: 'approved', reviewedBy: uid, reviewedAt: serverTimestamp() });
  }
  if (omit !== 'ledger') {
    batch.set(doc(database, ledger(task)), {
      dayId, taskId: task, submissionId, stars, reviewedBy: uid, createdAt: serverTimestamp(), ...ledgerFields,
    });
  }
  if (omit !== 'today') batch.update(doc(database, today), { starBalance: balance, ...todayFields });
  if (omit !== 'guard') batch.set(doc(database, guard), { dayId, taskId: task });
}

function approve(database, uid, task, submissionId, options) {
  const batch = writeBatch(database);
  addApproval(batch, database, uid, task, submissionId, options);
  return batch.commit();
}

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, 'Run npm run test:emulator');
  setLogLevel('silent');
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});

beforeEach(async () => {
  await environment.clearFirestore();
  const now = Date.now();
  await fixtures({
    'memberships/child': { active: true, familyId: 'family-a' },
    'memberships/sibling': { active: true, familyId: 'family-a' },
    'memberships/parent': { active: true, familyId: 'family-a' },
    'memberships/second-parent': { active: true, familyId: 'family-a' },
    'memberships/other': { active: true, familyId: 'family-b' },
    [`${family}/reviewers/parent`]: { active: true },
    [`${family}/reviewers/second-parent`]: { active: true },
    [`${family}/reviewers/other`]: { active: true },
    [today]: snapshot,
    [day]: windowAt(now - 60_000, now + 60_000),
    [assignment('bag')]: { name: 'Arrumar a mochila', starValue: 2 },
    [assignment('read')]: { name: 'Ler', starValue: 2 },
    [assignment('zero')]: { name: 'Tarefa sem estrelas', starValue: 0 },
    [`${otherFamily}/taskDays/${dayId}/tasks/bag`]: { name: 'Outro dia', starValue: 10 },
  });
});

after(async () => {
  await environment?.cleanup();
});

function scheduledAssignment(date) {
  return { name: 'Alongar', emoji: '⭐', startTime: '', starValue: 4, revision: 1,
    weekdays: [routineWeekday(date)], archived: false };
}

function commitScheduled(database, uid, date, task, fields, { omission, updateTemplate, proof } = {}) {
  const path = `${family}/taskDays/${date}`;
  const submissionId = randomUUID();
  const batch = writeBatch(database);
  const marker = proof ? { hasProof: true } : {};
  if (omission !== 'completion') batch.set(doc(database, `${path}/completions/${task}`), {
    status: 'pending', submittedBy: uid, submissionId, submittedAt: serverTimestamp(), ...marker,
  });
  if (omission !== 'snapshot') batch.set(doc(database, `${path}/scheduledSnapshots/${task}`), fields);
  if (omission !== 'receipt') batch.set(doc(database, `${path}/tasks/${task}/submissions/${submissionId}`), {
    submittedBy: uid, createdAt: serverTimestamp(), ...marker,
  });
  if (proof) batch.set(doc(database, `${path}/tasks/${task}/submissions/${submissionId}/private/proof`), proof);
  if (updateTemplate) batch.update(doc(database, `${family}/routineTasks/${task}`), updateTemplate);
  return batch.commit();
}

test('private proof is atomic, immutable, and accessible only by individual authorized reviewer reads', async () => {
  const child = client('child');
  const sibling = client('sibling');
  const parent = client('parent');
  const outsider = client('other');
  const id = randomUUID();
  const note = { note: 'Concluí a tarefa.' };
  const path = proofPath('bag', id);
  await assertFails(setDoc(doc(child, path), note));
  for (const omit of ['receipt', 'completion', 'proof']) {
    await assertFails(submitWithProof(child, 'child', 'bag', id, note, { omit }));
  }
  await assertFails(submitWithProof(child, 'child', 'bag', id, note, { markCompletion: false }));
  await assertFails(submitWithProof(child, 'child', 'bag', id, note, { markReceipt: false }));
  await assertFails(submitWithProof(child, 'sibling', 'bag', id, note));
  assert.equal((await read(child, completion('bag'))).exists(), false);
  assert.equal((await read(child, receipt('bag', id))).exists(), false);
  await assertSucceeds(submitWithProof(child, 'child', 'bag', id, note));
  assert.equal((await read(child, completion('bag'))).get('note'), undefined);
  assert.equal((await read(child, receipt('bag', id))).get('note'), undefined);
  assert.deepEqual((await read(parent, path)).data(), note);
  await assertFails(read(child, path));
  await assertFails(read(sibling, path));
  await assertFails(read(outsider, path));
  await assertFails(read(environment.unauthenticatedContext().firestore(), path));
  await assertFails(getDocsFromServer(collection(parent, `${receipt('bag', id)}/private`)));
  await assertFails(getDocsFromServer(collectionGroup(parent, 'private')));
  await assertFails(updateDoc(doc(child, path), { note: 'Alteração' }));
  await assertFails(updateDoc(doc(parent, path), { note: 'Alteração' }));
  await assertFails(deleteDoc(doc(parent, path)));
  await fixtures({ [`${family}/reviewers/parent`]: { active: false } });
  await assertFails(read(parent, path));
  await fixtures({ [`${family}/reviewers/parent`]: { active: true } });
  await assertSucceeds(approve(parent, 'parent', 'bag', id));
  assert.equal((await read(child, completion('bag'))).get('hasProof'), true);
  await assertFails(read(parent, path));
  const withdrawnId = randomUUID();
  await assertSucceeds(submitWithProof(child, 'child', 'read', withdrawnId, note));
  await assertSucceeds(read(parent, proofPath('read', withdrawnId)));
  await assertSucceeds(deleteDoc(doc(child, completion('read'))));
  await assertFails(read(parent, proofPath('read', withdrawnId)));
});

test('proof enforces note length, JPEG framing and size, and works with scheduled completions', async () => {
  const child = client('child');
  const parent = client('parent');
  const id = randomUUID();
  const jpeg = (size) => {
    const bytes = Buffer.alloc(size);
    bytes.set([0xff, 0xd8, 0xff]);
    bytes.set([0xff, 0xd9], size - 2);
    return Bytes.fromUint8Array(bytes);
  };
  for (const invalid of [{}, { note: ' ' }, { note: '⭐'.repeat(501) }, { note: false }, { note: 'Foto\0' }, { photo: 'https://example.test/' },
    { photo: Bytes.fromUint8Array(Uint8Array.of(0, 1, 2, 3, 4)) }, { photo: jpeg(204801) }, { note: 'Feito', extra: true }]) {
    await assertFails(submitWithProof(child, 'child', 'bag', id, invalid));
  }
  const note = '⭐'.repeat(500);
  const photo = jpeg(204800);
  await assertSucceeds(submitWithProof(child, 'child', 'bag', id, { note, photo }));
  const stored = (await read(parent, proofPath('bag', id))).data();
  assert.equal(stored.note, note);
  assert.equal(stored.photo.toUint8Array().length, 204800);
  const plain = randomUUID();
  await assertSucceeds(submit(child, 'child', 'read', plain));
  await assertFails(setDoc(doc(child, proofPath('read', plain)), { note: 'Tarde demais' }));
  const actual = routineDayId();
  const template = scheduledAssignment(actual);
  const { weekdays, archived, ...frozen } = template;
  await fixtures({ [`${family}/routineTasks/stretch`]: template });
  await assertSucceeds(commitScheduled(child, 'child', actual, 'stretch', frozen, { proof: { note: 'Terminada' } }));
});

test('only active family reviewers can create or revise well-formed routine templates', async () => {
  const parent = client('parent');
  const child = client('child');
  const other = client('other');
  const tasks = `${family}/routineTasks`;
  const path = `${tasks}/stretch`;
  const record = scheduledAssignment(routineDayId());
  const malformed = [
    { revision: 0 }, { revision: 2 }, { name: '' }, { emoji: '' }, { weekdays: [] }, { weekdays: [1, 1] },
    { weekdays: [0] }, { weekdays: [8] }, { weekdays: ['1'] }, { weekdays: [1.5] }, { weekdays: true },
    { startTime: '9:45' }, { startTime: '24:00' }, { starValue: 1001 }, { starValue: 1.5 },
    { archived: 'false' }, { proof: 'extra' },
  ];
  for (const fields of malformed) await assertFails(setDoc(doc(parent, path), { ...record, ...fields }));
  await assertFails(setDoc(doc(child, path), record));
  await assertFails(setDoc(doc(other, path), record));
  await assertFails(setDoc(doc(parent, `${otherFamily}/routineTasks/stretch`), record));
  await assertSucceeds(setDoc(doc(parent, path), record));
  await assertSucceeds(getDocsFromServer(collection(child, tasks)));
  await assertFails(getDocsFromServer(collection(other, tasks)));
  await assertFails(updateDoc(doc(child, path), { archived: true, revision: 2 }));
  await assertFails(updateDoc(doc(parent, path), { archived: true, revision: 1 }));
  await assertFails(updateDoc(doc(parent, path), { archived: true, revision: 3 }));
  await assertSucceeds(updateDoc(doc(parent, path), { archived: true, revision: 2 }));
  await assertFails(deleteDoc(doc(parent, path)));
  await fixtures({ [`${family}/reviewers/parent`]: { active: false } });
  await assertFails(updateDoc(doc(parent, path), { archived: false, revision: 3 }));
});

test('materialization requires the local server date, due weekday, exact revision, completion and receipt', async () => {
  const child = client('child');
  const sibling = client('sibling');
  const parent = client('parent');
  const actualDay = routineDayId();
  const { weekdays, archived, ...fields } = scheduledAssignment(actualDay);
  const nextDay = new Date(`${actualDay}T00:00:00.000Z`);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  const future = nextDay.toISOString().slice(0, 10);
  const record = { ...fields, weekdays: [weekdays[0], routineWeekday(future)], archived };
  await fixtures({
    [`${family}/routineTasks/stretch`]: record,
    [`${family}/routineTasks/undue`]: { ...record, weekdays: [routineWeekday(future)] },
    [`${family}/routineTasks/archived`]: { ...record, archived: true },
    [`${family}/taskDays/${actualDay}/tasks/archived`]: { name: 'Legacy archived', starValue: 10 },
    [`${family}/taskDays/${actualDay}`]: windowAt(Date.now() - 60000, Date.now() + 60000),
  });
  const path = `${family}/taskDays/${actualDay}/scheduledSnapshots/stretch`;
  await assertFails(setDoc(doc(child, path), fields));
  await assertFails(commitScheduled(child, 'child', future, 'stretch', fields));
  await assertFails(commitScheduled(child, 'child', actualDay, 'undue', fields));
  await assertFails(commitScheduled(child, 'child', actualDay, 'archived', fields));
  await assertFails(commitScheduled(child, 'child', actualDay, 'archived', fields, { omission: 'snapshot' }));
  for (const omission of ['snapshot', 'completion', 'receipt']) {
    await assertFails(commitScheduled(child, 'child', actualDay, 'stretch', fields, { omission }));
  }
  await assertFails(commitScheduled(child, 'child', actualDay, 'stretch', { ...fields, starValue: 1000 }));
  await assertFails(commitScheduled(parent, 'parent', actualDay, 'stretch', fields, {
    updateTemplate: { archived: true, revision: 2 },
  }));
  await assertSucceeds(updateDoc(doc(parent, `${family}/routineTasks/stretch`), { name: 'Depois', revision: 2 }));
  await assertFails(commitScheduled(child, 'child', actualDay, 'stretch', fields));
  const replacement = { ...fields, name: 'Depois', revision: 2 };
  const results = await Promise.allSettled([
    commitScheduled(child, 'child', actualDay, 'stretch', replacement),
    commitScheduled(sibling, 'sibling', actualDay, 'stretch', replacement),
  ]);
  assert.equal(results.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.deepEqual((await assertSucceeds(read(child, path))).data(), replacement);
  await assertFails(updateDoc(doc(parent, path), { starValue: 1000 }));
  await assertFails(deleteDoc(doc(parent, path)));
  await assertFails(read(client('other'), path));
});

test('verified family members can read the day and assignments, with no access to other families or private collections', async () => {
  const child = client('child');
  const parent = client('parent');
  const guest = environment.unauthenticatedContext().firestore();
  const unverified = client('child', { ...verifiedGoogle, email_verified: false });
  const password = client('child', { ...verifiedGoogle, firebase: { sign_in_provider: 'password' } });
  const other = client('other');

  const assignments = await assertSucceeds(getDocsFromServer(collection(child, `${day}/tasks`)));
  assert.deepEqual(assignments.docs.map((item) => item.id), ['bag', 'read', 'zero']);
  assert.equal((await assertSucceeds(read(child, day))).exists(), true);
  assert.equal((await assertSucceeds(read(child, assignment('bag')))).data().starValue, 2);
  assert.equal((await assertSucceeds(read(child, completion('bag')))).exists(), false);
  assert.equal((await assertSucceeds(read(child, `${family}/reviewers/child`))).exists(), false);
  assert.equal((await assertSucceeds(read(parent, `${family}/reviewers/parent`))).data().active, true);
  await assertFails(read(child, `${family}/reviewers/parent`));
  await assertFails(read(parent, guard));
  await assertFails(read(child, `${otherFamily}/taskDays/${dayId}/tasks/bag`));
  await assertFails(getDocsFromServer(collectionGroup(child, 'tasks')));
  for (const database of [guest, unverified, password, other]) {
    await assertFails(read(database, day));
    await assertFails(getDocsFromServer(collection(database, `${day}/tasks`)));
    await assertFails(read(database, completion('bag')));
    await assertFails(read(database, ledger('bag')));
    await assertFails(submit(database, 'child', 'bag', randomUUID()));
  }
  for (const name of ['taskDays', 'reviewers', 'taskLedger']) {
    await assertFails(getDocsFromServer(collection(child, `${family}/${name}`)));
  }
  await assertFails(getDocsFromServer(collection(child, `${day}/completions`)));
  await assertFails(getDocsFromServer(collection(child, `${assignment('bag')}/submissions`)));
  await assertFails(updateDoc(doc(child, day), windowAt(0, 1000)));
  await assertFails(updateDoc(doc(child, assignment('bag')), { starValue: 1000 }));
  await assertFails(setDoc(doc(child, `${family}/reviewers/child`), { active: true }));
});

test('only an active family reviewer can list pending submissions for a chosen day', async () => {
  const child = client('child');
  const parent = client('parent');
  const pending = (db, path = day) => getDocsFromServer(query(
    collection(db, path + '/completions'), where('status', '==', 'pending'),
  ));
  await submit(child, 'child', 'bag', randomUUID());
  await submit(child, 'child', 'read', randomUUID());
  await review(parent, 'parent', 'bag', 'rejected');
  const open = await assertSucceeds(pending(parent));
  assert.deepEqual(open.docs.map(item => item.id), ['read']);
  await assertFails(getDocsFromServer(collection(parent, day + '/completions')));
  await assertFails(pending(child));
  await assertFails(pending(client('other')));
  await assertFails(pending(environment.unauthenticatedContext().firestore()));
  await assertFails(pending(parent, otherFamily + '/taskDays/' + dayId));
  await assertFails(getDocsFromServer(query(collectionGroup(parent, 'completions'), where('status', '==', 'pending'))));
  await fixtures({ [family + '/reviewers/parent']: { active: false } });
  await assertFails(pending(parent));
});

test('pending submission requires a matching receipt, assigned task, caller UID, UUID, and server time', async () => {
  const child = client('child');
  const sibling = client('sibling');
  const submissionId = randomUUID();

  await assertFails(setDoc(doc(child, completion('bag')), {
    status: 'pending', submittedBy: 'child', submissionId, submittedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(child, receipt('bag', submissionId)), { submittedBy: 'child', createdAt: serverTimestamp() }));
  await assertFails(submit(child, 'child', 'unassigned', submissionId));
  await assertFails(submit(child, 'child', 'bag', 'guessable'));
  await assertFails(submit(child, 'sibling', 'bag', submissionId));
  await assertFails(submit(child, 'child', 'bag', submissionId, { submittedAt: Timestamp.now() }));
  await assertFails(submit(child, 'child', 'bag', submissionId, { proof: 'private' }));
  await assertFails(submit(child, 'child', 'bag', submissionId, { status: 'approved' }));
  await assertSucceeds(submit(child, 'child', 'bag', submissionId));

  const pending = (await assertSucceeds(read(sibling, completion('bag')))).data();
  const created = (await assertSucceeds(read(child, receipt('bag', submissionId)))).data();
  assert.equal(pending.status, 'pending');
  assert.equal(pending.submissionId, submissionId);
  assert.ok(pending.submittedAt.isEqual(created.createdAt));
  await assertFails(read(sibling, receipt('bag', submissionId)));
  await assertFails(submit(sibling, 'sibling', 'bag', randomUUID()));
  await assertFails(deleteDoc(doc(sibling, completion('bag'))));
  await assertFails(deleteDoc(doc(child, receipt('bag', submissionId))));
  await assertSucceeds(deleteDoc(doc(child, completion('bag'))));
  await assertFails(submit(child, 'child', 'bag', submissionId));
  await assertFails(submit(sibling, 'sibling', 'bag', submissionId));
  assert.equal((await assertSucceeds(read(child, completion('bag')))).exists(), false);
  await assertSucceeds(submit(child, 'child', 'bag', randomUUID()));
});

test('Firestore enforces a narrow server-time submission window and keeps review open afterward', async () => {
  const child = client('child');
  const parent = client('parent');
  // Anchor the test to Firestore, whose clock may differ from Node on WSL or CI.
  async function serverTime() {
    let now;
    await environment.withSecurityRulesDisabled(async context => {
      const clock = doc(context.firestore(), 'testClock/server');
      await setDoc(clock, { now: serverTimestamp() });
      now = (await getDocFromServer(clock)).get('now').toMillis();
    });
    return now;
  }
  async function afterBoundary(at) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const remaining = at - await serverTime();
      if (remaining < 0) return;
      await wait(remaining + 30);
    }
    assert.fail('Firestore did not reach the test boundary');
  }
  const opensAt = await serverTime() + 1200;
  const closesAt = opensAt + 2000;
  await fixtures({ [day]: windowAt(opensAt, closesAt) });
  await assertFails(submit(child, 'child', 'bag', randomUUID()));
  await afterBoundary(opensAt);
  const id = randomUUID();
  await assertSucceeds(submit(child, 'child', 'bag', id));
  const { submittedAt } = (await assertSucceeds(read(child, completion('bag')))).data();
  assert.ok(submittedAt.toMillis() >= opensAt && submittedAt.toMillis() < closesAt);
  await afterBoundary(closesAt);
  await assertFails(submit(child, 'child', 'read', randomUUID()));
  await assertSucceeds(approve(parent, 'parent', 'bag', id));
  assert.equal((await assertSucceeds(read(child, ledger('bag')))).data().submissionId, id);
});

test('review uses an active entitlement and can reject without a credit, then accept a fresh submission', async () => {
  const child = client('child');
  const parent = client('parent');
  const other = client('other');
  const oldId = randomUUID();
  await assertSucceeds(submit(child, 'child', 'bag', oldId));
  await assertFails(review(child, 'child', 'bag', 'rejected'));
  await assertFails(review(other, 'other', 'bag', 'rejected'));
  await assertFails(review(parent, 'parent', 'bag', 'rejected', { reviewedBy: 'second-parent' }));
  await assertFails(review(parent, 'parent', 'bag', 'rejected', { reviewedAt: Timestamp.fromMillis(0) }));
  await assertFails(review(parent, 'parent', 'bag', 'rejected', { submissionId: randomUUID() }));
  await assertFails(review(parent, 'parent', 'bag', 'rejected', { submittedBy: 'parent' }));
  await assertFails(review(parent, 'parent', 'bag', 'rejected', { note: 'extra metadata' }));

  const entitlement = `${family}/reviewers/parent`;
  await fixtures({ [entitlement]: { active: false } });
  await assertFails(review(parent, 'parent', 'bag', 'rejected'));
  await fixtures({ [entitlement]: { active: true }, 'memberships/parent': { active: false, familyId: 'family-a' } });
  await assertFails(read(parent, completion('bag')));
  await assertFails(review(parent, 'parent', 'bag', 'rejected'));
  await fixtures({ 'memberships/parent': { active: true, familyId: 'family-a' } });

  await assertSucceeds(review(parent, 'parent', 'bag', 'rejected'));
  assert.equal((await assertSucceeds(read(child, today))).data().starBalance, 18);
  assert.equal((await assertSucceeds(read(child, ledger('bag')))).exists(), false);
  await assertFails(deleteDoc(doc(child, completion('bag'))));
  await assertFails(submit(child, 'child', 'bag', oldId));
  const newId = randomUUID();
  await assertSucceeds(submit(child, 'child', 'bag', newId));
  await assertFails(approve(parent, 'parent', 'bag', oldId));
  await assertSucceeds(approve(parent, 'parent', 'bag', newId));
});

test('approved completion, immutable ledger, pointer and exact balance credit are coupled', async () => {
  const child = client('child');
  const parent = client('parent');
  const id = randomUUID();
  await assertSucceeds(submit(child, 'child', 'bag', id));
  for (const omit of ['completion', 'ledger', 'today', 'guard']) {
    await assertFails(approve(parent, 'parent', 'bag', id, { omit }));
  }
  await assertFails(approve(child, 'child', 'bag', id));
  await assertFails(approve(parent, 'parent', 'bag', id, { stars: 12, balance: 30 }));
  await assertFails(approve(parent, 'parent', 'bag', id, { balance: 22 }));
  await assertFails(approve(parent, 'parent', 'bag', id, { todayFields: { childName: 'Edit' } }));
  await assertFails(approve(parent, 'parent', 'bag', id, { ledgerFields: { reviewedBy: 'child' } }));
  await assertFails(approve(parent, 'parent', 'bag', id, { ledgerFields: { createdAt: Timestamp.fromMillis(0) } }));
  await assertFails(approve(parent, 'parent', 'bag', id, { ledgerFields: { taskId: 'read' } }));
  assert.deepEqual((await assertSucceeds(read(parent, today))).data(), snapshot);
  assert.equal((await assertSucceeds(read(parent, completion('bag')))).data().status, 'pending');
  assert.equal((await assertSucceeds(read(parent, ledger('bag')))).exists(), false);

  await assertSucceeds(approve(parent, 'parent', 'bag', id));
  const entry = (await assertSucceeds(read(child, ledger('bag')))).data();
  assert.deepEqual(entry, { dayId, taskId: 'bag', submissionId: id, stars: 2, reviewedBy: 'parent', createdAt: entry.createdAt });
  assert.equal((await assertSucceeds(read(child, completion('bag')))).data().status, 'approved');
  assert.deepEqual((await assertSucceeds(read(child, today))).data(), { ...snapshot, starBalance: 20 });
  await assertFails(approve(parent, 'parent', 'bag', id, { balance: 22 }));
  await assertFails(review(parent, 'parent', 'bag', 'rejected'));
  await assertFails(deleteDoc(doc(child, completion('bag'))));
  await assertFails(updateDoc(doc(parent, ledger('bag')), { stars: 10 }));
  await assertFails(deleteDoc(doc(parent, ledger('bag'))));
  await assertFails(updateDoc(doc(parent, today), { starBalance: 22 }));

  const zeroId = randomUUID();
  await assertSucceeds(submit(child, 'child', 'zero', zeroId));
  await assertSucceeds(approve(parent, 'parent', 'zero', zeroId, { stars: 0, balance: 20 }));
  assert.equal((await assertSucceeds(read(child, ledger('zero')))).data().stars, 0);
});

test('a batch cannot use one credit for two tasks, and racing approvals cannot double credit', async () => {
  const child = client('child');
  const parent = client('parent');
  const secondParent = client('second-parent');
  const bagId = randomUUID();
  const readingId = randomUUID();
  await assertSucceeds(submit(child, 'child', 'bag', bagId));
  await assertSucceeds(submit(child, 'child', 'read', readingId));

  for (const balance of [20, 22]) {
    const batch = writeBatch(parent);
    addApproval(batch, parent, 'parent', 'bag', bagId, { balance, omit: 'guard' });
    addApproval(batch, parent, 'parent', 'read', readingId, { balance, omit: 'today' });
    await assertFails(batch.commit());
  }
  const repeated = writeBatch(parent);
  addApproval(repeated, parent, 'parent', 'bag', bagId);
  addApproval(repeated, parent, 'parent', 'read', readingId, { balance: 22 });
  await assertFails(repeated.commit());

  const results = await Promise.allSettled([
    approve(parent, 'parent', 'bag', bagId),
    approve(secondParent, 'second-parent', 'bag', bagId),
  ]);
  assert.equal(results.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(results.find(({ status }) => status === 'rejected').reason.code, 'permission-denied');
  assert.equal((await assertSucceeds(read(child, today))).data().starBalance, 20);
  await assertFails(approve(parent, 'parent', 'read', readingId));
  await assertSucceeds(approve(parent, 'parent', 'read', readingId, { balance: 22 }));
  assert.equal((await assertSucceeds(read(child, today))).data().starBalance, 22);
});

test('a Google Auth emulator session can act until its server-side membership is revoked', async (context) => {
  const subject = randomUUID();
  const app = initializeApp({ apiKey: 'demo-api-key', projectId }, subject);
  context.after(() => deleteApp(app));
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const credential = GoogleAuthProvider.credential(JSON.stringify({
    sub: subject, email: `${subject}@example.test`, email_verified: true,
  }));
  const { user } = await signInWithCredential(auth, credential);
  const database = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(database, host, Number(port));
  const membership = `memberships/${user.uid}`;

  await fixtures({ [membership]: { active: true, familyId: 'family-a' } });
  await assertSucceeds(submit(database, user.uid, 'bag', randomUUID()));
  await fixtures({ [membership]: { active: false, familyId: 'family-a' } });
  await assertFails(read(database, completion('bag')));
  await assertFails(deleteDoc(doc(database, completion('bag'))));
  await assertFails(submit(database, user.uid, 'read', randomUUID()));
});

test('progress reads are bounded, require an active household and leave ledgers immutable', async () => {
  const child = client('child');
  const outsider = client('other');
  const stranger = environment.unauthenticatedContext().firestore();
  const requestId = randomUUID();
  await fixtures({
    [ledger('bag')]: { dayId, taskId: 'bag', submissionId: randomUUID(), stars: 2,
      reviewedBy: 'parent', createdAt: Timestamp.fromMillis(100) },
    [family + '/rewardLedger/' + requestId]: { rewardId: 'film', requestId, stars: 1,
      reviewedBy: 'parent', createdAt: Timestamp.fromMillis(200) },
    [family + '/rewardRefunds/' + requestId]: { rewardId: 'film', requestId, stars: 1,
      refundedBy: 'parent', createdAt: Timestamp.fromMillis(300) },
  });
  for (const [name, max] of [['taskLedger', 129], ['rewardLedger', 11], ['rewardRefunds', 11]]) {
    const list = (db, count) => getDocsFromServer(query(collection(db, family + '/' + name),
      orderBy('createdAt', 'desc'), limit(count)));
    const result = await assertSucceeds(list(child, max));
    assert.equal(result.size, 1);
    await assertFails(updateDoc(result.docs[0].ref, { stars: 100 }));
    await assertFails(getDocsFromServer(collection(child, family + '/' + name)));
    await assertFails(list(child, max + 1));
    await assertFails(list(outsider, 1));
    await assertFails(list(stranger, 1));
  }
  const overview = () => getDocsFromServer(query(collection(child, family + '/taskLedger'),
    where('dayId', '>=', dayId), where('dayId', '<=', dayId), orderBy('dayId', 'desc'), limit(129)));
  assert.equal((await assertSucceeds(overview())).size, 1);
  await fixtures({ 'memberships/child': { active: false, familyId: 'family-a' } });
  await assertFails(overview());
});

test('server date limits a match challenge to the selected day even on the same weekday', async () => {
  const child = client('child');
  const date = routineDayId();
  const template = scheduledAssignment(date);
  const { weekdays, archived, ...fields } = template;
  await fixtures({
    [`${family}/routineTasks/match`]: { ...template, matchDay: date },
    [`${family}/routineTasks/oldMatch`]: { ...template, matchDay: '2020-01-01' },
  });
  const challenge = doc(client('parent'), `${family}/routineTasks/match`);
  await assertFails(setDoc(challenge, {...template, revision:2}));
  await assertSucceeds(updateDoc(challenge, {revision:2, name:'Camisa'}));
  await assertFails(commitScheduled(child, 'child', date, 'oldMatch', fields));
  await assertSucceeds(commitScheduled(child, 'child', date, 'match', {...fields, revision:2, name:'Camisa'}));
});
