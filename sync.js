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
      const channelId = await computeChannelId(thread.id, syncKey);
      thread.sync = {
        relayUrl: base,
        channelId,
        syncKey,
        lastVersion: 0,
      };
    } else {
      thread.sync.relayUrl = base;
    }
    return thread.sync;
  }

  async function pushThread(thread) {
    if (!thread || !thread.verifiable || !thread.sync) {
      return { ok: false, skipped: true };
    }
    const { relayUrl, channelId, syncKey } = thread.sync;
    const base = cleanRelayUrl(relayUrl);
    if (!base || !channelId || !syncKey) return { ok: false, skipped: true };

    const bundle = await window.ThreadsChain.exportSignedThreadBundle(thread);
    // Do not include local sync version noise inside signed data; thread.sync stays metadata
    const envelope = await window.ThreadsCrypto.encryptJSONWithRawKey(syncKey, bundle);

    const res = await fetch(`${base}/relay/${encodeURIComponent(channelId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        envelope,
        nodeCount: (thread.messages || []).length,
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

  function createLiveActionLink(baseAppUrl, thread) {
    if (!thread || !thread.sync || !thread.sync.relayUrl || !thread.sync.channelId || !thread.sync.syncKey) {
      return null;
    }
    const payload = encodeB64UrlJson({
      r: cleanRelayUrl(thread.sync.relayUrl),
      c: thread.sync.channelId,
      k: thread.sync.syncKey,
    });
    return `${baseAppUrl}#live=${payload}`;
  }

  async function joinFromLiveLink(encoded) {
    const parsed = decodeB64UrlJson(encoded);
    if (!parsed || !parsed.r || !parsed.c || !parsed.k) {
      throw new Error('Invalid live sync link.');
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
    const bundle = await window.ThreadsCrypto.decryptJSONWithRawKey(parsed.k, data.envelope);
    if (!bundle || !bundle.thread) {
      throw new Error('Could not decrypt shared record.');
    }

    // Attach sync coordinates so this browser automatically syncs back & forth!
    bundle.thread.sync = {
      relayUrl: base,
      channelId: parsed.c,
      syncKey: parsed.k,
      lastVersion: Number(data.version) || 1,
    };
    return bundle;
  }

  window.ThreadsSync = {
    cleanRelayUrl,
    checkRelayHealth,
    ensureThreadSyncMeta,
    pushThread,
    pullThread,
    createLiveActionLink,
    joinFromLiveLink,
  };
})();
