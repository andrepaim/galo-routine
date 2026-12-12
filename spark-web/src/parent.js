import { reauthenticateWithPopup } from 'firebase/auth';
import { currentDay } from './family.js';
import { parentData } from './parent-data.js';

const sessionDuration = 15 * 60 * 1000;
const failure = 'Não foi possível concluir. Atualize e tente novamente.';
const empty = { items: [], requests: [] };

// A grant lives only in this tab and only for the same verified account + household.
export function createPanel({ store, user, google, familyId, childName, isCurrent, update }) {
  let review, generation = 0, timer, expires = 0, proofId;
  const publish = value => {
    review = value;
    if (isCurrent()) update();
  };
  function lock(message) {
    generation++;
    clearTimeout(timer);
    expires = 0;
    proofId = undefined;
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
    publish(undefined);
  }

  async function handle(action) {
    if (!review || !isCurrent()) return;
    const { type, requestId } = action;
    if (type === 'closeTaskReview') return lock();
    if (type === 'clearReviewProof') {
      proofId = undefined;
      return publish({ ...review, proof: undefined });
    }
    const ticket = ++generation;
    const same = () => ticket === generation && isCurrent();
    const valid = () => same() && !document.hidden && Date.now() < expires;
    const data = parentData(store.db, familyId, user, valid);
    if (type === 'openTaskReview') {
      if (review.status !== 'locked') return;
      publish({ status: 'unlocking' });
      try {
        const result = await reauthenticateWithPopup(user, google);
        if (!same()) return;
        if (result.user.uid !== user.uid || document.hidden) return lock();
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
      let proof;
      try { proof = { ...await data.proof(action), status: 'ready' }; }
      catch { proof = { status: 'error', message: failure }; }
      if (valid() && requestId === proofId) publish({ ...review, proof: { ...proof, requestId } });
      return;
    }
    if (type === 'invite') {
      let ok = false;
      try { await data.write(action); ok = true; } catch { /* show a recoverable error */ }
      if (valid()) publish({ ...review, inviteResult: { requestId, ok } });
      return;
    }
    if (['loadFamily', 'savePlayer', 'removeMember'].includes(type)) {
      publish({ ...review, family: { ...review.family, state: 'loading' } });
      try {
        if (type !== 'loadFamily') await data.write(action);
        const roster = await data.roster(childName);
        const result = type === 'savePlayer' ? 'saved' : type === 'removeMember' ? 'removed' : undefined;
        if (valid()) publish({ ...review, family: { ...roster, state: 'ready', result } });
      } catch {
        if (valid()) publish({ ...review, family: { state: 'error' } });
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
      generation++;
      clearTimeout(timer);
      review = undefined;
      document.removeEventListener('visibilitychange', hide);
    },
  };
}
