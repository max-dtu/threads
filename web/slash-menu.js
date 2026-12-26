(() => {
  'use strict';

  // Composer "/" slash command palette (Notion / Slack style).
  // Renders commands safely with textContent and never uses innerHTML.

  const COMMANDS = [
    { id: 'draw', label: '/draw', icon: '✏️', desc: 'Drawing / Math Whiteboard (arrow, text, grid)' },
    { id: 'flashcards', label: '/flashcards', icon: '⚡', desc: 'Language-by-Examples Flashcards mini-app' },
    { id: 'whiteboard', label: '/whiteboard', icon: '🧩', desc: 'Inline Whiteboard mini-app inside node' },
    { id: 'embed', label: '/embed', icon: '🌐', desc: 'Click-to-load website or video embed' },
    { id: 'app', label: '/app', icon: '⚡', desc: 'Custom sandboxed offline HTML/JS widget' },
    { id: 'table', label: '/table', icon: '▦', desc: 'Markdown table' },
    { id: 'checklist', label: '/checklist', icon: '☑', desc: 'Checkable task list' },
    { id: 'math', label: '/math', icon: '∑', desc: 'TeX equation block ($$ ... $$)' },
    { id: 'poll', label: '/poll', icon: '🗳', desc: 'Signed group vote poll', verifiableOnly: true },
    { id: 'ledger', label: '/ledger', icon: '💰', desc: 'Signed Ledger +/- entry', verifiableOnly: true },
    { id: 'decision', label: '/decision', icon: '✓', desc: 'Signed Agreement / Decision', verifiableOnly: true },
  ];

  let textarea = null;
  let menuEl = null;
  let isVerifiableFn = () => false;
  let onRunCommand = null;

  let activeMatches = [];
  let activeIndex = 0;
  let activeRange = null; // { start, end }
  let open = false;

  function close() {
    open = false;
    activeMatches = [];
    activeIndex = 0;
    activeRange = null;
    if (menuEl) {
      menuEl.hidden = true;
      menuEl.replaceChildren();
    }
  }

  function isOpen() {
    return open;
  }

  function replaceMatchedRange(snippet) {
    if (!textarea || !activeRange) return;
    const val = textarea.value;
    const before = val.slice(0, activeRange.start);
    const after = val.slice(activeRange.end);
    const text = String(snippet || '');
    textarea.value = `${before}${text}${after}`;
    const caret = before.length + text.length;
    textarea.setSelectionRange(caret, caret);
  }

  function executeCommand(cmd) {
    if (!cmd || !textarea) return;
    const range = activeRange;
    const val = textarea.value;
    if (range) {
      textarea.value = `${val.slice(0, range.start)}${val.slice(range.end)}`;
      textarea.setSelectionRange(range.start, range.start);
    }
    const helper = {
      insertAtCursor: (snippet) => {
        const pos = textarea.selectionStart || 0;
        const cur = textarea.value;
        const text = String(snippet || '');
        textarea.value = `${cur.slice(0, pos)}${text}${cur.slice(pos)}`;
        const nextPos = pos + text.length;
        textarea.setSelectionRange(nextPos, nextPos);
      },
      replaceRange: (snippet) => {
        if (!range) return;
        const pos = range.start;
        const cur = textarea.value;
        const text = String(snippet || '');
        textarea.value = `${cur.slice(0, pos)}${text}${cur.slice(pos)}`;
        const nextPos = pos + text.length;
        textarea.setSelectionRange(nextPos, nextPos);
      },
    };
    close();
    if (onRunCommand) onRunCommand(cmd, helper);
  }

  function render() {
    if (!menuEl) return;
    if (!open || activeMatches.length === 0) {
      close();
      return;
    }
    menuEl.replaceChildren();
    activeMatches.forEach((cmd, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = idx === activeIndex ? 'slash-menu-item is-active' : 'slash-menu-item';
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', idx === activeIndex ? 'true' : 'false');

      const icon = document.createElement('span');
      icon.className = 'slash-menu-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = cmd.icon;

      const body = document.createElement('span');
      body.className = 'slash-menu-body';
      const label = document.createElement('span');
      label.className = 'slash-menu-cmd';
      label.textContent = cmd.label;
      const desc = document.createElement('span');
      desc.className = 'slash-menu-desc';
      desc.textContent = cmd.desc;
      body.append(label, desc);

      btn.append(icon, body);
      btn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        executeCommand(cmd);
      });
      menuEl.appendChild(btn);
    });
    menuEl.hidden = false;
  }

  function evaluateTrigger() {
    if (!textarea || !menuEl) return;
    const caret = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : textarea.value.length;
    const before = textarea.value.slice(0, caret);
    const match = before.match(/(^|\s)(\/[a-z0-9-]*)$/i);
    if (!match) {
      close();
      return;
    }
    const token = match[2];
    const query = token.slice(1).toLowerCase();
    const start = caret - token.length;
    const allowVerifiable = Boolean(isVerifiableFn());
    const matches = COMMANDS.filter((cmd) => {
      if (cmd.verifiableOnly && !allowVerifiable) return false;
      if (!query) return true;
      return cmd.id.startsWith(query) || cmd.label.toLowerCase().includes(query) || cmd.desc.toLowerCase().includes(query);
    });
    if (matches.length === 0) {
      close();
      return;
    }
    activeMatches = matches;
    activeRange = { start, end: caret };
    if (activeIndex >= matches.length) activeIndex = 0;
    open = true;
    render();
  }

  function handleKeydown(ev) {
    if (!open || activeMatches.length === 0) return;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      activeIndex = (activeIndex + 1) % activeMatches.length;
      render();
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      activeIndex = (activeIndex - 1 + activeMatches.length) % activeMatches.length;
      render();
    } else if (ev.key === 'Enter' || ev.key === 'Tab') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      executeCommand(activeMatches[activeIndex]);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      close();
    }
  }

  function init(opts = {}) {
    textarea = opts.textarea || null;
    menuEl = opts.menuEl || null;
    isVerifiableFn = typeof opts.isVerifiable === 'function' ? opts.isVerifiable : () => false;
    onRunCommand = typeof opts.onRunCommand === 'function' ? opts.onRunCommand : null;
    if (!textarea || !menuEl) return;

    textarea.addEventListener('keydown', handleKeydown, true);
    textarea.addEventListener('input', evaluateTrigger);
    textarea.addEventListener('keyup', (ev) => {
      if (['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(ev.key)) return;
      evaluateTrigger();
    });
    textarea.addEventListener('click', evaluateTrigger);

    document.addEventListener('click', (ev) => {
      if (!open) return;
      if (ev.target === textarea || menuEl.contains(ev.target)) return;
      close();
    });
  }

  window.ThreadsSlashMenu = {
    init,
    isOpen,
    close,
    COMMANDS,
    _replaceMatchedRange: replaceMatchedRange,
  };
})();
