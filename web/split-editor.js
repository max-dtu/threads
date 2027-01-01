(() => {
  'use strict';

  // Pure View for the desktop Split Editor pane.
  // Never mutates state directly, never calls persistState() or syncPushThread(),
  // and never queries message bubble DOM — delegates all mutations via hooks callbacks.
  let hooks = null;
  let splitNodeId = null;
  let splitPreview = true;
  let splitNewDraft = false;
  let mobileChapterFocus = false;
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
        if (realMsgId && hooks.onSaveMarkupAttachment) {
          await hooks.onSaveMarkupAttachment(thread, realMsgId, att, nextFile);
        }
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
        if (!hooks.onInsertSplitMedia) return;
        await hooks.onInsertSplitMedia(thread, targetMsg ? targetMsg.id : splitNodeId, {
          text,
          metas,
          onCreated: (createdId) => {
            splitNewDraft = false;
            splitPreview = false;
            splitNodeId = createdId;
          },
        });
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

  function isMobileChapterMode() {
    return Boolean(mobileChapterFocus && typeof window !== 'undefined' && window.innerWidth < 1025);
  }

  function openMobileChapter(msgId, thread) {
    if (!msgId || !thread) return;
    if (hooks && hooks.flushReadingPos) hooks.flushReadingPos();
    mobileChapterFocus = true;
    splitNodeId = msgId;
    splitNewDraft = false;
    splitPreview = true;
    if (hooks && hooks.onActiveChapterChange) {
      hooks.onActiveChapterChange({ threadId: thread.id, msgId, mobileFocus: true });
    }
    renderSplitEditorPane(thread);
  }

  function exitMobileChapter(thread) {
    if (hooks && hooks.flushReadingPos) hooks.flushReadingPos();
    mobileChapterFocus = false;
    if (hooks && hooks.onActiveChapterChange) {
      hooks.onActiveChapterChange({ threadId: thread ? thread.id : null, msgId: null, mobileFocus: false });
    }
    renderSplitEditorPane(thread);
  }

  function closeSplitEditorPane() {
    destroySplitSlash();
    splitNodeId = null;
    splitPreview = true;
    splitNewDraft = false;
    mobileChapterFocus = false;
    if (!hooks) return;
    const { el } = hooks;
    if (el.chatWorkspace) {
      el.chatWorkspace.classList.remove('is-split');
      el.chatWorkspace.classList.remove('is-chapter-focus');
    }
    if (el.threadView) {
      el.threadView.classList.remove('is-chapter-focus');
    }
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
    const { value: updatedText } = window.ThreadsMdEditor.insertAtCursor(taEl, res.tags.join('\n'));
    if (hooks.onInsertSplitMedia) {
      await hooks.onInsertSplitMedia(thread, targetMsg ? targetMsg.id : splitNodeId, {
        text: updatedText,
        metas: res.metas,
        onCreated: (createdId) => {
          splitNewDraft = false;
          splitPreview = false;
          splitNodeId = createdId;
        },
      });
    }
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
    const prevScrollTop = el.splitEditorPane.scrollTop;
    const prevNodeId = lastNotifiedSplitId;
    const pendingScrollTarget = hooks && hooks.getPendingScrollTarget
      ? hooks.getPendingScrollTarget(el.splitEditorPane)
      : null;
    if (hooks && hooks.suppressReadingScrollSave) {
      hooks.suppressReadingScrollSave(180);
    }
    const isBigScreen = window.innerWidth >= 1025;
    const isMobileFocus = !isBigScreen && mobileChapterFocus;
    if ((!isBigScreen && !isMobileFocus) || !thread || hooks.getActiveThreadTab() !== 'messages') {
      el.chatWorkspace.classList.remove('is-split');
      el.chatWorkspace.classList.remove('is-chapter-focus');
      if (el.threadView) el.threadView.classList.remove('is-chapter-focus');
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
      const isCourse = Boolean(
        thread.listingCategory === 'course' || String(thread.listingId || '').startsWith('course-')
      );
      if (isCourse) {
        const firstChapter = displayMessages.find((m) => m && m.kind !== 'system') || displayMessages[0];
        splitNodeId = firstChapter.id;
      } else {
        splitNodeId = displayMessages[displayMessages.length - 1].id;
      }
    }
    const activeMsg = !splitNewDraft && splitNodeId ? displayMessages.find((m) => m.id === splitNodeId) : null;
    if (isMobileFocus && !activeMsg) {
      mobileChapterFocus = false;
      el.chatWorkspace.classList.remove('is-chapter-focus');
      if (el.threadView) el.threadView.classList.remove('is-chapter-focus');
      destroyOutlineScroll(el.splitEditorPane);
      el.splitEditorPane.classList.remove('has-doc-outline');
      el.splitEditorPane.hidden = true;
      el.splitEditorPane.replaceChildren();
      return;
    }
    if (!activeMsg) {
      const signingIdentityDraft = hooks.getSigningIdentity();
      const myFpDraft = (signingIdentityDraft && signingIdentityDraft.fingerprint ? signingIdentityDraft.fingerprint : '').toLowerCase();
      const canPostDraft = window.ThreadsDomain && window.ThreadsDomain.canMemberPost
        ? (!thread.verifiable || window.ThreadsDomain.canMemberPost(thread, myFpDraft))
        : !(thread.sync && thread.sync.readOnly);
      const isReadOnlyThread = Boolean((thread.sync && thread.sync.readOnly) || !canPostDraft);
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
            if (hooks.onCreateLocalNode) {
              hooks.onCreateLocalNode(thread, {
                text: ta.value,
                onCreated: (createdId) => {
                  splitNewDraft = false;
                  splitPreview = false;
                  splitNodeId = createdId;
                },
              });
            }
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
      (window.ThreadsDomain && window.ThreadsDomain.canMemberEditNode
        ? window.ThreadsDomain.canMemberEditNode(thread, myFpLower, activeMsg)
        : (!isReadOnlyThread && (thread.collabMode === 'edit' || (myFpLower && ownerFpLower && myFpLower === ownerFpLower))));

    if (isMobileFocus) {
      el.chatWorkspace.classList.remove('is-split');
      el.chatWorkspace.classList.add('is-chapter-focus');
      if (el.threadView) el.threadView.classList.add('is-chapter-focus');
    } else {
      el.chatWorkspace.classList.remove('is-chapter-focus');
      if (el.threadView) el.threadView.classList.remove('is-chapter-focus');
      el.chatWorkspace.classList.add('is-split');
    }
    el.splitEditorPane.hidden = false;
    el.splitEditorPane.replaceChildren();
    el.messagesList.querySelectorAll('.message-row').forEach((r) => {
      r.classList.toggle('is-split-active', r.dataset.messageId === splitNodeId);
    });

    let saveRevBtn = null;
    if (isMobileFocus) {
      const activeIdx = displayMessages.findIndex((m) => m.id === activeMsg.id);
      const focusBar = document.createElement('div');
      focusBar.className = 'chapter-focus-bar';

      const leftGrp = document.createElement('div');
      leftGrp.className = 'chapter-focus-left';

      const backBtn = document.createElement('button');
      backBtn.id = 'chapter-focus-back-btn';
      backBtn.type = 'button';
      backBtn.className = 'icon-btn chapter-focus-back-btn';
      backBtn.setAttribute('aria-label', 'Back to chapters');
      backBtn.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>';
      const backLabel = document.createElement('span');
      backLabel.textContent = 'Chapters';
      backBtn.appendChild(backLabel);
      backBtn.addEventListener('click', () => exitMobileChapter(thread));
      leftGrp.appendChild(backBtn);

      let centerSlot;
      if (displayMessages.length > 1) {
        centerSlot = document.createElement('div');
        centerSlot.className = 'chapter-focus-nav';

        const prevStep = document.createElement('button');
        prevStep.id = 'chapter-focus-prev-btn';
        prevStep.type = 'button';
        prevStep.className = 'icon-btn chapter-focus-step-btn';
        prevStep.textContent = '‹';
        prevStep.setAttribute('aria-label', 'Previous chapter');
        prevStep.disabled = activeIdx <= 0;
        prevStep.addEventListener('click', () => {
          if (activeIdx <= 0) return;
          if (hooks && hooks.flushReadingPos) hooks.flushReadingPos();
          splitNodeId = displayMessages[activeIdx - 1].id;
          splitPreview = true;
          renderSplitEditorPane(thread);
        });

        const counter = document.createElement('span');
        counter.className = 'chapter-focus-counter';
        counter.textContent = `${activeIdx + 1} / ${displayMessages.length}`;

        const nextStep = document.createElement('button');
        nextStep.id = 'chapter-focus-next-btn';
        nextStep.type = 'button';
        nextStep.className = 'icon-btn chapter-focus-step-btn';
        nextStep.textContent = '›';
        nextStep.setAttribute('aria-label', 'Next chapter');
        nextStep.disabled = activeIdx < 0 || activeIdx >= displayMessages.length - 1;
        nextStep.addEventListener('click', () => {
          if (activeIdx < 0 || activeIdx >= displayMessages.length - 1) return;
          if (hooks && hooks.flushReadingPos) hooks.flushReadingPos();
          splitNodeId = displayMessages[activeIdx + 1].id;
          splitPreview = true;
          renderSplitEditorPane(thread);
        });

        centerSlot.append(prevStep, counter, nextStep);
      } else {
        centerSlot = document.createElement('span');
      }

      const rightGrp = document.createElement('div');
      rightGrp.className = 'chapter-focus-right';

      if (canEdit) {
        if (thread.verifiable && !splitPreview) {
          saveRevBtn = document.createElement('button');
          saveRevBtn.type = 'button';
          saveRevBtn.className = 'btn btn-primary small-btn';
          saveRevBtn.textContent = 'Save Revision';
          saveRevBtn.hidden = true;
          rightGrp.appendChild(saveRevBtn);
        }
        const prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'docs-inline-pill';
        prevBtn.setAttribute('aria-pressed', splitPreview ? 'true' : 'false');
        prevBtn.textContent = splitPreview ? 'Write' : 'Preview';
        prevBtn.addEventListener('click', () => {
          splitPreview = !splitPreview;
          renderSplitEditorPane(thread);
        });
        rightGrp.appendChild(prevBtn);
      }

      const findOpen = Boolean(hooks && hooks.isThreadFindOpen && hooks.isThreadFindOpen());
      const findBtn = document.createElement('button');
      findBtn.id = 'chapter-focus-find-btn';
      findBtn.type = 'button';
      findBtn.className = `icon-btn chapter-focus-find-btn${findOpen ? ' is-active' : ''}`;
      findBtn.setAttribute('aria-label', 'Find');
      findBtn.setAttribute('aria-pressed', String(findOpen));
      findBtn.title = 'Find in chapter or all chapters';
      findBtn.innerHTML =
        '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';
      findBtn.addEventListener('click', () => {
        if (hooks && hooks.onToggleThreadFind) {
          hooks.onToggleThreadFind({ defaultScope: 'chapter' });
        }
      });
      rightGrp.appendChild(findBtn);

      const studyOpen = Boolean(
        window.ThreadsStudyLayer &&
        window.ThreadsStudyLayer.getOpenStudyThreadId &&
        window.ThreadsStudyLayer.getOpenStudyThreadId()
      );
      const studyBtn = document.createElement('button');
      studyBtn.id = 'chapter-focus-study-btn';
      studyBtn.type = 'button';
      studyBtn.className = `icon-btn chapter-focus-study-btn${studyOpen ? ' is-active' : ''}`;
      studyBtn.setAttribute('aria-label', 'Study Thread');
      studyBtn.setAttribute('aria-pressed', String(studyOpen));
      studyBtn.title = 'Study Thread (Split Notes & Highlights)';
      studyBtn.innerHTML =
        '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>';
      studyBtn.addEventListener('click', () => {
        if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.toggleNotebook) {
          window.ThreadsStudyLayer.toggleNotebook(thread);
        }
      });
      rightGrp.appendChild(studyBtn);

      focusBar.append(leftGrp, centerSlot, rightGrp);
      el.splitEditorPane.appendChild(focusBar);
    }

    const isFlatMobileReading = isMobileFocus && (!canEdit || splitPreview);
    const card = document.createElement('article');
    card.className = isFlatMobileReading ? 'docs-page-card message-text' : 'docs-page-card';
    card.dataset.messageId = activeMsg.id;
    if (isFlatMobileReading) card.setAttribute('translate', 'no');

    let bar = null;
    let updateDocStatsPill = () => {};
    let lintPill = null;
    let liveTaRef = null;
    let updateOutline = () => {};

    if (!isMobileFocus) {
      bar = document.createElement('div');
      bar.className = 'docs-inline-bar';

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
      updateDocStatsPill = (txt) => window.ThreadsMdEditor.updateStatsPill(statsPill, txt);
      updateDocStatsPill(activeMsg.text || '');
      bar.appendChild(statsPill);

      lintPill = buildLintPill(activeMsg.text || '');
      bar.appendChild(lintPill);

      if (activeMsg.text) {
        const findOpenDesk = Boolean(hooks && hooks.isThreadFindOpen && hooks.isThreadFindOpen());
        const docsFindBtn = document.createElement('button');
        docsFindBtn.id = 'docs-find-btn';
        docsFindBtn.type = 'button';
        docsFindBtn.className = `docs-inline-pill docs-find-btn${findOpenDesk ? ' is-active' : ''}`;
        docsFindBtn.setAttribute('aria-label', 'Find in chapter or thread');
        docsFindBtn.setAttribute('aria-pressed', String(findOpenDesk));
        docsFindBtn.title = 'Find (Ctrl/Cmd+F)';
        docsFindBtn.innerHTML =
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';
        docsFindBtn.addEventListener('click', () => {
          if (hooks && hooks.onToggleThreadFind) {
            hooks.onToggleThreadFind({ defaultScope: 'chapter' });
          }
        });
        bar.appendChild(docsFindBtn);
      }

      const menuBtn = document.createElement('button');
      menuBtn.id = 'docs-node-menu-btn';
      menuBtn.type = 'button';
      menuBtn.className = 'docs-inline-pill docs-node-menu-btn node-menu-btn';
      menuBtn.setAttribute('aria-label', 'Node options');
      menuBtn.setAttribute('aria-haspopup', 'menu');
      menuBtn.title = 'Node options';
      menuBtn.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="5" r="1"></circle><circle cx="12" cy="12" r="1"></circle><circle cx="12" cy="19" r="1"></circle></svg>';
      menuBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (hooks && hooks.onOpenNodeMenu) {
          hooks.onOpenNodeMenu(activeMsg.id, menuBtn);
        }
      });
      bar.appendChild(menuBtn);

      if (bar.childElementCount > 0) card.appendChild(bar);
    }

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
        if (lintPill) updateLintPill(lintPill, ta.value);
        updateOutline(ta.value);
        if (!thread.verifiable) {
          if (hooks.onUpdateLocalNodeText) {
            hooks.onUpdateLocalNodeText(thread, activeMsg.id, ta.value);
          }
        } else if (saveRevBtn) {
          saveRevBtn.hidden = ta.value === (activeMsg.text || '');
        }
      });
      if (saveRevBtn) {
        saveRevBtn.addEventListener('click', async () => {
          if (hooks.onSaveVerifiableRevision) {
            await hooks.onSaveVerifiableRevision(thread, activeMsg.id, ta.value);
          }
        });
      }
      card.appendChild(ta);
      if (bar) attachSplitEditor(card, bar, ta, thread, activeMsg);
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
        const textTarget = isFlatMobileReading ? card : document.createElement('div');
        if (!isFlatMobileReading) {
          textTarget.className = 'message-text';
          textTarget.setAttribute('translate', 'no');
        }
        const renderOpts =
          !thread.verifiable && canEdit
            ? {
                onToggleChecklist: async (taskIdx, checked) => {
                  if (!hooks.onToggleLocalChecklist) return;
                  const nextText = toggleChecklistItemInMarkdown(activeMsg.text || '', taskIdx, checked);
                  await hooks.onToggleLocalChecklist(thread, activeMsg.id, nextText);
                },
              }
            : { checklistKey: `${thread.id}:${activeMsg.id}` };
        window.ThreadsUI.renderMarkdown(textTarget, displayText, renderOpts);
        if (window.ThreadsMessageView && window.ThreadsMessageView.enhanceInlineDrawings) {
          window.ThreadsMessageView.enhanceInlineDrawings(textTarget, {
            attachments: Array.isArray(activeMsg.attachments) ? activeMsg.attachments : [],
            readOnly: isReadOnlyThread,
            onOpenLightbox: hooks.openLightbox,
            onEditDrawing: hooks.onEditDrawing ? (att) => hooks.onEditDrawing(activeMsg, att) : null,
          });
        }
        if (!isFlatMobileReading) card.appendChild(textTarget);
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
    if (isMobileFocus) {
      destroyOutlineScroll(el.splitEditorPane);
      el.splitEditorPane.classList.remove('has-doc-outline');
    } else {
      updateOutline = mountDocOutlineRail(el.splitEditorPane, card, activeMsg.text || '', () => liveTaRef);
    }
    if (prevNodeId === activeMsg.id && Number.isFinite(pendingScrollTarget) && pendingScrollTarget > 0) {
      if (hooks && hooks.restoreScrollElement) {
        hooks.restoreScrollElement(el.splitEditorPane, pendingScrollTarget);
      } else {
        el.splitEditorPane.scrollTop = pendingScrollTarget;
      }
    } else if (prevNodeId === activeMsg.id && prevScrollTop > 0) {
      el.splitEditorPane.scrollTop = prevScrollTop;
    } else {
      const savedTop = hooks && hooks.getSavedChapterScroll
        ? hooks.getSavedChapterScroll(thread.id, activeMsg.id)
        : null;
      if (Number.isFinite(savedTop) && savedTop > 0) {
        if (hooks && hooks.restoreScrollElement) {
          hooks.restoreScrollElement(el.splitEditorPane, savedTop);
        } else {
          el.splitEditorPane.scrollTop = savedTop;
        }
      } else {
        el.splitEditorPane.scrollTop = 0;
      }
    }
    if (hooks && hooks.onActiveChapterChange) {
      hooks.onActiveChapterChange({ threadId: thread.id, msgId: activeMsg.id, mobileFocus: isMobileFocus });
    }
    if (activeMsg.id !== lastNotifiedSplitId) {
      lastNotifiedSplitId = activeMsg.id;
      if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.setActiveMessageId) {
        window.ThreadsStudyLayer.setActiveMessageId(activeMsg.id);
      }
    }
    if ((!canEdit || splitPreview) && activeMsg.text && window.ThreadsStudyLayer && window.ThreadsStudyLayer.decorateSplitCard) {
      window.ThreadsStudyLayer.decorateSplitCard(card, thread, activeMsg);
    }
    if (hooks && hooks.onAfterSplitRender) {
      hooks.onAfterSplitRender(thread, activeMsg);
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
    isMobileChapterMode,
    openMobileChapter,
    exitMobileChapter,
    closeSplitEditorPane,
    handleSplitPaneImagePaste,
    renderSplitEditorPane,
  };
})();
