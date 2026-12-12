import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { after, before, test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { initializeApp as openClient, deleteApp as stopClient } from 'firebase/app';
import { connectAuthEmulator, getAuth as clientAuth, GoogleAuthProvider, signInWithCredential } from 'firebase/auth';
import { privateRead, seal, unseal, writeArchive } from '../ops/archive.mjs';
import { capture, cleanup, restore, validateSnapshot } from '../ops/household.mjs';

const project = 'demo-galo-spark';
let app;
let db;
let auth;

before(() => {
  assert.ok([process.env.FIREBASE_AUTH_EMULATOR_HOST, process.env.FIRESTORE_EMULATOR_HOST]
    .every(value => /^127\.0\.0\.1:\d+$/.test(value)), 'Run in local emulators.');
  app = initializeApp({ projectId: project });
  db = getFirestore(app);
  auth = getAuth(app);
});
after(async () => { if (app) await deleteApp(app); });

async function setup() {
  const id = randomUUID();
  const client = openClient({ apiKey: 'demo-api-key', projectId: project }, id);
  let ownerUid;
  try {
    const session = clientAuth(client);
    connectAuthEmulator(session, 'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST, { disableWarnings: true });
    const google = GoogleAuthProvider.credential(JSON.stringify({
      sub: id, email: id + '@example.test', email_verified: true,
    }));
    ownerUid = (await signInWithCredential(session, google)).user.uid;
  } finally {
    await stopClient(client);
  }
  const root = 'families/' + id;
  const records = {
    [root]: { kind: 'spark-family-v1', ownerUid },
    [root + '/views/today']: { childName: 'Private test fixture', starBalance: 8, tasks: [] },
    [root + '/reviewers/' + ownerUid]: { active: true },
    [root + '/private/taskApproval']: { dayId: '2026-01-01', taskId: 'reading' },
    ['memberships/' + ownerUid]: { active: true, familyId: id },
    ['memberships/' + randomUUID()]: { active: false, familyId: id, removedAt: Timestamp.now() },
  };
  await Promise.all(Object.entries(records).map(([path, data]) => db.doc(path).set(data)));
  return { id, root, ownerUid, project, db, auth };
}

async function attach({ root, ownerUid }, task, state, recent = false) {
  const submissionId = randomUUID();
  const day = root + '/taskDays/2026-01-01';
  const receipt = day + '/tasks/' + task + '/submissions/' + submissionId;
  const proof = receipt + '/private/proof';
  const completion = day + '/completions/' + task;
  const old = Timestamp.fromMillis(Date.now() - 60 * 86400000);
  const createdAt = recent ? Timestamp.now() : old;
  const batch = db.batch();
  batch.set(db.doc(receipt), { createdAt, submittedBy: ownerUid, hasProof: true });
  batch.set(db.doc(proof), { note: 'Confidential', photo: Buffer.from([255, 216, 255, 217, 217]) });
  if (state !== 'withdrawn') {
    batch.set(db.doc(completion), {
      status: state, submittedBy: ownerUid, hasProof: true, submissionId, submittedAt: createdAt,
      ...(state === 'pending' ? {} : { reviewedAt: createdAt, reviewedBy: ownerUid }),
    });
  }
  await batch.commit();
  return { receipt, proof, completion };
}

test('private archives are authenticated, typed and refuse permissive keys', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'galo-ops-'));
  try {
    const folder = join(dir, 'backups');
    const file = join(dir, 'key');
    const key = randomBytes(32);
    await mkdir(folder, { mode: 0o700 });
    await writeFile(file, key, { mode: 0o600 });
    const data = { nested: [{ note: 'Private test fixture', time: new Timestamp(1, 123456000), photo: Buffer.from('hello') }] };
    const archive = await writeArchive(folder, file, data);
    assert.equal((await stat(archive)).mode & 0o777, 0o600);
    const bytes = await privateRead(archive);
    assert.ok(!bytes.includes('Private test fixture'));
    assert.deepEqual(unseal(bytes, key), data);
    assert.throws(() => unseal(bytes, randomBytes(32)));
    bytes[32] ^= 1;
    assert.throws(() => unseal(bytes, key));
    await chmod(file, 0o644);
    await assert.rejects(privateRead(file, true));
    assert.deepEqual(await readFile(file), key);
  } finally {
    await rm(dir, { recursive: true });
  }
});

