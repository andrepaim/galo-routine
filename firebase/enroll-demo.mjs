import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { isValidDemoUid } from './demo-target.mjs';

export const demoKind = 'spark-demo-v1';
export const today = {
  childName: 'Galo Mirim',
  starBalance: 18,
  tasks: [
    { id: 'mochila', name: 'Arrumar a mochila', starValue: 2, status: 'done' },
    { id: 'leitura', name: 'Ler por 15 minutos', starValue: 3, status: 'pending' },
    { id: 'brinquedos', name: 'Guardar os brinquedos', starValue: 2, status: 'pending' },
  ],
};

export function demoFamilyId(uid) {
  return `spark-demo-${createHash('sha256').update(uid).digest('hex').slice(0, 32)}`;
}

function enrollmentTarget() {
  const { values: { project, uid } } = parseArgs({
    options: { project: { type: 'string' }, uid: { type: 'string' } },
  });
  if (!project?.match(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/) || !isValidDemoUid(uid)) {
    throw new Error('Usage: npm run enroll-demo -- --project PROJECT_ID --uid FIREBASE_UID');
  }

  const authEmulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  const firestoreEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  if (authEmulator !== firestoreEmulator || project.startsWith('demo-') !== authEmulator) {
    throw new Error('Use both Auth and Firestore emulators with a demo-* project, or use cloud credentials with neither emulator host set.');
  }
  return { project, uid };
}

export async function requireDemoTester(app, uid) {
  const user = await getAuth(app).getUser(uid);
  if (user.disabled || !user.emailVerified || !user.providerData.some((provider) => provider.providerId === 'google.com')) {
    throw new Error('Enrollment requires an enabled Firebase UID with a verified email and a linked Google identity.');
  }
}

export async function enrollDemo(app, uid, firestore = getFirestore(app)) {
  await requireDemoTester(app, uid);

  const familyId = demoFamilyId(uid);
  const membership = firestore.doc(`memberships/${uid}`);
  const family = firestore.doc(`families/${familyId}`);
  const view = family.collection('views').doc('today');

  return firestore.runTransaction(async (transaction) => {
    const [savedMembership, savedFamily, savedView] = await transaction.getAll(membership, family, view);
    if (savedMembership.exists) {
      const data = savedMembership.data();
      const isExistingDemo = data.active === true && data.familyId === familyId
        && Object.keys(data).length === 2 && savedFamily.get('kind') === demoKind
        && savedFamily.get('ownerUid') === uid && savedView.exists;
      if (!isExistingDemo) {
        throw new Error('This UID already has a membership. Leave it unchanged and verify its enrollment in the console.');
      }
      return `Demo enrollment already exists in ${app.options.projectId}.`;
    }
    if (savedFamily.exists || savedView.exists) {
      throw new Error('The synthetic family path is occupied. No documents were replaced.');
    }

    transaction.create(membership, { active: true, familyId });
    transaction.create(family, { kind: demoKind, ownerUid: uid });
    transaction.create(view, { ...today, updatedAt: FieldValue.serverTimestamp() });
    return `Created a synthetic Spark household in ${app.options.projectId}.`;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { project, uid } = enrollmentTarget();
    const app = initializeApp({ projectId: project });
    try {
      console.log(await enrollDemo(app, uid));
    } finally {
      await deleteApp(app);
    }
  } catch (error) {
    console.error(`Enrollment failed: ${error.message}`);
    process.exitCode = 1;
  }
}
