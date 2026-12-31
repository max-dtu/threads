(() => {
  'use strict';

  // Zero-Knowledge Live Sync, Polling, Notifications & Deep-Link Hash Controller.
  let deps = null;
  let syncPollTimer = null;

  function syncMutedChannelsToPushCache() {
    if (typeof caches === 'undefined') return;
    const state = deps.getState();
    const mutedIds = (state.threads || [])
      .filter((th) => th && th.muted && th.sync && th.sync.channelId)
      .map((th) => String(th.sync.channelId).toLowerCase());
    caches
      .open('threads-push-meta')
      .then((cache) =>
        cache.put(
          '/__muted_channels__',
          new Response(JSON.stringify(mutedIds), {
            headers: { 'Content-Type': 'application/json' },
          })
        )
      )
      .catch(() => {});
  }

  async function toggleMuteActiveThread() {
    const thread = deps.getActiveThread();
    if (!thread) return;
    const res = await deps.engine().toggleMuteThread(thread.id);
    if (!res) return;
    syncMutedChannelsToPushCache();
    updateDocumentTitleUnread();
    deps.renderThreadList();
    deps.renderActiveThread();
    deps.showToast(
      res.muted
        ? '🔕 Notifications muted for this thread'
        : '🔔 Notifications unmuted for this thread'
    );
  }

  function updateDocumentTitleUnread() {
    const state = deps.getState();
    const totalUnread = (state.threads || []).reduce(
      (sum, th) => sum + (th && !th.muted ? Number(th.unreadCount) || 0 : 0),
      0
    );
    const baseTitle = `${deps.t('appTitle')} — Local Private Notes`;
    document.title = totalUnread > 0 ? `(${totalUnread}) ${baseTitle}` : baseTitle;
  }

  function requestNotificationPermissionIfNeeded() {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  }

  function notifyIncomingReply(thread, addedMessages) {
    if (!thread || thread.muted) return;
    const last = addedMessages[addedMessages.length - 1];
    const sender = last && last.author ? last.author.name : thread.title;
    const body = last ? deps.getMessagePreviewText(last) : 'New verified message';

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        const n = new Notification(thread.title, {
          body: `${sender}: ${body}`,
          icon: './icon.svg',
          tag: `threads-${thread.id}`,
        });
        n.onclick = () => {
          window.focus();
          deps.selectThread(thread.id);
          n.close();
        };
      } catch {
        // ignore if OS blocks notification
      }
    }
  }

  function stopSyncPolling() {
    if (syncPollTimer) {
      clearInterval(syncPollTimer);
      syncPollTimer = null;
    }
  }

  const NETWORK_ACTIVATED_KEY = 'threads_network_activated_v1';

  function isRelayNetworkingActive() {
    if (!deps) return false;
    const syncConfig = deps.getSyncConfig();
    if (syncConfig && syncConfig.disabled) return false;
    if (syncConfig && (syncConfig.activated || syncConfig.relayUrl)) return true;
    try {
      if (localStorage.getItem(NETWORK_ACTIVATED_KEY) === '1') return true;
    } catch {
      // ignore restricted localStorage
    }
    const st = deps.getState();
    const list = st && Array.isArray(st.threads) ? st.threads : [];
    if (list.some((th) => th && (th.isContact || th.isGroup || th.isBroadcast || Boolean(th.sync)))) {
      return true;
    }
    const eng = deps.engine && deps.engine();
    if (eng && eng.getSyncOutboxCount && eng.getSyncOutboxCount() > 0) return true;
    return false;
  }

  function activateRelayNetworking() {
    if (!deps) return false;
    const syncConfig = deps.getSyncConfig();
    if (syncConfig && syncConfig.disabled) return false;
    try {
      localStorage.setItem(NETWORK_ACTIVATED_KEY, '1');
    } catch {
      // ignore restricted localStorage
    }
    const eng = deps.engine && deps.engine();
    if (eng && eng.ensureIdentity) {
      eng.ensureIdentity().catch(() => {});
    }
    restartSyncPolling();
    return true;
  }

  function restartSyncPolling() {
    stopSyncPolling();
    if (!window.ThreadsSync || !isRelayNetworkingActive()) return;
    deps.engine().syncPullAll({ silent: true });
    syncPollTimer = setInterval(() => {
      deps.engine().syncPullAll({ silent: true });
    }, 3500);
  }

  function getEffectiveRelayUrl() {
    const syncConfig = deps.getSyncConfig();
    if (syncConfig && syncConfig.disabled) return '';
    if (syncConfig && syncConfig.relayUrl) return syncConfig.relayUrl;
    return deps.defaultRelayUrl;
  }

  function openSyncModal() {
    const el = deps.el;
    const syncConfig = deps.getSyncConfig();
    deps.closeDropdowns();
    el.syncRelayUrl.value = getEffectiveRelayUrl() || deps.defaultRelayUrl;
    el.syncStatusMsg.textContent = syncConfig && syncConfig.disabled
      ? 'Live Sync is currently disabled (local-only mode).'
      : !isRelayNetworkingActive()
        ? 'Zero-network local mode — relay stays disconnected until you connect a contact, share your Public ID, or save Sync.'
        : 'Connected to zero-knowledge E2EE relay. Only encrypted ciphertext ever leaves your device.';
    window.ThreadsUI.openDialog(el.syncModal);
    requestAnimationFrame(() => el.syncRelayUrl.focus());
  }

  function closeSyncModal() {
    window.ThreadsUI.closeDialog(deps.el.syncModal);
  }

  async function handleSyncSave(e) {
    e.preventDefault();
    const el = deps.el;
    const url = window.ThreadsSync.cleanRelayUrl(el.syncRelayUrl.value);
    if (!url) return;
    el.syncSaveBtn.disabled = true;
    el.syncSaveBtn.textContent = 'Testing…';
    try {
      const ok = await window.ThreadsSync.checkRelayHealth(url);
      if (!ok) {
        el.syncStatusMsg.textContent =
          'Could not reach relay /health endpoint. Make sure the relay server is running.';
        return;
      }
      const nextCfg = { relayUrl: url, activated: true };
      deps.setSyncConfig(nextCfg);
      await window.ThreadsStorage.saveSyncConfig(nextCfg);
      activateRelayNetworking();
      requestNotificationPermissionIfNeeded();
      closeSyncModal();
      deps.showToast('Zero-knowledge Live Sync connected!');
    } finally {
      el.syncSaveBtn.disabled = false;
      el.syncSaveBtn.textContent = 'Test & Save';
    }
  }

  async function handleSyncClear() {
    const nextCfg = { disabled: true, relayUrl: '' };
    deps.setSyncConfig(nextCfg);
    try {
      localStorage.removeItem(NETWORK_ACTIVATED_KEY);
    } catch {
      // ignore restricted localStorage
    }
    stopSyncPolling();
    await window.ThreadsStorage.saveSyncConfig(nextCfg);
    closeSyncModal();
    deps.showToast('Live Sync disabled (local-only mode)');
  }

  async function handleRecordHashParam() {
    const hash = window.location.hash || '';
    const state = deps.getState();
    const el = deps.el;

    if (hash.startsWith('#transfer=')) {
      const code = hash.slice('#transfer='.length).split('&')[0].trim();
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, '', window.location.pathname + window.location.search);
      }
      if (code && window.ThreadsBackup) {
        window.ThreadsBackup.openDeviceTransferDialog('receive', decodeURIComponent(code));
      }
      return;
    }
    if (hash.startsWith('#contact=') || hash.startsWith('#dm=')) {
      activateRelayNetworking();
      const dm = window.ThreadsDomain.parseDmDeepLinkHash
        ? window.ThreadsDomain.parseDmDeepLinkHash(hash)
        : null;
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, '', window.location.pathname + window.location.search);
      }
      if (dm && dm.fp) {
        await deps.openOrCreateContactThread(dm.fp, dm.name || dm.fp);
        if (dm.start && el.messageInput) {
          el.messageInput.value = dm.start;
          deps.resizeComposer();
          deps.updateSendButton();
          el.messageInput.focus();
          deps.showToast('✓ Connected — press Send to start');
        }
      }
      return;
    }
    if (hash.startsWith('#workspace=')) {
      activateRelayNetworking();
      const encoded = hash.slice('#workspace='.length).split('&')[0].trim();
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, '', window.location.pathname + window.location.search);
      }
      if (!encoded) return;
      try {
        deps.showToast('Joining shared workspace…', 4000);
        const ws = await window.ThreadsSync.joinWorkspaceLink(encoded);
        const existingThreadIds = (ws.items || [])
          .filter((item) => item && item.kind === 'live' && item.bundle && item.bundle.thread && item.bundle.thread.id)
          .map((item) => item.bundle.thread.id);
        let joinedWs = null;
        if (typeof deps.ensureWorkspaceForImport === 'function') {
          const wsRes = deps.ensureWorkspaceForImport({
            title: ws.title || 'Shared Workspace',
            kind: 'school',
            icon: '🎓',
            existingThreadIds,
            reuseByName: true,
          });
          joinedWs = wsRes && wsRes.workspace ? wsRes.workspace : null;
        }
        if (ws.schedule && joinedWs) {
          const schedApi = window.ThreadsCourseSchedule || window.ThreadsDomain;
          if (schedApi && schedApi.sanitizeStudentStudyPlan) {
            joinedWs.studyPlan = schedApi.sanitizeStudentStudyPlan({
              enabled: false,
              mode: ws.schedule.mode,
              days: ws.schedule.suggestedDays || [1, 5],
              time: ws.schedule.defaultTime || '18:00',
              schedule: ws.schedule,
            });
          }
        }
        const seedNotebookIfEmpty = (threadId, notebook, wsIdOverride = null) => {
          if (!notebook) return;
          if (!state.studyAnnotations || typeof state.studyAnnotations !== 'object') {
            state.studyAnnotations = {};
          }
          const nbKey = wsIdOverride
            ? (window.ThreadsDomain && window.ThreadsDomain.getWorkspaceNotebookKey
                ? window.ThreadsDomain.getWorkspaceNotebookKey(wsIdOverride)
                : `ws_nb:${wsIdOverride}`)
            : deps.getNotebookStorageKeyForThread(threadId);
          const existingMap = state.studyAnnotations[nbKey] && typeof state.studyAnnotations[nbKey] === 'object'
            ? state.studyAnnotations[nbKey]
            : {};
          const existingSheet = existingMap.__sheet__ && typeof existingMap.__sheet__ === 'object' ? existingMap.__sheet__ : null;
          const hasUserContent = Boolean(
            existingSheet && ((existingSheet.sheet && existingSheet.sheet.trim()) || (Array.isArray(existingSheet.tabs) && existingSheet.tabs.length > 0))
          );
          if (hasUserContent) return;
          const now = Date.now();
          const tabs = (Array.isArray(notebook.tabs) ? notebook.tabs : []).map((t, idx) => ({
            id: `tab-${deps.createId().slice(0, 12)}`,
            title: String(t.title || `Note ${idx + 1}`).slice(0, 40),
            content: String(t.content || '').slice(0, 60000),
            updatedAt: now,
          }));
          const colorLabels = window.ThreadsDomain && window.ThreadsDomain.sanitizeStudyHighlightLabels
            ? window.ThreadsDomain.sanitizeStudyHighlightLabels(notebook.colorLabels)
            : {};
          state.studyAnnotations[nbKey] = {
            ...existingMap,
            __sheet__: {
              ...(existingSheet || {}),
              sheet: String(notebook.cheatsheet || '').slice(0, 60000),
              ...(tabs.length > 0 ? { tabs } : {}),
              ...(Object.keys(colorLabels).length > 0 ? { colorLabels } : {}),
              updatedAt: now,
            },
          };
        };
        if (ws.notebook) seedNotebookIfEmpty(null, ws.notebook, joinedWs ? joinedWs.id : null);

        const joinedIds = [];
        for (const item of ws.items.slice().reverse()) {
          if (item.kind === 'live' && item.bundle) {
            const res = await window.ThreadsChain.validateIncomingSignedThread(item.bundle, state.threads);
            await deps.engine().saveIncomingBundleMedia(item.bundle.media || []);
            if (item.bundle.thread && item.bundle.thread.sync) {
              res.thread.sync = item.bundle.thread.sync;
            }
            if (item.bundle.thread && item.bundle.thread.isBroadcast) {
              res.thread.isBroadcast = true;
            }
            if (item.bundle.thread && item.bundle.thread.ownerFp) {
              res.thread.ownerFp = item.bundle.thread.ownerFp;
            }
            if (item.bundle.thread && (item.bundle.thread.collabMode === 'append' || item.bundle.thread.collabMode === 'edit')) {
              res.thread.collabMode = item.bundle.thread.collabMode;
            }
            if (res.action === 'merge') {
              const prev = state.threads.find((t) => t.id === res.thread.id);
              if (prev) {
                res.thread.joinedAsViewer = prev.joinedAsViewer;
                res.thread.participated = prev.participated;
                if (prev.workspaceId) res.thread.workspaceId = prev.workspaceId;
              }
              if (joinedWs && joinedWs.id && joinedWs.id !== 'personal') {
                res.thread.workspaceId = joinedWs.id;
              }
              state.threads = state.threads.map((t) => (t.id === res.thread.id ? res.thread : t));
            } else {
              res.thread.joinedAsViewer = true;
              res.thread.participated = false;
              if (joinedWs && joinedWs.id && joinedWs.id !== 'personal') {
                res.thread.workspaceId = joinedWs.id;
              } else {
                deps.tagActiveWorkspace(res.thread);
              }
              state.threads.unshift(res.thread);
            }
            if (item.notebook) seedNotebookIfEmpty(res.thread.id, item.notebook, joinedWs ? joinedWs.id : null);
            joinedIds.unshift(res.thread.id);
          } else if (item.kind === 'static' && item.thread) {
            const now = Date.now();
            const avatar = window.ThreadsDomain && window.ThreadsDomain.sanitizeThreadAvatar
              ? window.ThreadsDomain.sanitizeThreadAvatar(
                  typeof item.thread.avatar === 'string' ? { kind: 'emoji', value: item.thread.avatar } : item.thread.avatar
                )
              : null;
            const th = {
              id: deps.createId(),
              title: String(item.thread.title || 'Shared Thread').slice(0, 80),
              color: item.thread.color || '#2563eb',
              ...(avatar ? { avatar } : {}),
              pinned: Boolean(item.thread.pinned),
              verifiable: false,
              createdAt: now,
              updatedAt: now,
              messages: (Array.isArray(item.thread.messages) ? item.thread.messages : []).map((m, idx) => ({
                id: deps.createId(),
                text: String((m && m.text) || ''),
                createdAt: Number(m && m.createdAt) || (now + idx),
                attachments: [],
              })),
            };
            if (joinedWs && joinedWs.id && joinedWs.id !== 'personal') {
              th.workspaceId = joinedWs.id;
            } else {
              deps.tagActiveWorkspace(th);
            }
            state.threads.unshift(th);
            if (item.notebook) seedNotebookIfEmpty(th.id, item.notebook, joinedWs ? joinedWs.id : null);
            joinedIds.unshift(th.id);
          }
        }
        if (joinedIds.length > 0) {
          state.activeThreadId = joinedIds[0];
          deps.setActiveThreadTab('messages');
        }
        await deps.persistState();
        el.app.setAttribute('data-view', 'chat');
        if (state.activeThreadId && deps.syncThreadUrlHash) {
          deps.syncThreadUrlHash(state.activeThreadId, { replace: true });
        }
        deps.render();
        deps.renderActiveThread({ scrollToBottom: false });
        deps.showToast(`✓ Joined "${ws.title}" (${joinedIds.length} ${joinedIds.length === 1 ? 'thread' : 'threads'} synced!)`, 4000);
        if (ws.schedule && joinedWs && typeof deps.onCourseScheduleJoined === 'function') {
          deps.onCourseScheduleJoined(joinedWs.id, ws.schedule);
        }
      } catch (err) {
        console.error('Failed to join workspace link:', err);
        deps.showToast(err && err.message ? err.message : 'Could not join shared workspace.', 5000);
      }
      return;
    }
    const isLive = hash.startsWith('#live=');
    const isRecord = hash.startsWith('#record=');
    if (!isLive && !isRecord) return;
    activateRelayNetworking();

    const rawAfter = hash.slice(isLive ? '#live='.length : '#record='.length).trim();
    const isVouchInvite = /(?:^|&)vouch=1(?:&|$)/.test(rawAfter);
    const isSignInvite = /(?:^|&)sign=1(?:&|$)/.test(rawAfter);
    const isWaliInvite = /(?:^|&)wali=1(?:&|$)/.test(rawAfter);
    const actionMatch = rawAfter.match(/(?:^|&)action=([a-z_]+)(?:&|$)/);
    const quickAction = actionMatch ? actionMatch[1] : '';
    const encoded = rawAfter.split('&')[0].trim();
    if (!encoded) return;

    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
    }

    try {
      const bundle = isLive
        ? await window.ThreadsSync.joinFromLiveLink(encoded, (isRetry) =>
            window.prompt(
              isRetry
                ? 'Incorrect password. Enter the group password to unlock this thread:'
                : 'This invite-only thread is password-protected. Enter the group password:'
            )
          )
        : await window.ThreadsChain.decodeThreadFromLink(encoded);
      const res = await window.ThreadsChain.validateIncomingSignedThread(bundle, state.threads);
      await deps.engine().saveIncomingBundleMedia(bundle.media || []);

      if (isLive && bundle.thread && bundle.thread.sync) {
        res.thread.sync = bundle.thread.sync;
      }
      if (bundle.thread && bundle.thread.listingId) {
        res.thread.listingId = bundle.thread.listingId;
      }
      if (bundle.thread && bundle.thread.listingCategory) {
        res.thread.listingCategory = bundle.thread.listingCategory;
      }
      if (bundle.thread && bundle.thread.introMeta) {
        res.thread.introMeta = bundle.thread.introMeta;
      }
      if (bundle.thread && bundle.thread.pendingIntroItem) {
        res.thread.pendingIntroItem = bundle.thread.pendingIntroItem;
      }
      if (bundle.thread && bundle.thread.listedOnBoard !== undefined) {
        res.thread.listedOnBoard = bundle.thread.listedOnBoard;
      }
      if (bundle.thread && bundle.thread.coordinatorSnapshotOnly) {
        res.thread.coordinatorSnapshotOnly = true;
      }
      if (bundle.thread && bundle.thread.isBroadcast) {
        res.thread.isBroadcast = true;
      }
      if (bundle.thread && bundle.thread.ownerFp) {
        res.thread.ownerFp = bundle.thread.ownerFp;
      }
      if (res.thread.listingCategory === 'intro') {
        document.documentElement.setAttribute('data-app-mode', 'intros');
        document.title = 'Family Introductions — Verify';
      }
      if (isVouchInvite) {
        res.thread.vouchInvited = true;
      }
      if (isSignInvite) {
        res.thread.signInvited = true;
      }
      if (isWaliInvite) {
        res.thread.waliInvited = true;
      }

      const isCourseJoin = Boolean(
        res.thread.listingCategory === 'course' ||
        String(res.thread.listingId || '').startsWith('course-')
      );
      let courseWsId = '';
      if (res.action === 'merge') {
        const prev = state.threads.find((t) => t.id === res.thread.id);
        if (prev) {
          res.thread.joinedAsViewer = prev.joinedAsViewer;
          res.thread.participated = prev.participated;
          if (prev.workspaceId) res.thread.workspaceId = prev.workspaceId;
        }
        courseWsId = res.thread.workspaceId || state.activeWorkspaceId || 'personal';
        state.threads = state.threads.map((t) => (t.id === res.thread.id ? res.thread : t));
      } else {
        res.thread.joinedAsViewer = true;
        res.thread.participated = false;
        if (isCourseJoin && deps.ensureWorkspaceForImport) {
          const wsRes = deps.ensureWorkspaceForImport({
            title: res.thread.title || 'Course',
            kind: 'school',
            icon: '🎓',
            existingThreadIds: [res.thread.id],
            reuseByName: true,
          });
          if (wsRes && wsRes.workspace && wsRes.workspace.id) {
            res.thread.workspaceId = wsRes.workspace.id;
            state.activeWorkspaceId = wsRes.workspace.id;
            courseWsId = wsRes.workspace.id;
          } else {
            deps.tagActiveWorkspace(res.thread);
            courseWsId = res.thread.workspaceId || state.activeWorkspaceId || 'personal';
          }
        } else {
          deps.tagActiveWorkspace(res.thread);
          courseWsId = res.thread.workspaceId || state.activeWorkspaceId || 'personal';
        }
        state.threads.unshift(res.thread);
      }
      state.activeThreadId = res.thread.id;
      deps.setActiveThreadTab('messages');
      await deps.persistState();
      el.app.setAttribute('data-view', 'chat');
      if (deps.syncThreadUrlHash) {
        deps.syncThreadUrlHash(res.thread.id, { replace: true });
      }
      deps.render();
      deps.renderActiveThread({ scrollToBottom: !isCourseJoin });
      deps.showToast(
        isCourseJoin
          ? '📖 Course opened — set up your study schedule & reminders!'
          : isLive
            ? '✓ Live encrypted thread joined — your replies will sync automatically!'
            : '✓ Verified record opened — ready to review or Sign Off!'
      );
      if (isCourseJoin && deps.onCourseScheduleJoined && courseWsId) {
        const targetWs = (state.workspaces || []).find((w) => w && w.id === courseWsId);
        if (!(targetWs && targetWs.studyPlan && targetWs.studyPlan.enabled)) {
          deps.onCourseScheduleJoined(courseWsId, res.thread.courseSchedule || null);
        }
      }
      if (quickAction === 'proof' || quickAction === 'ask_social') {
        const code = window.ThreadsChain.generateChallengeCode();
        el.messageInput.value = `Hi! To verify the school before donating, could you please share:\n1. A fresh photo or short video holding today's code (${code}) by the school sign or classroom.\n2. A link to a short video from inside the school posted on the school's Facebook or Instagram.\n3. A link to your village or town's active Facebook group.\nThank you!`;
        deps.resizeComposer();
        deps.updateSendButton();
        el.messageInput.focus();
      } else if (quickAction === 'ask_voucher') {
        el.messageInput.value =
          'Hi! Before we proceed, could you please tap "Invite Voucher" above and ask a trusted local reference (e.g. village mosque/church, school principal, or regional coordinator) to vouch & sign off? If they have a public Facebook page, posting their 12-char ID publicly once makes verification instant. Thank you!';
        deps.resizeComposer();
        deps.updateSendButton();
        el.messageInput.focus();
      } else if (quickAction === 'send_sample') {
        el.messageInput.value =
          'Hi! We would like to start by sending a small first sample batch (e.g., 3–5 items). Once you receive it and post a signed delivery photo here, we will ship the rest. Does that work for you?';
        deps.resizeComposer();
        deps.updateSendButton();
        el.messageInput.focus();
      } else if (quickAction === 'third_party') {
        el.messageInput.value =
          'Hi! We prefer to send the donation or payment through a trusted third party (a verified local shop, NGO, or partner) who can hand it over and co-sign the receipt here. Could you share a trusted third party we can coordinate with?';
        deps.resizeComposer();
        deps.updateSendButton();
        el.messageInput.focus();
      } else if (quickAction === 'verify_voucher') {
        el.messageInput.value =
          'Hi! I completely respect the family\'s privacy (no real names or face photos needed). As the trusted voucher, could you please confirm how essentials are delivered and co-signed in this thread? Thank you!';
        deps.resizeComposer();
        deps.updateSendButton();
        el.messageInput.focus();
      } else if (quickAction === 'monthly_circle') {
        el.messageInput.value =
          'Hi! I would like to join a monthly sponsorship circle for this family (e.g. $25/month via the local vendor or trusted voucher), tracked transparently in this thread\'s ledger.';
        deps.resizeComposer();
        deps.updateSendButton();
        el.messageInput.focus();
      } else if (quickAction === 'send_direct') {
        el.messageInput.value =
          'Hi! We would like to fulfill this request and send it to you directly. Please share the delivery details, and we can confirm receipt together right here in this thread.';
        deps.resizeComposer();
        deps.updateSendButton();
        el.messageInput.focus();
      }
    } catch (err) {
      deps.showToast(err.message || 'Could not verify shared link');
    }
  }

  function bindOnlineFlush() {
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('online', () => {
        if (!isRelayNetworkingActive()) return;
        const eng = deps.engine();
        if (eng && eng.flushSyncOutbox) {
          eng.flushSyncOutbox().catch(() => {});
        }
      });
    }
  }

  function init(config) {
    deps = config;
    bindOnlineFlush();
  }

  window.ThreadsSyncController = {
    init,
    isRelayNetworkingActive,
    activateRelayNetworking,
    syncMutedChannelsToPushCache,
    toggleMuteActiveThread,
    updateDocumentTitleUnread,
    requestNotificationPermissionIfNeeded,
    notifyIncomingReply,
    stopSyncPolling,
    restartSyncPolling,
    getEffectiveRelayUrl,
    openSyncModal,
    closeSyncModal,
    handleSyncSave,
    handleSyncClear,
    handleRecordHashParam,
  };
})();
