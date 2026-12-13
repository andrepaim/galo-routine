import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { mountOfficial } from '../../frontend/src/official/mount';
import { canRepeatReward, currentDay, watchFamily } from './family.js';

const emulator = import.meta.env.DEV && import.meta.env.MODE === 'emulator' &&
  ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);

function invitationEmail(user) {
  const address = user?.emailVerified && user.email?.toLowerCase();
  return address && address.length <= 254 && /^[^@/\s]+@[^@/\s]+\.[^@/\s]+$/.test(address) ? address : undefined;
}

async function config() {
  if (emulator) return { projectId: 'demo-galo-spark', apiKey: 'demo-key', appId: 'demo-app', authDomain: 'demo-galo-spark.firebaseapp.com' };
  const response = await fetch('/__/firebase/init.json', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Hosting config unavailable');
  const options = await response.json();
  if (!options.projectId || !options.apiKey || !options.appId) throw new Error('Incomplete Hosting config');
  return options;
}

let handle = action => { if (action.type === 'retry') location.reload(); };
const render = mountOfficial(document.getElementById('root'), action => handle(action));
render({ state: 'boot' });

async function start() {
  const app = initializeApp(await config());
  const auth = getAuth(app);
  auth.languageCode = 'pt-BR';
  if (emulator) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const google = new GoogleAuthProvider();
  google.setCustomParameters({ prompt: 'select_account' });
  let stop, panel;
  let store;
  let storeUid;
  let session = 0;
  let leaving = false;
  let answeringInvite = false;
  let screen;
  let day;
  let progressResult;
  let progressRequest;
  let taskResult;
  let withdrawalResult;
  let withdrawnSubmission;
  let rewardResult;
  let taskInFlight;
  let rewardInFlight;
  const taskPatches = new Map();
  const rewardPatches = new Map();

  function clearCommands() {
    taskResult = withdrawalResult = withdrawnSubmission = rewardResult = taskInFlight = rewardInFlight = undefined;
    progressRequest = progressResult = undefined;
    taskPatches.clear();
    rewardPatches.clear();
  }

  function clearSession() {
    session++;
    panel?.close();
    panel = undefined;
    stop?.();
    stop = undefined;
    storeUid = undefined;
    answeringInvite = false;
    if (store) {
      void store.close().catch(() => {});
      store = undefined;
    }
    clearCommands();
  }

  function show(state, family, invitation) {
    if (screen?.family?.scope !== family?.scope || state !== 'today') {
      panel?.close();
      panel = undefined;
      clearCommands();
    }
    screen = { state, family, invitation };
    const authenticated = Boolean(auth.currentUser && !leaving);
    if (state !== 'today') {
      render({ state, authenticated, invitation });
      return;
    }

    const { scope, today, rewards, news, newsHistory, matches } = family;
    if (!panel && store && authenticated) {
      const uid = storeUid;
      panel = store.createPanel({ store, user: auth.currentUser, google, familyId: family.familyId, childName: today.childName,
        isCurrent: () => auth.currentUser?.uid === uid && sameFamily(scope),
        update: () => show('today', screen.family) });
    }
    if (withdrawnSubmission && !today.tasks.some(task => task.id === withdrawnSubmission.taskId
      && task.withdrawal?.submissionId === withdrawnSubmission.submissionId)) withdrawnSubmission = undefined;
    const tasks = today.tasks.map(({ completionId, ...task }) => {
      if (withdrawnSubmission?.taskId === task.id) return { ...task, withdrawal: undefined };
      const request = taskPatches.get(task.id);
      if (!request) return task;
      if (completionId !== request.priorCompletionId || task.day !== request.day) {
        taskPatches.delete(task.id);
        return task;
      }
      return { ...task, status: 'submitted' };
    });
    const items = rewards.items.map(reward => {
      const patch = rewardPatches.get(reward.id);
      if (!patch) return reward;
      if (reward.requestId !== patch.priorRequestId) {
        rewardPatches.delete(reward.id);
        return reward;
      }
      return { ...reward, requested: true, requestStatus: 'pending', requestId: patch.requestId };
    });
    render({ state, authenticated, scope, today: { ...today, tasks }, rewards: { ...rewards, items }, news, newsHistory, matches,
      review: panel?.review, progressEnabled: true, progress: progressResult,
      completion: taskResult, withdrawal: withdrawalResult, redemption: rewardResult });
  }

  async function login() {
    if (auth.currentUser) return refresh();
    if (!navigator.onLine) return show('offline');
    const request = session;
    show('choosing');
    try {
      await signInWithPopup(auth, google);
    } catch (error) {
      if (request !== session || auth.currentUser) return;
      if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') show('login');
      else show(error.code === 'auth/popup-blocked' ? 'popupBlocked' : 'loginError');
    }
  }

  async function logout() {
    leaving = true;
    clearSession();
    show('loggingOut');
    try {
      await signOut(auth);
      leaving = false;
      refresh();
    } catch {
      show('logoutError');
    }
  }

  async function refresh(ignoredInvitationId) {
    if (leaving) return;
    clearSession();
    const user = auth.currentUser;
    const uid = user?.uid;
    if (!navigator.onLine) return show('offline');
    if (!uid) return show('login');
    show('checking');
    day = currentDay();
    const request = session;
    const current = () => request === session && auth.currentUser?.uid === uid;
    try {
      const { openStore } = await import('./store.js');
      if (!current()) return;
      store = openStore(app, emulator);
      storeUid = uid;
      stop = watchFamily(store, uid, current, (state, family, invitation) => {
        if (!answeringInvite) show(state, family, invitation?.id === ignoredInvitationId ? undefined : invitation);
      }, invitationEmail(user));
    } catch {
      if (current()) show('error');
    }
  }

  function sameFamily(scope) {
    return screen?.state === 'today' && screen.family.scope === scope && navigator.onLine && !leaving;
  }

  async function answerInvite(action) {
    const user = auth.currentUser;
    const email = invitationEmail(user);
    if (!store || !email || answeringInvite || user.uid !== storeUid || !navigator.onLine ||
        screen?.state !== 'denied' || screen.invitation?.id !== action.id || typeof action.accept !== 'boolean') return;
    const request = session;
    const current = () => request === session && auth.currentUser?.uid === user.uid && navigator.onLine && !leaving;
    answeringInvite = true;
    show('checking');
    try {
      await store.answerInvite({ uid: user.uid, email, id: action.id, accept: action.accept, isCurrent: current });
      if (current()) await refresh();
    } catch (error) {
      if (!current()) return;
      if (error.code === 'permission-denied') await refresh(action.id);
      else show('error');
    } finally {
      if (current()) answeringInvite = false;
    }
  }

  async function complete(action) {
    if (!store || taskInFlight || screen?.state !== 'today') return;
    const { scope, familyId, today } = screen.family;
    const requestId = action.requestId;
    const task = today.tasks.find(task => task.id === action.taskId && task.day === action.day);
    if (!task || action.day !== currentDay() || ['done', 'submitted'].includes(task.status) || taskPatches.has(task.id)) {
      taskResult = { requestId, ok: false, message: 'Esta tarefa não está mais disponível para envio.' };
      show('today', screen.family);
      return;
    }
    const uid = auth.currentUser?.uid;
    taskInFlight = requestId;
    taskResult = undefined;
    show('today', screen.family);
    try {
      const result = await store.submit({
        uid, familyId, taskId: task.id, dayId: action.day, submissionId: requestId,
        expectedName: action.expectedName, expectedStars: action.expectedStars
      });
      if (!sameFamily(scope)) return;
      if (!result.replayed) taskPatches.set(task.id, { day: action.day, priorCompletionId: task.completionId });
      taskResult = { requestId, ok: true, celebrate: !result.replayed };
    } catch (error) {
      if (!sameFamily(scope)) return;
      const messages = {
        'submission-conflict': 'Esta tarefa já foi enviada.',
        'assignment-changed': 'Esta tarefa mudou. Confira os dados e tente novamente.'
      };
      taskResult = { requestId, ok: false, message: messages[error.code] };
    } finally {
      // A newer command may own the guard after the screen reset during this one.
      if (taskInFlight === requestId) taskInFlight = undefined;
      if (sameFamily(scope)) show('today', screen.family);
    }
  }

  async function withdrawTask(action) {
    const uid = auth.currentUser?.uid;
    if (!store || uid !== storeUid || screen?.state !== 'today') return;
    const { scope, familyId, today } = screen.family;
    const { taskId, day, submissionId, requestId } = action;
    if (!sameFamily(scope)) return;
    const task = today.tasks.find(task => task.id === taskId && task.status === 'submitted' &&
      task.withdrawal?.day === day && task.withdrawal.submissionId === submissionId);
    if (!task || day !== currentDay() || taskInFlight) {
      withdrawalResult = { requestId, ok: false, message: taskInFlight
        ? 'Aguarde o envio anterior e tente novamente.' : 'Este envio mudou ou já foi revisado.' };
      show('today', screen.family);
      return;
    }
    const current = () => sameFamily(scope) && auth.currentUser?.uid === uid && storeUid === uid;
    taskInFlight = requestId;
    withdrawalResult = undefined;
    show('today', screen.family);
    try {
      await store.withdraw({ uid, familyId, taskId, dayId: day, submissionId });
      if (!current()) return;
      withdrawnSubmission = { taskId, submissionId };
      withdrawalResult = { requestId, ok: true };
    } catch (error) {
      if (!current()) return;
      withdrawalResult = { requestId, ok: false, message: ['stale-submission', 'permission-denied'].includes(error.code)
        ? 'Este envio mudou ou já foi revisado.' : undefined };
    } finally {
      if (taskInFlight === requestId) taskInFlight = undefined;
      if (current()) show('today', screen.family);
    }
  }

  async function requestReward(action) {
    if (!store || rewardInFlight || screen?.state !== 'today' || auth.currentUser?.uid !== storeUid) return;
    const { scope, familyId, today, rewards } = screen.family;
    const requestId = action.requestId;
    const reward = rewards.items.find(item => item.id === action.rewardId);
    const outstanding = reward?.requested && !canRepeatReward(reward.requestStatus);
    if (!reward || outstanding || rewardPatches.has(reward.id) || reward.archived || reward.stock === 0 || today.starBalance < reward.starCost) {
      rewardResult = { requestId, ok: false, message: 'Confira seu saldo e a disponibilidade do prêmio.' };
      show('today', screen.family);
      return;
    }
    const uid = auth.currentUser?.uid;
    rewardInFlight = requestId;
    rewardResult = undefined;
    show('today', screen.family);
    try {
      const result = await store.requestReward({ uid, familyId, rewardId: reward.id, requestId, expected: reward });
      if (!sameFamily(scope)) return;
      if (!result.replayed) rewardPatches.set(reward.id, { requestId, priorRequestId: reward.requestId });
      rewardResult = { requestId, ok: true };
    } catch (error) {
      if (!sameFamily(scope)) return;
      rewardResult = { requestId, ok: false, message: error.code === 'out-of-stock' ? 'O prêmio está sem estoque.' : undefined };
    } finally {
      // A newer command may own the guard after the screen reset during this one.
      if (rewardInFlight === requestId) rewardInFlight = undefined;
      if (sameFamily(scope)) show('today', screen.family);
    }
  }

  async function loadProgress(action) {
    if (!store || auth.currentUser?.uid !== storeUid || !sameFamily(action.scope)) return;
    progressRequest = action;
    let timeout;
    let result;
    try {
      const deadline = new Promise((_, reject) => { timeout = setTimeout(reject, 15000); });
      const data = await Promise.race([store.readProgress(screen.family.familyId, action), deadline]);
      result = { status: 'ready', ...data };
    } catch {
      result = { status: 'error' };
    } finally {
      clearTimeout(timeout);
    }
    if (progressRequest !== action || auth.currentUser?.uid !== storeUid || !sameFamily(action.scope)) return;
    progressResult = { ...result, requestId: action.requestId };
    show('today', screen.family);
  }

  handle = action => {
    if (/^(openTaskReview|closeTaskReview|loadTaskReview|reviewTask|loadTaskProof|clearReviewProof|invite|savePlayer|removeMember|loadFamily|(?:open|close|load)(?:Routine|Reward)Manager|(?:save|archive)RoutineTask|(?:save|archive|review)Reward)$/.test(action.type)) {
      return panel?.handle(action);
    }
    switch (action.type) {
      case 'login': return login();
      case 'retry': return refresh();
      case 'signOut':
      case 'switchAccount': return logout();
      case 'completeTask': return complete(action);
      case 'withdrawTask': return withdrawTask(action);
      case 'requestReward': return requestReward(action);
      case 'answerInvite': return answerInvite(action);
      case 'loadProgress': return loadProgress(action);
      case 'markArticleSeen': {
        if (!store || auth.currentUser?.uid !== storeUid || !sameFamily(action.scope)) return;
        const { familyId, news } = screen.family;
        if (news.status === 'ready' && news.items.some(item => item.id === action.articleId)) {
          void store.markArticleSeen(familyId, action.articleId).catch(() => {});
        }
        break;
      }
      case 'openArticle': {
        const article = screen?.family?.news.items.find(item => item.id === action.articleId);
        if (article) window.open(article.url, '_blank', 'noopener,noreferrer');
        break;
      }
    }
  };

  onAuthStateChanged(auth, () => refresh());
  window.addEventListener('offline', () => refresh());
  window.addEventListener('online', () => refresh());
  window.addEventListener('pagehide', () => {
    clearSession();
    show('checking');
  });
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  const refreshDay = () => { if (auth.currentUser && day !== currentDay()) refresh(); };
  document.addEventListener('visibilitychange', refreshDay);
  window.setInterval(refreshDay, 15_000);
}

start().catch(() => render({ state: 'setupError' }));
