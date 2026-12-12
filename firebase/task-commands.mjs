import { doc, getDocFromServer, increment, runTransaction, serverTimestamp } from 'firebase/firestore';
import { isRoutineTaskDue, parseRoutineTask, routineDayId, scheduledFields } from './routine-schedule.mjs';

const PATH_ID = /^[A-Za-z0-9_-]{1,80}$/;
const DAY_ID = /^\d{4}-\d{2}-\d{2}$/;
const SUBMISSION_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export class TaskCommandError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.name = 'TaskCommandError';
    this.code = code;
  }
}

// The caller keeps this ID with its action until it receives a definitive response.
export function createSubmissionId() {
  return globalThis.crypto.randomUUID();
}

function isDayId(dayId) {
  if (typeof dayId !== 'string' || !DAY_ID.test(dayId)) return false;
  const date = new Date(`${dayId}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(dayId);
}

async function taskTransaction(options, change, { requiresReviewer = false } = {}) {
  const { db, uid, familyId, dayId, taskId, submissionId } = options ?? {};
  if (!db || typeof uid !== 'string' || !uid || uid.length > 128 || uid.includes('/')
    || uid === '.' || uid === '..' || /^__.*__$/.test(uid)
    || typeof familyId !== 'string' || !PATH_ID.test(familyId)
    || !isDayId(dayId) || typeof taskId !== 'string' || !PATH_ID.test(taskId)
    || typeof submissionId !== 'string' || !SUBMISSION_ID.test(submissionId)) {
    throw new TaskCommandError('invalid-argument', 'Provide a Firestore client, UID, family, day, task, and submission ID.');
  }

  try {
    const family = doc(db, 'families', familyId);
    const day = doc(family, 'taskDays', dayId);
    const task = doc(day, 'tasks', taskId);
    const refs = {
      family,
      task,
      template: doc(family, 'routineTasks', taskId),
      snapshot: doc(day, 'scheduledSnapshots', taskId),
      completion: doc(day, 'completions', taskId),
      receipt: doc(task, 'submissions', submissionId),
    };

    async function authorizedTransaction() {
      const member = (await getDocFromServer(doc(db, 'memberships', uid))).data();
      if (member?.active !== true || member.familyId !== familyId) {
        throw new TaskCommandError('permission-denied', 'Active family membership is required.');
      }
      if (requiresReviewer) {
        const reviewer = (await getDocFromServer(doc(family, 'reviewers', uid))).data();
        if (reviewer?.active !== true) {
          throw new TaskCommandError('permission-denied', 'Active reviewer access is required.');
        }
      }
      return runTransaction(db, async (transaction) => {
        const result = await change(transaction, refs, { uid, dayId, taskId, submissionId });
        if (options.valid && !options.valid()) throw new TaskCommandError("permission-denied", "Reviewer session expired.");
        preparedWrite = !result.replayed;
        return result;
      });
    }

    let preparedWrite = false;
    try {
      return await authorizedTransaction();
    } catch (error) {
      if (!preparedWrite || error.code !== 'permission-denied') throw error;
      // A racing commit can fail the rules before Firestore checks its read versions.
      // Read current state once more to recover a replay or report the state conflict.
      return await authorizedTransaction();
    }
  } catch (error) {
    if (error instanceof TaskCommandError || typeof error?.code !== 'string') throw error;
    throw new TaskCommandError(error.code, error.message, { cause: error });
  }
}

export function submitTask(options) {
  return taskTransaction(options, async (transaction, refs, { uid, dayId, submissionId }) => {
    const receipt = await transaction.get(refs.receipt);
    if (receipt.data()?.submittedBy === uid) {
      return { submissionId, status: 'submitted', replayed: true };
    }

    const [completion, template, snapshot] = await Promise.all([
      transaction.get(refs.completion), transaction.get(refs.template), transaction.get(refs.snapshot),
    ]);
    const current = completion.data();
    if (current && current.status !== 'rejected') {
      throw new TaskCommandError('submission-conflict', 'The task already has a pending or approved submission.');
    }

    let assignment;
    let capture = false;
    if (template.exists()) {
      const task = parseRoutineTask(template.data());
      if (dayId !== routineDayId() || !isRoutineTaskDue(task, dayId)) {
        throw new TaskCommandError('permission-denied', 'The routine task is not scheduled for today.');
      }
      capture = !snapshot.exists() && !current;
      if (capture) assignment = scheduledFields(task);
      else if (snapshot.exists()) assignment = snapshot.data();
    }
    assignment ??= (await transaction.get(refs.task)).data();
    if (!assignment) throw new TaskCommandError('not-found', 'The scheduled task is missing.');
    if ((options.expectedName !== undefined && assignment.name !== options.expectedName)
      || (options.expectedStars !== undefined && assignment.starValue !== options.expectedStars)) {
      throw new TaskCommandError('assignment-changed', 'The scheduled task changed before submission.');
    }

    if (capture) transaction.set(refs.snapshot, assignment);
    transaction.set(refs.completion, { status: 'pending', submittedBy: uid, submissionId, submittedAt: serverTimestamp() });
    transaction.set(refs.receipt, { submittedBy: uid, createdAt: serverTimestamp() });
    return { submissionId, status: 'submitted', replayed: false };
  });
}

export function undoTaskSubmission(options) {
  return taskTransaction(options, async (transaction, refs, { uid, submissionId }) => {
    const current = (await transaction.get(refs.completion)).data();
    if (!current) {
      const receipt = (await transaction.get(refs.receipt)).data();
      if (receipt?.submittedBy === uid) return { submissionId, status: 'absent', replayed: true };
      throw new TaskCommandError('stale-submission', 'The submission is missing.');
    }
    if (current.submissionId !== submissionId || current.status !== 'pending') {
      throw new TaskCommandError('stale-submission', 'Only the current pending submission can be undone.');
    }
    if (current.submittedBy !== uid) {
      throw new TaskCommandError('permission-denied', 'Only the submitter can undo this completion.');
    }

    transaction.delete(refs.completion);
    return { submissionId, status: 'absent', replayed: false };
  });
}

export async function reviewTaskSubmission(options) {
  const decision = options?.decision;
  if (decision !== 'approved' && decision !== 'rejected') {
    throw new TaskCommandError('invalid-argument', 'The review decision must be approved or rejected.');
  }

  return taskTransaction(options, async (transaction, refs, { uid, dayId, taskId, submissionId }) => {
    const current = (await transaction.get(refs.completion)).data();
    if (current?.submissionId !== submissionId) {
      throw new TaskCommandError('stale-submission', 'The submission no longer matches the requested review.');
    }
    if (current.status === decision && current.reviewedBy === uid) {
      return { submissionId, status: decision, replayed: true };
    }
    if (current.status !== 'pending') {
      throw new TaskCommandError('review-conflict', 'The current submission has already been reviewed.');
    }

    if (decision === 'approved') {
      const todayRef = doc(refs.family, 'views', 'today');
      const ledgerRef = doc(refs.family, 'taskLedger', `${dayId}_${taskId}`);
      const [snapshot, ledger] = await Promise.all([transaction.get(refs.snapshot), transaction.get(ledgerRef)]);
      const assignment = snapshot.exists() ? snapshot : await transaction.get(refs.task);
      const stars = assignment.data()?.starValue;
      if (ledger.exists() || !Number.isInteger(stars) || stars < 0 || stars > 1000) {
        throw new TaskCommandError('invalid-state', 'The task credit cannot be applied to the current family balance.');
      }

      transaction.set(doc(refs.family, 'private', 'taskApproval'), { dayId, taskId });
      transaction.set(ledgerRef, { dayId, taskId, submissionId, stars, reviewedBy: uid, createdAt: serverTimestamp() });
      transaction.update(todayRef, { starBalance: increment(stars) });
    }
    transaction.update(refs.completion, { status: decision, reviewedBy: uid, reviewedAt: serverTimestamp() });
    return { submissionId, status: decision, replayed: false };
  }, { requiresReviewer: true });
}
