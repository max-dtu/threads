(() => {
  'use strict';

  // In-app Discover Channels directory (powers Wedges A, B & C).
  // Fetches live public Broadcast Channel listings from /board/requests
  // (category === 'channel') and renders them safely with textContent.

  let hooks = null;
  let modal = null;
  let closeBtn = null;
  let refreshBtn = null;
  let topicPillsEl = null;
  let listEl = null;
  let activeTopic = 'all';
  let loadedChannels = [];

  function extractChannelIdFromLiveLink(rawLink) {
    const m = String(rawLink || '').match(/[#&]live=([^&]+)/);
    if (!m) return '';
    try {
      const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '==='.slice((b64.length + 3) % 4);
      const obj = JSON.parse(atob(padded));
      return obj && obj.c ? String(obj.c).toLowerCase() : '';
    } catch {
      return '';
    }
  }

  function getTopicLabel(topicId) {
    const list = (window.ThreadsDomain && window.ThreadsDomain.CHANNEL_TOPICS) || [];
    const hit = list.find((t) => t.id === topicId);
    return hit ? hit.label : 'Channel';
  }

  function renderTopics() {
    if (!topicPillsEl) return;
    topicPillsEl.replaceChildren();
    const list = [
      { id: 'all', label: 'All' },
      ...((window.ThreadsDomain && window.ThreadsDomain.CHANNEL_TOPICS) || []),
    ];
    for (const topic of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = topic.id === activeTopic ? 'btn btn-ghost small-btn discover-topic-btn is-active' : 'btn btn-ghost small-btn discover-topic-btn';
      btn.setAttribute('aria-pressed', topic.id === activeTopic ? 'true' : 'false');
      btn.textContent = topic.label;
      btn.addEventListener('click', () => {
        activeTopic = topic.id;
        renderTopics();
        renderList();
      });
      topicPillsEl.appendChild(btn);
    }
  }

  function renderList() {
    if (!listEl) return;
    listEl.replaceChildren();
    const subscribed = new Set(
      (hooks && hooks.getSubscribedChannelIds ? hooks.getSubscribedChannelIds() : []).map((id) =>
        String(id || '').toLowerCase()
      )
    );
    const items = loadedChannels.filter((item) => {
      if (activeTopic === 'all') return true;
      return (item.channelTopic || 'other') === activeTopic;
    });
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'discover-empty';
      empty.textContent = 'No public channels in this topic yet. Start one below to invite your community!';
      listEl.appendChild(empty);
      return;
    }
    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'discover-channel-card';

      const info = document.createElement('div');
      info.className = 'discover-channel-info';

      const head = document.createElement('div');
      head.className = 'discover-channel-head';
      const title = document.createElement('strong');
      title.textContent = (item.en && item.en.title) || 'Broadcast Channel';
      const badge = document.createElement('span');
      badge.className = 'discover-topic-badge';
      badge.textContent = getTopicLabel(item.channelTopic);
      head.append(title, badge);

      const desc = document.createElement('p');
      desc.className = 'discover-channel-desc';
      desc.textContent = (item.en && item.en.summary) || '';

      const meta = document.createElement('span');
      meta.className = 'discover-channel-meta';
      meta.textContent = `By ${item.creatorName || (item.en && item.en.location) || 'Community'}`;

      info.append(head, desc, meta);

      const cid = extractChannelIdFromLiveLink(item.liveLink);
      const isFollowing = Boolean(cid && subscribed.has(cid));
      const followBtn = document.createElement('button');
      followBtn.type = 'button';
      followBtn.className = isFollowing ? 'btn btn-ghost small-btn' : 'btn btn-primary small-btn';
      followBtn.textContent = isFollowing ? 'Following ✓' : 'Follow';
      followBtn.addEventListener('click', () => {
        close();
        if (hooks && hooks.onFollowChannel) hooks.onFollowChannel(item.liveLink);
      });

      card.append(info, followBtn);
      listEl.appendChild(card);
    }
  }

  async function refresh() {
    if (!listEl) return;
    const loading = document.createElement('div');
    loading.className = 'discover-empty';
    loading.textContent = 'Loading channels…';
    listEl.replaceChildren(loading);
    const relayUrl = hooks && hooks.getRelayUrl ? String(hooks.getRelayUrl() || '').replace(/\/+$/, '') : '';
    if (!relayUrl) {
      loadedChannels = [];
      renderList();
      return;
    }
    try {
      const res = await fetch(`${relayUrl}/board/requests`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const raw = Array.isArray(data.items) ? data.items : [];
      loadedChannels = raw.filter((item) => item && item.category === 'channel' && item.liveLink);
    } catch {
      loadedChannels = [];
    }
    renderList();
  }

  function open() {
    if (!modal) return;
    activeTopic = 'all';
    renderTopics();
    modal.hidden = false;
    refresh();
  }

  function close() {
    if (modal) modal.hidden = true;
  }

  function isOpen() {
    return Boolean(modal && !modal.hidden);
  }

  function init(nextHooks) {
    hooks = nextHooks || {};
    modal = document.getElementById('discover-modal');
    if (!modal) return;
    closeBtn = document.getElementById('discover-close-btn');
    refreshBtn = document.getElementById('discover-refresh-btn');
    topicPillsEl = document.getElementById('discover-topic-pills');
    listEl = document.getElementById('discover-channel-list');

    if (closeBtn) closeBtn.addEventListener('click', close);
    if (refreshBtn) refreshBtn.addEventListener('click', refresh);
    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) close();
    });

    const starterBtns = Array.from(modal.querySelectorAll('.discover-starter-btn[data-wedge]'));
    for (const btn of starterBtns) {
      btn.addEventListener('click', () => {
        const wedge = btn.dataset.wedge;
        close();
        if (hooks && hooks.onLaunchStarterChannel) hooks.onLaunchStarterChannel(wedge);
      });
    }
  }

  window.ThreadsDiscover = {
    init,
    open,
    close,
    isOpen,
    refresh,
    extractChannelIdFromLiveLink,
  };
})();
