import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, doc, getDocFromServer, serverTimestamp, setDoc, setLogLevel, updateDoc, writeBatch } from 'firebase/firestore';
import { routineDayId, routineWeekday } from '../routine-schedule.mjs';
import { createSubmissionId, reviewTaskSubmission, submitTask, TaskCommandError, undoTaskSubmission } from '../task-commands.mjs';

const familyId = 'family-a';
const dayId = '2026-12-11';
const family = `families/${familyId}`;
const day = `${family}/taskDays/${dayId}`;
const today = `${family}/views/today`;
const google = { email_verified: true, firebase: { sign_in_provider: 'google.com' } };
const tasks = [
  { id: 'read', name: 'Ler', starValue: 3 },
  { id: 'bag', name: 'Arrumar a mochila', starValue: 2 },
  { id: 'stretch', name: 'Alongar', starValue: 0 },
];
const originalToday = { childName: 'Galo Mirim', starBalance: 18, tasks };
let environment;

function command(uid = 'member', { taskId = 'read', submissionId = createSubmissionId(), claims = google, dayId: date = dayId } = {}) {
  return { db: environment.authenticatedContext(uid, claims).firestore(), uid, familyId, dayId: date, taskId, submissionId };
}

function approve(request) {
  return reviewTaskSubmission({ ...request, decision: 'approved' });
}

function reject(request) {
  return reviewTaskSubmission({ ...request, decision: 'rejected' });
}

function errorCode(code) {
  return (error) => error instanceof TaskCommandError && error.code === code;
}

function completionPath(taskId = 'read') {
  return `${day}/completions/${taskId}`;
}

function ledgerPath(taskId = 'read') {
  return `${family}/taskLedger/${dayId}_${taskId}`;
}

async function readFixture(path) {
  let data;
  await environment.withSecurityRulesDisabled(async (context) => {
    data = (await getDocFromServer(doc(context.firestore(), path))).data();
  });
  return data;
}

