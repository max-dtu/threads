(() => {
  'use strict';

  const DB_NAME = 'threads_local_db';
  const DB_VERSION = 1;
  const LEGACY_STORAGE_KEY = 'threads_app_v1';
  const FALLBACK_META_PREFIX = 'threads_meta_fb_v1_';

  let dbPromise = null;
  let useFallback = false;
  const memMeta = new Map();
  const memMedia = new Map();
  let activeKey = null; // In-memory only; never persisted
  let vaultConfig = null;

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
        return storeName === 'meta' ? fallbackMetaGet(key) : memMedia.get(key);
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
      if (value && value.id) {
        memMedia.set(value.id, value);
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
        else memMedia.delete(key);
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
          : Array.from(memMedia.values());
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
        else memMedia.clear();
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

  function defaultState() {
    return {
      version: 2,
      activeThreadId: null,
      threads: [],
      drafts: {},
      draftMedia: {},
      blockedContacts: [],
      studyAnnotations: {},
      customTemplates: [],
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
      version: 2,
      activeThreadId: raw.activeThreadId || null,
      threads: raw.threads,
      drafts: raw.drafts && typeof raw.drafts === 'object' ? raw.drafts : {},
      draftMedia: raw.draftMedia && typeof raw.draftMedia === 'object' ? raw.draftMedia : {},
      blockedContacts: sanitizeBlockedContacts(raw.blockedContacts),
      studyAnnotations: raw.studyAnnotations && typeof raw.studyAnnotations === 'object' ? raw.studyAnnotations : {},
      customTemplates: Array.isArray(raw.customTemplates) ? raw.customTemplates : [],
    };
  }

  // ---------- Initialization & Migration ----------
  async function init() {
    await openDB();
    vaultConfig = (await idbGet('meta', 'vault')) || null;

    if (vaultConfig && vaultConfig.enabled) {
      return { locked: true, state: defaultState() };
    }

    let storedState = await idbGet('meta', 'state');

    // Transparent one-time migration from legacy localStorage
    if (!storedState) {
      try {
        const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
        if (legacyRaw) {
          const parsed = JSON.parse(legacyRaw);
          if (parsed && Array.isArray(parsed.threads)) {
            storedState = normalizeState(parsed);
            await idbPut('meta', storedState, 'state');
            localStorage.removeItem(LEGACY_STORAGE_KEY);
          }
        }
      } catch {
        // Ignore legacy read errors
      }
    }

    return {
      locked: false,
      state: normalizeState(storedState),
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
    const safeState = JSON.parse(JSON.stringify(stateObj));
    if (isEncryptionEnabled()) {
      if (!activeKey) throw new Error('Vault is locked');
      const encrypted = await window.ThreadsCrypto.encryptJSON(activeKey, safeState);
      await idbPut('meta', encrypted, 'state');
    } else {
      await idbPut('meta', safeState, 'state');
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

    // Encrypt and save state + publish config + vault config
    const encryptedState = await window.ThreadsCrypto.encryptJSON(key, currentState);
    await idbPut('meta', encryptedState, 'state');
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

    await idbPut('meta', currentState, 'state');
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
      const stored = await idbGet('meta', 'state');
      return { ok: true, state: normalizeState(stored) };
    }

    const key = await window.ThreadsCrypto.unlockVault(passphrase, vaultConfig);
    if (!key) {
      return { ok: false, state: null };
    }

    const encryptedState = await idbGet('meta', 'state');
    let state = defaultState();
    if (encryptedState && encryptedState.encrypted) {
      state = normalizeState(await window.ThreadsCrypto.decryptJSON(key, encryptedState));
    } else if (encryptedState) {
      state = normalizeState(encryptedState);
    }

    activeKey = key;
    return { ok: true, state };
  }

  function lock() {
    activeKey = null;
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
    await idbClear('meta');
    await idbClear('media');
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  window.ThreadsStorage = {
    init,
    defaultState,
    isEncryptionEnabled,
    isUnlocked,
    saveState,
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
