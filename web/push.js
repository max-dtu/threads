(() => {
  'use strict';

  // Standalone Web Push notification subscription & peer-nudge controller.
  // Isolated from WebRTC audio calling (web/call.js) so either can be toggled or removed independently.

  const PUSH_META_CACHE = 'threads-push-meta';
  let hooks = null;

  function b64UrlToUint8Array(str) {
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }

  function cleanUrl(url) {
    return window.ThreadsSync.cleanRelayUrl(url);
  }

  function signOwnerAction(ident, purpose) {
    return window.ThreadsCrypto.signOwnerAction(ident, purpose);
  }

  function isPushSupported() {
    return (
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
    );
  }

  async function savePushMeta(fp, relayUrl, hintToken) {
    if (!('caches' in window)) return;
    try {
      const cache = await caches.open(PUSH_META_CACHE);
      await cache.put(
        '/__push_meta__',
        new Response(
          JSON.stringify({ fp: String(fp).toLowerCase(), relayUrl: cleanUrl(relayUrl), hintToken }),
          {
            headers: { 'Content-Type': 'application/json' },
          }
        )
      );
    } catch {
      // ignore
    }
  }

  async function getPushStatus() {
    const supported = isPushSupported();
    const permission = supported ? Notification.permission : 'denied';
    let enabled = false;
    if (supported) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        enabled = Boolean(sub) && permission === 'granted';
      } catch {
        enabled = false;
      }
    }
    return { supported, enabled, permission };
  }

  async function enablePushNotifications() {
    if (!hooks) return { ok: false };
    if (!isPushSupported()) {
      const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
      hooks.showToast(
        isIos
          ? 'On iPhone, tap Share → Add to Home Screen first to enable lock-screen alerts.'
          : 'Push notifications are not supported in this browser.',
        5000
      );
      return { ok: false, unsupported: true };
    }
    const relayUrl = cleanUrl(hooks.getRelayUrl());
    if (!relayUrl) {
      hooks.showToast('Sync relay is not configured.');
      return { ok: false };
    }
    let ident;
    try {
      ident = await hooks.getIdentity();
    } catch {
      return { ok: false };
    }
    if (!ident || !ident.fingerprint) return { ok: false };

    let vapidKey = '';
    try {
      const res = await fetch(`${relayUrl}/push/vapid-key`, { cache: 'no-store' });
      const data = res.ok ? await res.json() : null;
      if (!data || !data.configured || !data.publicKey) {
        hooks.showToast('Push alerts need VAPID keys set on your Cloudflare Worker first.', 5000);
        return { ok: false, unconfigured: true };
      }
      vapidKey = String(data.publicKey);
    } catch {
      hooks.showToast('Could not reach relay server.');
      return { ok: false };
    }

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      hooks.showToast('Notification permission denied.');
      return { ok: false, denied: true };
    }

    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: b64UrlToUint8Array(vapidKey),
        });
      }
      const fp = ident.fingerprint.toLowerCase();
      const hintToken = window.ThreadsCrypto.generateSyncKeyB64Url();
      const hintTokenHash = await window.ThreadsCrypto.sha256Hex(hintToken);
      const auth = await signOwnerAction(ident, 'threads-push-sub-v1');
      await savePushMeta(fp, relayUrl, hintToken);
      const sRes = await fetch(`${relayUrl}/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...auth,
          hintTokenHash,
          subscription: sub.toJSON(),
        }),
      });
      if (!sRes.ok) throw new Error('Relay rejected push subscription.');
      hooks.showToast('✓ Notifications enabled');
      return { ok: true };
    } catch (err) {
      hooks.showToast((err && err.message) || 'Could not enable push alerts.');
      return { ok: false };
    }
  }

  async function disablePushNotifications() {
    if (!hooks) return { ok: false };
    const relayUrl = cleanUrl(hooks.getRelayUrl());
    try {
      const reg = isPushSupported() ? await navigator.serviceWorker.getRegistration() : null;
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) await sub.unsubscribe();
      const ident = await hooks.getIdentity().catch(() => null);
      if (relayUrl && ident && ident.fingerprint && ident.privateJwk && ident.publicJwk) {
        const auth = await signOwnerAction(ident, 'threads-push-unsub-v1');
        await fetch(`${relayUrl}/push/unsubscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(auth),
        }).catch(() => {});
      }
      hooks.showToast('Notifications turned off');
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  function notifyPeerMessage(peerFp, thread) {
    if (!hooks || !peerFp || !thread || !thread.sync || !thread.sync.channelId || !thread.sync.writeToken) return;
    const relayUrl = cleanUrl(hooks.getRelayUrl());
    const cleanFp = String(peerFp).trim().toLowerCase();
    if (!relayUrl || !/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(cleanFp)) return;
    fetch(`${relayUrl}/push/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Write-Token': thread.sync.writeToken,
      },
      body: JSON.stringify({
        toFp: cleanFp,
        channelId: thread.sync.channelId,
        writeToken: thread.sync.writeToken,
        kind: 'message',
      }),
    }).catch(() => {});
  }

  async function saveLocalStudyPushCache(snapshot) {
    if (typeof caches === 'undefined') return false;
    try {
      const cache = await caches.open(PUSH_META_CACHE);
      await cache.put(
        '/__study_schedule_local__',
        new Response(JSON.stringify(snapshot || { updatedAt: Date.now(), workspaces: {} }), {
          headers: { 'Content-Type': 'application/json' },
        })
      );
      return true;
    } catch {
      return false;
    }
  }

  async function syncStudyPushSchedule(zkPayload) {
    if (!hooks) return { ok: false, skipped: true };
    const relayUrl = cleanUrl(hooks.getRelayUrl());
    if (!relayUrl) return { ok: false, skipped: true };
    const status = await getPushStatus();
    if (!status.enabled) return { ok: false, skipped: 'push_disabled' };
    try {
      const ident = await hooks.getIdentity();
      if (!ident || !ident.fingerprint || !ident.privateJwk) return { ok: false, skipped: 'no_identity' };
      const auth = await signOwnerAction(ident, 'threads-push-sched-v1');
      const res = await fetch(`${relayUrl}/push/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...auth,
          schedule: zkPayload || { tzOffsetMin: 0, weeklySlots: [], oneShotUtcMs: [] },
        }),
      });
      return { ok: res.ok, status: res.status };
    } catch {
      return { ok: false, offline: true };
    }
  }

  function init(configHooks) {
    hooks = configHooks || null;
  }

  window.ThreadsPush = {
    init,
    isPushSupported,
    getPushStatus,
    enablePushNotifications,
    disablePushNotifications,
    notifyPeerMessage,
    saveLocalStudyPushCache,
    syncStudyPushSchedule,
  };
})();