function writeFixtures(entries) {
  return environment.withSecurityRulesDisabled(async (context) => {
    const firestore = context.firestore();
    await Promise.all(Object.entries(entries).map(([path, data]) => setDoc(doc(firestore, path), data)));
  });
}

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Run npm run test:emulator');
  setLogLevel('silent');
  environment = await initializeTestEnvironment({
    projectId: 'demo-galo-spark',
    firestore: { rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});

beforeEach(async () => {
  await environment.clearFirestore();
  const now = Date.now();
  await writeFixtures({
    'memberships/member': { active: true, familyId },
    'memberships/reviewer-a': { active: true, familyId },
    'memberships/reviewer-b': { active: true, familyId },
    [`${family}/reviewers/reviewer-a`]: { active: true },
    [`${family}/reviewers/reviewer-b`]: { active: true },
    [today]: originalToday,
    [day]: { opensAt: Timestamp.fromMillis(now - 60000), closesAt: Timestamp.fromMillis(now + 60000) },
    ...Object.fromEntries(tasks.map(({ id, ...task }) => [`${day}/tasks/${id}`, task])),
  });
});

after(async () => {
  await environment?.cleanup();
});

function todayTemplate() {
  return { name: 'Ler o livro', emoji: '📚', startTime: '21:00', starValue: 6, revision: 1,
    archived: false, weekdays: [routineWeekday(routineDayId())] };
}

test('scheduled submissions capture one immutable snapshot and approval uses the captured stars', async () => {
  const date = routineDayId();
  const request = command('member', { taskId: 'scheduled', dayId: date });
  const reviewer = command('reviewer-a', request);
  const template = doc(reviewer.db, family, 'routineTasks', request.taskId);
  const capture = `${family}/taskDays/${date}/scheduledSnapshots/${request.taskId}`;
  const { archived, weekdays, ...snapshot } = todayTemplate();
  await setDoc(template, { ...snapshot, archived, weekdays });

  const results = await Promise.all([submitTask(request), submitTask(command('member', request))]);
  assert.deepEqual(results.map(({ replayed }) => replayed).sort(), [false, true]);
  assert.deepEqual(await readFixture(capture), snapshot);

  await updateDoc(template, { name: 'Outra edição', starValue: 900, archived: true, revision: 2 });
  await assert.rejects(submitTask(command('member', { taskId: request.taskId, dayId: date })), errorCode('submission-conflict'));
  assert.equal((await submitTask(request)).replayed, true);

  const { db, uid, taskId, submissionId } = reviewer;
  const ledger = `${family}/taskLedger/${date}_${taskId}`;
  const changedAward = writeBatch(db);
  changedAward.update(doc(db, `${family}/taskDays/${date}/completions/${taskId}`), {
    status: 'approved', reviewedBy: uid, reviewedAt: serverTimestamp(),
  });
  changedAward.set(doc(db, ledger), {
    dayId: date, taskId, submissionId, stars: 900, reviewedBy: uid, createdAt: serverTimestamp(),
  });
  changedAward.update(doc(db, today), { starBalance: 918 });
  changedAward.set(doc(db, `${family}/private/taskApproval`), { dayId: date, taskId });
  await assert.rejects(changedAward.commit(), { code: 'permission-denied' });

  assert.equal((await approve(reviewer)).replayed, false);
  assert.equal((await approve(reviewer)).replayed, true);
  assert.equal((await readFixture(ledger)).stars, snapshot.starValue);
  assert.deepEqual(await readFixture(capture), snapshot);

  const zero = command('member', { taskId: 'scheduled-zero', dayId: date });
  await setDoc(doc(reviewer.db, family, 'routineTasks', zero.taskId), { ...todayTemplate(), starValue: 0 });
  await submitTask(zero);
  await approve(command('reviewer-a', zero));
  assert.deepEqual(await readFixture(today), { ...originalToday, starBalance: 18 + snapshot.starValue });
});

test('undo preserves the original schedule and a fresh submission requires an active due template', async () => {
  const date = routineDayId();
  const request = command('member', { taskId: 'scheduled', dayId: date });
  const reviewer = command('reviewer-a', request);
  const template = doc(reviewer.db, family, 'routineTasks', request.taskId);
  const capture = `${family}/taskDays/${date}/scheduledSnapshots/${request.taskId}`;
  const original = todayTemplate();
  await setDoc(template, original);
  await submitTask(request);
  await undoTaskSubmission(request);
  assert.equal((await submitTask(request)).replayed, true);

  const next = command('member', { taskId: request.taskId, dayId: date });
  await updateDoc(template, { archived: true, revision: 2 });
  await assert.rejects(submitTask(next), errorCode('permission-denied'));
  await updateDoc(template, { archived: false, weekdays: [original.weekdays[0] % 7 + 1], revision: 3 });
  await assert.rejects(submitTask(next), errorCode('permission-denied'));
  await updateDoc(template, { weekdays: original.weekdays, starValue: 30, revision: 4 });
  await submitTask(next);
  await approve(command('reviewer-a', next));
  assert.equal((await readFixture(capture)).revision, 1);
  assert.equal((await readFixture(`${family}/taskLedger/${date}_${next.taskId}`)).stars, original.starValue);
});

test('a confirmation with outdated details writes no receipt, completion or snapshot', async () => {
  const date = routineDayId();
  const request = command('member', { taskId: 'scheduled', dayId: date });
  const reviewer = command('reviewer-a', request);
  const template = doc(reviewer.db, family, 'routineTasks', request.taskId);
  const original = todayTemplate();
  await setDoc(template, original);
  await updateDoc(template, { name: 'Escolher um livro', starValue: 15, revision: 2 });
  await assert.rejects(submitTask({ ...request, expectedName: original.name, expectedStars: original.starValue }),
    errorCode('assignment-changed'));
  const actualDay = `${family}/taskDays/${date}`;
  assert.equal(await readFixture(`${actualDay}/scheduledSnapshots/${request.taskId}`), undefined);
  assert.equal(await readFixture(`${actualDay}/completions/${request.taskId}`), undefined);
  assert.equal(await readFixture(`${actualDay}/tasks/${request.taskId}/submissions/${request.submissionId}`), undefined);
  assert.equal((await submitTask({ ...request, expectedName: 'Escolher um livro', expectedStars: 15 })).replayed, false);
});

test('legacy pending and rejected submissions retain the original award when edited or archived', async () => {
  const date = routineDayId();
  const actualDay = `${family}/taskDays/${date}`;
  const now = Date.now();
  await writeFixtures({
    [actualDay]: { opensAt: Timestamp.fromMillis(now - 60000), closesAt: Timestamp.fromMillis(now + 60000) },
    [`${actualDay}/tasks/read`]: { name: 'Ler', starValue: 3 },
    [`${actualDay}/tasks/bag`]: { name: 'Arrumar a mochila', starValue: 2 },
  });
  const pending = command('member', { taskId: 'read', dayId: date });
  const old = command('member', { taskId: 'bag', dayId: date });
  const pendingReview = command('reviewer-a', pending);
  const rejectedReview = command('reviewer-a', old);
  await submitTask(pending);
  await submitTask(old);
  await reject(rejectedReview);

  const readTemplate = doc(pendingReview.db, family, 'routineTasks', 'read');
  const bagTemplate = doc(rejectedReview.db, family, 'routineTasks', 'bag');
  await setDoc(readTemplate, { ...todayTemplate(), starValue: 50, archived: true });
  await setDoc(bagTemplate, { ...todayTemplate(), starValue: 20, archived: true });
  await approve(pendingReview);
  assert.equal((await submitTask(old)).replayed, true);
  const fresh = command('member', { taskId: 'bag', dayId: date });
  await assert.rejects(submitTask(fresh), errorCode('permission-denied'));
  await updateDoc(bagTemplate, { archived: false, revision: 2 });
  await submitTask(fresh);
  assert.equal(await readFixture(`${actualDay}/scheduledSnapshots/bag`), undefined);
  await approve(command('reviewer-a', fresh));
  assert.equal((await readFixture(`${family}/taskLedger/${date}_read`)).stars, 3);
  assert.equal((await readFixture(`${family}/taskLedger/${date}_bag`)).stars, 2);
  assert.equal((await readFixture(today)).starBalance, 23);
});

test('simultaneous retries of a submit persist one completion and one receipt', async () => {
  const request = command();
  const retry = command('member', request);
  const results = await Promise.all([submitTask(request), submitTask(retry)]);
  assert.deepEqual(results.map(({ replayed }) => replayed).sort(), [false, true]);
  assert.ok(results.every(({ submissionId, status }) => submissionId === request.submissionId && status === 'submitted'));

  const completion = await readFixture(completionPath());
  assert.ok(completion.submittedAt instanceof Timestamp);
  assert.deepEqual(completion, {
    submittedBy: request.uid, submissionId: request.submissionId, status: 'pending', submittedAt: completion.submittedAt,
  });
  assert.deepEqual(await readFixture(`${day}/tasks/read/submissions/${request.submissionId}`), {
    submittedBy: request.uid, createdAt: completion.submittedAt,
  });
  await assert.rejects(submitTask(command()), errorCode('submission-conflict'));
  await assert.rejects(submitTask(command('reviewer-a', request)), errorCode('permission-denied'));
});

test('only the submitter can undo, and old submit and undo retries leave newer submissions intact', async () => {
  const initial = command();
  await submitTask(initial);
  await assert.rejects(undoTaskSubmission(command('reviewer-a', initial)), errorCode('permission-denied'));
  assert.deepEqual(await undoTaskSubmission(initial), {
    submissionId: initial.submissionId, status: 'absent', replayed: false,
  });
  assert.deepEqual(await undoTaskSubmission(initial), {
    submissionId: initial.submissionId, status: 'absent', replayed: true,
  });
  assert.equal((await submitTask(initial)).replayed, true);
  assert.equal(await readFixture(completionPath()), undefined);
  await assert.rejects(approve(command('reviewer-a', initial)), errorCode('stale-submission'));

  const current = command();
  await submitTask(current);
  assert.equal((await submitTask(initial)).replayed, true);
  await assert.rejects(undoTaskSubmission(initial), errorCode('stale-submission'));
  await assert.rejects(approve(command('reviewer-a', initial)), errorCode('stale-submission'));
  assert.equal((await readFixture(completionPath())).submissionId, current.submissionId);
  assert.equal(await readFixture(ledgerPath()), undefined);
  assert.deepEqual(await readFixture(today), originalToday);
});

test('a rejection can be retried and resubmitted without allowing approval of the old ID', async () => {
  const initial = command();
  const review = command('reviewer-a', initial);
  await submitTask(initial);
  assert.equal((await reject(review)).replayed, false);
  const rejected = await readFixture(completionPath());
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.reviewedBy, review.uid);
  assert.ok(rejected.reviewedAt instanceof Timestamp);
  assert.equal((await reject(review)).replayed, true);
  await assert.rejects(approve(review), errorCode('review-conflict'));
  assert.equal((await submitTask(initial)).replayed, true);
  assert.deepEqual(await readFixture(completionPath()), rejected);
  assert.equal(await readFixture(ledgerPath()), undefined);

  const current = command();
  await submitTask(current);
  await assert.rejects(approve(review), errorCode('stale-submission'));
  await assert.rejects(reject(review), errorCode('stale-submission'));
  assert.equal((await approve(command(review.uid, current))).replayed, false);
  assert.equal((await readFixture(completionPath())).submissionId, current.submissionId);
  assert.equal((await readFixture(ledgerPath())).submissionId, current.submissionId);
  assert.deepEqual(await readFixture(today), { ...originalToday, starBalance: 21 });
});

