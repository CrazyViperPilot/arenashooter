// Entry point: create the App, parse URL params, install the debug hook (ARCHITECTURE §3).
import { App } from './app/App';
import { installDebugHook } from './debug/debugHook';
import { parseParams } from './debug/params';

const container = document.getElementById('app');
if (!container) throw new Error('Missing #app container');
// The placeholder overlay container from index.html is not used (DesktopOverlay creates its own).
document.getElementById('overlay')?.remove();

const app = new App(container, parseParams(window.location.search));
const api = installDebugHook(app);

app
  .boot()
  .then(() => {
    api.ready = true;
  })
  .catch((err: unknown) => {
    console.error('boot failed', err);
  });
