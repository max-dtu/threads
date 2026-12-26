(() => {
  'use strict';

  // Branded Snapcode-style Shareable QR Card PNG generator & modal.
  // Uses pure-JS window.ThreadsQR (zero external dependencies, 100% offline).

  let hooks = null;
  let modal = null;
  let titleEl = null;
  let canvas = null;
  let hintEl = null;
  let copyBtn = null;
  let downloadBtn = null;
  let closeBtn = null;
  let currentUrl = '';
  let currentSlug = 'threads';

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function renderCardToCanvas(targetCanvas, opts = {}) {
    if (!targetCanvas || !window.ThreadsQR) return false;
    const payloadUrl = String(opts.payloadUrl || '').trim();
    if (!payloadUrl) return false;

    const matrix = window.ThreadsQR.encodeMatrix(payloadUrl);
    const W = 720;
    const H = 900;
    targetCanvas.width = W;
    targetCanvas.height = H;
    const ctx = targetCanvas.getContext('2d');

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#09111f');
    bg.addColorStop(1, '#0f2320');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle emerald glow border
    drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 40);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Top badge pill
    const badgeText = String(opts.badgeText || 'THREADS').toUpperCase();
    ctx.font = '700 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const badgeW = Math.min(W - 120, Math.max(180, ctx.measureText(badgeText).width + 54));
    const badgeX = (W - badgeW) / 2;
    drawRoundedRect(ctx, badgeX, 68, badgeW, 46, 23);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#34d399';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, W / 2, 91);

    // Title & subtitle
    const rawTitle = String(opts.title || 'Threads');
    const title = rawTitle.length > 28 ? `${rawTitle.slice(0, 27)}…` : rawTitle;
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 42px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(title, W / 2, 166);

    const subtitle = String(opts.subtitle || 'Scan to connect on Threads');
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(subtitle, W / 2, 212);

    // White QR container with quiet zone
    const qrBoxSize = 480;
    const qrBoxX = (W - qrBoxSize) / 2;
    const qrBoxY = 256;
    drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 32);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    const quietModules = 4;
    const totalModules = matrix.size + quietModules * 2;
    const cellSize = Math.floor(qrBoxSize / totalModules);
    const drawnSize = cellSize * totalModules;
    const startX = Math.floor((W - drawnSize) / 2) + quietModules * cellSize;
    const startY = Math.floor(qrBoxY + (qrBoxSize - drawnSize) / 2) + quietModules * cellSize;

    ctx.fillStyle = '#0f172a';
    for (let r = 0; r < matrix.size; r += 1) {
      const row = matrix.modules[r];
      for (let c = 0; c < matrix.size; c += 1) {
        if (row[c]) {
          ctx.fillRect(startX + c * cellSize, startY + r * cellSize, cellSize, cellSize);
        }
      }
    }

    // Footer hint & app URL
    const footerHint = String(opts.footerHint || '');
    if (footerHint) {
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
      ctx.fillText(footerHint, W / 2, 792);
    }

    ctx.fillStyle = '#64748b';
    ctx.font = '500 19px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('max-dtu.github.io/threads', W / 2, 836);
    return true;
  }

  function slugify(str) {
    return String(str || 'threads')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'threads';
  }

  function open(opts = {}) {
    if (!modal || !canvas) return false;
    currentUrl = String(opts.payloadUrl || '').trim();
    currentSlug = slugify(opts.filenameSlug || opts.title);
    try {
      const ok = renderCardToCanvas(canvas, opts);
      if (!ok) {
        if (hooks && hooks.showToast) hooks.showToast('Could not generate QR code');
        return false;
      }
    } catch (err) {
      if (hooks && hooks.showToast) hooks.showToast((err && err.message) || 'QR payload is too large');
      return false;
    }
    if (titleEl) titleEl.textContent = opts.modalTitle || 'QR Share Card';
    if (hintEl) hintEl.textContent = opts.caption || 'Print it, post it, or let someone scan it with their phone camera.';
    modal.hidden = false;
    return true;
  }

  function close() {
    if (modal) modal.hidden = true;
  }

  function isOpen() {
    return Boolean(modal && !modal.hidden);
  }

  function init(nextHooks) {
    hooks = nextHooks || {};
    modal = document.getElementById('qr-card-modal');
    if (!modal) return;
    titleEl = document.getElementById('qr-card-modal-title');
    canvas = document.getElementById('qr-card-canvas');
    hintEl = document.getElementById('qr-card-hint');
    copyBtn = document.getElementById('qr-card-copy-btn');
    downloadBtn = document.getElementById('qr-card-download-btn');
    closeBtn = document.getElementById('qr-card-close-btn');

    if (closeBtn) closeBtn.addEventListener('click', close);
    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) close();
    });
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        if (!currentUrl) return;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(currentUrl);
          }
          if (hooks && hooks.showToast) hooks.showToast('✓ Share link copied');
        } catch {
          if (hooks && hooks.showToast) hooks.showToast('Could not copy link');
        }
      });
    }
    if (downloadBtn) {
      downloadBtn.addEventListener('click', () => {
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = `threads-qr-${currentSlug}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
        if (hooks && hooks.showToast) hooks.showToast('✓ QR Card PNG downloaded');
      });
    }
  }

  window.ThreadsQrCard = {
    init,
    open,
    close,
    isOpen,
    renderCardToCanvas,
  };
})();
