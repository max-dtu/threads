(() => {
  'use strict';

  const STORAGE_KEY = 'threads_app_v1';
  const THEME_KEY = 'threads_theme_v1';

  const COLORS = [
    '#10b981', // emerald
    '#0ea5e9', // sky
    '#6366f1', // indigo
    '#8b5cf6', // violet
    '#ec4899', // pink
    '#f59e0b', // amber
    '#ef4444', // rose/red
    '#64748b', // slate
  ];

  const URL_REGEX = /(https?:\/\/[^\s<]+)/g;

  // ---------- State ----------
  let state = loadState();
  let searchQuery = '';
  let editingMessageId = null;
  let modalMode = 'create'; // 'create' | 'rename'
  let modalSelectedColor = COLORS[0];
  let toastTimer = null;

  // ---------- DOM Elements ----------
  const el = {
    app: document.getElementById('app'),
    themeToggle: document.getElementById('theme-toggle'),
    dataMenuBtn: document.getElementById('data-menu-btn'),
    dataMenu: document.getElementById('data-menu'),
    newThreadBtn: document.getElementById('new-thread-btn'),
    emptyNewThreadBtn: document.getElementById('empty-new-thread-btn'),
    threadSearch: document.getElementById('thread-search'),
    threadList: document.getElementById('thread-list'),

    emptyState: document.getElementById('empty-state'),
    threadView: document.getElementById('thread-view'),
    backBtn: document.getElementById('back-btn'),
    chatAvatar: document.getElementById('chat-avatar'),
    chatTitle: document.getElementById('chat-title'),
    chatSubtitle: document.getElementById('chat-subtitle'),
    pinThreadBtn: document.getElementById('pin-thread-btn'),
    threadMenuBtn: document.getElementById('thread-menu-btn'),
    threadMenu: document.getElementById('thread-menu'),

    messagesContainer: document.getElementById('messages-container'),
    messagesList: document.getElementById('messages-list'),

    editingBanner: document.getElementById('editing-banner'),
    editingPreview: document.getElementById('editing-preview'),
    cancelEditBtn: document.getElementById('cancel-edit-btn'),
    composerForm: document.getElementById('composer-form'),
    messageInput: document.getElementById('message-input'),
    sendBtn: document.getElementById('send-btn'),

    modalBackdrop: document.getElementById('thread-modal'),
    modalTitle: document.getElementById('modal-title'),
    modalCloseBtn: document.getElementById('modal-close-btn'),
    modalCancelBtn: document.getElementById('modal-cancel-btn'),
    modalSubmitBtn: document.getElementById('modal-submit-btn'),
    modalForm: document.getElementById('thread-modal-form'),
    threadNameInput: document.getElementById('thread-name-input'),
    colorSwatches: document.getElementById('color-swatches'),

    importFileInput: document.getElementById('import-file-input'),
    toast: document.getElementById('toast'),
  };

  // ---------- Storage ----------
  function defaultState() {
    return {
      version: 1,
      activeThreadId: null,
      threads: [],
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.threads)) return defaultState();
      return {
        version: 1,
        activeThreadId: parsed.activeThreadId || null,
        threads: parsed.threads,
      };
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast('Could not save to local storage (storage full or restricted).');
    }
  }

  function createId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  // ---------- Theme ----------
  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {
      saved = null;
    }
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved || (prefersDark ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
  }

  // ---------- Formatting Helpers ----------
  function getInitials(title) {
    const cleaned = (title || '').trim();
    if (!cleaned) return '#';
    const words = cleaned.split(/\s+/);
    if (words.length >= 2) {
      return (words[0][0] + words[1][0]).toUpperCase();
    }
    return cleaned.slice(0, 2).toUpperCase();
  }

  function isSameDay(a, b) {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  function formatTime(ts) {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function formatDateLabel(ts) {
    const date = new Date(ts);
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);

    if (isSameDay(date, now)) return 'Today';
    if (isSameDay(date, yesterday)) return 'Yesterday';

    const opts = { weekday: 'short', month: 'short', day: 'numeric' };
    if (date.getFullYear() !== now.getFullYear()) {
      opts.year = 'numeric';
    }
    return date.toLocaleDateString([], opts);
  }

  function formatListTime(ts) {
    if (!ts) return '';
    const date = new Date(ts);
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);

    if (isSameDay(date, now)) return formatTime(ts);
    if (isSameDay(date, yesterday)) return 'Yesterday';

    const opts = { month: 'short', day: 'numeric' };
    if (date.getFullYear() !== now.getFullYear()) {
      opts.year = '2-digit';
    }
    return date.toLocaleDateString([], opts);
  }

  function renderTextWithLinks(container, text) {
    const parts = text.split(URL_REGEX);
    for (const part of parts) {
      if (!part) continue;
      if (/^https?:\/\//.test(part)) {
        const a = document.createElement('a');
        a.href = part;
        a.textContent = part;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        container.appendChild(a);
      } else {
        container.appendChild(document.createTextNode(part));
      }
    }
  }

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2400);
  }

  // ---------- Queries ----------
  function getActiveThread() {
    if (!state.activeThreadId) return null;
    return state.threads.find((t) => t.id === state.activeThreadId) || null;
  }

  function getSortedFilteredThreads() {
    const q = searchQuery.trim().toLowerCase();
    const filtered = state.threads.filter((thread) => {
      if (!q) return true;
      if (thread.title.toLowerCase().includes(q)) return true;
      return thread.messages.some((m) => m.text.toLowerCase().includes(q));
    });

    return filtered.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      return (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt);
    });
  }

  // ---------- Rendering ----------
  function render() {
    renderThreadList();
    renderActiveThread();
  }

  function renderThreadList() {
    const threads = getSortedFilteredThreads();
    el.threadList.innerHTML = '';

    if (threads.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'thread-list-empty';
      empty.textContent = searchQuery.trim()
        ? 'No matching threads or messages.'
        : 'No threads yet. Tap + to start one.';
      el.threadList.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const thread of threads) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'thread-item';
      btn.setAttribute('role', 'option');
      const isSelected = thread.id === state.activeThreadId;
      btn.setAttribute('aria-selected', String(isSelected));
      if (isSelected) btn.classList.add('is-selected');

      const avatar = document.createElement('div');
      avatar.className = 'avatar';
      avatar.style.backgroundColor = thread.color || COLORS[0];
      avatar.textContent = getInitials(thread.title);

      const body = document.createElement('div');
      body.className = 'thread-item-body';

      const top = document.createElement('div');
      top.className = 'thread-item-top';

      const title = document.createElement('span');
      title.className = 'thread-item-title';
      title.textContent = thread.title;

      const lastMsg = thread.messages[thread.messages.length - 1];
      const time = document.createElement('span');
      time.className = 'thread-item-time';
      time.textContent = formatListTime(lastMsg ? lastMsg.createdAt : thread.createdAt);

      top.append(title, time);

      const bottom = document.createElement('div');
      bottom.className = 'thread-item-bottom';

      const preview = document.createElement('span');
      preview.className = 'thread-item-preview';
      preview.textContent = lastMsg ? lastMsg.text.replace(/\s+/g, ' ') : 'No messages yet';

      bottom.appendChild(preview);

      if (thread.pinned) {
        const pin = document.createElement('span');
        pin.className = 'pin-indicator';
        pin.title = 'Pinned';
        pin.innerHTML =
          '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 3a1 1 0 0 1 .117 1.993L16 5h-1v4.76l1.78.9A3 3 0 0 1 18.44 13.34V16a1 1 0 0 1-1 1h-4.4v4a1 1 0 0 1-2 0v-4H6.6a1 1 0 0 1-1-1v-2.66a3 3 0 0 1 1.66-2.68L9 9.76V5H8a1 1 0 0 1 0-2h8z"/></svg>';
        bottom.appendChild(pin);
      }

      body.append(top, bottom);
      btn.append(avatar, body);

      btn.addEventListener('click', () => selectThread(thread.id));
      fragment.appendChild(btn);
    }

    el.threadList.appendChild(fragment);
  }

  function renderActiveThread({ scrollToBottom = false } = {}) {
    const thread = getActiveThread();

    if (!thread) {
      el.emptyState.hidden = false;
      el.threadView.hidden = true;
      el.app.setAttribute('data-view', 'list');
      return;
    }

    el.emptyState.hidden = true;
    el.threadView.hidden = false;

    el.chatAvatar.style.backgroundColor = thread.color || COLORS[0];
    el.chatAvatar.textContent = getInitials(thread.title);
    el.chatTitle.textContent = thread.title;

    const count = thread.messages.length;
    el.chatSubtitle.textContent =
      count === 0 ? 'Empty thread' : `${count} ${count === 1 ? 'message' : 'messages'}`;

    el.pinThreadBtn.classList.toggle('is-active', Boolean(thread.pinned));
    el.pinThreadBtn.title = thread.pinned ? 'Unpin thread' : 'Pin thread';
    el.pinThreadBtn.setAttribute('aria-label', thread.pinned ? 'Unpin thread' : 'Pin thread');

    renderMessages(thread, { scrollToBottom });
  }

  function renderMessages(thread, { scrollToBottom = false } = {}) {
    el.messagesList.innerHTML = '';

    if (thread.messages.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'messages-empty';
      const strong = document.createElement('strong');
      strong.textContent = `Start "${thread.title}"`;
      const p = document.createElement('span');
      p.textContent = 'Send a message below. Everything you write stays privately on this device.';
      empty.append(strong, p);
      el.messagesList.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    let lastDateKey = null;
    let prevTs = 0;

    for (const msg of thread.messages) {
      const dateObj = new Date(msg.createdAt);
      const dateKey = `${dateObj.getFullYear()}-${dateObj.getMonth()}-${dateObj.getDate()}`;

      if (dateKey !== lastDateKey) {
        const divider = document.createElement('div');
        divider.className = 'date-divider';
        const pill = document.createElement('span');
        pill.textContent = formatDateLabel(msg.createdAt);
        divider.appendChild(pill);
        fragment.appendChild(divider);
        lastDateKey = dateKey;
        prevTs = 0;
      }

      const isGrouped = prevTs > 0 && msg.createdAt - prevTs < 3 * 60 * 1000;
      prevTs = msg.createdAt;

      const row = document.createElement('div');
      row.className = 'message-row';
      if (isGrouped) row.classList.add('is-grouped');
      row.dataset.messageId = msg.id;

      // Subtle hover actions
      const actions = document.createElement('div');
      actions.className = 'message-actions';

      const copyBtn = createActionBtn(
        'Copy message',
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
        () => copyMessage(msg.text)
      );

      const editBtn = createActionBtn(
        'Edit message',
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>',
        () => startEditMessage(msg)
      );

      const delBtn = createActionBtn(
        'Delete message',
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>',
        () => deleteMessage(msg.id),
        true
      );

      actions.append(copyBtn, editBtn, delBtn);

      // Bubble
      const bubble = document.createElement('div');
      bubble.className = 'message-bubble';

      const textEl = document.createElement('div');
      textEl.className = 'message-text';
      renderTextWithLinks(textEl, msg.text);

      const meta = document.createElement('div');
      meta.className = 'message-meta';
      if (msg.editedAt) {
        const edited = document.createElement('span');
        edited.textContent = 'edited';
        meta.appendChild(edited);
      }
      const timeEl = document.createElement('span');
      timeEl.textContent = formatTime(msg.createdAt);
      meta.appendChild(timeEl);

      bubble.append(textEl, meta);
      row.append(actions, bubble);
      fragment.appendChild(row);
    }

    el.messagesList.appendChild(fragment);

    if (scrollToBottom) {
      requestAnimationFrame(() => {
        el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
      });
    }
  }

  function createActionBtn(label, svgMarkup, onClick, isDanger = false) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `msg-action-btn${isDanger ? ' danger' : ''}`;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.innerHTML = svgMarkup;
    btn.addEventListener('click', onClick);
    return btn;
  }

  // ---------- Thread Actions ----------
  function selectThread(threadId) {
    cancelEdit();
    state.activeThreadId = threadId;
    saveState();
    el.app.setAttribute('data-view', 'chat');
    renderThreadList();
    renderActiveThread({ scrollToBottom: true });
    if (window.innerWidth > 768) {
      el.messageInput.focus();
    }
  }

  function createThread(title, color) {
    const now = Date.now();
    const thread = {
      id: createId(),
      title: title.trim(),
      color: color || COLORS[0],
      pinned: false,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    state.threads.unshift(thread);
    state.activeThreadId = thread.id;
    saveState();
    el.app.setAttribute('data-view', 'chat');
    renderThreadList();
    renderActiveThread({ scrollToBottom: true });
    el.messageInput.focus();
  }

  function renameActiveThread(newTitle, newColor) {
    const thread = getActiveThread();
    if (!thread) return;
    thread.title = newTitle.trim();
    thread.color = newColor || thread.color;
    saveState();
    render();
    showToast('Thread updated');
  }

  function togglePinActiveThread() {
    const thread = getActiveThread();
    if (!thread) return;
    thread.pinned = !thread.pinned;
    saveState();
    render();
    showToast(thread.pinned ? 'Thread pinned' : 'Thread unpinned');
  }

  function deleteActiveThread() {
    const thread = getActiveThread();
    if (!thread) return;
    const confirmed = window.confirm(
      `Delete "${thread.title}" and its ${thread.messages.length} message(s)? This cannot be undone.`
    );
    if (!confirmed) return;

    state.threads = state.threads.filter((t) => t.id !== thread.id);
    const next = getSortedFilteredThreads()[0];
    state.activeThreadId = next ? next.id : null;
    cancelEdit();
    saveState();
    render();
    showToast('Thread deleted');
  }

  function exportActiveThreadMarkdown() {
    const thread = getActiveThread();
    if (!thread) return;
    const lines = [`# ${thread.title}`, ''];
    for (const msg of thread.messages) {
      const stamp = new Date(msg.createdAt).toLocaleString();
      lines.push(`**${stamp}**${msg.editedAt ? ' *(edited)*' : ''}`);
      lines.push(msg.text);
      lines.push('');
    }
    const slug = thread.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'thread';
    downloadFile(`${slug}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
    showToast('Exported as Markdown');
  }

  // ---------- Message Actions ----------
  function handleComposerSubmit(e) {
    e.preventDefault();
    const thread = getActiveThread();
    if (!thread) return;

    const text = el.messageInput.value.trim();
    if (!text) return;

    if (editingMessageId) {
      const msg = thread.messages.find((m) => m.id === editingMessageId);
      if (msg) {
        msg.text = text;
        msg.editedAt = Date.now();
        saveState();
        cancelEdit();
        renderThreadList();
        renderActiveThread({ scrollToBottom: false });
        showToast('Message updated');
      }
      return;
    }

    const now = Date.now();
    thread.messages.push({
      id: createId(),
      text,
      createdAt: now,
    });
    thread.updatedAt = now;
    saveState();

    el.messageInput.value = '';
    resizeComposer();
    updateSendButton();
    renderThreadList();
    renderActiveThread({ scrollToBottom: true });
    el.messageInput.focus();
  }

  function startEditMessage(msg) {
    editingMessageId = msg.id;
    el.editingBanner.hidden = false;
    el.editingPreview.textContent = msg.text.replace(/\s+/g, ' ');
    el.messageInput.value = msg.text;
    resizeComposer();
    updateSendButton();
    el.messageInput.focus();
    el.messageInput.setSelectionRange(msg.text.length, msg.text.length);
  }

  function cancelEdit() {
    if (!editingMessageId) return;
    editingMessageId = null;
    el.editingBanner.hidden = true;
    el.editingPreview.textContent = '';
    el.messageInput.value = '';
    resizeComposer();
    updateSendButton();
  }

  function deleteMessage(messageId) {
    const thread = getActiveThread();
    if (!thread) return;
    if (editingMessageId === messageId) cancelEdit();
    thread.messages = thread.messages.filter((m) => m.id !== messageId);
    const last = thread.messages[thread.messages.length - 1];
    thread.updatedAt = last ? last.createdAt : thread.createdAt;
    saveState();
    renderThreadList();
    renderActiveThread({ scrollToBottom: false });
    showToast('Message deleted');
  }

  async function copyMessage(text) {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied to clipboard');
    } catch {
      showToast('Could not copy text');
    }
  }

  function resizeComposer() {
    el.messageInput.style.height = 'auto';
    el.messageInput.style.height = `${Math.min(el.messageInput.scrollHeight, 150)}px`;
  }

  function updateSendButton() {
    el.sendBtn.disabled = el.messageInput.value.trim().length === 0;
  }

  // ---------- Backup / Privacy Data Controls ----------
  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportAllData() {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'Threads',
      version: 1,
      threads: state.threads,
    };
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadFile(
      `threads-backup-${dateStamp}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    showToast('Local backup exported');
  }

  function importAllData(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.threads)) {
          throw new Error('Invalid format');
        }
        const sanitized = parsed.threads
          .filter((t) => t && typeof t.title === 'string' && Array.isArray(t.messages))
          .map((t) => ({
            id: typeof t.id === 'string' ? t.id : createId(),
            title: t.title.slice(0, 60),
            color: typeof t.color === 'string' ? t.color : COLORS[0],
            pinned: Boolean(t.pinned),
            createdAt: Number(t.createdAt) || Date.now(),
            updatedAt: Number(t.updatedAt) || Date.now(),
            messages: t.messages
              .filter((m) => m && typeof m.text === 'string')
              .map((m) => ({
                id: typeof m.id === 'string' ? m.id : createId(),
                text: m.text,
                createdAt: Number(m.createdAt) || Date.now(),
                ...(m.editedAt ? { editedAt: Number(m.editedAt) } : {}),
              })),
          }));

        if (state.threads.length > 0) {
          const replace = window.confirm(
            `Import ${sanitized.length} thread(s)? This will replace your current local threads.`
          );
          if (!replace) return;
        }

        state.threads = sanitized;
        state.activeThreadId = sanitized[0] ? sanitized[0].id : null;
        cancelEdit();
        saveState();
        render();
        showToast(`Imported ${sanitized.length} thread(s)`);
      } catch {
        showToast('Invalid backup file');
      }
    };
    reader.readAsText(file);
  }

  function clearAllData() {
    if (state.threads.length === 0) {
      showToast('Already empty');
      return;
    }
    const confirmed = window.confirm(
      'Erase ALL threads and messages stored in this browser? This cannot be undone.'
    );
    if (!confirmed) return;
    state = defaultState();
    cancelEdit();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    render();
    showToast('All local data erased');
  }

  // ---------- Modal ----------
  function renderColorSwatches() {
    el.colorSwatches.innerHTML = '';
    for (const color of COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch';
      btn.style.backgroundColor = color;
      btn.setAttribute('role', 'radio');
      const selected = color === modalSelectedColor;
      btn.setAttribute('aria-checked', String(selected));
      btn.setAttribute('aria-label', `Color ${color}`);
      if (selected) btn.classList.add('is-selected');
      btn.addEventListener('click', () => {
        modalSelectedColor = color;
        renderColorSwatches();
      });
      el.colorSwatches.appendChild(btn);
    }
  }

  function openModal(mode) {
    closeDropdowns();
    modalMode = mode;
    if (mode === 'rename') {
      const thread = getActiveThread();
      if (!thread) return;
      el.modalTitle.textContent = 'Rename thread';
      el.modalSubmitBtn.textContent = 'Save';
      el.threadNameInput.value = thread.title;
      modalSelectedColor = thread.color || COLORS[0];
    } else {
      el.modalTitle.textContent = 'New thread';
      el.modalSubmitBtn.textContent = 'Create';
      el.threadNameInput.value = '';
      modalSelectedColor = COLORS[state.threads.length % COLORS.length];
    }
    renderColorSwatches();
    el.modalBackdrop.hidden = false;
    requestAnimationFrame(() => {
      el.threadNameInput.focus();
      el.threadNameInput.select();
    });
  }

  function closeModal() {
    el.modalBackdrop.hidden = true;
  }

  function handleModalSubmit(e) {
    e.preventDefault();
    const name = el.threadNameInput.value.trim();
    if (!name) return;

    if (modalMode === 'rename') {
      renameActiveThread(name, modalSelectedColor);
    } else {
      createThread(name, modalSelectedColor);
    }
    closeModal();
  }

  // ---------- Dropdowns ----------
  function closeDropdowns() {
    el.dataMenu.hidden = true;
    el.dataMenuBtn.setAttribute('aria-expanded', 'false');
    el.threadMenu.hidden = true;
    el.threadMenuBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleDropdown(menu, btn) {
    const isHidden = menu.hidden;
    closeDropdowns();
    if (isHidden) {
      menu.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
    }
  }

  // ---------- Events ----------
  function bindEvents() {
    el.themeToggle.addEventListener('click', toggleTheme);

    el.newThreadBtn.addEventListener('click', () => openModal('create'));
    el.emptyNewThreadBtn.addEventListener('click', () => openModal('create'));

    el.threadSearch.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderThreadList();
    });

    el.backBtn.addEventListener('click', () => {
      el.app.setAttribute('data-view', 'list');
    });

    el.pinThreadBtn.addEventListener('click', togglePinActiveThread);

    // Dropdown toggles
    el.dataMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleDropdown(el.dataMenu, el.dataMenuBtn);
    });

    el.threadMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleDropdown(el.threadMenu, el.threadMenuBtn);
    });

    el.dataMenu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-action]');
      if (!item) return;
      closeDropdowns();
      const action = item.dataset.action;
      if (action === 'export-all') exportAllData();
      if (action === 'import-all') el.importFileInput.click();
      if (action === 'clear-all') clearAllData();
    });

    el.threadMenu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-action]');
      if (!item) return;
      closeDropdowns();
      const action = item.dataset.action;
      if (action === 'rename-thread') openModal('rename');
      if (action === 'export-thread') exportActiveThreadMarkdown();
      if (action === 'delete-thread') deleteActiveThread();
    });

    el.importFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      importAllData(file);
      e.target.value = '';
    });

    // Composer
    el.composerForm.addEventListener('submit', handleComposerSubmit);
    el.cancelEditBtn.addEventListener('click', cancelEdit);

    el.messageInput.addEventListener('input', () => {
      resizeComposer();
      updateSendButton();
    });

    el.messageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!el.sendBtn.disabled) {
          el.composerForm.requestSubmit();
        }
      }
    });

    // Modal
    el.modalForm.addEventListener('submit', handleModalSubmit);
    el.modalCloseBtn.addEventListener('click', closeModal);
    el.modalCancelBtn.addEventListener('click', closeModal);
    el.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === el.modalBackdrop) closeModal();
    });

    // Global clicks & keyboard shortcuts
    document.addEventListener('click', closeDropdowns);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!el.modalBackdrop.hidden) {
          closeModal();
        } else if (!el.dataMenu.hidden || !el.threadMenu.hidden) {
          closeDropdowns();
        } else if (editingMessageId) {
          cancelEdit();
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        el.threadSearch.focus();
        el.threadSearch.select();
      }
    });
  }

  // ---------- Init ----------
  initTheme();
  bindEvents();
  render();
  if (state.activeThreadId && getActiveThread()) {
    el.app.setAttribute('data-view', 'chat');
    renderActiveThread({ scrollToBottom: true });
  }
})();
