(() => {
  'use strict';

  // Photo Redaction / Privacy Pixelation Brush module
  let hooks = null;
  let redactModal = null;
  let redactCloseBtn = null;
  let redactCanvas = null;
  let redactBrushSize = null;
  let redactUndoBtn = null;
  let redactResetBtn = null;
  let redactSaveBtn = null;

  let redactTargetId = null;
  let redactCustomTarget = null;
  let redactOriginalImg = null;
  let redactUndoStack = [];
  let isRedacting = false;

  function loadImageIntoCanvas(url) {
    const img = new Image();
    img.onload = () => {
      redactOriginalImg = img;
      const maxDim = 1400;
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (w > maxDim || h > maxDim) {
        const scale = maxDim / Math.max(w, h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      redactCanvas.width = w;
      redactCanvas.height = h;
      const ctx = redactCanvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      window.ThreadsUI.openDialog(redactModal);
    };
    img.src = url;
  }

  function open(pendingId) {
    if (!hooks || !redactModal || !redactCanvas) return;
    const list = hooks.getPendingAttachments ? hooks.getPendingAttachments() : [];
    const item = list.find((p) => p.id === pendingId);
    if (!item || !item.previewUrl) return;
    redactTargetId = pendingId;
    redactCustomTarget = null;
    redactUndoStack = [];
    loadImageIntoCanvas(item.previewUrl);
  }

  function openBlob({ url, name, mime, onSave } = {}) {
    if (!redactModal || !redactCanvas || !url) return;
    redactTargetId = null;
    redactCustomTarget = {
      name: name || 'image.png',
      mime: mime || 'image/png',
      onSave: typeof onSave === 'function' ? onSave : null,
    };
    redactUndoStack = [];
    loadImageIntoCanvas(url);
  }

  function close() {
    if (redactModal) window.ThreadsUI.closeDialog(redactModal);
    redactTargetId = null;
    redactCustomTarget = null;
    redactOriginalImg = null;
    redactUndoStack = [];
    isRedacting = false;
  }

  function isOpen() {
    return Boolean(redactModal && window.ThreadsUI.isDialogOpen(redactModal));
  }

  function pushSnapshot() {
    if (!redactCanvas) return;
    const ctx = redactCanvas.getContext('2d', { willReadFrequently: true });
    const snap = ctx.getImageData(0, 0, redactCanvas.width, redactCanvas.height);
    redactUndoStack.push(snap);
    if (redactUndoStack.length > 20) redactUndoStack.shift();
  }

  function pixelateRegion(ctx, canvasW, canvasH, cx, cy, radius) {
    if (!ctx || !canvasW || !canvasH) return;
    const safeRadius = Math.max(12, Math.round(Number(radius) || 14));
    const blockSize = Math.max(8, Math.round(safeRadius / 2.2));
    const x0 = Math.max(0, Math.floor((cx - safeRadius) / blockSize) * blockSize);
    const y0 = Math.max(0, Math.floor((cy - safeRadius) / blockSize) * blockSize);
    const x1 = Math.min(canvasW, Math.ceil((cx + safeRadius) / blockSize) * blockSize);
    const y1 = Math.min(canvasH, Math.ceil((cy + safeRadius) / blockSize) * blockSize);
    const rw = x1 - x0;
    const rh = y1 - y0;
    if (rw <= 0 || rh <= 0) return;

    const imgData = ctx.getImageData(x0, y0, rw, rh);
    const data = imgData.data;

    for (let by = 0; by < rh; by += blockSize) {
      for (let bx = 0; bx < rw; bx += blockSize) {
        const centerX = x0 + bx + blockSize / 2;
        const centerY = y0 + by + blockSize / 2;
        if (Math.hypot(centerX - cx, centerY - cy) > safeRadius) continue;

        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        const maxY = Math.min(rh, by + blockSize);
        const maxX = Math.min(rw, bx + blockSize);
        for (let py = by; py < maxY; py += 1) {
          for (let px = bx; px < maxX; px += 1) {
            const idx = (py * rw + px) * 4;
            r += data[idx];
            g += data[idx + 1];
            b += data[idx + 2];
            count += 1;
          }
        }
        if (count === 0) continue;
        r = Math.round(r / count);
        g = Math.round(g / count);
        b = Math.round(b / count);

        for (let py = by; py < maxY; py += 1) {
          for (let px = bx; px < maxX; px += 1) {
            const idx = (py * rw + px) * 4;
            data[idx] = r;
            data[idx + 1] = g;
            data[idx + 2] = b;
          }
        }
      }
    }
    ctx.putImageData(imgData, x0, y0);
  }

  function pixelateAtPoint(cx, cy) {
    if (!redactCanvas || !redactBrushSize) return;
    const ctx = redactCanvas.getContext('2d', { willReadFrequently: true });
    const w = redactCanvas.width;
    const h = redactCanvas.height;
    const brushDisplay = Number(redactBrushSize.value) || 38;
    const rect = redactCanvas.getBoundingClientRect();
    const scale = rect.width ? w / rect.width : 1;
    const radius = Math.max(12, Math.round((brushDisplay * scale) / 2));
    pixelateRegion(ctx, w, h, cx, cy, radius);
  }

  function getCanvasCoords(e) {
    const rect = redactCanvas.getBoundingClientRect();
    const scaleX = redactCanvas.width / rect.width;
    const scaleY = redactCanvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function handleUndo() {
    if (!redactCanvas || redactUndoStack.length === 0) return;
    const snap = redactUndoStack.pop();
    const ctx = redactCanvas.getContext('2d', { willReadFrequently: true });
    ctx.putImageData(snap, 0, 0);
  }

  function handleReset() {
    if (!redactCanvas || !redactOriginalImg) return;
    pushSnapshot();
    const ctx = redactCanvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(redactOriginalImg, 0, 0, redactCanvas.width, redactCanvas.height);
  }

  function handleSave() {
    if (!redactCanvas) {
      close();
      return;
    }
    if (redactCustomTarget) {
      const target = redactCustomTarget;
      const outMime = target.mime === 'image/png' ? 'image/png' : 'image/jpeg';
      redactCanvas.toBlob(
        async (blob) => {
          if (!blob) {
            close();
            return;
          }
          const newFile =
            typeof File !== 'undefined'
              ? new File([blob], target.name, { type: outMime })
              : blob;
          if (target.onSave) await Promise.resolve(target.onSave(newFile, blob));
          close();
          if (hooks && hooks.showToast) hooks.showToast('Privacy blur applied');
        },
        outMime,
        0.92
      );
      return;
    }
    if (!hooks) {
      close();
      return;
    }
    const list = hooks.getPendingAttachments ? hooks.getPendingAttachments() : [];
    const item = list.find((p) => p.id === redactTargetId);
    if (!item) {
      close();
      return;
    }
    const outMime = item.mime === 'image/png' ? 'image/png' : 'image/jpeg';
    redactCanvas.toBlob(
      (blob) => {
        if (!blob) {
          close();
          return;
        }
        const newFile =
          typeof File !== 'undefined'
            ? new File([blob], item.name, { type: outMime })
            : blob;
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        item.file = newFile;
        item.mime = outMime;
        item.size = blob.size;
        item.previewUrl = URL.createObjectURL(blob);
        item.drawingData = null;
        if (hooks.onSaved) hooks.onSaved();
        close();
        if (hooks.showToast) hooks.showToast('Privacy blur applied');
      },
      outMime,
      0.92
    );
  }

  function init(configHooks) {
    hooks = configHooks;
    redactModal = document.getElementById('redact-modal');
    redactCloseBtn = document.getElementById('redact-close-btn');
    redactCanvas = document.getElementById('redact-canvas');
    redactBrushSize = document.getElementById('redact-brush-size');
    redactUndoBtn = document.getElementById('redact-undo-btn');
    redactResetBtn = document.getElementById('redact-reset-btn');
    redactSaveBtn = document.getElementById('redact-save-btn');

    if (redactCloseBtn) redactCloseBtn.addEventListener('click', close);
    if (redactUndoBtn) redactUndoBtn.addEventListener('click', handleUndo);
    if (redactResetBtn) redactResetBtn.addEventListener('click', handleReset);
    if (redactSaveBtn) redactSaveBtn.addEventListener('click', handleSave);
    if (redactModal) {
      redactModal.addEventListener('click', (e) => {
        if (e.target === redactModal) close();
      });
    }
    if (redactCanvas) {
      if (redactModal) redactModal.addEventListener('close', close);
      redactCanvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        redactCanvas.setPointerCapture(e.pointerId);
        pushSnapshot();
        isRedacting = true;
        const pt = getCanvasCoords(e);
        pixelateAtPoint(pt.x, pt.y);
      });
      redactCanvas.addEventListener('pointermove', (e) => {
        if (!isRedacting) return;
        e.preventDefault();
        const pt = getCanvasCoords(e);
        pixelateAtPoint(pt.x, pt.y);
      });
      redactCanvas.addEventListener('pointerup', () => {
        isRedacting = false;
      });
      redactCanvas.addEventListener('pointercancel', () => {
        isRedacting = false;
      });
    }
  }

  window.ThreadsRedact = {
    init,
    open,
    openBlob,
    close,
    isOpen,
    pixelateRegion,
  };
})();