test('two reviewers competing on the same ID create one credit and the winner can safely retry', async () => {
  const submission = command();
  await submitTask(submission);
  const reviews = ['reviewer-a', 'reviewer-b'].map((uid) => command(uid, submission));
  const results = await Promise.allSettled(reviews.map(approve));
  assert.equal(results.filter(({ status }) => status === 'fulfilled').length, 1);
  const winner = results.findIndex(({ status }) => status === 'fulfilled');
  assert.equal(results[winner].value.replayed, false);
  assert.ok(errorCode('review-conflict')(results[1 - winner].reason));

  const ledger = await readFixture(ledgerPath());
  const completion = await readFixture(completionPath());
  assert.ok(ledger.createdAt instanceof Timestamp);
  assert.equal(completion.status, 'approved');
  assert.equal(completion.reviewedBy, reviews[winner].uid);
  assert.deepEqual(ledger, {
    dayId, taskId: submission.taskId, submissionId: submission.submissionId, stars: 3,
    reviewedBy: reviews[winner].uid, createdAt: completion.reviewedAt,
  });
  assert.equal((await approve(reviews[winner])).replayed, true);
  assert.deepEqual(await readFixture(ledgerPath()), ledger);
  assert.deepEqual(await readFixture(completionPath()), completion);
  assert.deepEqual(await readFixture(today), { ...originalToday, starBalance: 21 });
  await assert.rejects(undoTaskSubmission(submission), errorCode('stale-submission'));
  await assert.rejects(submitTask(command()), errorCode('submission-conflict'));
});

