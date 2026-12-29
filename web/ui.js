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
    return function showToast(msg, durationMsOrOpts = 2600) {
      if (!toastEl) return;
      if (timer) clearTimeout(timer);
      let durationMs = 2600;
      const opts = durationMsOrOpts && typeof durationMsOrOpts === 'object' ? durationMsOrOpts : null;
      if (opts && opts.actionLabel && typeof opts.onAction === 'function') {
        durationMs = Number(opts.durationMs) > 0 ? Number(opts.durationMs) : 6000;
        const msgEl = document.createElement('span');
        msgEl.className = 'toast-msg';
        msgEl.textContent = msg;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'toast-action-btn';
        btn.textContent = String(opts.actionLabel);
        btn.addEventListener('click', () => {
          if (timer) clearTimeout(timer);
          toastEl.hidden = true;
          toastEl.classList.remove('has-action');
          opts.onAction();
        });
        toastEl.replaceChildren(msgEl, btn);
        toastEl.classList.add('has-action');
      } else {
        if (typeof durationMsOrOpts === 'number' && durationMsOrOpts > 0) {
          durationMs = durationMsOrOpts;
        }
        toastEl.classList.remove('has-action');
        toastEl.textContent = msg;
      }
      toastEl.hidden = false;
      timer = setTimeout(() => {
        toastEl.hidden = true;
        toastEl.classList.remove('has-action');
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

  function renderMarkdown(container, text, options = {}) {
    if (typeof window !== "undefined" && window.ThreadsNodeLangRenderer && window.ThreadsNodeLangRenderer.render) {
      return window.ThreadsNodeLangRenderer.render(container, text, options);
    }
    if (container) container.textContent = String(text || "");
  }

  function exportLedgerCsv(title, messages) {
    const esc = (v) => '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['Index', 'Date', 'Direction', 'Amount', 'Currency', 'Ref', 'Author', 'Fingerprint', 'Note']];
    for (const m of messages || []) {
      if (!m || m.kind !== 'ledger' || !m.ledger) continue;
      rows.push([
        m.index || '',
        m.createdAt ? new Date(m.createdAt).toISOString() : '',
        m.ledger.direction === 'out' ? 'OUT' : 'IN',
        Number(m.ledger.amount || 0).toFixed(2),
        String(m.ledger.currency || 'USD').toUpperCase(),
        m.ledger.ref || '',
        (m.author && m.author.name) || '',
        (m.author && m.author.fingerprint) || '',
        String(m.text || '').replace(/\r?\n/g, ' '),
      ]);
    }
    const csv = rows.map((r) => r.map(esc).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = (String(title || 'ledger').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ledger') + '-ledger.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function initArabicTranslateTip() {
    const tip = document.getElementById('ar-translate-tip');
    const tipText = document.getElementById('ar-translate-tip-text');
    const tipClose = document.getElementById('ar-translate-tip-close');
    if (!tip || !tipText) return;
    const DISMISS_KEY = 'threads_ar_translate_tip_dismissed_v1';
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      dismissed = false;
    }
    if (dismissed) return;
    const langParam = (new URLSearchParams(window.location.search).get('lang') || '').toLowerCase();
    const browserLangs = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ''];
    const isArabic = langParam === 'ar' || browserLangs.some((l) => String(l || '').toLowerCase().startsWith('ar'));
    if (!isArabic) return;
    const root = document.documentElement;
    const isAlreadyTranslated = () =>
      root.classList.contains('translated-rtl') ||
      root.classList.contains('translated-ltr') ||
      (root.lang && root.lang.toLowerCase() !== 'en');
    if (isAlreadyTranslated()) return;
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    tipText.textContent = isIos
      ? 'لتعريب الواجهة: اضغط أيقونة القائمة (aA أو ⋯) ← ترجمة إلى العربية'
      : 'لتعريب الواجهة: اضغط قائمة المتصفح (⋮) ← ترجمة';
    tip.hidden = false;
    if (tipClose) {
      tipClose.addEventListener('click', () => {
        tip.hidden = true;
        try {
          localStorage.setItem(DISMISS_KEY, '1');
        } catch {
          // ignore
        }
      });
    }
    if (typeof MutationObserver === 'function') {
      const obs = new MutationObserver(() => {
        if (isAlreadyTranslated()) {
          tip.hidden = true;
          obs.disconnect();
        }
      });
      obs.observe(root, { attributes: true, attributeFilter: ['class', 'lang'] });
    }
  }

  function attachPaneResizer(handle, { onMove, onEnd, onDblClick, onKeyStep } = {}) {
    if (!handle) return;
    const isRtl = () => document.documentElement.dir === 'rtl';
    let activeId = null;

    handle.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.preventDefault();
      activeId = ev.pointerId;
      handle.classList.add('is-dragging');
      document.body.classList.add('is-resizing-panes');
      try {
        handle.setPointerCapture(ev.pointerId);
      } catch {
        // ignore synthetic pointers
      }
    });

    handle.addEventListener('pointermove', (ev) => {
      if (activeId === null || ev.pointerId !== activeId) return;
      if (typeof onMove === 'function') onMove(ev);
    });

    const finish = (ev) => {
      if (activeId === null) return;
      if (ev && ev.pointerId !== activeId) return;
      const pid = activeId;
      activeId = null;
      handle.classList.remove('is-dragging');
      document.body.classList.remove('is-resizing-panes');
      try {
        handle.releasePointerCapture(pid);
      } catch {
        // ignore
      }
      if (typeof onEnd === 'function') onEnd();
    };

    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
    handle.addEventListener('dblclick', (ev) => {
      ev.preventDefault();
      if (typeof onDblClick === 'function') onDblClick();
    });
    handle.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        const dir = ev.key === 'ArrowRight' ? 1 : -1;
        const step = ev.shiftKey ? 40 : 16;
        if (typeof onKeyStep === 'function') onKeyStep(isRtl() ? -dir * step : dir * step);
      }
    });
  }

  function openDialog(dlg) {
    if (!dlg) return;
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.hidden = false;
    }
  }

  function closeDialog(dlg) {
    if (!dlg) return;
    if (typeof dlg.close === 'function') {
      if (dlg.open) dlg.close();
    } else {
      dlg.hidden = true;
    }
  }

  function isDialogOpen(dlg) {
    if (!dlg) return false;
    return typeof dlg.showModal === 'function' ? Boolean(dlg.open) : !dlg.hidden;
  }

  window.ThreadsUI = {
    h,
    openDialog,
    closeDialog,
    isDialogOpen,
    renderMarkdown,
    exportLedgerCsv,
    initTheme,
    toggleTheme,
    initArabicTranslateTip,
    attachPaneResizer,
    createToaster,
    formatTime,
    loadTrustedVouchers,
    shareOrCopyUrl,
  };
})();
