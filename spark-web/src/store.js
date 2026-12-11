import { connectFirestoreEmulator, doc, initializeFirestore, memoryLocalCache, onSnapshot, terminate } from 'firebase/firestore';

export function openStore(app, emulator) {
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  if (emulator) connectFirestoreEmulator(db, '127.0.0.1', 8085);
  return {
    watch(path, next, failed) {
      return onSnapshot(doc(db, ...path), { includeMetadataChanges: true }, next, failed);
    },
    close() { return terminate(db); }
  };
}
