// Entry point: create the App, parse URL params, install the debug hook (ARCHITECTURE §3).
import { App } from './app/App';
import { settingsStore, startSettings } from './app/startSettings';
import { installDebugHook } from './debug/debugHook';
import { parseParams } from './debug/params';
import { setLanguage, t } from './i18n/i18n';
import { WebGLUnavailableError } from './render/Renderer';

const startup = document.getElementById('startup')!;
const status = startup.querySelector('p')!;
const reload = startup.querySelector('button')!;
const params = parseParams(window.location.search);
setLanguage(startSettings(params, settingsStore(params)).language);
startup.dataset.started = 'true';
status.textContent = t('Preparing graphics…');
reload.textContent = t('Reload');

function showFailure(message: string): void {
  status.textContent = message;
  reload.hidden = false;
  if (!startup.isConnected) document.body.appendChild(startup);
}

async function start(): Promise<void> {
  const container = document.getElementById('app');
  if (!container) throw new Error('Missing #app container');
  const app = new App(container, params);
  const api = installDebugHook(app);
  const renderer = app.gr.renderer;
  renderer.domElement.addEventListener('webglcontextlost', () => {
    showFailure(t('Graphics connection lost. If the game does not resume, reload the page.'));
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    if (api.ready) startup.remove();
  });
  status.textContent = t('Preparing the lobby…');
  await app.boot();
  api.ready = true;
  if (!renderer.getContext().isContextLost()) startup.remove();
}

start().catch((err: unknown) => {
  console.error('boot failed', err);
  if (err instanceof WebGLUnavailableError) {
    showFailure(t('WebGL 2 is unavailable. In Chrome, open chrome://settings/system, enable graphics acceleration and restart Chrome. Check WebGL2 under chrome://gpu if the problem persists.'));
  } else {
    showFailure(t('Game startup failed. {reason}', { reason: err instanceof Error ? err.message : String(err) }));
  }
});
