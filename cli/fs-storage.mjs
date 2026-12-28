import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Zero-dependency filesystem storage adapter implementing the ThreadsStorage contract
 * for headless Node / terminal clients.
 */
function defaultState() {
  return {
    threads: [],
    activeThreadId: null,
    blockedContacts: [],
    studyAnnotations: {},
  };
}

function sanitizeMediaId(id) {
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

export function createFsStorage(dataDir = path.join(os.homedir(), '.threads')) {
  const resolvedDir = path.resolve(dataDir);
  const mediaDir = path.join(resolvedDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true, mode: 0o700 });

  const statePath = path.join(resolvedDir, 'state.json');
  const identityPath = path.join(resolvedDir, 'identity.json');
  const metaPath = path.join(resolvedDir, 'meta.json');

  function loadMeta() {
    const m = readJsonSafe(metaPath, {});
    return m && typeof m === 'object' ? m : {};
  }

  return {
    dataDir: resolvedDir,

    loadState() {
      const parsed = readJsonSafe(statePath, null);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.threads)) {
        return defaultState();
      }
      return {
        threads: parsed.threads,
        activeThreadId: parsed.activeThreadId || null,
        blockedContacts: Array.isArray(parsed.blockedContacts) ? parsed.blockedContacts : [],
        studyAnnotations:
          parsed.studyAnnotations && typeof parsed.studyAnnotations === 'object'
            ? parsed.studyAnnotations
            : {},
      };
    },

    async saveState(state) {
      writeJsonAtomic(statePath, state, 0o600);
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

    async saveMedia(meta, blob) {
      if (!meta || !meta.id) return;
      const safeId = sanitizeMediaId(meta.id);
      const binPath = path.join(mediaDir, `${safeId}.bin`);
      const metaFile = path.join(mediaDir, `${safeId}.meta.json`);
      const buf = Buffer.from(await blob.arrayBuffer());
      fs.writeFileSync(binPath, buf, { mode: 0o600 });
      writeJsonAtomic(metaFile, meta, 0o600);
    },

    async getMediaBlob(id) {
      if (!id) return null;
      const safeId = sanitizeMediaId(id);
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
      const safeId = sanitizeMediaId(id);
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
        const safeId = sanitizeMediaId(id);
        for (const ext of ['.bin', '.meta.json']) {
          try {
            fs.unlinkSync(path.join(mediaDir, `${safeId}${ext}`));
          } catch (err) {
            if (!err || err.code !== 'ENOENT') {
              // ignore cleanup errors
            }
          }
        }
      }
    },
  };
}
