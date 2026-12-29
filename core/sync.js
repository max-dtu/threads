(() => {
  'use strict';

  function cleanRelayUrl(url) {
    return String(url || '').trim().replace(/\/+$/, '');
  }

  function encodeB64UrlJson(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    return window.ThreadsCrypto.bytesToBase64(bytes)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }

  function decodeB64UrlJson(str) {
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const bytes = window.ThreadsCrypto.base64ToBytes(b64);
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  async function computeChannelId(threadId, syncKey) {
    return window.ThreadsCrypto.sha256Hex(`threads-zk-channel-v1:${threadId}:${syncKey}`);
  }

  async function checkRelayHealth(relayUrl) {
    const base = cleanRelayUrl(relayUrl);
    if (!base) return false;
    try {
      const res = await fetch(`${base}/health`);
      if (!res.ok) return false;
      const data = await res.json();
      return Boolean(data && data.ok);
    } catch {
      return false;
    }
  }

  async function ensureThreadSyncMeta(thread, relayUrl) {
    const base = cleanRelayUrl(relayUrl);
    if (!base) throw new Error('Relay URL is required.');
    if (!thread.sync || !thread.sync.syncKey || !thread.sync.channelId) {
      const syncKey = window.ThreadsCrypto.generateSyncKeyB64Url();
      const writeToken = window.ThreadsCrypto.generateSyncKeyB64Url();
      const channelId = await computeChannelId(thread.id, syncKey);
      thread.sync = {
        relayUrl: base,
        channelId,
        syncKey,
        writeToken,
        readOnly: false,
        lastVersion: 0,
      };
    } else {
      thread.sync.relayUrl = base;
      if (!thread.sync.readOnly && !thread.sync.writeToken) {
        thread.sync.writeToken = window.ThreadsCrypto.generateSyncKeyB64Url();
      }
    }
    return thread.sync;
  }

  async function pushThread(thread) {
    if (!thread || !thread.verifiable || !thread.sync) {
      return { ok: false, skipped: true };
    }
    if (thread.sync.readOnly) {
      return { ok: false, readOnly: true };
    }
    const { relayUrl, channelId, syncKey, writeToken } = thread.sync;
    const base = cleanRelayUrl(relayUrl);
    if (!base || !channelId || !syncKey) return { ok: false, skipped: true };

    const bundle = await window.ThreadsChain.exportSignedThreadBundle(thread);
    // Strip secret writeToken and sender-local myReactions from exported bundle
    if (bundle && bundle.thread) {
      const { myReactions: _omitMine, ...safeThread } = bundle.thread;
      if (safeThread.sync) {
        const { writeToken: _omit, ...safeSync } = safeThread.sync;
        safeThread.sync = safeSync;
      }
      bundle.thread = safeThread;
    }
    const envelope = await window.ThreadsCrypto.encryptJSONWithRawKey(syncKey, bundle);
    const writeTokenHash = writeToken ? await window.ThreadsCrypto.sha256Hex(writeToken) : '';
    const rawOwnerFp = String(
      (thread.messages && thread.messages[0] && thread.messages[0].author && thread.messages[0].author.fingerprint) ||
        thread.ownerFp ||
        ''
    )
      .trim()
      .toLowerCase();
    const ownerFp = /^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(rawOwnerFp) ? rawOwnerFp : '';

    const res = await fetch(`${base}/relay/${encodeURIComponent(channelId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        envelope,
        nodeCount: (thread.messages || []).length,
        ...(writeToken ? { writeToken, writeTokenHash } : {}),
        ...(ownerFp ? { ownerFp } : {}),
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (res.status === 409) {
      return { ok: false, conflict: true, existing: data.existing || null };
    }
    if (!res.ok) {
      const err = new Error(data.error || `Relay push failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    thread.sync.lastVersion = Number(data.version) || thread.sync.lastVersion;
    return { ok: true, version: thread.sync.lastVersion };
  }

  async function pullThread(thread) {
    if (!thread || !thread.verifiable || !thread.sync) {
      return { changed: false };
    }
    const { relayUrl, channelId, syncKey, lastVersion } = thread.sync;
    const base = cleanRelayUrl(relayUrl);
    if (!base || !channelId || !syncKey) return { changed: false };

    const url = `${base}/relay/${encodeURIComponent(channelId)}?since=${encodeURIComponent(lastVersion || 0)}`;
    const res = await fetch(url);
    if (res.status === 404) return { changed: false, notFound: true };
    if (!res.ok) return { changed: false };

    const data = await res.json().catch(() => null);
    if (!data || data.unchanged || !data.envelope) {
      return { changed: false };
    }

    const bundle = await window.ThreadsCrypto.decryptJSONWithRawKey(syncKey, data.envelope);
    if (!bundle || !bundle.thread) {
      return { changed: false };
    }

    const ver = await window.ThreadsChain.verifyThreadChain(bundle.thread);
    if (!ver.valid) {
      throw new Error(`Rejected tampered remote update: ${ver.reason}`);
    }

    return {
      changed: true,
      bundle,
      version: Number(data.version) || 0,
      verification: ver,
    };
  }

  function toB64Url(bytes) {
    return window.ThreadsCrypto.bytesToBase64(bytes)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }

  function fromB64Url(str) {
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    return window.ThreadsCrypto.base64ToBytes(b64);
  }

  async function deriveLinkWrapKey(password, saltBytes) {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(String(password)),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: 150000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function createPasswordProtectedLiveLink(baseAppUrl, thread, password) {
    if (!thread || !thread.sync || !thread.sync.relayUrl || !thread.sync.channelId || !thread.sync.syncKey) {
      return null;
    }
    const cleanPw = String(password || '').trim();
    if (!cleanPw) return createLiveActionLink(baseAppUrl, thread);

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const wrapKey = await deriveLinkWrapKey(cleanPw, salt);
    const enc = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      wrapKey,
      new TextEncoder().encode(thread.sync.syncKey)
    );
    const payloadObj = {
      r: cleanRelayUrl(thread.sync.relayUrl),
      c: thread.sync.channelId,
      pw: 1,
      s: toB64Url(salt),
      iv: toB64Url(iv),
      ek: toB64Url(new Uint8Array(enc)),
      ...(thread.sync.writeToken && !thread.sync.readOnly ? { w: thread.sync.writeToken } : {}),
    };
    const payload = encodeB64UrlJson(payloadObj);
    return `${baseAppUrl}#live=${payload}`;
  }

  function createLiveActionLink(baseAppUrl, thread, options = {}) {
    if (!thread || !thread.sync || !thread.sync.relayUrl || !thread.sync.channelId || !thread.sync.syncKey) {
      return null;
    }
    const includeWrite = options.includeWrite !== false;
    const payloadObj = {
      r: cleanRelayUrl(thread.sync.relayUrl),
      c: thread.sync.channelId,
      k: thread.sync.syncKey,
    };
    if (includeWrite && thread.sync.writeToken && !thread.sync.readOnly) {
      payloadObj.w = thread.sync.writeToken;
      if (options.collabMode === 'append' || options.collabMode === 'edit') {
        payloadObj.cm = options.collabMode;
      }
      if (options.ownerFp) {
        payloadObj.ow = String(options.ownerFp).toLowerCase();
      }
    } else if (!includeWrite) {
      payloadObj.ro = 1;
    }
    const payload = encodeB64UrlJson(payloadObj);
    return `${baseAppUrl}#live=${payload}`;
  }

  async function joinFromLiveLink(encoded, requestPassword) {
    const parsed = decodeB64UrlJson(encoded);
    if (!parsed || !parsed.r || !parsed.c || (!parsed.k && !parsed.pw)) {
      throw new Error('Invalid live sync link.');
    }

    let syncKey = parsed.k || '';
    const isPasswordProtected = Boolean(parsed.pw && parsed.ek && parsed.s && parsed.iv);

    if (isPasswordProtected) {
      const salt = fromB64Url(parsed.s);
      const iv = fromB64Url(parsed.iv);
      const ek = fromB64Url(parsed.ek);
      let attempt = 0;
      if (typeof requestPassword !== 'function') {
        throw new Error('Password prompt handler is required for password-protected links.');
      }
      while (!syncKey) {
        const pw = await requestPassword(attempt > 0);
        if (pw === null) {
          throw new Error('Password entry cancelled.');
        }
        try {
          const wrapKey = await deriveLinkWrapKey(pw.trim(), salt);
          const dec = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, wrapKey, ek);
          syncKey = new TextDecoder().decode(dec);
        } catch {
          attempt += 1;
          if (attempt >= 5) {
            throw new Error('Too many incorrect password attempts.');
          }
        }
      }
    }

    const base = cleanRelayUrl(parsed.r);
    const res = await fetch(`${base}/relay/${encodeURIComponent(parsed.c)}`);
    if (res.status === 404) {
      throw new Error('Synced record not found on relay yet (may have expired).');
    }
    if (!res.ok) {
      throw new Error(`Could not reach sync relay (${res.status}).`);
    }
    const data = await res.json();
    if (!data || !data.envelope) {
      throw new Error('Relay returned empty envelope.');
    }
    const bundle = await window.ThreadsCrypto.decryptJSONWithRawKey(syncKey, data.envelope);
    if (!bundle || !bundle.thread) {
      throw new Error('Could not decrypt shared record.');
    }

    // Attach sync coordinates so this browser automatically syncs back & forth!
    const isReadOnly = Boolean(parsed.ro === 1 || (!parsed.w && !parsed.pw));
    bundle.thread.sync = {
      relayUrl: base,
      channelId: parsed.c,
      syncKey,
      ...(parsed.w ? { writeToken: String(parsed.w) } : {}),
      readOnly: isReadOnly && !parsed.w,
      lastVersion: Number(data.version) || 1,
      ...(isPasswordProtected ? { passwordProtected: true } : {}),
    };
    if (parsed.cm === 'append' || parsed.cm === 'edit') {
      bundle.thread.collabMode = parsed.cm;
    }
    if (parsed.ow) {
      bundle.thread.ownerFp = String(parsed.ow).toLowerCase();
    }
    return bundle;
  }

  async function sendInboxInquiry(thread, inquiry) {
    if (!thread || !thread.sync || !thread.sync.relayUrl || !thread.sync.channelId || !thread.sync.syncKey) {
      throw new Error('Thread is not connected to live sync.');
    }
    const base = cleanRelayUrl(thread.sync.relayUrl);
    const envelope = await window.ThreadsCrypto.encryptJSONWithRawKey(thread.sync.syncKey, inquiry);
    const res = await fetch(`${base}/inbox/${encodeURIComponent(thread.sync.channelId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ envelope }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Could not send inquiry (${res.status})`);
    }
    return data;
  }

  async function pullInboxInquiries(thread) {
    if (!thread || !thread.sync || thread.sync.readOnly || !thread.sync.writeToken) {
      return [];
    }
    const { relayUrl, channelId, syncKey, inquiryKey, writeToken } = thread.sync;
    const base = cleanRelayUrl(relayUrl);
    if (!base || !channelId || (!syncKey && !inquiryKey)) return [];
    const res = await fetch(
      `${base}/inbox/${encodeURIComponent(channelId)}?wt=${encodeURIComponent(writeToken)}`
    );
    if (!res.ok) return [];
    const data = await res.json().catch(() => null);
    if (!data || !Array.isArray(data.items)) return [];

    const keysToTry = [inquiryKey, syncKey].filter(Boolean);
    const decrypted = [];
    for (const item of data.items) {
      if (!item || !item.envelope) continue;
      for (const k of keysToTry) {
        try {
          const obj = await window.ThreadsCrypto.decryptJSONWithRawKey(k, item.envelope);
          if (obj && obj.text) {
            decrypted.push({ ...obj, id: item.id, receivedAt: item.receivedAt || obj.createdAt });
            break;
          }
        } catch {
          // try next key
        }
      }
    }
    return decrypted;
  }

  function isNetworkFetchError(err) {
    if (!err) return false;
    const msg = String(err.message || err || '');
    return err.name === 'TypeError' || /failed to fetch|networkerror|load failed/i.test(msg);
  }

  function isTransientRelayError(err) {
    if (!err) return false;
    if (isNetworkFetchError(err)) return true;
    const status = Number(err.status) || 0;
    if (status >= 500 && status < 600) return true;
    return /\((50[0-9]|52[0-9])\)/.test(String(err.message || ''));
  }

  async function retryOnNetworkError(fn, delays = [1100, 2200, 3500]) {
    const waits = Array.isArray(delays) ? delays : [delays];
    let lastErr;
    for (let attempt = 0; attempt <= waits.length; attempt += 1) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        if (!isTransientRelayError(err) || attempt === waits.length) throw err;
        await new Promise((resolve) => setTimeout(resolve, waits[attempt]));
      }
    }
    throw lastErr;
  }

  function formatRelayUnreachableError(base, context = '') {
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(base);
    const prefix = context ? `${context}: ` : '';
    if (isLocal) {
      return `${prefix}Cannot reach local relay (${base}). Start "node relay/dev-relay.mjs" or switch to the default relay in Live Sync settings.`;
    }
    return `${prefix}Cannot reach relay (${base}). Check your internet connection, Brave Shields / ad-blocker, or Live Sync settings.`;
  }

  async function publishWorkspaceShareLink({
    baseAppUrl,
    relayUrl,
    title = 'Shared Workspace',
    threads = [],
    studyAnnotationsMap = {},
    ownerFp = '',
    schedule = null,
    onProgress = null,
  } = {}) {
    const base = cleanRelayUrl(relayUrl);
    if (!base) throw new Error('Relay URL is required to share a workspace.');
    const list = (Array.isArray(threads) ? threads : []).filter(Boolean).slice(0, 40);
    if (list.length === 0) throw new Error('Select at least one thread to share.');

    const healthy = await checkRelayHealth(base);
    if (!healthy) {
      throw new Error(formatRelayUnreachableError(base));
    }

    const cleanTitle = String(title || 'Shared Workspace')
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .trim()
      .slice(0, 80) || 'Shared Workspace';

    const sanitizeNb = window.ThreadsDomain && window.ThreadsDomain.sanitizeBundleNotebook;
    const getWsNbKey = window.ThreadsDomain && window.ThreadsDomain.getWorkspaceNotebookKey;
    const wsKey = getWsNbKey ? getWsNbKey(list[0] && list[0].workspaceId) : 'ws_nb:personal';
    const wsSheetRec = studyAnnotationsMap && studyAnnotationsMap[wsKey] && studyAnnotationsMap[wsKey].__sheet__ && typeof studyAnnotationsMap[wsKey].__sheet__ === 'object'
      ? studyAnnotationsMap[wsKey].__sheet__
      : null;
    const workspaceNotebook = wsSheetRec && sanitizeNb
      ? sanitizeNb({
          cheatsheet: wsSheetRec.sheet || '',
          tabs: Array.isArray(wsSheetRec.tabs) ? wsSheetRec.tabs : [],
          colorLabels: wsSheetRec.colorLabels,
        })
      : null;
    const isLocalRelay = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(base);
    const entries = [];
    let liveCount = 0;
    let staticCount = 0;

    for (let idx = 0; idx < list.length; idx += 1) {
      const th = list[idx];
      if (typeof onProgress === 'function') {
        onProgress(idx + 1, list.length, th.title || 'Thread');
      }
      const tMap = studyAnnotationsMap && th.id ? studyAnnotationsMap[th.id] : null;
      const sheetRec = tMap && tMap.__sheet__ && typeof tMap.__sheet__ === 'object' ? tMap.__sheet__ : null;
      const notebook = sheetRec && sanitizeNb
        ? sanitizeNb({
            cheatsheet: sheetRec.sheet || '',
            tabs: Array.isArray(sheetRec.tabs) ? sheetRec.tabs : [],
            colorLabels: sheetRec.colorLabels,
          })
        : null;

      if (th.verifiable) {
        await ensureThreadSyncMeta(th, base);
        if (!isLocalRelay && liveCount >= 8) {
          await new Promise((resolve) => setTimeout(resolve, 1050));
        }
        let pushRes;
        try {
          pushRes = await retryOnNetworkError(() => pushThread(th));
        } catch (err) {
          if (isNetworkFetchError(err)) {
            throw new Error(formatRelayUnreachableError(base, `Failed syncing "${th.title || 'thread'}"`));
          }
          throw err;
        }
        if (!pushRes || (!pushRes.ok && !pushRes.readOnly && !pushRes.skipped)) {
          throw new Error(`Could not sync "${th.title || 'thread'}" to relay.`);
        }
        const isCollab = !th.isBroadcast && (th.collabMode === 'append' || th.collabMode === 'edit');
        const liveUrl = createLiveActionLink(
          baseAppUrl,
          th,
          isCollab
            ? { includeWrite: true, collabMode: th.collabMode, ownerFp: th.ownerFp || ownerFp }
            : { includeWrite: false }
        );
        const encoded = liveUrl && liveUrl.includes('#live=') ? liveUrl.split('#live=')[1] : '';
        if (!encoded) throw new Error(`Could not build share link for "${th.title || 'thread'}".`);
        entries.push({
          kind: 'live',
          title: String(th.title || 'Thread').slice(0, 80),
          isBroadcast: Boolean(th.isBroadcast),
          ...(th.collabMode === 'append' || th.collabMode === 'edit' ? { collabMode: th.collabMode } : {}),
          encoded,
          ...(notebook ? { notebook } : {}),
        });
        liveCount += 1;
      } else {
        const msgs = (Array.isArray(th.messages) ? th.messages : [])
          .filter((m) => m && typeof m.text === 'string' && m.text.trim())
          .slice(0, 100)
          .map((m) => ({
            text: m.text.trim().slice(0, 60000),
            createdAt: Number(m.createdAt) || Date.now(),
          }));
        entries.push({
          kind: 'static',
          thread: {
            title: String(th.title || 'Thread').slice(0, 80),
            color: th.color || '#2563eb',
            ...(th.avatar ? { avatar: th.avatar } : {}),
            pinned: Boolean(th.pinned),
            messages: msgs,
          },
          ...(notebook ? { notebook } : {}),
        });
        staticCount += 1;
      }
    }

    const cleanSchedule = window.ThreadsCourseSchedule && window.ThreadsCourseSchedule.sanitizeCourseSchedule
      ? window.ThreadsCourseSchedule.sanitizeCourseSchedule(schedule)
      : null;
    const manifest = {
      format: 'threads-workspace-share-v1',
      title: cleanTitle,
      createdAt: Date.now(),
      entries,
      ...(workspaceNotebook ? { notebook: workspaceNotebook } : {}),
      ...(cleanSchedule ? { schedule: cleanSchedule } : {}),
    };
    const manifestKey = window.ThreadsCrypto.generateSyncKeyB64Url();
    const manifestChannelId = await window.ThreadsCrypto.sha256Hex(
      `threads-zk-workspace-v1:${manifest.createdAt}:${manifestKey}`
    );
    const envelope = await window.ThreadsCrypto.encryptJSONWithRawKey(manifestKey, manifest);
    if (!isLocalRelay && liveCount >= 8) {
      await new Promise((resolve) => setTimeout(resolve, 1050));
    }
    let res;
    try {
      res = await retryOnNetworkError(async () => {
        const r = await fetch(`${base}/relay/${encodeURIComponent(manifestChannelId)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ envelope, nodeCount: entries.length }),
        });
        if (r.status >= 500) {
          const err = new Error(`Could not publish workspace manifest (${r.status}).`);
          err.status = r.status;
          throw err;
        }
        return r;
      });
    } catch (err) {
      if (isNetworkFetchError(err)) {
        throw new Error(formatRelayUnreachableError(base, 'Failed publishing workspace manifest'));
      }
      throw err;
    }
    if (!res.ok) {
      throw new Error(`Could not publish workspace manifest (${res.status}).`);
    }

    const payload = encodeB64UrlJson({ r: base, c: manifestChannelId, k: manifestKey });
    return {
      ok: true,
      url: `${baseAppUrl}#workspace=${payload}`,
      channelId: manifestChannelId,
      title: cleanTitle,
      threadCount: entries.length,
      liveCount,
      staticCount,
    };
  }

  async function joinWorkspaceLink(encoded) {
    const parsed = decodeB64UrlJson(encoded);
    if (!parsed || !parsed.r || !parsed.c || !parsed.k) {
      throw new Error('Invalid workspace share link.');
    }
    const base = cleanRelayUrl(parsed.r);
    const res = await fetch(`${base}/relay/${encodeURIComponent(parsed.c)}`);
    if (res.status === 404) {
      throw new Error('Shared workspace not found on relay (may have expired).');
    }
    if (!res.ok) {
      throw new Error(`Could not reach sync relay (${res.status}).`);
    }
    const data = await res.json();
    if (!data || !data.envelope) {
      throw new Error('Relay returned empty workspace manifest.');
    }
    const manifest = await window.ThreadsCrypto.decryptJSONWithRawKey(parsed.k, data.envelope);
    if (!manifest || manifest.format !== 'threads-workspace-share-v1' || !Array.isArray(manifest.entries)) {
      throw new Error('Could not decrypt shared workspace manifest.');
    }

    const items = [];
    for (const entry of manifest.entries.slice(0, 40)) {
      if (!entry || typeof entry !== 'object') continue;
      if (entry.kind === 'live' && entry.encoded) {
        const bundle = await joinFromLiveLink(entry.encoded);
        items.push({
          kind: 'live',
          bundle,
          notebook: entry.notebook || null,
        });
      } else if (entry.kind === 'static' && entry.thread) {
        items.push({
          kind: 'static',
          thread: entry.thread,
          notebook: entry.notebook || null,
        });
      }
    }
    return {
      format: 'threads-workspace-share-v1',
      title: String(manifest.title || 'Shared Workspace'),
      notebook: manifest.notebook || null,
      schedule: manifest.schedule || null,
      items,
    };
  }

  window.ThreadsSync = {
    cleanRelayUrl,
    checkRelayHealth,
    ensureThreadSyncMeta,
    pushThread,
    pullThread,
    createLiveActionLink,
    createPasswordProtectedLiveLink,
    joinFromLiveLink,
    publishWorkspaceShareLink,
    joinWorkspaceLink,
    sendInboxInquiry,
    pullInboxInquiries,
  };
})();