test('concurrent approvals for different tasks preserve both credits and support a zero-star task', async () => {
  const submissions = tasks.map(({ id }) => command('member', { taskId: id }));
  await Promise.all(submissions.map(submitTask));
  const results = await Promise.all(submissions.map((submission, index) => {
    return approve(command(index % 2 ? 'reviewer-b' : 'reviewer-a', submission));
  }));
  assert.ok(results.every(({ status, replayed }) => status === 'approved' && !replayed));
  assert.deepEqual(await readFixture(today), { ...originalToday, starBalance: 23 });
  for (const task of tasks) assert.equal((await readFixture(ledgerPath(task.id))).stars, task.starValue);
});

test('undo and approval racing the same submission have exactly one effect', async () => {
  const submission = command();
  await submitTask(submission);
  const [undo, review] = await Promise.allSettled([undoTaskSubmission(submission), approve(command('reviewer-a', submission))]);
  if (undo.status === 'fulfilled') {
    assert.equal(undo.value.replayed, false);
    assert.equal(review.status, 'rejected');
    assert.ok(errorCode('stale-submission')(review.reason));
    assert.equal(await readFixture(completionPath()), undefined);
    assert.equal(await readFixture(ledgerPath()), undefined);
    assert.deepEqual(await readFixture(today), originalToday);
  } else {
    assert.equal(review.status, 'fulfilled');
    assert.equal(review.value.replayed, false);
    assert.ok(errorCode('stale-submission')(undo.reason));
    assert.equal((await readFixture(completionPath())).status, 'approved');
    assert.equal((await readFixture(ledgerPath())).stars, 3);
    assert.deepEqual(await readFixture(today), { ...originalToday, starBalance: 21 });
  }
});

