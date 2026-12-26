(() => {
  'use strict';

  // Google-Docs-style Insert Drawing / Math Whiteboard modal.
  // Uses a vector stroke list composited via an offscreen transparent ink canvas
  // so Math Grid toggles non-destructively and Eraser never erases the grid.

  const CANVAS_W = 960;
  const CANVAS_H = 540;
  const GRID_STEP = 30;

  let hooks = null;
  let modal = null;
  let canvas = null;
  let ctx = null;
  let inkCanvas = null;
  let inkCtx = null;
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

  function getPoint(ev) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? CANVAS_W / rect.width : 1;
    const scaleY = rect.height > 0 ? CANVAS_H / rect.height : 1;
    return [(ev.clientX - rect.left) * scaleX, (ev.clientY - rect.top) * scaleY];
  }

  function drawStroke(target, s) {
    target.save();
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

  function redraw() {
    if (!ctx || !inkCtx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    if (showGrid) {
      ctx.save();
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = GRID_STEP; x < CANVAS_W; x += GRID_STEP) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CANVAS_H);
      }
      for (let y = GRID_STEP; y < CANVAS_H; y += GRID_STEP) {
        ctx.moveTo(0, y);
        ctx.lineTo(CANVAS_W, y);
      }
      ctx.stroke();

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(CANVAS_W / 2, 0);
      ctx.lineTo(CANVAS_W / 2, CANVAS_H);
      ctx.moveTo(0, CANVAS_H / 2);
      ctx.lineTo(CANVAS_W, CANVAS_H / 2);
      ctx.stroke();
      ctx.restore();
    }

    inkCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    for (const s of strokes) drawStroke(inkCtx, s);
    if (activeStroke) drawStroke(inkCtx, activeStroke);
    ctx.drawImage(inkCanvas, 0, 0);
  }

  function setTool(nextTool) {
    tool = nextTool || 'pen';
    for (const btn of toolBtns) {
      const active = btn.dataset.tool === tool;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function setColor(nextColor) {
    color = nextColor || '#111827';
    for (const btn of colorBtns) {
      const active = btn.dataset.color === color;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (tool === 'eraser') setTool('pen');
  }

  function setGrid(enabled) {
    showGrid = Boolean(enabled);
    if (gridBtn) {
      gridBtn.classList.toggle('is-active', showGrid);
      gridBtn.setAttribute('aria-pressed', showGrid ? 'true' : 'false');
    }
    redraw();
  }

  function open() {
    if (!modal || !canvas) return;
    if (hooks && hooks.getActiveThread && !hooks.getActiveThread()) {
      if (hooks.showToast) hooks.showToast('Select or create a thread first');
      return;
    }
    strokes = [];
    activeStroke = null;
    setTool('pen');
    setColor('#111827');
    if (sizeInput) {
      sizeInput.value = '4';
      size = 4;
    }
    setGrid(false);
    modal.hidden = false;
    redraw();
  }

  function close() {
    if (!modal) return;
    modal.hidden = true;
    activeStroke = null;
  }

  function isOpen() {
    return Boolean(modal && !modal.hidden);
  }

  function handlePointerDown(ev) {
    if (!canvas) return;
    if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === 'mouse') return;
    if (canvas.setPointerCapture && ev.pointerId !== undefined) {
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch {
        // Synthetic pointer events in tests may not register an active pointerId
      }
    }
    ev.preventDefault();
    const [x, y] = getPoint(ev);
    if (tool === 'line' || tool === 'rect' || tool === 'circle') {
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
    if (activeStroke.tool === 'line' || activeStroke.tool === 'rect' || activeStroke.tool === 'circle') {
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
    if (strokes.length === 0 && !showGrid) {
      if (hooks.showToast) hooks.showToast('Draw something first');
      return;
    }
    redraw();
    if (insertBtn) insertBtn.disabled = true;
    canvas.toBlob((blob) => {
      if (insertBtn) insertBtn.disabled = false;
      if (!blob) {
        if (hooks.showToast) hooks.showToast('Could not export drawing');
        return;
      }
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const file = new File([blob], `drawing-${stamp}.png`, { type: 'image/png' });
      if (hooks.addPendingFiles) hooks.addPendingFiles([file]);
      close();
      if (hooks.showToast) hooks.showToast('Drawing attached — press Send to post');
    }, 'image/png');
  }

  function init(nextHooks) {
    hooks = nextHooks || {};
    modal = document.getElementById('drawing-modal');
    if (!modal) return;
    canvas = document.getElementById('drawing-canvas');
    if (!canvas) return;
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    ctx = canvas.getContext('2d');
    inkCanvas = document.createElement('canvas');
    inkCanvas.width = CANVAS_W;
    inkCanvas.height = CANVAS_H;
    inkCtx = inkCanvas.getContext('2d');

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
        strokes.pop();
        redraw();
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        strokes = [];
        activeStroke = null;
        redraw();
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
