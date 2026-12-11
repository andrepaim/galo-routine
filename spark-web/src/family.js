// Each watch owns one account's online membership and at most one family view.
export function watchFamily(store, uid, isCurrent, show) {
  let open = true;
  let family = null;
  let stopToday;
  let revision = 0;
  const current = () => open && isCurrent();
  const clearFamily = () => {
    revision++;
    family = null;
    stopToday?.();
    stopToday = undefined;
  };
  const failure = error => {
    if (!current()) return;
    clearFamily();
    show(error.code === 'permission-denied' || error.code === 'unauthenticated' ? 'denied' : 'error');
  };
  const stopMember = store.watch(['memberships', uid], snapshot => {
    if (!current()) return;
    const membership = snapshot.data();
    if (snapshot.metadata.fromCache || membership?.active !== true ||
        typeof membership.familyId !== 'string' || !membership.familyId || membership.familyId.includes('/')) {
      clearFamily();
      show(snapshot.metadata.fromCache ? 'connecting' : 'denied');
      return;
    }
    if (family === membership.familyId) return;
    clearFamily();
    const expectedFamily = membership.familyId;
    family = expectedFamily;
    show('checking');
    // A detached listener can still have a queued callback.
    const watching = revision;
    const attached = () => current() && revision === watching;
    stopToday = store.watch(['families', expectedFamily, 'views', 'today'], view => {
      if (!attached()) return;
      if (view.metadata.fromCache) {
        show('connecting');
      } else if (!view.exists()) {
        show('unpublished');
      } else {
        const data = view.data();
        if (typeof data.childName !== 'string' || !Number.isSafeInteger(data.starBalance) ||
            !Array.isArray(data.tasks) || !data.tasks.every(task =>
              typeof task?.name === 'string' && Number.isSafeInteger(task.starValue))) {
          show('error');
        } else {
          show('today', data);
        }
      }
    }, error => { if (attached()) failure(error); });
  }, failure);
  return () => {
    open = false;
    stopMember();
    clearFamily();
  };
}
