import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { after, before, test } from 'node:test';
import { deleteApp as deleteAdminApp, initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { deleteApp, initializeApp } from 'firebase/app';
import { GoogleAuthProvider, connectAuthEmulator, getAuth, signInWithCredential } from 'firebase/auth';
import { demoFamilyId, enrollDemo } from '../enroll-demo.mjs';
import { initializeRoutineTemplates } from '../initialize-routine-templates.mjs';
import { taskDayWindow } from '../publish-task-day.mjs';

const projectId = 'demo-galo-spark';
const publishScript = fileURLToPath(new URL('../publish-task-day.mjs', import.meta.url));
const execute = promisify(execFile);
const expectedTasks = {
  brinquedos: { name: 'Guardar os brinquedos', starValue: 2 },
  leitura: { name: 'Ler por 15 minutos', starValue: 3 },
};
let app;
let database;

before(() => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, 'Run npm run test:emulator');
  app = initializeAdminApp({ projectId });
  database = getFirestore(app);
});

after(async () => {
  if (app) await deleteAdminApp(app);
});

async function tester() {
  const subject = randomUUID();
  const client = initializeApp({ apiKey: 'demo-api-key', projectId }, subject);
  try {
    const auth = getAuth(client);
    connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
    const credential = GoogleAuthProvider.credential(JSON.stringify({
      sub: subject, email: `${subject}@example.test`, email_verified: true,
    }));
    const { user } = await signInWithCredential(auth, credential);
    const { uid } = user;
    const family = database.doc(`families/${demoFamilyId(uid)}`);
    return {
      uid, family, membership: database.doc(`memberships/${uid}`),
      view: family.collection('views').doc('today'), day: (date) => family.collection('taskDays').doc(date),
    };
  } finally {
    await deleteApp(client);
  }
}

function run(args, options) {
  return execute(process.execPath, [publishScript, ...args], options);
}

function publish(uid, date) {
  return run(['--project', projectId, '--uid', uid, '--date', date]);
}

async function taskData(day) {
  const { docs } = await day.collection('tasks').get();
  return Object.fromEntries(docs.map((task) => [task.id, task.data()]));
}

test('São Paulo day windows account for midnight offset changes and reject invalid dates', () => {
  for (const [date, start, end] of [
    ['2026-12-11', '2026-12-11T03:00:00.000Z', '2026-12-12T03:00:00.000Z'],
    ['2018-11-04', '2018-11-04T03:00:00.000Z', '2018-11-05T02:00:00.000Z'],
    ['2019-02-16', '2019-02-16T02:00:00.000Z', '2019-02-17T03:00:00.000Z'],
    ['2028-02-29', '2028-02-29T03:00:00.000Z', '2028-03-01T03:00:00.000Z'],
    ['9998-12-31', '9998-12-31T03:00:00.000Z', '9999-01-01T03:00:00.000Z'],
  ]) {
    const { opensAt, closesAt } = taskDayWindow(date);
    assert.equal(opensAt.toDate().toISOString(), start);
    assert.equal(closesAt.toDate().toISOString(), end);
  }
  for (const invalid of ['2026-2-01', '2026-02-29', '2026-04-31', '2026-13-01', '2026-10-00',
    '2026-12-11T00:00:00Z', '1899-12-31', '9999-12-31', '../2026-12-11', '2026-12-11\n']) {
    assert.throws(() => taskDayWindow(invalid), /São Paulo calendar date/);
  }
});

test('the CLI requires an explicit safe project, UID, date and matching emulator settings', async () => {
  const uid = 'unused';
  const date = '2026-12-11';
  const args = ['--project', projectId, '--uid', uid, '--date', date];
  const { stdout } = await run(['--help']);
  assert.match(stdout, /--project PROJECT_ID --uid FIREBASE_UID --date YYYY-MM-DD/);
  await Promise.all([
    assert.rejects(run(args.slice(0, 4)), { stderr: /Usage:/ }),
    assert.rejects(run([...args, '--uid', uid]), { stderr: /Pass one project, UID and date/ }),
    assert.rejects(publish('__reserved__', date), { stderr: /valid Firebase UID/ }),
    assert.rejects(publish(uid, '2026-02-30'), { stderr: /valid São Paulo calendar date/ }),
    assert.rejects(run(['--project', 'undesignated-project', ...args.slice(2)]), { stderr: /dedicated galo-routine-spark project/ }),
    assert.rejects(run(['--project', 'galo-routine-spark', ...args.slice(2)]), { stderr: /Clear both/ }),
    assert.rejects(run(args, { env: { ...process.env, FIRESTORE_EMULATOR_HOST: '' } }), { stderr: /Set both/ }),
    assert.rejects(run(args, { env: { ...process.env, GCLOUD_PROJECT: 'demo-other-project' } }), { stderr: /match the emulator environment/ }),
  ]);
});

