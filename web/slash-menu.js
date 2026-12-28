(() => {
  'use strict';

  // Reusable "/" slash command palette (Notion / Slack style).
  // Works on both the bottom composer and the desktop right-pane split editor.
  // Renders commands safely with textContent and never uses innerHTML.

  const COMMANDS = [
    { id: 'draw', label: '/draw', icon: '✏️', desc: 'Drawing / Math Whiteboard (arrow, text, grid)' },
    { id: 'insert', label: '/insert', icon: '📎', desc: 'Upload photo or file from computer / phone' },
    { id: 'audio', label: '/audio', icon: '🎤', desc: 'Record a quick offline voice memo inline' },
    { id: 'cloze', label: '/cloze', icon: '🙈', desc: 'Active-recall blank ({{hidden answer}})' },
    { id: 'code', label: '/code', icon: '💻', desc: 'Runnable JavaScript code cell (Jupyter-style)' },
    { id: 'flashcards', label: '/flashcards', icon: '⚡', desc: 'Language-by-Examples Flashcards mini-app' },
    { id: 'whiteboard', label: '/whiteboard', icon: '🧩', desc: 'Inline Whiteboard mini-app inside node' },
    { id: 'embed', label: '/embed', icon: '🌐', desc: 'Click-to-load website or video embed' },
    { id: 'app', label: '/app', icon: '⚡', desc: 'Custom sandboxed offline HTML/JS widget' },
    { id: 'table', label: '/table', icon: '▦', desc: 'Markdown table' },
    { id: 'checklist', label: '/checklist', icon: '☑', desc: 'Checkable task list' },
    { id: 'math', label: '/math', icon: '∑', desc: 'TeX equation block ($$ ... $$)' },
    { id: 'poll', label: '/poll', icon: '🗳', desc: 'Signed group vote poll', verifiableOnly: true },
    { id: 'checkin', label: '/checkin', icon: '📋', desc: 'Attendance check-in poll (exportable CSV)', verifiableOnly: true },
    { id: 'ledger', label: '/ledger', icon: '💰', desc: 'Signed Ledger +/- entry', verifiableOnly: true },
    { id: 'decision', label: '/decision', icon: '✓', desc: 'Signed Agreement / Decision', verifiableOnly: true },
  ];

  function buildDefaultSnippet(cmdId) {
    if (cmdId === 'flashcards' && window.ThreadsMiniApps) {
      return window.ThreadsMiniApps.getFlashcardsAppMarkdown();
    }
    if (cmdId === 'whiteboard' && window.ThreadsMiniApps) {
      return window.ThreadsMiniApps.getWhiteboardAppMarkdown();
    }
    if (cmdId === 'embed') {
      return '```embed\nurl: https://example.com\ntitle: My Embed\nheight: 400\n```';
    }
    if (cmdId === 'app') {
      return '```app\n<!-- title: My Mini-App -->\n<!-- height: 260 -->\n<button id="b">Tap: 0</button>\n<script>let n=0;b.onclick=()=>b.textContent="Tap: "+(++n)</script>\n```';
    }
    if (cmdId === 'table') {
      return '| Column A | Column B |\n| --- | --- |\n| Item 1 | Value 1 |\n| Item 2 | Value 2 |';
    }
    if (cmdId === 'checklist') {
      return '- [ ] First task\n- [ ] Second task';
    }
    if (cmdId === 'math') {
      return '$$\nx = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}\n$$';
    }
    if (cmdId === 'cloze') {
      return '{{hidden answer}}';
    }
    if (cmdId === 'code') {
      return '```js\nconst nums = [2, 4, 6, 8];\nconst sum = nums.reduce((a, b) => a + b, 0);\nconsole.log("Sum:", sum);\nsum / nums.length\n```';
    }
    return '';
  }

  let defaultInstance = null;

  function attach(opts = {}) {
    const textarea = opts.textarea || null;
    const menuEl = opts.menuEl || null;
    const isVerifiableFn = typeof opts.isVerifiable === 'function' ? opts.isVerifiable : () => false;
    const getExtraCommands = typeof opts.getExtraCommands === 'function' ? opts.getExtraCommands : null;
    const onRunCommand = typeof opts.onRunCommand === 'function' ? opts.onRunCommand : null;
    if (!textarea || !menuEl) {
      return { isOpen: () => false, close: () => {}, destroy: () => {} };
    }

    let activeMatches = [];
    let activeIndex = 0;
    let activeRange = null;
    let open = false;
    let destroyed = false;

    function close() {
      open = false;
      activeMatches = [];
      activeIndex = 0;
      activeRange = null;
      menuEl.hidden = true;
      menuEl.replaceChildren();
    }

    function isOpen() {
      return open;
    }

    function executeCommand(cmd) {
      if (!cmd || destroyed) return;
      const range = activeRange;
      const val = textarea.value;
      if (range) {
        textarea.value = `${val.slice(0, range.start)}${val.slice(range.end)}`;
        textarea.setSelectionRange(range.start, range.start);
      }
      const helper = {
        insertAtCursor: (snippet) => {
          const pos = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : textarea.value.length;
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
        });
        btn.addEventListener('click', (ev) => {
          ev.preventDefault();
          executeCommand(cmd);
        });
        menuEl.appendChild(btn);
      });
      menuEl.hidden = false;
    }

    function evaluateTrigger() {
      if (destroyed) return;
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
      const extra = getExtraCommands ? (getExtraCommands() || []) : [];
      const allCommands = extra.length > 0 ? [...extra, ...COMMANDS] : COMMANDS;
      const matches = allCommands.filter((cmd) => {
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

    function handleKeyup(ev) {
      if (['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(ev.key)) return;
      evaluateTrigger();
    }

    function handleDocClick(ev) {
      if (!open) return;
      if (ev.target === textarea || menuEl.contains(ev.target)) return;
      close();
    }

    textarea.addEventListener('keydown', handleKeydown, true);
    textarea.addEventListener('input', evaluateTrigger);
    textarea.addEventListener('keyup', handleKeyup);
    textarea.addEventListener('click', evaluateTrigger);
    document.addEventListener('click', handleDocClick);

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      close();
      textarea.removeEventListener('keydown', handleKeydown, true);
      textarea.removeEventListener('input', evaluateTrigger);
      textarea.removeEventListener('keyup', handleKeyup);
      textarea.removeEventListener('click', evaluateTrigger);
      document.removeEventListener('click', handleDocClick);
    }

    return { isOpen, close, destroy };
  }

  function init(opts = {}) {
    if (defaultInstance) defaultInstance.destroy();
    defaultInstance = attach(opts);
    return defaultInstance;
  }

  window.ThreadsSlashMenu = {
    init,
    attach,
    buildDefaultSnippet,
    isOpen: () => Boolean(defaultInstance && defaultInstance.isOpen()),
    close: () => { if (defaultInstance) defaultInstance.close(); },
    COMMANDS,
  };
})();
