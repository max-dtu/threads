(() => {
  'use strict';

  // Pending composer attachments, voice/video recorders, and image lightbox controller.
  let hooks = null;
  let pendingAttachments = [];

  let mediaRecorder = null;
  let mediaStream = null;
  let audioChunks = [];
  let recordTimerInterval = null;
  let recordStartedAt = 0;
  let recordAction = 'cancel'; // 'send' | 'cancel'

  let videoMediaRecorder = null;
  let videoMediaStream = null;
  let videoChunks = [];
  let videoRecAction = 'cancel';
  let videoRecStartTime = 0;
  let videoRecTimerInterval = null;

  function getPendingAttachments() {
    return pendingAttachments;
  }

  function clearPendingAttachments() {
    for (const item of pendingAttachments) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
    pendingAttachments = [];
    renderPendingAttachments();
    if (hooks && hooks.updateSendButton) hooks.updateSendButton();
  }

  function addPendingFiles(fileList) {
    if (!hooks) return;
    const thread = hooks.getActiveThread();
    if (!thread) {
      hooks.showToast('Select or create a thread first');
      return;
    }
    const { createId, classifyFile } = window.ThreadsDomain;
    const maxBytes = hooks.maxFileSizeBytes || 50 * 1024 * 1024;
    const files = Array.from(fileList || []);
    for (const file of files) {
      if (file.size > maxBytes) {
        hooks.showToast(`"${file.name}" exceeds 50 MB limit`);
        continue;
      }
      const kind = classifyFile(file);
      const item = {
        id: createId(),
        file,
        name: file.name || `attachment-${Date.now()}`,
        mime: file.type || 'application/octet-stream',
        size: file.size,
        kind,
        previewUrl: kind === 'image' ? URL.createObjectURL(file) : null,
        drawingData: file._drawingData || null,
      };
      pendingAttachments.push(item);
    }
    renderPendingAttachments();
    hooks.updateSendButton();
    if (pendingAttachments.length > 0 && hooks.getActiveThreadTab() !== 'messages') {
      hooks.setActiveThreadTab('messages');
    }
  }

  function renderPendingAttachments() {
    if (!hooks || !hooks.el.pendingAttachments) return;
    const { el, t } = hooks;
    const { formatBytes } = window.ThreadsDomain;
    el.pendingAttachments.innerHTML = '';
    if (pendingAttachments.length === 0) {
      el.pendingAttachments.hidden = true;
      return;
    }
    el.pendingAttachments.hidden = false;

    for (const item of pendingAttachments) {
      const chip = document.createElement('div');
      chip.className = 'pending-chip';

      if (item.previewUrl) {
        const img = document.createElement('img');
        img.className = 'pending-chip-thumb';
        img.src = item.previewUrl;
        img.alt = item.name;
        chip.appendChild(img);
      } else {
        const icon = document.createElement('div');
        icon.className = 'pending-chip-icon';
        icon.innerHTML =
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>';
        chip.appendChild(icon);
      }

      const info = document.createElement('div');
      info.className = 'pending-chip-info';
      const name = document.createElement('span');
      name.className = 'pending-chip-name';
      name.textContent = item.name;
      const size = document.createElement('span');
      size.className = 'pending-chip-size';
      size.textContent = formatBytes(item.size);
      info.append(name, size);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'pending-chip-remove';
      removeBtn.setAttribute('aria-label', `Remove ${item.name}`);
      removeBtn.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
      removeBtn.addEventListener('click', () => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        pendingAttachments = pendingAttachments.filter((p) => p.id !== item.id);
        renderPendingAttachments();
        hooks.updateSendButton();
      });

      if (item.kind === 'image') {
        const blurBtn = document.createElement('button');
        blurBtn.type = 'button';
        blurBtn.className = 'pending-chip-blur';
        blurBtn.textContent = t('blurBtn');
        blurBtn.title = t('redactTitle');
        blurBtn.addEventListener('click', () => {
          if (window.ThreadsRedact) window.ThreadsRedact.open(item.id);
        });
        if (item.drawingData && window.ThreadsDrawing) {
          const editDrawBtn = document.createElement('button');
          editDrawBtn.type = 'button';
          editDrawBtn.className = 'pending-chip-blur';
          editDrawBtn.textContent = '✎';
          editDrawBtn.title = 'Edit drawing';
          editDrawBtn.setAttribute('aria-label', 'Edit drawing');
          editDrawBtn.addEventListener('click', () => {
            window.ThreadsDrawing.open({
              initialData: item.drawingData,
              title: 'Edit Drawing',
              submitLabel: 'Save Drawing',
              onSave: (nextFile, nextData) => {
                if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
                item.file = nextFile;
                item.name = nextFile.name;
                item.size = nextFile.size;
                item.previewUrl = URL.createObjectURL(nextFile);
                item.drawingData = nextData;
                renderPendingAttachments();
                hooks.updateSendButton();
              },
            });
          });
          chip.append(info, editDrawBtn, blurBtn, removeBtn);
        } else if (window.ThreadsDrawing) {
          const markupBtn = document.createElement('button');
          markupBtn.type = 'button';
          markupBtn.className = 'pending-chip-blur pending-chip-markup';
          markupBtn.textContent = 'Markup';
          markupBtn.title = 'Draw arrows or text on photo';
          markupBtn.addEventListener('click', () => {
            window.ThreadsDrawing.open({
              backgroundImageUrl: item.previewUrl,
              title: 'Markup Photo',
              submitLabel: 'Apply Markup',
              onSave: (nextFile) => {
                if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
                item.file = nextFile;
                item.name = nextFile.name;
                item.size = nextFile.size;
                item.previewUrl = URL.createObjectURL(nextFile);
                item.drawingData = null;
                renderPendingAttachments();
                hooks.updateSendButton();
              },
            });
          });
          chip.append(info, markupBtn, blurBtn, removeBtn);
        } else {
          chip.append(info, blurBtn, removeBtn);
        }
      } else {
        chip.append(info, removeBtn);
      }
      el.pendingAttachments.appendChild(chip);
    }
  }

  // ---------- Voice Note Recording ----------
  async function startRecording() {
    if (!hooks) return;
    const { el } = hooks;
    const thread = hooks.getActiveThread();
    if (!thread) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      hooks.showToast('Voice recording is not supported in this browser.');
      return;
    }

    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      hooks.showToast('Microphone permission denied or unavailable.');
      return;
    }

    const { createId, formatDuration } = window.ThreadsDomain;
    const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
    const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    audioChunks = [];
    recordAction = 'cancel';
    recordStartedAt = Date.now();

    mediaRecorder = chosenMime
      ? new MediaRecorder(mediaStream, { mimeType: chosenMime })
      : new MediaRecorder(mediaStream);

    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) audioChunks.push(e.data);
    };

    mediaRecorder.onstop = async () => {
      const durationSec = Math.max(1, Math.round((Date.now() - recordStartedAt) / 1000));
      const action = recordAction;
      const mime = mediaRecorder.mimeType || chosenMime || 'audio/webm';
      const chunks = audioChunks.slice();

      cleanupRecorderUI();

      if (action === 'send' && chunks.length > 0) {
        const blob = new Blob(chunks, { type: mime });
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        const attMeta = {
          id: createId(),
          name: `voice-note-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext}`,
          mime,
          size: blob.size,
          kind: 'audio',
          duration: durationSec,
        };
        await hooks.sendMessageWithAttachments('', [{ meta: attMeta, blob }]);
      }
    };

    el.composerForm.hidden = true;
    el.recordingBar.hidden = false;
    el.recordingTimer.textContent = '0:00';

    recordTimerInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - recordStartedAt) / 1000);
      el.recordingTimer.textContent = formatDuration(elapsed);
    }, 250);

    mediaRecorder.start();
  }

  function stopRecording(shouldSend) {
    recordAction = shouldSend ? 'send' : 'cancel';
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    } else {
      cleanupRecorderUI();
    }
  }

  function isRecordingAudio() {
    return Boolean(mediaRecorder);
  }

  function cleanupRecorderUI() {
    clearInterval(recordTimerInterval);
    recordTimerInterval = null;
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    mediaRecorder = null;
    audioChunks = [];
    if (hooks && hooks.el) {
      if (hooks.el.recordingBar) hooks.el.recordingBar.hidden = true;
      if (hooks.el.composerForm) hooks.el.composerForm.hidden = false;
    }
  }

  // ---------- Video Recording ----------
  function cleanupVideoRecorderUI() {
    clearInterval(videoRecTimerInterval);
    videoRecTimerInterval = null;
    if (videoMediaStream) {
      videoMediaStream.getTracks().forEach((t) => t.stop());
      videoMediaStream = null;
    }
    if (hooks && hooks.el.videoRecPreview) hooks.el.videoRecPreview.srcObject = null;
    videoMediaRecorder = null;
    videoChunks = [];
    if (hooks && hooks.el.videoRecDialog && hooks.el.videoRecDialog.open) {
      hooks.el.videoRecDialog.close();
    }
  }

  function stopVideoRecording(shouldSend) {
    videoRecAction = shouldSend ? 'send' : 'cancel';
    if (videoMediaRecorder && videoMediaRecorder.state !== 'inactive') {
      videoMediaRecorder.stop();
    } else {
      cleanupVideoRecorderUI();
    }
  }

  async function startVideoRecording() {
    if (!hooks || videoMediaRecorder) return;
    const { el } = hooks;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      if (el.videoFileInput) el.videoFileInput.click();
      return;
    }
    const { createId, formatDuration } = window.ThreadsDomain;
    try {
      try {
        videoMediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { exact: 'environment' } },
          audio: true,
        });
      } catch {
        videoMediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: true,
        });
      }
      if (el.videoRecPreview) el.videoRecPreview.srcObject = videoMediaStream;
      const mimeTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/mp4', 'video/webm'];
      const chosenMime = mimeTypes.find((m) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
      videoChunks = [];
      videoRecAction = 'cancel';
      videoMediaRecorder = chosenMime
        ? new MediaRecorder(videoMediaStream, { mimeType: chosenMime })
        : new MediaRecorder(videoMediaStream);
      videoMediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) videoChunks.push(ev.data);
      };
      videoMediaRecorder.onstop = async () => {
        const action = videoRecAction;
        const mime = (videoMediaRecorder && videoMediaRecorder.mimeType) || chosenMime || 'video/webm';
        const chunks = videoChunks.slice();
        cleanupVideoRecorderUI();
        if (action !== 'send' || chunks.length === 0) return;
        const blob = new Blob(chunks, { type: mime });
        const ext = mime.includes('mp4') ? 'mp4' : 'webm';
        const file = new File([blob], `video-${Date.now()}.${ext}`, { type: mime });
        await hooks.sendMessageWithAttachments('', [{
          meta: {
            id: createId(),
            name: file.name,
            mime: file.type,
            size: file.size,
            kind: 'video',
          },
          blob: file,
        }]);
      };
      videoMediaRecorder.start();
      videoRecStartTime = Date.now();
      if (el.videoRecTimer) el.videoRecTimer.textContent = '00:00';
      videoRecTimerInterval = setInterval(() => {
        const secs = Math.floor((Date.now() - videoRecStartTime) / 1000);
        if (el.videoRecTimer) el.videoRecTimer.textContent = formatDuration(secs);
      }, 250);
      if (el.videoRecDialog) el.videoRecDialog.showModal();
    } catch {
      cleanupVideoRecorderUI();
      if (el.videoFileInput) el.videoFileInput.click();
    }
  }

  // ---------- Lightbox ----------
  function openLightbox(url, caption) {
    if (!hooks || !hooks.el.lightbox) return;
    const { el } = hooks;
    el.lightboxImg.src = url;
    el.lightboxImg.alt = caption;
    el.lightboxCaption.textContent = caption;
    el.lightboxDownload.href = url;
    el.lightboxDownload.download = caption;
    el.lightbox.hidden = false;
  }

  function closeLightbox() {
    if (!hooks || !hooks.el.lightbox) return;
    const { el } = hooks;
    el.lightbox.hidden = true;
    el.lightboxImg.src = '';
  }

  function isLightboxOpen() {
    return Boolean(hooks && hooks.el.lightbox && !hooks.el.lightbox.hidden);
  }

  function init(configHooks) {
    hooks = configHooks;
    const { el } = hooks;
    if (el.videoRecCancelBtn) {
      el.videoRecCancelBtn.addEventListener('click', () => stopVideoRecording(false));
    }
    if (el.videoRecSendBtn) {
      el.videoRecSendBtn.addEventListener('click', () => stopVideoRecording(true));
    }
    if (el.videoRecDialog) {
      el.videoRecDialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        stopVideoRecording(false);
      });
    }
    if (el.lightboxClose) {
      el.lightboxClose.addEventListener('click', closeLightbox);
    }
    if (el.lightbox) {
      el.lightbox.addEventListener('click', (e) => {
        if (e.target === el.lightbox) closeLightbox();
      });
    }
  }

  window.ThreadsMediaController = {
    init,
    getPendingAttachments,
    addPendingFiles,
    renderPendingAttachments,
    clearPendingAttachments,
    startRecording,
    stopRecording,
    isRecordingAudio,
    cleanupRecorderUI,
    startVideoRecording,
    stopVideoRecording,
    cleanupVideoRecorderUI,
    openLightbox,
    closeLightbox,
    isLightboxOpen,
  };
})();
