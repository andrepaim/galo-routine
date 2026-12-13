import {
  collection, doc, getDocFromServer, getDocsFromServer, increment, query, runTransaction,
  serverTimestamp, where, writeBatch,
} from 'firebase/firestore';
import { reviewTaskSubmission } from '../../firebase/task-commands.mjs';

const read = async ref => (await getDocFromServer(ref)).data();
const list = async ref => (await getDocsFromServer(ref)).docs.map(item => ({ ...item.data(), id: item.id }));
const assertCurrent = valid => { if (!valid()) throw Error('Session expired'); };

export function parentData(db, familyId, user, valid) {
  const uid = user.uid;
  const family = doc(db, 'families', familyId);
  const path = (...segments) => doc(family, ...segments);
  const rows = key => list(collection(family, key));
  const member = id => doc(db, 'memberships', id);

  async function saveTemplate(action, reward) {
    const { type, revision, name, emoji, starValue, weekdays, startTime, starCost, description, stock } = action;
    const id = (reward ? action.rewardId : action.taskId) ?? action.requestId;
    const ref = path(reward ? 'rewardCatalog' : 'routineTasks', id);
    await runTransaction(db, async tx => {
      const old = (await tx.get(ref)).data();
      assertCurrent(valid);
      if ((old?.revision ?? 0) !== revision || old?.archived) throw Error('Revision conflict');
      if (type.startsWith('archive') && old) {
        tx.update(ref, { archived: true, revision: revision + 1 });
        return;
      }
      if (type.startsWith('archive')) {
        // A prize published before the managed catalog has no catalog document yet. Archive it by
        // creating one at its published price, as the rules require and as Android does.
        if (!reward) throw Error('Revision conflict');
        const published = (await tx.get(path('rewardOffers', id))).data();
        const view = (await tx.get(path('views', 'rewards'))).data();
        const item = Array.isArray(view?.items) ? view.items.find(row => row?.id === id) : undefined;
        if (!item || !Number.isSafeInteger(published?.starCost)) throw Error('Revision conflict');
        tx.set(ref, {
          name: item.name, emoji: typeof item.emoji === 'string' && item.emoji.trim() ? item.emoji : '🎁',
          description: typeof item.description === 'string' ? item.description : '',
          starCost: published.starCost, archived: true, revision: revision + 1,
        });
        return;
      }
      const fields = { name, emoji, archived: false, revision: revision + 1 };
      if (reward) {
        Object.assign(fields, { starCost, description });
        if (stock != null || old?.stock != null) fields.stock = stock ?? null;
      } else Object.assign(fields, { starValue, weekdays, startTime });
      if (old?.matchDay || action.matchDay) fields.matchDay = old?.matchDay || action.matchDay;
      tx.set(ref, fields);
    });
  }

  async function reviewReward({ rewardId, rewardRequestId: requestId, decision }) {
    const ref = path('rewardRequests', rewardId);
    const [before, status, actor] = {
      approve: ['pending', 'approved', 'reviewed'], decline: ['pending', 'declined', 'reviewed'],
      deliver: ['approved', 'delivered', 'delivered'], refund: ['approved', 'refunded', 'refunded'],
    }[decision];
    await runTransaction(db, async tx => {
      const request = (await tx.get(ref)).data();
      if (request?.requestId !== requestId) throw Error('Different request');
      if (request.status === status && request[actor + 'By'] === uid) return;
      if (request.status !== before) throw Error('Stale status');
      const refund = decision === 'refund';
      if (refund || decision === 'approve') {
        const catalog = path('rewardCatalog', rewardId);
        const offer = (await tx.get(catalog)).data();
        const debit = path('rewardLedger', requestId);
        const receipt = refund ? path('rewardRefunds', requestId) : debit;
        if ((await tx.get(receipt)).exists()) throw Error('Duplicate receipt');
        const prior = refund ? (await tx.get(debit)).data() : undefined;
        if (refund && prior?.rewardId !== rewardId) throw Error('Missing debit');
        const stars = refund ? prior.stars :
          request.offer?.starCost ?? (await tx.get(path('rewardOffers', rewardId))).get('starCost');
        const today = path('views', 'today');
        const balance = (await tx.get(today)).get('starBalance');
        if (!Number.isInteger(stars) || (!refund && balance < stars)) throw Error('Balance');
        const pointer = { rewardId, requestId };
        const ledger = { ...pointer, stars, [actor + 'By']: uid, createdAt: serverTimestamp() };
        if (refund ? prior.stockConsumed : offer?.stock != null) {
          if (!Number.isInteger(offer?.stock) || (!refund && !offer.stock)) throw Error('Stock');
          tx.update(catalog, { stock: offer.stock + (refund ? 1 : -1), revision: offer.revision + 1 });
          if (!refund) ledger.stockConsumed = true;
        }
        tx.set(path('private', 'rewardApproval'), refund ? { ...pointer, kind: 'refund' } : pointer);
        tx.set(receipt, ledger);
        tx.update(today, { starBalance: increment(refund ? stars : -stars) });
      }
      assertCurrent(valid);
      tx.update(ref, { status, [actor + 'By']: uid, [actor + 'At']: serverTimestamp() });
    });
  }

  return {
    async owner() {
      try { return (await read(family))?.ownerUid === uid; }
      catch (error) { if (error.code === 'permission-denied') return false; throw error; }
    },
    async tasks(day) {
      const daily = path('taskDays', day);
      const pending = await list(query(collection(daily, 'completions'), where('status', '==', 'pending')));
      return Promise.all(pending.map(async ({ id, submissionId, submittedAt, hasProof }) => {
        const assignment = await read(doc(daily, 'scheduledSnapshots', id)) ?? await read(doc(daily, 'tasks', id));
        return { id, submissionId, submittedAt: submittedAt.toDate().toISOString(), hasProof,
          name: assignment.name, starValue: assignment.starValue, emoji: assignment.emoji };
      }));
    },
    async proof({ day, taskId, submissionId }) {
      const data = await read(path('taskDays', day, 'tasks', taskId, 'submissions', submissionId, 'private', 'proof'));
      return { note: data?.note, preview: data?.photo && 'data:image/jpeg;base64,' + data.photo.toBase64() };
    },
    async manager(reward) {
      if (!reward) return { items: await rows('routineTasks') };
      const [items, pending, previous, legacy] = await Promise.all([
        rows('rewardCatalog'), rows('rewardRequests'), rows('rewardRequestHistory'), read(path('views', 'rewards')),
      ]);
      for (const item of legacy?.items ?? []) {
        if (!items.some(row => row.id === item.id)) items.push({ ...item, archived: false, revision: 0 });
      }
      const requests = [...pending, ...previous].map(row => {
        const id = row.rewardId ?? row.id;
        const offer = row.offer ?? items.find(item => item.id === id);
        return { ...offer, id, requestId: row.requestId, status: row.status, requestedAt: row.requestedAt.toDate().toISOString() };
      }).sort((a,b) => b.requestedAt.localeCompare(a.requestedAt));
      return { items: items.map(row => ({ ...row, stock: row.stock ?? undefined })), requests };
    },
    async roster(childName) {
      const [profile, roles, directory, members] = await Promise.all([
        read(path('views', 'player')), rows('reviewers'), rows('memberDirectory'),
        list(query(collection(db, 'memberships'), where('familyId', '==', familyId), where('active', '==', true))),
      ]);
      return { player: profile ?? { name: childName, nickname: '', avatar: '⚽', revision: 0 },
        members: members.map(({ id }) => ({ uid: id, owner: id === uid, parent: roles.some(r => r.id === id && r.active),
          email: id === uid ? user.email : directory.find(r => r.id === id)?.email })) };
    },
    async write(action) {
      assertCurrent(valid);
      switch (action.type) {
        case 'reviewTask':
          return reviewTaskSubmission({ db, uid, familyId, taskId: action.taskId, dayId: action.day,
            submissionId: action.submissionId, decision: action.approve ? 'approved' : 'rejected', valid });
        case 'saveRoutineTask': case 'archiveRoutineTask': return saveTemplate(action, false);
        case 'saveReward': case 'archiveReward': return saveTemplate(action, true);
        case 'reviewReward': return reviewReward(action);
        case 'invite': {
          const ref = doc(db, 'familyInvites', action.email);
          const batch = writeBatch(db);
          if (action.cancel) batch.delete(ref);
          else batch.set(ref, { id: action.requestId, familyId, ownerUid: uid, inviter: user.email,
            parent: action.parent, createdAt: serverTimestamp() });
          return batch.commit();
        }
        case 'savePlayer': {
          const { name, nickname, avatar, revision } = action;
          return writeBatch(db).set(path('views', 'player'), { name, nickname, avatar, revision: revision + 1 }).commit();
        }
        case 'removeMember':
          if (uid === action.uid) throw Error('Cannot remove owner');
          return runTransaction(db, async tx => {
            const role = path('reviewers', action.uid);
            const entry = path('memberDirectory', action.uid);
            const [parent, named] = await Promise.all([tx.get(role), tx.get(entry)]);
            assertCurrent(valid);
            if (parent.exists()) tx.delete(role);
            if (named.exists()) tx.delete(entry);
            tx.update(member(action.uid), { active: false, removedAt: serverTimestamp() });
          });
        default: throw Error('Unknown parent action');
      }
    },
  };
}
