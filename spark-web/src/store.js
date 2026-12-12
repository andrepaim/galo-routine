import {
  collection, connectFirestoreEmulator, doc, getDocFromServer, initializeFirestore, limit, memoryLocalCache,
  onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, terminate
} from 'firebase/firestore';
import { submitTask } from '../../firebase/task-commands.mjs';

export function openStore(app, emulator) {
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  if (emulator) connectFirestoreEmulator(db, '127.0.0.1', 8085);
  const metadata = { includeMetadataChanges: true };
  return {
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
          if (parent) transaction.set(doc(db, 'families', familyId, 'reviewers', uid), { active: true });
        }
        transaction.delete(offer);
      });
    },
    submit(options) {
      return submitTask({ db, ...options });
    },
    async requestReward({ uid, familyId, rewardId, requestId, expected }) {
      const family = ['families', familyId];
      const member = doc(db, 'memberships', uid);
      const request = doc(db, ...family, 'rewardRequests', rewardId);
      const catalog = doc(db, ...family, 'rewardCatalog', rewardId);
      const legacy = doc(db, ...family, 'rewardOffers', rewardId);
      const today = doc(db, ...family, 'views', 'today');
      const wasRequested = data => data?.requestId === requestId && data?.requestedBy === uid;
      const write = () => runTransaction(db, async transaction => {
        const membership = (await transaction.get(member)).data();
        if (membership?.active !== true || membership.familyId !== familyId) {
          throw Object.assign(new Error('Active family membership is required.'), { code: 'permission-denied' });
        }
        const current = await transaction.get(request);
        if (wasRequested(current.data())) return;
        if (current.exists()) throw new Error('This prize already has a request.');
        const managed = (await transaction.get(catalog)).data();
        const starCost = managed?.starCost ?? (await transaction.get(legacy)).data()?.starCost;
        const balance = (await transaction.get(today)).data()?.starBalance;
        const offerChanged = managed && (managed.archived || managed.name !== expected.name ||
          managed.emoji !== expected.emoji || managed.description !== expected.description);
        if (offerChanged || starCost !== expected.starCost || !Number.isInteger(balance) || balance < starCost) {
          throw new Error('The prize or balance has changed.');
        }
        const data = { requestedBy: uid, requestId, requestedAt: serverTimestamp(), status: 'pending' };
        if (managed) {
          const { name, emoji, description } = managed;
          data.offer = { name, emoji, description, starCost };
        }
        transaction.set(request, data);
      });
      try {
        await write();
      } catch (error) {
        // A concurrent request can land before the transaction's rules check.
        if (error.code !== 'permission-denied' || !wasRequested((await getDocFromServer(request)).data())) throw error;
      }
    },
    close() { return terminate(db); }
  };
}
