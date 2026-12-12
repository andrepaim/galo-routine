import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { FieldPath, Timestamp } from 'firebase-admin/firestore';
import { encode, ensure } from './archive.mjs';

const names = /^[A-Za-z0-9_-]{1,128}$/;
const householdId = /^[A-Za-z0-9_-]{1,80}$/;
const marker = 'private/restoreInProgress';
const nestedCollections = ['tasks', 'scheduledSnapshots', 'completions', 'submissions', 'private'];
const topCollections = [
  'memberDirectory', 'views', 'newsHistory', 'rewardOffers', 'rewardCatalog', 'rewardRequests',
  'rewardRequestHistory', 'rewardLedger', 'rewardRefunds', 'reviewers', 'routineTasks', 'taskDays', 'taskLedger',
];
const isMembership = path => path.startsWith('memberships/');
const digest = value => createHash('sha256').update(JSON.stringify(encode(value))).digest('hex');
const matches = (a, b) => isDeepStrictEqual(encode(a), encode(b));
const dormant = 'Restore requires an empty household and unused UIDs, or an interrupted restore of this exact archive.';

function familyRoot(id) {
  ensure(typeof id === 'string' && householdId.test(id), 'Set a valid household ID.');
  return 'families/' + id;
}

// A recurring submission can have no taskDay or task document. Name-bounded
// collection groups still find its receipt and proof under those missing parents.
// "!" sorts before every legal family-ID suffix, including "-" and digits.
function within(db, root, collection) {
  const key = FieldPath.documentId();
  return db.collectionGroup(collection)
    .where(key, '>=', db.doc(root)).where(key, '<', db.doc(root + '!'));
}

async function readScoped(db, id) {
  const root = familyRoot(id);
  const family = db.doc(root);
  const direct = new Set([...topCollections, ...(await family.listCollections()).map(collection => collection.id)]);
  const queries = [
    db.collection('memberships').where('familyId', '==', id),
    ...[...direct].filter(key => !nestedCollections.includes(key)).map(key => family.collection(key)),
    ...nestedCollections.map(key => within(db, root, key)),
  ];
  return db.runTransaction(async transaction => {
    const header = await transaction.get(family);
    const records = {};
    if (header.exists) records[root] = header.data();
    for (const query of queries) {
      const result = await transaction.get(query);
      for (const row of result.docs) {
        ensure(row.ref.path.startsWith(root + '/') || isMembership(row.ref.path));
        records[row.ref.path] = row.data();
      }
    }
    return { records, at: header.readTime };
  }, { readOnly: true });
}

async function identities(auth, records) {
  const bindings = {};
  for (const [path, data] of Object.entries(records)) {
    if (!isMembership(path) || !data.active) continue;
    const uid = path.slice('memberships/'.length);
    const user = await auth.getUser(uid);
    const google = user.providerData.find(provider => provider.providerId === 'google.com');
    ensure(google?.uid && user.emailVerified && !user.disabled, 'An active account needs Google identity verification.');
    bindings[path] = google.uid;
  }
  return bindings;
}

export function validateSnapshot(snapshot, project, id) {
  const root = familyRoot(id);
  ensure(snapshot?.version === 1 && snapshot.project === project && snapshot.id === id && snapshot.at instanceof Timestamp,
    'Archive does not match the selected household, project or format.');
  const { records, bindings } = snapshot;
  const { kind, ownerUid } = records[root] ?? {};
  ensure(['spark-demo-v1', 'spark-family-v1'].includes(kind) && typeof ownerUid === 'string' && names.test(ownerUid) &&
    records['memberships/' + ownerUid]?.active === true, 'Missing household or owner.');
  const today = records[root + '/views/today'];
  ensure(today && typeof today.childName === 'string' && Number.isInteger(today.starBalance)
    && today.starBalance >= 0 && today.starBalance <= 1_000_000 && Array.isArray(today.tasks),
  'Invalid household summary.');
  ensure(!records[root + '/' + marker], 'A restore is already in progress.');
  for (const [path, data] of Object.entries(records)) {
    const parts = path.split('/');
    ensure(parts.length % 2 === 0 && parts.every(part => names.test(part)) && data && typeof data === 'object');
    if (isMembership(path)) {
      ensure(parts.length === 2 && data.familyId === id && typeof data.active === 'boolean');
      if (data.active) ensure(typeof bindings[path] === 'string' && bindings[path].length > 0);
    } else {
      ensure(path === root || path.startsWith(root + '/'), 'Archive contains out-of-scope documents.');
    }
    if (parts[4] === 'completions' && data.status === 'pending' && data.hasProof) {
      const receipt = root + '/taskDays/' + parts[3] + '/tasks/' + parts[5] + '/submissions/' + data.submissionId;
      ensure(records[receipt]?.hasProof === true && records[receipt + '/private/proof'], 'Missing pending task proof.');
    }
  }
}

export async function capture({ db, auth, id, project }) {
  const { records, at } = await readScoped(db, id);
  const snapshot = { version: 1, project, id, at, records, bindings: await identities(auth, records) };
  validateSnapshot(snapshot, project, id);
  return snapshot;
}

