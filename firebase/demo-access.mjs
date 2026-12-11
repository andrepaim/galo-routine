import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { demoFamilyId, demoKind, requireDemoTester } from './enroll-demo.mjs';
import { validateDemoTarget } from './demo-target.mjs';

// Review is an explicit grant to the synthetic household owner. A child's
// separate Google identity can submit and undo requests in that household.
export async function setDemoAccess(app, { owner, uid, role, action }) {
  validateDemoTarget(app.options.projectId, owner);
  validateDemoTarget(app.options.projectId, uid);
  if (!['child', 'reviewer'].includes(role) || !['grant', 'revoke'].includes(action)) {
    throw Error('Specify --role child|reviewer and --action grant|revoke.');
  }
  if ((role === 'reviewer') !== (owner === uid)) {
    throw Error('Use the enrolled owner for reviewer access and a distinct Google account for a child.');
  }
  // Revocation must still work if an identity has been disabled or deleted.
  if (action === 'grant') {
    await requireDemoTester(app, owner);
    if (owner !== uid) await requireDemoTester(app, uid);
  }

  const db = getFirestore(app);
  const familyId = demoFamilyId(owner);
  const family = db.doc('families/' + familyId);
  const membership = db.doc('memberships/' + uid);
  const ownerMembership = db.doc('memberships/' + owner);
  const reviewer = family.collection('reviewers').doc(uid);
  return db.runTransaction(async tx => {
    const [household, enrolledOwner, member, grant] = await tx.getAll(family, ownerMembership, membership, reviewer);
    if (household.get('kind') !== demoKind || household.get('ownerUid') !== owner ||
        enrolledOwner.get('familyId') !== familyId || (action === 'grant' && enrolledOwner.get('active') !== true)) {
      throw Error('The specified owner does not control this enrolled synthetic household.');
    }
    if (member.exists && (member.get('familyId') !== familyId || typeof member.get('active') !== 'boolean' ||
        Object.keys(member.data()).length !== 2)) {
      throw Error('This UID has a different or unrecognized membership.');
    }
    if (role === 'reviewer') {
      if (action === 'revoke') {
        if (grant.exists) tx.delete(reviewer);
      } else if (!grant.exists || grant.get('active') !== true || Object.keys(grant.data()).length !== 1) {
        tx.set(reviewer, { active: true });
      }
    } else if (action === 'grant') {
      if (grant.exists) throw Error('The child account has an existing reviewer record. Verify that record first.');
      if (member.get('active') !== true) tx.set(membership, { familyId, active: true });
    } else {
      if (member.get('active') === true) tx.update(membership, { active: false });
      if (grant.exists) tx.delete(reviewer);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: Object.fromEntries(
      ['project', 'owner', 'uid', 'role', 'action'].map(key => [key, { type: 'string' }])
    ) });
    validateDemoTarget(values.project, values.owner);
    validateDemoTarget(values.project, values.uid);
    const app = initializeApp({ projectId: values.project });
    try {
      await setDemoAccess(app, values);
      console.log('Synthetic household access updated.');
    } finally { await deleteApp(app); }
  } catch (error) {
    console.error('Access update failed:', error.message);
    process.exitCode = 1;
  }
}
