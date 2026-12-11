import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { demoFamilyId, demoKind, requireDemoTester } from './enroll-demo.mjs';
import { validateDemoTarget } from './demo-target.mjs';
import { parseRoutineTask } from './routine-schedule.mjs';
import { demoAssignments } from './publish-task-day.mjs';

// Carry forward the editable pilot's previously published daily tasks. Never overwrite a parent's edits.
export async function initializeRoutineTemplates(app, owner, db = getFirestore(app)) {
  validateDemoTarget(app.options.projectId, owner);
  await requireDemoTester(app, owner);
  const family = db.doc('families/' + demoFamilyId(owner));
  return db.runTransaction(async tx => {
    const [metadata, membership, today, details] = await tx.getAll(
      family, db.doc('memberships/' + owner), family.collection('views').doc('today'),
      family.collection('views').doc('taskDetails'),
    );
    if (metadata.get('kind') !== demoKind || metadata.get('ownerUid') !== owner ||
        membership.get('familyId') !== family.id || membership.get('active') !== true) {
      throw new Error('Expected an enrolled synthetic household owner.');
    }
    const assignments = demoAssignments(today.data());
    const decoration = new Map((details.get('items') ?? []).map(row => [row.id, row]));
    const targets = [...assignments.keys()].map(id => family.collection('routineTasks').doc(id));
    if (targets.length === 0) return 0;
    const missing = (await tx.getAll(...targets)).filter(doc => !doc.exists);
    for (const doc of missing) {
      const { emoji = '📝', startTime = '' } = decoration.get(doc.id) ?? {};
      const template = parseRoutineTask({ ...assignments.get(doc.id), emoji, startTime,
        weekdays: [1, 2, 3, 4, 5, 6, 7], archived: false, revision: 1 });
      if (!template) throw new Error('Invalid published task details.');
      tx.create(doc.ref, template);
    }
    return missing.length;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: { project, uid } } = parseArgs({ options: { project: { type: 'string' }, uid: { type: 'string' } } });
  validateDemoTarget(project, uid);
  const app = initializeApp({ projectId: project });
  try {
    console.log('Created recurring tasks:', await initializeRoutineTemplates(app, uid));
  } finally {
    await deleteApp(app);
  }
}
