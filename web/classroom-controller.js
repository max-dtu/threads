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
    return window.ThreadsDomain.slugify(str, { fallback: 'course', maxLen: 48 });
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
    const wsRes = typeof hooks.ensureWorkspaceForImport === 'function'
      ? hooks.ensureWorkspaceForImport({
          title: String(courseName || 'Course 101').trim(),
          kind: 'school',
          icon: '🎓',
          reuseByName: false,
        })
      : null;
    const clusterId = wsRes && wsRes.workspace ? wsRes.workspace.id : '';
    const specs = window.ThreadsDomain.buildClassroomPackSpec(
      courseName,
      (ident && ident.name) || '',
      (ident && ident.fingerprint) || ''
    );
    const created = {};
    for (const spec of specs) {
      const th = await hooks.createClassroomThread({ ...spec, workspaceId: clusterId }, color || spec.color);
      created[spec.role] = th;
    }
    await hooks.persistState();
    if (typeof hooks.renderWorkspaceSwitcher === 'function') hooks.renderWorkspaceSwitcher();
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
        hooks.showToast('✓ Course Pack created (3 threads ready)');
      }
    }
    return {
      announcementsThread: created.announcements || null,
      lecturesThread: created.lectures || null,
      qaThread: created.qa || null,
    };
  }

  let lastImportBatch = null; // { threadIds: [], prevActiveThreadId, title }
  let aiModal = null;
  let manageWsModal = null;
  let manageWsTitleEl = null;
  let manageWsActiveTab = 'import';
  let manageWsTabs = [];
  let manageWsPanels = {};
  let importWsTargetHintEl = null;
  let aiTopicInp = null;
  let aiJsonInp = null;
  let aiStatusEl = null;
  let aiLintEl = null;
  let aiMergeCb = null;
  let aiUndoBtn = null;
  let aiImportBtn = null;
  let exportWsTitleInp = null;
  let exportWsListEl = null;
  let exportWsCountEl = null;
  let exportWsSubmitBtn = null;
  let exportWsZipBtn = null;
  let exportWsHtmlBtn = null;
  let shareWsTitleInp = null;
  let shareWsListEl = null;
  let shareWsCountEl = null;
  let shareWsStatusEl = null;
  let shareWsRelayLabelEl = null;
  let shareWsSubmitBtn = null;

  function syncUndoBtn() {
    if (!aiUndoBtn) return;
    aiUndoBtn.hidden = !(manageWsActiveTab === 'import' && lastImportBatch && lastImportBatch.threadIds.length > 0);
  }

  function hasUndoableImport() {
    return Boolean(lastImportBatch && lastImportBatch.threadIds.length > 0);
  }

  async function undoLastImport() {
    if (!lastImportBatch || !lastImportBatch.threadIds.length) {
      return { ok: false, error: 'No recent AI import to undo' };
    }
    if (!hooks || typeof hooks.removeImportedThreads !== 'function') {
      return { ok: false, error: 'Undo handler unavailable' };
    }
    const batch = lastImportBatch;
    lastImportBatch = null;
    syncUndoBtn();
    await hooks.removeImportedThreads(batch.threadIds, batch.prevActiveThreadId, batch.mediaIds || [], {
      createdWorkspaceId: batch.createdWorkspaceId || null,
      prevActiveWorkspaceId: batch.prevActiveWorkspaceId || 'personal',
    });
    const n = batch.threadIds.length;
    if (hooks.showToast) {
      hooks.showToast(`↩ Undid import "${batch.title}" (${n} ${n === 1 ? 'thread' : 'threads'} removed)`);
    }
    return { ok: true, removedCount: n, removedThreadIds: batch.threadIds.slice() };
  }

  async function importWorkspaceBundle(bundleOrJson, { openQr = false, mode = 'create', targetWorkspace = 'auto' } = {}) {
    if (!hooks || !window.ThreadsDomain || !window.ThreadsDomain.parseWorkspaceBundleJson) {
      return { ok: false, error: 'Workspace importer not initialized' };
    }
    const ident = await hooks.ensureIdentity();
    const validation = window.ThreadsDomain.validateWorkspaceBundle
      ? window.ThreadsDomain.validateWorkspaceBundle(bundleOrJson, {
          fallbackInstructor: (ident && ident.name) || '',
          instructorFp: (ident && ident.fingerprint) || '',
        })
      : null;
    const parsed = validation
      ? {
          ok: validation.ok,
          error: validation.error || (validation.errors && validation.errors[0] && validation.errors[0].message) || '',
          bundle: validation.bundle,
          stats: validation.stats,
          sourceFormat: validation.sourceFormat,
        }
      : window.ThreadsDomain.parseWorkspaceBundleJson(bundleOrJson, {
          fallbackInstructor: (ident && ident.name) || '',
          instructorFp: (ident && ident.fingerprint) || '',
        });
    if (!parsed.ok && !parsed.bundle) {
      if (hooks.showToast) hooks.showToast(parsed.error);
      return validation || parsed;
    }
    const { bundle, stats, sourceFormat } = parsed;
    const summary = validation ? validation.summary : null;
    const warnings = validation ? validation.warnings : [];
    const prevActiveThreadId = hooks.getActiveThreadId ? hooks.getActiveThreadId() : null;
    const prevActiveWorkspaceId = hooks.getActiveWorkspace ? hooks.getActiveWorkspace().id : 'personal';
    const isCourseBundle = sourceFormat === window.ThreadsDomain.COURSE_BUNDLE_FORMAT;
    let wsRes = null;
    let idMap = null;
    let mediaMetaById = null;
    let savedMediaIds = [];
    if (Array.isArray(bundle.media) && bundle.media.length > 0 && typeof hooks.importWorkspaceMedia === 'function') {
      const mRes = await hooks.importWorkspaceMedia(bundle.media);
      if (mRes) {
        idMap = mRes.idMap || null;
        mediaMetaById = mRes.mediaMetaById || null;
        savedMediaIds = Array.isArray(mRes.savedIds) ? mRes.savedIds : [];
      }
    }
    const rewriteRef = (s) =>
      idMap && window.ThreadsDomain.rewriteMediaReferences
        ? window.ThreadsDomain.rewriteMediaReferences(s, idMap)
        : s;
    const rewriteNotebook = (nb) =>
      idMap && nb
        ? {
            ...nb,
            cheatsheet: rewriteRef(nb.cheatsheet || ''),
            tabs: (Array.isArray(nb.tabs) ? nb.tabs : []).map((t) => ({
              ...t,
              content: rewriteRef(t.content || ''),
            })),
          }
        : nb;

    if (
      mode === 'merge' &&
      hooks.getThreads &&
      window.ThreadsDomain.planWorkspaceMerge &&
      typeof hooks.addNodeToThread === 'function' &&
      typeof hooks.editNodeInThread === 'function'
    ) {
      const plan = window.ThreadsDomain.planWorkspaceMerge(hooks.getThreads(), bundle, {
        resolveMessages: hooks.resolveThreadNodes,
      });
      const existingMatchIds = plan.actions
        .filter((a) => a.action === 'update' && a.thread && a.thread.id)
        .map((a) => a.thread.id);
      if (targetWorkspace !== 'current' && typeof hooks.ensureWorkspaceForImport === 'function') {
        wsRes = hooks.ensureWorkspaceForImport({
          title: bundle.title || 'Imported Workspace',
          kind: isCourseBundle ? 'school' : 'custom',
          icon: isCourseBundle ? '🎓' : '📁',
          existingThreadIds: existingMatchIds,
          reuseByName: true,
        });
      }
      const clusterId = wsRes && wsRes.workspace ? wsRes.workspace.id : '';
      const createdThreadIds = [];
      const touched = [];
      for (const act of plan.actions) {
        if (act.action === 'create') {
          const spec = act.spec;
          const starterMessages = (spec.messages || []).map((m) =>
            typeof m === 'string' ? rewriteRef(m) : { ...m, text: rewriteRef(m.text) }
          );
          const th = await hooks.createClassroomThread(
            { ...spec, starterMessages, workspaceId: clusterId },
            spec.color || bundle.color,
            mediaMetaById
          );
          if (spec.notebook && typeof hooks.seedCourseNotebook === 'function') {
            hooks.seedCourseNotebook(th.id, rewriteNotebook(spec.notebook));
          }
          createdThreadIds.push(th.id);
          touched.push({ id: th.id, title: th.title, action: 'created' });
        } else if (act.action === 'update') {
          const th = act.thread;
          if (clusterId && clusterId !== 'personal' && !th.workspaceId) {
            th.workspaceId = clusterId;
          }
          for (const op of act.ops || []) {
            if (op.op === 'revise') {
              await hooks.editNodeInThread(th.id, op.nodeId, rewriteRef(op.text));
            } else if (op.op === 'append') {
              await hooks.addNodeToThread(th.id, { ...op.message, text: rewriteRef(op.message.text) });
            }
          }
          if (act.spec.notebook && typeof hooks.mergeCourseNotebook === 'function') {
            hooks.mergeCourseNotebook(th.id, rewriteNotebook(act.spec.notebook));
          }
          let metaChanged = false;
          if (act.spec.color && act.spec.color !== th.color) {
            th.color = act.spec.color;
            metaChanged = true;
          }
          if (Boolean(act.spec.pinned) !== Boolean(th.pinned)) {
            th.pinned = Boolean(act.spec.pinned);
            metaChanged = true;
          }
          if (metaChanged) {
            th.updatedAt = Date.now();
            if (th.sync && typeof hooks.syncPushThread === 'function') hooks.syncPushThread(th);
          }
          touched.push({ id: th.id, title: th.title, action: 'updated' });
        }
      }
      if (bundle.notebook && typeof hooks.mergeCourseNotebook === 'function') {
        hooks.mergeCourseNotebook(touched[0] ? touched[0].id : null, rewriteNotebook(bundle.notebook));
      }
      if (createdThreadIds.length > 0 || (wsRes && wsRes.created)) {
        lastImportBatch = {
          threadIds: createdThreadIds,
          prevActiveThreadId,
          prevActiveWorkspaceId,
          createdWorkspaceId: wsRes && wsRes.created ? wsRes.workspace.id : null,
          title: bundle.title,
          mediaIds: savedMediaIds,
        };
        syncUndoBtn();
      }
      await hooks.persistState();
      if (typeof hooks.renderWorkspaceSwitcher === 'function') hooks.renderWorkspaceSwitcher();
      hooks.renderThreadList();
      if (touched[0]) hooks.selectThread(touched[0].id);
      if (hooks.showToast) {
        const c = plan.counts;
        const msg = `✓ Merged "${bundle.title}" (${c.updatedThreads} updated, ${c.createdThreads} new, +${c.appendedNodes} nodes, ${c.revisedNodes} revised)`;
        hooks.showToast(msg, createdThreadIds.length > 0
          ? { durationMs: 9000, actionLabel: 'Undo new', onAction: () => { undoLastImport(); } }
          : 5000
        );
      }
      return {
        ok: true,
        mode: 'merge',
        format: window.ThreadsDomain.WORKSPACE_BUNDLE_FORMAT,
        sourceFormat,
        title: bundle.title,
        workspaceId: wsRes && wsRes.workspace ? wsRes.workspace.id : prevActiveWorkspaceId,
        workspaceName: wsRes && wsRes.workspace ? wsRes.workspace.name : undefined,
        stats,
        summary,
        warnings,
        merge: plan.counts,
        threadIds: touched.map((t) => t.id),
        threads: touched,
      };
    }

    if (targetWorkspace !== 'current' && typeof hooks.ensureWorkspaceForImport === 'function') {
      wsRes = hooks.ensureWorkspaceForImport({
        title: bundle.title || 'Imported Workspace',
        kind: isCourseBundle ? 'school' : 'custom',
        icon: isCourseBundle ? '🎓' : '📁',
        reuseByName: false,
      });
    }
    const clusterId = wsRes && wsRes.workspace ? wsRes.workspace.id : '';
    const created = [];
    const roleMap = {};
    for (const spec of bundle.threads) {
      const starterMessages = (spec.messages || []).map((m) =>
        typeof m === 'string' ? rewriteRef(m) : { ...m, text: rewriteRef(m.text) }
      );
      const th = await hooks.createClassroomThread(
        {
          ...spec,
          starterMessages,
          workspaceId: clusterId,
        },
        spec.color || bundle.color,
        mediaMetaById
      );
      if (spec.notebook && typeof hooks.seedCourseNotebook === 'function') {
        hooks.seedCourseNotebook(th.id, rewriteNotebook(spec.notebook));
      }
      if (spec.role) roleMap[spec.role] = th.id;
      created.push({ thread: th, role: spec.role || '' });
    }
    if (bundle.notebook && typeof hooks.seedCourseNotebook === 'function') {
      hooks.seedCourseNotebook(created[0] ? created[0].thread.id : null, rewriteNotebook(bundle.notebook));
    }
    const threadIds = created.map((c) => c.thread.id);
    if (bundle.schedule && wsRes && wsRes.workspace) {
      const schedApi = window.ThreadsCourseSchedule || window.ThreadsDomain;
      if (schedApi && schedApi.sanitizeStudentStudyPlan) {
        wsRes.workspace.studyPlan = schedApi.sanitizeStudentStudyPlan({
          enabled: false,
          mode: bundle.schedule.mode,
          days: bundle.schedule.suggestedDays || [1, 5],
          time: bundle.schedule.defaultTime || '18:00',
          schedule: bundle.schedule,
        });
      }
    }
    lastImportBatch = {
      threadIds,
      prevActiveThreadId,
      prevActiveWorkspaceId,
      createdWorkspaceId: wsRes && wsRes.created ? wsRes.workspace.id : null,
      title: bundle.title,
      mediaIds: savedMediaIds,
    };
    syncUndoBtn();
    await hooks.persistState();
    if (typeof hooks.renderWorkspaceSwitcher === 'function') hooks.renderWorkspaceSwitcher();
    hooks.renderThreadList();
    if (bundle.schedule && wsRes && wsRes.workspace && typeof hooks.onCourseScheduleImported === 'function') {
      hooks.onCourseScheduleImported(wsRes.workspace.id, bundle.schedule);
    }
    const lecturesEntry = created.find((c) => c.role === 'lectures');
    const qaEntry = created.find((c) => c.role === 'qa');
    const focusEntry = lecturesEntry || created[0];
    if (focusEntry) {
      hooks.selectThread(focusEntry.thread.id);
    }
    if (openQr && qaEntry) {
      const joinLink = await buildJoinLinkForThread(qaEntry.thread);
      if (joinLink && window.ThreadsQrCard && window.ThreadsQrCard.open) {
        window.ThreadsQrCard.open({
          badgeText: 'SLIDE-1 COURSE QR',
          title: bundle.title,
          subtitle: 'Scan to join Q&A & Live Polls (No Login)',
          payloadUrl: joinLink,
          footerHint: 'Zero-signup Classroom Join',
        });
      }
    }
    if (hooks.showToast) {
      const summaryText = sourceFormat === window.ThreadsDomain.COURSE_BUNDLE_FORMAT
        ? `✓ Imported "${bundle.title}" (${stats.lectureCount} lectures, ${stats.labCount} labs)`
        : `✓ Imported "${bundle.title}" (${stats.threadCount} ${stats.threadCount === 1 ? 'thread' : 'threads'}, ${stats.messageCount} ${stats.messageCount === 1 ? 'node' : 'nodes'})`;
      hooks.showToast(summaryText, {
        durationMs: 9000,
        actionLabel: 'Undo',
        onAction: () => { undoLastImport(); },
      });
    }
    return {
      ok: true,
      mode: 'create',
      format: window.ThreadsDomain.WORKSPACE_BUNDLE_FORMAT,
      sourceFormat,
      title: bundle.title,
      workspaceId: wsRes && wsRes.workspace ? wsRes.workspace.id : prevActiveWorkspaceId,
      workspaceName: wsRes && wsRes.workspace ? wsRes.workspace.name : undefined,
      stats,
      summary,
      warnings,
      threadIds,
      threads: created.map((c) => ({
        id: c.thread.id,
        title: c.thread.title,
        ...(c.role ? { role: c.role } : {}),
      })),
      roleMap,
    };
  }

  async function importCourseBundle(bundleOrJson, opts = {}) {
    const res = await importWorkspaceBundle(bundleOrJson, opts);
    if (!res || !res.ok) return res;
    if (res.sourceFormat === (window.ThreadsDomain && window.ThreadsDomain.COURSE_BUNDLE_FORMAT)) {
      return {
        ok: true,
        title: res.title,
        stats: res.stats,
        threadIds: res.threadIds,
        threads: {
          announcements: res.roleMap.announcements || null,
          lectures: res.roleMap.lectures || null,
          qa: res.roleMap.qa || null,
        },
      };
    }
    return res;
  }

  function updateAiCourseStatus() {
    if (!aiStatusEl || !aiJsonInp || !window.ThreadsDomain || !window.ThreadsDomain.parseWorkspaceBundleJson) return null;
    const clearLint = () => {
      if (!aiLintEl) return;
      aiLintEl.replaceChildren();
      aiLintEl.hidden = true;
    };
    const raw = aiJsonInp.value.trim();
    if (!raw) {
      aiStatusEl.textContent = 'Paste or upload a threads-workspace-v1 (or threads-course-v1) JSON file.';
      aiStatusEl.className = 'ai-course-status';
      clearLint();
      return null;
    }
    const res = window.ThreadsDomain.validateWorkspaceBundle
      ? window.ThreadsDomain.validateWorkspaceBundle(raw)
      : window.ThreadsDomain.parseWorkspaceBundleJson(raw);
    if (!res.bundle) {
      aiStatusEl.textContent = res.error || (res.errors && res.errors[0] && res.errors[0].message) || 'Invalid workspace bundle.';
      aiStatusEl.className = 'ai-course-status is-error';
      clearLint();
      return null;
    }
    const { bundle, stats, sourceFormat, summary } = res;
    const errors = Array.isArray(res.errors) ? res.errors : [];
    const warnings = Array.isArray(res.warnings) ? res.warnings : [];
    const bits = [];
    if (sourceFormat === window.ThreadsDomain.COURSE_BUNDLE_FORMAT) {
      bits.push(`${stats.threadCount} threads`, `${stats.lectureCount} lectures`, `${stats.labCount} labs`);
    } else {
      bits.push(`${stats.threadCount} ${stats.threadCount === 1 ? 'thread' : 'threads'}`, `${stats.messageCount} ${stats.messageCount === 1 ? 'node' : 'nodes'}`);
    }
    if (summary && summary.features) {
      const f = summary.features;
      if (f.texMath) bits.push(`${f.texMath} TeX`);
      if (f.jsCells) bits.push(`${f.jsCells} JS`);
      if (f.appWidgets) bits.push(`${f.appWidgets} Apps`);
      if (f.mermaidDiagrams) bits.push(`${f.mermaidDiagrams} Mermaid`);
      if (f.quiz) bits.push(`${f.quiz} Quizzes`);
      if (f.cloze) bits.push(`${f.cloze} Cloze`);
    }
    if (stats.notebookTabCount) bits.push(`${stats.notebookTabCount} notebook tabs`);
    if (stats.mediaCount) bits.push(`${stats.mediaCount} media`);

    let mergeSuffix = '';
    if (aiMergeCb && aiMergeCb.checked && hooks && hooks.getThreads && window.ThreadsDomain.planWorkspaceMerge) {
      const plan = window.ThreadsDomain.planWorkspaceMerge(hooks.getThreads(), bundle, {
        resolveMessages: hooks.resolveThreadNodes,
      });
      const c = plan.counts;
      mergeSuffix = ` · ↻ Merge: ${c.updatedThreads} updated, ${c.createdThreads} new, +${c.appendedNodes} nodes, ${c.revisedNodes} revised`;
    }

    const prefix = errors.length > 0
      ? `✗ ${errors.length} ${errors.length === 1 ? 'error' : 'errors'}: `
      : (warnings.length > 0 ? `⚠ ${warnings.length} ${warnings.length === 1 ? 'warning' : 'warnings'} · ` : '✓ Ready: ');
    aiStatusEl.textContent = `${prefix}"${bundle.title}" · ${bits.join(' · ')}${mergeSuffix}`;
    aiStatusEl.className = errors.length > 0
      ? 'ai-course-status is-error'
      : (warnings.length > 0 ? 'ai-course-status is-warn' : 'ai-course-status is-valid');

    if (aiLintEl) {
      const items = [
        ...errors.map((e) => ({ cls: 'is-error', label: `✗ ${e.message}` })),
        ...warnings.map((w) => ({ cls: 'is-warn', label: `⚠ ${w.message}` })),
      ];
      aiLintEl.replaceChildren();
      if (items.length === 0) {
        aiLintEl.hidden = true;
      } else {
        for (const it of items.slice(0, 6)) {
          const row = document.createElement('div');
          row.className = `ai-course-lint-item ${it.cls}`;
          row.textContent = it.label;
          aiLintEl.appendChild(row);
        }
        if (items.length > 6) {
          const more = document.createElement('div');
          more.className = 'ai-course-lint-item';
          more.textContent = `+ ${items.length - 6} more issue(s)`;
          aiLintEl.appendChild(more);
        }
        aiLintEl.hidden = false;
      }
    }
    return res;
  }

  function openAiCourseModal() {
    if (!aiModal) return;
    window.ThreadsUI.openDialog(aiModal);
    requestAnimationFrame(() => {
      if (aiTopicInp) aiTopicInp.focus();
    });
  }

  function closeAiCourseModal() {
    if (!aiModal) return;
    window.ThreadsUI.closeDialog(aiModal);
  }

  function isAiCourseModalOpen() {
    return Boolean(aiModal && window.ThreadsUI.isDialogOpen(aiModal));
  }

  function exportWorkspaceToFile(threadIds, customTitle = '') {
    if (!hooks) return;
    const bundle = hooks.exportWorkspaceBundle
      ? hooks.exportWorkspaceBundle(threadIds, customTitle)
      : (hooks.exportActiveCourse ? hooks.exportActiveCourse() : null);
    if (!bundle) {
      if (hooks.showToast) hooks.showToast('Create or open a thread first to export');
      return;
    }
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const isWorkspace = bundle.format === (window.ThreadsDomain && window.ThreadsDomain.WORKSPACE_BUNDLE_FORMAT);
    a.download = `${slugify(bundle.title)}.${isWorkspace ? 'threads.json' : 'threads-course.json'}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (hooks.showToast) hooks.showToast(`✓ Exported ${isWorkspace ? '.threads.json' : '.threads-course.json'}`);
  }

  function updateThreadPickerCount(listEl, countEl, submitBtn) {
    if (!listEl || !countEl) return 0;
    const checked = listEl.querySelectorAll('input[type="checkbox"]:checked').length;
    countEl.textContent = `${checked} selected`;
    if (submitBtn) submitBtn.disabled = checked === 0;
    if (listEl === exportWsListEl) {
      if (exportWsZipBtn) exportWsZipBtn.disabled = checked === 0;
      if (exportWsHtmlBtn) exportWsHtmlBtn.disabled = checked === 0;
    }
    return checked;
  }

  function getCheckedThreadIds(listEl) {
    if (!listEl) return [];
    return Array.from(listEl.querySelectorAll('input[type="checkbox"]:checked')).map((cb) => cb.value);
  }

  function wireThreadPickerBulkButtons(listEl, allBtn, clearBtn, onUpdate) {
    if (!listEl) return;
    if (allBtn) {
      allBtn.addEventListener('click', () => {
        for (const cb of listEl.querySelectorAll('input[type="checkbox"]')) cb.checked = true;
        onUpdate();
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        for (const cb of listEl.querySelectorAll('input[type="checkbox"]')) cb.checked = false;
        onUpdate();
      });
    }
  }

  function getDefaultShareableThreads(threadIds) {
    if (!hooks) return [];
    if (typeof hooks.getShareableThreads === 'function') {
      return hooks.getShareableThreads(threadIds);
    }
    return [];
  }

  function describeThreadRoleBadge(th) {
    if (th.isBroadcast) return '📢 Broadcast';
    if (th.collabMode === 'append' || th.collabMode === 'edit') return '💬 Collab';
    if (th.verifiable) return '🔒 Verifiable';
    return '📝 Local';
  }

  function populateWorkspaceThreadPicker({ listEl, countEl, submitBtn, titleInp, presetThreadIds, emptyText }) {
    if (!listEl) return;
    const all = getDefaultShareableThreads();
    const batchIds = lastImportBatch && Array.isArray(lastImportBatch.threadIds)
      ? lastImportBatch.threadIds.filter((id) => all.some((t) => t.id === id))
      : [];
    const preselected = new Set(
      Array.isArray(presetThreadIds) && presetThreadIds.length > 0
        ? presetThreadIds
        : (batchIds.length > 0 ? batchIds : all.map((t) => t.id))
    );
    if (titleInp) {
      const activeWs = hooks && hooks.getActiveWorkspace ? hooks.getActiveWorkspace() : null;
      const defaultTitle = (activeWs && activeWs.id !== 'personal' ? activeWs.name : '')
        || (lastImportBatch && lastImportBatch.title)
        || (all.length === 1 ? all[0].title : '')
        || 'My Course Workspace';
      titleInp.value = String(defaultTitle).slice(0, 80);
    }
    listEl.replaceChildren();
    if (all.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'modal-desc';
      empty.style.margin = '4px 6px';
      empty.textContent = emptyText;
      listEl.appendChild(empty);
    } else {
      for (const th of all) {
        const row = document.createElement('label');
        row.className = 'share-ws-row';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = th.id;
        cb.checked = preselected.has(th.id);
        cb.addEventListener('change', () => updateThreadPickerCount(listEl, countEl, submitBtn));
        const name = document.createElement('span');
        name.className = 'share-ws-title';
        name.textContent = (hooks && hooks.getThreadDisplayTitle ? hooks.getThreadDisplayTitle(th) : th.title) || 'Untitled';
        const badge = document.createElement('span');
        badge.className = 'share-ws-badge';
        badge.textContent = describeThreadRoleBadge(th);
        row.append(cb, name, badge);
        listEl.appendChild(row);
      }
    }
    updateThreadPickerCount(listEl, countEl, submitBtn);
  }

  function populateExportTab(presetThreadIds) {
    populateWorkspaceThreadPicker({
      listEl: exportWsListEl,
      countEl: exportWsCountEl,
      submitBtn: exportWsSubmitBtn,
      titleInp: exportWsTitleInp,
      presetThreadIds,
      emptyText: 'No exportable threads yet. Create or import a thread first.',
    });
  }

  function populateShareTab(presetThreadIds) {
    populateWorkspaceThreadPicker({
      listEl: shareWsListEl,
      countEl: shareWsCountEl,
      submitBtn: shareWsSubmitBtn,
      titleInp: shareWsTitleInp,
      presetThreadIds,
      emptyText: 'No shareable threads yet. Create or import a course first.',
    });
    if (shareWsRelayLabelEl) {
      const relayUrl = hooks && hooks.getEffectiveRelayUrl ? hooks.getEffectiveRelayUrl() : '';
      shareWsRelayLabelEl.textContent = relayUrl ? `Relay: ${relayUrl}` : 'Relay: Disabled (local-only)';
    }
    const schedWrap = document.getElementById('share-ws-schedule-wrap');
    if (schedWrap && window.ThreadsScheduleController && window.ThreadsScheduleController.renderTeacherScheduleEditor) {
      const activeWs = hooks && hooks.getActiveWorkspace ? hooks.getActiveWorkspace() : null;
      const initSched = activeWs && activeWs.studyPlan ? activeWs.studyPlan.schedule : null;
      window.ThreadsScheduleController.renderTeacherScheduleEditor(schedWrap, initSched);
    }
    if (shareWsStatusEl) {
      shareWsStatusEl.textContent = '';
      shareWsStatusEl.className = 'ai-course-status';
    }
    if (shareWsSubmitBtn) {
      shareWsSubmitBtn.textContent = 'Generate Link & QR';
    }
  }

  function setManageWorkspaceTab(tab, { focus = false, presetThreadIds = null } = {}) {
    const next = (tab === 'export' || tab === 'share') ? tab : 'import';
    manageWsActiveTab = next;
    if (manageWsTitleEl) {
      manageWsTitleEl.textContent = 'Import / Export Pack';
    }
    for (const btn of manageWsTabs) {
      const isActive = btn.dataset.wsTab === next;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    }
    for (const key of ['import', 'export', 'share']) {
      if (manageWsPanels[key]) manageWsPanels[key].hidden = key !== next;
    }
    if (aiImportBtn) aiImportBtn.hidden = next !== 'import';
    if (exportWsSubmitBtn) exportWsSubmitBtn.hidden = next !== 'export';
    if (exportWsZipBtn) exportWsZipBtn.hidden = next !== 'export';
    if (exportWsHtmlBtn) exportWsHtmlBtn.hidden = next !== 'export';
    if (shareWsSubmitBtn) shareWsSubmitBtn.hidden = next !== 'share';
    syncUndoBtn();
    if (next === 'import') {
      if (importWsTargetHintEl) {
        importWsTargetHintEl.textContent = 'Imports create a new workspace automatically (or update the matching workspace when merging).';
      }
      updateAiCourseStatus();
    } else if (next === 'export') {
      populateExportTab(presetThreadIds);
    } else {
      populateShareTab(presetThreadIds);
    }
    if (focus) {
      requestAnimationFrame(() => {
        if (next === 'import' && aiJsonInp) aiJsonInp.focus();
        else if (next === 'export' && exportWsTitleInp) exportWsTitleInp.focus();
        else if (next === 'share' && shareWsTitleInp) shareWsTitleInp.focus();
      });
    }
  }

  function openManageWorkspaceModal(initialTab = 'import', presetThreadIds = null) {
    if (!manageWsModal) return;
    setManageWorkspaceTab(initialTab, { focus: true, presetThreadIds });
    window.ThreadsUI.openDialog(manageWsModal);
  }

  function closeManageWorkspaceModal() {
    if (!manageWsModal) return;
    window.ThreadsUI.closeDialog(manageWsModal);
  }

  function isManageWorkspaceModalOpen() {
    return Boolean(manageWsModal && window.ThreadsUI.isDialogOpen(manageWsModal));
  }

  function openImportWorkspaceModal() {
    openManageWorkspaceModal('import');
  }

  function closeImportWorkspaceModal() {
    closeManageWorkspaceModal();
  }

  function isImportWorkspaceModalOpen() {
    return isManageWorkspaceModalOpen();
  }

  function openShareWorkspaceModal(presetThreadIds) {
    openManageWorkspaceModal('share', presetThreadIds);
  }

  function closeShareWorkspaceModal() {
    closeManageWorkspaceModal();
  }

  function isShareWorkspaceModalOpen() {
    return isManageWorkspaceModalOpen();
  }

  async function shareWorkspace(threadIds, { title = '', openQr = true, schedule = null, onProgress = null } = {}) {
    if (!hooks || !window.ThreadsSync || typeof window.ThreadsSync.publishWorkspaceShareLink !== 'function') {
      return { ok: false, error: 'Workspace sharing is not initialized' };
    }
    const relayUrl = hooks.getEffectiveRelayUrl ? hooks.getEffectiveRelayUrl() : '';
    if (!relayUrl) {
      const err = 'Connect a relay in Sync settings to generate a live Workspace Link / QR.';
      if (hooks.showToast) hooks.showToast(err);
      return { ok: false, error: err };
    }
    let targetIds = Array.isArray(threadIds) && threadIds.length > 0 ? threadIds : null;
    if (!targetIds && lastImportBatch && Array.isArray(lastImportBatch.threadIds) && lastImportBatch.threadIds.length > 0) {
      targetIds = lastImportBatch.threadIds;
    }
    const threads = getDefaultShareableThreads(targetIds || undefined);
    if (threads.length === 0) {
      return { ok: false, error: 'Select at least one thread to share.' };
    }
    const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
    const studyAnnotationsMap = hooks.getStudyAnnotations ? hooks.getStudyAnnotations() : {};
    const ownerFp = hooks.getOwnerFp ? hooks.getOwnerFp() : '';
    const finalTitle = String(title || (lastImportBatch && lastImportBatch.title) || (threads.length === 1 ? threads[0].title : 'Shared Workspace')).trim();
    const res = await window.ThreadsSync.publishWorkspaceShareLink({
      baseAppUrl,
      relayUrl,
      title: finalTitle,
      threads,
      studyAnnotationsMap,
      ownerFp,
      schedule,
      onProgress,
    });
    if (hooks.persistState) await hooks.persistState();
    if (openQr && res && res.ok && window.ThreadsQrCard && window.ThreadsQrCard.open) {
      window.ThreadsQrCard.open({
        badgeText: 'WORKSPACE QR',
        title: res.title,
        subtitle: `Scan to join all ${res.threadCount} ${res.threadCount === 1 ? 'thread' : 'threads'} (No Login)`,
        payloadUrl: res.url,
        footerHint: 'Zero-signup Course Join',
      });
    }
    return res;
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

    aiModal = document.getElementById('ai-course-modal');
    manageWsModal = document.getElementById('manage-workspace-modal');
    manageWsTitleEl = document.getElementById('manage-ws-modal-title');
    manageWsTabs = manageWsModal ? Array.from(manageWsModal.querySelectorAll('[data-ws-tab]')) : [];
    manageWsPanels = {
      import: document.getElementById('manage-ws-panel-import'),
      export: document.getElementById('manage-ws-panel-export'),
      share: document.getElementById('manage-ws-panel-share'),
    };
    importWsTargetHintEl = document.getElementById('import-ws-target-hint');
    aiTopicInp = document.getElementById('ai-course-topic');
    aiJsonInp = document.getElementById('ai-course-json-input');
    aiStatusEl = document.getElementById('ai-course-status');
    aiLintEl = document.getElementById('ai-course-lint-list');
    aiMergeCb = document.getElementById('ai-course-merge-cb');
    aiUndoBtn = document.getElementById('ai-course-undo-btn');
    syncUndoBtn();
    if (aiMergeCb) {
      aiMergeCb.addEventListener('change', updateAiCourseStatus);
    }
    const aiClose = document.getElementById('ai-course-close-btn');
    const aiCancel = document.getElementById('ai-course-cancel-btn');
    const aiCopyPrompt = document.getElementById('ai-course-copy-prompt-btn');
    const aiNodeTopicInp = document.getElementById('ai-node-lang-topic');
    const aiNodeCopyBtn = document.getElementById('ai-node-lang-copy-btn');
    const aiFileBtn = document.getElementById('ai-course-file-btn');
    const aiFileInp = document.getElementById('ai-course-file-input');
    aiImportBtn = document.getElementById('ai-course-import-btn');
    const aiPromptsImportBtn = document.getElementById('ai-prompts-open-import-btn');
    const manageWsClose = document.getElementById('manage-ws-close-btn');
    const manageWsCancel = document.getElementById('manage-ws-cancel-btn');
    if (aiPromptsImportBtn) {
      aiPromptsImportBtn.addEventListener('click', () => {
        closeAiCourseModal();
        openManageWorkspaceModal('import');
      });
    }
    for (const btn of manageWsTabs) {
      btn.addEventListener('click', () => {
        setManageWorkspaceTab(btn.dataset.wsTab, { focus: false });
      });
    }
    if (manageWsClose) manageWsClose.addEventListener('click', closeManageWorkspaceModal);
    if (manageWsCancel) manageWsCancel.addEventListener('click', closeManageWorkspaceModal);
    if (aiUndoBtn) {
      aiUndoBtn.addEventListener('click', () => {
        undoLastImport();
      });
    }
    if (aiClose) aiClose.addEventListener('click', closeAiCourseModal);
    if (aiCancel) aiCancel.addEventListener('click', closeAiCourseModal);
    if (aiJsonInp) {
      aiJsonInp.addEventListener('input', updateAiCourseStatus);
    }
    if (aiCopyPrompt) {
      aiCopyPrompt.addEventListener('click', async () => {
        const topic = aiTopicInp ? aiTopicInp.value.trim() : '';
        const siteUrl = `${window.location.origin}${window.location.pathname}`;
        const prompt = window.ThreadsDomain && window.ThreadsDomain.buildAiTeacherPrompt
          ? window.ThreadsDomain.buildAiTeacherPrompt(topic, siteUrl)
          : '';
        if (!prompt) return;
        try {
          await navigator.clipboard.writeText(prompt);
          if (hooks.showToast) hooks.showToast('✓ AI prompt copied — paste into Grok, Claude, or ChatGPT');
        } catch {
          window.prompt('Copy AI prompt:', prompt);
        }
      });
    }
    if (aiNodeCopyBtn) {
      aiNodeCopyBtn.addEventListener('click', async () => {
        const topic = aiNodeTopicInp ? aiNodeTopicInp.value.trim() : '';
        const siteUrl = `${window.location.origin}${window.location.pathname}`;
        const prompt = window.ThreadsNodeLang && window.ThreadsNodeLang.buildNodeLanguagePrompt
          ? window.ThreadsNodeLang.buildNodeLanguagePrompt(topic, siteUrl)
          : '';
        if (!prompt) return;
        try {
          await navigator.clipboard.writeText(prompt);
          if (hooks.showToast) hooks.showToast('✓ Copied Node Language prompt — paste into any AI!');
        } catch {
          window.prompt('Copy Node Language prompt:', prompt);
        }
      });
    }
    if (aiFileBtn && aiFileInp) {
      aiFileBtn.addEventListener('click', () => aiFileInp.click());
      aiFileInp.addEventListener('change', async () => {
        const f = aiFileInp.files && aiFileInp.files[0];
        aiFileInp.value = '';
        if (!f) return;
        if (/\.zip$/i.test(String(f.name || '')) && window.ThreadsZip) {
          try {
            const entries = await window.ThreadsZip.parseZip(await f.arrayBuffer());
            const parsed = window.ThreadsZip.parseRawMarkdownArchive(entries, f.name);
            let bundleObj = null;
            if (parsed.kind === 'workspace') {
              bundleObj = parsed.bundle;
            } else if (parsed.kind === 'thread' && parsed.nodes.length > 0) {
              bundleObj = {
                format: 'threads-workspace-v1',
                title: parsed.title || 'Imported Notes',
                threads: [{
                  title: parsed.title || 'Imported Thread',
                  verifiable: false,
                  messages: parsed.nodes.map((n) => ({ kind: 'message', text: n.text })),
                }],
              };
            }
            if (!bundleObj) {
              if (hooks.showToast) hooks.showToast('No .md files found inside that .zip archive');
              return;
            }
            if (aiJsonInp) aiJsonInp.value = JSON.stringify(bundleObj, null, 2);
            updateAiCourseStatus();
            if (hooks.showToast) hooks.showToast(`✓ Loaded ${f.name} — review and click Import Workspace`);
          } catch (err) {
            if (hooks.showToast) hooks.showToast((err && err.message) || 'Could not read .zip file');
          }
          return;
        }
        const text = await f.text();
        if (aiJsonInp) aiJsonInp.value = text;
        updateAiCourseStatus();
      });
    }
    if (aiImportBtn) {
      aiImportBtn.addEventListener('click', async () => {
        const raw = aiJsonInp ? aiJsonInp.value : '';
        const mode = aiMergeCb && aiMergeCb.checked ? 'merge' : 'create';
        const res = await importWorkspaceBundle(raw, { openQr: false, mode });
        if (res && res.ok) {
          if (aiJsonInp) aiJsonInp.value = '';
          closeManageWorkspaceModal();
        } else {
          updateAiCourseStatus();
        }
      });
    }

    exportWsTitleInp = document.getElementById('export-ws-title');
    exportWsListEl = document.getElementById('export-ws-list');
    exportWsCountEl = document.getElementById('export-ws-count');
    exportWsSubmitBtn = document.getElementById('export-ws-submit-btn');
    exportWsZipBtn = document.getElementById('export-ws-zip-btn');
    exportWsHtmlBtn = document.getElementById('export-ws-html-btn');
    const exportWsAll = document.getElementById('export-ws-select-all-btn');
    const exportWsClear = document.getElementById('export-ws-clear-btn');
    wireThreadPickerBulkButtons(
      exportWsListEl,
      exportWsAll,
      exportWsClear,
      () => updateThreadPickerCount(exportWsListEl, exportWsCountEl, exportWsSubmitBtn)
    );
    if (exportWsZipBtn && exportWsListEl) {
      exportWsZipBtn.addEventListener('click', () => {
        const ids = getCheckedThreadIds(exportWsListEl);
        if (ids.length === 0 || !window.ThreadsZip) return;
        const title = (exportWsTitleInp && exportWsTitleInp.value.trim()) || 'Workspace';
        const threads = hooks && hooks.getThreadObjects ? hooks.getThreadObjects(ids) : [];
        const notebookTabs = hooks && hooks.getActiveWorkspaceNotebookTabs ? hooks.getActiveWorkspaceNotebookTabs(ids) : [];
        const res = window.ThreadsZip.buildWorkspaceRawZip(
          { title, threads, notebookTabs },
          {
            getNodeText: (msg, raw) =>
              window.ThreadsMessageView && window.ThreadsMessageView.getRenderedNodeText
                ? window.ThreadsMessageView.getRenderedNodeText(msg, raw)
                : raw,
          }
        );
        if (!res || res.nodeCount + res.notebookCount === 0) {
          if (hooks.showToast) hooks.showToast('No text nodes to export');
          return;
        }
        const blob = new Blob([res.bytes], { type: 'application/zip' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = res.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (hooks.showToast) {
          const mediaNote = res.hasLocalMedia ? ' (local media: stays in Threads — use Offline HTML to bundle images)' : '';
          hooks.showToast(`✓ Exported ${res.filename} (${res.threadCount} folders, ${res.nodeCount} .md files)${mediaNote}`, res.hasLocalMedia ? 4800 : 2800);
        }
        closeManageWorkspaceModal();
      });
    }
    if (exportWsHtmlBtn && exportWsListEl) {
      exportWsHtmlBtn.addEventListener('click', async () => {
        const ids = getCheckedThreadIds(exportWsListEl);
        if (ids.length === 0 || !window.ThreadsPublish || !window.ThreadsPublish.generateWorkspaceOfflineHtml) return;
        const title = (exportWsTitleInp && exportWsTitleInp.value.trim()) || 'Workspace';
        const threads = hooks && hooks.getThreadObjects ? hooks.getThreadObjects(ids) : [];
        const notebookTabs = hooks && hooks.getActiveWorkspaceNotebookTabs ? hooks.getActiveWorkspaceNotebookTabs(ids) : [];
        exportWsHtmlBtn.disabled = true;
        exportWsHtmlBtn.textContent = 'Building…';
        try {
          const html = await window.ThreadsPublish.generateWorkspaceOfflineHtml({ title, threads, notebookTabs });
          const filename = `${slugify(title)}.html`;
          const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          if (hooks.showToast) hooks.showToast(`✓ Saved standalone offline HTML (${filename})`);
          closeManageWorkspaceModal();
        } catch (err) {
          if (hooks.showToast) hooks.showToast((err && err.message) || 'Could not build offline HTML');
        } finally {
          exportWsHtmlBtn.textContent = '🌐 Offline HTML';
          updateThreadPickerCount(exportWsListEl, exportWsCountEl, exportWsSubmitBtn);
        }
      });
    }
    if (exportWsSubmitBtn && exportWsListEl) {
      exportWsSubmitBtn.addEventListener('click', () => {
        const ids = getCheckedThreadIds(exportWsListEl);
        if (ids.length === 0) return;
        const title = exportWsTitleInp ? exportWsTitleInp.value.trim() : '';
        exportWorkspaceToFile(ids, title);
        closeManageWorkspaceModal();
      });
    }

    shareWsTitleInp = document.getElementById('share-ws-title');
    shareWsListEl = document.getElementById('share-ws-list');
    shareWsCountEl = document.getElementById('share-ws-count');
    shareWsStatusEl = document.getElementById('share-ws-status');
    shareWsRelayLabelEl = document.getElementById('share-ws-relay-label');
    shareWsSubmitBtn = document.getElementById('share-ws-submit-btn');
    const shareWsAll = document.getElementById('share-ws-select-all-btn');
    const shareWsClear = document.getElementById('share-ws-clear-btn');
    const shareWsSyncBtn = document.getElementById('share-ws-sync-btn');
    if (shareWsSyncBtn) {
      shareWsSyncBtn.addEventListener('click', () => {
        closeManageWorkspaceModal();
        if (hooks && hooks.openSyncModal) hooks.openSyncModal();
      });
    }
    wireThreadPickerBulkButtons(
      shareWsListEl,
      shareWsAll,
      shareWsClear,
      () => updateThreadPickerCount(shareWsListEl, shareWsCountEl, shareWsSubmitBtn)
    );
    if (shareWsSubmitBtn && shareWsListEl) {
      shareWsSubmitBtn.addEventListener('click', async () => {
        const ids = getCheckedThreadIds(shareWsListEl);
        if (ids.length === 0) return;
        const title = shareWsTitleInp ? shareWsTitleInp.value.trim() : '';
        shareWsSubmitBtn.disabled = true;
        shareWsSubmitBtn.textContent = `Syncing ${ids.length} ${ids.length === 1 ? 'thread' : 'threads'}…`;
        if (shareWsStatusEl) {
          shareWsStatusEl.textContent = 'Encrypting and publishing to zero-knowledge relay…';
          shareWsStatusEl.className = 'ai-course-status';
        }
        try {
          const schedWrap = document.getElementById('share-ws-schedule-wrap');
          const pickedSchedule = schedWrap && window.ThreadsScheduleController && window.ThreadsScheduleController.readTeacherScheduleEditor
            ? window.ThreadsScheduleController.readTeacherScheduleEditor(schedWrap)
            : null;
          const res = await shareWorkspace(ids, {
            title,
            openQr: true,
            schedule: pickedSchedule,
            onProgress: (cur, total, tTitle) => {
              shareWsSubmitBtn.textContent = `Syncing ${cur} / ${total}…`;
              if (shareWsStatusEl) {
                shareWsStatusEl.textContent = `Syncing ${cur} / ${total}: ${tTitle}`;
                shareWsStatusEl.className = 'ai-course-status';
              }
            },
          });
          if (res && res.ok) {
            closeManageWorkspaceModal();
            if (hooks.showToast) {
              hooks.showToast(`✓ Shared "${res.title}" (${res.threadCount} ${res.threadCount === 1 ? 'thread' : 'threads'}) in 1 link & QR`);
            }
          } else {
            if (shareWsStatusEl) {
              shareWsStatusEl.textContent = (res && res.error) || 'Could not generate workspace link.';
              shareWsStatusEl.className = 'ai-course-status is-error';
            }
          }
        } catch (err) {
          if (shareWsStatusEl) {
            shareWsStatusEl.textContent = (err && err.message) || 'Could not generate workspace link.';
            shareWsStatusEl.className = 'ai-course-status is-error';
          }
        } finally {
          shareWsSubmitBtn.textContent = 'Generate Link & QR';
          updateThreadPickerCount(shareWsListEl, shareWsCountEl, shareWsSubmitBtn);
        }
      });
    }
  }

  window.ThreadsClassroom = {
    init,
    createClassroomPack,
    importWorkspaceBundle,
    importCourseBundle,
    shareWorkspace,
    openManageWorkspaceModal,
    closeManageWorkspaceModal,
    isManageWorkspaceModalOpen,
    setManageWorkspaceTab,
    openShareWorkspaceModal,
    closeShareWorkspaceModal,
    isShareWorkspaceModalOpen,
    undoLastImport,
    hasUndoableImport,
    openAiCourseModal,
    closeAiCourseModal,
    isAiCourseModalOpen,
    openImportWorkspaceModal,
    closeImportWorkspaceModal,
    isImportWorkspaceModalOpen,
    exportWorkspaceToFile,
    openPollProjector,
    closePollProjector,
    isProjectorOpen,
    refreshProjectorIfOpen,
    exportPollCsv,
  };
})();