test('concurrent publication writes the synthetic pending tasks once and preserves the M1 projection', async () => {
  const { uid, family, membership, view, day } = await tester();
  await enrollDemo(app, uid);
  const previous = await database.getAll(family, membership, view);
  const date = '2026-12-11';
  const results = await Promise.all([publish(uid, date), publish(uid, date)]);
  assert.equal(results.filter(({ stdout }) => stdout.includes('Published')).length, 1);
  assert.equal(results.filter(({ stdout }) => stdout.includes('already exists')).length, 1);

  const published = day(date);
  const saved = await published.get();
  assert.deepEqual(saved.data(), {
    opensAt: Timestamp.fromDate(new Date('2026-12-11T03:00:00Z')),
    closesAt: Timestamp.fromDate(new Date('2026-12-12T03:00:00Z')),
  });
  assert.deepEqual(await taskData(published), expectedTasks);
  const originalTasks = (await published.collection('tasks').get()).docs;
  const current = await database.getAll(family, membership, view);
  current.forEach((doc, index) => assert.ok(doc.updateTime.isEqual(previous[index].updateTime)));

  await view.update({ starBalance: 23 });
  await publish(uid, date);
  assert.ok((await published.get()).updateTime.isEqual(saved.updateTime));
  for (const original of originalTasks) assert.ok((await original.ref.get()).updateTime.isEqual(original.updateTime));
  await publish(uid, '2026-12-12');
  assert.deepEqual(await taskData(day('2026-12-12')), expectedTasks);
  assert.equal((await view.get()).get('starBalance'), 23);
});

test('publication rejects missing, reassigned, revoked or altered synthetic enrollment', async () => {
  const { uid, family, membership, view, day } = await tester();
  const date = '2026-12-11';
  await assert.rejects(publish(uid, date), { stderr: /active membership/ });
  await enrollDemo(app, uid);
  const originalMembership = (await membership.get()).data();
  await membership.update({ familyId: 'other-family' });
  await assert.rejects(publish(uid, date), { stderr: /active membership/ });
  await membership.set({ ...originalMembership, active: false });
  await assert.rejects(publish(uid, date), { stderr: /active membership/ });
  await membership.set(originalMembership);

  const originalFamily = (await family.get()).data();
  await family.update({ ownerUid: 'other-owner' });
  await assert.rejects(publish(uid, date), { stderr: /active membership/ });
  await family.set(originalFamily);

  const originalTasks = (await view.get()).get('tasks');
  const [done, reading, toys] = originalTasks;
  await view.update({ tasks: [done, { ...reading, name: 'Private text' }, toys] });
  await assert.rejects(publish(uid, date), { stderr: /unexpected or unsupported task/ });
  await view.update({ tasks: [done, { ...reading, requiresProof: true }, toys] });
  await assert.rejects(publish(uid, date), { stderr: /unexpected or unsupported task/ });
  assert.equal((await day(date).get()).exists, false);
  assert.deepEqual(await taskData(day(date)), {});

  await view.update({ tasks: originalTasks });
  await getAdminAuth(app).updateUser(uid, { disabled: true });
  await assert.rejects(publish(uid, date), { stderr: /enabled Firebase UID/ });
  assert.equal((await day(date).get()).exists, false);
});

test('publication leaves partial or changed historical task days untouched', async () => {
  const { uid, day } = await tester();
  await enrollDemo(app, uid);
  const date = '2018-11-04';
  const assignmentDay = day(date);
  const tasks = assignmentDay.collection('tasks');
  const orphan = tasks.doc('leitura');

  await orphan.create(expectedTasks.leitura);
  const original = await orphan.get();
  await assert.rejects(publish(uid, date), { stderr: /existing data that differs/ });
  assert.equal((await assignmentDay.get()).exists, false);
  assert.deepEqual(await taskData(assignmentDay), { leitura: expectedTasks.leitura });

  await assignmentDay.create(taskDayWindow(date));
  await assert.rejects(publish(uid, date), { stderr: /existing data that differs/ });
  assert.ok((await orphan.get()).updateTime.isEqual(original.updateTime));
  assert.equal((await tasks.doc('brinquedos').get()).exists, false);

  await tasks.doc('brinquedos').create(expectedTasks.brinquedos);
  await tasks.doc('another-task').create({ name: 'An existing task', starValue: 1 });
  await assert.rejects(publish(uid, date), { stderr: /existing data that differs/ });
  assert.equal((await tasks.doc('another-task').get()).exists, true);
});

test('pilot routine initialization carries pending tasks forward and preserves parent edits and archives', async () => {
  const owner = await tester();
  await enrollDemo(app, owner.uid);
  const templates = owner.family.collection('routineTasks');
  const details = owner.family.collection('views').doc('taskDetails');
  await details.set({ items: [{ id: 'leitura', emoji: '📖', startTime: '17:00' }] });
  assert.equal(await initializeRoutineTemplates(app, owner.uid), 2);
  const reading = templates.doc('leitura');
  assert.deepEqual((await reading.get()).data(), {
    ...expectedTasks.leitura, emoji: '📖', startTime: '17:00',
    weekdays: [1, 2, 3, 4, 5, 6, 7], archived: false, revision: 1,
  });
  await reading.update({ archived: true, revision: 2 });
  assert.equal(await initializeRoutineTemplates(app, owner.uid), 0);
  assert.equal((await reading.get()).get('archived'), true);
  assert.equal((await templates.doc('mochila').get()).exists, false);
  await owner.membership.update({ active: false });
  await assert.rejects(initializeRoutineTemplates(app, owner.uid), /enrolled synthetic household owner/);
});
