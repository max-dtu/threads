const CACHE_NAME = 'threads-pwa-v511';
const PUSH_META_CACHE = 'threads-push-meta';
const ASSETS = [
  './',
  './index.html',
  './directory.html',
  './intros.html',
  './web/styles.css',
  './web/boards.css',
  './core/config.js',
  './web/ui.js',
  './core/locations.js',
  './web/i18n.js',
  './core/node-schema.js',
  './node-lang/index.js',
  './core/zip.js',
  './node-lang/renderer.js',
  './node-lang/styles.css',
  './core/domain.js',
  './core/workspace-domain.js',
  './core/course-schedule.js',
  './core/mini-apps.js',
  './core/crypto.js',
  './web/storage.js',
  './core/chain.js',
  './core/sync.js',
  './core/publish.js',
  './web/call.js',
  './web/push.js',
  './core/qr.js',
  './web/qr-card.js',
  './web/redact.js',
  './web/drawing-modal.js',
  './web/backup.js',
  './web/fund.js',
  './web/message-view.js',
  './web/chain-view.js',
  './web/pwa-banners.js',
  './web/support-controller.js',
  './web/media-controller.js',
  './web/md-editor.js',
  './web/split-editor.js',
  './web/publish-controller.js',
  './core/board-logic.js',
  './core/intros-logic.js',
  './core/engine.js',
  './web/workspace-controller.js',
  './web/sync-controller.js',
  './web/security-controller.js',
  './node-lang/sandbox-frame.html',
  './web/app.js',
  './web/slash-menu.js',
  './web/discover-modal.js',
  './web/ephemeral-controller.js',
  './web/broadcast-controller.js',
  './web/classroom-controller.js',
  './ai/agent-api.js',
  './web/study-layer.js',
  './web/schedule-controller.js',
  './llms.txt',
  './node-lang.md',
  './node-lang/SPEC.md',
  './node-lang/playground.html',
  './node-lang/playground.js',
  './workspace-schema.json',
  './course-schema.json',
  './web/directory.js',
  './web/intros.js',
  './requests.json',
  './vouchers.json',
  './developers.json',
  './intros.json',
  './circles.json',
  './manifest.json',
  './intros-manifest.webmanifest',
  './icon.svg',
  './intros-icon.svg',
  './apple-touch-icon.png',
  './intros-apple-touch-icon.png',
  './og-card.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== PUSH_META_CACHE)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.href.startsWith('https://cdn.jsdelivr.net/npm/mermaid')) {
    event.respondWith(
      caches.match(event.request).then(
        (cached) =>
          cached ||
          fetch(event.request).then((response) => {
            if (response && response.status === 200) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
            }
            return response;
          })
      )
    );
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Network-first (revalidating HTML, JS, and CSS against HTTP max-age cache) so updates apply immediately
  const shouldRevalidate =
    event.request.mode === 'navigate' ||
    event.request.destination === 'document' ||
    event.request.destination === 'script' ||
    event.request.destination === 'style';
  const fetchReq = shouldRevalidate
    ? new Request(event.request, { cache: 'no-cache' })
    : event.request;
  event.respondWith(
    fetch(fetchReq)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let hint = null;
      let mutedChannels = [];
      try {
        const metaCache = await caches.open(PUSH_META_CACHE);
        try {
          const mutedRes = await metaCache.match('/__muted_channels__');
          if (mutedRes) {
            const parsedMuted = await mutedRes.json();
            if (Array.isArray(parsedMuted)) {
              mutedChannels = parsedMuted.map((id) => String(id || '').toLowerCase()).filter(Boolean);
            }
          }
        } catch {
          // ignore
        }
        const metaRes = await metaCache.match('/__push_meta__');
        if (metaRes) {
          const meta = await metaRes.json();
          if (meta && meta.fp && meta.relayUrl && meta.hintToken) {
            const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
            const timer = ctrl ? setTimeout(() => ctrl.abort(), 3000) : null;
            try {
              const res = await fetch(
                `${String(meta.relayUrl).replace(/\/+$/, '')}/push/hint/${encodeURIComponent(meta.fp)}`,
                {
                  cache: 'no-store',
                  headers: { 'X-Push-Token': String(meta.hintToken) },
                  ...(ctrl ? { signal: ctrl.signal } : {}),
                }
              );
              if (res.ok) {
                const data = await res.json();
                if (data && data.hint) hint = data.hint;
              }
            } finally {
              if (timer) clearTimeout(timer);
            }
          }
        }
      } catch {
        // always fall through to showNotification (required by iOS Safari)
      }

      const isMutedChannel = Boolean(
        hint && hint.channelId && mutedChannels.includes(String(hint.channelId).toLowerCase())
      );

      if (hint && hint.kind === 'study') {
        let title = 'Threads Study Reminder';
        let body = 'Time for your scheduled study session!';
        let targetUrl = './index.html';
        try {
          const metaCache = await caches.open(PUSH_META_CACHE);
          const schedRes = await metaCache.match('/__study_schedule_local__');
          if (schedRes) {
            const snap = await schedRes.json();
            const map = (snap && snap.workspaces) || {};
            const ws = (hint.wsId && map[hint.wsId]) || Object.values(map)[0] || null;
            if (ws) {
              if (ws.mode === 'self_paced' && ws.nextNode) {
                title = `📚 ${ws.wsName || 'Course'}`;
                body = `Your ${ws.nextNode.title || 'next lesson'} is waiting!`;
                if (ws.nextNode.threadId) {
                  targetUrl = `./index.html#/thread/${encodeURIComponent(ws.nextNode.threadId)}`;
                }
              } else if (ws.mode === 'scheduled' && Array.isArray(ws.upcoming) && ws.upcoming[0]) {
                const ev = ws.upcoming[0];
                title = ev.entryType === 'deadline' ? `⏰ ${ws.wsName || 'Course'}` : `📅 ${ws.wsName || 'Course'}`;
                body = `${ev.title || 'Upcoming session'}${ev.location ? ` · ${ev.location}` : ''}`;
                if (ev.threadId) {
                  targetUrl = `./index.html#/thread/${encodeURIComponent(ev.threadId)}`;
                }
              }
            }
          }
        } catch {
          // fallback to generic study reminder
        }
        await self.registration.showNotification(title, {
          body,
          icon: './icon.svg',
          badge: './icon.svg',
          tag: `threads-study-${hint.wsId || 'default'}`,
          renotify: true,
          data: { url: targetUrl, kind: 'study', wsId: hint.wsId || '' },
        });
      } else if (hint && hint.kind === 'call') {
        const ch = encodeURIComponent(hint.channelId || '');
        await self.registration.showNotification('📞 Incoming audio call', {
          body: 'Tap to answer in Threads',
          icon: './icon.svg',
          badge: './icon.svg',
          tag: 'threads-call',
          silent: isMutedChannel,
          renotify: !isMutedChannel,
          requireInteraction: !isMutedChannel,
          ...(isMutedChannel ? {} : { vibrate: [300, 150, 300, 150, 300] }),
          data: {
            url: `./index.html?action=call&channel=${ch}`,
            kind: 'call',
            channelId: hint.channelId || '',
          },
        });
      } else {
        await self.registration.showNotification('Threads', {
          body: 'New encrypted message',
          icon: './icon.svg',
          badge: './icon.svg',
          tag: 'threads-msg',
          silent: isMutedChannel,
          renotify: !isMutedChannel,
          data: { url: './index.html', kind: 'message' },
        });
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const targetUrl = data.url || './index.html';
  event.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of list) {
        if ('focus' in client) {
          await client.focus();
          client.postMessage({
            type: 'threads-push-open',
            kind: data.kind || 'message',
            channelId: data.channelId || '',
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});
