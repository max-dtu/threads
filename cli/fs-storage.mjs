import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Option C: Zero-dependency normalized filesystem storage adapter (Schema v3)
 * implementing the ThreadsStorage contract for headless Node / terminal clients.
 * Layout:
 *   config.json           (schemaVersion, activeWorkspaceId, activeThreadId, blockedContacts, customTemplates, threadOrder)
 *   workspaces.json       (workspaces array)
 *   threads/<id>.json     (one atomic JSON file per thread)
 *   notebooks/<id>.json   (one atomic JSON file per thread's studyAnnotations)
 *   media/<id>.bin/.meta.json
 */
const SCHEMA_VERSION = 3;

function defaultState() {
  return {
    version: SCHEMA_VERSION,
    threads: [],
    activeThreadId: null,
    blockedContacts: [],
    studyAnnotations: {},
    workspaces: [],
    activeWorkspaceId: 'personal',
    customTemplates: [],
  };
}

function sanitizeId(id) {
  return String(id || '').replace(/[^a-zA-Z0-9._-]/g, '_');
}

function writeJsonAtomic(filePath, obj, mode = 0o600) {
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(obj, null, 2), { encoding: 'utf8', mode });
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function unlinkSafe(filePath) {
  try {
    fs.unlinkSync(filePath);
  } catch (err) {
    if (!err || err.code !== 'ENOENT') {
      // ignore cleanup errors
    }
  }
}

export function createFsStorage(dataDir = path.join(os.homedir(), '.threads')) {
  const resolvedDir = path.resolve(dataDir);
  const mediaDir = path.join(resolvedDir, 'media');
  const threadsDir = path.join(resolvedDir, 'threads');
  const notebooksDir = path.join(resolvedDir, 'notebooks');
  fs.mkdirSync(mediaDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(threadsDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(notebooksDir, { recursive: true, mode: 0o700 });

  const configPath = path.join(resolvedDir, 'config.json');
  const workspacesPath = path.join(resolvedDir, 'workspaces.json');
  const legacyStatePath = path.join(resolvedDir, 'state.json');
  const legacyBackupPath = path.join(resolvedDir, 'state.v2.bak.json');
  const identityPath = path.join(resolvedDir, 'identity.json');
  const metaPath = path.join(resolvedDir, 'meta.json');

  const lastHashes = {
    config: '',
    workspaces: '',
    threads: new Map(),   // threadId -> json string
    notebooks: new Map(), // threadId -> json string
  };

  function resetHashes() {
    lastHashes.config = '';
    lastHashes.workspaces = '';
    lastHashes.threads.clear();
    lastHashes.notebooks.clear();
  }

  function loadMeta() {
    const m = readJsonSafe(metaPath, {});
    return m && typeof m === 'object' ? m : {};
  }

  function saveNormalized(state) {
    const safeThreads = Array.isArray(state && state.threads) ? state.threads : [];
    const safeWorkspaces = Array.isArray(state && state.workspaces) ? state.workspaces : [];
    const safeNotebooks = state && state.studyAnnotations && typeof state.studyAnnotations === 'object'
      ? state.studyAnnotations
      : {};
    const cfg = {
      schemaVersion: SCHEMA_VERSION,
      activeWorkspaceId: (state && typeof state.activeWorkspaceId === 'string' && state.activeWorkspaceId) || 'personal',
      activeThreadId: (state && state.activeThreadId) || null,
      blockedContacts: Array.isArray(state && state.blockedContacts) ? state.blockedContacts : [],
      customTemplates: Array.isArray(state && state.customTemplates) ? state.customTemplates : [],
      threadOrder: safeThreads.filter((t) => t && t.id).map((t) => t.id),
    };

    // 1. Threads (incremental per-file write + delete removed)
    const seenThreads = new Set();
    for (const th of safeThreads) {
      if (!th || !th.id) continue;
      seenThreads.add(th.id);
      const json = JSON.stringify(th);
      if (lastHashes.threads.get(th.id) !== json) {
        writeJsonAtomic(path.join(threadsDir, `${sanitizeId(th.id)}.json`), th, 0o600);
        lastHashes.threads.set(th.id, json);
      }
    }
    for (const prevId of Array.from(lastHashes.threads.keys())) {
      if (!seenThreads.has(prevId)) {
        unlinkSafe(path.join(threadsDir, `${sanitizeId(prevId)}.json`));
        lastHashes.threads.delete(prevId);
      }
    }

    // 2. Notebooks (incremental per-file write + delete removed)
    const seenNotebooks = new Set();
    for (const tid of Object.keys(safeNotebooks)) {
      const data = safeNotebooks[tid];
      if (!tid || !data || typeof data !== 'object') continue;
      seenNotebooks.add(tid);
      const json = JSON.stringify(data);
      if (lastHashes.notebooks.get(tid) !== json) {
        writeJsonAtomic(path.join(notebooksDir, `${sanitizeId(tid)}.json`), data, 0o600);
        lastHashes.notebooks.set(tid, json);
      }
    }
    for (const prevTid of Array.from(lastHashes.notebooks.keys())) {
      if (!seenNotebooks.has(prevTid)) {
        unlinkSafe(path.join(notebooksDir, `${sanitizeId(prevTid)}.json`));
        lastHashes.notebooks.delete(prevTid);
      }
    }

    // 3. Workspaces
    const wsJson = JSON.stringify(safeWorkspaces);
    if (lastHashes.workspaces !== wsJson) {
      writeJsonAtomic(workspacesPath, safeWorkspaces, 0o600);
      lastHashes.workspaces = wsJson;
    }

    // 4. Config
    const cfgJson = JSON.stringify(cfg);
    if (lastHashes.config !== cfgJson) {
      writeJsonAtomic(configPath, cfg, 0o600);
      lastHashes.config = cfgJson;
    }
  }

  return {
    dataDir: resolvedDir,

    loadState() {
      resetHashes();
      const cfg = readJsonSafe(configPath, null);
      if (cfg && typeof cfg === 'object' && Number(cfg.schemaVersion) >= SCHEMA_VERSION) {
        const workspaces = readJsonSafe(workspacesPath, []);
        const threadById = new Map();
        for (const f of fs.readdirSync(threadsDir)) {
          if (!f.endsWith('.json')) continue;
          const th = readJsonSafe(path.join(threadsDir, f), null);
          if (th && th.id) {
            threadById.set(th.id, th);
            lastHashes.threads.set(th.id, JSON.stringify(th));
          }
        }
        const order = Array.isArray(cfg.threadOrder) ? cfg.threadOrder : [];
        const threads = [];
        const seen = new Set();
        for (const id of order) {
          if (threadById.has(id) && !seen.has(id)) {
            seen.add(id);
            threads.push(threadById.get(id));
          }
        }
        for (const [id, th] of threadById.entries()) {
          if (!seen.has(id)) threads.push(th);
        }

        const studyAnnotations = {};
        for (const f of fs.readdirSync(notebooksDir)) {
          if (!f.endsWith('.json')) continue;
          const tid = f.slice(0, -'.json'.length);
          const data = readJsonSafe(path.join(notebooksDir, f), null);
          if (tid && data && typeof data === 'object') {
            studyAnnotations[tid] = data;
            lastHashes.notebooks.set(tid, JSON.stringify(data));
          }
        }

        const cleanWorkspaces = Array.isArray(workspaces) ? workspaces : [];
        lastHashes.workspaces = JSON.stringify(cleanWorkspaces);
        lastHashes.config = JSON.stringify({
          schemaVersion: SCHEMA_VERSION,
          activeWorkspaceId: typeof cfg.activeWorkspaceId === 'string' && cfg.activeWorkspaceId ? cfg.activeWorkspaceId : 'personal',
          activeThreadId: cfg.activeThreadId || null,
          blockedContacts: Array.isArray(cfg.blockedContacts) ? cfg.blockedContacts : [],
          customTemplates: Array.isArray(cfg.customTemplates) ? cfg.customTemplates : [],
          threadOrder: threads.filter((t) => t && t.id).map((t) => t.id),
        });

        return {
          version: SCHEMA_VERSION,
          threads,
          activeThreadId: cfg.activeThreadId || null,
          blockedContacts: Array.isArray(cfg.blockedContacts) ? cfg.blockedContacts : [],
          studyAnnotations,
          workspaces: cleanWorkspaces,
          activeWorkspaceId: typeof cfg.activeWorkspaceId === 'string' && cfg.activeWorkspaceId ? cfg.activeWorkspaceId : 'personal',
          customTemplates: Array.isArray(cfg.customTemplates) ? cfg.customTemplates : [],
        };
      }

      // Automatic one-time migration from legacy state.json
      const parsed = readJsonSafe(legacyStatePath, null);
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.threads)) {
        const migrated = {
          version: SCHEMA_VERSION,
          threads: parsed.threads,
          activeThreadId: parsed.activeThreadId || null,
          blockedContacts: Array.isArray(parsed.blockedContacts) ? parsed.blockedContacts : [],
          studyAnnotations:
            parsed.studyAnnotations && typeof parsed.studyAnnotations === 'object'
              ? parsed.studyAnnotations
              : {},
          workspaces: Array.isArray(parsed.workspaces) ? parsed.workspaces : [],
          activeWorkspaceId: typeof parsed.activeWorkspaceId === 'string' && parsed.activeWorkspaceId ? parsed.activeWorkspaceId : 'personal',
          customTemplates: Array.isArray(parsed.customTemplates) ? parsed.customTemplates : [],
        };
        saveNormalized(migrated);
        try {
          fs.renameSync(legacyStatePath, legacyBackupPath);
        } catch {
          // ignore backup rename failure
        }
        return migrated;
      }

      return defaultState();
    },

    async saveState(state) {
      saveNormalized(state);
    },

    async getIdentity() {
      const parsed = readJsonSafe(identityPath, null);
      return parsed && typeof parsed === 'object' && parsed.fingerprint ? parsed : null;
    },

    async saveIdentity(identity) {
      writeJsonAtomic(identityPath, identity, 0o600);
    },

    getSeenDms() {
      const meta = loadMeta();
      return Array.isArray(meta.seenDms) ? meta.seenDms : [];
    },

    saveSeenDms(ids) {
      const meta = loadMeta();
      meta.seenDms = Array.isArray(ids) ? ids : [];
      writeJsonAtomic(metaPath, meta, 0o600);
    },

    async getSyncOutbox() {
      const outboxPath = path.join(resolvedDir, 'outbox.json');
      const parsed = readJsonSafe(outboxPath, []);
      return Array.isArray(parsed) ? parsed : [];
    },

    async saveSyncOutbox(list) {
      const outboxPath = path.join(resolvedDir, 'outbox.json');
      const safe = Array.isArray(list) ? list : [];
      if (safe.length === 0) {
        unlinkSafe(outboxPath);
        return;
      }
      writeJsonAtomic(outboxPath, safe, 0o600);
    },

    async saveMedia(meta, blob) {
      if (!meta || !meta.id) return;
      const safeId = sanitizeId(meta.id);
      const binPath = path.join(mediaDir, `${safeId}.bin`);
      const metaFile = path.join(mediaDir, `${safeId}.meta.json`);
      const buf = Buffer.from(await blob.arrayBuffer());
      fs.writeFileSync(binPath, buf, { mode: 0o600 });
      writeJsonAtomic(metaFile, meta, 0o600);
    },

    async getMediaBlob(id) {
      if (!id) return null;
      const safeId = sanitizeId(id);
      const binPath = path.join(mediaDir, `${safeId}.bin`);
      const metaFile = path.join(mediaDir, `${safeId}.meta.json`);
      try {
        if (!fs.existsSync(binPath)) return null;
        const buf = fs.readFileSync(binPath);
        const meta = readJsonSafe(metaFile, {});
        const type = (meta && meta.mime) || 'application/octet-stream';
        return new Blob([buf], { type });
      } catch {
        return null;
      }
    },

    getMediaFilePath(id) {
      if (!id) return null;
      const safeId = sanitizeId(id);
      const binPath = path.join(mediaDir, `${safeId}.bin`);
      const metaFile = path.join(mediaDir, `${safeId}.meta.json`);
      return {
        path: binPath,
        metaPath: metaFile,
        exists: fs.existsSync(binPath),
      };
    },

    async deleteMediaBatch(ids) {
      for (const id of ids || []) {
        const safeId = sanitizeId(id);
        for (const ext of ['.bin', '.meta.json']) {
          unlinkSafe(path.join(mediaDir, `${safeId}${ext}`));
        }
      }
    },
  };
}
