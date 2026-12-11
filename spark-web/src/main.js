import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { watchFamily } from './family.js';
import { render } from './view.js';
import './style.css';

const emulator = import.meta.env.DEV && import.meta.env.MODE === 'emulator' &&
  ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);

async function config() {
  if (emulator) return { projectId: 'demo-galo-spark', apiKey: 'demo-key', appId: 'demo-app', authDomain: 'demo-galo-spark.firebaseapp.com' };
  const response = await fetch('/__/firebase/init.json', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Hosting config unavailable');
  const options = await response.json();
  if (!options.projectId || !options.apiKey || !options.appId) throw new Error('Incomplete Hosting config');
  return options;
}

async function start() {
  const app = initializeApp(await config());
  const auth = getAuth(app);
  auth.languageCode = 'pt-BR';
  if (emulator) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const google = new GoogleAuthProvider();
  google.setCustomParameters({ prompt: 'select_account' });
  let stop;
  let store;
  let version = 0;
  let leaving = false;

  function clearSession() {
    version++;
    stop?.();
    stop = undefined;
    if (store) {
      void store.close();
      store = undefined;
    }
  }

  function show(state, data) {
    const actions = {};
    switch (state) {
      case 'login':
      case 'loginError':
      case 'popupBlocked':
        actions.primary = 'Entrar com Google';
        actions.run = login;
        break;
      case 'denied':
        actions.primary = 'Usar outra conta';
        actions.run = logout;
        break;
      case 'logoutError':
        actions.primary = 'Sair';
        actions.run = logout;
        break;
      case 'error':
      case 'connecting':
      case 'offline':
        actions.primary = 'Tentar novamente';
        actions.run = refresh;
        break;
    }
    if (auth.currentUser && !leaving && state !== 'denied') actions.logout = logout;
    render(state, data, actions);
  }

  async function login() {
    if (auth.currentUser) return refresh();
    if (!navigator.onLine) return show('offline');
    const request = version;
    show('choosing');
    try {
      await signInWithPopup(auth, google);
    } catch (error) {
      if (request !== version || auth.currentUser) return;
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

  async function refresh() {
    if (leaving) return;
    clearSession();
    const uid = auth.currentUser?.uid;
    if (!navigator.onLine) return show('offline');
    if (!uid) return show('login');
    show('checking');
    const request = version;
    const current = () => request === version && auth.currentUser?.uid === uid;
    try {
      const { openStore } = await import('./store.js');
      if (!current()) return;
      store = openStore(app, emulator);
      stop = watchFamily(store, uid, current, show);
    } catch {
      if (current()) show('error');
    }
  }

  onAuthStateChanged(auth, refresh);
  window.addEventListener('offline', refresh);
  window.addEventListener('online', refresh);
  window.addEventListener('pagehide', () => {
    clearSession();
    render('checking', undefined, {});
  });
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
}

start().catch(() => render('setupError', undefined, { primary: 'Recarregar', run: () => location.reload() }));
