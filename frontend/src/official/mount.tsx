import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import '../index.css';
import './theme.css';
import '../original/navigation.css';
import { App } from './App';
import type { OfficialAction, OfficialSnapshot } from './contract';

export function mountOfficial(container: HTMLElement, dispatch: (action: OfficialAction) => void) {
  const root = createRoot(container);
  return (snapshot: OfficialSnapshot) => {
    document.title = snapshot.labels?.appTitle || 'Galo Stars';
    // A revoked, signed-out, or offline session must leave no personal content mounted.
    flushSync(() => root.render(<App snapshot={snapshot} dispatch={dispatch} />));
  };
}
