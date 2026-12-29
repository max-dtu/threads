(() => {
  'use strict';

  // Shared Markdown editor controller reused across the desktop right-pane split
  // editor (split-editor.js), My Notebook study modal (study-layer.js), and
  // expanded composer helpers (app.js). Keeps slash commands (/draw, /insert,
  // snippets), offline media paste/upload, cursor insertion, image dimension
  // tags, inline image Edit/Blur bar, word stats, and heading jumps in one place.

  const DEFAULT_MAX_BYTES = 50 * 1024 * 1024;

  function insertAtCursor(textarea, text) {
    if (!textarea) return { value: '', pos: 0 };
    const str = String(text || '');
    const cur = textarea.value || '';
    const start = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : cur.length;
    const end = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : cur.length;
    const nextVal = `${cur.slice(0, start)}${str}${cur.slice(end)}`;
    const nextPos = start + str.length;
    textarea.value = nextVal;
    textarea.setSelectionRange(nextPos, nextPos);
    return { value: nextVal, pos: nextPos };
  }

  async function readImageDimTag(file) {
    if (!file || typeof createImageBitmap !== 'function') return '';
    try {
      const bmp = await createImageBitmap(file);
      if (bmp && bmp.width && bmp.height) {
        const w = bmp.width;
        const h = bmp.height;
        if (bmp.close) bmp.close();
        const ratio = (w / h).toFixed(2).replace(/\.00$/, '');
        return `|${w}x${h} (${ratio}:1)`;
      }
      if (bmp && bmp.close) bmp.close();
    } catch {
      // ignore if image dimensions cannot be read
    }
    return '';
  }

  function extractPastedImageFiles(ev) {
    const dt = ev && ev.clipboardData;
    if (!dt) return [];
    const items = dt.items ? Array.from(dt.items) : [];
    let imageFiles = items
      .filter((it) => it && it.kind === 'file' && it.type && it.type.startsWith('image/'))
      .map((it) => it.getAsFile())
      .filter(Boolean);
    if (imageFiles.length === 0 && dt.files) {
      imageFiles = Array.from(dt.files).filter((f) => f && f.type && f.type.startsWith('image/'));
    }
    return imageFiles;
  }

  function updateStatsPill(statsEl, markdown, { includeMinutes = true } = {}) {
    if (!statsEl) return;
    const st = window.ThreadsDomain && window.ThreadsDomain.computeDocStats
      ? window.ThreadsDomain.computeDocStats(markdown || '')
      : { words: 0, chars: 0, readingMinutes: 0 };
    const minPart = includeMinutes && st.readingMinutes > 0 ? ` · ${st.readingMinutes} min` : '';
    statsEl.textContent = `${st.words === 1 ? '1 word' : `${st.words} words`}${minPart}`;
    statsEl.title = `${st.words} words · ${st.chars} chars · ~${st.readingMinutes} min read`;
  }

  function jumpToHeading(hd, { textarea = null, previewEl = null } = {}) {
    if (!hd) return;
    if (textarea && Number.isFinite(hd.lineIndex)) {
      const lines = (textarea.value || '').split('\n');
      let pos = 0;
      for (let i = 0; i < hd.lineIndex && i < lines.length; i += 1) {
        pos += lines[i].length + 1;
      }
      textarea.focus();
      textarea.setSelectionRange(pos, pos);
      const ratio = lines.length > 1 ? hd.lineIndex / lines.length : 0;
      textarea.scrollTop = Math.max(0, Math.round(ratio * textarea.scrollHeight) - 24);
    }
    if (previewEl) {
      const domHeadings = previewEl.querySelectorAll('h1, h2, h3, h4');
      const target = domHeadings[hd.index] || Array.from(domHeadings).find((el) => el.textContent.trim() === hd.text);
      if (!target) return;
      if (target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      target.classList.remove('study-outline-pulse');
      void target.offsetWidth;
      target.classList.add('study-outline-pulse');
      setTimeout(() => target.classList.remove('study-outline-pulse'), 1300);
    }
  }

  async function saveInlineFiles(fileList, { maxBytes = DEFAULT_MAX_BYTES, createId, showToast, onIntercept } = {}) {
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0) return { tags: [], metas: [], intercepted: false };
    const validFiles = [];
    for (const f of files) {
      if (f.size > maxBytes) {
        if (showToast) showToast(`"${f.name}" exceeds 50 MB limit`);
        continue;
      }
      validFiles.push(f);
    }
    if (validFiles.length === 0) return { tags: [], metas: [], intercepted: false };
    if (typeof onIntercept === 'function' && onIntercept(validFiles)) {
      return { tags: [], metas: [], intercepted: true };
    }
    if (!window.ThreadsStorage || !window.ThreadsStorage.saveMedia) {
      return { tags: [], metas: [], intercepted: false };
    }
    const domain = window.ThreadsDomain || {};
    const makeId = typeof createId === 'function' ? createId : (domain.createId || (() => `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`));
    const tags = [];
    const metas = [];
    for (const file of validFiles) {
      const kind = domain.classifyFile
        ? domain.classifyFile(file)
        : (file.type && file.type.startsWith('image/') ? 'image' : 'file');
      const attId = makeId();
      const mediaType = domain.classifyMediaByNameOrMime
        ? domain.classifyMediaByNameOrMime(file.name, file.type)
        : (kind === 'image' ? 'image' : 'file');
      const isImg = mediaType === 'image';
      const ext = isImg ? ((file.type || 'image/png').split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '') : '';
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
      const dimTag = isImg ? await readImageDimTag(file) : '';
      const tag = domain.formatInlineMediaMarkdown
        ? domain.formatInlineMediaMarkdown(name, attId, { mediaType, dimTag })
        : (isImg ? `![${name.replace(/[\[\]]/g, '')}${dimTag}](media:${attId})` : `[${name.replace(/[\[\]]/g, '')}](media:${attId})`);
      tags.push(tag);
      metas.push(meta);
    }
    return { tags, metas, intercepted: false };
  }

  function isCursorOnImageTag(text, cursorPos) {
    const str = String(text || '');
    const pos = Math.max(0, Math.min(str.length, typeof cursorPos === 'number' ? cursorPos : str.length));
    const re = /!\[[^\]\n]*\]\(media:[^\s)]+\)/g;
    let m;
    while ((m = re.exec(str)) !== null) {
      if (pos >= m.index && pos <= m.index + m[0].length) return true;
    }
    return false;
  }

  async function openPhotoMarkup(att, { showToast, onSaved } = {}) {
    if (!att || !window.ThreadsDrawing || !window.ThreadsStorage || !window.ThreadsStorage.getMediaBlob) return;
    const blob = await window.ThreadsStorage.getMediaBlob(att.id);
    if (!blob) {
      if (showToast) showToast('Image data not found locally');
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
            name: att.name || 'image.png',
            mime: nextFile.type || 'image/png',
            size: nextFile.size,
            kind: att.kind || 'image',
            inline: true,
          },
          nextFile
        );
        URL.revokeObjectURL(url);
        if (typeof onSaved === 'function') await onSaved(nextFile);
        if (showToast) showToast('✓ Markup saved');
      },
    });
  }

  function attach(opts = {}) {
    const textarea = opts.textarea || null;
    if (!textarea) {
      return {
        insertText: () => {},
        insertFiles: async () => {},
        refreshInlineBar: () => {},
        isSlashOpen: () => false,
        closeSlash: () => {},
        destroy: () => {},
      };
    }

    const domain = window.ThreadsDomain || {};
    const makeId = typeof opts.createId === 'function' ? opts.createId : (domain.createId || (() => `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`));
    const showToast = typeof opts.showToast === 'function' ? opts.showToast : null;
    const isVerifiable = typeof opts.isVerifiable === 'function' ? opts.isVerifiable : () => false;
    const onDrawIntercept = typeof opts.onDrawIntercept === 'function' ? opts.onDrawIntercept : null;
    const onFilesIntercept = typeof opts.onFilesIntercept === 'function' ? opts.onFilesIntercept : null;
    const onMediaInserted = typeof opts.onMediaInserted === 'function' ? opts.onMediaInserted : null;
    const onSnippetInserted = typeof opts.onSnippetInserted === 'function' ? opts.onSnippetInserted : null;
    const pasteToastText = opts.pasteToastText || '✓ Image pasted';
    const insertToastText = opts.insertToastText || '✓ Inserted inline as Markdown';
    const drawToastText = opts.drawToastText || '✓ Drawing inserted';

    let destroyed = false;
    let ownedMenuEl = null;
    let menuEl = opts.menuEl || null;
    if (!menuEl && opts.menuHost) {
      menuEl = document.createElement('div');
      menuEl.className = opts.menuClass || 'slash-menu';
      menuEl.setAttribute('role', 'listbox');
      menuEl.setAttribute('aria-label', 'Slash commands');
      menuEl.hidden = true;
      opts.menuHost.appendChild(menuEl);
      ownedMenuEl = menuEl;
    }

    let inlineBar = null;
    let ownedInlineBar = false;
    if (opts.inlineBarHost && typeof opts.resolveInlineMedia === 'function') {
      inlineBar = document.createElement('div');
      inlineBar.className = opts.inlineBarClass || 'inline-media-bar';
      inlineBar.hidden = true;
      if (opts.inlineBarAfter && opts.inlineBarAfter.parentNode === opts.inlineBarHost) {
        opts.inlineBarHost.insertBefore(inlineBar, opts.inlineBarAfter.nextSibling);
      } else if (opts.inlineBarBefore && opts.inlineBarBefore.parentNode === opts.inlineBarHost) {
        opts.inlineBarHost.insertBefore(inlineBar, opts.inlineBarBefore);
      } else {
        opts.inlineBarHost.appendChild(inlineBar);
      }
      ownedInlineBar = true;
    }

    const canShowInlineBar = typeof opts.canShowInlineBar === 'function' ? opts.canShowInlineBar : () => true;

    async function refreshInlineBar() {
      if (!inlineBar || destroyed) return;
      if (!canShowInlineBar() || !domain.extractMediaIdAtCursor) {
        inlineBar.hidden = true;
        inlineBar.replaceChildren();
        return;
      }
      const mediaId = domain.extractMediaIdAtCursor(textarea.value, textarea.selectionStart);
      if (!mediaId || (opts.inlineBarImagesOnly && !isCursorOnImageTag(textarea.value, textarea.selectionStart))) {
        inlineBar.hidden = true;
        inlineBar.replaceChildren();
        return;
      }
      const att = await Promise.resolve(opts.resolveInlineMedia(mediaId));
      if (destroyed) return;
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
            if (!resolved || destroyed || inlineBar.dataset.reqId !== reqId) return;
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
          if (att.drawingData && typeof opts.onEditDrawing === 'function') {
            opts.onEditDrawing(att);
            return;
          }
          await openPhotoMarkup(att, {
            showToast,
            onSaved: async (nextFile) => {
              if (typeof opts.onMarkupSaved === 'function') {
                await opts.onMarkupSaved(att, nextFile);
              }
              refreshInlineBar();
            },
          });
        });
        actions.appendChild(editBtn);
      }

      inlineBar.append(info, actions);
      inlineBar.hidden = false;
    }

    async function insertText(text, { metas = [], toastText = '' } = {}) {
      if (destroyed) return;
      const res = insertAtCursor(textarea, text);
      if (onMediaInserted) {
        await onMediaInserted({ text: res.value, metas, toastText });
      }
      refreshInlineBar();
    }

    async function insertFiles(fileList, { toastText } = {}) {
      if (destroyed) return;
      const result = await saveInlineFiles(fileList, {
        createId: makeId,
        showToast,
        onIntercept: onFilesIntercept,
      });
      if (result.intercepted || result.tags.length === 0 || destroyed) return;
      await insertText(result.tags.join('\n'), { metas: result.metas, toastText: toastText || insertToastText });
      if (showToast) showToast(toastText || insertToastText);
      requestAnimationFrame(() => {
        if (!destroyed) textarea.focus();
      });
    }

    function handlePaste(ev) {
      if (destroyed) return;
      const imageFiles = extractPastedImageFiles(ev);
      if (imageFiles.length === 0) return;
      ev.preventDefault();
      insertFiles(imageFiles, { toastText: pasteToastText });
    }

    function handleBarRefreshEvent() {
      refreshInlineBar();
    }

    textarea.addEventListener('paste', handlePaste);
    if (inlineBar) {
      textarea.addEventListener('input', handleBarRefreshEvent);
      textarea.addEventListener('keyup', handleBarRefreshEvent);
      textarea.addEventListener('click', handleBarRefreshEvent);
      textarea.addEventListener('focus', handleBarRefreshEvent);
      refreshInlineBar();
    }

    let activeRec = null;
    function cleanupAudioRec() {
      if (!activeRec) return;
      const rec = activeRec;
      activeRec = null;
      if (rec.timer) clearInterval(rec.timer);
      if (rec.recorder && rec.recorder.state !== 'inactive') {
        try { rec.recorder.stop(); } catch { /* ignore */ }
      }
      if (rec.stream && rec.stream.getTracks) {
        rec.stream.getTracks().forEach((tr) => { try { tr.stop(); } catch { /* ignore */ } });
      }
      if (rec.barEl && rec.barEl.parentNode) rec.barEl.remove();
    }
    async function startAudioMemo() {
      if (destroyed || activeRec) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
        if (showToast) showToast('Voice recording is not supported in this browser.');
        return;
      }
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        if (showToast) showToast('Microphone permission denied or unavailable.');
        return;
      }
      if (destroyed) {
        if (stream.getTracks) stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime = typeof MediaRecorder.isTypeSupported === 'function'
        ? (mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '')
        : '';
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
      const chunks = [];
      const startedAt = Date.now();

      const barEl = document.createElement('div');
      barEl.className = 'md-audio-rec-bar';
      const dot = document.createElement('span');
      dot.className = 'md-audio-rec-dot';
      dot.setAttribute('aria-hidden', 'true');
      const timerEl = document.createElement('span');
      timerEl.className = 'md-audio-rec-timer';
      timerEl.textContent = '0:00';
      const stopBtn = document.createElement('button');
      stopBtn.type = 'button';
      stopBtn.className = 'btn btn-primary small-btn md-audio-stop-btn';
      stopBtn.textContent = '⏹ Stop & Insert';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-ghost small-btn md-audio-cancel-btn';
      cancelBtn.textContent = 'Cancel';
      barEl.append(dot, timerEl, stopBtn, cancelBtn);

      if (opts.inlineBarHost && opts.inlineBarBefore && opts.inlineBarBefore.parentNode === opts.inlineBarHost) {
        opts.inlineBarHost.insertBefore(barEl, opts.inlineBarBefore);
      } else if (opts.inlineBarHost && opts.inlineBarAfter && opts.inlineBarAfter.parentNode === opts.inlineBarHost) {
        opts.inlineBarHost.insertBefore(barEl, opts.inlineBarAfter.nextSibling);
      } else if (textarea.parentNode) {
        textarea.parentNode.insertBefore(barEl, textarea);
      }

      const recState = { recorder, stream, timer: null, barEl, action: 'cancel' };
      activeRec = recState;

      recState.timer = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        timerEl.textContent = domain.formatDuration
          ? domain.formatDuration(elapsed)
          : `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;
      }, 250);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = async () => {
        const action = recState.action;
        const mime = recorder.mimeType || chosenMime || 'audio/webm';
        cleanupAudioRec();
        if (action === 'save' && chunks.length > 0 && !destroyed) {
          const blob = new Blob(chunks, { type: mime });
          const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
          const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '-');
          const file = new File([blob], `voice-memo-${stamp}.${ext}`, { type: mime });
          await insertFiles([file], { toastText: '✓ Voice memo inserted' });
        }
      };

      stopBtn.addEventListener('click', () => {
        recState.action = 'save';
        if (recorder.state !== 'inactive') recorder.stop();
        else cleanupAudioRec();
      });
      cancelBtn.addEventListener('click', () => {
        recState.action = 'cancel';
        if (recorder.state !== 'inactive') recorder.stop();
        else cleanupAudioRec();
      });

      recorder.start();
    }

    let slashCtrl = null;
    if (menuEl && window.ThreadsSlashMenu && window.ThreadsSlashMenu.attach) {
      slashCtrl = window.ThreadsSlashMenu.attach({
        textarea,
        menuEl,
        isVerifiable,
        onRunCommand: (cmd, helper) => {
          if (cmd.id === 'draw' && window.ThreadsDrawing) {
            if (onDrawIntercept && onDrawIntercept()) return;
            window.ThreadsDrawing.open({
              onSave: async (file, drawingData) => {
                const now = Date.now();
                const attId = makeId();
                const name = (file && file.name) || `drawing-${now}.png`;
                const meta = {
                  id: attId,
                  name,
                  mime: (file && file.type) || 'image/png',
                  size: (file && file.size) || 0,
                  kind: 'image',
                  inline: true,
                  ...(drawingData ? { drawingData } : {}),
                };
                if (window.ThreadsStorage && window.ThreadsStorage.saveMedia) {
                  await window.ThreadsStorage.saveMedia(meta, file);
                }
                const mdTag = `![${name.replace(/[\[\]]/g, '')}](media:${attId})`;
                await insertText(mdTag, { metas: [meta], toastText: drawToastText });
                if (showToast) showToast(drawToastText);
                requestAnimationFrame(() => {
                  if (!destroyed) textarea.focus();
                });
              },
            });
            return;
          }
          if (cmd.id === 'audio') {
            startAudioMemo();
            return;
          }
          if (cmd.id === 'insert') {
            const inpHost = opts.insertInputHost || document.body;
            const inpClass = opts.insertInputClass || 'md-editor-insert-file-input';
            const prevInp = inpHost.querySelector(`.${inpClass}`);
            if (prevInp) prevInp.remove();
            const inp = document.createElement('input');
            inp.type = 'file';
            inp.multiple = true;
            inp.className = inpClass;
            inp.hidden = true;
            inpHost.appendChild(inp);
            inp.addEventListener('change', async () => {
              const picked = inp.files ? Array.from(inp.files) : [];
              inp.value = '';
              inp.remove();
              if (picked.length > 0) {
                await insertFiles(picked, { toastText: insertToastText });
              }
            });
            inp.click();
            return;
          }
          const snippet = window.ThreadsSlashMenu.buildDefaultSnippet(cmd.id);
          if (snippet) {
            helper.insertAtCursor(snippet);
            textarea.dispatchEvent(new Event('input', { bubbles: true }));
            if (onSnippetInserted) onSnippetInserted();
          }
          textarea.focus();
        },
      });
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      cleanupAudioRec();
      textarea.removeEventListener('paste', handlePaste);
      if (inlineBar) {
        textarea.removeEventListener('input', handleBarRefreshEvent);
        textarea.removeEventListener('keyup', handleBarRefreshEvent);
        textarea.removeEventListener('click', handleBarRefreshEvent);
        textarea.removeEventListener('focus', handleBarRefreshEvent);
      }
      if (slashCtrl) {
        slashCtrl.destroy();
        slashCtrl = null;
      }
      if (ownedMenuEl && ownedMenuEl.parentNode) ownedMenuEl.remove();
      if (ownedInlineBar && inlineBar && inlineBar.parentNode) inlineBar.remove();
    }

    return {
      insertText,
      insertFiles,
      refreshInlineBar,
      isSlashOpen: () => Boolean(slashCtrl && slashCtrl.isOpen()),
      closeSlash: () => { if (slashCtrl) slashCtrl.close(); },
      cancelAudioMemo: cleanupAudioRec,
      destroy,
    };
  }

  function renderNodeLanguageHelp(popEl, { onInsertFlashcards, onInsertWhiteboard, onCopySpec } = {}) {
    if (!popEl || !window.ThreadsNodeLang || !window.ThreadsNodeLang.NODE_LANGUAGE_SPEC) return;
    const spec = window.ThreadsNodeLang.NODE_LANGUAGE_SPEC;
    popEl.replaceChildren();

    const header = document.createElement('div');
    header.className = 'help-header-row';
    const titleWrap = document.createElement('div');
    titleWrap.className = 'help-header-title';
    const titleEl = document.createElement('strong');
    titleEl.textContent = spec.name;
    const verBadge = document.createElement('span');
    verBadge.className = 'help-lang-badge';
    verBadge.textContent = `v${spec.version}`;
    titleWrap.append(titleEl, verBadge);

    const headerActions = document.createElement('div');
    headerActions.className = 'help-header-actions';
    const specLink = document.createElement('a');
    specLink.className = 'ai-course-llms-link';
    specLink.href = spec.specFile || 'node-lang.md';
    specLink.target = '_blank';
    specLink.rel = 'noopener noreferrer';
    specLink.textContent = `${spec.specFile || 'node-lang.md'} ↗`;
    const copyBtn = document.createElement('button');
    copyBtn.id = 'copy-node-lang-ai-btn';
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-ghost small-btn help-copy-ai-btn';
    copyBtn.textContent = '📋 Copy for AI';
    copyBtn.addEventListener('click', () => {
      if (typeof onCopySpec === 'function') onCopySpec();
    });
    headerActions.append(specLink, copyBtn);
    header.append(titleWrap, headerActions);
    popEl.appendChild(header);

    for (const sec of spec.sections || []) {
      const secTitle = document.createElement('strong');
      secTitle.className = 'help-title';
      secTitle.textContent = sec.title;
      popEl.appendChild(secTitle);

      for (const item of sec.items || []) {
        const row = document.createElement('div');
        row.className = 'help-row';
        const code = document.createElement('code');
        code.textContent = item.syntax;
        const desc = document.createElement('span');
        desc.textContent = item.desc;
        row.append(code, desc);
        popEl.appendChild(row);

        if (item.example) {
          const pre = document.createElement('pre');
          pre.className = 'help-example';
          pre.textContent = item.example;
          popEl.appendChild(pre);
        }
      }

      if (sec.id === 'media') {
        const insertRow = document.createElement('div');
        insertRow.className = 'help-insert-row';
        const fcBtn = document.createElement('button');
        fcBtn.id = 'insert-flashcards-app-btn';
        fcBtn.type = 'button';
        fcBtn.className = 'btn btn-ghost small-btn';
        fcBtn.textContent = '+ Flashcards App';
        fcBtn.addEventListener('click', () => {
          if (typeof onInsertFlashcards === 'function') onInsertFlashcards();
        });
        const wbBtn = document.createElement('button');
        wbBtn.id = 'insert-whiteboard-app-btn';
        wbBtn.type = 'button';
        wbBtn.className = 'btn btn-ghost small-btn';
        wbBtn.textContent = '+ Whiteboard App';
        wbBtn.addEventListener('click', () => {
          if (typeof onInsertWhiteboard === 'function') onInsertWhiteboard();
        });
        insertRow.append(fcBtn, wbBtn);
        popEl.appendChild(insertRow);
      }
    }

    if (Array.isArray(spec.shortcuts) && spec.shortcuts.length > 0) {
      const scTitle = document.createElement('strong');
      scTitle.className = 'help-title';
      scTitle.textContent = 'Shortcuts';
      popEl.appendChild(scTitle);
      for (const sc of spec.shortcuts) {
        const row = document.createElement('div');
        row.className = 'help-row';
        const code = document.createElement('code');
        code.textContent = sc.keys;
        const desc = document.createElement('span');
        desc.textContent = sc.desc;
        row.append(code, desc);
        popEl.appendChild(row);
      }
    }
  }

  window.ThreadsMdEditor = {
    insertAtCursor,
    readImageDimTag,
    extractPastedImageFiles,
    updateStatsPill,
    jumpToHeading,
    saveInlineFiles,
    isCursorOnImageTag,
    openPhotoMarkup,
    renderNodeLanguageHelp,
    attach,
  };
})();
