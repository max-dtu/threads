(() => {
  'use strict';

  // Support Feedback, Debug Diagnostics & Apply-to-Become-Voucher controller.
  let hooks = null;

  async function buildDebugDiagnostics() {
    if (!hooks) return '';
    const { el } = hooks;
    const dev = await window.ThreadsDomain.getDeviceSummary().catch(() => ({
      model: 'Unknown',
      os: 'Unknown',
      browser: 'Unknown',
    }));
    const isStandalone = Boolean(
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        window.navigator.standalone === true
    );
    const theme = document.documentElement.getAttribute('data-theme') || 'light';
    const lang = window.ThreadsI18n ? window.ThreadsI18n.getLang() : 'en';
    const view = el.app ? el.app.getAttribute('data-view') || 'unknown' : 'unknown';

    let swStatus = 'unsupported';
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        swStatus = reg ? (reg.active ? 'active' : reg.installing ? 'installing' : 'registered') : 'none';
      } catch {
        swStatus = 'error';
      }
    }

    let pushStatus = 'unknown';
    if (window.ThreadsCall && typeof window.ThreadsCall.getPushStatus === 'function') {
      try {
        const st = await window.ThreadsCall.getPushStatus();
        pushStatus = st && st.enabled ? 'on' : 'off';
      } catch {
        pushStatus = 'error';
      }
    }

    const notifPerm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
    let relayHost = 'none';
    try {
      const rUrl = hooks.getEffectiveRelayUrl();
      if (rUrl) relayHost = new URL(rUrl).host;
    } catch {
      relayHost = 'invalid';
    }
    const vaultLabel =
      window.ThreadsStorage && window.ThreadsStorage.isVaultEnabled && window.ThreadsStorage.isVaultEnabled()
        ? 'encrypted'
        : 'local';
    let myFp = 'unknown';
    try {
      const ident = await hooks.ensureIdentity();
      if (ident && ident.fingerprint) myFp = ident.fingerprint;
    } catch {
      myFp = 'error';
    }

    const state = hooks.getState();
    const recentJsErrors = hooks.getRecentJsErrors();
    const maxErrs = hooks.maxCapturedJsErrors || 3;
    const lines = [
      `App: Threads ${hooks.getAppBuildVersion()}`,
      `Time: ${new Date().toISOString()}`,
      `Device: ${dev.model} · ${dev.os} · ${dev.browser} (${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio || 1}x)`,
      `Mode: ${isStandalone ? 'Installed PWA' : 'Browser'} · ${navigator.onLine ? 'Online' : 'Offline'}`,
      `UI: lang=${lang} · theme=${theme} · view=${view} · tab=${hooks.getActiveThreadTab()} · threads=${(state.threads || []).length}`,
      `SW: ${swStatus} · Push: ${pushStatus} · Notifications: ${notifPerm}`,
      `Vault: ${vaultLabel} · Relay: ${relayHost}`,
      `Sender ID: ${myFp}`,
      `Recent JS Errors (${recentJsErrors.length}/${maxErrs}):`,
    ];

    if (recentJsErrors.length === 0) {
      lines.push('  None');
    } else {
      for (const err of recentJsErrors) {
        const where = [err.source, err.loc].filter(Boolean).join(':');
        lines.push(`  - [${err.time} ${err.type}] ${err.message}${where ? ` (${where})` : ''}`);
      }
    }
    return lines.join('\n');
  }

  function formatFeedbackPayload(diagText) {
    const { el } = hooks;
    return window.ThreadsDomain.formatFeedbackText({
      kind: el.feedbackKindSelect && el.feedbackKindSelect.value === 'feature' ? 'feature' : 'bug',
      userText: (el.feedbackTextInput && el.feedbackTextInput.value) || '',
      includeDiag: el.feedbackIncludeDiag ? el.feedbackIncludeDiag.checked : true,
      diagText,
    });
  }

  async function openFeedbackDialog() {
    if (!hooks || !hooks.el.feedbackDialog) return;
    const { el } = hooks;
    if (el.feedbackKindSelect) el.feedbackKindSelect.value = 'bug';
    if (el.feedbackTextInput) el.feedbackTextInput.value = '';
    if (el.feedbackIncludeDiag) el.feedbackIncludeDiag.checked = true;
    if (el.feedbackDiagPreview) el.feedbackDiagPreview.textContent = 'Collecting…';
    el.feedbackDialog.showModal();
    if (el.feedbackTextInput) requestAnimationFrame(() => el.feedbackTextInput.focus());
    const diag = await buildDebugDiagnostics();
    if (el.feedbackDiagPreview) el.feedbackDiagPreview.textContent = diag;
  }

  async function resolveDeveloperSupportFps() {
    try {
      const res = await fetch(`./vouchers.json?_=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const first = Array.isArray(data && data.vouchers) ? data.vouchers[0] : null;
        if (first) {
          const valid = window.ThreadsDomain.extractVoucherFingerprints(first);
          if (valid.length > 0) return valid;
        }
      }
    } catch {
      // fall through to fallback fingerprint
    }
    return [hooks.devFeedbackFallbackFp];
  }

  async function sendToDeveloperSupport(payloadText, { dialogEl, successToast } = {}) {
    const { createId } = window.ThreadsDomain;
    const ident = await hooks.ensureIdentity();
    const myFp = String((ident && ident.fingerprint) || '').toLowerCase();
    const allDevFps = await resolveDeveloperSupportFps();
    const targetFps = allDevFps.filter((fp) => fp !== myFp);
    if (targetFps.length === 0) {
      hooks.showToast(
        `You're on the developer device — use Email or Copy instead, or test from another browser.`,
        5000
      );
      return false;
    }

    const state = hooks.getState();
    const devName = hooks.devFeedbackName || 'Threads Support';
    let thread = (state.threads || []).find((th) => {
      if (!th || !th.isContact || th.isGroup) return false;
      const pid = String((th.contactMeta && th.contactMeta.publicId) || '').trim().toLowerCase();
      return th.title === devName || allDevFps.includes(pid) || pid === '9717-f195-2ae4';
    });
    if (!thread) {
      const now = Date.now();
      thread = {
        id: createId(),
        title: devName,
        color: '#10b981',
        pinned: false,
        verifiable: true,
        isContact: true,
        contactInvitePending: true,
        contactMeta: { name: devName, publicId: targetFps[0] },
        supportDeviceFps: targetFps,
        deliveredMemberFps: [],
        createdAt: now,
        updatedAt: now,
        messages: [],
        anchors: [],
      };
      thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);
      state.threads.unshift(thread);
    } else {
      thread.contactMeta = { ...(thread.contactMeta || {}), name: devName, publicId: targetFps[0] };
      thread.supportDeviceFps = targetFps;
      const delivered = new Set(Array.isArray(thread.deliveredMemberFps) ? thread.deliveredMemberFps : []);
      if (targetFps.some((fp) => !delivered.has(fp))) {
        thread.contactInvitePending = true;
      }
    }

    const node = await window.ThreadsChain.createSignedNode({
      thread,
      identity: ident,
      text: payloadText,
      attachments: [],
      kind: 'message',
      ledger: null,
      id: createId(),
    });
    thread.messages.push(node);
    thread.updatedAt = node.createdAt;
    await hooks.persistState();

    if (dialogEl) dialogEl.close();
    hooks.selectThread(thread.id);

    const relayUrl = hooks.getEffectiveRelayUrl();
    if (relayUrl && window.ThreadsSync) {
      try {
        await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
        await window.ThreadsSync.pushThread(thread);
        await hooks.persistState();
      } catch {
        // retry on next sync poll
      }
      if (thread.contactInvitePending) {
        hooks.deliverContactInvite(thread).catch(() => {});
      }
      if (window.ThreadsCall && typeof window.ThreadsCall.notifyPeerMessage === 'function') {
        for (const fp of targetFps) {
          window.ThreadsCall.notifyPeerMessage(fp, thread);
        }
      }
    }

    if (successToast) hooks.showToast(successToast, 4800);
    return true;
  }

  async function handleSendFeedbackInThreads(ev) {
    ev.preventDefault();
    const { el } = hooks;
    const userText = ((el.feedbackTextInput && el.feedbackTextInput.value) || '').trim();
    if (!userText) {
      if (el.feedbackTextInput) el.feedbackTextInput.focus();
      return;
    }
    if (el.feedbackSubmitBtn) el.feedbackSubmitBtn.disabled = true;
    try {
      const diag = await buildDebugDiagnostics();
      const payloadText = formatFeedbackPayload(diag);
      await sendToDeveloperSupport(payloadText, {
        dialogEl: el.feedbackDialog,
        successToast: '✓ Feedback sent to Threads Support — you can continue chatting here!',
      });
    } catch (err) {
      hooks.showToast((err && err.message) || 'Could not send feedback right now.');
    } finally {
      if (el.feedbackSubmitBtn) el.feedbackSubmitBtn.disabled = false;
    }
  }

  async function buildVoucherApplicationData() {
    const { el } = hooks;
    const ident = await hooks.ensureIdentity();
    const fp = (ident && ident.fingerprint) || '';
    const dev = await window.ThreadsDomain.getDeviceSummary().catch(() => ({
      model: 'Unknown',
      os: 'Unknown',
      browser: 'Unknown',
    }));
    const legalName = ((el.vaName && el.vaName.value) || '').trim();
    const role = ((el.vaRole && el.vaRole.value) || (ident && ident.role) || '').trim();
    const region = ((el.vaRegion && el.vaRegion.value) || '').trim();
    const email = ((el.vaEmail && el.vaEmail.value) || '').trim();
    const social = ((el.vaSocial && el.vaSocial.value) || '').trim();
    const orgReg = ((el.vaOrgReg && el.vaOrgReg.value) || '').trim();
    const note = ((el.vaNote && el.vaNote.value) || '').trim();

    let linkedin = '';
    let facebook = '';
    let x = '';
    let website = '';
    let publicProofUrl = '';
    if (/^https?:\/\//i.test(social)) {
      publicProofUrl = social;
      if (/linkedin\.com/i.test(social)) linkedin = social;
      else if (/facebook\.com|fb\.com/i.test(social)) facebook = social;
      else if (/x\.com|twitter\.com/i.test(social)) x = social;
      else website = social;
    }

    const voucherObj = {
      legalName,
      knownAs: '',
      role,
      region,
      email,
      cvr: /^cvr/i.test(orgReg) ? orgReg : '',
      orgReg: /^cvr/i.test(orgReg) ? '' : orgReg,
      linkedin,
      facebook,
      x,
      website,
      verifiedBy: '',
      publicProofUrl,
      verifiedAt: new Date().toISOString().slice(0, 10),
      devices: [
        {
          fingerprint: fp.toLowerCase(),
          device: dev.model,
          os: dev.os,
          browser: dev.browser,
        },
      ],
    };
    const json = JSON.stringify(voucherObj, null, 2);
    const lines = [
      '[Voucher Application]',
      `Name / Org: ${legalName || '—'}`,
      `Role: ${role || '—'}`,
      `Region: ${region || '—'}`,
    ];
    if (email) lines.push(`Email: ${email}`);
    if (social) lines.push(`Proof / Social: ${social}`);
    if (orgReg) lines.push(`Org Reg / CVR: ${orgReg}`);
    if (note) lines.push(`Note: ${note}`);
    lines.push('', '```json', json, '```');
    return { voucherObj, json, fullMessage: lines.join('\n') };
  }

  async function applyToBecomeVoucher() {
    if (!hooks || !hooks.el.voucherApplyDialog) return;
    const { el } = hooks;
    const ident = await hooks.ensureIdentity().catch(() => null);
    if (el.vaName) {
      const dn = (ident && ident.displayName) || '';
      const isAutoFp =
        !ident ||
        !ident.nameConfirmed ||
        !dn ||
        dn === 'Me' ||
        dn.toLowerCase() === String(ident.fingerprint || '').toLowerCase();
      el.vaName.value = isAutoFp ? '' : dn;
    }
    if (el.vaRole) el.vaRole.value = (ident && ident.role) || '';
    if (el.vaRegion) el.vaRegion.value = '';
    if (el.vaEmail) el.vaEmail.value = '';
    if (el.vaSocial) el.vaSocial.value = '';
    if (el.vaOrgReg) el.vaOrgReg.value = '';
    if (el.vaNote) el.vaNote.value = '';
    el.voucherApplyDialog.showModal();
    if (el.vaName) requestAnimationFrame(() => el.vaName.focus());
  }

  async function handleSendVoucherApplication(ev) {
    ev.preventDefault();
    const { el } = hooks;
    const legalName = ((el.vaName && el.vaName.value) || '').trim();
    const role = ((el.vaRole && el.vaRole.value) || '').trim();
    const region = ((el.vaRegion && el.vaRegion.value) || '').trim();
    if (!legalName || !role || !region) {
      if (!legalName && el.vaName) el.vaName.focus();
      else if (!role && el.vaRole) el.vaRole.focus();
      else if (el.vaRegion) el.vaRegion.focus();
      return;
    }
    if (el.vaSubmitBtn) el.vaSubmitBtn.disabled = true;
    try {
      const { fullMessage } = await buildVoucherApplicationData();
      await sendToDeveloperSupport(fullMessage, {
        dialogEl: el.voucherApplyDialog,
        successToast: '✓ Voucher application sent! We can now verify & chat right here.',
      });
    } catch (err) {
      hooks.showToast((err && err.message) || 'Could not send application right now.');
    } finally {
      if (el.vaSubmitBtn) el.vaSubmitBtn.disabled = false;
    }
  }

  function init(configHooks) {
    hooks = configHooks;
    const { el } = hooks;
    if (el.vaCancelBtn && el.voucherApplyDialog) {
      el.vaCancelBtn.addEventListener('click', () => el.voucherApplyDialog.close());
    }
    if (el.voucherApplyForm) {
      el.voucherApplyForm.addEventListener('submit', handleSendVoucherApplication);
    }
    if (el.vaCopyBtn) {
      el.vaCopyBtn.addEventListener('click', async () => {
        const { json } = await buildVoucherApplicationData();
        hooks.copyMessage(json);
        hooks.showToast('✓ vouchers.json entry copied!');
      });
    }
    if (el.feedbackCancelBtn && el.feedbackDialog) {
      el.feedbackCancelBtn.addEventListener('click', () => el.feedbackDialog.close());
    }
    if (el.feedbackForm) {
      el.feedbackForm.addEventListener('submit', handleSendFeedbackInThreads);
    }
    if (el.feedbackCopyBtn) {
      el.feedbackCopyBtn.addEventListener('click', async () => {
        const diag = (el.feedbackDiagPreview && el.feedbackDiagPreview.textContent) || (await buildDebugDiagnostics());
        hooks.copyMessage(formatFeedbackPayload(diag));
        hooks.showToast('✓ Report copied');
      });
    }
  }

  window.ThreadsSupport = {
    init,
    openFeedbackDialog,
    applyToBecomeVoucher,
    buildDebugDiagnostics,
    sendToDeveloperSupport,
  };
})();
