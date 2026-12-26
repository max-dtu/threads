(() => {
  'use strict';

  // Desktop split-pane Markdown node editor controller.
  let hooks = null;
  let splitNodeId = null;
  let splitPreview = false;
  let splitNewDraft = false;
  let docsAutoSaveTimer = null;
  let activeSplitSlash = null;
  let refreshSplitInlineMediaBar = null;

  function destroySplitSlash() {
    if (activeSplitSlash) {
      activeSplitSlash.destroy();
      activeSplitSlash = null;
    }
    refreshSplitInlineMediaBar = null;
  }

  function attachSplitInlineMediaBar(card, barAnchor, ta, thread, targetMsg) {
    const inlineBar = document.createElement('div');
    inlineBar.className = 'inline-media-bar is-split-bar';
    inlineBar.hidden = true;
    card.insertBefore(inlineBar, barAnchor.nextSibling);

    const refresh = () => {
      if (!hooks || !window.ThreadsDomain || !window.ThreadsDomain.extractMediaIdAtCursor) {
        inlineBar.hidden = true;
        return;
      }
      if (thread.sync && thread.sync.readOnly) {
        inlineBar.hidden = true;
        return;
      }
      const mediaId = window.ThreadsDomain.extractMediaIdAtCursor(ta.value, ta.selectionStart);
      if (!mediaId) {
        inlineBar.hidden = true;
        inlineBar.replaceChildren();
        return;
      }
      const realMsgId = targetMsg ? targetMsg.id : splitNodeId;
      const realMsg = realMsgId ? thread.messages.find((x) => x.id === realMsgId) : null;
      const att =
        realMsg && Array.isArray(realMsg.attachments)
          ? realMsg.attachments.find((a) => a && a.id === mediaId && a.kind === 'image')
          : null;
      if (!att) {
        inlineBar.hidden = true;
        inlineBar.replaceChildren();
        return;
      }

      inlineBar.replaceChildren();
      const reqId = `${Date.now()}-${Math.random()}`;
      inlineBar.dataset.reqId = reqId;
      const info = document.createElement('div');
      info.className = 'inline-media-bar-info';
      const thumb = document.createElement('img');
      thumb.className = 'inline-media-bar-thumb';
      thumb.alt = att.name || 'Image';
      thumb.hidden = true;
      info.appendChild(thumb);
      if (typeof window.__threadsResolveMedia === 'function') {
        Promise.resolve(window.__threadsResolveMedia(att.id))
          .then((resolved) => {
            if (!resolved || inlineBar.dataset.reqId !== reqId) return;
            thumb.src = resolved;
            thumb.hidden = false;
          })
          .catch(() => {});
      }
      const label = document.createElement('span');
      label.className = 'inline-media-bar-label';
      label.textContent = att.name || 'Image';
      info.appendChild(label);

      const actions = document.createElement('div');
      actions.className = 'inline-media-bar-actions';

      if (window.ThreadsDrawing) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-primary small-btn inline-media-edit-btn';
        editBtn.textContent = att.drawingData ? '✎ Edit Drawing' : '✎ Edit / Blur';
        editBtn.addEventListener('click', async () => {
          if (att.drawingData && hooks.onEditDrawing) {
            hooks.onEditDrawing(realMsg, att);
            return;
          }
          const blob = await window.ThreadsStorage.getMediaBlob(att.id);
          if (!blob) {
            hooks.showToast('Image data not found locally');
            return;
          }
          const url = URL.createObjectURL(blob);
          window.ThreadsDrawing.open({
            backgroundImageUrl: url,
            title: 'Markup Photo',
            submitLabel: 'Apply Markup',
            onSave: async (nextFile) => {
              await window.ThreadsStorage.saveMedia(
                {
                  id: att.id,
                  name: att.name,
                  mime: nextFile.type || 'image/png',
                  size: nextFile.size,
                  kind: att.kind || 'image',
                  inline: Boolean(att.inline),
                },
                nextFile
              );
              att.drawingData = null;
              att.size = nextFile.size;
              att.mime = nextFile.type || 'image/png';
              realMsg.editedAt = Date.now();
              thread.updatedAt = realMsg.editedAt;
              URL.revokeObjectURL(url);
              await hooks.persistState();
              hooks.renderMessages(thread, { scrollToBottom: false });
              renderSplitEditorPane(thread);
              hooks.showToast('✓ Markup saved');
            },
          });
        });
        actions.appendChild(editBtn);
      }

      inlineBar.append(info, actions);
      inlineBar.hidden = false;
    };

    ta.addEventListener('input', refresh);
    ta.addEventListener('keyup', refresh);
    ta.addEventListener('click', refresh);
    ta.addEventListener('focus', refresh);
    refreshSplitInlineMediaBar = refresh;
    refresh();
  }

  function attachSplitSlashMenu(card, ta, thread, targetMsg) {
    destroySplitSlash();
    if (!window.ThreadsSlashMenu || !window.ThreadsSlashMenu.attach) return;
    const { createId } = window.ThreadsDomain;
    const menuEl = document.createElement('div');
    menuEl.className = 'slash-menu is-split-editor';
    menuEl.setAttribute('role', 'listbox');
    menuEl.setAttribute('aria-label', 'Slash commands');
    menuEl.hidden = true;
    card.appendChild(menuEl);

    activeSplitSlash = window.ThreadsSlashMenu.attach({
      textarea: ta,
      menuEl,
      isVerifiable: () => false,
      onRunCommand: (cmd, helper) => {
        if (cmd.id === 'draw' && window.ThreadsDrawing) {
          if (thread.verifiable) {
            window.ThreadsDrawing.open();
            return;
          }
          window.ThreadsDrawing.open({
            onSave: async (file, drawingData) => {
              const now = Date.now();
              let realMsg = targetMsg ? thread.messages.find((x) => x.id === targetMsg.id) : null;
              const startVal = ta.value;
              const selStart = typeof ta.selectionStart === 'number' ? ta.selectionStart : startVal.length;
              const selEnd = typeof ta.selectionEnd === 'number' ? ta.selectionEnd : startVal.length;
              if (!realMsg) {
                realMsg = { id: createId(), text: startVal, createdAt: now, attachments: [] };
                thread.messages.push(realMsg);
                splitNewDraft = false;
                splitNodeId = realMsg.id;
              }
              if (!Array.isArray(realMsg.attachments)) realMsg.attachments = [];
              const attId = createId();
              const meta = {
                id: attId,
                name: file.name || `drawing-${now}.png`,
                mime: file.type || 'image/png',
                size: file.size || 0,
                kind: 'image',
                inline: true,
                ...(drawingData ? { drawingData } : {}),
              };
              await window.ThreadsStorage.saveMedia(meta, file);
              realMsg.attachments.push(meta);
              const mdTag = `![${meta.name.replace(/[\[\]]/g, '')}](media:${attId})`;
              const updatedText = `${startVal.slice(0, selStart)}${mdTag}${startVal.slice(selEnd)}`;
              realMsg.text = updatedText;
              realMsg.editedAt = now;
              thread.updatedAt = now;
              ta.value = updatedText;
              const newPos = selStart + mdTag.length;
              ta.setSelectionRange(newPos, newPos);
              await hooks.persistState();
              hooks.renderThreadList();
              hooks.updateThreadTabUI(thread);
              hooks.renderMessages(thread, { scrollToBottom: false });
              hooks.showToast('✓ Drawing inserted');
              if (refreshSplitInlineMediaBar) refreshSplitInlineMediaBar();
              requestAnimationFrame(() => ta.focus());
            },
          });
          return;
        }
        if (cmd.id === 'insert') {
          const prevInp = card.querySelector('.split-insert-file-input');
          if (prevInp) prevInp.remove();
          const inp = document.createElement('input');
          inp.type = 'file';
          inp.multiple = true;
          inp.className = 'split-insert-file-input';
          inp.hidden = true;
          inp.addEventListener('change', async () => {
            const picked = inp.files ? Array.from(inp.files) : [];
            inp.value = '';
            inp.remove();
            if (picked.length > 0) {
              await insertSplitPaneFiles(picked, thread, targetMsg, ta, { toastText: '✓ Inserted into node' });
            }
          });
          card.appendChild(inp);
          inp.click();
          return;
        }
        const snippet = window.ThreadsSlashMenu.buildDefaultSnippet(cmd.id);
        if (snippet) {
          helper.insertAtCursor(snippet);
          ta.dispatchEvent(new Event('input', { bubbles: true }));
        }
        ta.focus();
      },
    });
  }

  function getSplitNodeId() {
    return splitNodeId;
  }

  function setSplitNode(id, { isNewDraft = false, preview = false } = {}) {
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
    splitPreview = false;
    splitNewDraft = false;
    if (!hooks) return;
    const { el } = hooks;
    if (el.chatWorkspace) el.chatWorkspace.classList.remove('is-split');
    if (el.splitEditorPane) {
      el.splitEditorPane.hidden = true;
      el.splitEditorPane.replaceChildren();
    }
    if (el.messagesList) {
      el.messagesList.querySelectorAll('.message-row.is-split-active').forEach((r) => r.classList.remove('is-split-active'));
    }
  }

  async function insertSplitPaneFiles(fileList, thread, targetMsg, taEl, { toastText } = {}) {
    if (!hooks) return;
    const { createId, classifyFile, classifyMediaByNameOrMime, formatInlineMediaMarkdown } = window.ThreadsDomain;
    const maxBytes = 50 * 1024 * 1024;
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0) return;
    const validFiles = [];
    for (const f of files) {
      if (f.size > maxBytes) {
        hooks.showToast(`"${f.name}" exceeds 50 MB limit`);
        continue;
      }
      validFiles.push(f);
    }
    if (validFiles.length === 0) return;
    if (thread.verifiable) {
      hooks.addPendingFiles(validFiles);
      hooks.showToast('File attached to composer — send to add a signed node');
      return;
    }
    const now = Date.now();
    let realMsg = targetMsg ? thread.messages.find((x) => x.id === targetMsg.id) : null;
    if (!realMsg && splitNodeId) {
      realMsg = thread.messages.find((x) => x.id === splitNodeId) || null;
    }
    const startVal = taEl ? taEl.value : (realMsg && realMsg.text) || '';
    const selStart = taEl && typeof taEl.selectionStart === 'number' ? taEl.selectionStart : startVal.length;
    const selEnd = taEl && typeof taEl.selectionEnd === 'number' ? taEl.selectionEnd : startVal.length;
    if (!realMsg) {
      realMsg = { id: createId(), text: startVal, createdAt: now, attachments: [] };
      thread.messages.push(realMsg);
      splitNewDraft = false;
      splitNodeId = realMsg.id;
    }
    if (!Array.isArray(realMsg.attachments)) realMsg.attachments = [];
    const mdTags = [];
    for (const file of validFiles) {
      const kind = classifyFile ? classifyFile(file) : (file.type && file.type.startsWith('image/') ? 'image' : 'file');
      const attId = createId();
      const mediaType = classifyMediaByNameOrMime
        ? classifyMediaByNameOrMime(file.name, file.type)
        : (kind === 'image' ? 'image' : 'file');
      const isImg = mediaType === 'image';
      const ext = isImg ? (file.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '') : '';
      const name = file.name || (isImg ? `image-${Date.now()}.${ext}` : `file-${Date.now()}`);
      const meta = {
        id: attId,
        name,
        mime: file.type || (isImg ? 'image/png' : 'application/octet-stream'),
        size: file.size || 0,
        kind,
        inline: true,
      };
      await window.ThreadsStorage.saveMedia(meta, file);
      realMsg.attachments.push(meta);
      let dimTag = '';
      if (isImg) {
        try {
          const bmp = typeof createImageBitmap === 'function' ? await createImageBitmap(file) : null;
          if (bmp && bmp.width && bmp.height) {
            const w = bmp.width;
            const h = bmp.height;
            if (bmp.close) bmp.close();
            const ratio = (w / h).toFixed(2).replace(/\.00$/, '');
            dimTag = `|${w}x${h} (${ratio}:1)`;
          }
        } catch {
          // ignore if image dimensions cannot be read
        }
      }
      const tag = formatInlineMediaMarkdown
        ? formatInlineMediaMarkdown(name, attId, { mediaType, dimTag })
        : (isImg ? `![${name.replace(/[\[\]]/g, '')}${dimTag}](media:${attId})` : `[${name.replace(/[\[\]]/g, '')}](media:${attId})`);
      mdTags.push(tag);
    }
    if (mdTags.length > 0) {
      const insertText = mdTags.join('\n');
      const updatedText = `${startVal.slice(0, selStart)}${insertText}${startVal.slice(selEnd)}`;
      realMsg.text = updatedText;
      if (taEl) {
        taEl.value = updatedText;
        const newPos = selStart + insertText.length;
        taEl.setSelectionRange(newPos, newPos);
      }
    }
    realMsg.editedAt = now;
    thread.updatedAt = now;
    await hooks.persistState();
    hooks.renderThreadList();
    hooks.updateThreadTabUI(thread);
    hooks.renderMessages(thread, { scrollToBottom: false });
    if (refreshSplitInlineMediaBar) refreshSplitInlineMediaBar();
    hooks.showToast(toastText || '✓ Inserted inline as Markdown');
    if (taEl) requestAnimationFrame(() => taEl.focus());
  }

  async function handleSplitPaneImagePaste(ev, thread, targetMsg, taEl) {
    if (!hooks) return;
    const items = ev.clipboardData && ev.clipboardData.items ? Array.from(ev.clipboardData.items) : [];
    const imageFiles = items
      .filter((it) => it.kind === 'file' && it.type && it.type.startsWith('image/'))
      .map((it) => it.getAsFile())
      .filter(Boolean);
    if (imageFiles.length === 0) return;
    ev.preventDefault();
    await insertSplitPaneFiles(imageFiles, thread, targetMsg, taEl, {
      toastText: '✓ Pasted as Markdown & added to Gallery',
    });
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

        const ta = document.createElement('textarea');
        ta.className = 'docs-inline-editor';
        ta.setAttribute('translate', 'no');
        ta.placeholder = displayMessages.length > 0
          ? 'Start writing a new node, type / for commands, or paste an image...'
          : 'Start writing your first node, type / for commands...';
        card.appendChild(bar);
        card.appendChild(ta);
        attachSplitInlineMediaBar(card, bar, ta, thread, null);
        attachSplitSlashMenu(card, ta, thread, null);
        if (!thread.verifiable) {
          ta.addEventListener('paste', (ev) => handleSplitPaneImagePaste(ev, thread, null, ta));
          ta.addEventListener('input', () => {
            if (activeSplitSlash && activeSplitSlash.isOpen()) return;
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
            splitNodeId = firstMsg.id;
            hooks.persistState();
            hooks.renderThreadList();
            hooks.renderMessages(thread, { scrollToBottom: true });
          });
        } else {
          ta.addEventListener('paste', (ev) => handleSplitPaneImagePaste(ev, thread, null, ta));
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
        requestAnimationFrame(() => ta.focus());
      }
      el.splitEditorPane.appendChild(card);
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
      ta.className = 'docs-inline-editor';
      ta.setAttribute('translate', 'no');
      ta.value = activeMsg.text || '';
      ta.placeholder = 'Write here, type / for commands, or paste an image...';
      ta.addEventListener('paste', (ev) => handleSplitPaneImagePaste(ev, thread, activeMsg, ta));
      ta.addEventListener('input', () => {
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
      attachSplitInlineMediaBar(card, bar, ta, thread, activeMsg);
      attachSplitSlashMenu(card, ta, thread, activeMsg);
      requestAnimationFrame(() => ta.focus());
    } else if (activeMsg.text) {
      const textEl = document.createElement('div');
      textEl.className = 'message-text';
      textEl.setAttribute('translate', 'no');
      window.ThreadsUI.renderMarkdown(textEl, activeMsg.text);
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

    el.splitEditorPane.appendChild(card);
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
