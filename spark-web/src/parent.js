import { reauthenticateWithPopup } from 'firebase/auth';
import { currentDay } from './family.js';
import { parentData } from './parent-data.js';

const sessionDuration = 15 * 60 * 1000;
// Phone browsers open the Google popup as a separate tab, so this tab is still hidden when the
// reauthentication resolves. The grant waits until the household's tab is shown again.
const returnWindow = 2 * 60 * 1000;

function shown() {
  if (!document.hidden) return Promise.resolve(true);
  return new Promise(resolve => {
    const finish = value => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
      resolve(value);
    };
    const check = () => { if (!document.hidden) finish(true); };
    const timer = setTimeout(() => finish(false), returnWindow);
    document.addEventListener('visibilitychange', check);
  });
}
const failure = 'Não foi possível concluir. Atualize e tente novamente.';
const empty = { items: [], requests: [] };

// A grant lives only in this tab and only for the same verified account + household.
export function createPanel({ store, user, google, familyId, childName, isCurrent, update }) {
  let review, generation = 0, timer, expires = 0, proofId;
  let stopProof;
  function clearProof() {
    stopProof?.();
    stopProof = proofId = undefined;
  }
  const publish = value => {
    review = value;
    if (isCurrent()) update();
  };
  function lock(message) {
    generation++;
    clearTimeout(timer);
    expires = 0;
    clearProof();
    if (review) publish({ status: 'locked', message });
  }
  const hide = () => { if (document.hidden && expires) lock(); };
  document.addEventListener('visibilitychange', hide);
  const stop = store.watch(['families', familyId, 'reviewers', user.uid], snapshot => {
    if (!snapshot.metadata.fromCache && snapshot.data()?.active === true) {
      if (!review) publish({ status: 'locked' });
    } else revoke();
  }, revoke);
  function revoke() {
    generation++;
    clearTimeout(timer);
    expires = 0;
    clearProof();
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
    if ((type === 'openTaskReview' && review.status !== 'locked') || review.busy) return;
    clearProof();
    const ticket = ++generation;
    const same = () => ticket === generation && isCurrent();
    const valid = () => same() && !document.hidden && Date.now() < expires;
    const data = parentData(store.db, familyId, user, valid);
    if (type === 'openTaskReview') {
      publish({ status: 'unlocking' });
      try {
        const result = await reauthenticateWithPopup(user, google);
        if (!same()) return;
        if (result.user.uid !== user.uid) return lock();
        const returned = await shown();
        if (!same()) return;
        if (!returned) return lock();
        expires = Date.now() + sessionDuration;
        timer = setTimeout(() => lock('A sessão dos pais expirou.'), sessionDuration);
        publish({ status: 'loading', day: currentDay() });
        const canInvite = await data.owner();
        if (!valid()) return;
        publish({ ...review, canInvite, canManageRoutine: true, canManageRewards: true });
      } catch {
        if (same()) lock('Confirme sua conta do Google para entrar no painel.');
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
      clearProof();
      generation++;
      clearTimeout(timer);
      review = undefined;
      document.removeEventListener('visibilitychange', hide);
    },
  };
}
