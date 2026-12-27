(() => {
  'use strict';

  // Classroom / Course Pack + Live Poll Projector Mode + Attendance CSV Export.
  // Isolated behind ThreadsConfig.FEATURES.classroom.
  let hooks = null;
  let modal = null;
  let titleEl = null;
  let totalEl = null;
  let barsEl = null;
  let qrCanvas = null;
  let qrHintEl = null;
  let copyBtn = null;
  let refreshBtn = null;
  let csvBtn = null;
  let closeBtn = null;

  let activeProjector = null; // { threadId, messageId }
  let currentJoinLink = '';

  function slugify(str) {
    return String(str || 'course')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'course';
  }

  function drawQrToCanvas(targetCanvas, payloadUrl) {
    if (!targetCanvas || !window.ThreadsQR || !payloadUrl) return false;
    const matrix = window.ThreadsQR.encodeMatrix(payloadUrl);
    const sizePx = 320;
    targetCanvas.width = sizePx;
    targetCanvas.height = sizePx;
    const ctx = targetCanvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sizePx, sizePx);

    const quiet = 4;
    const totalModules = matrix.size + quiet * 2;
    const cell = Math.max(1, Math.floor(sizePx / totalModules));
    const drawn = cell * totalModules;
    const offset = Math.floor((sizePx - drawn) / 2) + quiet * cell;
    ctx.fillStyle = '#0f172a';
    for (let r = 0; r < matrix.size; r += 1) {
      const row = matrix.modules[r];
      for (let c = 0; c < matrix.size; c += 1) {
        if (row[c]) ctx.fillRect(offset + c * cell, offset + r * cell, cell, cell);
      }
    }
    return true;
  }

  function getThreadAndMsg(threadId, messageId) {
    if (!hooks) return { thread: null, msg: null };
    const thread = hooks.getThreadById ? hooks.getThreadById(threadId) : null;
    if (!thread || !Array.isArray(thread.messages)) return { thread: null, msg: null };
    const resolved =
      thread.verifiable && window.ThreadsChain && window.ThreadsChain.resolveRevisions
        ? window.ThreadsChain.resolveRevisions(thread.messages)
        : thread.messages;
    const msg = resolved.find((m) => m && m.id === messageId) || thread.messages.find((m) => m && m.id === messageId) || null;
    return { thread, msg };
  }

  function renderProjectorBars(thread, msg) {
    if (!barsEl || !totalEl || !titleEl) return;
    const cfg = window.ThreadsChain.parsePollConfig(msg.text || '');
    const vs = window.ThreadsChain.computeVoteSummary(msg, thread.quorumSize || 0);
    titleEl.textContent = cfg.promptText || hooks.getThreadDisplayTitle(thread) || 'Live Poll';

    const quorumText = vs.quorumSize > 0
      ? (vs.quorumMet ? ` · ✓ Quorum met (${vs.total}/${vs.quorumSize})` : ` · Quorum ${vs.total}/${vs.quorumSize}`)
      : '';
    totalEl.textContent = `${vs.total} ${vs.total === 1 ? 'response' : 'responses'}${quorumText}`;

    barsEl.replaceChildren();
    for (const opt of vs.counts) {
      const row = document.createElement('div');
      row.className = 'projector-bar-row';

      const head = document.createElement('div');
      head.className = 'projector-bar-head';
      const lbl = document.createElement('span');
      lbl.className = 'projector-bar-label';
      lbl.setAttribute('translate', 'no');
      lbl.textContent = opt.label;
      const stat = document.createElement('span');
      stat.className = 'projector-bar-stat';
      stat.textContent = `${opt.count} (${opt.pct}%)`;
      head.append(lbl, stat);

      const track = document.createElement('div');
      track.className = 'projector-bar-track';
      const fill = document.createElement('div');
      fill.className = 'projector-bar-fill';
      fill.style.width = `${Math.max(0, Math.min(100, Number(opt.pct) || 0))}%`;
      track.appendChild(fill);

      row.append(head, track);
      barsEl.appendChild(row);
    }
  }

  async function buildJoinLinkForThread(thread) {
    if (!hooks || !thread || !window.ThreadsSync) return '';
    try {
      if (thread.verifiable && !thread.sync) {
        await hooks.prepareThreadForCollab(thread, 'append');
      } else if (!thread.sync) {
        const relayUrl = hooks.getEffectiveRelayUrl ? hooks.getEffectiveRelayUrl() : '';
        if (relayUrl) await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
      }
      if (!thread.sync || !thread.sync.channelId) return '';
      const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
      return (
        window.ThreadsSync.createLiveActionLink(baseAppUrl, thread, {
          includeWrite: true,
          collabMode: thread.collabMode || 'append',
          ownerFp: thread.ownerFp,
        }) || ''
      );
    } catch {
      return '';
    }
  }

  async function openPollProjector(thread, msg) {
    if (!modal || !thread || !msg || !window.ThreadsChain) return;
    activeProjector = { threadId: thread.id, messageId: msg.id };
    currentJoinLink = '';
    renderProjectorBars(thread, msg);
    if (copyBtn) copyBtn.disabled = true;
    if (qrCanvas) {
      qrCanvas.hidden = true;
    }
    if (qrHintEl) {
      qrHintEl.textContent = 'Preparing live join QR…';
    }
    modal.hidden = false;

    const joinLink = await buildJoinLinkForThread(thread);
    if (!activeProjector || activeProjector.threadId !== thread.id) return;
    currentJoinLink = joinLink;
    if (joinLink && qrCanvas && drawQrToCanvas(qrCanvas, joinLink)) {
      qrCanvas.hidden = false;
      if (copyBtn) copyBtn.disabled = false;
      if (qrHintEl) qrHintEl.textContent = 'Scan with phone camera to vote live (no signup)';
    } else {
      if (qrHintEl) qrHintEl.textContent = 'Connect relay sync in Settings to generate a live QR code.';
    }
  }

  function closePollProjector() {
    if (!modal) return;
    modal.hidden = true;
    activeProjector = null;
    currentJoinLink = '';
  }

  function isProjectorOpen() {
    return Boolean(modal && !modal.hidden && activeProjector);
  }

  function refreshProjectorIfOpen(thread) {
    if (!isProjectorOpen() || !thread || activeProjector.threadId !== thread.id) return;
    const { thread: latestThread, msg } = getThreadAndMsg(activeProjector.threadId, activeProjector.messageId);
    if (latestThread && msg) renderProjectorBars(latestThread, msg);
  }

  function exportPollCsv(thread, msg) {
    if (!hooks || !thread || !msg || !window.ThreadsChain || !window.ThreadsDomain.buildPollResultsCsv) return;
    const cfg = window.ThreadsChain.parsePollConfig(msg.text || '');
    const vs = window.ThreadsChain.computeVoteSummary(msg, thread.quorumSize || 0);
    const title = hooks.getThreadDisplayTitle(thread) || thread.title || 'Poll';
    const csv = window.ThreadsDomain.buildPollResultsCsv(title, cfg.promptText || title, vs);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slugify(title)}-poll-results.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (hooks.showToast) hooks.showToast('✓ Poll / Attendance CSV exported');
  }

  async function createClassroomPack(courseName, color) {
    if (!hooks || !window.ThreadsDomain.buildClassroomPackSpec) return null;
    const ident = await hooks.ensureIdentity();
    const specs = window.ThreadsDomain.buildClassroomPackSpec(
      courseName,
      (ident && ident.name) || '',
      (ident && ident.fingerprint) || ''
    );
    const created = {};
    for (const spec of specs) {
      const th = await hooks.createClassroomThread(spec, color || spec.color);
      created[spec.role] = th;
    }
    await hooks.persistState();
    hooks.renderThreadList();
    const qaThread = created.qa;
    if (qaThread) {
      hooks.selectThread(qaThread.id);
      const joinLink = await buildJoinLinkForThread(qaThread);
      if (joinLink && window.ThreadsQrCard && window.ThreadsQrCard.open) {
        window.ThreadsQrCard.open({
          badgeText: 'SLIDE-1 COURSE QR',
          title: String(courseName || 'Course 101').trim(),
          subtitle: 'Scan to join Q&A & Live Polls (No Login)',
          payloadUrl: joinLink,
          footerHint: 'Zero-signup Classroom Join',
        });
      } else if (hooks.showToast) {
        hooks.showToast('✓ Course Pack created (4 threads ready)');
      }
    }
    return {
      announcementsThread: created.announcements || null,
      assignmentsThread: created.assignments || null,
      qaThread: created.qa || null,
      notesThread: created.notes || null,
    };
  }

  function init(nextHooks) {
    hooks = nextHooks || {};
    modal = document.getElementById('poll-projector-modal');
    if (!modal) return;
    titleEl = document.getElementById('projector-title');
    totalEl = document.getElementById('projector-total');
    barsEl = document.getElementById('projector-bars');
    qrCanvas = document.getElementById('projector-qr-canvas');
    qrHintEl = document.getElementById('projector-qr-hint');
    copyBtn = document.getElementById('projector-copy-btn');
    refreshBtn = document.getElementById('projector-refresh-btn');
    csvBtn = document.getElementById('projector-csv-btn');
    closeBtn = document.getElementById('projector-close-btn');

    if (closeBtn) closeBtn.addEventListener('click', closePollProjector);
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        if (!currentJoinLink) return;
        try {
          await navigator.clipboard.writeText(currentJoinLink);
          if (hooks.showToast) hooks.showToast('✓ Live join link copied');
        } catch {
          window.prompt('Copy live join link:', currentJoinLink);
        }
      });
    }
    if (refreshBtn) {
      refreshBtn.addEventListener('click', async () => {
        if (!activeProjector) return;
        const { thread } = getThreadAndMsg(activeProjector.threadId, activeProjector.messageId);
        if (!thread) return;
        if (hooks.syncPullThread) await hooks.syncPullThread(thread);
        refreshProjectorIfOpen(thread);
      });
    }
    if (csvBtn) {
      csvBtn.addEventListener('click', () => {
        if (!activeProjector) return;
        const { thread, msg } = getThreadAndMsg(activeProjector.threadId, activeProjector.messageId);
        if (thread && msg) exportPollCsv(thread, msg);
      });
    }
  }

  window.ThreadsClassroom = {
    init,
    createClassroomPack,
    openPollProjector,
    closePollProjector,
    isProjectorOpen,
    refreshProjectorIfOpen,
    exportPollCsv,
  };
})();
