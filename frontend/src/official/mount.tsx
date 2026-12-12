import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import '../index.css';
import './theme.css';
import { App } from './App';
import type { OfficialAction, OfficialSnapshot } from './contract';

export function mountOfficial(container: HTMLElement, dispatch: (action: OfficialAction) => void) {
  const root = createRoot(container);
  return (snapshot: OfficialSnapshot) => {
    document.title = snapshot.labels?.appTitle || 'Galo Stars';
    // The host chooses the authenticated snapshot and removes it when access ends.
    flushSync(() => root.render(<App snapshot={snapshot} dispatch={dispatch} />));
  };
}
