import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFsStorage } from './fs-storage.mjs';

const CLI_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(CLI_DIR, '..');

function loadCoreScript(win, fileName, extraFetch) {
  const src = fs.readFileSync(path.join(ROOT_DIR, 'core', fileName), 'utf8');
  if (extraFetch !== undefined) {
    new Function('window', 'fetch', src)(win, extraFetch);
  } else {
    new Function('window', src)(win);
  }
}

/**
 * Loads the EXACT shared Threads headless core modules (config, crypto, chain,
 * sync, domain, engine) into Node with zero browser/DOM dependency.
 */
export async function createHeadlessApp({
  dataDir,
  relayUrl,
  offline = false,
  fetchFn,
  onEvent,
} = {}) {
  const storage = createFsStorage(dataDir);
  let state = storage.loadState();

  const win = {};
  win.ThreadsStorage = storage;

  const effectiveFetch =
    offline
      ? null
      : typeof fetchFn === 'function'
        ? fetchFn
        : typeof fetch === 'function'
          ? fetch.bind(globalThis)
          : null;

  loadCoreScript(win, 'config.js');
  loadCoreScript(win, 'crypto.js');
  loadCoreScript(win, 'chain.js');
  loadCoreScript(win, 'sync.js', effectiveFetch || undefined);
  loadCoreScript(win, 'domain.js');
  loadCoreScript(win, 'engine.js', effectiveFetch || undefined);

  const effectiveRelayUrl = offline
    ? ''
    : String(relayUrl || (win.ThreadsConfig && win.ThreadsConfig.DEFAULT_RELAY_URL) || '').trim();

  const engine = win.ThreadsEngine.createEngine({
    storage,
    getState: () => state,
    setState: (next) => {
      state = next;
    },
    getRelayUrl: () => effectiveRelayUrl,
    seenDmStore: {
      get: () => storage.getSeenDms(),
      set: (ids) => storage.saveSeenDms(ids),
    },
    fetchFn: effectiveFetch,
    onEvent,
  });

  const identity = await engine.ensureIdentity();

  return {
    win,
    engine,
    storage,
    identity,
    relayUrl: effectiveRelayUrl,
    domain: win.ThreadsDomain,
    chain: win.ThreadsChain,
    crypto: win.ThreadsCrypto,
    sync: win.ThreadsSync,
  };
}
