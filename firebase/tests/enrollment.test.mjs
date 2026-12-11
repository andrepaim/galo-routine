import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { after, before, test } from 'node:test';
import { deleteApp as deleteAdminApp, initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { deleteApp, initializeApp } from 'firebase/app';
import { GoogleAuthProvider, connectAuthEmulator, getAuth, signInWithCredential } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { createSubmissionId, reviewTaskSubmission, submitTask } from '../task-commands.mjs';
import { publishTaskDay } from '../publish-task-day.mjs';
import { setDemoAccess } from '../demo-access.mjs';

const projectId = 'demo-galo-spark';
const enrollScript = fileURLToPath(new URL('../enroll-demo.mjs', import.meta.url));
const execute = promisify(execFile);
const apps = [];
let adminApp;
let database;

async function signInWithGoogle() {
  const subject = randomUUID();
  const app = initializeApp({ apiKey: 'demo-api-key', projectId }, subject);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  // The Auth emulator accepts a JSON Google token payload for simulated sign-in.
  const credential = GoogleAuthProvider.credential(JSON.stringify({
    sub: subject,
    email: `${subject}@example.test`,
    email_verified: true,
  }));
  const { user } = await signInWithCredential(auth, credential);
  const firestore = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(firestore, host, Number(port));
  return { uid: user.uid, firestore };
}

function enroll(uid) {
  return execute(process.execPath, [enrollScript, '--project', projectId, '--uid', uid]);
}

before(() => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, 'Run npm run test:emulator');
  adminApp = initializeAdminApp({ projectId });
  database = getAdminFirestore(adminApp);
});

after(async () => {
  await Promise.all(apps.map((app) => deleteApp(app)));
  if (adminApp) await deleteAdminApp(adminApp);
});

test('enrollment requires explicit project and Firebase UID', async () => {
  await assert.rejects(execute(process.execPath, [enrollScript, '--project', projectId]), { stderr: /Usage:/ });
  await assert.rejects(execute(process.execPath, [enrollScript, '--uid', 'unused']), { stderr: /Usage:/ });
});

test('enrollment requires a verified Google-linked Auth user', async () => {
  const { uid } = await getAdminAuth(adminApp).createUser({
    email: `${randomUUID()}@example.test`, emailVerified: true, password: 'password-for-emulator-test',
  });
  await assert.rejects(enroll(uid), { stderr: /linked Google identity/ });
  assert.equal((await database.doc(`memberships/${uid}`).get()).exists, false);

  const { uid: googleUid } = await signInWithGoogle();
  await getAdminAuth(adminApp).updateUser(googleUid, { disabled: true });
  await assert.rejects(enroll(googleUid), { stderr: /enabled Firebase UID/ });
  assert.equal((await database.doc(`memberships/${googleUid}`).get()).exists, false);
});

test('concurrent reruns create one scoped synthetic family without rewriting it', async () => {
  const familyMember = await signInWithGoogle();
  const outsider = await signInWithGoogle();
  const results = await Promise.all([enroll(familyMember.uid), enroll(familyMember.uid)]);
  assert.equal(results.filter(({ stdout }) => stdout.includes('Created')).length, 1);
  assert.equal(results.filter(({ stdout }) => stdout.includes('already exists')).length, 1);

  const membership = await getDocFromServer(doc(familyMember.firestore, 'memberships', familyMember.uid));
  const { active, familyId } = membership.data();
  assert.equal(active, true);
  const path = `families/${familyId}/views/today`;
  const view = await getDocFromServer(doc(familyMember.firestore, path));
  assert.equal(view.data().childName, 'Galo Mirim');
  assert.equal(view.data().tasks.length, 3);
  const previous = await database.doc(path).get();

  await enroll(familyMember.uid);
  const current = await database.doc(path).get();
  assert.ok(current.updateTime.isEqual(previous.updateTime));
  await assert.rejects(getDocFromServer(doc(outsider.firestore, path)), { code: 'permission-denied' });
});

test('enrollment leaves a pre-existing membership and household untouched', async () => {
  const { uid } = await signInWithGoogle();
  const membership = database.doc(`memberships/${uid}`);
  const savedMembership = { active: false, familyId: 'existing-family' };
  const existingFamily = database.doc('families/existing-family');
  await membership.create(savedMembership);
  await existingFamily.create({ private: 'Keep existing data' });
  await assert.rejects(enroll(uid), { stderr: /already has a membership/ });
  assert.deepEqual((await membership.get()).data(), savedMembership);
  assert.deepEqual((await existingFamily.get()).data(), { private: 'Keep existing data' });
});

test('two Google sessions can submit, review once and revoke access in an enrolled demo family', async () => {
  const parent = await signInWithGoogle();
  const child = await signInWithGoogle();
  await enroll(parent.uid);
  const dayId = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  await publishTaskDay(adminApp, parent.uid, dayId);
  const familyId = (await database.doc('memberships/' + parent.uid).get()).get('familyId');
  const permission = { code: 'permission-denied' };
  const key = { familyId, dayId, taskId: 'leitura', submissionId: createSubmissionId() };
  const submit = () => submitTask({ ...key, db: child.firestore, uid: child.uid });
  const approve = client => reviewTaskSubmission({
    ...key, db: client.firestore, uid: client.uid, decision: 'approved',
  });
  const access = (client, role, action) => setDemoAccess(adminApp, {
    owner: parent.uid, uid: client.uid, role, action,
  });
  await assert.rejects(submit(), permission);
  await assert.rejects(access(child, 'reviewer', 'grant'), /distinct Google account/);
  await access(child, 'child', 'grant');
  await access(child, 'child', 'grant');
  await submit();
  await assert.rejects(approve(child), permission);
  await assert.rejects(approve(parent), permission);
  await access(parent, 'reviewer', 'grant');
  assert.equal((await approve(parent)).replayed, false);
  assert.equal((await approve(parent)).replayed, true);
  const today = client => getDocFromServer(doc(client.firestore, 'families', familyId, 'views', 'today'));
  assert.equal((await today(child)).get('starBalance'), 21);
  assert.equal((await today(parent)).get('starBalance'), 21);
  await access(parent, 'reviewer', 'revoke');
  await assert.rejects(approve(parent), permission);
  await access(child, 'child', 'revoke');
  await assert.rejects(today(child), permission);
  await assert.rejects(submit(), permission);
});

test('access setup preserves a Google account already enrolled in another family', async () => {
  const owner = await signInWithGoogle();
  const other = await signInWithGoogle();
  await Promise.all([enroll(owner.uid), enroll(other.uid)]);
  const ref = database.doc('memberships/' + other.uid);
  const before = await ref.get();
  for (const action of ['grant', 'revoke']) {
    await assert.rejects(setDemoAccess(adminApp, {
      owner: owner.uid, uid: other.uid, role: 'child', action,
    }), /different or unrecognized membership/);
    assert.ok((await ref.get()).updateTime.isEqual(before.updateTime));
  }
});
