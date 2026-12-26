(() => {
  'use strict';

  // Standalone Broadcast Channels, Discover Publishing, Starter Channels,
  // Emoji Reactions, and Post-Teaser sharing controller.
  let hooks = null;

  function isPublishModalOpen() {
    return Boolean(hooks && hooks.el && hooks.el.publishChannelModal && !hooks.el.publishChannelModal.hidden);
  }

  function closePublishChannelModal() {
    if (hooks && hooks.el && hooks.el.publishChannelModal) {
      hooks.el.publishChannelModal.hidden = true;
    }
  }

  async function shareBroadcastLink(threadArg) {
    if (!hooks) return '';
    const thread = threadArg || hooks.getActiveThread();
    if (!thread || !thread.isBroadcast) return '';
    if (thread.sync && thread.sync.readOnly) return '';
    const relayUrl = hooks.getEffectiveRelayUrl();
    if (!relayUrl) {
      hooks.showToast('Configure a Sync Relay first to share a broadcast link.');
      hooks.openSyncModal();
      return '';
    }
    try {
      await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
      await hooks.persistState();
      await window.ThreadsSync.pushThread(thread);
      const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
      const link = window.ThreadsSync.createLiveActionLink(baseAppUrl, thread, { includeWrite: false });
      if (!link) throw new Error('Could not build broadcast link.');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(link).catch(() => {});
      }
      hooks.showToast('✓ Broadcast subscribe link copied (read-only)');
      hooks.renderActiveThread({ scrollToBottom: false });
      return link;
    } catch (err) {
      hooks.showToast((err && err.message) || 'Could not publish broadcast link.');
      return '';
    }
  }

  async function openBroadcastQrCard(threadArg) {
    if (!hooks || !window.ThreadsQrCard) return;
    const thread = threadArg || hooks.getActiveThread();
    if (!thread || !thread.isBroadcast) return;
    const link = await shareBroadcastLink(thread);
    if (!link) return;
    window.ThreadsQrCard.open({
      modalTitle: 'Channel QR Card',
      badgeText: 'THREADS · BROADCAST CHANNEL',
      title: thread.title,
      subtitle: 'Scan to subscribe (Read-only)',
      payloadUrl: link,
      footerHint: 'End-to-end encrypted · Read-only feed',
      filenameSlug: thread.title,
      caption: 'Print this card or post it online — anyone who scans it subscribes to your read-only Broadcast Channel.',
    });
  }

  async function handleReactMessage(thread, msg, emoji) {
    if (!hooks || !thread || !msg || !emoji) return;
    const { normalizeFp, mergeReactionIntoCounts } = window.ThreadsDomain;
    const ident = await hooks.ensureIdentity().catch(() => null);
    const fp = normalizeFp(ident && ident.fingerprint);
    if (!fp) return;
    if (!thread.myReactions || typeof thread.myReactions !== 'object') thread.myReactions = {};
    const curMine = Array.isArray(thread.myReactions[msg.id]) ? [...thread.myReactions[msg.id]] : [];
    const isReadOnly = Boolean(thread.sync && thread.sync.readOnly);
    if (isReadOnly) {
      if (curMine.includes(emoji)) {
        thread.myReactions[msg.id] = curMine.filter((x) => x !== emoji);
      } else {
        curMine.push(emoji);
        thread.myReactions[msg.id] = curMine;
        try {
          await window.ThreadsSync.sendInboxInquiry(thread, {
            kind: 'reaction',
            targetId: msg.id,
            emoji,
            senderFp: fp,
            senderName: (ident && ident.displayName) || 'Subscriber',
            text: emoji,
            createdAt: Date.now(),
          });
        } catch {
          // keep optimistic local state
        }
      }
      await hooks.persistState();
      hooks.renderActiveThread({ scrollToBottom: false });
      return;
    }
    const merged = mergeReactionIntoCounts(thread.reactionCounts, thread.reactionSenders, {
      msgId: msg.id,
      emoji,
      senderFp: fp,
      toggle: true,
    });
    thread.reactionCounts = merged.reactionCounts;
    thread.reactionSenders = merged.reactionSenders;
    if (merged.active) {
      if (!curMine.includes(emoji)) curMine.push(emoji);
      thread.myReactions[msg.id] = curMine;
    } else {
      thread.myReactions[msg.id] = curMine.filter((x) => x !== emoji);
    }
    await hooks.persistState();
    hooks.renderActiveThread({ scrollToBottom: false });
    if (thread.sync && !thread.sync.readOnly) {
      hooks.syncPushThread(thread);
    }
  }

  async function handleShareBroadcastPost(thread, msg) {
    if (!hooks || !thread || !msg) return '';
    const link = await shareBroadcastLink(thread);
    const teaser = window.ThreadsDomain.buildBroadcastPostShareText({
      channelTitle: thread.title,
      postText: msg.text || '',
      liveLink: link || '',
    });
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(teaser).catch(() => {});
    }
    hooks.showToast('✓ Post teaser & subscribe link copied');
    return teaser;
  }

  async function toggleDiscoverChannel(threadArg) {
    if (!hooks) return;
    const { el } = hooks;
    const thread = threadArg || hooks.getActiveThread();
    if (!thread || !thread.isBroadcast) return;
    if (thread.sync && thread.sync.readOnly) return;
    const relayUrl = hooks.getEffectiveRelayUrl();
    if (!relayUrl) {
      hooks.showToast('Configure a Sync Relay first.');
      hooks.openSyncModal();
      return;
    }
    if (thread.listedInDiscover && thread.listingId && thread.deleteToken) {
      try {
        const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/requests/delete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: thread.listingId, deleteToken: thread.deleteToken }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        thread.listedInDiscover = false;
        await hooks.persistState();
        hooks.renderActiveThread({ scrollToBottom: false });
        hooks.showToast('Removed channel from Discover');
      } catch (err) {
        hooks.showToast((err && err.message) || 'Could not unlist channel');
      }
      return;
    }
    if (el.publishChannelModal) {
      if (el.publishChannelTopic) el.publishChannelTopic.value = thread.channelTopic || 'community';
      if (el.publishChannelDesc) el.publishChannelDesc.value = thread.channelDesc || '';
      el.publishChannelModal.hidden = false;
      requestAnimationFrame(() => el.publishChannelDesc && el.publishChannelDesc.focus());
    }
  }

  async function handlePublishChannelSubmit(e) {
    e.preventDefault();
    if (!hooks) return;
    const { el } = hooks;
    const thread = hooks.getActiveThread();
    if (!thread || !thread.isBroadcast) return;
    const relayUrl = hooks.getEffectiveRelayUrl();
    if (!relayUrl) return;
    const topic = (el.publishChannelTopic && el.publishChannelTopic.value) || 'community';
    const desc = (el.publishChannelDesc && el.publishChannelDesc.value.trim()) || '';
    const submitBtn = document.getElementById('publish-channel-submit-btn');
    if (submitBtn) submitBtn.disabled = true;
    try {
      const ident = await hooks.ensureIdentity();
      await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
      await hooks.persistState();
      await window.ThreadsSync.pushThread(thread);
      const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
      const liveLink = window.ThreadsSync.createLiveActionLink(baseAppUrl, thread, { includeWrite: false });
      const { item, deleteToken } = window.ThreadsDomain.buildDiscoverChannelListing({
        thread,
        liveLink,
        topic,
        description: desc,
        creatorName: (ident && ident.displayName && ident.displayName !== 'Me') ? ident.displayName : 'Community',
        creatorFp: (ident && ident.fingerprint) || '',
        deleteToken: thread.deleteToken || '',
      });
      const pow =
        window.ThreadsCrypto && typeof window.ThreadsCrypto.solveListingPoW === 'function'
          ? await window.ThreadsCrypto.solveListingPoW(item.id, 14)
          : null;
      const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item, deleteToken, ...(pow ? { pow } : {}) }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }
      thread.listedInDiscover = true;
      thread.listingId = item.id;
      thread.deleteToken = deleteToken;
      thread.channelTopic = topic;
      thread.channelDesc = desc;
      await hooks.persistState();
      closePublishChannelModal();
      hooks.renderActiveThread({ scrollToBottom: false });
      hooks.showToast('✓ Channel published to Discover!');
    } catch (err) {
      hooks.showToast((err && err.message) || 'Could not publish channel');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  async function launchStarterBroadcastChannel(wedge) {
    if (!hooks) return;
    const map = {
      learning: {
        title: 'Daily English by Examples',
        color: '#10b981',
        topic: 'learning',
        desc: '1 fresh everyday English example deck per day — free & offline.',
        starter: window.ThreadsMiniApps ? window.ThreadsMiniApps.getFlashcardsAppMarkdown() : 'Day 1: "Sounds like a plan!"',
      },
      community: {
        title: 'Community Updates & Polls',
        color: '#f59e0b',
        topic: 'community',
        desc: 'Official updates, statements & verified community polls.',
        starter: '# Welcome to our Broadcast Channel\n\nFollow here for weekly updates and tap **Poll** in the composer to run verified, bot-free community votes.',
      },
      village: {
        title: 'Village Direct Harvest',
        color: '#0ea5e9',
        topic: 'village',
        desc: 'Real harvest prices direct from local families — zero middlemen.',
        starter: '# Direct Harvest List\n\n- **Extra Virgin Olive Oil** (5L tin) — City ref price / Direct family price\n- **Za\'atar & Sumac** — Fresh seasonal batch\n- Contact a trusted local voucher to order.',
      },
    };
    const cfg = map[wedge] || map.community;
    await hooks.requireNamedIdentity(async () => {
      await hooks.createThread(
        cfg.title,
        cfg.color,
        true,
        {
          id: `starter-${wedge}`,
          name: cfg.title,
          verifiable: true,
          isBroadcast: true,
          starterDraft: cfg.starter,
          starterKind: 'message',
        },
        '',
        { isBroadcast: true }
      );
      const cur = hooks.getActiveThread();
      if (cur) {
        cur.channelTopic = cfg.topic;
        cur.channelDesc = cfg.desc;
        await hooks.persistState();
      }
    });
  }

  async function followChannelFromLiveLink(liveLink) {
    if (!hooks || !liveLink || !hooks.engine) return;
    try {
      const res = await hooks.engine.joinLiveLink(liveLink);
      if (res && res.thread) {
        hooks.renderThreadList();
        hooks.selectThread(res.thread.id);
        hooks.showToast(`✓ Following "${res.thread.title}"`);
      }
    } catch (err) {
      hooks.showToast((err && err.message) || 'Could not follow channel');
    }
  }

  function init(configHooks) {
    hooks = configHooks || null;
    if (!hooks || !hooks.el) return;
    const { el } = hooks;
    if (el.publishChannelCloseBtn) el.publishChannelCloseBtn.addEventListener('click', closePublishChannelModal);
    if (el.publishChannelCancelBtn) el.publishChannelCancelBtn.addEventListener('click', closePublishChannelModal);
    if (el.publishChannelForm) el.publishChannelForm.addEventListener('submit', handlePublishChannelSubmit);
    if (el.publishChannelModal) {
      el.publishChannelModal.addEventListener('click', (e) => {
        if (e.target === el.publishChannelModal) closePublishChannelModal();
      });
    }
  }

  window.ThreadsBroadcast = {
    init,
    shareBroadcastLink,
    openBroadcastQrCard,
    handleReactMessage,
    handleShareBroadcastPost,
    toggleDiscoverChannel,
    closePublishChannelModal,
    isPublishModalOpen,
    launchStarterBroadcastChannel,
    followChannelFromLiveLink,
  };
})();
