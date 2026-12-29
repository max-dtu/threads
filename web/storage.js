(() => {
  'use strict';

  // Option C: Normalized per-entity IndexedDB storage (Schema v3, DB_VERSION = 2)
  // Stores:
  //   - meta       (out-of-line keys: 'config', 'identity', 'sync_config', 'publish_config', 'vault')
  //   - workspaces (keyPath: 'id')
  //   - threads    (keyPath: 'id'; indexes: 'by_workspace', 'by_updated' when unencrypted)
  //   - notebooks  (keyPath: 'threadId')
  //   - drafts     (keyPath: 'threadId')
  //   - media      (keyPath: 'id')
  // Strictly DOM-free (Logic-Purity Guardrail).

  const DB_NAME = 'threads_local_db';
  const DB_VERSION = 2;
  const SCHEMA_VERSION = 3;
  const LEGACY_STORAGE_KEY = 'threads_app_v1';
  const FALLBACK_META_PREFIX = 'threads_meta_fb_v1_';
  const SYNC_CHANNEL_NAME = 'threads_local_db_sync';
  const TAB_ID = `${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
  const ENTITY_STORES = ['workspaces', 'threads', 'notebooks', 'drafts'];

  let dbPromise = null;
  let useFallback = false;
  const memMeta = new Map();
  const memStores = {
    workspaces: new Map(),
    threads: new Map(),
    notebooks: new Map(),
    drafts: new Map(),
    media: new Map(),
  };

  let activeKey = null; // In-memory only; never persisted
  let vaultConfig = null;
  let lastSnapshots = {
    config: '',
    workspaces: new Map(),
    threads: new Map(),
    notebooks: new Map(),
    drafts: new Map(),
  };

  const changeListeners = new Set();
  let syncChannel = null;

  function resetSnapshots() {
    lastSnapshots = {
      config: '',
      workspaces: new Map(),
      threads: new Map(),
      notebooks: new Map(),
      drafts: new Map(),
    };
  }

  function clonePlain(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getMemStore(storeName) {
    if (storeName === 'meta') return memMeta;
    if (!memStores[storeName]) memStores[storeName] = new Map();
    return memStores[storeName];
  }

  function keyPathOf(storeName) {
    if (storeName === 'notebooks' || storeName === 'drafts') return 'threadId';
    return 'id';
  }

  function fallbackMetaGet(key) {
    if (memMeta.has(key)) return memMeta.get(key);
    try {
      const raw = localStorage.getItem(FALLBACK_META_PREFIX + key);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        memMeta.set(key, parsed);
        return parsed;
      }
    } catch {
      // ignore
    }
    return undefined;
  }

  function fallbackMetaPut(key, value) {
    memMeta.set(key, value);
    try {
      localStorage.setItem(FALLBACK_META_PREFIX + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  function fallbackMetaDelete(key) {
    memMeta.delete(key);
    try {
      localStorage.removeItem(FALLBACK_META_PREFIX + key);
    } catch {
      // ignore
    }
  }

  function fallbackMetaClear() {
    memMeta.clear();
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(FALLBACK_META_PREFIX)) toRemove.push(k);
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore
    }
  }

  function openDB() {
    if (useFallback) return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        useFallback = true;
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('meta')) {
            db.createObjectStore('meta');
          }
          if (!db.objectStoreNames.contains('media')) {
            db.createObjectStore('media', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('workspaces')) {
            db.createObjectStore('workspaces', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('threads')) {
            const threadsStore = db.createObjectStore('threads', { keyPath: 'id' });
            threadsStore.createIndex('by_workspace', 'workspaceId', { unique: false });
            threadsStore.createIndex('by_updated', 'updatedAt', { unique: false });
          } else {
            const tx = req.transaction;
            const threadsStore = tx && tx.objectStore('threads');
            if (threadsStore) {
              if (!threadsStore.indexNames.contains('by_workspace')) {
                threadsStore.createIndex('by_workspace', 'workspaceId', { unique: false });
              }
              if (!threadsStore.indexNames.contains('by_updated')) {
                threadsStore.createIndex('by_updated', 'updatedAt', { unique: false });
              }
            }
          }
          if (!db.objectStoreNames.contains('notebooks')) {
            db.createObjectStore('notebooks', { keyPath: 'threadId' });
          }
          if (!db.objectStoreNames.contains('drafts')) {
            db.createObjectStore('drafts', { keyPath: 'threadId' });
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onclose = () => { dbPromise = null; };
          db.onversionchange = () => {
            try { db.close(); } catch { /* ignore */ }
            dbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          useFallback = true;
          resolve(null);
        };
      } catch {
        useFallback = true;
        resolve(null);
      }
    });
    return dbPromise;
  }

  function idbGet(storeName, key) {
    return openDB().then((db) => {
      if (!db) {
        return storeName === 'meta' ? fallbackMetaGet(key) : getMemStore(storeName).get(key);
      }
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    });
  }

  function putWithDb(db, storeName, value, key) {
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const req = key !== undefined ? store.put(value, key) : store.put(value);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('IndexedDB write failed'));
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      } catch (err) {
        reject(err);
      }
    });
  }

  async function idbPut(storeName, value, key) {
    const fallbackWrite = () => {
      if (storeName === 'meta') {
        return fallbackMetaPut(key, value);
      }
      const kp = keyPathOf(storeName);
      if (value && value[kp] !== undefined) {
        getMemStore(storeName).set(value[kp], value);
        return true;
      }
      return false;
    };
    const db = await openDB();
    if (!db) {
      fallbackWrite();
      return undefined;
    }
    try {
      return await putWithDb(db, storeName, value, key);
    } catch (firstErr) {
      dbPromise = null;
      const retryDb = await openDB();
      if (retryDb) {
        try {
          return await putWithDb(retryDb, storeName, value, key);
        } catch (retryErr) {
          if (storeName === 'meta' && fallbackMetaPut(key, value)) {
            useFallback = true;
            return undefined;
          }
          throw retryErr || firstErr;
        }
      }
      if (storeName === 'meta' && fallbackMetaPut(key, value)) {
        useFallback = true;
        return undefined;
      }
      throw firstErr;
    }
  }

  function idbDelete(storeName, key) {
    return openDB().then((db) => {
      if (!db) {
        if (storeName === 'meta') fallbackMetaDelete(key);
        else getMemStore(storeName).delete(key);
        return undefined;
      }
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    });
  }

  function idbGetAll(storeName) {
    return openDB().then((db) => {
      if (!db) {
        return storeName === 'meta'
          ? Array.from(memMeta.values())
          : Array.from(getMemStore(storeName).values());
      }
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    });
  }

  function idbClear(storeName) {
    return openDB().then((db) => {
      if (!db) {
        if (storeName === 'meta') fallbackMetaClear();
        else getMemStore(storeName).clear();
        return undefined;
      }
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).clear();
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    });
  }

  async function runStoreBatch(storeName, { clear = false, puts = [], deletes = [] } = {}) {
    if (!clear && puts.length === 0 && deletes.length === 0) return;
    const db = await openDB();
    if (!db) {
      if (storeName === 'meta') {
        if (clear) fallbackMetaClear();
        for (const k of deletes) fallbackMetaDelete(k);
        for (const p of puts) fallbackMetaPut(p.key, p.value);
      } else {
        const store = getMemStore(storeName);
        const kp = keyPathOf(storeName);
        if (clear) store.clear();
        for (const k of deletes) store.delete(k);
        for (const p of puts) {
          if (p.value && p.value[kp] !== undefined) store.set(p.value[kp], p.value);
        }
      }
      return;
    }
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        if (clear) store.clear();
        for (const k of deletes) store.delete(k);
        for (const p of puts) {
          if (p.key !== undefined) store.put(p.value, p.key);
          else store.put(p.value);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('IndexedDB batch failed'));
        tx.onabort = () => reject(tx.error || new Error('IndexedDB batch aborted'));
      } catch (err) {
        reject(err);
      }
    });
  }

  // ---------- Per-Record Vault Encoding ----------
  async function encodeEntityRecord(keyField, keyValue, payload, encrypted, key, extraIndexedFields = null) {
    if (encrypted) {
      if (!key) throw new Error('Vault is locked');
      const encryptedPayload = await window.ThreadsCrypto.encryptJSON(key, payload);
      return { [keyField]: keyValue, encryptedPayload };
    }
    if (extraIndexedFields) {
      return { ...payload, ...extraIndexedFields, [keyField]: keyValue };
    }
    return { ...payload, [keyField]: keyValue };
  }

  async function decodeEntityRecord(record, key) {
    if (!record) return null;
    if (record.encryptedPayload) {
      if (!key) throw new Error('Vault is locked');
      return window.ThreadsCrypto.decryptJSON(key, record.encryptedPayload);
    }
    return record;
  }

  // ---------- State Model & Snapshots ----------
  function defaultState() {
    return {
      version: SCHEMA_VERSION,
      activeThreadId: null,
      threads: [],
      drafts: {},
      draftMedia: {},
      blockedContacts: [],
      studyAnnotations: {},
      customTemplates: [],
      workspaces: [],
      activeWorkspaceId: 'personal',
    };
  }

  function sanitizeBlockedContacts(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of raw) {
      if (!entry) continue;
      const fp = String(typeof entry === 'string' ? entry : entry.fp || '').trim().toLowerCase();
      if (!fp || seen.has(fp)) continue;
      seen.add(fp);
      const name = typeof entry === 'string' ? fp : String(entry.name || fp).slice(0, 80);
      const blockedAt = typeof entry === 'string' ? Date.now() : Number(entry.blockedAt) || Date.now();
      out.push({ fp, name, blockedAt });
    }
    return out;
  }

  function normalizeState(raw) {
    if (!raw || !Array.isArray(raw.threads)) return defaultState();
    return {
      version: SCHEMA_VERSION,
      activeThreadId: raw.activeThreadId || null,
      threads: raw.threads,
      drafts: raw.drafts && typeof raw.drafts === 'object' ? raw.drafts : {},
      draftMedia: raw.draftMedia && typeof raw.draftMedia === 'object' ? raw.draftMedia : {},
      blockedContacts: sanitizeBlockedContacts(raw.blockedContacts),
      studyAnnotations: raw.studyAnnotations && typeof raw.studyAnnotations === 'object' ? raw.studyAnnotations : {},
      customTemplates: Array.isArray(raw.customTemplates) ? raw.customTemplates : [],
      workspaces: Array.isArray(raw.workspaces) ? raw.workspaces : [],
      activeWorkspaceId: typeof raw.activeWorkspaceId === 'string' && raw.activeWorkspaceId ? raw.activeWorkspaceId : 'personal',
    };
  }

  function buildConfigObject(safeState) {
    return {
      schemaVersion: SCHEMA_VERSION,
      activeWorkspaceId: safeState.activeWorkspaceId || 'personal',
      activeThreadId: safeState.activeThreadId || null,
      blockedContacts: safeState.blockedContacts || [],
      customTemplates: safeState.customTemplates || [],
      threadOrder: safeState.threads.filter((t) => t && t.id).map((t) => t.id),
    };
  }

  function collectDraftRecords(safeState) {
    const map = new Map();
    const keys = new Set([
      ...Object.keys(safeState.drafts || {}),
      ...Object.keys(safeState.draftMedia || {}),
    ]);
    for (const threadId of keys) {
      if (!threadId) continue;
      const text = typeof safeState.drafts[threadId] === 'string' ? safeState.drafts[threadId] : '';
      const media = Array.isArray(safeState.draftMedia[threadId]) ? safeState.draftMedia[threadId] : [];
      if (!text && media.length === 0) continue;
      map.set(threadId, { threadId, text, media });
    }
    return map;
  }

  function collectNotebookRecords(safeState) {
    const map = new Map();
    const src = safeState.studyAnnotations || {};
    for (const threadId of Object.keys(src)) {
      const data = src[threadId];
      if (!threadId || !data || typeof data !== 'object') continue;
      map.set(threadId, { threadId, data });
    }
    return map;
  }

  function captureSnapshots(stateObj) {
    const safe = normalizeState(clonePlain(stateObj));
    resetSnapshots();
    lastSnapshots.config = JSON.stringify(buildConfigObject(safe));
    for (const ws of safe.workspaces) {
      if (ws && ws.id) lastSnapshots.workspaces.set(ws.id, JSON.stringify(ws));
    }
    for (const th of safe.threads) {
      if (th && th.id) lastSnapshots.threads.set(th.id, JSON.stringify(th));
    }
    for (const [tid, rec] of collectNotebookRecords(safe).entries()) {
      lastSnapshots.notebooks.set(tid, JSON.stringify(rec));
    }
    for (const [tid, rec] of collectDraftRecords(safe).entries()) {
      lastSnapshots.drafts.set(tid, JSON.stringify(rec));
    }
  }

  // ---------- Multi-Tab BroadcastChannel Sync ----------
  function notifyListeners(delta) {
    for (const fn of changeListeners) {
      try {
        fn(delta);
      } catch {
        // isolate subscriber errors
      }
    }
  }

  async function handleIncomingBroadcast(msg) {
    if (!msg || typeof msg !== 'object' || msg.sourceTabId === TAB_ID) return;
    if (isEncryptionEnabled() && !activeKey) return;
    if (msg.cleared) {
      resetSnapshots();
      notifyListeners({ cleared: true });
      return;
    }
    const ch = msg.changed;
    if (!ch || typeof ch !== 'object') return;
    const key = activeKey;
    const delta = {
      config: null,
      workspaces: [],
      deletedWorkspaces: Array.isArray(ch.deletedWorkspaces) ? ch.deletedWorkspaces : [],
      threads: [],
      deletedThreads: Array.isArray(ch.deletedThreads) ? ch.deletedThreads : [],
      notebooks: [],
      deletedNotebooks: Array.isArray(ch.deletedNotebooks) ? ch.deletedNotebooks : [],
      drafts: [],
      deletedDrafts: Array.isArray(ch.deletedDrafts) ? ch.deletedDrafts : [],
    };
    try {
      if (ch.config) {
        const storedCfg = await idbGet('meta', 'config');
        const decodedCfg = storedCfg && storedCfg.encrypted
          ? await window.ThreadsCrypto.decryptJSON(key, storedCfg)
          : storedCfg;
        if (decodedCfg) {
          delta.config = decodedCfg;
          lastSnapshots.config = JSON.stringify(decodedCfg);
        }
      }
      for (const id of delta.deletedWorkspaces) lastSnapshots.workspaces.delete(id);
      for (const id of ch.workspaces || []) {
        const rec = await decodeEntityRecord(await idbGet('workspaces', id), key);
        if (rec && rec.id) {
          delta.workspaces.push(rec);
          lastSnapshots.workspaces.set(rec.id, JSON.stringify(rec));
        }
      }
      for (const id of delta.deletedThreads) lastSnapshots.threads.delete(id);
      for (const id of ch.threads || []) {
        const rec = await decodeEntityRecord(await idbGet('threads', id), key);
        if (rec && rec.id) {
          delta.threads.push(rec);
          lastSnapshots.threads.set(rec.id, JSON.stringify(rec));
        }
      }
      for (const tid of delta.deletedNotebooks) lastSnapshots.notebooks.delete(tid);
      for (const tid of ch.notebooks || []) {
        const rec = await decodeEntityRecord(await idbGet('notebooks', tid), key);
        if (rec && rec.threadId) {
          delta.notebooks.push(rec);
          lastSnapshots.notebooks.set(rec.threadId, JSON.stringify(rec));
        }
      }
      for (const tid of delta.deletedDrafts) lastSnapshots.drafts.delete(tid);
      for (const tid of ch.drafts || []) {
        const rec = await decodeEntityRecord(await idbGet('drafts', tid), key);
        if (rec && rec.threadId) {
          delta.drafts.push(rec);
          lastSnapshots.drafts.set(rec.threadId, JSON.stringify(rec));
        }
      }
      notifyListeners(delta);
    } catch {
      // Ignore transient cross-tab decode races (e.g. during vault re-key)
    }
  }

  function ensureSyncChannel() {
    if (syncChannel || typeof BroadcastChannel === 'undefined') return syncChannel;
    try {
      syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      syncChannel.onmessage = (ev) => {
        handleIncomingBroadcast(ev && ev.data);
      };
    } catch {
      syncChannel = null;
    }
    return syncChannel;
  }

  function broadcastMessage(payload) {
    const ch = ensureSyncChannel();
    if (!ch) return;
    try {
      ch.postMessage({ sourceTabId: TAB_ID, ...payload });
    } catch {
      // ignore
    }
  }

  function onExternalChange(fn) {
    if (typeof fn !== 'function') return () => {};
    ensureSyncChannel();
    changeListeners.add(fn);
    return () => changeListeners.delete(fn);
  }

  // ---------- Normalized Read / Incremental Write ----------
  async function loadNormalizedState(key) {
    const rawCfg = await idbGet('meta', 'config');
    const cfg = rawCfg && rawCfg.encrypted
      ? await window.ThreadsCrypto.decryptJSON(key, rawCfg)
      : rawCfg;

    const [rawWorkspaces, rawThreads, rawNotebooks, rawDrafts] = await Promise.all([
      idbGetAll('workspaces'),
      idbGetAll('threads'),
      idbGetAll('notebooks'),
      idbGetAll('drafts'),
    ]);

    const workspaces = [];
    for (const r of rawWorkspaces) {
      const dec = await decodeEntityRecord(r, key);
      if (dec && dec.id) workspaces.push(dec);
    }

    const threadById = new Map();
    for (const r of rawThreads) {
      const dec = await decodeEntityRecord(r, key);
      if (dec && dec.id) threadById.set(dec.id, dec);
    }
    const order = (cfg && Array.isArray(cfg.threadOrder)) ? cfg.threadOrder : [];
    const threads = [];
    const seen = new Set();
    for (const id of order) {
      if (threadById.has(id) && !seen.has(id)) {
        seen.add(id);
        threads.push(threadById.get(id));
      }
    }
    const extras = [];
    for (const [id, th] of threadById.entries()) {
      if (!seen.has(id)) extras.push(th);
    }
    extras.sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
    threads.push(...extras);

    const studyAnnotations = {};
    for (const r of rawNotebooks) {
      const dec = await decodeEntityRecord(r, key);
      if (dec && dec.threadId && dec.data && typeof dec.data === 'object') {
        studyAnnotations[dec.threadId] = dec.data;
      }
    }

    const drafts = {};
    const draftMedia = {};
    for (const r of rawDrafts) {
      const dec = await decodeEntityRecord(r, key);
      if (dec && dec.threadId) {
        if (dec.text) drafts[dec.threadId] = dec.text;
        if (Array.isArray(dec.media) && dec.media.length > 0) draftMedia[dec.threadId] = dec.media;
      }
    }

    const state = normalizeState({
      version: SCHEMA_VERSION,
      activeWorkspaceId: (cfg && cfg.activeWorkspaceId) || 'personal',
      activeThreadId: (cfg && cfg.activeThreadId) || null,
      blockedContacts: (cfg && cfg.blockedContacts) || [],
      customTemplates: (cfg && cfg.customTemplates) || [],
      workspaces,
      threads,
      studyAnnotations,
      drafts,
      draftMedia,
    });
    captureSnapshots(state);
    return state;
  }

  async function writeNormalizedState(stateObj, { key = activeKey, encrypted = isEncryptionEnabled(), fullRewrite = false, silent = false } = {}) {
    if (encrypted && !key) throw new Error('Vault is locked');
    const safe = normalizeState(clonePlain(stateObj));
    const changed = {
      config: false,
      workspaces: [],
      deletedWorkspaces: [],
      threads: [],
      deletedThreads: [],
      notebooks: [],
      deletedNotebooks: [],
      drafts: [],
      deletedDrafts: [],
    };

    // 1. Workspaces
    const wsMap = new Map();
    for (const ws of safe.workspaces) {
      if (ws && ws.id) wsMap.set(ws.id, ws);
    }
    const wsPuts = [];
    const wsDeletes = [];
    const nextWsSnaps = new Map(fullRewrite ? [] : lastSnapshots.workspaces);
    for (const [id, ws] of wsMap.entries()) {
      const json = JSON.stringify(ws);
      if (fullRewrite || lastSnapshots.workspaces.get(id) !== json) {
        wsPuts.push({ value: await encodeEntityRecord('id', id, ws, encrypted, key) });
        changed.workspaces.push(id);
        nextWsSnaps.set(id, json);
      }
    }
    if (!fullRewrite) {
      for (const prevId of lastSnapshots.workspaces.keys()) {
        if (!wsMap.has(prevId)) {
          wsDeletes.push(prevId);
          changed.deletedWorkspaces.push(prevId);
          nextWsSnaps.delete(prevId);
        }
      }
    }

    // 2. Threads
    const thMap = new Map();
    for (const th of safe.threads) {
      if (th && th.id) thMap.set(th.id, th);
    }
    const thPuts = [];
    const thDeletes = [];
    const nextThSnaps = new Map(fullRewrite ? [] : lastSnapshots.threads);
    for (const [id, th] of thMap.entries()) {
      const json = JSON.stringify(th);
      if (fullRewrite || lastSnapshots.threads.get(id) !== json) {
        const indexed = {
          workspaceId: (typeof th.workspaceId === 'string' && th.workspaceId.trim()) || 'personal',
          updatedAt: Number(th.updatedAt) || 0,
        };
        thPuts.push({ value: await encodeEntityRecord('id', id, th, encrypted, key, indexed) });
        changed.threads.push(id);
        nextThSnaps.set(id, json);
      }
    }
    if (!fullRewrite) {
      for (const prevId of lastSnapshots.threads.keys()) {
        if (!thMap.has(prevId)) {
          thDeletes.push(prevId);
          changed.deletedThreads.push(prevId);
          nextThSnaps.delete(prevId);
        }
      }
    }

    // 3. Notebooks
    const nbMap = collectNotebookRecords(safe);
    const nbPuts = [];
    const nbDeletes = [];
    const nextNbSnaps = new Map(fullRewrite ? [] : lastSnapshots.notebooks);
    for (const [tid, rec] of nbMap.entries()) {
      const json = JSON.stringify(rec);
      if (fullRewrite || lastSnapshots.notebooks.get(tid) !== json) {
        nbPuts.push({ value: await encodeEntityRecord('threadId', tid, rec, encrypted, key) });
        changed.notebooks.push(tid);
        nextNbSnaps.set(tid, json);
      }
    }
    if (!fullRewrite) {
      for (const prevTid of lastSnapshots.notebooks.keys()) {
        if (!nbMap.has(prevTid)) {
          nbDeletes.push(prevTid);
          changed.deletedNotebooks.push(prevTid);
          nextNbSnaps.delete(prevTid);
        }
      }
    }

    // 4. Drafts
    const drMap = collectDraftRecords(safe);
    const drPuts = [];
    const drDeletes = [];
    const nextDrSnaps = new Map(fullRewrite ? [] : lastSnapshots.drafts);
    for (const [tid, rec] of drMap.entries()) {
      const json = JSON.stringify(rec);
      if (fullRewrite || lastSnapshots.drafts.get(tid) !== json) {
        drPuts.push({ value: await encodeEntityRecord('threadId', tid, rec, encrypted, key) });
        changed.drafts.push(tid);
        nextDrSnaps.set(tid, json);
      }
    }
    if (!fullRewrite) {
      for (const prevTid of lastSnapshots.drafts.keys()) {
        if (!drMap.has(prevTid)) {
          drDeletes.push(prevTid);
          changed.deletedDrafts.push(prevTid);
          nextDrSnaps.delete(prevTid);
        }
      }
    }

    // 5. Config
    const cfgObj = buildConfigObject(safe);
    const cfgJson = JSON.stringify(cfgObj);
    const cfgDirty = fullRewrite || lastSnapshots.config !== cfgJson;

    await Promise.all([
      runStoreBatch('workspaces', { clear: fullRewrite, puts: wsPuts, deletes: wsDeletes }),
      runStoreBatch('threads', { clear: fullRewrite, puts: thPuts, deletes: thDeletes }),
      runStoreBatch('notebooks', { clear: fullRewrite, puts: nbPuts, deletes: nbDeletes }),
      runStoreBatch('drafts', { clear: fullRewrite, puts: drPuts, deletes: drDeletes }),
    ]);

    if (cfgDirty) {
      const storedCfg = encrypted
        ? await window.ThreadsCrypto.encryptJSON(key, cfgObj)
        : cfgObj;
      await idbPut('meta', storedCfg, 'config');
      changed.config = true;
    }
    if (fullRewrite) {
      await idbDelete('meta', 'state');
    }

    lastSnapshots.workspaces = nextWsSnaps;
    lastSnapshots.threads = nextThSnaps;
    lastSnapshots.notebooks = nextNbSnaps;
    lastSnapshots.drafts = nextDrSnaps;
    if (cfgDirty) lastSnapshots.config = cfgJson;

    const hasAnyChange =
      changed.config ||
      changed.workspaces.length > 0 ||
      changed.deletedWorkspaces.length > 0 ||
      changed.threads.length > 0 ||
      changed.deletedThreads.length > 0 ||
      changed.notebooks.length > 0 ||
      changed.deletedNotebooks.length > 0 ||
      changed.drafts.length > 0 ||
      changed.deletedDrafts.length > 0;

    if (!silent && hasAnyChange) {
      broadcastMessage({ changed });
    }
    return changed;
  }

  // ---------- Initialization & Migration ----------
  async function init() {
    await openDB();
    ensureSyncChannel();
    vaultConfig = (await idbGet('meta', 'vault')) || null;

    if (vaultConfig && vaultConfig.enabled) {
      resetSnapshots();
      return { locked: true, state: defaultState() };
    }

    const storedCfg = await idbGet('meta', 'config');
    if (storedCfg && !storedCfg.encrypted && Number(storedCfg.schemaVersion) >= SCHEMA_VERSION) {
      const state = await loadNormalizedState(null);
      return { locked: false, state };
    }

    // Transparent one-time migration from v2 meta['state'] or legacy localStorage
    let legacyState = await idbGet('meta', 'state');
    if (!legacyState) {
      try {
        const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
        if (legacyRaw) {
          const parsed = JSON.parse(legacyRaw);
          if (parsed && Array.isArray(parsed.threads)) {
            legacyState = parsed;
            localStorage.removeItem(LEGACY_STORAGE_KEY);
          }
        }
      } catch {
        // Ignore legacy read errors
      }
    }

    if (legacyState && !legacyState.encrypted) {
      const migrated = normalizeState(legacyState);
      await writeNormalizedState(migrated, { key: null, encrypted: false, fullRewrite: true, silent: true });
      return { locked: false, state: migrated };
    }

    resetSnapshots();
    return {
      locked: false,
      state: defaultState(),
    };
  }

  function isEncryptionEnabled() {
    return Boolean(vaultConfig && vaultConfig.enabled);
  }

  function isUnlocked() {
    return !isEncryptionEnabled() || Boolean(activeKey);
  }

  // ---------- Signing Identity Read/Write ----------
  async function getIdentity() {
    const stored = await idbGet('meta', 'identity');
    if (!stored) return null;
    if (stored.encrypted) {
      if (!activeKey) return null;
      return window.ThreadsCrypto.decryptJSON(activeKey, stored);
    }
    return stored;
  }

  async function saveIdentity(identityObj) {
    if (!identityObj) {
      await idbDelete('meta', 'identity');
      return;
    }
    if (isEncryptionEnabled()) {
      if (!activeKey) throw new Error('Vault is locked');
      const encrypted = await window.ThreadsCrypto.encryptJSON(activeKey, identityObj);
      await idbPut('meta', encrypted, 'identity');
    } else {
      await idbPut('meta', identityObj, 'identity');
    }
  }

  // ---------- Sync Relay Config Read/Write ----------
  async function getSyncConfig() {
    const stored = await idbGet('meta', 'sync_config');
    if (!stored) return null;
    if (stored.encrypted) {
      if (!activeKey) return null;
      return window.ThreadsCrypto.decryptJSON(activeKey, stored);
    }
    return stored;
  }

  async function saveSyncConfig(configObj) {
    if (!configObj) {
      await idbDelete('meta', 'sync_config');
      return;
    }
    if (isEncryptionEnabled()) {
      if (!activeKey) throw new Error('Vault is locked');
      const encrypted = await window.ThreadsCrypto.encryptJSON(activeKey, configObj);
      await idbPut('meta', encrypted, 'sync_config');
    } else {
      await idbPut('meta', configObj, 'sync_config');
    }
  }

  // ---------- Publish Config Read/Write ----------
  async function getPublishConfig() {
    const stored = await idbGet('meta', 'publish_config');
    if (!stored) return null;
    if (stored.encrypted) {
      if (!activeKey) return null;
      return window.ThreadsCrypto.decryptJSON(activeKey, stored);
    }
    return stored;
  }

  async function savePublishConfig(configObj) {
    if (!configObj) {
      await idbDelete('meta', 'publish_config');
      return;
    }
    if (isEncryptionEnabled()) {
      if (!activeKey) throw new Error('Vault is locked');
      const encrypted = await window.ThreadsCrypto.encryptJSON(activeKey, configObj);
      await idbPut('meta', encrypted, 'publish_config');
    } else {
      await idbPut('meta', configObj, 'publish_config');
    }
  }

  // ---------- State Read/Write ----------
  async function saveState(stateObj) {
    await writeNormalizedState(stateObj);
  }

  async function saveThread(thread) {
    if (!thread || !thread.id) return;
    const encrypted = isEncryptionEnabled();
    if (encrypted && !activeKey) throw new Error('Vault is locked');
    const safe = clonePlain(thread);
    const indexed = {
      workspaceId: (typeof safe.workspaceId === 'string' && safe.workspaceId.trim()) || 'personal',
      updatedAt: Number(safe.updatedAt) || 0,
    };
    const rec = await encodeEntityRecord('id', safe.id, safe, encrypted, activeKey, indexed);
    await idbPut('threads', rec);
    lastSnapshots.threads.set(safe.id, JSON.stringify(safe));
    broadcastMessage({ changed: { threads: [safe.id] } });
  }

  async function deleteThread(threadId) {
    if (!threadId) return;
    await Promise.all([
      idbDelete('threads', threadId),
      idbDelete('notebooks', threadId),
      idbDelete('drafts', threadId),
    ]);
    lastSnapshots.threads.delete(threadId);
    lastSnapshots.notebooks.delete(threadId);
    lastSnapshots.drafts.delete(threadId);
    broadcastMessage({
      changed: {
        deletedThreads: [threadId],
        deletedNotebooks: [threadId],
        deletedDrafts: [threadId],
      },
    });
  }

  async function getStorageStats() {
    const [ws, th, nb, dr, md] = await Promise.all([
      idbGetAll('workspaces'),
      idbGetAll('threads'),
      idbGetAll('notebooks'),
      idbGetAll('drafts'),
      idbGetAll('media'),
    ]);
    return {
      dbVersion: DB_VERSION,
      schemaVersion: SCHEMA_VERSION,
      workspaces: ws.length,
      threads: th.length,
      notebooks: nb.length,
      drafts: dr.length,
      media: md.length,
      encrypted: isEncryptionEnabled(),
    };
  }

  // ---------- Durability, Quota & Orphaned-Media GC ----------
  async function requestPersistentStorage() {
    if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.persist !== 'function') {
      return { supported: false, persisted: false };
    }
    try {
      const persisted = await navigator.storage.persist();
      return { supported: true, persisted: Boolean(persisted) };
    } catch {
      return { supported: true, persisted: false };
    }
  }

  async function getStorageQuota() {
    if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.estimate !== 'function') {
      return { supported: false, usage: 0, quota: 0, percent: 0, persisted: false };
    }
    try {
      const [est, persisted] = await Promise.all([
        navigator.storage.estimate(),
        typeof navigator.storage.persisted === 'function' ? navigator.storage.persisted().catch(() => false) : false,
      ]);
      const usage = Number(est && est.usage) || 0;
      const quota = Number(est && est.quota) || 0;
      const percent = quota > 0 ? Math.min(100, Math.round((usage / quota) * 100)) : 0;
      return { supported: true, usage, quota, percent, persisted: Boolean(persisted) };
    } catch {
      return { supported: false, usage: 0, quota: 0, percent: 0, persisted: false };
    }
  }

  function extractMediaIdsFromText(text) {
    const str = String(text || '');
    if (!str) return [];
    const D = typeof window !== 'undefined' ? window.ThreadsDomain : null;
    if (D && typeof D.extractReferencedMediaIds === 'function') {
      return D.extractReferencedMediaIds(str);
    }
    const ids = [];
    const re = /\(media:([^\s)]+)\)/g;
    let m;
    while ((m = re.exec(str)) !== null) {
      if (m[1]) ids.push(m[1]);
    }
    return ids;
  }

  async function collectOrphanedMedia(stateObj, { dryRun = false } = {}) {
    if (isEncryptionEnabled() && !activeKey) {
      return { ok: false, skipped: 'locked', totalMedia: 0, referencedCount: 0, orphanCount: 0, removed: 0, freedBytes: 0, orphanIds: [] };
    }
    if (!stateObj || typeof stateObj !== 'object' || !Array.isArray(stateObj.threads)) {
      return { ok: false, skipped: 'invalid_state', totalMedia: 0, referencedCount: 0, orphanCount: 0, removed: 0, freedBytes: 0, orphanIds: [] };
    }
    const referencedIds = new Set();
    for (const th of stateObj.threads) {
      if (!th || !Array.isArray(th.messages)) continue;
      for (const msg of th.messages) {
        if (!msg) continue;
        if (Array.isArray(msg.attachments)) {
          for (const att of msg.attachments) {
            if (att && typeof att.id === 'string' && att.id) referencedIds.add(att.id);
          }
        }
        if (typeof msg.text === 'string' && msg.text.includes('media:')) {
          for (const id of extractMediaIdsFromText(msg.text)) referencedIds.add(id);
        }
      }
    }
    if (stateObj.drafts && typeof stateObj.drafts === 'object') {
      for (const draftText of Object.values(stateObj.drafts)) {
        if (typeof draftText === 'string' && draftText.includes('media:')) {
          for (const id of extractMediaIdsFromText(draftText)) referencedIds.add(id);
        }
      }
    }
    if (stateObj.draftMedia && typeof stateObj.draftMedia === 'object') {
      for (const items of Object.values(stateObj.draftMedia)) {
        if (!Array.isArray(items)) continue;
        for (const item of items) {
          const id = typeof item === 'string' ? item : (item && typeof item.id === 'string' ? item.id : '');
          if (id) referencedIds.add(id);
        }
      }
    }
    if (stateObj.studyAnnotations && typeof stateObj.studyAnnotations === 'object') {
      for (const nbMap of Object.values(stateObj.studyAnnotations)) {
        const sheetRec = nbMap && typeof nbMap === 'object' ? nbMap.__sheet__ : null;
        if (!sheetRec || typeof sheetRec !== 'object') continue;
        if (typeof sheetRec.sheet === 'string' && sheetRec.sheet.includes('media:')) {
          for (const id of extractMediaIdsFromText(sheetRec.sheet)) referencedIds.add(id);
        }
        if (Array.isArray(sheetRec.tabs)) {
          for (const tab of sheetRec.tabs) {
            if (tab && typeof tab.content === 'string' && tab.content.includes('media:')) {
              for (const id of extractMediaIdsFromText(tab.content)) referencedIds.add(id);
            }
          }
        }
      }
    }
    const allMedia = await idbGetAll('media');
    const orphanIds = [];
    let freedBytes = 0;
    for (const item of allMedia) {
      if (!item || typeof item.id !== 'string') continue;
      if (!referencedIds.has(item.id)) {
        orphanIds.push(item.id);
        freedBytes += Number(item.size) || (item.blob && Number(item.blob.size)) || 0;
      }
    }
    if (!dryRun && orphanIds.length > 0) {
      await deleteMediaBatch(orphanIds);
    }
    return {
      ok: true,
      totalMedia: allMedia.length,
      referencedCount: referencedIds.size,
      orphanCount: orphanIds.length,
      removed: dryRun ? 0 : orphanIds.length,
      freedBytes,
      orphanIds,
    };
  }

  // ---------- Persistent Sync Outbox ----------
  async function getSyncOutbox() {
    const stored = await idbGet('meta', 'sync_outbox');
    if (!stored) return [];
    if (stored.encrypted) {
      if (!activeKey) return [];
      const dec = await window.ThreadsCrypto.decryptJSON(activeKey, stored).catch(() => null);
      return Array.isArray(dec) ? dec : [];
    }
    return Array.isArray(stored) ? stored : [];
  }

  async function saveSyncOutbox(list) {
    const safe = Array.isArray(list) ? list : [];
    if (safe.length === 0) {
      await idbDelete('meta', 'sync_outbox');
      return;
    }
    if (isEncryptionEnabled()) {
      if (!activeKey) return;
      const encrypted = await window.ThreadsCrypto.encryptJSON(activeKey, safe);
      await idbPut('meta', encrypted, 'sync_outbox');
    } else {
      await idbPut('meta', safe, 'sync_outbox');
    }
  }

  // ---------- Media Read/Write ----------
  async function saveMedia(meta, blob) {
    const record = {
      id: meta.id,
      name: meta.name || 'attachment',
      mime: meta.mime || blob.type || 'application/octet-stream',
      size: meta.size || blob.size || 0,
      kind: meta.kind || 'file',
      ...(meta.duration !== undefined ? { duration: meta.duration } : {}),
    };

    if (isEncryptionEnabled()) {
      if (!activeKey) throw new Error('Vault is locked');
      record.encryptedPayload = await window.ThreadsCrypto.encryptBlob(activeKey, blob);
    } else {
      record.blob = blob;
    }

    await idbPut('media', record);
  }

  async function getMediaBlob(id) {
    const record = await idbGet('media', id);
    if (!record) return null;

    if (record.encryptedPayload) {
      if (!activeKey) throw new Error('Vault is locked');
      return window.ThreadsCrypto.decryptBlob(activeKey, record.encryptedPayload, record.mime);
    }
    return record.blob || null;
  }

  async function deleteMediaBatch(ids) {
    if (!Array.isArray(ids) || ids.length === 0) return;
    await Promise.all(ids.map((id) => idbDelete('media', id)));
  }

  // ---------- Encryption Lifecycle ----------
  async function enableEncryption(passphrase, currentState) {
    if (!window.ThreadsCrypto.isSupported()) {
      throw new Error('Web Crypto API is unavailable in this browser context.');
    }

    const { key, config } = await window.ThreadsCrypto.createVaultConfig(passphrase);

    // Encrypt all existing media blobs
    const allMedia = await idbGetAll('media');
    for (const item of allMedia) {
      let plainBlob = item.blob;
      if (item.encryptedPayload && activeKey) {
        plainBlob = await window.ThreadsCrypto.decryptBlob(
          activeKey,
          item.encryptedPayload,
          item.mime
        );
      }
      if (plainBlob) {
        const encryptedPayload = await window.ThreadsCrypto.encryptBlob(key, plainBlob);
        const updated = {
          id: item.id,
          name: item.name,
          mime: item.mime,
          size: item.size,
          kind: item.kind,
          ...(item.duration !== undefined ? { duration: item.duration } : {}),
          encryptedPayload,
        };
        await idbPut('media', updated);
      }
    }

    // Encrypt and save all normalized v3 stores + configs
    await writeNormalizedState(currentState, { key, encrypted: true, fullRewrite: true, silent: true });
    const pubCfg = await getPublishConfig();
    if (pubCfg) {
      const encPub = await window.ThreadsCrypto.encryptJSON(key, pubCfg);
      await idbPut('meta', encPub, 'publish_config');
    }
    const ident = await getIdentity();
    if (ident) {
      const encIdent = await window.ThreadsCrypto.encryptJSON(key, ident);
      await idbPut('meta', encIdent, 'identity');
    }
    const syncCfg = await getSyncConfig();
    if (syncCfg) {
      const encSync = await window.ThreadsCrypto.encryptJSON(key, syncCfg);
      await idbPut('meta', encSync, 'sync_config');
    }
    await idbPut('meta', config, 'vault');

    activeKey = key;
    vaultConfig = config;
  }

  async function disableEncryption(currentState) {
    if (!isEncryptionEnabled()) return;
    if (!activeKey) throw new Error('Vault is locked');

    // Decrypt all media back to plain blobs
    const allMedia = await idbGetAll('media');
    for (const item of allMedia) {
      if (item.encryptedPayload) {
        const plainBlob = await window.ThreadsCrypto.decryptBlob(
          activeKey,
          item.encryptedPayload,
          item.mime
        );
        const updated = {
          id: item.id,
          name: item.name,
          mime: item.mime,
          size: item.size,
          kind: item.kind,
          ...(item.duration !== undefined ? { duration: item.duration } : {}),
          blob: plainBlob,
        };
        await idbPut('media', updated);
      }
    }

    await writeNormalizedState(currentState, { key: null, encrypted: false, fullRewrite: true, silent: true });
    const pubCfg = await getPublishConfig();
    if (pubCfg) {
      await idbPut('meta', pubCfg, 'publish_config');
    }
    const ident = await getIdentity();
    if (ident) {
      await idbPut('meta', ident, 'identity');
    }
    const syncCfg = await getSyncConfig();
    if (syncCfg) {
      await idbPut('meta', syncCfg, 'sync_config');
    }
    await idbDelete('meta', 'vault');

    activeKey = null;
    vaultConfig = null;
  }

  async function unlock(passphrase) {
    if (!isEncryptionEnabled()) {
      const storedCfg = await idbGet('meta', 'config');
      if (storedCfg && !storedCfg.encrypted && Number(storedCfg.schemaVersion) >= SCHEMA_VERSION) {
        const state = await loadNormalizedState(null);
        return { ok: true, state };
      }
      const stored = await idbGet('meta', 'state');
      const state = normalizeState(stored);
      captureSnapshots(state);
      return { ok: true, state };
    }

    const key = await window.ThreadsCrypto.unlockVault(passphrase, vaultConfig);
    if (!key) {
      return { ok: false, state: null };
    }

    const storedCfg = await idbGet('meta', 'config');
    let state;
    if (storedCfg) {
      state = await loadNormalizedState(key);
    } else {
      const encryptedState = await idbGet('meta', 'state');
      if (encryptedState && encryptedState.encrypted) {
        state = normalizeState(await window.ThreadsCrypto.decryptJSON(key, encryptedState));
      } else if (encryptedState) {
        state = normalizeState(encryptedState);
      } else {
        state = defaultState();
      }
      await writeNormalizedState(state, { key, encrypted: true, fullRewrite: true, silent: true });
    }

    activeKey = key;
    return { ok: true, state };
  }

  function lock() {
    activeKey = null;
    resetSnapshots();
  }

  // ---------- Backup Export / Import ----------
  async function exportAllMediaBase64() {
    const allMedia = await idbGetAll('media');
    const out = [];
    for (const item of allMedia) {
      const blob = item.encryptedPayload
        ? await window.ThreadsCrypto.decryptBlob(activeKey, item.encryptedPayload, item.mime)
        : item.blob;
      if (!blob) continue;
      const buf = new Uint8Array(await blob.arrayBuffer());
      out.push({
        id: item.id,
        name: item.name,
        mime: item.mime,
        size: item.size,
        kind: item.kind,
        ...(item.duration !== undefined ? { duration: item.duration } : {}),
        base64: window.ThreadsCrypto.bytesToBase64(buf),
      });
    }
    return out;
  }

  async function replaceAllMediaFromBase64(mediaList) {
    await idbClear('media');
    if (!Array.isArray(mediaList)) return;
    for (const item of mediaList) {
      if (!item || typeof item.id !== 'string' || typeof item.base64 !== 'string') continue;
      const bytes = window.ThreadsCrypto.base64ToBytes(item.base64);
      const blob = new Blob([bytes], { type: item.mime || 'application/octet-stream' });
      await saveMedia(item, blob);
    }
  }

  async function clearAll() {
    activeKey = null;
    vaultConfig = null;
    resetSnapshots();
    await Promise.all([
      idbClear('meta'),
      ...ENTITY_STORES.map((name) => idbClear(name)),
      idbClear('media'),
    ]);
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // ignore
    }
    broadcastMessage({ cleared: true });
  }

  window.ThreadsStorage = {
    init,
    defaultState,
    isEncryptionEnabled,
    isUnlocked,
    saveState,
    saveThread,
    deleteThread,
    getStorageStats,
    requestPersistentStorage,
    getStorageQuota,
    collectOrphanedMedia,
    getSyncOutbox,
    saveSyncOutbox,
    onExternalChange,
    getIdentity,
    saveIdentity,
    getPublishConfig,
    savePublishConfig,
    getSyncConfig,
    saveSyncConfig,
    saveMedia,
    getMediaBlob,
    deleteMediaBatch,
    enableEncryption,
    disableEncryption,
    unlock,
    lock,
    exportAllMediaBase64,
    replaceAllMediaFromBase64,
    clearAll,
  };
})();
