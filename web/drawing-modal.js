(() => {
  'use strict';

  // Google-Docs / Excalidraw-style Insert Drawing / Math Whiteboard modal.
  // Supports Pen, Line, Arrow, Rect, Circle, Text, Eraser, non-destructive Math Grid,
  // Undo/Clear, and re-editable vector stroke JSON stored alongside exported PNGs.

  const DEFAULT_CANVAS_W = 960;
  const DEFAULT_CANVAS_H = 540;
  const GRID_STEP = 30;

  let canvasW = DEFAULT_CANVAS_W;
  let canvasH = DEFAULT_CANVAS_H;
  let bgImage = null;

  let hooks = null;
  let modal = null;
  let modalTitleEl = null;
  let canvas = null;
  let ctx = null;
  let inkCanvas = null;
  let inkCtx = null;
  let textInput = null;
  let sizeInput = null;
  let gridBtn = null;
  let undoBtn = null;
  let clearBtn = null;
  let closeBtn = null;
  let cancelBtn = null;
  let insertBtn = null;
  let toolBtns = [];
  let colorBtns = [];

  let tool = 'pen';
  let color = '#111827';
  let size = 4;
  let showGrid = false;
  let strokes = [];
  let activeStroke = null;
  let pendingTextPos = null;
  let activeOnSave = null;

  function resizeCanvases(w, h) {
    canvasW = Math.max(1, Math.round(w));
    canvasH = Math.max(1, Math.round(h));
    if (canvas) {
      canvas.width = canvasW;
      canvas.height = canvasH;
      canvas.style.aspectRatio = `${canvasW} / ${canvasH}`;
    }
    if (inkCanvas) {
      inkCanvas.width = canvasW;
      inkCanvas.height = canvasH;
    }
  }

  function getPoint(ev) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? canvasW / rect.width : 1;
    const scaleY = rect.height > 0 ? canvasH / rect.height : 1;
    return [(ev.clientX - rect.left) * scaleX, (ev.clientY - rect.top) * scaleY];
  }

  function cloneStrokes(list) {
    try {
      return JSON.parse(JSON.stringify(Array.isArray(list) ? list : []));
    } catch {
      return [];
    }
  }

  function drawStroke(target, s) {
    if (!s) return;
    target.save();
    if (s.tool === 'text') {
      const fontSize = Math.max(18, (Number(s.size) || 4) * 5);
      target.globalCompositeOperation = 'source-over';
      target.fillStyle = s.color || '#111827';
      target.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      target.textBaseline = 'middle';
      target.fillText(String(s.text || ''), Number(s.x) || 0, Number(s.y) || 0);
      target.restore();
      return;
    }

    target.lineCap = 'round';
    target.lineJoin = 'round';
    target.lineWidth = s.tool === 'eraser' ? s.size * 3.5 : s.size;
    if (s.tool === 'eraser') {
      target.globalCompositeOperation = 'destination-out';
      target.strokeStyle = '#000000';
    } else {
      target.globalCompositeOperation = 'source-over';
      target.strokeStyle = s.color;
    }

    target.beginPath();
    if (s.tool === 'line') {
      target.moveTo(s.x0, s.y0);
      target.lineTo(s.x1, s.y1);
    } else if (s.tool === 'arrow') {
      target.moveTo(s.x0, s.y0);
      target.lineTo(s.x1, s.y1);
      const dx = s.x1 - s.x0;
      const dy = s.y1 - s.y0;
      const len = Math.hypot(dx, dy);
      if (len >= 4) {
        const angle = Math.atan2(dy, dx);
        const headLen = Math.max(14, (Number(s.size) || 4) * 4);
        target.moveTo(s.x1, s.y1);
        target.lineTo(
          s.x1 - headLen * Math.cos(angle - Math.PI / 6),
          s.y1 - headLen * Math.sin(angle - Math.PI / 6)
        );
        target.moveTo(s.x1, s.y1);
        target.lineTo(
          s.x1 - headLen * Math.cos(angle + Math.PI / 6),
          s.y1 - headLen * Math.sin(angle + Math.PI / 6)
        );
      }
    } else if (s.tool === 'rect') {
      target.rect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
    } else if (s.tool === 'circle') {
      const rx = Math.abs(s.x1 - s.x0) / 2;
      const ry = Math.abs(s.y1 - s.y0) / 2;
      const cx = (s.x0 + s.x1) / 2;
      const cy = (s.y0 + s.y1) / 2;
      target.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
    } else if (s.points && s.points.length === 1) {
      target.moveTo(s.points[0][0], s.points[0][1]);
      target.lineTo(s.points[0][0] + 0.1, s.points[0][1]);
    } else if (s.points && s.points.length > 1) {
      target.moveTo(s.points[0][0], s.points[0][1]);
      for (let i = 1; i < s.points.length; i += 1) {
        target.lineTo(s.points[i][0], s.points[i][1]);
      }
    }
    target.stroke();
    target.restore();
  }

  function pixelateAtPoint(targetCtx, cx, cy, brushSize) {
    const radius = Math.max(14, Math.round((Number(brushSize) || 4) * 4.5));
    const blockSize = Math.max(8, Math.round(radius / 2.2));
    const x0 = Math.max(0, Math.floor((cx - radius) / blockSize) * blockSize);
    const y0 = Math.max(0, Math.floor((cy - radius) / blockSize) * blockSize);
    const x1 = Math.min(canvasW, Math.ceil((cx + radius) / blockSize) * blockSize);
    const y1 = Math.min(canvasH, Math.ceil((cy + radius) / blockSize) * blockSize);
    const rw = x1 - x0;
    const rh = y1 - y0;
    if (rw <= 0 || rh <= 0) return;

    const imgData = targetCtx.getImageData(x0, y0, rw, rh);
    const data = imgData.data;

    for (let by = 0; by < rh; by += blockSize) {
      for (let bx = 0; bx < rw; bx += blockSize) {
        const centerX = x0 + bx + blockSize / 2;
        const centerY = y0 + by + blockSize / 2;
        if (Math.hypot(centerX - cx, centerY - cy) > radius) continue;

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
    targetCtx.putImageData(imgData, x0, y0);
  }

  function applyBlurStroke(targetCtx, s) {
    const pts = s && Array.isArray(s.points) ? s.points : [];
    if (pts.length === 0) return;
    const brushSize = Number(s.size) || 4;
    const radius = Math.max(14, Math.round(brushSize * 4.5));
    const step = Math.max(4, radius * 0.5);
    pixelateAtPoint(targetCtx, pts[0][0], pts[0][1], brushSize);
    for (let i = 1; i < pts.length; i += 1) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const dist = Math.hypot(x1 - x0, y1 - y0);
      if (dist > step) {
        const count = Math.ceil(dist / step);
        for (let k = 1; k <= count; k += 1) {
          const t = k / count;
          pixelateAtPoint(targetCtx, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, brushSize);
        }
      } else {
        pixelateAtPoint(targetCtx, x1, y1, brushSize);
      }
    }
  }

  function redraw() {
    if (!ctx || !inkCtx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);
    if (bgImage) {
      ctx.drawImage(bgImage, 0, 0, canvasW, canvasH);
    }

    if (showGrid) {
      ctx.save();
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = GRID_STEP; x < canvasW; x += GRID_STEP) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvasH);
      }
      for (let y = GRID_STEP; y < canvasH; y += GRID_STEP) {
        ctx.moveTo(0, y);
        ctx.lineTo(canvasW, y);
      }
      ctx.stroke();

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(canvasW / 2, 0);
      ctx.lineTo(canvasW / 2, canvasH);
      ctx.moveTo(0, canvasH / 2);
      ctx.lineTo(canvasW, canvasH / 2);
      ctx.stroke();
      ctx.restore();
    }

    inkCtx.clearRect(0, 0, canvasW, canvasH);
    const list = activeStroke ? [...strokes, activeStroke] : strokes;
    for (const s of list) {
      if (s && s.tool === 'blur') {
        ctx.drawImage(inkCanvas, 0, 0);
        inkCtx.clearRect(0, 0, canvasW, canvasH);
        applyBlurStroke(ctx, s);
      } else {
        drawStroke(inkCtx, s);
      }
    }
    ctx.drawImage(inkCanvas, 0, 0);
  }

  function hideTextInput({ commit = false } = {}) {
    if (!textInput) return;
    const pos = pendingTextPos;
    const val = textInput.value.trim();
    pendingTextPos = null;
    textInput.hidden = true;
    textInput.value = '';
    if (commit && pos && val) {
      strokes.push({
        tool: 'text',
        color,
        size,
        x: pos.x,
        y: pos.y,
        text: val,
      });
      redraw();
    }
  }

  function openTextInputAt(x, y) {
    if (!textInput) return;
    pendingTextPos = { x, y };
    const leftPct = Math.min(82, Math.max(1, (x / canvasW) * 100));
    const topPct = Math.min(88, Math.max(2, (y / canvasH) * 100));
    textInput.style.left = `${leftPct}%`;
    textInput.style.top = `${topPct}%`;
    textInput.style.color = color;
    textInput.style.fontSize = `${Math.max(14, Math.min(28, size * 2.2))}px`;
    textInput.value = '';
    textInput.hidden = false;
    requestAnimationFrame(() => {
      if (textInput && !textInput.hidden) textInput.focus();
    });
  }

  function setTool(nextTool) {
    if (pendingTextPos) hideTextInput({ commit: true });
    tool = nextTool || 'pen';
    for (const btn of toolBtns) {
      const active = btn.dataset.tool === tool;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (canvas) {
      canvas.style.cursor = tool === 'text' ? 'text' : 'crosshair';
    }
  }

  function setColor(nextColor) {
    color = nextColor || '#111827';
    for (const btn of colorBtns) {
      const active = btn.dataset.color === color;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (textInput && !textInput.hidden) {
      textInput.style.color = color;
    }
    if (tool === 'eraser' || tool === 'blur') setTool('pen');
  }

  function setGrid(enabled) {
    showGrid = Boolean(enabled);
    if (gridBtn) {
      gridBtn.classList.toggle('is-active', showGrid);
      gridBtn.setAttribute('aria-pressed', showGrid ? 'true' : 'false');
    }
    redraw();
  }

  function open(options = {}) {
    if (!modal || !canvas) return;
    if (!options.onSave && hooks && hooks.getActiveThread && !hooks.getActiveThread()) {
      if (hooks.showToast) hooks.showToast('Select or create a thread first');
      return;
    }
    hideTextInput({ commit: false });
    activeOnSave = typeof options.onSave === 'function' ? options.onSave : null;
    bgImage = null;
    const init = options.initialData;
    if (init && typeof init === 'object') {
      resizeCanvases(DEFAULT_CANVAS_W, DEFAULT_CANVAS_H);
      strokes = cloneStrokes(init.strokes);
      setGrid(Boolean(init.showGrid));
    } else {
      resizeCanvases(DEFAULT_CANVAS_W, DEFAULT_CANVAS_H);
      strokes = [];
      setGrid(false);
    }
    activeStroke = null;
    setTool('pen');
    setColor(options.backgroundImageUrl ? '#ef4444' : '#111827');
    if (sizeInput) {
      sizeInput.value = '4';
      size = 4;
    }
    if (modalTitleEl) {
      modalTitleEl.textContent =
        options.title ||
        (options.backgroundImageUrl
          ? 'Markup Photo'
          : init
            ? 'Edit Drawing'
            : 'Insert Drawing / Math Whiteboard');
    }
    if (insertBtn) {
      insertBtn.textContent =
        options.submitLabel ||
        (options.backgroundImageUrl
          ? 'Apply Markup'
          : init
            ? 'Save Drawing'
            : 'Insert Drawing');
    }
    if (options.backgroundImageUrl) {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1200;
        let w = img.naturalWidth || img.width || DEFAULT_CANVAS_W;
        let h = img.naturalHeight || img.height || DEFAULT_CANVAS_H;
        if (w > maxDim || h > maxDim) {
          const scale = maxDim / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        bgImage = img;
        resizeCanvases(w, h);
        modal.hidden = false;
        redraw();
      };
      img.onerror = () => {
        if (hooks && hooks.showToast) hooks.showToast('Could not load photo for markup');
      };
      img.src = options.backgroundImageUrl;
      return;
    }
    modal.hidden = false;
    redraw();
  }

  function close() {
    if (!modal) return;
    hideTextInput({ commit: false });
    modal.hidden = true;
    bgImage = null;
    activeStroke = null;
    activeOnSave = null;
  }

  function isOpen() {
    return Boolean(modal && !modal.hidden);
  }

  function handlePointerDown(ev) {
    if (!canvas) return;
    if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === 'mouse') return;
    const [x, y] = getPoint(ev);
    if (tool === 'text') {
      ev.preventDefault();
      if (pendingTextPos) hideTextInput({ commit: true });
      openTextInputAt(x, y);
      return;
    }
    if (pendingTextPos) hideTextInput({ commit: true });
    if (canvas.setPointerCapture && ev.pointerId !== undefined) {
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch {
        // Synthetic pointer events in tests may not register an active pointerId
      }
    }
    ev.preventDefault();
    if (tool === 'line' || tool === 'arrow' || tool === 'rect' || tool === 'circle') {
      activeStroke = { tool, color, size, x0: x, y0: y, x1: x, y1: y };
    } else {
      activeStroke = { tool, color, size, points: [[x, y]] };
    }
    redraw();
  }

  function handlePointerMove(ev) {
    if (!activeStroke) return;
    ev.preventDefault();
    const [x, y] = getPoint(ev);
    if (
      activeStroke.tool === 'line' ||
      activeStroke.tool === 'arrow' ||
      activeStroke.tool === 'rect' ||
      activeStroke.tool === 'circle'
    ) {
      activeStroke.x1 = x;
      activeStroke.y1 = y;
    } else {
      activeStroke.points.push([x, y]);
    }
    redraw();
  }

  function finishStroke() {
    if (!activeStroke) return;
    strokes.push(activeStroke);
    activeStroke = null;
    redraw();
  }

  function handleInsert() {
    if (!canvas || !hooks) return;
    if (pendingTextPos) hideTextInput({ commit: true });
    if (bgImage && strokes.length === 0) {
      if (hooks.showToast) hooks.showToast('Draw, add text, or blur first');
      return;
    }
    if (!bgImage && strokes.length === 0 && !showGrid) {
      if (hooks.showToast) hooks.showToast('Draw something first');
      return;
    }
    redraw();
    const savedOnSave = activeOnSave;
    const isPhotoMarkup = Boolean(bgImage);
    const hasBlur = strokes.some((s) => s && s.tool === 'blur');
    const drawingData = (isPhotoMarkup || hasBlur)
      ? null
      : {
        version: 1,
        showGrid,
        strokes: cloneStrokes(strokes),
      };
    if (insertBtn) insertBtn.disabled = true;
    canvas.toBlob(async (blob) => {
      if (insertBtn) insertBtn.disabled = false;
      if (!blob) {
        if (hooks.showToast) hooks.showToast('Could not export drawing');
        return;
      }
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const prefix = isPhotoMarkup ? 'markup' : 'drawing';
      const file = new File([blob], `${prefix}-${stamp}.png`, { type: 'image/png' });
      if (drawingData) file._drawingData = drawingData;
      if (savedOnSave) {
        try {
          await savedOnSave(file, drawingData);
          close();
        } catch (err) {
          if (hooks.showToast) hooks.showToast((err && err.message) || 'Could not save drawing');
        }
        return;
      }
      if (hooks.addPendingFiles) hooks.addPendingFiles([file]);
      close();
      if (hooks.showToast) hooks.showToast('Drawing attached — press Send to post');
    }, 'image/png');
  }

  function init(nextHooks) {
    hooks = nextHooks || {};
    modal = document.getElementById('drawing-modal');
    if (!modal) return;
    modalTitleEl = document.getElementById('drawing-modal-title');
    canvas = document.getElementById('drawing-canvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d', { willReadFrequently: true });
    inkCanvas = document.createElement('canvas');
    inkCtx = inkCanvas.getContext('2d');
    resizeCanvases(DEFAULT_CANVAS_W, DEFAULT_CANVAS_H);

    textInput = document.getElementById('drawing-text-input');
    sizeInput = document.getElementById('drawing-size');
    gridBtn = document.getElementById('drawing-grid-btn');
    undoBtn = document.getElementById('drawing-undo-btn');
    clearBtn = document.getElementById('drawing-clear-btn');
    closeBtn = document.getElementById('drawing-close-btn');
    cancelBtn = document.getElementById('drawing-cancel-btn');
    insertBtn = document.getElementById('drawing-insert-btn');
    toolBtns = Array.from(modal.querySelectorAll('.drawing-tool-btn[data-tool]'));
    colorBtns = Array.from(modal.querySelectorAll('.drawing-color-btn[data-color]'));

    for (const btn of toolBtns) {
      btn.addEventListener('click', () => setTool(btn.dataset.tool));
    }
    for (const btn of colorBtns) {
      btn.addEventListener('click', () => setColor(btn.dataset.color));
    }
    if (sizeInput) {
      sizeInput.addEventListener('input', () => {
        size = Number(sizeInput.value) || 4;
      });
    }
    if (gridBtn) {
      gridBtn.addEventListener('click', () => setGrid(!showGrid));
    }
    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        if (pendingTextPos) hideTextInput({ commit: false });
        strokes.pop();
        redraw();
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (pendingTextPos) hideTextInput({ commit: false });
        strokes = [];
        activeStroke = null;
        redraw();
      });
    }
    if (textInput) {
      textInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          ev.stopPropagation();
          hideTextInput({ commit: true });
        } else if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          hideTextInput({ commit: false });
        }
      });
      textInput.addEventListener('blur', () => {
        if (pendingTextPos) hideTextInput({ commit: true });
      });
    }
    if (closeBtn) closeBtn.addEventListener('click', close);
    if (cancelBtn) cancelBtn.addEventListener('click', close);
    if (insertBtn) insertBtn.addEventListener('click', handleInsert);

    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) close();
    });

    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerup', finishStroke);
    canvas.addEventListener('pointercancel', finishStroke);

    redraw();
  }

  window.ThreadsDrawing = {
    init,
    open,
    close,
    isOpen,
  };
})();