test('snapshot, empty-target guard and verified recovery include missing-parent receipts and exact proof bytes', async () => {
  const target = await setup();
  const { proof } = await attach(target, 'reading', 'pending');
  const other = target.root + '-other/taskDays/day/completions/foreign';
  await db.doc(other).set({ foreign: true });
  const key = randomBytes(32);
  const snapshot = unseal(seal(await capture(target), key), key);
  assert.ok(Buffer.isBuffer(snapshot.records[proof].photo));
  assert.ok(!snapshot.records[other]);
  assert.throws(() => validateSnapshot(snapshot, 'wrong-project', target.id));
  assert.throws(() => validateSnapshot(snapshot, project, 'wrong-family'));
  assert.throws(() => validateSnapshot({ ...snapshot, records: { ...snapshot.records, [other]: {} } }, project, target.id));
  await assert.rejects(restore(target, snapshot), /empty household/);
  await Promise.all(Object.keys(snapshot.records).map(path => db.doc(path).delete()));
  const dry = await restore(target, snapshot);
  assert.equal(dry.applied, false);
  assert.equal((await db.doc(proof).get()).exists, false);
  await assert.rejects(restore(target, snapshot, 'old-token'), /plan changed/);
  const changed = { ...snapshot, bindings: { ...snapshot.bindings, ['memberships/' + target.ownerUid]: 'other' } };
  await assert.rejects(restore(target, changed), /identity mismatch/);
  const result = await restore(target, snapshot, dry.token);
  assert.equal(result.applied, true);
  assert.deepEqual((await capture(target)).records, snapshot.records);
  await assert.rejects(restore(target, snapshot, dry.token), /empty household/);
});

test('staged recovery resumes only after comparing the records already written', async () => {
  const target = await setup();
  const snapshot = await capture(target);
  const path = target.root + '/views/today';
  await Promise.all(Object.keys(snapshot.records).map(key => db.doc(key).delete()));
  const dry = await restore(target, snapshot);
  await db.doc(target.root + '/private/restoreInProgress').create({ digest: dry.token });
  await db.doc(path).create({ unrelated: true });
  await assert.rejects(restore(target, snapshot, dry.token), /empty household/);
  await db.doc(path).set(snapshot.records[path]);
  assert.equal((await restore(target, snapshot, dry.token)).resumed, true);
  assert.deepEqual((await capture(target)).records, snapshot.records);
});

test('cleanup needs a fresh plan and preserves pending proofs, recently reviewed records, and all receipts', async () => {
  const target = await setup();
  const approved = await attach(target, 'a', 'approved');
  const pending = await attach(target, 'b', 'pending');
  const recent = await attach(target, 'c', 'rejected', true);
  const withdrawn = await attach(target, 'd', 'withdrawn');
  const dry = await cleanup(target);
  assert.equal(dry.examined, 4);
  assert.equal(dry.eligible, 2);
  assert.equal(dry.deleted, 0);
  assert.equal((await db.doc(approved.proof).get()).exists, true);
  await db.doc(approved.completion).update({ status: 'pending' });
  await assert.rejects(cleanup(target, dry.token), /plan changed/);
  const updated = await cleanup(target);
  assert.equal((await cleanup(target, updated.token)).deleted, 1);
  for (const item of [approved, pending, recent, withdrawn]) {
    assert.equal((await db.doc(item.receipt).get()).exists, true);
    assert.equal((await db.doc(item.proof).get()).exists, item !== withdrawn);
  }
  assert.equal((await db.doc(target.root + '/private/taskApproval').get()).exists, true);
});


test('operator CLI creates a verified file and never prints account or family values', async () => {
  const target = await setup();
  const dir = await mkdtemp(join(tmpdir(), 'galo-cli-'));
  try {
    const folder = join(dir, 'archives');
    const key = join(dir, 'key');
    await mkdir(folder, { mode: 0o700 });
    await writeFile(key, randomBytes(32), { mode: 0o600 });
    const env = {
      ...process.env, GALO_SPARK_PROJECT_ID: project, GALO_SPARK_FAMILY_ID: target.id,
      GALO_BACKUP_KEY_FILE: key, GALO_BACKUP_DIR: folder,
    };
    const script = fileURLToPath(new URL('../ops/spark-ops.mjs', import.meta.url));
    const run = async (...args) => {
      const { stdout } = await promisify(execFile)(process.execPath, [script, ...args], { env });
      assert.ok(![target.ownerUid, target.id, 'Private test fixture'].some(value => stdout.includes(value)));
      return JSON.parse(stdout);
    };
    assert.equal((await run('backup')).verified, true);
    const files = await readdir(folder);
    assert.equal(files.length, 1);
    const archive = join(folder, files[0]);
    assert.equal((await run('verify', archive)).verified, true);
    await assert.rejects(run('restore', archive), { stderr: /empty household/ });
    await assert.rejects(run('cleanup', '--apply', 'true'), { stderr: /Usage/ });
    assert.equal((await run('cleanup')).deleted, 0);
    env.GALO_SPARK_PROJECT_ID = 'galo-routine-spark';
    await assert.rejects(run('backup'), { stderr: /local emulators/ });
  } finally {
    await rm(dir, { recursive: true });
  }
});