async function validateDestination({ db, auth, id }, snapshot, token) {
  ensure(matches(snapshot.bindings, await identities(auth, snapshot.records)), 'Google identity mismatch.');
  const root = familyRoot(id);
  const stagingPath = root + '/' + marker;
  const { records } = await readScoped(db, id);
  const resumed = records[stagingPath]?.digest === token;
  ensure(!records[root] && (resumed || !Object.keys(records).length), dormant);
  for (const [path, data] of Object.entries(records)) {
    if (path === stagingPath) continue;
    ensure(!isMembership(path) && snapshot.records[path] && matches(snapshot.records[path], data), dormant);
  }
  const references = Object.keys(snapshot.records).filter(isMembership).map(path => db.doc(path));
  ensure(references.length <= 400, 'Too many memberships for atomic access restoration.');
  ensure((await db.getAll(...references)).every(doc => !doc.exists), dormant);
  const offers = await db.collection('familyInvites').where('familyId', '==', id).limit(1).get();
  ensure(offers.empty, 'Cancel outstanding invitations before restoration.');
  return { resumed, records, stagingPath };
}

export async function restore(target, snapshot, apply) {
  const { db, project, id } = target;
  validateSnapshot(snapshot, project, id);
  const token = digest(snapshot);
  const { resumed, records, stagingPath } = await validateDestination(target, snapshot, token);
  const root = familyRoot(id);
  const all = Object.entries(snapshot.records);
  const stage = all.filter(([path]) => path !== root && !isMembership(path));
  const summary = { action: 'restore', documents: all.length, resumed, applied: false, token };
  if (apply === undefined) return summary;
  ensure(apply === token, 'Restore plan changed. Run a new dry run.');

  // The last atomic batch exposes the restored family. An interruption during
  // creation leaves it inaccessible. Only this same verified snapshot can resume.
  const flag = db.doc(stagingPath);
  if (!resumed) await flag.create({ digest: token });
  let batch = db.batch(), count = 0, bytes = 0;
  for (const [path, data] of stage) {
    if (records[path]) continue;
    const size = Buffer.byteLength(JSON.stringify(encode(data)));
    if (count && (count >= 300 || bytes + size > 4_000_000)) {
      await batch.commit();
      batch = db.batch();
      count = 0;
      bytes = 0;
    }
    batch.create(db.doc(path), data);
    bytes += size;
    count++;
  }
  if (count) await batch.commit();
  const verified = await validateDestination(target, snapshot, token);
  ensure(verified.resumed && stage.every(([path]) => verified.records[path]), 'Staged records are incomplete.');
  await db.runTransaction(async tx => {
    ensure((await tx.get(flag)).get('digest') === token, dormant);
    for (const [path, data] of all) {
      if (path === root || isMembership(path)) tx.create(db.doc(path), data);
    }
    tx.delete(flag);
  });
  const check = await readScoped(db, id);
  ensure(matches(check.records, snapshot.records), 'Restore committed but contents changed. Verify before reopening.');
  return { ...summary, applied: true };
}

const retention = 30 * 24 * 60 * 60 * 1000;

async function proofEligibility(tx, db, proof, expected) {
  const parts = proof.path.split('/');
  const [file, receipt, completion] = await tx.getAll(
    proof, db.doc(parts.slice(0, 8).join('/')), db.doc(parts.slice(0, 4).join('/') + '/completions/' + parts[5]),
    { fieldMask: ['createdAt', 'hasProof', 'submissionId', 'status', 'reviewedAt'] },
  );
  const cutoff = file.readTime.toMillis() - retention;
  const created = receipt.get('createdAt');
  if (!file.exists || (expected && !file.updateTime.isEqual(expected)) ||
      receipt.get('hasProof') !== true || !(created instanceof Timestamp) || created.toMillis() >= cutoff) return null;
  if (completion.exists) {
    const current = completion.get('submissionId');
    if (!names.test(current) || typeof current !== 'string') return null;
    if (current === parts[7]) {
      const reviewed = completion.get('reviewedAt');
      if (!['approved', 'rejected'].includes(completion.get('status')) ||
          !(reviewed instanceof Timestamp) || reviewed.toMillis() >= cutoff) return null;
    }
  }
  // No current completion means withdrawal. A different submission superseded
  // the old one. Neither exposes a closing timestamp, so age starts at receipt.
  return { path: proof.path, version: file.updateTime };
}

export async function cleanup({ db, id, project }, apply) {
  const root = familyRoot(id);
  const scope = new RegExp('^' + root + '/taskDays/[0-9]{4}-[0-9]{2}-[0-9]{2}/tasks/[A-Za-z0-9_-]{1,80}/submissions/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/private/proof$');
  ensure((await db.doc(root).get()).exists, 'Household missing.');
  const files = (await within(db, root, 'private').select().get()).docs.filter(file => scope.test(file.ref.path));
  const eligible = [];
  for (const file of files) {
    const item = await db.runTransaction(tx => proofEligibility(tx, db, file.ref), { readOnly: true });
    if (item) eligible.push(item);
  }
  const token = digest({ action: 'cleanup', project, id, eligible });
  const report = { action: 'cleanup', examined: files.length, eligible: eligible.length, deleted: 0, token };
  if (apply === undefined) return report;
  ensure(token === apply, 'Cleanup plan changed. Run a new dry run.');
  for (const item of eligible) {
    const removed = await db.runTransaction(async tx => {
      const proof = db.doc(item.path);
      if (!await proofEligibility(tx, db, proof, item.version)) return false;
      tx.delete(proof);
      return true;
    });
    if (removed) report.deleted++;
  }
  return report;
}
