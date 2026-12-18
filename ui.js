(() => {
  'use strict';

  const THEME_KEY = 'threads_theme_v1';

  /**
   * Tiny native DOM element builder:
   * h('button', { className: 'btn', type: 'button', onclick: fn }, 'Label')
   */
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props && typeof props === 'object') {
      for (const [k, v] of Object.entries(props)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'className') el.className = v;
        else if (k === 'textContent') el.textContent = v;
        else if (k === 'style' && typeof v === 'string') el.style.cssText = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'dataset' && typeof v === 'object') Object.assign(el.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') {
          el.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (v === true) {
          el.setAttribute(k, '');
        } else {
          el.setAttribute(k, String(v));
        }
      }
    }
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) continue;
      el.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return el;
  }

  function initTheme(onChange) {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {
      saved = null;
    }
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved === 'dark' || saved === 'light' ? saved : prefersDark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    if (typeof onChange === 'function') onChange(theme);
    return theme;
  }

  function toggleTheme(onChange) {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
    if (typeof onChange === 'function') onChange(next);
    return next;
  }

  function createToaster(toastEl) {
    let timer = null;
    return function showToast(msg, durationMs = 2600) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.hidden = false;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        toastEl.hidden = true;
      }, durationMs);
    };
  }

  function formatTime(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  let vouchersCache = null;
  async function loadTrustedVouchers() {
    if (vouchersCache) return vouchersCache;
    try {
      const res = await fetch('./vouchers.json', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        vouchersCache = Array.isArray(data && data.vouchers) ? data.vouchers : [];
        return vouchersCache;
      }
    } catch {
      // ignore offline
    }
    return [];
  }

  async function shareOrCopyUrl({ title, text, url, onCopied }) {
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return 'shared';
      } catch (err) {
        if (err && err.name === 'AbortError') return 'cancelled';
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      if (typeof onCopied === 'function') onCopied();
      return 'copied';
    } catch {
      window.prompt('Copy link:', url);
      return 'prompted';
    }
  }

  function renderMarkdown(container, text) {
    const inlineRe =
      /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<]+)/g;
    function appendInline(parent, str) {
      let last = 0;
      let m;
      inlineRe.lastIndex = 0;
      while ((m = inlineRe.exec(str)) !== null) {
        if (m.index > last) parent.appendChild(document.createTextNode(str.slice(last, m.index)));
        const tok = m[0];
        if (tok.startsWith('**')) {
          const el = document.createElement('strong');
          el.textContent = tok.slice(2, -2);
          parent.appendChild(el);
        } else if (tok.startsWith('*')) {
          const el = document.createElement('em');
          el.textContent = tok.slice(1, -1);
          parent.appendChild(el);
        } else if (tok.startsWith('`')) {
          const el = document.createElement('code');
          el.textContent = tok.slice(1, -1);
          parent.appendChild(el);
        } else if (tok.startsWith('[')) {
          const sep = tok.indexOf('](');
          const a = document.createElement('a');
          a.textContent = tok.slice(1, sep);
          a.href = tok.slice(sep + 2, -1);
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          parent.appendChild(a);
        } else {
          const a = document.createElement('a');
          a.href = tok;
          a.textContent = tok;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          parent.appendChild(a);
        }
        last = inlineRe.lastIndex;
      }
      if (last < str.length) parent.appendChild(document.createTextNode(str.slice(last)));
    }

    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    let listEl = null;
    let listTag = '';
    let prevWasText = false;
    for (const line of lines) {
      const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
      const ulMatch = !hMatch && line.match(/^[-*]\s+(.+)$/);
      const olMatch = !hMatch && !ulMatch && line.match(/^\d+\.\s+(.+)$/);
      if (hMatch) {
        listEl = null;
        listTag = '';
        const hEl = document.createElement('h' + hMatch[1].length);
        appendInline(hEl, hMatch[2]);
        container.appendChild(hEl);
        prevWasText = false;
      } else if (ulMatch || olMatch) {
        const tag = ulMatch ? 'ul' : 'ol';
        if (!listEl || listTag !== tag) {
          listEl = document.createElement(tag);
          listTag = tag;
          container.appendChild(listEl);
        }
        const li = document.createElement('li');
        appendInline(li, (ulMatch || olMatch)[1]);
        listEl.appendChild(li);
        prevWasText = false;
      } else {
        listEl = null;
        listTag = '';
        if (prevWasText) container.appendChild(document.createElement('br'));
        if (line) {
          appendInline(container, line);
          prevWasText = true;
        } else if (prevWasText) {
          prevWasText = true;
        }
      }
    }
  }

  window.ThreadsUI = {
    h,
    renderMarkdown,
    initTheme,
    toggleTheme,
    createToaster,
    formatTime,
    loadTrustedVouchers,
    shareOrCopyUrl,
  };
})();