test('membership and reviewer revocation deny fresh actions and acknowledged retries', async () => {
  const submission = command();
  const reviewer = command('reviewer-a', submission);
  await submitTask(submission);
  await assert.rejects(approve(submission), errorCode('permission-denied'));
  await assert.rejects(approve(command('reviewer-a', { ...submission, claims: { ...google, email_verified: false } })), errorCode('permission-denied'));
  await writeFixtures({ 'memberships/member': { active: false, familyId }, [`${family}/reviewers/reviewer-a`]: { active: false } });
  await assert.rejects(submitTask(submission), errorCode('permission-denied'));
  await assert.rejects(undoTaskSubmission(submission), errorCode('permission-denied'));
  await assert.rejects(approve(reviewer), errorCode('permission-denied'));
  assert.equal((await readFixture(completionPath())).status, 'pending');
  assert.equal(await readFixture(ledgerPath()), undefined);

  const otherReviewer = command('reviewer-b', submission);
  await approve(otherReviewer);
  await writeFixtures({ [`${family}/reviewers/reviewer-b`]: { active: false } });
  await assert.rejects(approve(otherReviewer), errorCode('permission-denied'));
  await writeFixtures({ [`${family}/reviewers/reviewer-b`]: { active: true }, 'memberships/reviewer-b': { active: false, familyId } });
  await assert.rejects(approve(otherReviewer), errorCode('permission-denied'));
  assert.deepEqual(await readFixture(today), { ...originalToday, starBalance: 21 });
});

test('commands reject invalid IDs, unknown tasks, and new submissions after the window closes', async () => {
  const request = command();
  await assert.rejects(submitTask({ ...request, dayId: '2026-02-30' }), errorCode('invalid-argument'));
  await assert.rejects(submitTask({ ...request, submissionId: 'malformed' }), errorCode('invalid-argument'));
  await assert.rejects(submitTask({ ...request, taskId: 'does-not-exist' }), errorCode('not-found'));
  await submitTask(request);
  await undoTaskSubmission(request);

  const now = Date.now();
  await writeFixtures({ [day]: { opensAt: Timestamp.fromMillis(now - 60000), closesAt: Timestamp.fromMillis(now - 30000) } });
  await assert.rejects(submitTask(command()), errorCode('permission-denied'));
  assert.equal((await submitTask(request)).replayed, true);
  assert.equal(await readFixture(completionPath()), undefined);
});
