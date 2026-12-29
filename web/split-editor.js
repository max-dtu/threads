(() => {
  'use strict';

  // Desktop split-pane Markdown node editor controller.
  let hooks = null;
  let splitNodeId = null;
  let splitPreview = true;
  let splitNewDraft = false;
  let docsAutoSaveTimer = null;
  let lastNotifiedSplitId = null;
  let activeSplitEditor = null;
  let outlineScrollHandler = null;

  function buildLintPill(markdown) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'docs-lint-pill';
    btn.hidden = true;
    btn.addEventListener('click', () => {
      const issues = Array.isArray(btn._lintIssues) ? btn._lintIssues : [];
      if (issues.length === 0 || !hooks || !hooks.showToast) return;
      const preview = issues.slice(0, 2).map((i) => i.message).join(' · ');
      const extra = issues.length > 2 ? ` (+${issues.length - 2} more)` : '';
      hooks.showToast(`⚠ ${preview}${extra}`, 5500);
    });
    updateLintPill(btn, markdown);
    return btn;
  }

  function updateLintPill(lintBtn, markdown) {
    if (!lintBtn || !window.ThreadsNodeLang || !window.ThreadsNodeLang.lintNodeMarkdown) return;
    const res = window.ThreadsNodeLang.lintNodeMarkdown(markdown || '');
    const issues = [...(res.errors || []), ...(res.warnings || [])];
    lintBtn._lintIssues = issues;
    if (issues.length === 0) {
      lintBtn.hidden = true;
      lintBtn.textContent = '';
      lintBtn.title = '';
      return;
    }
    lintBtn.hidden = false;
    lintBtn.textContent = issues.length === 1 ? '⚠ 1 issue' : `⚠ ${issues.length} issues`;
    lintBtn.title = issues.map((i) => i.message).join('\n');
    lintBtn.classList.toggle('is-error', (res.errors || []).length > 0);
  }

  function toggleChecklistItemInMarkdown(md, targetIdx, checked) {
    const lines = String(md || '').split('\n');
    let seen = 0;
    let fenceLen = 0;
    for (let i = 0; i < lines.length; i += 1) {
      const fm = lines[i].match(/^(`{3,})/);
      if (fm) {
        if (fenceLen === 0) fenceLen = fm[1].length;
        else if (fm[1].length >= fenceLen && /^\s*$/.test(lines[i].slice(fm[1].length))) fenceLen = 0;
        continue;
      }
      if (fenceLen > 0) continue;
      const tm = lines[i].match(/^([ \t]*[-*]\s+\[)([ xX])(\]\s+.*)$/);
      if (tm) {
        if (seen === targetIdx) {
          lines[i] = `${tm[1]}${checked ? 'x' : ' '}${tm[3]}`;
          break;
        }
        seen += 1;
      }
    }
    return lines.join('\n');
  }

  function destroyOutlineScroll(paneEl) {
    if (paneEl && outlineScrollHandler) {
      paneEl.removeEventListener('scroll', outlineScrollHandler);
    }
    outlineScrollHandler = null;
  }

  function jumpToOutlineHeading(cardEl, hd, getTextarea) {
    const ta = getTextarea ? getTextarea() : null;
    window.ThreadsMdEditor.jumpToHeading(hd, {
      textarea: ta,
      previewEl: ta ? null : (cardEl ? cardEl.querySelector('.message-text') : null),
    });
  }

  function mountDocOutlineRail(paneEl, cardEl, initialMd, getTextarea) {
    destroyOutlineScroll(paneEl);
    if (!paneEl) return () => {};

    const rail = document.createElement('nav');
    rail.className = 'doc-outline-rail';
    rail.setAttribute('aria-label', 'Document outline');

    const ticksEl = document.createElement('div');
    ticksEl.className = 'doc-outline-ticks';
    ticksEl.setAttribute('role', 'button');
    ticksEl.tabIndex = 0;
    ticksEl.setAttribute('aria-label', 'Show document outline');
    ticksEl.title = 'Document outline';

    const popoverEl = document.createElement('div');
    popoverEl.className = 'doc-outline-popover';
    popoverEl.setAttribute('role', 'region');
    popoverEl.setAttribute('aria-label', 'Outline headings');

    const toggleOpen = (ev) => {
      ev.stopPropagation();
      rail.classList.toggle('is-open');
    };
    ticksEl.addEventListener('click', toggleOpen);
    ticksEl.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        toggleOpen(ev);
      } else if (ev.key === 'Escape') {
        rail.classList.remove('is-open');
      }
    });
    rail.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') rail.classList.remove('is-open');
    });
    rail.addEventListener('mouseleave', () => rail.classList.remove('is-open'));

    rail.append(ticksEl, popoverEl);
    paneEl.insertBefore(rail, paneEl.firstChild);

    let activeIdx = 0;
    const setActive = (idx) => {
      activeIdx = idx;
      ticksEl.querySelectorAll('.doc-outline-tick').forEach((t) => {
        t.classList.toggle('is-active', Number(t.dataset.headingIndex) === idx);
      });
      popoverEl.querySelectorAll('.doc-outline-item').forEach((b) => {
        b.classList.toggle('is-active', Number(b.dataset.headingIndex) === idx);
      });
    };

    const render = (md) => {
      const headings = window.ThreadsDomain && window.ThreadsDomain.extractDocOutline
        ? window.ThreadsDomain.extractDocOutline(md || '')
        : [];
      if (headings.length === 0) {
        rail.hidden = true;
        paneEl.classList.remove('has-doc-outline');
        ticksEl.replaceChildren();
        popoverEl.replaceChildren();
        return;
      }
      rail.hidden = false;
      paneEl.classList.add('has-doc-outline');
      const minLevel = Math.min(...headings.map((h) => h.level));
      if (activeIdx >= headings.length) activeIdx = 0;

      ticksEl.replaceChildren();
      popoverEl.replaceChildren();

      const head = document.createElement('div');
      head.className = 'doc-outline-head';
      const headTitle = document.createElement('span');
      headTitle.textContent = 'Outline';
      const headCount = document.createElement('span');
      headCount.className = 'doc-outline-count';
      headCount.textContent = String(headings.length);
      head.append(headTitle, headCount);

      const list = document.createElement('div');
      list.className = 'doc-outline-list';

      for (const hd of headings) {
        const depth = Math.min(4, Math.max(1, hd.level - minLevel + 1));

        const tick = document.createElement('span');
        tick.className = `doc-outline-tick is-depth-${depth}${hd.index === activeIdx ? ' is-active' : ''}`;
        tick.dataset.headingLevel = String(hd.level);
        tick.dataset.headingIndex = String(hd.index);
        tick.title = hd.text;
        ticksEl.appendChild(tick);

        const itemBtn = document.createElement('button');
        itemBtn.type = 'button';
        itemBtn.className = `doc-outline-item is-depth-${depth}${hd.index === activeIdx ? ' is-active' : ''}`;
        itemBtn.dataset.headingLevel = String(hd.level);
        itemBtn.dataset.headingIndex = String(hd.index);
        itemBtn.textContent = hd.text;
        itemBtn.title = hd.text;
        itemBtn.addEventListener('click', () => {
          setActive(hd.index);
          rail.classList.remove('is-open');
          jumpToOutlineHeading(cardEl, hd, getTextarea);
        });
        list.appendChild(itemBtn);
      }

      popoverEl.append(head, list);
    };

    outlineScrollHandler = () => {
      if (rail.hidden) return;
      if (getTextarea && getTextarea()) return;
      const root = cardEl ? cardEl.querySelector('.message-text') : null;
      if (!root) return;
      const domHeadings = root.querySelectorAll('h1, h2, h3, h4');
      if (domHeadings.length === 0) return;
      const threshold = paneEl.getBoundingClientRect().top + 96;
      let nextIdx = 0;
      for (let i = 0; i < domHeadings.length; i += 1) {
        if (domHeadings[i].getBoundingClientRect().top <= threshold) {
          nextIdx = i;
        } else {
          break;
        }
      }
      if (nextIdx !== activeIdx) setActive(nextIdx);
    };
    paneEl.addEventListener('scroll', outlineScrollHandler, { passive: true });

    render(initialMd);
    return render;
  }

  function destroySplitSlash() {
    if (activeSplitEditor) {
      activeSplitEditor.destroy();
      activeSplitEditor = null;
    }
  }

  function ensureRealMessage(thread, targetMsg, text) {
    const { createId } = window.ThreadsDomain;
    let realMsg = targetMsg ? thread.messages.find((x) => x.id === targetMsg.id) : null;
    if (!realMsg && splitNodeId) {
      realMsg = thread.messages.find((x) => x.id === splitNodeId) || null;
    }
    if (!realMsg) {
      realMsg = { id: createId(), text, createdAt: Date.now(), attachments: [] };
      thread.messages.push(realMsg);
      splitNewDraft = false;
      splitPreview = false;
      splitNodeId = realMsg.id;
    }
    if (!Array.isArray(realMsg.attachments)) realMsg.attachments = [];
    return realMsg;
  }

  function attachSplitEditor(card, barAnchor, ta, thread, targetMsg) {
    destroySplitSlash();
    if (!hooks || !window.ThreadsMdEditor) return;
    const { createId } = window.ThreadsDomain;
    activeSplitEditor = window.ThreadsMdEditor.attach({
      textarea: ta,
      menuHost: card,
      menuClass: 'slash-menu is-split-editor',
      insertInputHost: card,
      insertInputClass: 'split-insert-file-input',
      isVerifiable: () => false,
      createId,
      showToast: hooks.showToast,
      inlineBarHost: card,
      inlineBarAfter: barAnchor,
      inlineBarClass: 'inline-media-bar is-split-bar',
      inlineBarImagesOnly: false,
      canShowInlineBar: () => !(thread.sync && thread.sync.readOnly),
      resolveInlineMedia: (mediaId) => {
        const realMsgId = targetMsg ? targetMsg.id : splitNodeId;
        const realMsg = realMsgId ? thread.messages.find((x) => x.id === realMsgId) : null;
        return realMsg && Array.isArray(realMsg.attachments)
          ? realMsg.attachments.find((a) => a && a.id === mediaId && a.kind === 'image') || null
          : null;
      },
      onEditDrawing: (att) => {
        const realMsgId = targetMsg ? targetMsg.id : splitNodeId;
        const realMsg = realMsgId ? thread.messages.find((x) => x.id === realMsgId) : null;
        if (realMsg && hooks.onEditDrawing) hooks.onEditDrawing(realMsg, att);
      },
      onMarkupSaved: async (att, nextFile) => {
        const realMsgId = targetMsg ? targetMsg.id : splitNodeId;
        const realMsg = realMsgId ? thread.messages.find((x) => x.id === realMsgId) : null;
        if (!realMsg) return;
        att.drawingData = null;
        att.size = nextFile.size;
        att.mime = nextFile.type || 'image/png';
        realMsg.editedAt = Date.now();
        thread.updatedAt = realMsg.editedAt;
        await hooks.persistState();
        hooks.renderMessages(thread, { scrollToBottom: false });
        renderSplitEditorPane(thread);
      },
      onDrawIntercept: () => {
        if (!thread.verifiable) return false;
        window.ThreadsDrawing.open();
        return true;
      },
      onFilesIntercept: (validFiles) => {
        if (!thread.verifiable) return false;
        hooks.addPendingFiles(validFiles);
        hooks.showToast('File attached to composer — send to add a signed node');
        return true;
      },
      pasteToastText: '✓ Pasted as Markdown & added to Gallery',
      insertToastText: '✓ Inserted into node',
      onMediaInserted: async ({ text, metas }) => {
        const now = Date.now();
        const realMsg = ensureRealMessage(thread, targetMsg, text);
        for (const meta of metas) realMsg.attachments.push(meta);
        realMsg.text = text;
        realMsg.editedAt = now;
        thread.updatedAt = now;
        await hooks.persistState();
        hooks.renderThreadList();
        hooks.updateThreadTabUI(thread);
        hooks.renderMessages(thread, { scrollToBottom: false });
      },
    });
  }

  function getSplitNodeId() {
    return splitNodeId;
  }

  function setSplitNode(id, { isNewDraft = false, preview = !isNewDraft } = {}) {
    splitNodeId = id || null;
    splitNewDraft = Boolean(isNewDraft);
    splitPreview = Boolean(preview);
  }

  function setSplitNewDraft(val) {
    splitNewDraft = Boolean(val);
  }

  function closeSplitEditorPane() {
    destroySplitSlash();
    splitNodeId = null;
    splitPreview = true;
    splitNewDraft = false;
    if (!hooks) return;
    const { el } = hooks;
    if (el.chatWorkspace) el.chatWorkspace.classList.remove('is-split');
    if (el.splitEditorPane) {
      destroyOutlineScroll(el.splitEditorPane);
      el.splitEditorPane.classList.remove('has-doc-outline');
      el.splitEditorPane.hidden = true;
      el.splitEditorPane.replaceChildren();
    }
    if (el.messagesList) {
      el.messagesList.querySelectorAll('.message-row.is-split-active').forEach((r) => r.classList.remove('is-split-active'));
    }
  }

  async function handleSplitPaneImagePaste(ev, thread, targetMsg, taEl) {
    if (!hooks || !window.ThreadsMdEditor) return;
    const imageFiles = window.ThreadsMdEditor.extractPastedImageFiles(ev);
    if (imageFiles.length === 0) return;
    ev.preventDefault();
    const res = await window.ThreadsMdEditor.saveInlineFiles(imageFiles, {
      createId: window.ThreadsDomain.createId,
      showToast: hooks.showToast,
      onIntercept: (validFiles) => {
        if (!thread.verifiable) return false;
        hooks.addPendingFiles(validFiles);
        hooks.showToast('File attached to composer — send to add a signed node');
        return true;
      },
    });
    if (res.intercepted || res.tags.length === 0) return;
    const now = Date.now();
    const { value: updatedText } = window.ThreadsMdEditor.insertAtCursor(taEl, res.tags.join('\n'));
    const realMsg = ensureRealMessage(thread, targetMsg, updatedText);
    for (const meta of res.metas) realMsg.attachments.push(meta);
    realMsg.text = updatedText;
    realMsg.editedAt = now;
    thread.updatedAt = now;
    await hooks.persistState();
    hooks.renderThreadList();
    hooks.updateThreadTabUI(thread);
    hooks.renderMessages(thread, { scrollToBottom: false });
    if (activeSplitEditor) activeSplitEditor.refreshInlineBar();
    hooks.showToast('✓ Pasted as Markdown & added to Gallery');
    if (taEl) requestAnimationFrame(() => taEl.focus());
  }

  function renderSplitEditorPane(thread) {
    destroySplitSlash();
    if (!hooks) return;
    const { el } = hooks;
    const { createId } = window.ThreadsDomain;
    if (!el.chatWorkspace || !el.splitEditorPane) return;
    const isBigScreen = window.innerWidth >= 1025;
    if (!isBigScreen || !thread || hooks.getActiveThreadTab() !== 'messages') {
      el.chatWorkspace.classList.remove('is-split');
      destroyOutlineScroll(el.splitEditorPane);
      el.splitEditorPane.classList.remove('has-doc-outline');
      el.splitEditorPane.hidden = true;
      el.splitEditorPane.replaceChildren();
      return;
    }
    const displayMessages =
      thread.verifiable && window.ThreadsChain && window.ThreadsChain.resolveRevisions
        ? window.ThreadsChain.resolveRevisions(thread.messages)
        : thread.messages;
    if (!splitNewDraft && !splitNodeId && displayMessages.length > 0) {
      splitNodeId = displayMessages[displayMessages.length - 1].id;
    }
    const activeMsg = !splitNewDraft && splitNodeId ? displayMessages.find((m) => m.id === splitNodeId) : null;
    if (!activeMsg) {
      const isReadOnlyThread = Boolean(thread.sync && thread.sync.readOnly);
      el.chatWorkspace.classList.add('is-split');
      el.splitEditorPane.hidden = false;
      el.splitEditorPane.replaceChildren();
      el.messagesList.querySelectorAll('.message-row.is-split-active').forEach((r) => r.classList.remove('is-split-active'));
      const card = document.createElement('article');
      card.className = 'docs-page-card';
      if (!isReadOnlyThread) {
        const bar = document.createElement('div');
        bar.className = 'docs-inline-bar';
        const helpBtn = document.createElement('button');
        helpBtn.type = 'button';
        helpBtn.className = 'composer-tool-btn';
        helpBtn.setAttribute('popovertarget', 'composer-help-pop');
        helpBtn.setAttribute('aria-label', 'Formatting help');
        helpBtn.title = 'Formatting help';
        helpBtn.innerHTML =
          '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
        bar.appendChild(helpBtn);

        const statsPill = document.createElement('span');
        statsPill.className = 'docs-stats-pill';
        const updateDraftStats = (txt) => window.ThreadsMdEditor.updateStatsPill(statsPill, txt, { includeMinutes: false });
        updateDraftStats('');
        bar.appendChild(statsPill);

        const lintPill = buildLintPill('');
        bar.appendChild(lintPill);

        const ta = document.createElement('textarea');
        ta.className = 'docs-inline-editor';
        ta.setAttribute('translate', 'no');
        ta.placeholder = displayMessages.length > 0
          ? 'Start writing a new node, type / for commands, or paste an image...'
          : 'Start writing your first node, type / for commands...';
        ta.addEventListener('input', () => {
          updateDraftStats(ta.value);
          updateLintPill(lintPill, ta.value);
        });
        card.appendChild(bar);
        card.appendChild(ta);
        attachSplitEditor(card, bar, ta, thread, null);
        if (!thread.verifiable) {
          ta.addEventListener('input', () => {
            if (activeSplitEditor && activeSplitEditor.isSlashOpen()) return;
            if (!ta.value) return;
            const now = Date.now();
            const firstMsg = { id: createId(), text: ta.value, createdAt: now, attachments: [] };
            thread.messages.push(firstMsg);
            thread.updatedAt = now;
            if (thread.autoTitle) {
              const firstLine = ta.value.trim().split('\n')[0].replace(/^#+\s*/, '').trim();
              if (firstLine) {
                thread.title = firstLine.length > 42 ? `${firstLine.slice(0, 42).trim()}…` : firstLine;
                thread.autoTitle = false;
              }
            }
            splitNewDraft = false;
            splitPreview = false;
            splitNodeId = firstMsg.id;
            hooks.persistState();
            hooks.renderThreadList();
            hooks.renderMessages(thread, { scrollToBottom: true });
          });
        } else {
          const saveBtn = document.createElement('button');
          saveBtn.type = 'button';
          saveBtn.className = 'btn btn-primary small-btn';
          saveBtn.textContent = 'Save Node';
          saveBtn.hidden = true;
          ta.addEventListener('input', () => { saveBtn.hidden = !ta.value.trim(); });
          saveBtn.addEventListener('click', async () => {
            const val = ta.value.trim();
            if (!val) return;
            splitNewDraft = false;
            await hooks.sendMessageWithAttachments(val, []);
          });
          bar.appendChild(saveBtn);
        }
        requestAnimationFrame(() => {
          const hasSel = Boolean(window.getSelection && String(window.getSelection()).trim().length > 0);
          const studyBusy = Boolean(
            (window.ThreadsStudyLayer && window.ThreadsStudyLayer.isToolbarOpen && window.ThreadsStudyLayer.isToolbarOpen()) ||
            (window.ThreadsStudyLayer && window.ThreadsStudyLayer.isModalOpen && window.ThreadsStudyLayer.isModalOpen()) ||
            (document.activeElement && document.activeElement.closest && document.activeElement.closest('.study-note-panel'))
          );
          if (!hasSel && !studyBusy) ta.focus();
        });
      }
      el.splitEditorPane.appendChild(card);
      if (!isReadOnlyThread) {
        const draftTa = card.querySelector('.docs-inline-editor');
        if (draftTa) {
          const updateDraftOutline = mountDocOutlineRail(el.splitEditorPane, card, draftTa.value || '', () => draftTa);
          draftTa.addEventListener('input', () => updateDraftOutline(draftTa.value));
        }
      } else {
        destroyOutlineScroll(el.splitEditorPane);
        el.splitEditorPane.classList.remove('has-doc-outline');
      }
      return;
    }

    const signingIdentity = hooks.getSigningIdentity();
    const myFpLower = (signingIdentity && signingIdentity.fingerprint ? signingIdentity.fingerprint : '').toLowerCase();
    const ownerFpLower = (
      thread.ownerFp ||
      (displayMessages[0] && displayMessages[0].author && displayMessages[0].author.fingerprint) ||
      ''
    ).toLowerCase();
    const isReadOnlyThread = Boolean(thread.sync && thread.sync.readOnly);
    const canEdit =
      !thread.verifiable ||
      (!isReadOnlyThread && (thread.collabMode === 'edit' || (myFpLower && ownerFpLower && myFpLower === ownerFpLower)));

    el.chatWorkspace.classList.add('is-split');
    el.splitEditorPane.hidden = false;
    el.splitEditorPane.replaceChildren();
    el.messagesList.querySelectorAll('.message-row').forEach((r) => {
      r.classList.toggle('is-split-active', r.dataset.messageId === splitNodeId);
    });

    const card = document.createElement('article');
    card.className = 'docs-page-card';
    card.dataset.messageId = activeMsg.id;

    const bar = document.createElement('div');
    bar.className = 'docs-inline-bar';

    let saveRevBtn = null;
    if (canEdit) {
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'docs-inline-pill';
      prevBtn.setAttribute('aria-pressed', splitPreview ? 'true' : 'false');
      prevBtn.textContent = splitPreview ? 'Write' : 'Preview';
      prevBtn.addEventListener('click', () => {
        splitPreview = !splitPreview;
        renderSplitEditorPane(thread);
      });
      bar.appendChild(prevBtn);

      const helpBtn = document.createElement('button');
      helpBtn.type = 'button';
      helpBtn.className = 'composer-tool-btn';
      helpBtn.setAttribute('popovertarget', 'composer-help-pop');
      helpBtn.setAttribute('aria-label', 'Formatting help');
      helpBtn.title = 'Formatting help';
      helpBtn.innerHTML =
        '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
      bar.appendChild(helpBtn);

      if (thread.verifiable) {
        saveRevBtn = document.createElement('button');
        saveRevBtn.type = 'button';
        saveRevBtn.className = 'btn btn-primary small-btn';
        saveRevBtn.textContent = 'Save Revision';
        saveRevBtn.hidden = true;
        bar.appendChild(saveRevBtn);
      }
    }

    const statsPill = document.createElement('span');
    statsPill.className = 'docs-stats-pill';
    const updateDocStatsPill = (txt) => window.ThreadsMdEditor.updateStatsPill(statsPill, txt);
    updateDocStatsPill(activeMsg.text || '');
    bar.appendChild(statsPill);

    const lintPill = buildLintPill(activeMsg.text || '');
    bar.appendChild(lintPill);

    let liveTaRef = null;
    let updateOutline = () => {};
    if (hooks.onExportPdf && activeMsg.text) {
      const pdfBtn = document.createElement('button');
      pdfBtn.type = 'button';
      pdfBtn.className = 'docs-inline-pill docs-pdf-btn';
      pdfBtn.textContent = '🖨 PDF';
      pdfBtn.title = 'Print or save as clean PDF';
      pdfBtn.addEventListener('click', () => {
        const md = liveTaRef ? liveTaRef.value : activeMsg.text || '';
        const cleanMd = window.ThreadsMessageView && window.ThreadsMessageView.getRenderedNodeText
          ? window.ThreadsMessageView.getRenderedNodeText(activeMsg, md)
          : md;
        hooks.onExportPdf(thread, { ...activeMsg, text: cleanMd });
      });
      bar.appendChild(pdfBtn);
    }
    if (hooks.onExportMarkdown && activeMsg.text) {
      const mdBtn = document.createElement('button');
      mdBtn.type = 'button';
      mdBtn.className = 'docs-inline-pill docs-md-btn';
      mdBtn.textContent = '⬇ .md';
      mdBtn.title = 'Download this node as a .md file';
      mdBtn.addEventListener('click', () => {
        const md = liveTaRef ? liveTaRef.value : activeMsg.text || '';
        const cleanMd = window.ThreadsMessageView && window.ThreadsMessageView.getRenderedNodeText
          ? window.ThreadsMessageView.getRenderedNodeText(activeMsg, md)
          : md;
        hooks.onExportMarkdown(thread, { ...activeMsg, text: cleanMd });
      });
      bar.appendChild(mdBtn);
    }
    if (hooks.onCopyForAi && activeMsg.text) {
      const aiBtn = document.createElement('button');
      aiBtn.type = 'button';
      aiBtn.className = 'docs-inline-pill';
      aiBtn.textContent = '🤖 AI';
      aiBtn.title = 'Copy node + highlights as context for AI';
      aiBtn.addEventListener('click', () => {
        hooks.onCopyForAi(thread, activeMsg);
      });
      bar.appendChild(aiBtn);
    }

    if (bar.childElementCount > 0) card.appendChild(bar);

    if (Array.isArray(activeMsg.attachments) && activeMsg.attachments.length > 0) {
      const inlineText = String(activeMsg.text || '');
      const nonInlineAtts = activeMsg.attachments.filter(
        (att) => !att.inline && !inlineText.includes(`(media:${att.id})`)
      );
      if (nonInlineAtts.length > 0) {
        const attWrap = document.createElement('div');
        attWrap.className = 'message-attachments';
        for (const att of nonInlineAtts) {
          attWrap.appendChild(hooks.createAttachmentElement(att));
        }
        card.appendChild(attWrap);
      }
    }

    if (canEdit && !splitPreview) {
      const ta = document.createElement('textarea');
      liveTaRef = ta;
      ta.className = 'docs-inline-editor';
      ta.setAttribute('translate', 'no');
      ta.value = activeMsg.text || '';
      ta.placeholder = 'Write here, type / for commands, or paste an image...';
      ta.addEventListener('input', () => {
        updateDocStatsPill(ta.value);
        updateLintPill(lintPill, ta.value);
        updateOutline(ta.value);
        if (!thread.verifiable) {
          const realMsg = thread.messages.find((x) => x.id === activeMsg.id);
          if (!realMsg) return;
          realMsg.text = ta.value;
          realMsg.editedAt = Date.now();
          thread.updatedAt = realMsg.editedAt;
          const bubbleText = el.messagesList.querySelector(
            `.message-row[data-message-id="${CSS.escape(activeMsg.id)}"] .message-text`
          );
          if (bubbleText) {
            bubbleText.replaceChildren();
            window.ThreadsUI.renderMarkdown(bubbleText, ta.value);
            if (window.ThreadsMessageView && window.ThreadsMessageView.enhanceInlineDrawings) {
              window.ThreadsMessageView.enhanceInlineDrawings(bubbleText, {
                attachments: Array.isArray(realMsg.attachments) ? realMsg.attachments : [],
                readOnly: isReadOnlyThread,
                onOpenLightbox: hooks.openLightbox,
                onEditDrawing: hooks.onEditDrawing ? (att) => hooks.onEditDrawing(realMsg, att) : null,
              });
            }
          }
          clearTimeout(docsAutoSaveTimer);
          docsAutoSaveTimer = setTimeout(() => {
            hooks.persistState();
            hooks.renderThreadList();
          }, 400);
        } else if (saveRevBtn) {
          saveRevBtn.hidden = ta.value === (activeMsg.text || '');
        }
      });
      if (saveRevBtn) {
        saveRevBtn.addEventListener('click', async () => {
          const revCheck = await hooks.checkBrowseListingEditable(thread, activeMsg.id);
          if (revCheck.locked) {
            hooks.showToast('Announcement can only be edited while it is open');
            return;
          }
          const ident = await hooks.ensureIdentity();
          const revNode = await window.ThreadsChain.createSignedNode({
            thread,
            identity: ident,
            text: ta.value,
            kind: 'revision',
            revises: activeMsg.id,
            id: createId(),
          });
          thread.messages.push(revNode);
          thread.updatedAt = revNode.createdAt;
          await hooks.persistState();
          if (thread.sync) hooks.syncPushThread(thread);
          const syncedBrowse = await hooks.updateBrowseListingFromRevision(thread, activeMsg.id, ta.value, revCheck.existing);
          hooks.renderThreadList();
          hooks.renderMessages(thread, { scrollToBottom: false });
          renderSplitEditorPane(thread);
          if (syncedBrowse.published) hooks.showToast('✓ Revision saved & published to Browse!');
          else if (syncedBrowse.updated) hooks.showToast('✓ Signed revision saved & Browse card updated');
          else if (!syncedBrowse.failed) hooks.showToast('✓ Signed revision saved');
        });
      }
      card.appendChild(ta);
      attachSplitEditor(card, bar, ta, thread, activeMsg);
      requestAnimationFrame(() => {
        const hasSel = Boolean(window.getSelection && String(window.getSelection()).trim().length > 0);
        const studyBusy = Boolean(
          (window.ThreadsStudyLayer && window.ThreadsStudyLayer.isToolbarOpen && window.ThreadsStudyLayer.isToolbarOpen()) ||
          (window.ThreadsStudyLayer && window.ThreadsStudyLayer.isModalOpen && window.ThreadsStudyLayer.isModalOpen()) ||
          (document.activeElement && document.activeElement.closest && document.activeElement.closest('.study-note-panel'))
        );
        if (!hasSel && !studyBusy) ta.focus();
      });
    } else {
      const kindBadge = window.ThreadsMessageView && window.ThreadsMessageView.buildKindBadge
        ? window.ThreadsMessageView.buildKindBadge(activeMsg)
        : null;
      if (kindBadge) card.appendChild(kindBadge);

      const displayText = window.ThreadsMessageView && window.ThreadsMessageView.getRenderedNodeText
        ? window.ThreadsMessageView.getRenderedNodeText(activeMsg, activeMsg.text || '')
        : (activeMsg.text || '');

      if (displayText) {
        const textEl = document.createElement('div');
        textEl.className = 'message-text';
        textEl.setAttribute('translate', 'no');
        const renderOpts =
          !thread.verifiable && canEdit
            ? {
                onToggleChecklist: async (taskIdx, checked) => {
                  const realMsg = thread.messages.find((x) => x.id === activeMsg.id);
                  if (!realMsg) return;
                  realMsg.text = toggleChecklistItemInMarkdown(realMsg.text || '', taskIdx, checked);
                  realMsg.editedAt = Date.now();
                  thread.updatedAt = realMsg.editedAt;
                  activeMsg.text = realMsg.text;
                  await hooks.persistState();
                  hooks.renderMessages(thread, { scrollToBottom: false });
                },
              }
            : { checklistKey: `${thread.id}:${activeMsg.id}` };
        window.ThreadsUI.renderMarkdown(textEl, displayText, renderOpts);
        if (window.ThreadsMessageView && window.ThreadsMessageView.enhanceInlineDrawings) {
          window.ThreadsMessageView.enhanceInlineDrawings(textEl, {
            attachments: Array.isArray(activeMsg.attachments) ? activeMsg.attachments : [],
            readOnly: isReadOnlyThread,
            onOpenLightbox: hooks.openLightbox,
            onEditDrawing: hooks.onEditDrawing ? (att) => hooks.onEditDrawing(activeMsg, att) : null,
          });
        }
        card.appendChild(textEl);
      }

      if (
        thread.verifiable &&
        activeMsg.kind === 'poll' &&
        window.ThreadsChain &&
        window.ThreadsChain.computeVoteSummary &&
        window.ThreadsMessageView &&
        window.ThreadsMessageView.buildVotePanel
      ) {
        card.appendChild(
          window.ThreadsMessageView.buildVotePanel(thread, activeMsg, myFpLower, hooks.voteActions || {})
        );
      }

      if (window.ThreadsMessageView && window.ThreadsMessageView.buildQuickReplyRow) {
        const qrRow = window.ThreadsMessageView.buildQuickReplyRow(thread, activeMsg, {
          onQuickReply: hooks.onQuickReply,
        });
        if (qrRow) card.appendChild(qrRow);
      }
    }

    el.splitEditorPane.appendChild(card);
    updateOutline = mountDocOutlineRail(el.splitEditorPane, card, activeMsg.text || '', () => liveTaRef);
    if (activeMsg.id !== lastNotifiedSplitId) {
      lastNotifiedSplitId = activeMsg.id;
      if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.setActiveMessageId) {
        window.ThreadsStudyLayer.setActiveMessageId(activeMsg.id);
      }
    }
    if ((!canEdit || splitPreview) && activeMsg.text && window.ThreadsStudyLayer && window.ThreadsStudyLayer.decorateSplitCard) {
      window.ThreadsStudyLayer.decorateSplitCard(card, thread, activeMsg);
    }
  }

  function init(configHooks) {
    hooks = configHooks;
  }

  window.ThreadsSplitEditor = {
    init,
    getSplitNodeId,
    setSplitNode,
    setSplitNewDraft,
    closeSplitEditorPane,
    handleSplitPaneImagePaste,
    renderSplitEditorPane,
  };
})();
