(() => {
  'use strict';

  // Standalone View-Once & Disappearing Messages controller.
  let hooks = null;
  let composerViewOnce = false;
  let activeViewOnceContext = null;

  function getViewOnce() {
    return composerViewOnce;
  }

  function resetViewOnce() {
    composerViewOnce = false;
    if (hooks && hooks.el && hooks.el.viewOnceBtn) {
      hooks.el.viewOnceBtn.setAttribute('aria-pressed', 'false');
    }
  }

  function isOpen() {
    return Boolean(hooks && hooks.el && hooks.el.viewOnceModal && window.ThreadsUI.isDialogOpen(hooks.el.viewOnceModal));
  }

  async function cycleDisappearTimer() {
    if (!hooks) return;
    const thread = hooks.getActiveThread();
    if (!thread) return;
    const HOUR_24 = 24 * 3600 * 1000;
    const DAY_7 = 7 * HOUR_24;
    const cur = Number(thread.disappearAfterMs) || 0;
    const next = cur <= 0 ? HOUR_24 : cur <= HOUR_24 ? DAY_7 : 0;
    thread.disappearAfterMs = next;
    await hooks.persistState();
    const label = window.ThreadsDomain.formatDisappearLabel(next);
    if (hooks.el && hooks.el.disappearTimerLabel) {
      hooks.el.disappearTimerLabel.textContent = `Disappearing: ${label}`;
    }
    hooks.renderActiveThread({ scrollToBottom: false });
    hooks.showToast(next > 0 ? `⏱ New messages disappear after ${label}` : 'Disappearing messages turned off');
  }

  async function openViewOnce(thread, msg, eph) {
    if (!hooks) return;
    const { el } = hooks;
    if (!thread || !msg || !el.viewOnceModal || !el.viewOnceBody) return;
    if (!Array.isArray(thread.openedViewOnceIds)) thread.openedViewOnceIds = [];
    if (!thread.openedViewOnceIds.includes(msg.id)) {
      thread.openedViewOnceIds.push(msg.id);
      await hooks.persistState();
    }
    const objectUrls = [];
    el.viewOnceBody.replaceChildren();
    const cleanText = (eph && eph.cleanText) || '';
    if (cleanText.trim()) {
      const textWrap = document.createElement('div');
      textWrap.className = 'message-text';
      window.ThreadsUI.renderMarkdown(textWrap, cleanText);
      el.viewOnceBody.appendChild(textWrap);
    }
    if (Array.isArray(msg.attachments)) {
      for (const att of msg.attachments) {
        const blob = await window.ThreadsStorage.getMediaBlob(att.id).catch(() => null);
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        objectUrls.push(url);
        if (att.kind === 'image') {
          const img = document.createElement('img');
          img.src = url;
          img.alt = att.name || 'View-once photo';
          el.viewOnceBody.appendChild(img);
        } else {
          const note = document.createElement('div');
          note.textContent = `Attachment: ${att.name || 'file'}`;
          el.viewOnceBody.appendChild(note);
        }
      }
    }
    if (el.viewOnceBody.childElementCount === 0) {
      const empty = document.createElement('span');
      empty.textContent = '(Empty view-once message)';
      el.viewOnceBody.appendChild(empty);
    }
    activeViewOnceContext = { thread, msg, objectUrls };
    window.ThreadsUI.openDialog(el.viewOnceModal);
  }

  async function closeAndClearViewOnce() {
    if (!hooks) return;
    const { el } = hooks;
    if (el.viewOnceModal) window.ThreadsUI.closeDialog(el.viewOnceModal);
    const ctx = activeViewOnceContext;
    activeViewOnceContext = null;
    if (el.viewOnceBody) el.viewOnceBody.replaceChildren();
    if (!ctx) return;
    for (const url of ctx.objectUrls || []) {
      try { URL.revokeObjectURL(url); } catch { /* ignore */ }
    }
    const { thread, msg } = ctx;
    if (Array.isArray(msg.attachments) && window.ThreadsStorage && window.ThreadsStorage.deleteMedia) {
      for (const att of msg.attachments) {
        try { await window.ThreadsStorage.deleteMedia(att.id); } catch { /* ignore */ }
      }
    }
    if (!thread.verifiable) {
      msg.text = '';
      msg.attachments = [];
      msg.viewOnceCleared = true;
    }
    await hooks.persistState();
    hooks.renderThreadList();
    hooks.renderActiveThread({ scrollToBottom: false });
    hooks.showToast('View-once message cleared');
  }

  function init(configHooks) {
    hooks = configHooks || null;
    if (!hooks || !hooks.el) return;
    const { el } = hooks;
    if (el.viewOnceBtn) {
      el.viewOnceBtn.addEventListener('click', () => {
        composerViewOnce = !composerViewOnce;
        el.viewOnceBtn.setAttribute('aria-pressed', composerViewOnce ? 'true' : 'false');
        hooks.showToast(composerViewOnce ? '👁 Next message will be View-Once' : 'View-Once turned off');
      });
    }
    if (el.viewOnceDoneBtn) {
      el.viewOnceDoneBtn.addEventListener('click', closeAndClearViewOnce);
    }
    if (el.viewOnceModal) {
      el.viewOnceModal.addEventListener('close', () => {
        if (activeViewOnceContext) closeAndClearViewOnce();
      });
    }
  }

  window.ThreadsEphemeral = {
    init,
    getViewOnce,
    resetViewOnce,
    cycleDisappearTimer,
    openViewOnce,
    closeAndClearViewOnce,
    isOpen,
  };
})();
