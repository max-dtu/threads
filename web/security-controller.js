(() => {
  'use strict';

  // Local AES-256 Vault Lock/Unlock & Blocked Contacts Controller.
  let deps = null;

  function getBlockedContacts() {
    const state = deps.getState();
    if (!Array.isArray(state.blockedContacts)) state.blockedContacts = [];
    return state.blockedContacts;
  }

  function isContactBlocked(fp) {
    return window.ThreadsDomain.isContactBlocked(getBlockedContacts(), fp);
  }

  function isThreadBlocked(thread) {
    return window.ThreadsDomain.isThreadBlocked(getBlockedContacts(), thread);
  }

  function updateBlockedContactsMenu() {
    const el = deps.el;
    const list = getBlockedContacts();
    if (el.blockedCountBadge) el.blockedCountBadge.textContent = String(list.length);
    if (el.blockedContactsBtn) el.blockedContactsBtn.hidden = list.length === 0;
  }

  function renderBlockedContactsDialog() {
    const el = deps.el;
    if (!el.blockedContactsList) return;
    const list = getBlockedContacts();
    el.blockedContactsList.replaceChildren();
    if (list.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'modal-desc';
      empty.style.margin = '4px 0';
      empty.textContent = 'No blocked contacts.';
      el.blockedContactsList.appendChild(empty);
      return;
    }
    for (const entry of list) {
      const card = document.createElement('div');
      card.className = 'voucher-picker-card';

      const info = document.createElement('div');
      info.className = 'voucher-picker-info';

      const nameEl = document.createElement('div');
      nameEl.className = 'voucher-picker-name';
      nameEl.textContent = entry.name || entry.fp;

      const metaEl = document.createElement('div');
      metaEl.className = 'voucher-picker-meta';
      metaEl.setAttribute('translate', 'no');
      metaEl.style.fontFamily = 'ui-monospace,SFMono-Regular,Menlo,monospace';
      metaEl.textContent = entry.fp;

      info.append(nameEl, metaEl);

      const unblockBtn = document.createElement('button');
      unblockBtn.type = 'button';
      unblockBtn.className = 'btn btn-ghost small-btn';
      unblockBtn.textContent = 'Unblock';
      unblockBtn.addEventListener('click', async () => {
        await unblockContact(entry.fp);
        renderBlockedContactsDialog();
      });

      card.append(info, unblockBtn);
      el.blockedContactsList.appendChild(card);
    }
  }

  function openBlockedContactsDialog() {
    const el = deps.el;
    if (!el.blockedContactsDialog) return;
    renderBlockedContactsDialog();
    el.blockedContactsDialog.showModal();
  }

  async function blockContact(fp, name) {
    const res = await deps.engine().blockContact(fp, name);
    if (!res) return;
    updateBlockedContactsMenu();
    deps.renderThreadList();
    const active = deps.getActiveThread();
    if (active && deps.getThreadContactFp(active) === res.fp) {
      deps.renderActiveThread();
    }
    deps.showToast(`🚫 Blocked ${res.name}`);
  }

  async function unblockContact(fp) {
    const res = await deps.engine().unblockContact(fp);
    if (!res) return;
    updateBlockedContactsMenu();
    deps.renderThreadList();
    const active = deps.getActiveThread();
    if (active && deps.getThreadContactFp(active) === res.fp) {
      deps.renderActiveThread();
    }
    deps.showToast(`✓ Unblocked ${res.name}`);
  }

  async function toggleBlockActiveContact() {
    const thread = deps.getActiveThread();
    const fp = deps.getThreadContactFp(thread);
    if (!fp) return;
    if (isContactBlocked(fp)) {
      await unblockContact(fp);
      return;
    }
    const displayName = deps.getThreadDisplayTitle(thread) || fp;
    const ok = window.confirm(
      `Block ${displayName}?\n\nYou will no longer receive messages, inquiries, or calls from this contact on this device. You can unblock them anytime in More → Blocked Contacts.`
    );
    if (!ok) return;
    await blockContact(fp, displayName);
  }

  // ---------- Security / Encryption & Lock Screen ----------
  function openSecurityModal() {
    const el = deps.el;
    deps.closeDropdowns();
    el.securityError.hidden = true;
    el.passphraseInput.value = '';
    el.passphraseConfirmInput.value = '';

    const enabled = window.ThreadsStorage.isEncryptionEnabled();
    el.securityEnableForm.hidden = enabled;
    el.securityActivePanel.hidden = !enabled;
    window.ThreadsUI.openDialog(el.securityModal);

    if (!enabled) {
      requestAnimationFrame(() => el.passphraseInput.focus());
    }
  }

  function closeSecurityModal() {
    window.ThreadsUI.closeDialog(deps.el.securityModal);
  }

  async function handleEnableEncryption(e) {
    e.preventDefault();
    const el = deps.el;
    el.securityError.hidden = true;

    const pass = el.passphraseInput.value;
    const confirm = el.passphraseConfirmInput.value;
    if (pass.length < 4) {
      el.securityError.textContent = 'Passphrase must be at least 4 characters.';
      el.securityError.hidden = false;
      return;
    }
    if (pass !== confirm) {
      el.securityError.textContent = 'Passphrases do not match.';
      el.securityError.hidden = false;
      return;
    }

    el.securityEnableBtn.disabled = true;
    el.securityEnableBtn.textContent = 'Encrypting…';
    try {
      await window.ThreadsStorage.enableEncryption(pass, deps.getState());
      closeSecurityModal();
      deps.updatePrivacyIndicators();
      deps.showToast('Local AES-256 encryption enabled');
    } catch (err) {
      el.securityError.textContent = err.message || 'Could not enable encryption.';
      el.securityError.hidden = false;
    } finally {
      el.securityEnableBtn.disabled = false;
      el.securityEnableBtn.textContent = 'Enable Encryption';
    }
  }

  async function handleDisableEncryption() {
    const el = deps.el;
    const confirmed = window.confirm(
      'Decrypt all threads and disable the local passphrase lock?'
    );
    if (!confirmed) return;

    el.securityDisableBtn.disabled = true;
    try {
      await window.ThreadsStorage.disableEncryption(deps.getState());
      closeSecurityModal();
      deps.updatePrivacyIndicators();
      deps.showToast('Local encryption disabled');
    } catch {
      deps.showToast('Could not disable encryption');
    } finally {
      el.securityDisableBtn.disabled = false;
    }
  }

  function lockAppNow() {
    if (!window.ThreadsStorage.isEncryptionEnabled()) return;
    const el = deps.el;
    closeSecurityModal();
    deps.onBeforeLock();
    window.ThreadsStorage.lock();

    el.threadList.replaceChildren();
    el.messagesList.replaceChildren();
    el.unlockInput.value = '';
    el.unlockError.hidden = true;
    el.lockScreen.hidden = false;
    requestAnimationFrame(() => el.unlockInput.focus());
  }

  async function handleUnlockSubmit(e) {
    e.preventDefault();
    const el = deps.el;
    el.unlockError.hidden = true;
    const pass = el.unlockInput.value;
    if (!pass) return;

    el.unlockSubmitBtn.disabled = true;
    el.unlockSubmitBtn.textContent = 'Decrypting…';
    try {
      const res = await window.ThreadsStorage.unlock(pass);
      if (!res.ok) {
        el.unlockError.textContent = 'Incorrect passphrase. Please try again.';
        el.unlockError.hidden = false;
        el.unlockInput.select();
        return;
      }
      await deps.onUnlocked(res.state);
      el.lockScreen.hidden = true;
      el.unlockInput.value = '';
    } finally {
      el.unlockSubmitBtn.disabled = false;
      el.unlockSubmitBtn.textContent = 'Unlock';
    }
  }

  function init(config) {
    deps = config;
  }

  window.ThreadsSecurityController = {
    init,
    getBlockedContacts,
    isContactBlocked,
    isThreadBlocked,
    updateBlockedContactsMenu,
    renderBlockedContactsDialog,
    openBlockedContactsDialog,
    blockContact,
    unblockContact,
    toggleBlockActiveContact,
    openSecurityModal,
    closeSecurityModal,
    handleEnableEncryption,
    handleDisableEncryption,
    lockAppNow,
    handleUnlockSubmit,
  };
})();
