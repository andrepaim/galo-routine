import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { Timestamp, getFirestore } from 'firebase-admin/firestore';
import calendar from '../backend/src/services/calendar.js';
import { validateDemoTarget } from './demo-target.mjs';
import { demoFamilyId, demoKind, requireDemoTester, today } from './enroll-demo.mjs';

const usage = 'Usage: npm --prefix firebase run publish-task-day -- --project PROJECT_ID --uid FIREBASE_UID --date YYYY-MM-DD';
const { DEFAULT_TIME_ZONE, addDays, dayStart } = calendar;

export function taskDayWindow(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || date < '1900-01-01' || date > '9998-12-31') {
    throw new Error('Specify a São Paulo calendar date (YYYY-MM-DD) between 1900-01-01 and 9998-12-31.');
  }
  const utcDate = new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(utcDate.getTime()) || utcDate.toISOString().slice(0, 10) !== date) {
    throw new Error('Specify a valid São Paulo calendar date (YYYY-MM-DD).');
  }
  return {
    opensAt: Timestamp.fromMillis(dayStart(date, DEFAULT_TIME_ZONE)),
    closesAt: Timestamp.fromMillis(dayStart(addDays(date, 1), DEFAULT_TIME_ZONE)),
  };
}

export function demoAssignments(view) {
  const { childName, starBalance, tasks, updatedAt, ...extraFields } = view ?? {};
  if (childName !== today.childName || !Number.isInteger(starBalance) || starBalance < 0 || starBalance > 1_000_000
    || !Array.isArray(tasks) || tasks.length !== today.tasks.length || Object.keys(extraFields).length > 0
    || (updatedAt !== undefined && !(updatedAt instanceof Timestamp))) {
    throw new Error('The enrolled synthetic Hoje fixture is missing or has unexpected data.');
  }

  const assignments = new Map();
  const sourceTasks = new Map(today.tasks.map(({ id, name, starValue }) => [id, { name, starValue }]));
  for (const task of tasks) {
    const { id, status = 'pending', ...assignment } = task ?? {};
    const expected = sourceTasks.get(id);
    if (!expected || !isDeepStrictEqual(assignment, expected) || (status !== 'pending' && status !== 'done')) {
      throw new Error('The enrolled synthetic Hoje fixture contains an unexpected or unsupported task.');
    }
    sourceTasks.delete(id);
    if (status === 'pending') assignments.set(id, expected);
  }
  return assignments;
}

export async function publishTaskDay(app, uid, date, firestore = getFirestore(app)) {
  validateDemoTarget(app.options.projectId, uid);
  const window = taskDayWindow(date);
  await requireDemoTester(app, uid);

  const familyId = demoFamilyId(uid);
  const membership = firestore.doc(`memberships/${uid}`);
  const family = firestore.doc(`families/${familyId}`);
  const view = family.collection('views').doc('today');
  const day = family.collection('taskDays').doc(date);
  const tasks = day.collection('tasks');

  return firestore.runTransaction(async (transaction) => {
    const [savedMembership, savedFamily, savedView, savedDay] = await transaction.getAll(membership, family, view, day);
    if (!isDeepStrictEqual(savedMembership.data(), { active: true, familyId })
      || !isDeepStrictEqual(savedFamily.data(), { kind: demoKind, ownerUid: uid })) {
      throw new Error('The UID needs an active membership in its own enrolled synthetic Spark family.');
    }
    const assignments = demoAssignments(savedView.data());
    const savedTasks = await transaction.get(tasks.limit(assignments.size + 1));

    if (savedDay.exists || !savedTasks.empty) {
      if (isDeepStrictEqual(savedDay.data(), window) && savedTasks.size === assignments.size
        && savedTasks.docs.every((task) => isDeepStrictEqual(task.data(), assignments.get(task.id)))) {
        return `Task day ${date} already exists in ${app.options.projectId}.`;
      }
      throw new Error(`Task day ${date} has existing data that differs from the requested assignments.`);
    }

    transaction.create(day, window);
    for (const [id, assignment] of assignments) transaction.create(tasks.doc(id), assignment);
    return `Published task day ${date} with ${assignments.size} assignments in ${app.options.projectId}.`;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values: { project, uid, date, help }, tokens } = parseArgs({
      options: {
        project: { type: 'string' }, uid: { type: 'string' }, date: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
      tokens: true,
    });
    if (help && tokens.length === 1) {
      console.log(usage);
    } else {
      if (!project || !uid || !date || tokens.length !== 3) throw new Error('Pass one project, UID and date.');
      const app = initializeApp({ projectId: project });
      try {
        console.log(await publishTaskDay(app, uid, date));
      } finally {
        await deleteApp(app);
      }
    }
  } catch (error) {
    console.error(`Task day publication failed: ${error.message}\n${usage}`);
    process.exitCode = 1;
  }
}
