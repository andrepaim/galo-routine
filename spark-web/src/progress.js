import {
  collection, doc, getDocFromServer, getDocsFromServer, limit, orderBy, query, startAt, where,
} from 'firebase/firestore';
import { routineDayId, routineWeekday } from '../../firebase/routine-schedule.mjs';

const journals = ['taskLedger', 'rewardLedger', 'rewardRefunds'];
const maxCredits = 128;
const pageSize = 10;

async function overview(family, today) {
  const monday = new Date(today + 'T12:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - (routineWeekday(today) - 1) - 21);
  const { docs } = await getDocsFromServer(query(collection(family, 'taskLedger'),
    where('dayId', '>=', monday.toISOString().slice(0, 10)), where('dayId', '<=', today),
    orderBy('dayId', 'desc'), limit(maxCredits + 1)));
  const days = new Map();
  for (const row of docs.slice(0, maxCredits)) {
    const { dayId, stars } = row.data();
    const summary = days.get(dayId) ?? { day: dayId, count: 0, stars: 0 };
    summary.count++;
    summary.stars += stars;
    days.set(dayId, summary);
  }
  return { today, days: [...days.values()], truncatedThrough: docs[maxCredits]?.get('dayId') };
}

async function entry(family, row) {
  const { dayId, taskId, stars, createdAt, rewardId } = row.data();
  const journal = row.ref.parent.id;
  const type = journal === 'taskLedger' ? 'task' : journal === 'rewardLedger' ? 'reward' : 'refund';
  const read = (...path) => getDocFromServer(doc(family, ...path));
  let name;
  if (type === 'task') {
    const frozen = await read('taskDays', dayId, 'scheduledSnapshots', taskId);
    name = frozen.get('name') ?? (await read('taskDays', dayId, 'tasks', taskId)).get('name');
  } else {
    const current = await read('rewardRequests', rewardId);
    const request = current.get('requestId') === row.id ? current : await read('rewardRequestHistory', row.id);
    name = request.get('offer.name');
  }
  return { type, name, day: dayId, stars, createdAt: createdAt.toMillis() };
}

/** Cursors live only inside the active store. No Firestore references or UIDs go to the UI. */
export function progressReader(db) {
  let scope;
  let starts;
  return async (familyId, action) => {
    const family = doc(db, 'families', familyId);
    const { page } = action;
    if (scope !== action.scope || page <= 1) {
      starts = new Map([[1, new Map()]]);
      scope = action.scope;
    }
    if (page === 0) return overview(family, routineDayId());
    const pages = starts;
    const position = pages.get(page);
    if (!position) throw Error('Missing progress page');
    const pending = page === 1 ? journals : [...position.keys()];
    const results = await Promise.all(pending.map(journal => getDocsFromServer(query(collection(family, journal),
      orderBy('createdAt', 'desc'), ...(position.has(journal) ? [startAt(position.get(journal))] : []),
      limit(pageSize + 1)))));
    const rows = results.flatMap(result => result.docs).sort((a, b) => {
      const left = a.get('createdAt'), right = b.get('createdAt');
      return right.seconds - left.seconds || right.nanoseconds - left.nanoseconds;
    });
    const current = rows.slice(0, pageSize);
    const entries = await Promise.all(current.map(row => entry(family, row)));
    const more = rows.length > pageSize;
    if (more) {
      const next = new Map();
      for (const row of rows.slice(pageSize)) {
        if (!next.has(row.ref.parent.id)) next.set(row.ref.parent.id, row);
      }
      pages.set(page + 1, next);
    }
    return { entries, more };
  };
}
