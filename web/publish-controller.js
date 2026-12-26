(() => {
  'use strict';

  // Publish & Private Share Modal controller (Browse + GitHub Pages + Action Link + Offline HTML).
  let hooks = null;
  let publishMode = 'public'; // 'public' | 'subscribers' | 'private'
  let isPublishingNow = false;

  function getPublishedRecord(threadId) {
    const publishConfig = hooks ? hooks.getPublishConfig() : null;
    if (!publishConfig || !publishConfig.published || !threadId) return null;
    return publishConfig.published[threadId] || null;
  }

  function updatePublishButton(thread) {
    if (!hooks) return;
    const { el, t } = hooks;
    if (thread && thread.isContact) {
      el.publishThreadBtn.hidden = true;
      return;
    }
    el.publishThreadBtn.hidden = false;
    const rec = thread ? getPublishedRecord(thread.id) : null;
    const isPublicOrSynced = Boolean(
      thread && (thread.listedOnBoard || thread.listingCategory || thread.sync)
    );
    el.publishThreadBtn.classList.toggle('is-published', Boolean(rec));
    if (isPublicOrSynced) {
      el.publishBtnLabel.textContent = 'Share';
    } else if (!rec) {
      el.publishBtnLabel.textContent = t('publish');
    } else {
      el.publishBtnLabel.textContent = rec.mode === 'private' ? t('shared') : t('published');
    }
  }

  function setPublishMode(mode) {
    if (!hooks) return;
    const { el } = hooks;
    const publishConfig = hooks.getPublishConfig();
    publishMode = mode === 'private' || mode === 'subscribers' ? mode : 'public';
    const isPrivate = publishMode === 'private';
    const isSubscribers = publishMode === 'subscribers';
    const needsPass = isPrivate || isSubscribers;
    el.modePublicBtn.classList.toggle('is-active', publishMode === 'public');
    el.modePublicBtn.setAttribute('aria-checked', String(publishMode === 'public'));
    if (el.modeSubscribersBtn) {
      el.modeSubscribersBtn.classList.toggle('is-active', isSubscribers);
      el.modeSubscribersBtn.setAttribute('aria-checked', String(isSubscribers));
    }
    el.modePrivateBtn.classList.toggle('is-active', isPrivate);
    el.modePrivateBtn.setAttribute('aria-checked', String(isPrivate));
    el.privatePassGroup.hidden = !needsPass;
    if (el.sharePassphraseLabel) {
      el.sharePassphraseLabel.textContent = isSubscribers
        ? 'Subscriber passcode (share with Patreon / PayPal members)'
        : 'Sharing passphrase (tell your family member)';
    }
    if (isSubscribers && publishConfig && publishConfig.subscriberPassphrase && !el.sharePassphraseInput.value.trim()) {
      el.sharePassphraseInput.value = publishConfig.subscriberPassphrase;
    } else if (needsPass && !el.sharePassphraseInput.value.trim()) {
      el.sharePassphraseInput.value = window.ThreadsPublish.generatePassphrase();
    }
    const thread = hooks.getActiveThread();
    const rec = thread ? getPublishedRecord(thread.id) : null;
    if (!isPublishingNow) el.publishNowBtn.disabled = false;
    el.publishNowBtn.textContent = rec
      ? isPrivate
        ? 'Update Private Share'
        : isSubscribers
          ? 'Update Subscriber Post'
          : 'Update Published Page'
      : isPrivate
        ? 'Create Private Link'
        : isSubscribers
          ? 'Publish for Subscribers'
          : 'Publish Thread';
  }

  function syncPublishBrowseCard(thread) {
    if (!hooks) return;
    const { el } = hooks;
    if (!el.publishBrowseCard) return;
    if (el.publishEasyDesc) {
      el.publishEasyDesc.textContent = 'Choose how you want to publish this thread.';
    }
    if (el.publishBrowseTitle) {
      el.publishBrowseTitle.textContent = '1. Publish Listing on Browse';
    }
    if (el.publishBrowseHint) {
      el.publishBrowseHint.textContent =
        'List this thread publicly on the Browse marketplace (auto-expires after 6 months).';
    }
    if (el.publishGithubTitle) {
      el.publishGithubTitle.textContent = '2. Publish to GitHub Pages';
    }
    if (el.publishGithubHint) {
      el.publishGithubHint.textContent = 'Host this thread on your own free static website on GitHub Pages.';
    }
    if (el.openGhSetupBtn) {
      el.openGhSetupBtn.textContent = 'Publish';
    }
    if (el.publishBrowseCategory) {
      el.publishBrowseCategory.disabled = false;
      el.publishBrowseCategory.value = '';
    }
    if (el.publishBrowseStatus) {
      el.publishBrowseStatus.textContent = '✓ Listed on Browse';
    }
    if (el.publishBrowseOpenLink) {
      el.publishBrowseOpenLink.textContent = 'Open Browse ↗';
      const tab =
        thread && thread.listingCategory === 'club'
          ? 'clubs'
          : thread && thread.listingCategory === 'skills'
            ? 'teachers'
            : thread && thread.listingCategory === 'other'
              ? 'other'
              : 'donations';
      el.publishBrowseOpenLink.href = `./directory.html?tab=${tab}`;
    }
    if (el.publishBrowseUnlistBtn) {
      el.publishBrowseUnlistBtn.textContent = 'Unlist';
    }
    const isListed = Boolean(thread && thread.listedOnBoard);
    if (el.publishBrowseForm) el.publishBrowseForm.hidden = isListed;
    if (el.publishBrowseListed) el.publishBrowseListed.hidden = !isListed;
  }

  async function handlePublishToBrowse() {
    if (!hooks) return;
    const { el } = hooks;
    const { createId } = window.ThreadsDomain;
    const thread = hooks.getActiveThread();
    if (!thread) return;
    const cat = el.publishBrowseCategory && el.publishBrowseCategory.value;
    if (!cat) return;
    el.publishEasyError.hidden = true;

    const firstMsg = (thread.messages || []).find((m) => m && m.kind !== 'system' && String(m.text || '').trim());
    const firstText = firstMsg ? String(firstMsg.text).trim() : '';
    if (!firstText) {
      el.publishEasyError.textContent =
        'Write at least one message in this thread first so people know what your listing is about.';
      el.publishEasyError.hidden = false;
      if (el.publishBrowseCategory) el.publishBrowseCategory.value = '';
      return;
    }

    if (el.publishBrowseCategory) {
      el.publishBrowseCategory.disabled = true;
    }

    try {
      if (!thread.verifiable) {
        const identity = await hooks.ensureIdentity();
        const existingMsgs = Array.isArray(thread.messages) ? thread.messages.slice() : [];
        thread.verifiable = true;
        thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);
        thread.anchors = thread.anchors || [];
        thread.messages = [];
        for (const m of existingMsgs) {
          const signed = await window.ThreadsChain.createSignedNode({
            thread,
            identity,
            text: m.text || '',
            attachments: m.attachments || [],
            kind: m.kind || 'message',
            ledger: m.ledger || null,
            id: m.id || createId(),
          });
          thread.messages.push(signed);
        }
      }
      thread.listingCategory = cat;
      await hooks.autoListThreadOnBrowseBoard(thread, firstText);
      hooks.render();
      syncPublishBrowseCard(thread);
      hooks.showToast('✓ Published to Browse!');
    } catch (err) {
      el.publishEasyError.textContent = (err && err.message) || 'Could not publish to Browse.';
      el.publishEasyError.hidden = false;
      syncPublishBrowseCard(thread);
    }
  }

  function openPublishModal({ forceSetup = false, forceGithub = false } = {}) {
    if (!hooks) return;
    const { el } = hooks;
    const publishConfig = hooks.getPublishConfig();
    hooks.closeDropdowns();
    el.publishSetupError.hidden = true;
    el.publishActionError.hidden = true;
    el.publishEasyError.hidden = true;

    const hasGithub = Boolean(publishConfig && publishConfig.token);
    const thread = hooks.getActiveThread();

    if (!forceSetup && !forceGithub) {
      el.publishEasyPanel.hidden = false;
      el.publishSetupForm.hidden = true;
      el.publishMainPanel.hidden = true;
      if (el.easyPrivateCheckbox) el.easyPrivateCheckbox.checked = false;
      if (el.easyPassRow) el.easyPassRow.hidden = true;
      if (el.easyPassInput) el.easyPassInput.value = '';
      syncPublishBrowseCard(thread);
      el.publishModal.hidden = false;
      return;
    }

    const needsSetup = forceSetup || !hasGithub;
    el.publishEasyPanel.hidden = true;
    el.publishSetupForm.hidden = !needsSetup;
    el.publishMainPanel.hidden = needsSetup;

    if (needsSetup) {
      el.ghSiteTitle.value = (publishConfig && publishConfig.siteTitle) || 'My Threads';
      el.ghRepoName.value = (publishConfig && publishConfig.repo) || 'threads-site';
      if (el.ghContactInput) el.ghContactInput.value = (publishConfig && publishConfig.contactInfo) || '';
      if (el.ghSupportInput) el.ghSupportInput.value = (publishConfig && publishConfig.supportUrl) || '';
      el.ghTokenInput.value = (publishConfig && publishConfig.token) || '';
      el.publishSetupSubmit.textContent = publishConfig ? 'Save & Sync Website' : 'Create My Website';
      el.publishModal.hidden = false;
      requestAnimationFrame(() => el.ghTokenInput.focus());
      return;
    }

    el.publishSiteUrl.href = publishConfig.siteUrl;
    el.publishSiteUrl.textContent = publishConfig.siteUrl.replace(/^https?:\/\//, '');
    if (el.publishContactInput) {
      el.publishContactInput.value = publishConfig.contactInfo || '';
    }
    if (el.publishSupportInput) {
      el.publishSupportInput.value = publishConfig.supportUrl || '';
    }

    el.publishThreadSection.hidden = !thread;

    if (thread) {
      const rec = getPublishedRecord(thread.id);
      setPublishMode(rec ? rec.mode : 'public');
      if (rec) {
        el.publishedResultBox.hidden = false;
        el.publishedStatusTag.textContent =
          rec.mode === 'private'
            ? 'Private · Encrypted'
            : rec.mode === 'subscribers'
              ? '🔒 Subscribers · Encrypted'
              : 'Public · Live';
        el.publishedTimeLabel.textContent = `Updated ${window.ThreadsDomain.formatListTime(rec.publishedAt)}`;
        el.publishedUrlInput.value = rec.url;
        el.openPublishedUrlBtn.href = rec.url;
        el.unpublishBtn.hidden = false;
      } else {
        el.publishedResultBox.hidden = true;
        el.unpublishBtn.hidden = true;
      }
    }

    el.publishModal.hidden = false;
  }

  async function handleEasySendVoucher() {
    if (!hooks) return;
    const { el } = hooks;
    const thread = hooks.getActiveThread();
    if (!thread) return;
    el.publishEasyError.hidden = true;

    if (!thread.verifiable) {
      closePublishModal();
      await hooks.requireNamedIdentity(async (identity) => {
        try {
          hooks.cancelEdit();
          await window.ThreadsChain.sealThreadToChain(thread, identity);
          const res = await window.ThreadsChain.anchorToBitcoin(thread);
          thread.anchors.push(res.anchor);
          await hooks.persistState();
          hooks.renderThreadList();
          hooks.renderActiveThread({ scrollToBottom: false });
          await hooks.handlePassSignedThread();
        } catch (err) {
          hooks.showToast(err.message || 'Could not prepare signed record');
        }
      });
      return;
    }

    closePublishModal();
    await hooks.handlePassSignedThread();
  }

  async function handleEasyShareHtml() {
    if (!hooks) return;
    const { el } = hooks;
    const thread = hooks.getActiveThread();
    if (!thread) return;
    el.publishEasyError.hidden = true;
    const isPriv = Boolean(el.easyPrivateCheckbox && el.easyPrivateCheckbox.checked);
    const passphrase = isPriv && el.easyPassInput ? el.easyPassInput.value.trim() : null;
    if (isPriv && (!passphrase || passphrase.length < 4)) {
      el.publishEasyError.textContent = 'Enter a password (at least 4 characters) or click Generate.';
      el.publishEasyError.hidden = false;
      return;
    }
    try {
      const html = await window.ThreadsPublish.generateOfflineHtml(thread, { passphrase });
      const slug = thread.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'thread';
      const suffix = passphrase ? '-private' : '';
      const outcome = await hooks.shareOrDownloadFile(
        `${slug}${suffix}.html`,
        html,
        'text/html',
        thread.title,
        passphrase ? 'Open this password-protected webpage in any browser.' : 'Open this webpage in any browser.'
      );
      closePublishModal();
      if (outcome === 'shared') hooks.showToast('Webpage shared!');
      else if (outcome === 'downloaded') hooks.showToast('Webpage (.html) saved — send via WhatsApp or Email');
    } catch (err) {
      el.publishEasyError.textContent = err.message || 'Could not generate webpage.';
      el.publishEasyError.hidden = false;
    }
  }

  function setPublishModalBusy(busy) {
    isPublishingNow = busy;
    const { el } = hooks;
    const controls = [
      el.publishCloseBtn,
      el.publishReconfigBtn,
      el.publishContactInput,
      el.publishSupportInput,
      el.modePublicBtn,
      el.modeSubscribersBtn,
      el.modePrivateBtn,
      el.sharePassphraseInput,
      el.genPassphraseBtn,
      el.downloadHtmlBtn,
      el.unpublishBtn,
      el.publishNowBtn,
    ];
    for (const ctrl of controls) {
      if (ctrl) ctrl.disabled = busy;
    }
  }

  function closePublishModal() {
    if (!hooks || isPublishingNow) return;
    hooks.el.publishModal.hidden = true;
  }

  function isModalOpen() {
    return Boolean(hooks && hooks.el.publishModal && !hooks.el.publishModal.hidden);
  }

  async function handlePublishSetupSubmit(e) {
    e.preventDefault();
    const { el } = hooks;
    const existingCfg = hooks.getPublishConfig();
    el.publishSetupError.hidden = true;
    el.publishSetupSubmit.disabled = true;
    el.publishSetupSubmit.textContent = 'Setting up GitHub Pages…';
    try {
      const { config, createdNewRepo } = await window.ThreadsPublish.setupSite({
        token: el.ghTokenInput.value,
        repo: el.ghRepoName.value,
        siteTitle: el.ghSiteTitle.value,
        contactInfo: el.ghContactInput ? el.ghContactInput.value.trim() : '',
        supportUrl: el.ghSupportInput ? el.ghSupportInput.value.trim() : '',
        existingPublished: existingCfg ? existingCfg.published : {},
      });
      hooks.setPublishConfig(config);
      await window.ThreadsStorage.savePublishConfig(config);
      hooks.showToast(
        createdNewRepo
          ? 'Website created! GitHub Pages may take ~1 min to go live.'
          : 'Website connected!'
      );
      openPublishModal({ forceSetup: false });
    } catch (err) {
      el.publishSetupError.textContent = err.message || 'Could not set up GitHub Pages.';
      el.publishSetupError.hidden = false;
    } finally {
      el.publishSetupSubmit.disabled = false;
      el.publishSetupSubmit.textContent = hooks.getPublishConfig() ? 'Save & Sync Website' : 'Create My Website';
    }
  }

  async function handlePublishNow() {
    const { el } = hooks;
    const thread = hooks.getActiveThread();
    let publishConfig = hooks.getPublishConfig();
    if (!thread || !publishConfig) return;
    el.publishActionError.hidden = true;

    const needsPass = publishMode === 'private' || publishMode === 'subscribers';
    const passphrase = needsPass ? el.sharePassphraseInput.value.trim() : null;
    if (needsPass && (!passphrase || passphrase.length < 4)) {
      el.publishActionError.textContent = 'Enter a passcode (at least 4 characters).';
      el.publishActionError.hidden = false;
      return;
    }

    if (publishMode === 'public' || publishMode === 'subscribers') {
      const confirmed = window.confirm(
        publishMode === 'subscribers'
          ? `Publish "${thread.title}" as a 🔒 Subscribers-Only encrypted page on your website?`
          : `Publish "${thread.title}" publicly to your GitHub Pages website?\n\nThis thread will be marked Public and new messages you send will automatically update its live webpage.`
      );
      if (!confirmed) return;
    }

    if (el.publishContactInput || el.publishSupportInput || publishMode === 'subscribers') {
      publishConfig = {
        ...publishConfig,
        ...(el.publishContactInput ? { contactInfo: el.publishContactInput.value.trim() } : {}),
        ...(el.publishSupportInput ? { supportUrl: el.publishSupportInput.value.trim() } : {}),
        ...(publishMode === 'subscribers' && passphrase ? { subscriberPassphrase: passphrase } : {}),
      };
      hooks.setPublishConfig(publishConfig);
      await window.ThreadsStorage.savePublishConfig(publishConfig);
    }

    setPublishModalBusy(true);
    el.publishNowBtn.textContent = needsPass ? 'Encrypting & Uploading…' : 'Publishing…';
    let publishedOk = false;
    try {
      const { config, record } = await window.ThreadsPublish.publishThread(publishConfig, thread, {
        mode: publishMode,
        passphrase,
      });
      publishConfig = config;
      hooks.setPublishConfig(publishConfig);
      await window.ThreadsStorage.savePublishConfig(publishConfig);
      if (publishMode === 'public' || publishMode === 'subscribers') {
        thread.published = true;
        if (record && record.url) thread.publishedUrl = record.url;
        await hooks.persistState();
        hooks.renderThreadList();
        hooks.renderActiveThread();
      } else {
        updatePublishButton(thread);
      }
      publishedOk = true;
      openPublishModal({ forceSetup: false });
      hooks.showToast(
        publishMode === 'private'
          ? '✓ Private encrypted link ready!'
          : publishMode === 'subscribers'
            ? '✓ Published! Listed on your homepage with 🔒 Subscribers lock.'
            : '✓ Published! Thread is now Public and new messages will auto-update its live page.',
        4500
      );
    } catch (err) {
      el.publishActionError.textContent = err.message || 'Publish failed.';
      el.publishActionError.hidden = false;
    } finally {
      setPublishModalBusy(false);
      if (publishedOk) {
        el.publishNowBtn.disabled = true;
        el.publishNowBtn.textContent = publishMode === 'private' ? '✓ Shared' : '✓ Published';
      } else {
        setPublishMode(publishMode);
      }
    }
  }

  async function handleUnpublish() {
    const { el } = hooks;
    const thread = hooks.getActiveThread();
    let publishConfig = hooks.getPublishConfig();
    if (!thread || !publishConfig) return;
    const confirmed = window.confirm(
      `Remove "${thread.title}" from your published website?`
    );
    if (!confirmed) return;

    el.unpublishBtn.disabled = true;
    try {
      publishConfig = await window.ThreadsPublish.unpublishThread(publishConfig, thread.id);
      hooks.setPublishConfig(publishConfig);
      await window.ThreadsStorage.savePublishConfig(publishConfig);
      thread.published = false;
      delete thread.publishedUrl;
      await hooks.persistState();
      hooks.renderThreadList();
      hooks.renderActiveThread();
      updatePublishButton(thread);
      openPublishModal({ forceSetup: false });
      hooks.showToast('Thread unpublished');
    } catch (err) {
      el.publishActionError.textContent = err.message || 'Could not unpublish.';
      el.publishActionError.hidden = false;
    } finally {
      el.unpublishBtn.disabled = false;
    }
  }

  async function handleDownloadOfflineHtml() {
    const { el } = hooks;
    const thread = hooks.getActiveThread();
    if (!thread) return;
    el.publishActionError.hidden = true;
    const passphrase = publishMode === 'private' ? el.sharePassphraseInput.value.trim() : null;
    if (publishMode === 'private' && (!passphrase || passphrase.length < 4)) {
      el.publishActionError.textContent = 'Enter a passphrase (at least 4 characters) to encrypt the HTML file.';
      el.publishActionError.hidden = false;
      return;
    }
    try {
      const html = await window.ThreadsPublish.generateOfflineHtml(thread, { passphrase });
      const slug = thread.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'thread';
      const suffix = passphrase ? '-encrypted' : '';
      const outcome = await hooks.shareOrDownloadFile(
        `${slug}${suffix}.html`,
        html,
        'text/html',
        thread.title,
        passphrase ? 'Open this encrypted thread in any browser.' : 'Open this thread in any browser.'
      );
      if (outcome === 'shared') hooks.showToast('Shared via device share sheet');
      else if (outcome === 'downloaded') hooks.showToast(passphrase ? 'Encrypted HTML downloaded' : 'Standalone HTML downloaded');
    } catch (err) {
      el.publishActionError.textContent = err.message || 'Could not generate HTML file.';
      el.publishActionError.hidden = false;
    }
  }

  function init(configHooks) {
    hooks = configHooks;
    const { el } = hooks;
    el.publishCloseBtn.addEventListener('click', closePublishModal);
    if (el.shareCopyMsgBtn) {
      el.shareCopyMsgBtn.addEventListener('click', () => {
        if (el.easySharePreview && el.easySharePreview.value) hooks.copyMessage(el.easySharePreview.value);
      });
    }
    if (el.easySendVoucherBtn) {
      el.easySendVoucherBtn.addEventListener('click', handleEasySendVoucher);
    }
    if (el.easyShareHtmlBtn) {
      el.easyShareHtmlBtn.addEventListener('click', handleEasyShareHtml);
    }
    if (el.publishBrowseCategory) {
      el.publishBrowseCategory.addEventListener('change', handlePublishToBrowse);
    }
    if (el.publishBrowseUnlistBtn) {
      el.publishBrowseUnlistBtn.addEventListener('click', async () => {
        const thread = hooks.getActiveThread();
        if (!thread) return;
        const ok = await hooks.unlistBrowseListing(thread);
        if (ok) syncPublishBrowseCard(thread);
      });
    }
    el.openGhSetupBtn.addEventListener('click', () => {
      const cfg = hooks.getPublishConfig();
      const hasGithub = Boolean(cfg && cfg.token);
      openPublishModal(hasGithub ? { forceGithub: true } : { forceSetup: true });
    });
    el.publishSetupCancel.addEventListener('click', closePublishModal);
    el.publishSetupForm.addEventListener('submit', handlePublishSetupSubmit);
    if (el.publishContactInput) {
      el.publishContactInput.addEventListener('input', () => {
        if (!isPublishingNow && el.publishNowBtn) {
          el.publishNowBtn.disabled = false;
          setPublishMode(publishMode);
        }
      });
    }
    if (el.publishSupportInput) {
      el.publishSupportInput.addEventListener('input', () => {
        if (!isPublishingNow && el.publishNowBtn) {
          el.publishNowBtn.disabled = false;
          setPublishMode(publishMode);
        }
      });
    }
    el.publishReconfigBtn.addEventListener('click', () => openPublishModal({ forceSetup: true }));
    el.modePublicBtn.addEventListener('click', () => setPublishMode('public'));
    if (el.modeSubscribersBtn) el.modeSubscribersBtn.addEventListener('click', () => setPublishMode('subscribers'));
    el.modePrivateBtn.addEventListener('click', () => setPublishMode('private'));
    el.genPassphraseBtn.addEventListener('click', () => {
      el.sharePassphraseInput.value = window.ThreadsPublish.generatePassphrase();
    });
    el.publishNowBtn.addEventListener('click', handlePublishNow);
    el.unpublishBtn.addEventListener('click', handleUnpublish);
    el.downloadHtmlBtn.addEventListener('click', handleDownloadOfflineHtml);
    el.copyPublishedUrlBtn.addEventListener('click', () => {
      if (el.publishedUrlInput.value) hooks.copyMessage(el.publishedUrlInput.value);
    });
    el.publishModal.addEventListener('click', (e) => {
      if (e.target === el.publishModal) closePublishModal();
    });
  }

  window.ThreadsPublishController = {
    init,
    getPublishedRecord,
    updatePublishButton,
    setPublishMode,
    syncPublishBrowseCard,
    handlePublishToBrowse,
    openPublishModal,
    closePublishModal,
    isModalOpen,
  };
})();
