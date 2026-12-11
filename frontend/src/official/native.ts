import { mountOfficial } from './mount';
import type { OfficialSnapshot } from './contract';

declare global {
  interface Window {
    SparkNative?: {
      postMessage(message: string): void;
      onmessage: ((event: MessageEvent<string>) => void) | null;
    };
  }
}

const bridge = window.SparkNative;
const container = document.getElementById('root');
if (!container) throw new Error('Missing official app container');
const show = mountOfficial(container, action => {
  if (action.type === 'signOut' || action.type === 'switchAccount') show({ state: 'loggingOut' });
  bridge?.postMessage(JSON.stringify(action));
});
show(bridge ? { state: 'boot' } : { state: 'setupError', canRetry: false });

if (bridge) {
  bridge.onmessage = event => {
    try {
      const snapshot = JSON.parse(event.data) as OfficialSnapshot;
      show(snapshot);
    } catch {
      show({ state: 'error' });
    }
  };
  bridge.postMessage(JSON.stringify({ type: 'ready' }));
}
