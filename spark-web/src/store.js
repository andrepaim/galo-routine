import { createPanel } from './parent.js';
import {
  collection, connectFirestoreEmulator, doc, getDocFromServer, initializeFirestore, limit, memoryLocalCache,
  onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, terminate
} from 'firebase/firestore';
import { submitTask, undoTaskSubmission } from '../../firebase/task-commands.mjs';
import { progressReader } from './progress.js';
import { canRepeatReward } from './family.js';

export function openStore(app, emulator) {
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  if (emulator) connectFirestoreEmulator(db, '127.0.0.1', 8085);
  const metadata = { includeMetadataChanges: true };
  return {
    readProgress: progressReader(db),
    db, createPanel,
    watch(path, next, failed) {
      return onSnapshot(doc(db, ...path), metadata, next, failed);
    },
    watchList(path, next, failed) {
      return onSnapshot(collection(db, ...path), metadata, next, failed);
    },
    watchNewsHistory(familyId, next, failed) {
      const history = collection(db, 'families', familyId, 'newsHistory');
      return onSnapshot(query(history, orderBy('seenAt', 'desc'), limit(60)), metadata, next, failed);
    },
    markArticleSeen(familyId, articleId) {
      const article = doc(db, 'families', familyId, 'newsHistory', articleId);
      return setDoc(article, { seenAt: serverTimestamp() }, { merge: true });
    },
    answerInvite({ uid, email, id, accept, isCurrent }) {
      const offer = doc(db, 'familyInvites', email);
      return runTransaction(db, async transaction => {
        const invitation = (await transaction.get(offer)).data();
        if (invitation?.id !== id || !isCurrent()) return;
        if (accept) {
          const { familyId, parent } = invitation;
          transaction.set(doc(db, 'memberships', uid), { familyId, active: true });
          transaction.set(doc(db, 'families', familyId, 'memberDirectory', uid), { email });
          if (parent) transaction.set(doc(db, 'families', familyId, 'reviewers', uid), { active: true });
        }
        transaction.delete(offer);
      });
    },
    submit(options) {
      return submitTask({ db, ...options });
    },
    withdraw(options) {
      return undoTaskSubmission({ db, ...options });
    },
    async requestReward({ uid, familyId, rewardId, requestId, expected }) {
      const family = ['families', familyId];
      const member = doc(db, 'memberships', uid);
      const request = doc(db, ...family, 'rewardRequests', rewardId);
      const history = id => doc(db, ...family, 'rewardRequestHistory', id);
      const catalog = doc(db, ...family, 'rewardCatalog', rewardId);
      const legacy = doc(db, ...family, 'rewardOffers', rewardId);
      const today = doc(db, ...family, 'views', 'today');
      const wasRequested = data => data?.requestId === requestId && data?.requestedBy === uid;
      const wasArchived = data => wasRequested(data) && data.rewardId === rewardId;
      const write = () => runTransaction(db, async transaction => {
        const membership = (await transaction.get(member)).data();
        if (membership?.active !== true || membership.familyId !== familyId) {
          throw Object.assign(new Error('Active family membership is required.'), { code: 'permission-denied' });
        }
        const current = await transaction.get(request);
        const previous = current.data();
        if (wasRequested(previous)) return { replayed: true };
        const receipt = await transaction.get(history(requestId));
        if (wasArchived(receipt.data())) return { replayed: true };
        if (receipt.exists() || previous?.requestId === requestId || (previous && !canRepeatReward(previous.status))) {
          throw new Error('This prize already has a request.');
        }
        const managed = (await transaction.get(catalog)).data();
        const starCost = managed?.starCost ?? (await transaction.get(legacy)).data()?.starCost;
        const balance = (await transaction.get(today)).data()?.starBalance;
        const offerChanged = managed && (managed.archived || managed.name !== expected.name ||
          managed.emoji !== expected.emoji || managed.description !== expected.description);
        if (managed?.stock === 0) {
          throw Object.assign(new Error('This prize is out of stock.'), { code: 'out-of-stock' });
        }
        if (offerChanged || starCost !== expected.starCost || !Number.isInteger(balance) || balance < starCost) {
          throw new Error('The prize or balance has changed.');
        }
        const data = { requestedBy: uid, requestId, requestedAt: serverTimestamp(), status: 'pending' };
        if (managed) {
          const { name, emoji, description } = managed;
          data.offer = { name, emoji, description, starCost };
        }
        if (previous) transaction.set(history(previous.requestId), { ...previous, rewardId });
        transaction.set(request, data);
        return { replayed: false };
      });
      try {
        return await write();
      } catch (error) {
        if (error.code !== 'permission-denied') throw error;
        if (wasRequested((await getDocFromServer(request)).data()) ||
            wasArchived((await getDocFromServer(history(requestId))).data())) return { replayed: true };
        throw error;
      }
    },
    close() { return terminate(db); }
  };
}
