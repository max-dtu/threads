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
    // Strip secret writeToken from the exported bundle so read-only viewers never receive it!
    if (bundle && bundle.thread && bundle.thread.sync) {
      const { writeToken: _omit, ...safeSync } = bundle.thread.sync;
      bundle.thread = { ...bundle.thread, sync: safeSync };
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
      throw new Error(data.error || `Relay push failed (${res.status})`);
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
    if (res.status === 404) return { changed: false };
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
      while (!syncKey) {
        const pw =
          typeof requestPassword === 'function'
            ? await requestPassword(attempt > 0)
            : window.prompt(
                attempt > 0
                  ? 'Incorrect password. Enter the group password to unlock this thread:'
                  : 'This invite-only thread is password-protected. Enter the group password:'
              );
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

  window.ThreadsSync = {
    cleanRelayUrl,
    checkRelayHealth,
    ensureThreadSyncMeta,
    pushThread,
    pullThread,
    createLiveActionLink,
    createPasswordProtectedLiveLink,
    joinFromLiveLink,
    sendInboxInquiry,
    pullInboxInquiries,
  };
})();
