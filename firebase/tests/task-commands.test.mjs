import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, doc, getDocFromServer, setDoc, setLogLevel } from 'firebase/firestore';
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

function command(uid = 'member', { taskId = 'read', submissionId = createSubmissionId(), claims = google } = {}) {
  return { db: environment.authenticatedContext(uid, claims).firestore(), uid, familyId, dayId, taskId, submissionId };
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
