(() => {
  'use strict';

  // Pure headless Threads application engine (ZERO DOM / UI references).
  // Both the browser GUI (app.js) and a terminal CLI/REPL drive this exact same engine.

  const DEFAULT_COLORS = [
    '#10b981',
    '#0ea5e9',
    '#6366f1',
    '#8b5cf6',
    '#ec4899',
    '#f59e0b',
    '#ef4444',
    '#64748b',
  ];

  function createEngine(config = {}) {
    const D = () => window.ThreadsDomain;
    const storage = config.storage || (typeof window !== 'undefined' ? window.ThreadsStorage : null);
    let internalState = { threads: [], activeThreadId: null, blockedContacts: [] };
    let internalIdentity = null;
    let internalSeenDms = [];
    let pubKeyRegisteredFp = '';
    let syncInFlight = false;

    const getState =
      typeof config.getState === 'function' ? config.getState : () => internalState;
    const setState =
      typeof config.setState === 'function'
        ? config.setState
        : (next) => {
            internalState = next;
          };
    const getIdentity =
      typeof config.getIdentity === 'function' ? config.getIdentity : () => internalIdentity;
    const setIdentity =
      typeof config.setIdentity === 'function'
        ? config.setIdentity
        : (next) => {
            internalIdentity = next;
          };
    const getRelayUrl =
      typeof config.getRelayUrl === 'function'
        ? config.getRelayUrl
        : () => (typeof config.relayUrl === 'string' ? config.relayUrl : '');
    const getColors =
      typeof config.getColors === 'function' ? config.getColors : () => DEFAULT_COLORS;
    const seenDmStore = config.seenDmStore || {
      get: () => internalSeenDms,
      set: (ids) => {
        internalSeenDms = ids;
      },
    };
    const isThreadVisible =
      typeof config.isThreadVisible === 'function' ? config.isThreadVisible : () => false;
    const onPeerMessage = typeof config.onPeerMessage === 'function' ? config.onPeerMessage : null;
    const onPollCalls = typeof config.onPollCalls === 'function' ? config.onPollCalls : null;
    const onEvent = typeof config.onEvent === 'function' ? config.onEvent : () => {};
    const fetchFn =
      typeof config.fetchFn === 'function'
        ? config.fetchFn
        : typeof fetch === 'function'
          ? fetch.bind(globalThis)
          : null;

    function emit(type, payload = {}) {
      onEvent({ type, ...payload });
    }

    function getThread(threadId) {
      const st = getState();
      if (!st || !Array.isArray(st.threads) || !threadId) return null;
      return st.threads.find((t) => t && t.id === threadId) || null;
    }

    function getBlockedContacts() {
      const st = getState();
      if (!Array.isArray(st.blockedContacts)) st.blockedContacts = [];
      return st.blockedContacts;
    }

    function isContactBlocked(fp) {
      return D().isContactBlocked(getBlockedContacts(), fp);
    }

    function isThreadBlocked(thread) {
      return D().isThreadBlocked(getBlockedContacts(), thread);
    }

    async function persistState() {
      try {
        if (storage && typeof storage.saveState === 'function') {
          await storage.saveState(getState());
        }
        return true;
      } catch (err) {
        if (typeof console !== 'undefined' && console.error) {
          console.error('Threads persistState failed:', err);
        }
        const detail = err && (err.name || err.message)
          ? `${err.name ? `${err.name}: ` : ''}${err.message || ''}`.trim().slice(0, 90)
          : '';
        emit('storageError', {
          message: detail
            ? `Could not save locally (${detail}).`
            : 'Could not save locally (storage restricted or locked).',
        });
        return false;
      }
    }

    // ---------- Identity ----------
    function resetPubKeyRegistration() {
      pubKeyRegisteredFp = '';
    }

    function registerMyPubKey(ident) {
      if (!ident || !ident.fingerprint || !ident.encPublicJwk || !fetchFn) return;
      const fp = ident.fingerprint.toLowerCase();
      if (pubKeyRegisteredFp === fp) return;
      const relayUrl = getRelayUrl();
      if (!relayUrl) return;
      pubKeyRegisteredFp = fp;
      Promise.resolve(
        fetchFn(`${relayUrl.replace(/\/+$/, '')}/pubkey/${encodeURIComponent(fp)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ encPublicJwk: ident.encPublicJwk }),
        })
      ).catch(() => {
        pubKeyRegisteredFp = '';
      });
    }

    async function ensureIdentity() {
      let ident = getIdentity();
      let changed = false;
      if (!ident) {
        const saved = storage && storage.getIdentity ? await storage.getIdentity() : null;
        if (saved) {
          ident = saved;
        } else {
          ident = await window.ThreadsCrypto.generateSigningIdentity('');
          ident.displayName = ident.fingerprint;
          changed = true;
        }
      }
      if (!ident.nameConfirmed && (!ident.displayName || ident.displayName === 'Me')) {
        ident = { ...ident, displayName: ident.fingerprint };
        changed = true;
      }
      if (!ident.encPublicJwk || !ident.encPrivateJwk) {
        const kp = await window.ThreadsCrypto.generateEncryptionKeyPair();
        ident = { ...ident, ...kp };
        changed = true;
      }
      setIdentity(ident);
      if (changed && storage && storage.saveIdentity) {
        await storage.saveIdentity(ident);
      }
      registerMyPubKey(ident);
      return ident;
    }

    // ---------- Blocking ----------
    async function blockContact(fp, name) {
      const { normalizeFp } = D();
      const norm = normalizeFp(fp);
      if (!norm) return null;
      const list = getBlockedContacts();
      const label = String(name || norm).slice(0, 80);
      if (!list.some((b) => b && normalizeFp(b.fp) === norm)) {
        list.push({ fp: norm, name: label, blockedAt: Date.now() });
      }
      await persistState();
      return { fp: norm, name: label };
    }

    async function unblockContact(fp) {
      const { normalizeFp } = D();
      const norm = normalizeFp(fp);
      if (!norm) return null;
      const st = getState();
      const list = getBlockedContacts();
      const existing = list.find((b) => b && normalizeFp(b.fp) === norm);
      const label = (existing && existing.name) || norm;
      st.blockedContacts = list.filter((b) => b && normalizeFp(b.fp) !== norm);
      await persistState();
      syncPullAll({ silent: true });
      return { fp: norm, name: label };
    }

    // ---------- Thread Lifecycle ----------
    async function renameThread(threadId, { title, color, avatar, avatarColor } = {}) {
      const thread = getThread(threadId);
      if (!thread) return null;
      if (typeof title === 'string') {
        const trimmed = title.trim();
        if (thread.isContact) {
          thread.contactMeta = { ...(thread.contactMeta || {}), name: trimmed };
        } else {
          thread.title = trimmed;
          thread.autoTitle = false;
        }
      }
      if (color) thread.color = color;
      if (avatar !== undefined) {
        const cleanAvatar = window.ThreadsDomain && window.ThreadsDomain.sanitizeThreadAvatar
          ? window.ThreadsDomain.sanitizeThreadAvatar(avatar)
          : null;
        if (cleanAvatar) thread.avatar = cleanAvatar;
        else delete thread.avatar;
        thread.avatarUpdatedAt = Date.now();
      }
      if (avatarColor !== undefined) {
        const cleanColor = window.ThreadsDomain && window.ThreadsDomain.sanitizeAvatarColor
          ? window.ThreadsDomain.sanitizeAvatarColor(avatarColor)
          : null;
        if (cleanColor) thread.avatarColor = cleanColor;
        else delete thread.avatarColor;
        thread.avatarUpdatedAt = Date.now();
      }
      await persistState();
      return thread;
    }

    async function togglePinThread(threadId) {
      const thread = getThread(threadId);
      if (!thread) return null;
      thread.pinned = !thread.pinned;
      await persistState();
      return { thread, pinned: thread.pinned };
    }

    async function toggleMuteThread(threadId) {
      const thread = getThread(threadId);
      if (!thread) return null;
      thread.muted = !thread.muted;
      await persistState();
      return { thread, muted: thread.muted };
    }

    async function deleteThread(threadId) {
      const st = getState();
      const thread = getThread(threadId);
      if (!thread) return { deleted: false, nextActiveId: st.activeThreadId || null };

      const mediaIds = [];
      for (const m of thread.messages || []) {
        for (const a of m.attachments || []) {
          mediaIds.push(a.id);
        }
      }
      if (storage && storage.deleteMediaBatch) {
        await storage.deleteMediaBatch(mediaIds);
      }

      st.threads = st.threads.filter((t) => t.id !== thread.id);
      if (st.studyAnnotations && typeof st.studyAnnotations === 'object') {
        delete st.studyAnnotations[thread.id];
      }
      const next = D().getSortedFilteredThreads(st.threads, '')[0];
      st.activeThreadId = next ? next.id : null;
      await persistState();
      return { deleted: true, nextActiveId: st.activeThreadId };
    }

    async function openOrCreateContact(targetFp, targetName = 'Contact') {
      const { createId, normalizeFp } = D();
      const normFp = normalizeFp(targetFp);
      if (!/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(normFp)) {
        return { error: 'Invalid Public ID.' };
      }
      const ident = await ensureIdentity();
      if (ident && normalizeFp(ident.fingerprint) === normFp) {
        return { error: 'That is your own device Public ID.' };
      }
      const st = getState();
      let contactThread = (st.threads || []).find(
        (th) =>
          th &&
          th.isContact &&
          !th.isGroup &&
          th.contactMeta &&
          normalizeFp(th.contactMeta.publicId) === normFp
      );
      let created = false;
      if (!contactThread) {
        const now = Date.now();
        const colors = getColors();
        const safeName = String(targetName || normFp).trim().slice(0, 60) || normFp;
        contactThread = {
          id: createId(),
          title: safeName,
          color: colors[st.threads.length % colors.length],
          pinned: false,
          verifiable: true,
          isContact: true,
          contactInvitePending: true,
          contactMeta: { name: safeName, publicId: normFp },
          createdAt: now,
          updatedAt: now,
          messages: [],
          anchors: [],
        };
        contactThread.genesisHash = await window.ThreadsChain.computeGenesisHash(contactThread);
        st.threads.unshift(contactThread);
        await persistState();
        created = true;
      }
      return { thread: contactThread, created };
    }

    // ---------- Groups & Collaboration ----------
    async function createGroup(name, memberFps = []) {
      const { createId, normalizeFp } = D();
      const st = getState();
      const colors = getColors();
      const now = Date.now();
      const ident = await ensureIdentity();
      const cleanFps = Array.from(
        new Set(
          (Array.isArray(memberFps) ? memberFps : [])
            .map(normalizeFp)
            .filter((fp) => /^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(fp))
        )
      );
      const thread = {
        id: createId(),
        title: name,
        color: colors[st.threads.length % colors.length],
        pinned: false,
        verifiable: true,
        isContact: false,
        isGroup: true,
        ownerFp: normalizeFp(ident && ident.fingerprint),
        groupMemberFps: cleanFps,
        deliveredMemberFps: [],
        removedMemberFps: [],
        contactInvitePending: cleanFps.length > 0,
        createdAt: now,
        updatedAt: now,
        messages: [],
        anchors: [],
      };
      thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);
      const relayUrl = getRelayUrl();
      if (relayUrl && window.ThreadsSync) {
        await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
        try {
          await window.ThreadsSync.pushThread(thread);
        } catch {
          // will retry on next sync
        }
      }
      st.threads.unshift(thread);
      await persistState();
      if (cleanFps.length > 0) {
        deliverContactInvite(thread).catch(() => {});
      }
      return thread;
    }

    async function prepareThreadForCollab(threadId, mode) {
      const thread = getThread(threadId);
      if (!thread) return null;
      const ident = await ensureIdentity();
      if (!thread.verifiable) {
        await window.ThreadsChain.sealThreadToChain(thread, ident);
      }
      if (!thread.ownerFp) {
        const firstFp =
          thread.messages[0] && thread.messages[0].author && thread.messages[0].author.fingerprint;
        thread.ownerFp = D().normalizeFp(firstFp || (ident && ident.fingerprint));
      }
      thread.collabMode = mode === 'append' ? 'append' : 'edit';
      thread.isGroup = true;
      const relayUrl = getRelayUrl();
      if (relayUrl && window.ThreadsSync) {
        await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
        await window.ThreadsSync.pushThread(thread);
      }
      await persistState();
      return thread;
    }

    async function setGroupMemberRole(threadId, targetFp, role, displayName) {
      const { createId, normalizeFp, getThreadOwnerFp, normalizeMemberRole, THREAD_ROLE_META } = D();
      const normRole = normalizeMemberRole ? normalizeMemberRole(role) : '';
      if (!normRole) return { error: 'Invalid role.' };
      const thread = getThread(threadId);
      const normTarget = normalizeFp(targetFp);
      if (!thread || !normTarget) return { error: 'Member or thread not found.' };

      const ident = await ensureIdentity();
      const myFp = normalizeFp(ident && ident.fingerprint);
      const ownerFp = getThreadOwnerFp(thread) || myFp;
      if (ownerFp && myFp !== ownerFp) {
        return { error: 'Only the thread owner can change roles.' };
      }
      if (ownerFp && normTarget === ownerFp) {
        return { error: 'Cannot change the owner role.' };
      }
      if (!thread.ownerFp && ownerFp) thread.ownerFp = ownerFp;

      const label = String(displayName || normTarget).trim() || normTarget;
      const roleLabel = (THREAD_ROLE_META && THREAD_ROLE_META[normRole] && THREAD_ROLE_META[normRole].fullLabel) || normRole;
      thread.memberRoles = { ...(thread.memberRoles || {}), [normTarget]: normRole };

      if (thread.verifiable) {
        const node = await window.ThreadsChain.createSignedNode({
          thread,
          identity: ident,
          text: `🛡️ Role updated: ${label} (${normTarget}) → ${roleLabel}`,
          attachments: [],
          kind: 'system',
          ledger: null,
          id: createId(),
        });
        thread.messages.push(node);
        thread.updatedAt = node.createdAt;
      } else {
        thread.updatedAt = Date.now();
      }

      await persistState();
      if (thread.sync && window.ThreadsSync) {
        try {
          await window.ThreadsSync.pushThread(thread);
        } catch {
          // will retry on next sync
        }
      }
      return { thread, fp: normTarget, role: normRole, roleLabel, label };
    }

    async function removeGroupMember(threadId, targetFp, displayName) {
      const { createId, normalizeFp, getThreadOwnerFp, collectThreadMembers } = D();
      const thread = getThread(threadId);
      const normTarget = normalizeFp(targetFp);
      if (!thread || !normTarget) return null;
      const label = displayName || normTarget;

      const ident = await ensureIdentity();
      const myFp = normalizeFp(ident.fingerprint);
      if (!thread.ownerFp) {
        thread.ownerFp = getThreadOwnerFp(thread) || myFp;
      }

      const removed = new Set(
        (Array.isArray(thread.removedMemberFps) ? thread.removedMemberFps : [])
          .map(normalizeFp)
          .filter(Boolean)
      );
      removed.add(normTarget);
      thread.removedMemberFps = Array.from(removed);

      const st = getState();
      const remainingFps = collectThreadMembers(st.threads, thread, myFp, ident)
        .map((m) => m.fp)
        .filter((fp) => fp !== myFp && fp !== normTarget);
      thread.groupMemberFps = remainingFps;
      thread.deliveredMemberFps = [];

      if (thread.verifiable) {
        const node = await window.ThreadsChain.createSignedNode({
          thread,
          identity: ident,
          text: `🚫 ${label} (${normTarget}) was removed and the group encryption key was rotated.`,
          attachments: [],
          kind: 'system',
          ledger: null,
          id: createId(),
        });
        thread.messages.push(node);
        thread.updatedAt = node.createdAt;
      }

      const relayUrl = getRelayUrl();
      if (thread.sync && relayUrl && window.ThreadsSync) {
        const newSyncKey = window.ThreadsCrypto.generateSyncKeyB64Url();
        const newWriteToken = window.ThreadsCrypto.generateSyncKeyB64Url();
        const newChannelId = await window.ThreadsCrypto.sha256Hex(
          `threads-zk-channel-v1:${thread.id}:${newSyncKey}:${Date.now()}`
        );
        thread.sync = {
          relayUrl,
          channelId: newChannelId,
          syncKey: newSyncKey,
          writeToken: newWriteToken,
          readOnly: false,
          lastVersion: 0,
        };
        try {
          await window.ThreadsSync.pushThread(thread);
        } catch {
          // will retry on next sync
        }
      }

      thread.contactInvitePending = remainingFps.length > 0;
      thread.rekeyPending = remainingFps.length > 0;
      await persistState();

      if (remainingFps.length > 0) {
        await deliverContactInvite(thread);
      }

      return { thread, label, remainingCount: remainingFps.length };
    }

    async function leaveGroup(threadId) {
      const { createId, normalizeFp, getSortedFilteredThreads } = D();
      const st = getState();
      const thread = getThread(threadId);
      if (!thread) return null;

      const leftTitle = thread.title;
      const isWritable =
        !(thread.sync && thread.sync.readOnly) && !(thread.verifiable && thread.sealed);
      if (isWritable && thread.verifiable) {
        try {
          const ident = await ensureIdentity();
          const myFp = normalizeFp(ident.fingerprint);
          const myName = (ident.nameConfirmed && ident.displayName) || myFp;
          const node = await window.ThreadsChain.createSignedNode({
            thread,
            identity: ident,
            text: `👋 ${myName} (${myFp}) left the group.`,
            attachments: [],
            kind: 'system',
            ledger: null,
            id: createId(),
          });
          thread.messages.push(node);
          thread.updatedAt = node.createdAt;
          if (thread.sync && window.ThreadsSync) {
            await window.ThreadsSync.pushThread(thread).catch(() => {});
          }
        } catch {
          // still allow leaving locally even if offline
        }
      }

      const mediaIds = [];
      for (const m of thread.messages || []) {
        for (const a of m.attachments || []) {
          mediaIds.push(a.id);
        }
      }
      if (storage && storage.deleteMediaBatch) {
        await storage.deleteMediaBatch(mediaIds);
      }

      st.threads = st.threads.filter((t) => t.id !== thread.id);
      const next = getSortedFilteredThreads(st.threads, '')[0];
      st.activeThreadId = next ? next.id : null;
      await persistState();
      return { leftTitle, nextActiveId: st.activeThreadId };
    }

    // ---------- Messages, Voting & Stars ----------
    async function sendMessage(
      threadId,
      { text = '', attachmentEntries = [], kind = 'message', ledger = null, viewOnce = false, expiresAt = 0 } = {}
    ) {
      const { createId, parseLabeledField } = D();
      const thread = getThread(threadId);
      if (!thread) return null;
      if (isThreadBlocked(thread)) return { blocked: true };

      // Read-only public thread viewers route messages to the creator's private Donor Inbox
      if (thread.verifiable && thread.sync && thread.sync.readOnly) {
        const cleanText = String(text || '').trim();
        if (!cleanText) return { empty: true };
        const identity = await ensureIdentity();
        await window.ThreadsSync.sendInboxInquiry(thread, {
          senderName: identity.displayName || 'Donor',
          senderFp: identity.fingerprint || '',
          text: cleanText,
          createdAt: Date.now(),
        });
        thread.participated = true;
        thread.joinedAsViewer = false;
        await persistState();
        return { thread, routedToInbox: true };
      }

      if (thread.verifiable && !thread.isContact && D().getMemberRole) {
        const identity = await ensureIdentity();
        if (D().getMemberRole(thread, identity && identity.fingerprint) === 'viewer') {
          return { error: 'You have Viewer (read-only) access in this thread.' };
        }
      }

      const savedMeta = [];
      for (const entry of attachmentEntries || []) {
        if (thread.verifiable) {
          entry.meta.sha256 = await window.ThreadsCrypto.sha256BlobHex(entry.blob);
        }
        if (storage && storage.saveMedia) {
          await storage.saveMedia(entry.meta, entry.blob);
        }
        savedMeta.push(entry.meta);
      }

      const nowTs = Date.now();
      const targetExpiresAt =
        Number(expiresAt) > 0
          ? Number(expiresAt)
          : Number(thread.disappearAfterMs) > 0 && kind === 'message'
            ? nowTs + Number(thread.disappearAfterMs)
            : 0;
      const isViewOnce = Boolean(viewOnce) && (!kind || kind === 'message');
      let message = null;
      if (thread.verifiable) {
        let signedText = String(text || '');
        if (targetExpiresAt > 0 && !/^\[expires:\d+\]/im.test(signedText)) {
          signedText = `[expires:${targetExpiresAt}]\n${signedText}`;
        }
        if (isViewOnce && !/^\[view-once\]/im.test(signedText)) {
          signedText = `[view-once]\n${signedText}`;
        }
        let identity = await ensureIdentity();
        if (!identity.nameConfirmed && (!identity.displayName || identity.displayName === 'Me')) {
          const extractedName = parseLabeledField(text, [
            /^School\s*\/\s*Organization[^:]*:\s*(.+)$/i,
            /^Seller\s*\/\s*Teacher[^:]*:\s*(.+)$/i,
            /^Circle\s*\/\s*Cooperative[^:]*:\s*(.+)$/i,
            /^(?:Your\s+)?Name[^:]*:\s*(.+)$/i,
          ]);
          if (extractedName) {
            identity = { ...identity, displayName: extractedName.slice(0, 40), nameConfirmed: true };
            setIdentity(identity);
            if (storage && storage.saveIdentity) {
              await storage.saveIdentity(identity);
            }
          }
        }
        message = await window.ThreadsChain.createSignedNode({
          thread,
          identity,
          text: signedText,
          attachments: savedMeta,
          kind: kind || 'message',
          ledger: ledger || null,
          id: createId(),
        });
        thread.messages.push(message);
        thread.updatedAt = message.createdAt;
        thread.participated = true;
        thread.joinedAsViewer = false;
      } else {
        const now = nowTs;
        message = {
          id: createId(),
          text,
          createdAt: now,
          ...(isViewOnce ? { viewOnce: true } : {}),
          ...(targetExpiresAt > 0 ? { expiresAt: targetExpiresAt } : {}),
          ...(savedMeta.length > 0 ? { attachments: savedMeta } : {}),
        };
        thread.messages.push(message);
        if (thread.autoTitle) {
          const firstLine = (text || '').split(/\r?\n/)[0].trim();
          if (firstLine) {
            thread.title = firstLine.length > 42 ? `${firstLine.slice(0, 42).trim()}…` : firstLine;
            thread.autoTitle = false;
          }
        }
        thread.updatedAt = now;
      }

      await persistState();
      const needsAutoList = Boolean(
        thread.verifiable && thread.listingCategory && !thread.listedOnBoard && !thread.pendingIntroItem
      );
      if (!needsAutoList) {
        if ((thread.isContact || thread.isGroup) && thread.contactInvitePending) {
          await deliverContactInvite(thread);
        } else if (thread.verifiable && thread.sync) {
          syncPushThread(thread);
        }
      }
      return { thread, message, needsAutoList };
    }

    async function castVote(threadId, motionId, choice) {
      const thread = getThread(threadId);
      if (!thread || !thread.verifiable || thread.sealed || (thread.sync && thread.sync.readOnly)) {
        return null;
      }
      const cleanChoice = String(choice || '').trim().slice(0, 60);
      if (!cleanChoice) return null;
      const ident = await ensureIdentity();
      const node = await window.ThreadsChain.createSignedNode({
        thread,
        identity: ident,
        kind: 'vote',
        text: `VOTE:${cleanChoice}`,
        revises: motionId,
        attachments: [],
        ledger: null,
        id: D().createId(),
      });
      thread.messages.push(node);
      thread.updatedAt = node.createdAt;
      await persistState();
      if (thread.sync && !thread.sync.readOnly) syncPushThread(thread);
      return { thread, node, choice: cleanChoice };
    }

    async function setQuorum(threadId, quorumSize) {
      const thread = getThread(threadId);
      if (!thread || !thread.verifiable || thread.sealed || (thread.sync && thread.sync.readOnly)) {
        return null;
      }
      const n = Number.isFinite(quorumSize) ? quorumSize : parseInt(String(quorumSize || '').trim(), 10);
      if (Number.isFinite(n) && n > 0) {
        thread.quorumSize = n;
      } else {
        delete thread.quorumSize;
      }
      await persistState();
      if (thread.sync && !thread.sync.readOnly) syncPushThread(thread);
      return { thread, quorumSize: thread.quorumSize || 0 };
    }

    async function deleteMessage(threadId, messageId) {
      const thread = getThread(threadId);
      if (!thread) return null;
      const target = thread.messages.find((m) => m.id === messageId);
      if (target && Array.isArray(target.attachments) && storage && storage.deleteMediaBatch) {
        await storage.deleteMediaBatch(target.attachments.map((a) => a.id));
      }
      thread.messages = thread.messages.filter((m) => m.id !== messageId);
      let emptyStars = false;
      if (Array.isArray(thread.starredIds)) {
        thread.starredIds = thread.starredIds.filter((id) => id !== messageId);
        emptyStars = thread.starredIds.length === 0;
      }
      const last = thread.messages[thread.messages.length - 1];
      thread.updatedAt = last ? last.createdAt : thread.createdAt;
      await persistState();
      return { thread, deleted: true, emptyStars };
    }

    async function toggleStarMessage(threadId, msgId) {
      const thread = getThread(threadId);
      if (!thread || !msgId) return null;
      const list = Array.isArray(thread.starredIds) ? thread.starredIds : [];
      const idx = list.indexOf(msgId);
      let starred = false;
      if (idx === -1) {
        list.push(msgId);
        starred = true;
      } else {
        list.splice(idx, 1);
      }
      thread.starredIds = list;
      await persistState();
      return { thread, starred, count: list.length };
    }

    // ---------- Sync & E2EE DM Delivery ----------
    async function saveIncomingBundleMedia(mediaList) {
      if (!storage || !storage.getMediaBlob || !storage.saveMedia) return;
      for (const item of mediaList || []) {
        if (!item || !item.id || !item.base64) continue;
        const exists = await storage.getMediaBlob(item.id);
        if (exists) continue;
        const bytes = window.ThreadsCrypto.base64ToBytes(item.base64);
        const blob = new Blob([bytes], { type: item.mime || 'application/octet-stream' });
        await storage.saveMedia(item, blob);
      }
    }

    async function deliverContactInvite(thread) {
      if (!thread || !fetchFn) return false;
      const rawTargets =
        Array.isArray(thread.supportDeviceFps) && thread.supportDeviceFps.length > 0
          ? thread.supportDeviceFps
          : thread.isGroup
            ? Array.isArray(thread.groupMemberFps)
              ? thread.groupMemberFps
              : []
            : thread.isContact && thread.contactMeta && thread.contactMeta.publicId
              ? [thread.contactMeta.publicId]
              : [];
      const delivered = new Set(
        Array.isArray(thread.deliveredMemberFps) ? thread.deliveredMemberFps : []
      );
      const validAll = Array.from(
        new Set(
          rawTargets
            .join(',')
            .toLowerCase()
            .match(/[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}/g) || []
        )
      );
      const targets = validAll.filter((fp) => !delivered.has(fp));
      if (targets.length === 0) {
        thread.contactInvitePending = false;
        return false;
      }
      const relayUrl = getRelayUrl();
      if (!relayUrl || !window.ThreadsSync || !window.ThreadsCrypto.encryptForPublicKey) return false;

      try {
        const ident = await ensureIdentity();
        if (!thread.verifiable) {
          thread.verifiable = true;
          if (!thread.genesisHash) {
            thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);
          }
          thread.anchors = thread.anchors || [];
        }
        await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
        if (!thread.sync.lastVersion) {
          try {
            await window.ThreadsSync.pushThread(thread);
          } catch {
            // Do not block /pubkey + /dm delivery if initial push hits a transient error/429
          }
          await persistState();
        }

        let sentCount = 0;
        for (const targetFp of targets) {
          try {
            const pkRes = await fetchFn(
              `${relayUrl.replace(/\/+$/, '')}/pubkey/${encodeURIComponent(targetFp)}`,
              { cache: 'no-store' }
            );
            if (!pkRes.ok) continue;
            const pkData = await pkRes.json();
            if (!pkData || !pkData.encPublicJwk) continue;

            if (!thread.sync.lastVersion) {
              try {
                await window.ThreadsSync.pushThread(thread);
              } catch {
                // continue sending invite envelope so peer gets the channel details
              }
            }

            const envelope = await window.ThreadsCrypto.encryptForPublicKey(pkData.encPublicJwk, {
              relayUrl: thread.sync.relayUrl,
              channelId: thread.sync.channelId,
              syncKey: thread.sync.syncKey,
              writeToken: thread.sync.writeToken,
              senderName: ident.displayName || ident.fingerprint || 'Contact',
              senderFp: ident.fingerprint,
              threadId: thread.id,
              isGroup: Boolean(thread.isGroup),
              ...(thread.rekeyPending ? { rekey: true } : {}),
              ...(thread.collabMode ? { collabMode: thread.collabMode } : {}),
              ...(thread.ownerFp ? { ownerFp: thread.ownerFp } : {}),
            });
            const dmRes = await fetchFn(
              `${relayUrl.replace(/\/+$/, '')}/dm/${encodeURIComponent(targetFp)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ envelope }),
              }
            );
            if (dmRes.ok) {
              delivered.add(targetFp);
              sentCount += 1;
              if (onPeerMessage) onPeerMessage(targetFp, thread);
            }
          } catch {
            // retry remaining targets on next poll
          }
        }
        thread.deliveredMemberFps = Array.from(delivered);
        thread.contactInvitePending = validAll.some((fp) => !delivered.has(fp));
        if (!thread.contactInvitePending) thread.rekeyPending = false;
        await persistState();
        return sentCount > 0;
      } catch {
        return false;
      }
    }

    async function pollIncomingDms() {
      const relayUrl = getRelayUrl();
      if (!relayUrl || !fetchFn || !window.ThreadsSync || !window.ThreadsCrypto.decryptWithPrivateKey) {
        return false;
      }
      let ident;
      try {
        ident = await ensureIdentity();
      } catch {
        return false;
      }
      if (!ident || !ident.fingerprint || !ident.encPrivateJwk) return false;

      const { normalizeFp, getThreadOwnerFp } = D();
      const myFp = ident.fingerprint.toLowerCase();
      let seen = [];
      try {
        const raw = seenDmStore.get();
        seen = Array.isArray(raw) ? raw : [];
      } catch {
        seen = [];
      }
      const seenSet = new Set(seen);

      let items = [];
      try {
        const res = await fetchFn(
          `${relayUrl.replace(/\/+$/, '')}/dm/${encodeURIComponent(myFp)}?_=${Date.now()}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return false;
        const data = await res.json();
        items = Array.isArray(data && data.items) ? data.items : [];
      } catch {
        return false;
      }

      const st = getState();
      let addedAny = false;
      for (const item of items) {
        if (!item || !item.id || seenSet.has(item.id) || !item.envelope) continue;
        seenSet.add(item.id);
        try {
          const payload = await window.ThreadsCrypto.decryptWithPrivateKey(
            ident.encPrivateJwk,
            item.envelope
          );
          if (!payload || !payload.channelId || !payload.syncKey) continue;
          const senderFp = normalizeFp(payload.senderFp);
          if (senderFp && isContactBlocked(senderFp)) continue;
          const already = st.threads.find(
            (th) =>
              th && (th.id === payload.threadId || (th.sync && th.sync.channelId === payload.channelId))
          );
          if (already) {
            if (payload.rekey === true) {
              const expectedOwner = getThreadOwnerFp(already);
              if (!senderFp || (expectedOwner && senderFp !== expectedOwner)) continue;
              already.sync = {
                relayUrl: payload.relayUrl || relayUrl,
                channelId: payload.channelId,
                syncKey: payload.syncKey,
                writeToken: payload.writeToken || '',
                readOnly: false,
                lastVersion: 0,
              };
              if (payload.ownerFp && !already.ownerFp) {
                already.ownerFp = normalizeFp(payload.ownerFp);
              }
              const pullRes = await window.ThreadsSync.pullThread(already);
              if (pullRes && pullRes.bundle && pullRes.bundle.thread) {
                const mergedCheck = await window.ThreadsChain.validateIncomingSignedThread(
                  pullRes.bundle,
                  st.threads
                );
                await saveIncomingBundleMedia(pullRes.bundle.media || []);
                const nextThread = mergedCheck.thread || already;
                nextThread.sync = {
                  ...already.sync,
                  lastVersion: pullRes.version || 0,
                };
                if (Array.isArray(pullRes.bundle.thread.removedMemberFps)) {
                  nextThread.removedMemberFps = pullRes.bundle.thread.removedMemberFps;
                }
                if (Array.isArray(pullRes.bundle.thread.groupMemberFps)) {
                  nextThread.groupMemberFps = pullRes.bundle.thread.groupMemberFps;
                }
                if (already.muted) nextThread.muted = true;
                st.threads = st.threads.map((t) => (t.id === nextThread.id ? nextThread : t));
                emit('rekeyUpdated', { thread: nextThread });
              }
              addedAny = true;
            }
            continue;
          }
          if (payload.rekey === true) continue;

          const pullRes = await window.ThreadsSync.pullThread({
            verifiable: true,
            sync: {
              relayUrl: payload.relayUrl || relayUrl,
              channelId: payload.channelId,
              syncKey: payload.syncKey,
              writeToken: payload.writeToken || '',
              lastVersion: 0,
            },
          });
          if (!pullRes || !pullRes.bundle || !pullRes.bundle.thread) continue;
          const validated = await window.ThreadsChain.validateIncomingSignedThread(
            pullRes.bundle,
            st.threads
          );
          await saveIncomingBundleMedia(pullRes.bundle.media || []);
          const incoming = validated.thread;
          if (payload.isGroup) {
            incoming.isGroup = true;
            incoming.isContact = false;
          } else {
            incoming.isContact = true;
            incoming.contactMeta = {
              name: senderFp || 'Unknown Contact',
              publicId: senderFp,
            };
          }
          if (payload.collabMode === 'append' || payload.collabMode === 'edit') {
            incoming.collabMode = payload.collabMode;
          }
          if (payload.ownerFp) {
            incoming.ownerFp = normalizeFp(payload.ownerFp);
          }
          incoming.sync = {
            relayUrl: payload.relayUrl || relayUrl,
            channelId: payload.channelId,
            syncKey: payload.syncKey,
            writeToken: payload.writeToken || '',
            readOnly: false,
            lastVersion: pullRes.version || 0,
          };
          incoming.unreadCount = (incoming.messages || []).length || 1;
          if (!payload.isGroup && senderFp) {
            const stubIdx = st.threads.findIndex(
              (th) =>
                th &&
                th.isContact &&
                !th.sync &&
                (!th.messages || th.messages.length === 0) &&
                th.contactMeta &&
                normalizeFp(th.contactMeta.publicId) === senderFp
            );
            if (stubIdx !== -1) {
              const stub = st.threads[stubIdx];
              if (stub.contactMeta && stub.contactMeta.name) {
                incoming.contactMeta.name = stub.contactMeta.name;
              }
              if (st.activeThreadId === stub.id) {
                st.activeThreadId = incoming.id;
              }
              st.threads.splice(stubIdx, 1);
            }
          }
          st.threads.unshift(incoming);
          addedAny = true;
          emit('incomingDm', { thread: incoming, isGroup: Boolean(payload.isGroup) });
        } catch {
          // ignore undecryptable envelopes
        }
      }

      try {
        seenDmStore.set(Array.from(seenSet).slice(-100));
      } catch {
        // ignore
      }
      return addedAny;
    }

    const relayNotFoundBackoff = new Map();
    let pendingOutbox = [];
    let outboxLoaded = false;

    async function ensureOutboxLoaded() {
      if (outboxLoaded) return pendingOutbox;
      outboxLoaded = true;
      if (storage && typeof storage.getSyncOutbox === 'function') {
        try {
          const saved = await storage.getSyncOutbox();
          if (Array.isArray(saved)) {
            pendingOutbox = saved.filter((e) => e && typeof e.threadId === 'string' && e.threadId);
          }
        } catch {
          pendingOutbox = [];
        }
      }
      return pendingOutbox;
    }

    async function saveOutbox() {
      if (storage && typeof storage.saveSyncOutbox === 'function') {
        try {
          await storage.saveSyncOutbox(pendingOutbox);
        } catch {
          // non-fatal
        }
      }
      emit('outboxChanged', { count: pendingOutbox.length });
    }

    async function enqueueOutbox(threadId) {
      if (!threadId) return;
      await ensureOutboxLoaded();
      const existing = pendingOutbox.find((e) => e.threadId === threadId);
      if (existing) {
        existing.attempts = (Number(existing.attempts) || 0) + 1;
        existing.queuedAt = Date.now();
      } else {
        pendingOutbox.push({ threadId, queuedAt: Date.now(), attempts: 1 });
      }
      await saveOutbox();
    }

    async function dequeueOutbox(threadId) {
      if (!threadId) return;
      await ensureOutboxLoaded();
      const next = pendingOutbox.filter((e) => e.threadId !== threadId);
      if (next.length !== pendingOutbox.length) {
        pendingOutbox = next;
        await saveOutbox();
      }
    }

    function getSyncOutboxCount() {
      return pendingOutbox.length;
    }

    async function flushSyncOutbox() {
      await ensureOutboxLoaded();
      if (pendingOutbox.length === 0) return { flushed: 0, remaining: 0 };
      const snapshot = pendingOutbox.map((e) => e.threadId);
      let flushed = 0;
      for (const tid of snapshot) {
        const th = getThread(tid);
        if (!th || !th.sync || th.sync.readOnly) {
          await dequeueOutbox(tid);
          continue;
        }
        const ok = await syncPushThread(th);
        if (ok) flushed += 1;
      }
      return { flushed, remaining: pendingOutbox.length };
    }

    async function syncPushThread(thread, { retryDepth = 0 } = {}) {
      if (!thread || !thread.verifiable || !thread.sync || !window.ThreadsSync) return false;
      try {
        const res = await window.ThreadsSync.pushThread(thread);
        if (res && res.conflict) {
          const pulled = await window.ThreadsSync.pullThread({
            ...thread,
            sync: { ...thread.sync, lastVersion: 0 },
          });
          if (pulled && pulled.changed && pulled.bundle && pulled.bundle.thread && window.ThreadsChain.reconcileDivergedThread) {
            const ident = getIdentity() || (await ensureIdentity().catch(() => null));
            const reconciled = await window.ThreadsChain.reconcileDivergedThread(
              thread,
              pulled.bundle.thread,
              ident
            );
            await saveIncomingBundleMedia(pulled.bundle.media || []);
            reconciled.thread.sync = {
              ...(reconciled.thread.sync || thread.sync),
              lastVersion: pulled.version || (thread.sync && thread.sync.lastVersion) || 0,
            };
            const st = getState();
            st.threads = (st.threads || []).map((t) => (t && t.id === thread.id ? reconciled.thread : t));
            await persistState();
            emit('syncUpdated', {
              anyChanged: true,
              activeUpdated: st.activeThreadId === thread.id,
              reconciled: true,
              replayedCount: reconciled.replayedCount,
            });
            if (reconciled.replayedCount > 0 && retryDepth < 1) {
              return syncPushThread(reconciled.thread, { retryDepth: retryDepth + 1 });
            }
            await dequeueOutbox(thread.id);
            return true;
          }
          await syncPullAll({ silent: false });
          return false;
        } else if (res && res.ok) {
          if (thread.sync.channelId) relayNotFoundBackoff.delete(thread.sync.channelId);
          await dequeueOutbox(thread.id);
          await persistState();
          return true;
        }
        return false;
      } catch (err) {
        const status = err && Number(err.status);
        const isTransient = !status || status >= 500 || status === 429;
        if (isTransient) {
          await enqueueOutbox(thread.id);
        }
        return false;
      }
    }

    async function syncPullAll({ silent = true, force = false } = {}) {
      if (syncInFlight || !window.ThreadsSync) return;
      await flushSyncOutbox().catch(() => {});
      const st = getState();
      const syncedThreads = (st.threads || [])
        .filter((th) => th.verifiable && th.sync && !isThreadBlocked(th))
        .sort((a, b) => (a.id === st.activeThreadId ? -1 : b.id === st.activeThreadId ? 1 : 0));
      const pendingContacts = (st.threads || []).filter(
        (th) =>
          (th.isContact || th.isGroup) &&
          th.contactInvitePending &&
          !isThreadBlocked(th) &&
          (th.isGroup || (th.messages || []).length > 0)
      );

      syncInFlight = true;
      try {
        let anyChanged = false;
        let activeUpdated = false;
        const replies = [];

        for (const pc of pendingContacts) {
          if (isThreadBlocked(pc)) continue;
          const ok = await deliverContactInvite(pc);
          if (ok) anyChanged = true;
        }

        if (await pollIncomingDms()) {
          anyChanged = true;
        }

        if (onPollCalls) onPollCalls();

        for (const thread of syncedThreads) {
          try {
            // Re-check block status before pulling (prevents in-flight race if blocked mid-poll)
            if (isThreadBlocked(thread)) continue;

            if (
              fetchFn &&
              thread.listingCategory === 'intro' &&
              thread.pendingIntroItem &&
              !thread.listedOnBoard &&
              thread.listingId &&
              thread.sync &&
              thread.sync.relayUrl
            ) {
              try {
                const bRes = await fetchFn(
                  `${thread.sync.relayUrl.replace(/\/+$/, '')}/board/intros?_=${Date.now()}`,
                  { cache: 'no-store' }
                );
                if (bRes.ok) {
                  const bData = await bRes.json();
                  const match = Array.isArray(bData.items)
                    ? bData.items.find((it) => it && it.id === thread.listingId && it.coordinatorConfirmed)
                    : null;
                  if (match) {
                    thread.introMeta = {
                      ...(thread.introMeta || {}),
                      coordinatorConfirmed: true,
                      coordinatorName: match.coordinatorName || 'Trusted Coordinator',
                      coordinatorFingerprint: match.coordinatorFingerprint || '',
                    };
                    thread.listedOnBoard = true;
                    thread.listedAt = match.postedAt || Date.now();
                    delete thread.pendingIntroItem;
                    anyChanged = true;
                    if (thread.id === st.activeThreadId) activeUpdated = true;
                    emit('introListed', {
                      thread,
                      coordinatorName: thread.introMeta.coordinatorName,
                    });
                  }
                }
              } catch {
                // ignore offline
              }
            }

            const hasRemoteActivity = Boolean(
              Number(thread.sync.lastVersion) > 0 ||
                thread.sync.readOnly ||
                thread.isContact ||
                thread.isGroup
            );

            if (
              hasRemoteActivity &&
              !thread.sync.readOnly &&
              thread.sync.writeToken &&
              window.ThreadsSync.pullInboxInquiries
            ) {
              try {
                const rawInboxItems = await window.ThreadsSync.pullInboxInquiries(thread);
                const visibleInboxItems = [];
                let reactionChanged = false;
                for (const item of rawInboxItems) {
                  if (!item) continue;
                  if (item.senderFp && isContactBlocked(item.senderFp)) continue;
                  if (item.kind === 'reaction' && item.targetId && item.emoji && item.senderFp && D().mergeReactionIntoCounts) {
                    const merged = D().mergeReactionIntoCounts(thread.reactionCounts, thread.reactionSenders, {
                      msgId: item.targetId,
                      emoji: item.emoji,
                      senderFp: item.senderFp,
                      toggle: false,
                    });
                    if (merged.changed) {
                      thread.reactionCounts = merged.reactionCounts;
                      thread.reactionSenders = merged.reactionSenders;
                      reactionChanged = true;
                    }
                    continue;
                  }
                  visibleInboxItems.push(item);
                }
                const prevLen = Array.isArray(thread.donorInbox) ? thread.donorInbox.length : 0;
                if (visibleInboxItems.length !== prevLen) {
                  thread.donorInbox = visibleInboxItems;
                  anyChanged = true;
                  if (thread.id === st.activeThreadId) activeUpdated = true;
                  if (visibleInboxItems.length > prevLen && thread.id !== st.activeThreadId) {
                    thread.unreadCount = (Number(thread.unreadCount) || 0) + (visibleInboxItems.length - prevLen);
                  }
                }
                if (reactionChanged) {
                  anyChanged = true;
                  if (thread.id === st.activeThreadId) activeUpdated = true;
                  syncPushThread(thread);
                }
              } catch {
                // ignore inbox poll error
              }
            }

            // Owned read-only Broadcast Channels and unpushed local threads have no remote updates to pull
            if (thread.isBroadcast && !thread.sync.readOnly) continue;
            if (!hasRemoteActivity) continue;

            const chId = thread.sync.channelId;
            if (!force && chId) {
              const backoff = relayNotFoundBackoff.get(chId);
              if (backoff && Date.now() < backoff.nextAllowedAt) continue;
            }

            const res = await window.ThreadsSync.pullThread(thread);
            if (res && res.notFound && chId) {
              const prev = relayNotFoundBackoff.get(chId);
              const misses = (prev ? prev.misses : 0) + 1;
              const isPeerThread = Boolean(thread.isContact || thread.isGroup);
              if (!isPeerThread || misses >= 2) {
                const exp = Math.min((isPeerThread ? misses - 2 : misses - 1), 5);
                const delayMs = Math.min(300000, 15000 * Math.pow(2, exp));
                relayNotFoundBackoff.set(chId, { misses, nextAllowedAt: Date.now() + delayMs });
              } else {
                relayNotFoundBackoff.set(chId, { misses, nextAllowedAt: 0 });
              }
              continue;
            }
            if (chId) relayNotFoundBackoff.delete(chId);
            if (!res || !res.changed || !res.bundle) continue;

            // Re-check block status after await (closes in-flight block/sync race)
            if (isThreadBlocked(thread)) continue;

            const mergedCheck = await window.ThreadsChain.validateIncomingSignedThread(
              res.bundle,
              st.threads
            );
            await saveIncomingBundleMedia(res.bundle.media || []);

            if (mergedCheck.action === 'merge') {
              const isOpenAndVisible = isThreadVisible(thread.id);
              const prevUnread = Number(thread.unreadCount) || 0;
              const nextUnread =
                isOpenAndVisible || mergedCheck.addedCount <= 0
                  ? prevUnread
                  : prevUnread + mergedCheck.addedCount;

              mergedCheck.thread.unreadCount = nextUnread;
              if (thread.muted) mergedCheck.thread.muted = true;
              if (res.bundle.thread && res.bundle.thread.introMeta) {
                mergedCheck.thread.introMeta = {
                  ...(mergedCheck.thread.introMeta || {}),
                  ...res.bundle.thread.introMeta,
                };
                if (res.bundle.thread.listedOnBoard) {
                  mergedCheck.thread.listedOnBoard = true;
                  delete mergedCheck.thread.pendingIntroItem;
                }
              }
              mergedCheck.thread.sync = {
                ...thread.sync,
                lastVersion: res.version || thread.sync.lastVersion,
              };

              st.threads = st.threads.map((t) =>
                t.id === mergedCheck.thread.id ? mergedCheck.thread : t
              );
              anyChanged = true;
              if (thread.id === st.activeThreadId) activeUpdated = true;

              if (mergedCheck.addedCount > 0 && !mergedCheck.thread.muted) {
                const addedMsgs = mergedCheck.thread.messages.slice(-mergedCheck.addedCount);
                replies.push({
                  thread: mergedCheck.thread,
                  addedMsgs,
                  addedCount: mergedCheck.addedCount,
                  isOpenAndVisible,
                });
              }
            }
          } catch {
            // Isolate per-thread sync errors so one stale thread never blocks live chats
          }
        }

        if (anyChanged) {
          await persistState();
        }
        emit('syncComplete', { anyChanged, activeUpdated, replies });
      } catch (err) {
        emit('syncError', { silent, message: (err && err.message) || 'Live sync pull failed' });
      } finally {
        syncInFlight = false;
      }
    }

    // ---------- Profile, Thread Creation, Editing & Invite Links ----------
    async function setIdentityProfile({ displayName, role } = {}) {
      let ident = await ensureIdentity();
      const cleanName = String(displayName ?? '').trim().slice(0, 40);
      const cleanRole = String(role ?? '').trim().slice(0, 64);
      if (cleanName) {
        ident = { ...ident, displayName: cleanName, nameConfirmed: true, role: cleanRole };
      } else {
        ident = { ...ident, displayName: ident.fingerprint, nameConfirmed: false, role: cleanRole };
      }
      setIdentity(ident);
      if (storage && storage.saveIdentity) {
        await storage.saveIdentity(ident);
      }
      return ident;
    }

    async function createThread({ title = 'Untitled', verifiable = false, color = '' } = {}) {
      const { createId } = D();
      const st = getState();
      const colors = getColors();
      const now = Date.now();
      const cleanTitle = String(title || '').trim().slice(0, 60) || 'Untitled';
      const pickedColor = color || colors[st.threads.length % colors.length];
      const thread = {
        id: createId(),
        title: cleanTitle,
        color: pickedColor,
        pinned: false,
        verifiable: Boolean(verifiable),
        createdAt: now,
        updatedAt: now,
        messages: [],
        anchors: [],
      };
      if (thread.verifiable) {
        thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);
      }
      st.threads.unshift(thread);
      st.activeThreadId = thread.id;
      await persistState();
      return thread;
    }

    async function editMessage(threadId, messageId, newText, options = {}) {
      const { persist = true, preserveWhitespace = false } = options || {};
      const thread = getThread(threadId);
      if (!thread) return { error: 'Thread not found.' };
      const msg = (thread.messages || []).find((m) => m && m.id === messageId);
      if (!msg) return { error: 'Message not found.' };
      const text = preserveWhitespace ? String(newText ?? '') : String(newText ?? '').trim();

      if (thread.verifiable) {
        if (thread.sealed || (thread.sync && thread.sync.readOnly)) {
          return { error: 'Thread is read-only or sealed.' };
        }
        const ident = await ensureIdentity();
        if (D().canMemberEditNode && !D().canMemberEditNode(thread, ident && ident.fingerprint, msg)) {
          return { error: 'Only Owner, Editors, or the node author can edit this node.' };
        }
        const revNode = await window.ThreadsChain.createSignedNode({
          thread,
          identity: ident,
          text,
          kind: 'revision',
          revises: messageId,
          id: D().createId(),
        });
        thread.messages.push(revNode);
        thread.updatedAt = revNode.createdAt;
        if (persist) await persistState();
        if (thread.sync) syncPushThread(thread);
        return { thread, revision: revNode };
      }

      msg.text = text;
      msg.editedAt = Date.now();
      thread.updatedAt = msg.editedAt;
      if (persist) await persistState();
      return { thread, message: msg };
    }

    async function joinLiveLink(rawLinkOrEncoded, requestPassword) {
      const raw = String(rawLinkOrEncoded || '').trim();
      if (!raw) throw new Error('Empty invite link.');
      const liveMatch = raw.match(/[#&]live=([^&]+)/);
      const recMatch = raw.match(/[#&]record=([^&]+)/);
      const isRecord = Boolean(!liveMatch && recMatch);
      const encoded = liveMatch
        ? liveMatch[1]
        : recMatch
          ? recMatch[1]
          : raw.includes('#')
            ? ''
            : raw;
      if (!encoded) throw new Error('No #live= or #record= payload found in link.');

      const bundle = isRecord
        ? await window.ThreadsChain.decodeThreadFromLink(encoded)
        : await window.ThreadsSync.joinFromLiveLink(encoded, requestPassword);

      const st = getState();
      const res = await window.ThreadsChain.validateIncomingSignedThread(bundle, st.threads);
      await saveIncomingBundleMedia(bundle.media || []);

      if (!isRecord && bundle.thread && bundle.thread.sync) {
        res.thread.sync = bundle.thread.sync;
      }
      if (bundle.thread) {
        if (bundle.thread.listingId) res.thread.listingId = bundle.thread.listingId;
        if (bundle.thread.listingCategory) res.thread.listingCategory = bundle.thread.listingCategory;
        if (bundle.thread.introMeta) res.thread.introMeta = bundle.thread.introMeta;
        if (bundle.thread.isBroadcast) res.thread.isBroadcast = true;
        if (bundle.thread.ownerFp) res.thread.ownerFp = bundle.thread.ownerFp;
      }

      if (res.action === 'merge') {
        st.threads = st.threads.map((t) => (t.id === res.thread.id ? res.thread : t));
      } else {
        st.threads.unshift(res.thread);
      }
      st.activeThreadId = res.thread.id;
      await persistState();
      return { thread: res.thread, action: res.action, addedCount: res.addedCount || 0 };
    }

    async function pruneExpiredLocalMessages(threadId, nowMs = Date.now()) {
      const thread = getThread(threadId);
      if (!thread || !Array.isArray(thread.messages) || thread.messages.length === 0) {
        return { removedCount: 0 };
      }
      const { isMessageExpired } = D();
      let removedCount = 0;
      if (thread.verifiable) {
        // Keep hash-chained nodes intact for verification, only drop local media blobs
        for (const msg of thread.messages) {
          if (!isMessageExpired(msg, thread, nowMs)) continue;
          if (Array.isArray(msg.attachments) && msg.attachments.length > 0 && storage && storage.deleteMedia) {
            for (const att of msg.attachments) {
              try { await storage.deleteMedia(att.id); } catch { /* ignore */ }
            }
          }
        }
        return { removedCount: 0 };
      }
      const kept = [];
      for (const msg of thread.messages) {
        if (isMessageExpired(msg, thread, nowMs)) {
          removedCount += 1;
          if (Array.isArray(msg.attachments) && storage && storage.deleteMedia) {
            for (const att of msg.attachments) {
              try { await storage.deleteMedia(att.id); } catch { /* ignore */ }
            }
          }
        } else {
          kept.push(msg);
        }
      }
      if (removedCount > 0) {
        thread.messages = kept;
        await persistState();
      }
      return { removedCount };
    }

    return {
      getState,
      setState,
      getThread,
      getBlockedContacts,
      isContactBlocked,
      isThreadBlocked,
      persistState,
      resetPubKeyRegistration,
      registerMyPubKey,
      ensureIdentity,
      setIdentityProfile,
      createThread,
      editMessage,
      joinLiveLink,
      blockContact,
      unblockContact,
      renameThread,
      togglePinThread,
      toggleMuteThread,
      deleteThread,
      openOrCreateContact,
      createGroup,
      prepareThreadForCollab,
      setGroupMemberRole,
      removeGroupMember,
      leaveGroup,
      sendMessage,
      pruneExpiredLocalMessages,
      castVote,
      setQuorum,
      deleteMessage,
      toggleStarMessage,
      saveIncomingBundleMedia,
      deliverContactInvite,
      pollIncomingDms,
      syncPushThread,
      syncPullAll,
      flushSyncOutbox,
      getSyncOutboxCount,
    };
  }

  window.ThreadsEngine = {
    createEngine,
  };
})();
