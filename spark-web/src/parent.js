import { reauthenticateWithPopup } from 'firebase/auth';
import { currentDay } from './family.js';
import { parentData } from './parent-data.js';

const sessionDuration = 15 * 60 * 1000;
// Phone browsers open the Google popup as a separate tab, so this tab is still hidden when the
// reauthentication resolves. The grant waits until the household's tab is shown again.
const returnWindow = 2 * 60 * 1000;

const accessFailure = 'Não foi possível verificar o acesso dos pais. Confira a conexão e tente novamente.';
const accountMismatch = 'Selecione a mesma conta do Google usada para entrar no Galo Stars.';
const failure = 'Não foi possível concluir. Atualize e tente novamente.';
const empty = { items: [], requests: [] };

// A grant lives only in this tab and only for the same verified account + household.
export function createPanel({ store, user, google, familyId, childName, isCurrent, update }) {
  let review, generation = 0, timer, expires = 0, proofId;
  let roleConfirmed = false;
  let finishWait;
  let stopProof;
  function clearProof() {
    stopProof?.();
    stopProof = proofId = undefined;
  }
  const publish = value => {
    review = value;
    if (isCurrent()) update();
  };
  function reset() {
    generation++;
    finishWait?.(false);
    clearTimeout(timer);
    expires = 0;
    clearProof();
  }
  function lock(message) {
    reset();
    if (review) publish({ status: 'locked', message });
  }
  // The popup can finish before the tab is visible or the reviewer watch is back online.
  // Keep only the pending request through a reconnect, never an unlocked session.
  function checkReturn() {
    if (document.hidden && expires) lock();
    if (!document.hidden && roleConfirmed) finishWait?.(true);
  }
  function waitForAccess() {
    if (!document.hidden && roleConfirmed) return true;
    return new Promise(resolve => {
      const timeout = setTimeout(() => finishWait?.(false), returnWindow);
      finishWait = ready => {
        clearTimeout(timeout);
        finishWait = undefined;
        resolve(ready);
      };
    });
  }
  document.addEventListener('visibilitychange', checkReturn);
  const stop = store.watch(['families', familyId, 'reviewers', user.uid], snapshot => {
    const unconfirmed = snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites;
    roleConfirmed = !unconfirmed && snapshot.data()?.active === true;
    if (unconfirmed && review?.status === 'unlocking') return;
    if (!roleConfirmed) return revoke();
    if (!review) publish({ status: 'locked' });
    checkReturn();
  }, revoke);
  function revoke() {
    roleConfirmed = false;
    reset();
    publish(undefined);
  }

  async function handle(action) {
    if (!review || !isCurrent()) return;
    const { type, requestId } = action;
    if (type === 'closeTaskReview') return lock();
    if (type === 'clearReviewProof') {
      clearProof();
      return publish({ ...review, proof: undefined });
    }
    if (review.status === 'unlocking' || (type === 'openTaskReview' && review.status !== 'locked') || review.busy) return;
    clearProof();
    const ticket = ++generation;
    const same = () => ticket === generation && isCurrent();
    const valid = () => same() && roleConfirmed && !document.hidden && Date.now() < expires;
    const data = parentData(store.db, familyId, user, valid);
    if (type === 'openTaskReview') {
      publish({ status: 'unlocking', message: 'Aguardando confirmação do Google…' });
      try {
        const result = await reauthenticateWithPopup(user, google);
        if (!same()) return;
        if (result.user.uid !== user.uid) return lock(accountMismatch);
        publish({ status: 'unlocking', message: 'Verificando acesso dos pais…' });
        const returned = await waitForAccess();
        if (!same()) return;
        if (!returned || !roleConfirmed || document.hidden) return lock(accessFailure);
        expires = Date.now() + sessionDuration;
        timer = setTimeout(() => lock('A sessão dos pais expirou.'), sessionDuration);
        // Reauthentication restarts Firestore's watch stream asynchronously. Its first
        // cached snapshot can arrive *after* Google returns, during the initial reads.
        // Keep the dashboard private until both the reads and reviewer check settle.
        const day = currentDay();
        let canInvite, items;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            canInvite = await data.owner();
            if (!same()) return;
            items = await data.tasks(day);
            break;
          } catch (error) {
            if (!same()) return;
            if (error.code === 'unavailable' && attempt === 0) {
              if (!await waitForAccess() || !valid()) throw error;
              continue;
            }
            if (canInvite === undefined) throw error;
            break;
          }
        }
        if (!same()) return;
        const confirmed = await waitForAccess();
        if (!same()) return;
        if (!confirmed || !valid()) return lock(accessFailure);
        return publish({ day, canInvite, canManageRoutine: true, canManageRewards: true,
          status: items ? 'ready' : 'error', items: items ?? [], message: items ? undefined : failure });
      } catch (error) {
        if (!same()) return;
        if (error.code === 'auth/user-mismatch') return lock(accountMismatch);
        if (error.code === 'auth/popup-blocked') return lock('Permita pop-ups para confirmar sua conta do Google.');
        lock(expires ? accessFailure : 'Confirme sua conta do Google para entrar no painel.');
        return;
      }
    }
    if (!valid()) return;
    if (type === 'loadTaskProof') {
      proofId = requestId;
      publish({ ...review, proof: { status: 'loading', requestId } });
      const expired = () => {
        if (valid() && requestId === proofId) {
          clearProof();
          publish({ ...review, proof: { status: 'empty', requestId } });
        }
      };
      stopProof = store.watch(['families', familyId, 'taskDays', action.day, 'completions', action.taskId], snap => {
        if (!snap.metadata.fromCache && (snap.data()?.status !== 'pending' ||
            snap.data()?.submissionId !== action.submissionId)) expired();
      }, expired);
      let proof;
      try { proof = { ...await data.proof(action), status: 'ready' }; }
      catch { proof = { status: 'error', message: failure }; }
      if (valid() && requestId === proofId) publish({ ...review, proof: { ...proof, requestId } });
      return;
    }
    if (type === 'invite') {
      publish({ ...review, busy: true });
      let ok = false;
      try { await data.write(action); ok = true; } catch { /* show a recoverable error */ }
      if (valid()) publish({ ...review, busy: false, inviteResult: { requestId, ok } });
      return;
    }
    if (['loadFamily', 'savePlayer', 'removeMember'].includes(type)) {
      publish({ ...review, busy: true, family: { ...review.family, state: 'loading' } });
      try {
        if (type !== 'loadFamily') await data.write(action);
        const roster = await data.roster(childName);
        const result = type === 'savePlayer' ? 'saved' : type === 'removeMember' ? 'removed' : undefined;
        if (valid()) publish({ ...review, busy: false, family: { ...roster, state: 'ready', result } });
      } catch {
        if (valid()) publish({ ...review, busy: false, family: { state: 'error' } });
      }
      return;
    }

    const reward = type.includes('Reward');
    if (!type.startsWith('close') && (reward || type.includes('Routine'))) {
      const key = reward ? 'rewardManager' : 'manager';
      const previous = review[key];
      publish({ ...review, [key]: requestId ? { ...previous, busy: true } : { ...empty, state: 'loading' } });
      let result;
      if (requestId) {
        try {
          await data.write(action);
          result = { requestId, ok: true };
        } catch { result = { requestId, ok: false, message: failure }; }
      }
      if (!valid()) return;
      try {
        const content = await data.manager(reward);
        if (valid()) publish({ ...review, [key]: { ...content, result, state: 'ready' } });
      } catch {
        if (valid()) publish({ ...review, [key]: { ...empty, result, state: 'error', message: failure } });
      }
      return;
    }

    const day = action.day || review.day || currentDay();
    let result;
    if (type === 'reviewTask') {
      publish({ ...review, busy: true, proof: undefined });
      try {
        await data.write(action);
        result = { requestId, ok: true };
      } catch { result = { requestId, ok: false, message: failure }; }
    }
    if (!valid()) return;
    const page = { ...review, manager: undefined, rewardManager: undefined, busy: false, day, items: [],
      message: undefined, proof: undefined, result };
    publish({ ...page, status: 'loading' });
    try {
      const items = await data.tasks(day);
      if (valid()) publish({ ...page, items, status: 'ready' });
    } catch {
      if (valid()) publish({ ...page, status: 'error', message: failure });
    }
  }

  return {
    handle, get review() { return review; },
    close() {
      stop();
      reset();
      review = undefined;
      document.removeEventListener('visibilitychange', checkReturn);
    },
  };
}
