import {
  collection, connectFirestoreEmulator, doc, getDocFromServer, initializeFirestore, memoryLocalCache,
  onSnapshot, runTransaction, serverTimestamp, terminate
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
    submit(options) {
      return submitTask({ db, ...options });
    },
    async requestReward({ uid, familyId, rewardId, requestId }) {
      const membership = (await getDocFromServer(doc(db, 'memberships', uid))).data();
      if (membership?.active !== true || membership.familyId !== familyId) {
        throw Object.assign(new Error('Active family membership is required.'), { code: 'permission-denied' });
      }
      const request = doc(db, 'families', familyId, 'rewardRequests', rewardId);
      const write = () => runTransaction(db, async transaction => {
        const current = await transaction.get(request);
        if (current.data()?.status === 'pending') return;
        transaction.set(request, { requestedBy: uid, requestId, requestedAt: serverTimestamp(), status: 'pending' });
      });
      try {
        await write();
      } catch (error) {
        // A concurrent request can land before the transaction's rules check.
        if (error.code !== 'permission-denied' || (await getDocFromServer(request)).data()?.status !== 'pending') throw error;
      }
    },
    close() { return terminate(db); }
  };
}
