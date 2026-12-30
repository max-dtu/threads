(() => {
  'use strict';

  // Private Student Study Layer — unified floating My Notebook modal (Cheatsheet,
  // Slide Note, Highlights, Course Progress, Flashcards & custom + tabs) plus inline
  // text highlights (<mark class="study-hl">) and tiny passive meta badges.
  // Isolated behind ThreadsConfig.FEATURES.studyLayer.

  const COLORS = ['yellow', 'green', 'blue', 'pink'];
  const MODAL_PREFS_KEY = 'threads_study_modal_v1';
  const MOBILE_BREAKPOINT = 768;
  const MOBILE_SPLIT_DEFAULT_VH = 50;
  const MOBILE_SPLIT_MIN_VH = 28;
  const MOBILE_SPLIT_MAX_VH = 88;
  const SIDE_BY_SIDE_MIN_MODAL_W = 540;
  const TABS_DEFAULT_W = 192;
  const SPLIT_DEFAULT_PCT = 50;
  const SPLIT_MIN_PCT = 0;
  const SPLIT_MAX_PCT = 100;
  const SPLIT_SNAP_EDGE_PCT = 7;
  const TABS_MIN_W = 110;
  const TABS_MAX_W = 360;
  const TABS_SNAP_COLLAPSE = 60;
  const MAIN_MIN_W = 160;
  const EXCLUDED_SELECTOR =
    'script, style, code, pre, button, input, textarea, select, math, .md-code-cell, .md-embed-card, .md-miniapp-card, .md-link-card, .study-sheet-modal, .study-hl-bar, mark.study-hl';

  let hooks = null;
  let toolbarEl = null;
  let notePreviewEl = null;
  let removeBtnEl = null;
  let noteBtnEl = null;
  let activeMessageId = null;
  let editingHlId = null;
  let activeSelection = null; // { threadId, messageId, quote, occurrence }
  let activeMark = null; // { threadId, messageId, hlId }
  let activeScrollContainer = null;
  let selectionTimer = null;
  let openedAt = 0;
  let openedScrollTop = 0;
  let bound = false;

  function getAnnotationsMap() {
    const st = hooks && hooks.getState ? hooks.getState() : null;
    if (!st) return {};
    if (!st.studyAnnotations || typeof st.studyAnnotations !== 'object') {
      st.studyAnnotations = {};
    }
    return st.studyAnnotations;
  }

  function getEntry(threadId, messageId) {
    if (!threadId || !messageId) return null;
    const map = getAnnotationsMap();
    const tMap = map[threadId];
    return tMap && tMap[messageId] ? tMap[messageId] : null;
  }

  function makeEmptyEntry() {
    return { highlights: [], note: '', status: '', updatedAt: 0 };
  }

  function hasContent(entry) {
    if (window.ThreadsDomain && window.ThreadsDomain.hasStudyAnnotation) {
      return window.ThreadsDomain.hasStudyAnnotation(entry);
    }
    return Boolean(
      entry &&
        ((Array.isArray(entry.highlights) && entry.highlights.length > 0) ||
          (typeof entry.note === 'string' && entry.note.trim().length > 0) ||
          entry.status === 'review' ||
          entry.status === 'mastered')
    );
  }

  function getDisplayMessages(thread) {
    if (!thread || !Array.isArray(thread.messages)) return [];
    return thread.verifiable && window.ThreadsChain && window.ThreadsChain.resolveRevisions
      ? window.ThreadsChain.resolveRevisions(thread.messages)
      : thread.messages;
  }

  function resolveActiveMessage(thread) {
    const msgs = getDisplayMessages(thread);
    if (msgs.length === 0) return null;
    if (activeMessageId) {
      const hit = msgs.find((m) => m && m.id === activeMessageId);
      if (hit) return hit;
    }
    const splitId = hooks && hooks.getSplitNodeId ? hooks.getSplitNodeId() : null;
    if (splitId) {
      const hit = msgs.find((m) => m && m.id === splitId);
      if (hit) return hit;
    }
    return msgs[msgs.length - 1] || null;
  }

  function getSlideLabel(msg, idx) {
    const raw = String((msg && msg.text) || '').trim();
    const firstLine = raw
      .split('\n')
      .map((l) => l.trim())
      .find(Boolean) || `Node ${idx + 1}`;
    const clean = firstLine.replace(/^#+\s*/, '').replace(/[`*_]/g, '').trim();
    const short = clean.length > 36 ? `${clean.slice(0, 36).trim()}…` : clean;
    return `${idx + 1}. ${short || `Node ${idx + 1}`}`;
  }

  function getWorkspaceIdFor(threadOrWsId) {
    if (typeof threadOrWsId === 'string') {
      const s = threadOrWsId.trim();
      if (s.startsWith('ws_nb:')) return s.slice('ws_nb:'.length) || 'personal';
      if (s) return s;
    }
    if (threadOrWsId && typeof threadOrWsId === 'object' && typeof threadOrWsId.workspaceId === 'string' && threadOrWsId.workspaceId.trim()) {
      return threadOrWsId.workspaceId.trim();
    }
    if (hooks && hooks.getActiveWorkspaceId) return hooks.getActiveWorkspaceId() || 'personal';
    return 'personal';
  }

  function getNotebookKey(threadOrWsId) {
    if (typeof threadOrWsId === 'string' && threadOrWsId.startsWith('ws_nb:')) return threadOrWsId;
    const wsId = getWorkspaceIdFor(threadOrWsId);
    if (window.ThreadsDomain && window.ThreadsDomain.getWorkspaceNotebookKey) {
      return window.ThreadsDomain.getWorkspaceNotebookKey(wsId);
    }
    return `ws_nb:${wsId || 'personal'}`;
  }

  function getActiveWorkspaceLabel(thread) {
    const wsId = getWorkspaceIdFor(thread);
    if (hooks && hooks.getWorkspaceById) {
      const ws = hooks.getWorkspaceById(wsId);
      if (ws && ws.name) return ws.name;
    }
    if (hooks && hooks.getActiveWorkspace) {
      const ws = hooks.getActiveWorkspace();
      if (ws && ws.name && (!wsId || ws.id === wsId)) return ws.name;
    }
    return wsId === 'personal' ? 'Personal' : wsId;
  }

  function getWorkspaceThreads(thread) {
    const wsId = getWorkspaceIdFor(thread);
    if (hooks && hooks.getWorkspaceThreads) {
      const list = hooks.getWorkspaceThreads(wsId);
      if (Array.isArray(list) && list.length > 0) return list;
    }
    return thread ? [thread] : [];
  }

  function mutateEntry(threadId, messageId, updater, { rerender = true } = {}) {
    if (!hooks || !threadId || !messageId) return null;
    const map = getAnnotationsMap();
    if (!map[threadId] || typeof map[threadId] !== 'object') map[threadId] = {};
    const prev = map[threadId][messageId];
    const draft = {
      highlights: prev && Array.isArray(prev.highlights) ? prev.highlights.map((h) => ({ ...h })) : [],
      note: prev && typeof prev.note === 'string' ? prev.note : '',
      status: prev && (prev.status === 'review' || prev.status === 'mastered') ? prev.status : '',
      updatedAt: Date.now(),
    };
    updater(draft);
    draft.updatedAt = Date.now();
    if (hasContent(draft)) {
      map[threadId][messageId] = draft;
    } else {
      delete map[threadId][messageId];
      if (Object.keys(map[threadId]).length === 0) delete map[threadId];
    }
    if (hooks.persistState) hooks.persistState();
    const mutatedThread = hooks.getState && hooks.getState().threads
      ? hooks.getState().threads.find((t) => t && t.id === threadId)
      : null;
    if (mutatedThread) syncHighlightsNodeForWorkspace(mutatedThread);
    const thread = hooks.getActiveThread ? hooks.getActiveThread() : null;
    if (hooks.updateStudyFilterBar && thread && thread.id === threadId) {
      hooks.updateStudyFilterBar(thread);
    }
    if (rerender && hooks.renderMessages && thread && thread.id === threadId) {
      hooks.renderMessages(thread, { scrollToBottom: false });
    }
    if (activeSheetCtx && activeSheetCtx.thread) {
      const wsThreads = getWorkspaceThreads(activeSheetCtx.thread);
      if (wsThreads.some((t) => t && t.id === threadId)) {
        const sheetModal = document.getElementById('study-sheet-modal');
        if (sheetModal && !sheetModal.hidden) {
          renderNotebookTabs();
          if (activeSheetCtx.activeTabId === 'highlights') renderHighlightsTab();
        }
      }
    }
    return hasContent(draft) ? draft : null;
  }

  function getThreadStudyStats(threadId) {
    const map = getAnnotationsMap();
    const tMap = threadId && map[threadId] ? map[threadId] : null;
    let annotated = 0;
    let review = 0;
    let mastered = 0;
    let highlights = 0;
    if (tMap && typeof tMap === 'object') {
      for (const [msgId, entry] of Object.entries(tMap)) {
        if (msgId === '__sheet__') continue;
        if (!hasContent(entry)) continue;
        annotated += 1;
        if (entry.status === 'review') review += 1;
        if (entry.status === 'mastered') mastered += 1;
        if (Array.isArray(entry.highlights)) highlights += entry.highlights.length;
      }
    }
    return { annotated, review, mastered, highlights };
  }

  function deriveNodeTabTitle(msg, idx) {
    if (msg && typeof msg.title === 'string' && msg.title.trim()) {
      return msg.title.trim().slice(0, 40);
    }
    const text = msg && typeof msg.text === 'string' ? msg.text : '';
    const firstLine = text.split(/\r?\n/).map((l) => l.replace(/^#+\s*/, '').trim()).find(Boolean) || '';
    return (firstLine || `Note ${idx + 1}`).slice(0, 40);
  }

  function isPrimaryStudyThreadForKey(studyThread, wsId) {
    if (!studyThread) return false;
    const cleanWs = wsId && wsId !== 'personal' ? wsId : 'personal';
    const thWs = studyThread.workspaceId && studyThread.workspaceId !== 'personal' ? studyThread.workspaceId : 'personal';
    if (thWs !== cleanWs) return false;
    if (cleanWs === 'personal') {
      if (studyThread.isDefaultStudyThread) return true;
      const list = hooks && hooks.getStudyThreads ? hooks.getStudyThreads() : [];
      const hasDefault = list.some((t) => t && t.isDefaultStudyThread && (!t.workspaceId || t.workspaceId === 'personal'));
      return !hasDefault;
    }
    return true;
  }

  function hydrateStudyThreadFromLegacyIfNeeded(studyThread, nbKey) {
    if (!studyThread || !nbKey) return;
    if (!Array.isArray(studyThread.messages)) studyThread.messages = [];
    const map = getAnnotationsMap();
    const legacy = map[nbKey] && map[nbKey].__sheet__;
    if (!legacy || typeof legacy !== 'object') return;
    const legacySheet = typeof legacy.sheet === 'string' ? legacy.sheet : '';
    const legacyTabs = Array.isArray(legacy.tabs) ? legacy.tabs : [];
    const hasLegacyContent = legacySheet.trim().length > 0 || legacyTabs.length > 0;
    const legacyTs = Number(legacy.updatedAt) || 0;
    const syncedTs = Number(studyThread.studySyncedAt) || 0;
    if (!hasLegacyContent) return;
    if (studyThread.messages.length > 0 && legacyTs <= syncedTs) return;

    const now = legacyTs || Date.now();
    const existingCs = studyThread.messages.find((m) => m && m.studyRole === 'cheatsheet');
    const existingHl = studyThread.messages.find((m) => m && m.studyRole === 'highlights');
    const existingById = new Map(studyThread.messages.filter(Boolean).map((m) => [m.id, m]));
    const nextMessages = [];
    if (legacySheet.trim().length > 0) {
      nextMessages.push({
        ...(existingCs || {}),
        id: existingCs ? existingCs.id : `cs-${(window.ThreadsDomain && window.ThreadsDomain.createId ? window.ThreadsDomain.createId().slice(0, 12) : Date.now().toString(36))}`,
        kind: 'message',
        studyRole: 'cheatsheet',
        title: 'Cheatsheet',
        text: legacySheet.slice(0, 60000),
        createdAt: existingCs ? existingCs.createdAt : now,
        editedAt: now,
        attachments: (existingCs && Array.isArray(existingCs.attachments)) ? existingCs.attachments : [],
      });
    }
    if (existingHl) nextMessages.push(existingHl);
    for (let i = 0; i < legacyTabs.length; i += 1) {
      const tab = legacyTabs[i];
      if (!tab || !tab.id) continue;
      const prev = existingById.get(tab.id);
      nextMessages.push({
        ...(prev || {}),
        id: tab.id,
        kind: 'message',
        title: String(tab.title || `Note ${i + 1}`).slice(0, 40),
        text: String(tab.content || '').slice(0, 60000),
        createdAt: prev ? prev.createdAt : (Number(tab.updatedAt) || now),
        editedAt: Number(tab.updatedAt) || now,
        attachments: (prev && Array.isArray(prev.attachments)) ? prev.attachments : [],
      });
    }
    studyThread.messages = nextMessages;
    studyThread.updatedAt = Math.max(Number(studyThread.updatedAt) || 0, now);
    studyThread.studySyncedAt = now;
  }

  function getNotebookData(threadOrKey) {
    if (!threadOrKey) return { sheet: '', tabs: [], colorLabels: {}, srs: {} };
    const key = typeof threadOrKey === 'string' && threadOrKey.startsWith('ws_nb:')
      ? threadOrKey
      : getNotebookKey(threadOrKey);
    const map = getAnnotationsMap();
    const rec = map[key] && map[key].__sheet__;
    const colorLabels = rec && rec.colorLabels && typeof rec.colorLabels === 'object' ? rec.colorLabels : {};
    const srs = rec && rec.srs && typeof rec.srs === 'object' ? rec.srs : {};

    const activeStudy = activeSheetCtx && activeSheetCtx.studyThread ? activeSheetCtx.studyThread : null;
    const targetStudy = (threadOrKey && typeof threadOrKey === 'object' && threadOrKey.isStudyThread)
      ? threadOrKey
      : (activeStudy && (threadOrKey === activeStudy || key === getNotebookKey(activeSheetCtx.thread)) ? activeStudy : null);
    if (targetStudy) {
      if (isPrimaryStudyThreadForKey(targetStudy, getWorkspaceIdFor(key))) {
        hydrateStudyThreadFromLegacyIfNeeded(targetStudy, key);
      }
      const msgs = Array.isArray(targetStudy.messages) ? targetStudy.messages : [];
      const csNode = msgs.find((m) => m && m.studyRole === 'cheatsheet');
      const tabNodes = msgs.filter((m) => m && m.studyRole !== 'cheatsheet' && m.studyRole !== 'highlights');
      return {
        sheet: csNode ? String(csNode.text || '') : '',
        tabs: tabNodes.map((m, i) => ({
          id: m.id,
          title: deriveNodeTabTitle(m, i),
          content: String(m.text || ''),
          updatedAt: Number(m.editedAt || m.createdAt) || 0,
        })),
        colorLabels,
        srs,
      };
    }

    if (!rec || typeof rec !== 'object') return { sheet: '', tabs: [], colorLabels: {}, srs: {} };
    return {
      sheet: typeof rec.sheet === 'string' ? rec.sheet : '',
      tabs: Array.isArray(rec.tabs) ? rec.tabs : [],
      colorLabels,
      srs,
    };
  }

  function saveNotebookData(threadOrKey, { sheet, tabs, colorLabels, srs }) {
    if (!hooks || !threadOrKey) return;
    const key = typeof threadOrKey === 'string' && threadOrKey.startsWith('ws_nb:')
      ? threadOrKey
      : getNotebookKey(threadOrKey);
    const map = getAnnotationsMap();
    const existing = getNotebookData(key);
    const cleanSheet = typeof sheet === 'string' ? sheet.slice(0, 60000) : '';
    const cleanTabs = Array.isArray(tabs) ? tabs.slice(0, 24) : [];
    const rawLabels = colorLabels === undefined ? existing.colorLabels : colorLabels;
    const cleanLabels = window.ThreadsDomain && window.ThreadsDomain.sanitizeStudyHighlightLabels
      ? window.ThreadsDomain.sanitizeStudyHighlightLabels(rawLabels)
      : {};
    const hasLabels = Object.keys(cleanLabels).length > 0;
    const rawSrs = srs === undefined ? existing.srs : srs;
    const cleanSrs = window.ThreadsDomain && window.ThreadsDomain.sanitizeStudySrs
      ? window.ThreadsDomain.sanitizeStudySrs(rawSrs)
      : {};
    const hasSrs = Object.keys(cleanSrs).length > 0;
    const now = Date.now();

    const activeStudy = activeSheetCtx && activeSheetCtx.studyThread ? activeSheetCtx.studyThread : null;
    const targetStudy = (threadOrKey && typeof threadOrKey === 'object' && threadOrKey.isStudyThread)
      ? threadOrKey
      : (activeStudy && (threadOrKey === activeStudy || key === getNotebookKey(activeSheetCtx.thread)) ? activeStudy : null);
    const mirrorLegacy = !targetStudy || isPrimaryStudyThreadForKey(targetStudy, getWorkspaceIdFor(key));

    if (targetStudy) {
      if (!Array.isArray(targetStudy.messages)) targetStudy.messages = [];
      const existingCs = targetStudy.messages.find((m) => m && m.studyRole === 'cheatsheet');
      const existingHl = targetStudy.messages.find((m) => m && m.studyRole === 'highlights');
      const existingById = new Map(targetStudy.messages.filter(Boolean).map((m) => [m.id, m]));
      const nextMessages = [];
      if (cleanSheet.trim().length > 0) {
        nextMessages.push({
          ...(existingCs || {}),
          id: existingCs ? existingCs.id : `cs-${(window.ThreadsDomain && window.ThreadsDomain.createId ? window.ThreadsDomain.createId().slice(0, 12) : now.toString(36))}`,
          kind: 'message',
          studyRole: 'cheatsheet',
          title: 'Cheatsheet',
          text: cleanSheet,
          createdAt: existingCs ? existingCs.createdAt : now,
          editedAt: now,
          attachments: (existingCs && Array.isArray(existingCs.attachments)) ? existingCs.attachments : [],
        });
      }
      if (existingHl) nextMessages.push(existingHl);
      for (let i = 0; i < cleanTabs.length; i += 1) {
        const tab = cleanTabs[i];
        if (!tab || !tab.id) continue;
        const prev = existingById.get(tab.id);
        nextMessages.push({
          ...(prev || {}),
          id: tab.id,
          kind: 'message',
          title: String(tab.title || `Note ${i + 1}`).slice(0, 40),
          text: typeof tab.content === 'string' ? tab.content.slice(0, 60000) : '',
          createdAt: prev ? prev.createdAt : (Number(tab.updatedAt) || now),
          editedAt: now,
          attachments: (prev && Array.isArray(prev.attachments)) ? prev.attachments : [],
        });
      }
      targetStudy.messages = nextMessages;
      targetStudy.updatedAt = now;
      targetStudy.studySyncedAt = now;
      if (hooks.onStudyThreadMutated) hooks.onStudyThreadMutated();
    }

    if (mirrorLegacy) {
      if (cleanSheet.trim().length > 0 || cleanTabs.length > 0 || hasLabels || hasSrs) {
        if (!map[key] || typeof map[key] !== 'object') map[key] = {};
        map[key].__sheet__ = {
          sheet: cleanSheet,
          ...(cleanTabs.length > 0 ? { tabs: cleanTabs } : {}),
          ...(hasLabels ? { colorLabels: cleanLabels } : {}),
          ...(hasSrs ? { srs: cleanSrs } : {}),
          updatedAt: now,
        };
      } else if (map[key]) {
        delete map[key].__sheet__;
        if (Object.keys(map[key]).length === 0) delete map[key];
      }
    } else if (colorLabels !== undefined || srs !== undefined) {
      const prevRec = (map[key] && map[key].__sheet__) || {};
      if (!map[key] || typeof map[key] !== 'object') map[key] = {};
      map[key].__sheet__ = {
        ...prevRec,
        ...(hasLabels ? { colorLabels: cleanLabels } : {}),
        ...(hasSrs ? { srs: cleanSrs } : {}),
        updatedAt: now,
      };
    }

    if (hooks.persistState) hooks.persistState();
  }

  function getColorLabels(threadOrKey) {
    const custom = getNotebookData(threadOrKey).colorLabels;
    if (window.ThreadsDomain && window.ThreadsDomain.resolveStudyHighlightLabels) {
      return window.ThreadsDomain.resolveStudyHighlightLabels(custom);
    }
    return { yellow: 'Key Idea', green: 'Definition', blue: 'Example', pink: 'Exam', ...custom };
  }

  function refreshToolbarLabels(threadOrKey) {
    if (!toolbarEl) return;
    const labels = getColorLabels(threadOrKey);
    for (const color of COLORS) {
      const btn = toolbarEl.querySelector(`.study-hl-color-btn[data-color="${color}"]`);
      if (!btn) continue;
      const text = `Highlight: ${labels[color]}`;
      btn.title = text;
      btn.setAttribute('aria-label', text);
    }
  }

  function syncHighlightsNodeForWorkspace(contextThread, targetStudyThread = null) {
    if (!hooks || !contextThread) return '';
    const D = window.ThreadsDomain || {};
    if (typeof D.buildClusterHighlightsMarkdown !== 'function') return '';
    const wsId = getWorkspaceIdFor(contextThread);
    const wsLabel = getActiveWorkspaceLabel(contextThread);
    const wsThreads = getWorkspaceThreads(contextThread);
    const annMap = getAnnotationsMap();
    const labels = getColorLabels(contextThread);
    const md = D.buildClusterHighlightsMarkdown(wsThreads, annMap, labels, getDisplayMessages);
    const studyThread = targetStudyThread
      || (activeSheetCtx && activeSheetCtx.studyThread && getWorkspaceIdFor(activeSheetCtx.studyThread) === wsId
        ? activeSheetCtx.studyThread
        : null)
      || (hooks.ensureStudyThreadForWorkspace ? hooks.ensureStudyThreadForWorkspace(wsId, wsLabel) : null);
    if (!studyThread) return md;
    if (!Array.isArray(studyThread.messages)) studyThread.messages = [];
    const idx = studyThread.messages.findIndex((m) => m && m.studyRole === 'highlights');
    const prev = idx >= 0 ? studyThread.messages[idx] : null;
    if (!md.trim()) {
      if (idx >= 0) {
        studyThread.messages.splice(idx, 1);
        studyThread.updatedAt = Date.now();
        if (hooks.persistState) hooks.persistState();
        if (hooks.onStudyThreadMutated) hooks.onStudyThreadMutated();
      }
      return '';
    }
    const prevText = prev && typeof prev.text === 'string' ? prev.text : '';
    if (!prev || prevText !== md) {
      const now = Date.now();
      const nextNode = {
        ...(prev || {}),
        id: prev ? prev.id : `hl-${(D.createId ? D.createId().slice(0, 12) : now.toString(36))}`,
        kind: 'message',
        studyRole: 'highlights',
        title: 'Highlights',
        text: md,
        createdAt: prev ? prev.createdAt : now,
        editedAt: now,
        attachments: (prev && Array.isArray(prev.attachments)) ? prev.attachments : [],
      };
      if (idx >= 0) studyThread.messages[idx] = nextNode;
      else studyThread.messages.push(nextNode);
      studyThread.updatedAt = now;
      if (hooks.persistState) hooks.persistState();
      if (hooks.onStudyThreadMutated) hooks.onStudyThreadMutated();
    }
    return md;
  }

  function getHighlightsNodeText(ctx) {
    if (!ctx || !ctx.thread) return '';
    if (ctx.studyThread && Array.isArray(ctx.studyThread.messages)) {
      const node = ctx.studyThread.messages.find((m) => m && m.studyRole === 'highlights');
      if (node && typeof node.text === 'string') return node.text;
    }
    return syncHighlightsNodeForWorkspace(ctx.thread, ctx.studyThread);
  }

  function saveAllColorLabels(threadOrKey, nextMap) {
    if (!threadOrKey) return;
    const key = getNotebookKey(threadOrKey);
    const cur = getNotebookData(key);
    saveNotebookData(key, { sheet: cur.sheet, tabs: cur.tabs, colorLabels: nextMap });
    refreshToolbarLabels(key);
    if (activeSheetCtx && activeSheetCtx.thread) {
      syncHighlightsNodeForWorkspace(activeSheetCtx.thread, activeSheetCtx.studyThread);
      if (activeSheetCtx.activeTabId === 'highlights') renderHighlightsTab();
    }
  }

  function saveColorLabel(threadOrKey, color, nextName) {
    if (!threadOrKey || !COLORS.includes(color)) return;
    const key = getNotebookKey(threadOrKey);
    const cur = getNotebookData(key);
    saveAllColorLabels(key, { ...cur.colorLabels, [color]: nextName });
  }

  function collectEligibleTextNodes(root) {
    const nodes = [];
    const offsets = [];
    let flatText = '';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node || !node.nodeValue) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent || parent.closest(EXCLUDED_SELECTOR)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let cur = walker.nextNode();
    while (cur) {
      const start = flatText.length;
      const val = cur.nodeValue;
      flatText += val;
      nodes.push(cur);
      offsets.push({ node: cur, start, end: flatText.length });
      cur = walker.nextNode();
    }
    return { nodes, offsets, flatText };
  }

  function findNthIndex(haystack, needle, n) {
    if (!haystack || !needle) return -1;
    let from = 0;
    let count = 0;
    let firstIdx = -1;
    while (from <= haystack.length) {
      const idx = haystack.indexOf(needle, from);
      if (idx === -1) break;
      if (firstIdx === -1) firstIdx = idx;
      if (count === n) return idx;
      count += 1;
      from = idx + Math.max(1, needle.length);
    }
    return firstIdx;
  }

  function countOccurrencesBefore(haystack, needle, beforeIdx) {
    if (!needle || beforeIdx <= 0) return 0;
    const prefix = haystack.slice(0, beforeIdx);
    let from = 0;
    let count = 0;
    while (from <= prefix.length) {
      const idx = prefix.indexOf(needle, from);
      if (idx === -1) break;
      count += 1;
      from = idx + Math.max(1, needle.length);
    }
    return count;
  }

  function resolveRangeOffset(offsets, targetNode, targetOffset) {
    if (!offsets || offsets.length === 0 || !targetNode) return -1;
    for (const item of offsets) {
      if (item.node === targetNode) {
        return item.start + Math.max(0, Math.min(item.end - item.start, targetOffset));
      }
    }
    if (targetNode.nodeType === 1) {
      try {
        const probe = document.createRange();
        const safeOffset = Math.max(0, Math.min(targetNode.childNodes.length, targetOffset));
        probe.setStart(targetNode, safeOffset);
        probe.collapse(true);
        const itemStart = document.createRange();
        for (const item of offsets) {
          itemStart.setStart(item.node, 0);
          itemStart.collapse(true);
          if (probe.compareBoundaryPoints(Range.START_TO_START, itemStart) <= 0) {
            return item.start;
          }
        }
        return offsets[offsets.length - 1].end;
      } catch {
        return -1;
      }
    }
    return -1;
  }

  function ensureToolbar() {
    if (toolbarEl) return toolbarEl;
    toolbarEl = document.createElement('div');
    toolbarEl.id = 'study-hl-bar';
    toolbarEl.className = 'study-hl-bar';
    toolbarEl.setAttribute('role', 'toolbar');
    toolbarEl.setAttribute('aria-label', 'Highlight text');
    toolbarEl.hidden = true;

    toolbarEl.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    });
    toolbarEl.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
    });
    toolbarEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
    });

    notePreviewEl = document.createElement('button');
    notePreviewEl.id = 'study-hl-bar-note';
    notePreviewEl.type = 'button';
    notePreviewEl.className = 'study-hl-bar-note';
    notePreviewEl.title = 'Click to edit note';
    notePreviewEl.hidden = true;
    notePreviewEl.addEventListener('click', handleQuoteToNote);
    toolbarEl.appendChild(notePreviewEl);

    const rowEl = document.createElement('div');
    rowEl.className = 'study-hl-bar-row';

    for (const color of COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `study-hl-color-btn is-${color}`;
      btn.dataset.color = color;
      btn.setAttribute('aria-label', `Highlight ${color}`);
      btn.title = `Highlight ${color}`;
      btn.addEventListener('click', () => handleColorPick(color));
      rowEl.appendChild(btn);
    }

    noteBtnEl = document.createElement('button');
    noteBtnEl.type = 'button';
    noteBtnEl.className = 'study-hl-action-btn study-hl-note-btn';
    noteBtnEl.textContent = '📝 Note';
    noteBtnEl.title = 'Quote selection into private study note';
    noteBtnEl.addEventListener('click', handleQuoteToNote);
    rowEl.appendChild(noteBtnEl);

    removeBtnEl = document.createElement('button');
    removeBtnEl.type = 'button';
    removeBtnEl.className = 'study-hl-action-btn study-hl-remove-btn';
    removeBtnEl.textContent = '✕';
    removeBtnEl.setAttribute('aria-label', 'Remove highlight');
    removeBtnEl.title = 'Remove highlight';
    removeBtnEl.hidden = true;
    removeBtnEl.addEventListener('click', handleRemoveActiveMark);
    rowEl.appendChild(removeBtnEl);

    toolbarEl.appendChild(rowEl);

    document.body.appendChild(toolbarEl);
    return toolbarEl;
  }

  function positionToolbar(rect) {
    const bar = ensureToolbar();
    const activeThreadId =
      (activeMark && activeMark.threadId) ||
      (activeSelection && activeSelection.threadId) ||
      (hooks && hooks.getActiveThread && hooks.getActiveThread()?.id) ||
      null;
    refreshToolbarLabels(activeThreadId);
    let activeNoteText = '';
    if (activeMark) {
      const entry = getEntry(activeMark.threadId, activeMark.messageId);
      const hit = entry && Array.isArray(entry.highlights)
        ? entry.highlights.find((h) => h && h.id === activeMark.hlId)
        : null;
      activeNoteText = hit && typeof hit.note === 'string' ? hit.note.trim() : '';
    }
    if (notePreviewEl) {
      if (activeNoteText) {
        notePreviewEl.textContent = activeNoteText;
        notePreviewEl.hidden = false;
        bar.classList.add('has-note-preview');
      } else {
        notePreviewEl.textContent = '';
        notePreviewEl.hidden = true;
        bar.classList.remove('has-note-preview');
      }
    }
    if (noteBtnEl) {
      noteBtnEl.textContent = activeNoteText ? '✎ Edit' : '📝 Note';
      noteBtnEl.title = activeNoteText ? 'Edit note in My Notebook' : 'Add note in My Notebook';
    }
    bar.hidden = false;
    const barW = bar.offsetWidth || 190;
    const barH = bar.offsetHeight || 36;
    const sheetModal = document.getElementById('study-sheet-modal');
    const sheetDialog = sheetModal ? sheetModal.querySelector('.study-sheet-modal') : null;
    const maxViewportBottom =
      isMobileChatSplit() && sheetModal && !sheetModal.hidden && sheetDialog
        ? Math.min(window.innerHeight, Math.round(sheetDialog.getBoundingClientRect().top))
        : window.innerHeight;
    let left = rect.left + rect.width / 2 - barW / 2;
    left = Math.max(8, Math.min(window.innerWidth - barW - 8, left));
    const preferBelow =
      isMobileViewport() || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    let top;
    if (preferBelow) {
      top = rect.bottom + 10;
      if (top + barH > maxViewportBottom - 8) {
        top = rect.top - barH - 8;
      }
    } else {
      top = rect.top - barH - 8;
      if (top < 8) {
        top = Math.min(maxViewportBottom - barH - 8, rect.bottom + 8);
      }
    }
    top = Math.max(8, Math.min(Math.max(8, maxViewportBottom - barH - 8), top));
    bar.style.left = `${Math.round(left)}px`;
    bar.style.top = `${Math.round(top)}px`;
    openedAt = Date.now();
    const sc = activeScrollContainer || document.getElementById('messages-container');
    openedScrollTop = sc ? sc.scrollTop : 0;
  }

  function hideToolbar() {
    if (selectionTimer) {
      clearTimeout(selectionTimer);
      selectionTimer = null;
    }
    if (toolbarEl) toolbarEl.hidden = true;
    activeSelection = null;
    activeMark = null;
  }

  function isToolbarOpen() {
    return Boolean(toolbarEl && !toolbarEl.hidden);
  }

  function clearDomSelection() {
    try {
      const sel = window.getSelection();
      if (sel && sel.removeAllRanges) sel.removeAllRanges();
    } catch {
      // ignore
    }
  }

  function handleColorPick(color) {
    if (activeMark) {
      const { threadId, messageId, hlId } = activeMark;
      hideToolbar();
      mutateEntry(threadId, messageId, (draft) => {
        const hit = draft.highlights.find((h) => h.id === hlId);
        if (hit) hit.color = color;
      });
      return;
    }
    if (activeSelection) {
      const { threadId, messageId, quote, occurrence } = activeSelection;
      hideToolbar();
      clearDomSelection();
      activeMessageId = messageId;
      addHighlight(threadId, messageId, { quote, occurrence, color });
    }
  }

  function quoteTextIntoNote(threadId, messageId, quote) {
    const clean = String(quote || '').trim();
    if (!clean) return;
    const prefix = `> "${clean}"\n\n`;
    activeMessageId = messageId;
    const thread = hooks && hooks.getActiveThread ? hooks.getActiveThread() : null;
    if (!thread || thread.id !== threadId) return;

    const sheetModal = document.getElementById('study-sheet-modal');
    const nbKey = getNotebookKey(thread);
    const targetTabId =
      sheetModal && !sheetModal.hidden && activeSheetCtx && activeSheetCtx.activeTabId !== 'highlights'
        ? activeSheetCtx.activeTabId
        : 'cheatsheet';

    const cur = getNotebookData(nbKey);
    if (targetTabId === 'cheatsheet') {
      const nextSheet = cur.sheet && cur.sheet.trim() ? `${cur.sheet.trimEnd()}\n\n${prefix}` : prefix;
      saveNotebookData(nbKey, { sheet: nextSheet, tabs: cur.tabs });
    } else {
      const nextTabs = cur.tabs.map((t) =>
        t.id === targetTabId
          ? { ...t, content: t.content && t.content.trim() ? `${t.content.trimEnd()}\n\n${prefix}` : prefix, updatedAt: Date.now() }
          : t
      );
      saveNotebookData(nbKey, { sheet: cur.sheet, tabs: nextTabs });
    }
    showFloatingNotebook(thread, { slideMsgId: messageId, tabId: targetTabId, focusEnd: true });
    if (hooks && hooks.showToast) hooks.showToast('Added quote to My Notebook');
  }

  function handleQuoteToNote() {
    if (activeMark) {
      const { threadId, messageId, hlId } = activeMark;
      hideToolbar();
      const thread = hooks && hooks.getActiveThread ? hooks.getActiveThread() : null;
      if (!thread || thread.id !== threadId) return;
      activeMessageId = messageId;
      editingHlId = hlId;
      showFloatingNotebook(thread, { slideMsgId: messageId, tabId: 'highlights' });
      return;
    }
    if (!activeSelection) return;
    const { threadId, messageId, quote, occurrence } = activeSelection;
    hideToolbar();
    clearDomSelection();
    const thread = hooks && hooks.getActiveThread ? hooks.getActiveThread() : null;
    if (!thread || thread.id !== threadId) return;
    activeMessageId = messageId;
    const hlId = addHighlight(threadId, messageId, { quote, occurrence, color: 'note' });
    editingHlId = hlId;
    showFloatingNotebook(thread, { slideMsgId: messageId, tabId: 'highlights' });
  }

  function handleRemoveActiveMark() {
    if (!activeMark) return;
    const { threadId, messageId, hlId } = activeMark;
    hideToolbar();
    removeHighlight(threadId, messageId, hlId);
  }

  function addHighlight(threadId, messageId, { quote, occurrence = 0, color = 'yellow', note = '' } = {}) {
    const cleanQuote = String(quote || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 400);
    if (!cleanQuote) return null;
    const safeOcc = Math.max(0, Math.floor(Number(occurrence) || 0));
    const safeColor = color === 'note' || COLORS.includes(color) ? color : 'yellow';
    const cleanNote = typeof note === 'string' ? note.slice(0, 2000) : '';
    let resultId = null;
    mutateEntry(threadId, messageId, (draft) => {
      const existing = draft.highlights.find((h) => h.quote === cleanQuote && (Number(h.occurrence) || 0) === safeOcc);
      if (existing) {
        resultId = existing.id;
        if (cleanNote.trim()) existing.note = cleanNote;
        return;
      }
      resultId = hooks && hooks.createId ? hooks.createId().slice(0, 16) : `hl-${Date.now()}`;
      draft.highlights.push({
        id: resultId,
        quote: cleanQuote,
        occurrence: safeOcc,
        color: safeColor,
        ...(cleanNote.trim() ? { note: cleanNote } : {}),
        createdAt: Date.now(),
      });
      if (draft.highlights.length > 60) {
        draft.highlights = draft.highlights.slice(-60);
      }
    });
    return resultId;
  }

  function updateHighlightNote(threadId, messageId, hlId, noteText) {
    const clean = typeof noteText === 'string' ? noteText.slice(0, 2000) : '';
    mutateEntry(threadId, messageId, (draft) => {
      const hit = draft.highlights.find((h) => h.id === hlId);
      if (!hit) return;
      if (clean.trim()) hit.note = clean;
      else delete hit.note;
    });
  }

  function removeHighlight(threadId, messageId, hlId) {
    mutateEntry(threadId, messageId, (draft) => {
      draft.highlights = draft.highlights.filter((h) => h.id !== hlId);
    });
  }

  function toggleStatus(threadId, messageId, status) {
    if (status !== 'review' && status !== 'mastered') return;
    mutateEntry(threadId, messageId, (draft) => {
      draft.status = draft.status === status ? '' : status;
    });
    if (window.ThreadsScheduleController && window.ThreadsScheduleController.refresh) {
      window.ThreadsScheduleController.refresh();
    }
  }

  function setActiveMessageId(messageId) {
    activeMessageId = messageId || null;
    const sheetModal = document.getElementById('study-sheet-modal');
    if (sheetModal && !sheetModal.hidden && activeSheetCtx && activeSheetCtx.slideMsgId !== activeMessageId) {
      activeSheetCtx.slideMsgId = activeMessageId;
      if (activeSheetCtx.activeTabId === 'highlights') renderHighlightsTab();
    }
  }

  function openSidebarForMessage(threadId, messageId, { editNote = false } = {}) {
    if (!hooks || !threadId) return;
    const thread = hooks.getActiveThread ? hooks.getActiveThread() : null;
    if (!thread || thread.id !== threadId) return;
    activeMessageId = messageId || activeMessageId;
    showFloatingNotebook(thread, {
      slideMsgId: activeMessageId,
      tabId: editNote ? 'cheatsheet' : 'highlights',
      focusEnd: editNote,
    });
  }

  function openNoteForMessage(threadId, messageId) {
    openSidebarForMessage(threadId, messageId, { editNote: true });
  }

  function toggleNotebook(thread, { studyThreadId = null } = {}) {
    const active = thread || (hooks && hooks.getActiveThread ? hooks.getActiveThread() : null);
    const sheetModal = document.getElementById('study-sheet-modal');
    if (sheetModal && !sheetModal.hidden) {
      const openId = activeSheetCtx && activeSheetCtx.studyThread ? activeSheetCtx.studyThread.id : null;
      if (studyThreadId && openId && studyThreadId !== openId) {
        openStudySheetModal(active, { studyThreadId });
        return;
      }
      closeModals();
      return;
    }
    openStudySheetModal(active, { studyThreadId });
  }

  function resetForWorkspaceSwitch() {
    closeModals();
    activeMessageId = null;
    editingHlId = null;
    activeHlColorFilter = 'all';
    editingColorLabels = false;
    highlightsRawView = false;
    sheetSearchOpen = false;
    sheetSearchQuery = '';
    hideToolbar();
  }

  function resetForThreadSwitch(nextThread) {
    const sheetModal = document.getElementById('study-sheet-modal');
    const sameWorkspace = Boolean(
      sheetModal && !sheetModal.hidden &&
      activeSheetCtx && activeSheetCtx.thread &&
      nextThread && getWorkspaceIdFor(activeSheetCtx.thread) === getWorkspaceIdFor(nextThread)
    );
    if (sameWorkspace) {
      flushSheetSave({ rerender: false });
      activeSheetCtx.thread = nextThread;
      activeMessageId = null;
      hideToolbar();
      if (activeSheetCtx.activeTabId === 'highlights') renderHighlightsTab();
      return;
    }
    resetForWorkspaceSwitch();
  }

  function jumpToHighlight(hlId) {
    if (!hlId) return;
    const esc = CSS.escape(hlId);
    const mark =
      document.querySelector(`#split-editor-pane mark.study-hl[data-hl-id="${esc}"]`) ||
      document.querySelector(`#messages-list mark.study-hl[data-hl-id="${esc}"]`);
    if (!mark) return;
    if (mark.scrollIntoView) {
      mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    mark.classList.remove('is-pulse');
    void mark.offsetWidth;
    mark.classList.add('is-pulse');
    setTimeout(() => mark.classList.remove('is-pulse'), 1400);
  }

  function applyHighlightsToTextEl(textEl, threadId, messageId, highlights) {
    if (!textEl || !Array.isArray(highlights) || highlights.length === 0) return;
    const { offsets, flatText } = collectEligibleTextNodes(textEl);
    if (!flatText) return;

    const accepted = [];
    for (const hl of highlights) {
      if (!hl || !hl.quote) continue;
      const start = findNthIndex(flatText, hl.quote, Number(hl.occurrence) || 0);
      if (start === -1) continue;
      const end = start + hl.quote.length;
      if (end <= start) continue;
      const overlaps = accepted.some((r) => start < r.end && end > r.start);
      if (overlaps) continue;
      accepted.push({ start, end, hl });
    }

    accepted.sort((a, b) => b.start - a.start);

    for (const item of accepted) {
      const { start, end, hl } = item;
      const color = hl.color === 'note' || COLORS.includes(hl.color) ? hl.color : 'yellow';
      const hasNote = Boolean(hl.note && hl.note.trim());
      const touching = [];
      for (const seg of offsets) {
        if (seg.end > start && seg.start < end) {
          touching.push(seg);
        }
      }
      for (let i = touching.length - 1; i >= 0; i -= 1) {
        const seg = touching[i];
        const localStart = Math.max(0, start - seg.start);
        const localEnd = Math.min(seg.end - seg.start, end - seg.start);
        if (localEnd <= localStart) continue;
        let targetNode = seg.node;
        if (!targetNode.parentNode) continue;
        if (localEnd < targetNode.nodeValue.length) {
          targetNode.splitText(localEnd);
        }
        if (localStart > 0) {
          targetNode = targetNode.splitText(localStart);
        }
        const mark = document.createElement('mark');
        mark.className = `study-hl is-${color}${hasNote ? ' has-note' : ''}`;
        mark.dataset.hlId = hl.id;
        mark.setAttribute('role', 'button');
        mark.tabIndex = 0;
        mark.title = hl.note && hl.note.trim() ? hl.note.trim() : 'Click to recolor, add note, or remove';
        targetNode.parentNode.insertBefore(mark, targetNode);
        mark.appendChild(targetNode);

        const openMarkBar = (ev) => {
          ev.stopPropagation();
          activeSelection = null;
          activeMark = { threadId, messageId, hlId: hl.id };
          const splitPane = document.getElementById('split-editor-pane');
          activeScrollContainer = splitPane && splitPane.contains(mark) ? splitPane : document.getElementById('messages-container');
          ensureToolbar();
          if (noteBtnEl) noteBtnEl.hidden = false;
          if (removeBtnEl) removeBtnEl.hidden = false;
          positionToolbar(mark.getBoundingClientRect());
        };
        mark.addEventListener('mousedown', (ev) => ev.stopPropagation());
        mark.addEventListener('click', openMarkBar);
        mark.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            openMarkBar(ev);
          }
        });
      }
    }
  }

  function renderHighlightsTab() {
    const container = document.getElementById('study-sheet-highlights');
    if (!container || !activeSheetCtx || !activeSheetCtx.thread) return;
    const thread = activeSheetCtx.thread;
    const nbKey = getNotebookKey(thread);
    const wsThreads = getWorkspaceThreads(thread);
    container.replaceChildren();

    const groups = [];
    const threadIdsWithHls = new Set();
    for (const th of wsThreads) {
      if (!th || !th.id) continue;
      const msgs = getDisplayMessages(th);
      for (let idx = 0; idx < msgs.length; idx += 1) {
        const msg = msgs[idx];
        if (!msg || !msg.id) continue;
        const entry = getEntry(th.id, msg.id);
        const hls = entry && Array.isArray(entry.highlights) ? entry.highlights : [];
        if (hls.length > 0) {
          groups.push({ thread: th, msg, idx, hls });
          threadIdsWithHls.add(th.id);
        }
      }
    }

    if (groups.length === 0) {
      const hint = document.createElement('p');
      hint.className = 'study-sb-hint';
      hint.textContent = 'Select any text in the slide to highlight it in yellow, green, blue, or pink.';
      container.appendChild(hint);
      return;
    }

    const counts = { yellow: 0, green: 0, blue: 0, pink: 0 };
    let notedCount = 0;
    let total = 0;
    for (const grp of groups) {
      for (const hl of grp.hls) {
        if (COLORS.includes(hl.color)) counts[hl.color] += 1;
        else if (hl.color !== 'note') counts.yellow += 1;
        if (hl.color === 'note' || (hl.note && hl.note.trim())) notedCount += 1;
        total += 1;
      }
    }
    if (activeHlColorFilter === 'noted' && !notedCount) {
      activeHlColorFilter = 'all';
    } else if (activeHlColorFilter !== 'all' && activeHlColorFilter !== 'noted' && !counts[activeHlColorFilter]) {
      activeHlColorFilter = 'all';
    }

    const filterBar = document.createElement('div');
    filterBar.className = 'study-hl-filter-bar';
    filterBar.setAttribute('role', 'group');
    filterBar.setAttribute('aria-label', 'Filter highlights by color');

    const allChip = document.createElement('button');
    allChip.type = 'button';
    allChip.className = `study-hl-filter-chip${activeHlColorFilter === 'all' ? ' is-active' : ''}`;
    allChip.dataset.hlFilter = 'all';
    allChip.setAttribute('aria-pressed', activeHlColorFilter === 'all' ? 'true' : 'false');
    allChip.textContent = `All (${total})`;
    allChip.addEventListener('click', () => {
      activeHlColorFilter = 'all';
      renderHighlightsTab();
    });
    filterBar.appendChild(allChip);

    if (notedCount > 0) {
      const notedChip = document.createElement('button');
      const isNotedAct = activeHlColorFilter === 'noted';
      notedChip.type = 'button';
      notedChip.className = `study-hl-filter-chip is-noted${isNotedAct ? ' is-active' : ''}`;
      notedChip.dataset.hlFilter = 'noted';
      notedChip.setAttribute('aria-pressed', isNotedAct ? 'true' : 'false');
      notedChip.setAttribute('aria-label', `Filter noted highlights (${notedCount})`);
      notedChip.textContent = `📝 Notes (${notedCount})`;
      notedChip.addEventListener('click', () => {
        activeHlColorFilter = activeHlColorFilter === 'noted' ? 'all' : 'noted';
        renderHighlightsTab();
      });
      filterBar.appendChild(notedChip);
    }

    const labels = getColorLabels(nbKey);
    const defaultLabels = (window.ThreadsDomain && window.ThreadsDomain.DEFAULT_STUDY_HIGHLIGHT_LABELS) || {
      yellow: 'Key Idea',
      green: 'Definition',
      blue: 'Example',
      pink: 'Exam',
    };

    for (const color of COLORS) {
      if (!counts[color]) continue;
      const chip = document.createElement('button');
      const isAct = activeHlColorFilter === color;
      const labelText = labels[color];
      chip.type = 'button';
      chip.className = `study-hl-filter-chip is-${color}${isAct ? ' is-active' : ''}`;
      chip.dataset.hlFilter = color;
      chip.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      chip.setAttribute('aria-label', `Filter ${labelText} (${counts[color]})`);
      chip.title = `${labelText} — double-click to rename`;
      const dot = document.createElement('span');
      dot.className = `study-hl-filter-dot is-${color}`;
      dot.setAttribute('aria-hidden', 'true');
      const nameEl = document.createElement('span');
      nameEl.className = 'study-hl-filter-name';
      nameEl.textContent = labelText;
      const cnt = document.createElement('span');
      cnt.className = 'study-hl-filter-count';
      cnt.textContent = `(${counts[color]})`;
      chip.append(dot, nameEl, cnt);
      chip.addEventListener('click', () => {
        if (chip.querySelector('.study-hl-chip-rename')) return;
        activeHlColorFilter = activeHlColorFilter === color ? 'all' : color;
        renderHighlightsTab();
      });
      chip.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'study-hl-chip-rename';
        inp.maxLength = 28;
        inp.value = labelText;
        inp.setAttribute('aria-label', `Rename ${color} highlight`);
        let finished = false;
        const finish = (commit) => {
          if (finished) return;
          finished = true;
          if (commit) saveColorLabel(nbKey, color, inp.value);
          else renderHighlightsTab();
        };
        inp.addEventListener('click', (e) => e.stopPropagation());
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); finish(true); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
        });
        inp.addEventListener('blur', () => finish(true));
        nameEl.replaceWith(inp);
        inp.focus();
        inp.select();
      });
      filterBar.appendChild(chip);
    }

    const editLabelsBtn = document.createElement('button');
    editLabelsBtn.id = 'study-hl-labels-btn';
    editLabelsBtn.type = 'button';
    editLabelsBtn.className = 'study-hl-labels-edit-btn';
    editLabelsBtn.textContent = '✎';
    editLabelsBtn.title = 'Rename highlight colors';
    editLabelsBtn.setAttribute('aria-label', 'Rename highlight colors');
    editLabelsBtn.setAttribute('aria-pressed', editingColorLabels ? 'true' : 'false');
    editLabelsBtn.addEventListener('click', () => {
      editingColorLabels = !editingColorLabels;
      renderHighlightsTab();
    });
    filterBar.appendChild(editLabelsBtn);
    const activeColorCount = COLORS.filter((c) => counts[c] > 0).length;
    if (!isMobileViewport() || activeColorCount > 1 || notedCount > 0) {
      container.appendChild(filterBar);
    }

    if (editingColorLabels) {
      const edBox = document.createElement('div');
      edBox.className = 'study-hl-labels-editor';
      const grid = document.createElement('div');
      grid.className = 'study-hl-labels-grid';
      const inputs = {};
      const commitAll = () => {
        const nextMap = {};
        for (const c of COLORS) nextMap[c] = inputs[c].value;
        editingColorLabels = false;
        saveAllColorLabels(nbKey, nextMap);
      };
      for (const color of COLORS) {
        const row = document.createElement('div');
        row.className = 'study-hl-label-row';
        const dot = document.createElement('span');
        dot.className = `study-hl-filter-dot is-${color}`;
        dot.setAttribute('aria-hidden', 'true');
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'study-hl-label-input';
        inp.dataset.color = color;
        inp.maxLength = 28;
        inp.value = labels[color];
        inp.placeholder = defaultLabels[color];
        inp.setAttribute('aria-label', `${color} highlight name`);
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); commitAll(); }
          else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            editingColorLabels = false;
            renderHighlightsTab();
          }
        });
        inputs[color] = inp;
        row.append(dot, inp);
        grid.appendChild(row);
      }
      const actions = document.createElement('div');
      actions.className = 'study-hl-labels-actions';
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'btn btn-ghost small-btn study-hl-labels-reset-btn';
      resetBtn.textContent = 'Reset defaults';
      resetBtn.addEventListener('click', () => {
        editingColorLabels = false;
        saveAllColorLabels(nbKey, {});
      });
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-ghost small-btn';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', () => {
        editingColorLabels = false;
        renderHighlightsTab();
      });
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn btn-primary small-btn study-hl-labels-save-btn';
      saveBtn.textContent = 'Save';
      saveBtn.addEventListener('click', commitAll);
      actions.append(resetBtn, cancelBtn, saveBtn);
      edBox.append(grid, actions);
      container.appendChild(edBox);
    }

    const filteredGroups =
      activeHlColorFilter === 'all'
        ? groups
        : activeHlColorFilter === 'noted'
          ? groups
              .map((grp) => ({
                ...grp,
                hls: grp.hls.filter((hl) => hl.color === 'note' || Boolean(hl.note && hl.note.trim())),
              }))
              .filter((grp) => grp.hls.length > 0)
          : groups
              .map((grp) => ({
                ...grp,
                hls: grp.hls.filter((hl) => (hl.color === 'note' || COLORS.includes(hl.color) ? hl.color : 'yellow') === activeHlColorFilter),
              }))
              .filter((grp) => grp.hls.length > 0);

    const list = document.createElement('div');
    list.className = 'study-hl-list';
    const showSlideLabels = filteredGroups.length > 1 || threadIdsWithHls.size > 1;
    const multiThread = threadIdsWithHls.size > 1;
    for (const grp of filteredGroups) {
      if (showSlideLabels) {
        const label = document.createElement('div');
        label.className = 'study-hl-slide-label';
        const slideLbl = getSlideLabel(grp.msg, grp.idx);
        label.textContent = multiThread ? `${grp.thread.title || 'Thread'} · ${slideLbl}` : slideLbl;
        list.appendChild(label);
      }
      for (const hl of grp.hls) {
        const cardColor = hl.color === 'note' || COLORS.includes(hl.color) ? hl.color : 'yellow';
        const hasNote = Boolean(hl.note && hl.note.trim());
        const card = document.createElement('div');
        card.className = `study-hl-card is-${cardColor}${hasNote ? ' has-note' : ''}`;
        card.dataset.hlId = hl.id;

        const topRow = document.createElement('div');
        topRow.className = 'study-hl-card-top';

        const qBtn = document.createElement('button');
        qBtn.type = 'button';
        qBtn.className = 'study-hl-card-quote';
        qBtn.title = 'Jump to highlight';
        qBtn.textContent = hl.quote;
        qBtn.addEventListener('click', () => {
          if (grp.thread.id !== thread.id && hooks && hooks.onSelectThreadNode) {
            hooks.onSelectThreadNode(grp.thread.id, grp.msg.id);
            requestAnimationFrame(() => jumpToHighlight(hl.id));
          } else if (hooks && hooks.onSelectSplitNode && window.innerWidth >= 1025) {
            hooks.onSelectSplitNode(grp.msg.id);
            requestAnimationFrame(() => jumpToHighlight(hl.id));
          } else {
            jumpToHighlight(hl.id);
          }
        });

        const cardActions = document.createElement('div');
        cardActions.className = 'study-hl-card-actions';

        const noteBtn = document.createElement('button');
        noteBtn.type = 'button';
        noteBtn.className = 'study-hl-card-btn study-hl-note-btn';
        noteBtn.title = hl.note && hl.note.trim() ? 'Edit note' : 'Add note';
        noteBtn.setAttribute('aria-label', hl.note && hl.note.trim() ? 'Edit note' : 'Add note');
        noteBtn.textContent = '📝';
        noteBtn.addEventListener('click', () => {
          editingHlId = editingHlId === hl.id ? null : hl.id;
          renderHighlightsTab();
        });

        const quoteBtn = document.createElement('button');
        quoteBtn.type = 'button';
        quoteBtn.className = 'study-hl-card-btn study-hl-quote-btn';
        quoteBtn.title = 'Copy quote to Cheatsheet';
        quoteBtn.setAttribute('aria-label', 'Copy quote to Cheatsheet');
        quoteBtn.textContent = '❝';
        quoteBtn.addEventListener('click', () =>
          quoteTextIntoNote(grp.thread.id, grp.msg.id, hl.note && hl.note.trim() ? `${hl.quote}\n${hl.note.trim()}` : hl.quote)
        );

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'study-hl-card-btn study-hl-del-btn';
        delBtn.title = 'Remove highlight';
        delBtn.setAttribute('aria-label', 'Remove highlight');
        delBtn.textContent = '✕';
        delBtn.addEventListener('click', () => {
          if (editingHlId === hl.id) editingHlId = null;
          removeHighlight(grp.thread.id, grp.msg.id, hl.id);
        });

        cardActions.append(noteBtn, quoteBtn, delBtn);
        topRow.append(qBtn, cardActions);
        card.appendChild(topRow);

        if (editingHlId === hl.id) {
          const edWrap = document.createElement('div');
          edWrap.className = 'study-hl-note-editor';
          const ta = document.createElement('textarea');
          ta.className = 'study-hl-note-input';
          ta.rows = 2;
          ta.maxLength = 2000;
          ta.placeholder = 'Add a note for this highlight...';
          ta.value = hl.note || '';

          const saveNote = () => {
            const val = ta.value;
            editingHlId = null;
            updateHighlightNote(thread.id, grp.msg.id, hl.id, val);
          };

          const actions = document.createElement('div');
          actions.className = 'study-hl-note-actions';
          const saveBtn = document.createElement('button');
          saveBtn.type = 'button';
          saveBtn.className = 'btn btn-primary small-btn study-hl-note-save-btn';
          saveBtn.textContent = 'Save';
          saveBtn.addEventListener('click', saveNote);
          const cancelBtn = document.createElement('button');
          cancelBtn.type = 'button';
          cancelBtn.className = 'btn btn-ghost small-btn';
          cancelBtn.textContent = 'Cancel';
          cancelBtn.addEventListener('click', () => {
            editingHlId = null;
            renderHighlightsTab();
          });
          actions.append(saveBtn, cancelBtn);

          ta.addEventListener('keydown', (ev) => {
            if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
              ev.preventDefault();
              saveNote();
            } else if (ev.key === 'Escape') {
              ev.preventDefault();
              ev.stopPropagation();
              editingHlId = null;
              renderHighlightsTab();
            }
          });

          edWrap.append(ta, actions);
          card.appendChild(edWrap);
          requestAnimationFrame(() => {
            ta.focus();
            ta.setSelectionRange(ta.value.length, ta.value.length);
          });
        } else if (hl.note && hl.note.trim()) {
          const noteEl = document.createElement('button');
          noteEl.type = 'button';
          noteEl.className = 'study-hl-card-note';
          noteEl.title = 'Click to edit note';
          const nIcon = document.createElement('span');
          nIcon.className = 'study-hl-note-icon';
          nIcon.setAttribute('aria-hidden', 'true');
          nIcon.textContent = '📝';
          const nText = document.createElement('span');
          nText.className = 'study-hl-note-text';
          nText.textContent = hl.note.trim();
          noteEl.append(nIcon, nText);
          noteEl.addEventListener('click', () => {
            editingHlId = hl.id;
            renderHighlightsTab();
          });
          card.appendChild(noteEl);
        }

        list.appendChild(card);
      }
    }
    container.appendChild(list);

    const fcCards = [];
    if (window.ThreadsDomain && window.ThreadsDomain.buildStudyFlashcards) {
      for (const th of wsThreads) {
        const tMap = getAnnotationsMap()[th.id] || {};
        for (const c of window.ThreadsDomain.buildStudyFlashcards(getDisplayMessages(th), tMap)) {
          fcCards.push({ ...c, threadId: th.id });
        }
      }
    }
    if (fcCards.length > 0) {
      const srsInfo = window.ThreadsDomain && window.ThreadsDomain.orderStudyFlashcardsBySrs
        ? window.ThreadsDomain.orderStudyFlashcardsBySrs(fcCards, getNotebookData(nbKey).srs)
        : { dueCount: fcCards.length, ordered: fcCards, dueCards: fcCards };
      const examRow = document.createElement('div');
      examRow.className = 'study-exam-actions';
      const fcBtn = document.createElement('button');
      fcBtn.type = 'button';
      fcBtn.className = 'btn btn-secondary small-btn study-flashcards-btn';
      fcBtn.textContent = srsInfo.dueCount < fcCards.length
        ? `🎴 Flashcards (${srsInfo.dueCount} due · ${fcCards.length})`
        : `🎴 Flashcards (${fcCards.length})`;
      fcBtn.addEventListener('click', () => openFlashcardsModal(thread));
      examRow.appendChild(fcBtn);
      container.appendChild(examRow);
    }
  }

  let fcState = null; // { thread, allCards, dueCards, dueOnly, cards, idx, flipped, masteredCount, reviewCount }
  let activeSheetCtx = null; // { thread, slideMsgId, activeTabId }
  let activeSheetMd = '';
  let activeSheetTitle = '';
  let activeSheetPreview = false;
  let highlightsRawView = false;
  let sheetSaveTimer = null;
  let livePreviewTimer = null;
  let geometrySaveTimer = null;
  let sheetEditorCtrl = null;
  let sheetResizeObserver = null;
  let activeHlColorFilter = 'all';
  let editingColorLabels = false;
  let sheetSearchOpen = false;
  let sheetSearchQuery = '';
  let modalsBound = false;

  function isMobileViewport() {
    return typeof window !== 'undefined' && window.innerWidth <= MOBILE_BREAKPOINT;
  }

  function isMobileChatSplit() {
    if (!isMobileViewport()) return false;
    const appEl = document.getElementById('app');
    return Boolean(appEl && appEl.getAttribute('data-view') === 'chat');
  }

  function clampMobileSplitVh(vh) {
    const n = Number(vh);
    if (!Number.isFinite(n)) return MOBILE_SPLIT_DEFAULT_VH;
    return Math.max(MOBILE_SPLIT_MIN_VH, Math.min(MOBILE_SPLIT_MAX_VH, Math.round(n)));
  }

  function applyMobileSplitHeight(vh) {
    if (typeof document === 'undefined' || !document.documentElement) return;
    document.documentElement.style.setProperty('--mobile-study-height', `${clampMobileSplitVh(vh)}dvh`);
  }

  function loadModalPrefs() {
    const empty = { left: null, top: null, width: null, height: null, mobileSplitVh: null, tabsWidth: null, tabsCollapsed: false, splitRatio: null, previewOn: false, lastTabs: {} };
    try {
      const raw = localStorage.getItem(MODAL_PREFS_KEY);
      if (!raw) return empty;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return empty;
      return {
        left: Number.isFinite(parsed.left) ? parsed.left : null,
        top: Number.isFinite(parsed.top) ? parsed.top : null,
        width: Number.isFinite(parsed.width) ? parsed.width : null,
        height: Number.isFinite(parsed.height) ? parsed.height : null,
        mobileSplitVh: Number.isFinite(parsed.mobileSplitVh) ? clampMobileSplitVh(parsed.mobileSplitVh) : null,
        tabsWidth: Number.isFinite(parsed.tabsWidth)
          ? Math.max(TABS_MIN_W, Math.min(TABS_MAX_W, Math.round(parsed.tabsWidth)))
          : null,
        tabsCollapsed: Boolean(parsed.tabsCollapsed),
        splitRatio: Number.isFinite(parsed.splitRatio) ? clampSplitPct(parsed.splitRatio) : null,
        previewOn: Boolean(parsed.previewOn),
        lastTabs: parsed.lastTabs && typeof parsed.lastTabs === 'object' ? { ...parsed.lastTabs } : {},
      };
    } catch {
      return empty;
    }
  }

  function applySavedTabsWidth(workspace) {
    if (!workspace) return;
    if (isMobileViewport()) {
      workspace.classList.remove('tabs-collapsed');
      workspace.style.removeProperty('--study-tabs-width');
      return;
    }
    const prefs = loadModalPrefs();
    if (Number.isFinite(prefs.tabsWidth)) {
      workspace.style.setProperty('--study-tabs-width', `${prefs.tabsWidth}px`);
    } else {
      workspace.style.removeProperty('--study-tabs-width');
    }
    workspace.classList.toggle('tabs-collapsed', Boolean(prefs.tabsCollapsed));
  }

  function clampSplitPct(pct) {
    const n = Number(pct);
    if (!Number.isFinite(n)) return SPLIT_DEFAULT_PCT;
    return Math.max(SPLIT_MIN_PCT, Math.min(SPLIT_MAX_PCT, Math.round(n * 10) / 10));
  }

  function snapSplitPct(pct) {
    const clamped = clampSplitPct(pct);
    if (clamped < SPLIT_SNAP_EDGE_PCT) return 0;
    if (clamped > 100 - SPLIT_SNAP_EDGE_PCT) return 100;
    return clamped;
  }

  function applySplitRatioToDom(panesEl, pct) {
    if (!panesEl) return;
    const safePct = clampSplitPct(pct);
    panesEl.style.setProperty('--study-split-ratio', `${safePct}%`);
    panesEl.classList.toggle('is-editor-collapsed', safePct <= 0);
    panesEl.classList.toggle('is-preview-collapsed', safePct >= 100);
    if (safePct < 100 && isWideForSideBySide()) {
      const preview = document.getElementById('study-sheet-preview');
      if (preview && !preview.hidden && preview.childElementCount === 0 && activeSheetMd.trim()) {
        renderPreviewContent(preview);
      }
    }
  }

  function applySavedSplitRatio(panesEl) {
    if (!panesEl) return;
    const prefs = loadModalPrefs();
    const pct = Number.isFinite(prefs.splitRatio) ? clampSplitPct(prefs.splitRatio) : SPLIT_DEFAULT_PCT;
    applySplitRatioToDom(panesEl, pct);
  }

  function saveModalPrefs(patch) {
    try {
      const cur = loadModalPrefs();
      const next = { ...cur, ...patch };
      if (next.lastTabs && typeof next.lastTabs === 'object') {
        const entries = Object.entries(next.lastTabs);
        if (entries.length > 50) {
          next.lastTabs = Object.fromEntries(entries.slice(-50));
        }
      }
      localStorage.setItem(MODAL_PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }

  function saveLastTab(threadId, tabId) {
    if (!threadId || !tabId) return;
    const cur = loadModalPrefs();
    saveModalPrefs({ lastTabs: { ...cur.lastTabs, [threadId]: tabId } });
  }

  function saveModalGeometry(dialog) {
    if (!dialog || isMobileViewport()) return;
    const rect = dialog.getBoundingClientRect();
    if (rect.width < 100 || rect.height < 100) return;
    const patch = {};
    if (dialog.style.position === 'fixed') {
      patch.left = Math.round(rect.left);
      patch.top = Math.round(rect.top);
    }
    if (dialog.style.width || dialog.style.height) {
      patch.width = Math.round(rect.width);
      patch.height = Math.round(rect.height);
    }
    if (Object.keys(patch).length > 0) saveModalPrefs(patch);
  }

  function applySavedModalGeometry(dialog) {
    if (!dialog) return;
    if (isMobileViewport()) {
      dialog.style.position = '';
      dialog.style.left = '';
      dialog.style.top = '';
      dialog.style.margin = '';
      dialog.style.width = '';
      dialog.style.height = '';
      const prefs = loadModalPrefs();
      applyMobileSplitHeight(Number.isFinite(prefs.mobileSplitVh) ? prefs.mobileSplitVh : MOBILE_SPLIT_DEFAULT_VH);
      return;
    }
    const prefs = loadModalPrefs();
    if (Number.isFinite(prefs.width) && prefs.width >= 300) {
      dialog.style.width = `${Math.max(300, Math.min(Math.round(window.innerWidth * 0.96), Math.round(prefs.width)))}px`;
    }
    if (Number.isFinite(prefs.height) && prefs.height >= 220) {
      dialog.style.height = `${Math.max(220, Math.min(Math.round(window.innerHeight * 0.92), Math.round(prefs.height)))}px`;
    }
    if (Number.isFinite(prefs.left) && Number.isFinite(prefs.top)) {
      dialog.style.position = 'fixed';
      dialog.style.margin = '0';
      const rect = dialog.getBoundingClientRect();
      const minLeft = Math.min(8, Math.round(window.innerWidth - rect.width));
      const maxLeft = Math.max(8, Math.round(window.innerWidth - 140));
      const maxTop = Math.max(4, Math.round(window.innerHeight - 44));
      dialog.style.left = `${Math.max(minLeft, Math.min(maxLeft, Math.round(prefs.left)))}px`;
      dialog.style.top = `${Math.max(4, Math.min(maxTop, Math.round(prefs.top)))}px`;
    }
  }

  function isWideForSideBySide() {
    if (isMobileViewport()) return false;
    const dialog = document.querySelector('#study-sheet-modal .study-sheet-modal');
    return Boolean(dialog && dialog.getBoundingClientRect().width >= SIDE_BY_SIDE_MIN_MODAL_W);
  }

  function renderPreviewContent(preview) {
    if (!preview) return;
    preview.replaceChildren();
    if (activeSheetMd.trim()) {
      if (window.ThreadsUI && window.ThreadsUI.renderMarkdown) {
        window.ThreadsUI.renderMarkdown(preview, activeSheetMd);
      } else {
        preview.textContent = activeSheetMd;
      }
    } else {
      const hint = document.createElement('p');
      hint.className = 'study-sheet-empty-hint';
      hint.textContent =
        activeSheetCtx && activeSheetCtx.activeTabId === 'cheatsheet'
          ? 'Empty — switch to Write or click "+ Notes".'
          : 'Empty — switch to Write to start writing.';
      preview.appendChild(hint);
    }
  }

  function scheduleLivePreview() {
    if (!activeSheetCtx || activeSheetCtx.activeTabId === 'highlights') return;
    const sideBySide = isWideForSideBySide();
    if (!sideBySide) return;
    const panesEl = document.querySelector('#study-sheet-modal .study-sheet-panes');
    if (panesEl && panesEl.classList.contains('is-preview-collapsed')) return;
    if (livePreviewTimer) clearTimeout(livePreviewTimer);
    livePreviewTimer = setTimeout(() => {
      livePreviewTimer = null;
      if (!activeSheetCtx || activeSheetCtx.activeTabId === 'highlights' || !isWideForSideBySide()) return;
      renderPreviewContent(document.getElementById('study-sheet-preview'));
    }, 120);
  }

  function syncSideBySideLayout() {
    if (!activeSheetCtx || activeSheetCtx.activeTabId === 'highlights') return;
    const mainEl = document.querySelector('#study-sheet-modal .study-sheet-main');
    const panesEl = document.querySelector('#study-sheet-modal .study-sheet-panes');
    const modeBtn = document.getElementById('study-sheet-mode-btn');
    const editor = document.getElementById('study-sheet-editor');
    const preview = document.getElementById('study-sheet-preview');
    const splitResizer = document.getElementById('study-sheet-split-resizer');
    const sideBySide = isWideForSideBySide();
    if (mainEl) mainEl.classList.toggle('is-side-by-side', sideBySide);
    if (modeBtn) {
      // Desktop uses the full-range 0%–100% divider instead of a "Write only" toggle button
      modeBtn.hidden = sideBySide;
      if (!sideBySide) {
        modeBtn.textContent = !activeSheetPreview ? 'Preview' : 'Write';
        modeBtn.setAttribute('aria-pressed', activeSheetPreview ? 'true' : 'false');
      }
    }
    if (sideBySide) {
      if (editor) editor.hidden = false;
      if (splitResizer) splitResizer.hidden = false;
      if (preview) preview.hidden = false;
      applySavedSplitRatio(panesEl);
      const isPreviewCollapsed = Boolean(panesEl && panesEl.classList.contains('is-preview-collapsed'));
      if (preview && !isPreviewCollapsed) renderPreviewContent(preview);
    } else {
      if (panesEl) {
        panesEl.classList.remove('is-editor-collapsed', 'is-preview-collapsed');
      }
      if (editor) editor.hidden = activeSheetPreview;
      if (splitResizer) splitResizer.hidden = true;
      if (preview) {
        preview.hidden = !activeSheetPreview;
        if (activeSheetPreview) renderPreviewContent(preview);
      }
      if (activeSheetPreview && sheetEditorCtrl) {
        sheetEditorCtrl.closeSlash();
      }
    }
    if (sheetEditorCtrl) sheetEditorCtrl.refreshInlineBar();
  }

  function getActiveTabMeta(ctx) {
    if (!ctx || !ctx.thread) return { id: 'cheatsheet', label: 'Cheatsheet', md: '', placeholder: 'Write your Cheatsheet (Markdown & $math$)...' };
    if (ctx.activeTabId === 'highlights') {
      return { id: 'highlights', label: 'Highlights', md: getHighlightsNodeText(ctx), placeholder: '' };
    }
    if (ctx.activeTabId !== 'cheatsheet') {
      const data = getNotebookData(getNotebookKey(ctx.thread));
      const tab = data.tabs.find((t) => t.id === ctx.activeTabId);
      if (tab) {
        return {
          id: tab.id,
          label: tab.title,
          md: tab.content || '',
          placeholder: `Write in ${tab.title} (Markdown & $math$)...`,
        };
      }
    }
    return {
      id: 'cheatsheet',
      label: 'Cheatsheet',
      md: getNotebookData(getNotebookKey(ctx.thread)).sheet,
      placeholder: 'Write your Cheatsheet (Markdown & $math$)...',
    };
  }

  function saveActiveSheet(md, { rerender = false } = {}) {
    if (!activeSheetCtx || !activeSheetCtx.thread) return;
    const nbKey = getNotebookKey(activeSheetCtx.thread);
    const tabId = activeSheetCtx.activeTabId;
    if (tabId === 'highlights') return;
    const data = getNotebookData(nbKey);
    if (tabId === 'cheatsheet') {
      saveNotebookData(nbKey, { sheet: md, tabs: data.tabs });
      return;
    }
    const nextTabs = data.tabs.map((t) =>
      t.id === tabId ? { ...t, content: typeof md === 'string' ? md.slice(0, 60000) : '', updatedAt: Date.now() } : t
    );
    saveNotebookData(nbKey, { sheet: data.sheet, tabs: nextTabs });
  }

  function flushSheetSave({ rerender = true } = {}) {
    if (sheetSaveTimer) {
      clearTimeout(sheetSaveTimer);
      sheetSaveTimer = null;
    }
    if (!activeSheetCtx) return;
    const editor = document.getElementById('study-sheet-editor');
    if (editor) activeSheetMd = editor.value;
    saveActiveSheet(activeSheetMd, { rerender });
  }

  function syncCheatsheetBar(isCheatsheet) {
    const bar = document.getElementById('study-sheet-cheatsheet-bar');
    const importBtn = document.getElementById('study-sheet-import-btn');
    if (bar) bar.hidden = !isCheatsheet;
    if (importBtn) importBtn.hidden = !isCheatsheet;
  }

  function closeShareMenu() {
    const shareMenu = document.getElementById('study-sheet-share-menu');
    const shareBtn = document.getElementById('study-sheet-share-btn');
    if (shareMenu) shareMenu.hidden = true;
    if (shareBtn) shareBtn.setAttribute('aria-expanded', 'false');
    const mobileMenu = document.getElementById('study-sheet-mobile-menu');
    if (mobileMenu && mobileMenu.matches && mobileMenu.matches(':popover-open') && mobileMenu.hidePopover) {
      try { mobileMenu.hidePopover(); } catch { /* ignore */ }
    }
  }

  function switchNotebookTab(tabId, { focus = true, focusEnd = false, jumpLine = null } = {}) {
    if (!activeSheetCtx) return;
    flushSheetSave({ rerender: true });
    closeShareMenu();
    if (sheetEditorCtrl) {
      sheetEditorCtrl.closeSlash();
      if (sheetEditorCtrl.cancelAudioMemo) sheetEditorCtrl.cancelAudioMemo();
    }
    activeSheetCtx.activeTabId = tabId;
    highlightsRawView = false;
    const meta = getActiveTabMeta(activeSheetCtx);
    activeSheetCtx.activeTabId = meta.id;
    saveLastTab(getNotebookKey(activeSheetCtx.thread), meta.id);
    activeSheetMd = meta.md;
    activeSheetTitle = `${getActiveWorkspaceLabel(activeSheetCtx.thread)} — ${meta.label}`;
    syncCheatsheetBar(meta.id === 'cheatsheet');
    const editor = document.getElementById('study-sheet-editor');
    if (editor) editor.placeholder = meta.placeholder;
    renderNotebookTabs();
    renderSheetView();
    if (focus && editor && !editor.hidden && meta.id !== 'highlights') {
      const panesEl = document.querySelector('#study-sheet-modal .study-sheet-panes');
      if (!panesEl || !panesEl.classList.contains('is-editor-collapsed')) {
        requestAnimationFrame(() => {
          if (Number.isFinite(jumpLine) && window.ThreadsMdEditor) {
            window.ThreadsMdEditor.jumpToHeading({ lineIndex: jumpLine, index: 0, text: '' }, { textarea: editor });
            return;
          }
          editor.focus();
          if (focusEnd) editor.setSelectionRange(editor.value.length, editor.value.length);
        });
      }
    }
  }

  function jumpToSheetHeading(hd) {
    if (!hd || !window.ThreadsMdEditor) return;
    const sideBySide = isWideForSideBySide();
    const panesEl = document.querySelector('#study-sheet-modal .study-sheet-panes');
    const edCollapsed = Boolean(sideBySide && panesEl && panesEl.classList.contains('is-editor-collapsed'));
    const pvCollapsed = Boolean(sideBySide && panesEl && panesEl.classList.contains('is-preview-collapsed'));
    window.ThreadsMdEditor.jumpToHeading(hd, {
      textarea: ((sideBySide && !edCollapsed) || (!sideBySide && !activeSheetPreview)) ? document.getElementById('study-sheet-editor') : null,
      previewEl: ((sideBySide && !pvCollapsed) || (!sideBySide && activeSheetPreview)) ? document.getElementById('study-sheet-preview') : null,
    });
  }

  function renderOutlineInto(outlineEl, md) {
    if (!outlineEl) return;
    const headings = window.ThreadsDomain && window.ThreadsDomain.extractDocOutline
      ? window.ThreadsDomain.extractDocOutline(md || '')
      : [];
    if (headings.length === 0) {
      outlineEl.hidden = true;
      outlineEl.replaceChildren();
      return;
    }
    outlineEl.hidden = false;
    outlineEl.replaceChildren();
    const minLevel = Math.min(...headings.map((h) => h.level));
    for (const hd of headings) {
      const depth = Math.min(4, Math.max(1, hd.level - minLevel + 1));
      const item = document.createElement('button');
      item.type = 'button';
      item.className = `study-sheet-outline-item is-depth-${depth}`;
      item.dataset.headingIndex = String(hd.index);
      item.textContent = hd.text;
      item.title = hd.text;
      item.addEventListener('click', (ev) => {
        ev.stopPropagation();
        jumpToSheetHeading(hd);
      });
      outlineEl.appendChild(item);
    }
  }

  function refreshActiveTabOutline(md) {
    const el = document.querySelector('#study-sheet-tabs .study-sheet-tab-outline');
    if (el) renderOutlineInto(el, md);
  }

  function makeTabIconSvg(kind) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'study-sheet-tab-icon');
    if (kind === 'highlights') {
      const p1 = document.createElementNS(ns, 'path');
      p1.setAttribute('d', 'M12 20h9');
      const p2 = document.createElementNS(ns, 'path');
      p2.setAttribute('d', 'M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z');
      svg.append(p1, p2);
    } else {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z');
      const pl = document.createElementNS(ns, 'polyline');
      pl.setAttribute('points', '14 2 14 8 20 8');
      const l1 = document.createElementNS(ns, 'line');
      l1.setAttribute('x1', '16'); l1.setAttribute('y1', '13'); l1.setAttribute('x2', '8'); l1.setAttribute('y2', '13');
      const l2 = document.createElementNS(ns, 'line');
      l2.setAttribute('x1', '16'); l2.setAttribute('y1', '17'); l2.setAttribute('x2', '8'); l2.setAttribute('y2', '17');
      svg.append(p, pl, l1, l2);
    }
    return svg;
  }

  function renderNotebookTabs() {
    const bar = document.getElementById('study-sheet-tabs');
    if (!bar || !activeSheetCtx || !activeSheetCtx.thread) return;
    const th = activeSheetCtx.thread;
    const nbKey = getNotebookKey(th);
    const data = getNotebookData(nbKey);
    bar.replaceChildren();

    // Google Docs-style header row: "Document tabs" + search + "+"
    const headRow = document.createElement('div');
    headRow.className = 'study-sheet-tabs-head';
    const headTitle = document.createElement('span');
    headTitle.className = 'study-sheet-tabs-title';
    headTitle.textContent = 'Document tabs';
    const headActions = document.createElement('div');
    headActions.className = 'study-sheet-tabs-head-actions';

    const searchBtn = document.createElement('button');
    searchBtn.id = 'study-sheet-search-btn';
    searchBtn.type = 'button';
    searchBtn.className = 'study-sheet-tab-add study-sheet-search-btn';
    searchBtn.textContent = '🔍';
    searchBtn.title = 'Search tabs & highlights';
    searchBtn.setAttribute('aria-label', 'Search notebook');
    searchBtn.setAttribute('aria-pressed', sheetSearchOpen ? 'true' : 'false');
    searchBtn.addEventListener('click', () => {
      sheetSearchOpen = !sheetSearchOpen;
      if (!sheetSearchOpen) sheetSearchQuery = '';
      renderNotebookTabs();
      if (sheetSearchOpen) {
        requestAnimationFrame(() => {
          const inp = document.getElementById('study-sheet-search-input');
          if (inp) inp.focus();
        });
      }
    });

    const addBtn = document.createElement('button');
    addBtn.id = 'study-sheet-add-tab-btn';
    addBtn.type = 'button';
    addBtn.className = 'study-sheet-tab-add';
    addBtn.textContent = '+';
    addBtn.title = 'Add tab';
    addBtn.setAttribute('aria-label', 'Add notebook tab');
    addBtn.addEventListener('click', () => {
      if (!activeSheetCtx || !activeSheetCtx.thread) return;
      flushSheetSave({ rerender: false });
      const cur = getNotebookData(nbKey);
      if (cur.tabs.length >= 24) {
        if (hooks && hooks.showToast) hooks.showToast('Maximum 24 custom tabs per workspace');
        return;
      }
      const used = new Set(cur.tabs.map((t) => t.title));
      let n = cur.tabs.length + 1;
      while (used.has(`Note ${n}`)) n += 1;
      const rawId = hooks && hooks.createId ? hooks.createId().slice(0, 12) : `t-${Date.now()}`;
      const newTab = { id: `tab-${rawId}`, title: `Note ${n}`, content: '', updatedAt: Date.now() };
      saveNotebookData(nbKey, { sheet: cur.sheet, tabs: [...cur.tabs, newTab] });
      switchNotebookTab(newTab.id);
    });
    headActions.append(searchBtn, addBtn);
    headRow.append(headTitle, headActions);
    bar.appendChild(headRow);

    if (sheetSearchOpen) {
      const searchBox = document.createElement('div');
      searchBox.id = 'study-sheet-search-box';
      searchBox.className = 'study-sheet-search-box';
      const searchInp = document.createElement('input');
      searchInp.id = 'study-sheet-search-input';
      searchInp.type = 'search';
      searchInp.className = 'study-sheet-search-input';
      searchInp.placeholder = 'Search tabs & highlights...';
      searchInp.value = sheetSearchQuery;
      searchInp.setAttribute('aria-label', 'Search inside My Notebook');
      const resultsEl = document.createElement('div');
      resultsEl.id = 'study-sheet-search-results';
      resultsEl.className = 'study-sheet-search-results';

      const renderSearchResults = () => {
        resultsEl.replaceChildren();
        const q = sheetSearchQuery.trim();
        if (!q || !window.ThreadsDomain || !window.ThreadsDomain.searchStudyNotebook) return;
        flushSheetSave({ rerender: false });
        const annMap = getAnnotationsMap();
        const combinedMap = { ...(annMap[nbKey] || {}) };
        const wsMsgs = [];
        for (const wth of getWorkspaceThreads(th)) {
          if (!wth || !wth.id) continue;
          if (annMap[wth.id]) Object.assign(combinedMap, annMap[wth.id]);
          for (const m of getDisplayMessages(wth)) wsMsgs.push(m);
        }
        const hits = window.ThreadsDomain.searchStudyNotebook(wsMsgs, combinedMap, q);
        if (hits.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'study-sb-hint';
          empty.textContent = 'No matches';
          resultsEl.appendChild(empty);
          return;
        }
        for (const hit of hits) {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'study-sheet-search-item';
          item.dataset.hitKind = hit.kind;
          const meta = document.createElement('span');
          meta.className = 'study-sheet-search-meta';
          meta.textContent = hit.kind === 'tab' ? hit.tabLabel : (hit.color === 'note' ? '📝 Note' : '🖍 Highlight');
          const snip = document.createElement('span');
          snip.className = 'study-sheet-search-snip';
          snip.textContent = hit.kind === 'highlight' && hit.noteSnippet ? `${hit.snippet} — ${hit.noteSnippet}` : hit.snippet;
          item.append(meta, snip);
          item.addEventListener('click', () => {
            sheetSearchOpen = false;
            sheetSearchQuery = '';
            if (hit.kind === 'tab') {
              switchNotebookTab(hit.tabId, { jumpLine: hit.lineIndex });
            } else {
              activeHlColorFilter = 'all';
              switchNotebookTab('highlights', { focus: false });
              requestAnimationFrame(() => {
                const card = document.querySelector(`#study-sheet-highlights .study-hl-card[data-hl-id="${CSS.escape(hit.hlId)}"]`);
                if (card && card.scrollIntoView) {
                  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  card.classList.remove('study-outline-pulse');
                  void card.offsetWidth;
                  card.classList.add('study-outline-pulse');
                  setTimeout(() => card.classList.remove('study-outline-pulse'), 1300);
                }
              });
            }
          });
          resultsEl.appendChild(item);
        }
      };

      searchInp.addEventListener('input', () => {
        sheetSearchQuery = searchInp.value;
        renderSearchResults();
      });
      searchInp.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          sheetSearchOpen = false;
          sheetSearchQuery = '';
          renderNotebookTabs();
        }
      });
      searchBox.append(searchInp, resultsEl);
      bar.appendChild(searchBox);
      renderSearchResults();
    }

    const closeTabMenus = () => {
      bar.querySelectorAll('.study-sheet-tab-menu').forEach((m) => { m.hidden = true; });
    };

    const makeTabGroup = ({ id, label, title, iconKind = 'doc', removable = false, renamable = false }) => {
      const group = document.createElement('div');
      group.className = 'study-sheet-tab-group';

      const btn = document.createElement('div');
      const isActive = activeSheetCtx.activeTabId === id;
      btn.className = `study-sheet-tab${isActive ? ' is-active' : ''}`;
      btn.dataset.tabId = id;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      btn.tabIndex = 0;
      if (title) btn.title = title;

      btn.appendChild(makeTabIconSvg(iconKind));

      const labelEl = document.createElement('span');
      labelEl.className = 'study-sheet-tab-label';
      labelEl.textContent = label;
      btn.appendChild(labelEl);

      const startRename = () => {
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'study-sheet-tab-rename';
        input.maxLength = 40;
        input.value = label;
        let done = false;
        const finish = (commit) => {
          if (done) return;
          done = true;
          if (commit) {
            const nextName = input.value.trim().slice(0, 40) || label;
            const cur = getNotebookData(nbKey);
            const updated = cur.tabs.map((t) => (t.id === id ? { ...t, title: nextName, updatedAt: Date.now() } : t));
            saveNotebookData(nbKey, { sheet: cur.sheet, tabs: updated });
          }
          renderNotebookTabs();
        };
        input.addEventListener('click', (e) => e.stopPropagation());
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); finish(true); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
        });
        input.addEventListener('blur', () => finish(true));
        labelEl.replaceWith(input);
        input.focus();
        input.select();
      };

      btn.addEventListener('click', () => {
        closeTabMenus();
        if (activeSheetCtx && activeSheetCtx.activeTabId !== id) {
          switchNotebookTab(id);
        }
      });
      btn.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          if (activeSheetCtx && activeSheetCtx.activeTabId !== id) {
            switchNotebookTab(id);
          }
        }
      });

      if (renamable) {
        labelEl.title = 'Double-click to rename';
        labelEl.addEventListener('dblclick', (ev) => {
          ev.stopPropagation();
          startRename();
        });
      }

      if (removable || renamable) {
        const menuBtn = document.createElement('button');
        menuBtn.type = 'button';
        menuBtn.className = 'study-sheet-tab-menu-btn';
        menuBtn.textContent = '⋮';
        menuBtn.title = 'Tab options';
        menuBtn.setAttribute('aria-label', `${label} tab options`);

        const menu = document.createElement('div');
        menu.className = 'study-sheet-tab-menu';
        menu.setAttribute('role', 'menu');
        menu.hidden = true;

        if (renamable) {
          const renItem = document.createElement('button');
          renItem.type = 'button';
          renItem.className = 'study-sheet-tab-menu-item';
          renItem.setAttribute('role', 'menuitem');
          renItem.textContent = 'Rename';
          renItem.addEventListener('click', (ev) => {
            ev.stopPropagation();
            menu.hidden = true;
            startRename();
          });
          menu.appendChild(renItem);
        }

        if (removable) {
          const delItem = document.createElement('button');
          delItem.type = 'button';
          delItem.className = 'study-sheet-tab-menu-item is-danger study-sheet-tab-del-btn';
          delItem.setAttribute('role', 'menuitem');
          delItem.textContent = 'Delete';
          delItem.addEventListener('click', (ev) => {
            ev.stopPropagation();
            menu.hidden = true;
            if (activeSheetCtx && activeSheetCtx.activeTabId === id) {
              flushSheetSave({ rerender: false });
            }
            const cur = getNotebookData(nbKey);
            const targetTab = cur.tabs.find((t) => t.id === id);
            const words = targetTab && window.ThreadsDomain && window.ThreadsDomain.computeDocStats
              ? window.ThreadsDomain.computeDocStats(targetTab.content || '').words
              : 0;
            const confirmMsg = words > 0
              ? `Delete tab "${label}" (${words} ${words === 1 ? 'word' : 'words'})? This cannot be undone.`
              : `Delete tab "${label}"? This cannot be undone.`;
            if (!window.confirm(confirmMsg)) return;
            const remaining = cur.tabs.filter((t) => t.id !== id);
            saveNotebookData(nbKey, { sheet: cur.sheet, tabs: remaining });
            if (activeSheetCtx && activeSheetCtx.activeTabId === id) {
              switchNotebookTab('cheatsheet');
            } else {
              renderNotebookTabs();
            }
          });
          menu.appendChild(delItem);
        }

        menuBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const wasHidden = menu.hidden;
          closeTabMenus();
          menu.hidden = !wasHidden;
        });

        btn.appendChild(menuBtn);
        group.append(btn, menu);
      } else {
        group.appendChild(btn);
      }

      // Nested live outline right under the active document tab
      if (isActive && id !== 'highlights') {
        const outlineEl = document.createElement('div');
        outlineEl.className = 'study-sheet-tab-outline';
        outlineEl.setAttribute('role', 'navigation');
        outlineEl.setAttribute('aria-label', 'Tab outline');
        renderOutlineInto(outlineEl, activeSheetMd);
        group.appendChild(outlineEl);
      }

      return group;
    };

    // Built-in Cheatsheet & Highlights tabs
    bar.appendChild(makeTabGroup({ id: 'cheatsheet', label: 'Cheatsheet', title: 'Exam Cheatsheet' }));

    const courseStats = getThreadStudyStats(th.id);
    bar.appendChild(makeTabGroup({
      id: 'highlights',
      label: courseStats.highlights > 0 ? `Highlights (${courseStats.highlights})` : 'Highlights',
      title: 'Highlights & flashcards',
      iconKind: 'highlights',
    }));

    // User-created custom tabs
    for (const tab of data.tabs) {
      bar.appendChild(makeTabGroup({
        id: tab.id,
        label: tab.title,
        title: `${tab.title} (double-click to rename)`,
        removable: true,
        renamable: true,
      }));
    }
  }

  function updateSheetStats(md) {
    if (window.ThreadsMdEditor) {
      window.ThreadsMdEditor.updateStatsPill(document.getElementById('study-sheet-stats'), md);
    }
  }

  function renderSheetView() {
    const isHlTab = Boolean(activeSheetCtx && activeSheetCtx.activeTabId === 'highlights');
    const modeBtn = document.getElementById('study-sheet-mode-btn');
    const statsEl = document.getElementById('study-sheet-stats');
    const pdfBtn = document.getElementById('study-sheet-pdf-btn');
    const shareWrap = document.getElementById('study-sheet-share-wrap');
    const editor = document.getElementById('study-sheet-editor');
    const preview = document.getElementById('study-sheet-preview');
    const hlPanel = document.getElementById('study-sheet-highlights');

    if (modeBtn) modeBtn.hidden = false;
    if (statsEl) statsEl.hidden = false;
    if (pdfBtn) pdfBtn.hidden = false;
    if (shareWrap) shareWrap.hidden = false;
    syncCheatsheetBar(!isHlTab && Boolean(activeSheetCtx && activeSheetCtx.activeTabId === 'cheatsheet'));

    const mainEl = document.querySelector('#study-sheet-modal .study-sheet-main');
    if (isHlTab) {
      activeSheetMd = getHighlightsNodeText(activeSheetCtx);
      updateSheetStats(activeSheetMd);
      if (mainEl) mainEl.classList.remove('is-side-by-side');
      if (sheetEditorCtrl) {
        sheetEditorCtrl.closeSlash();
        sheetEditorCtrl.refreshInlineBar();
      }
      if (modeBtn) {
        modeBtn.textContent = highlightsRawView ? 'Cards' : 'Raw .md';
        modeBtn.setAttribute('aria-pressed', highlightsRawView ? 'true' : 'false');
        modeBtn.title = 'Toggle Highlights Cards / Raw Markdown (.md)';
      }
      const splitResizer = document.getElementById('study-sheet-split-resizer');
      if (splitResizer) splitResizer.hidden = true;
      if (preview) preview.hidden = true;
      if (highlightsRawView) {
        if (hlPanel) hlPanel.hidden = true;
        if (editor) {
          editor.hidden = false;
          editor.readOnly = true;
          editor.value = activeSheetMd || '# Highlights\n\n_No highlights yet._';
        }
      } else {
        if (editor) {
          editor.readOnly = false;
          editor.hidden = true;
        }
        if (hlPanel) {
          hlPanel.hidden = false;
          renderHighlightsTab();
        }
      }
      return;
    }

    if (editor) editor.readOnly = false;
    if (hlPanel) hlPanel.hidden = true;
    if (editor && editor.value !== activeSheetMd) {
      editor.value = activeSheetMd;
    }
    syncSideBySideLayout();
    updateSheetStats(activeSheetMd);
  }

  function ensureModalsBound() {
    if (modalsBound) return;
    modalsBound = true;
    const fcModal = document.getElementById('study-flashcards-modal');
    const fcClose = document.getElementById('study-fc-close-btn');
    if (fcClose) fcClose.addEventListener('click', closeFlashcardsModal);
    if (fcModal) fcModal.addEventListener('close', () => { fcState = null; });
    const sheetModal = document.getElementById('study-sheet-modal');
    const sheetDialog = sheetModal ? sheetModal.querySelector('.study-sheet-modal') : null;
    const sheetDragBar = document.getElementById('study-sheet-drag-bar');
    const sheetClose = document.getElementById('study-sheet-close-btn');
    const sheetPdf = document.getElementById('study-sheet-pdf-btn');
    const sheetMode = document.getElementById('study-sheet-mode-btn');
    const sheetImport = document.getElementById('study-sheet-import-btn');
    const sheetEditor = document.getElementById('study-sheet-editor');
    const slashMenuEl = document.getElementById('study-sheet-slash-menu');
    if (sheetClose) sheetClose.addEventListener('click', closeModals);
    if (sheetDragBar && sheetDialog) {
      let dragState = null;
      sheetDragBar.addEventListener('pointerdown', (ev) => {
        if (ev.target && ev.target.closest && ev.target.closest('button, select, input, a')) return;
        if (isMobileChatSplit()) {
          if (ev.button !== 0 && ev.pointerType === 'mouse') return;
          ev.preventDefault();
          const rect = sheetDialog.getBoundingClientRect();
          const curVh = clampMobileSplitVh(Math.round((rect.height / Math.max(1, window.innerHeight)) * 100));
          dragState = {
            mode: 'mobile-split',
            id: ev.pointerId,
            startY: ev.clientY,
            origHeightPx: rect.height,
            liveVh: curVh,
          };
          sheetDragBar.classList.add('is-dragging');
          try {
            sheetDragBar.setPointerCapture(ev.pointerId);
          } catch {
            // ignore synthetic pointers
          }
          return;
        }
        if (isMobileViewport()) return;
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        ev.preventDefault();
        const rect = sheetDialog.getBoundingClientRect();
        sheetDialog.style.position = 'fixed';
        sheetDialog.style.left = `${Math.round(rect.left)}px`;
        sheetDialog.style.top = `${Math.round(rect.top)}px`;
        sheetDialog.style.margin = '0';
        dragState = {
          mode: 'desktop-move',
          id: ev.pointerId,
          startX: ev.clientX,
          startY: ev.clientY,
          origLeft: rect.left,
          origTop: rect.top,
          width: rect.width,
        };
        sheetDragBar.classList.add('is-dragging');
        try {
          sheetDragBar.setPointerCapture(ev.pointerId);
        } catch {
          // ignore synthetic pointers
        }
      });
      sheetDragBar.addEventListener('pointermove', (ev) => {
        if (!dragState || ev.pointerId !== dragState.id) return;
        if (dragState.mode === 'mobile-split') {
          const nextH = dragState.origHeightPx - (ev.clientY - dragState.startY);
          const vh = clampMobileSplitVh(Math.round((nextH / Math.max(1, window.innerHeight)) * 100));
          dragState.liveVh = vh;
          applyMobileSplitHeight(vh);
          return;
        }
        const minLeft = Math.min(8, Math.round(window.innerWidth - dragState.width));
        const maxLeft = Math.max(8, Math.round(window.innerWidth - 140));
        const maxTop = Math.max(4, Math.round(window.innerHeight - 44));
        const nextLeft = Math.max(minLeft, Math.min(maxLeft, Math.round(dragState.origLeft + (ev.clientX - dragState.startX))));
        const nextTop = Math.max(4, Math.min(maxTop, Math.round(dragState.origTop + (ev.clientY - dragState.startY))));
        sheetDialog.style.left = `${nextLeft}px`;
        sheetDialog.style.top = `${nextTop}px`;
      });
      const finishDrag = (ev) => {
        if (!dragState) return;
        if (ev && ev.pointerId !== dragState.id) return;
        const pid = dragState.id;
        const finished = dragState;
        dragState = null;
        sheetDragBar.classList.remove('is-dragging');
        try {
          sheetDragBar.releasePointerCapture(pid);
        } catch {
          // ignore
        }
        if (finished.mode === 'mobile-split') {
          saveModalPrefs({ mobileSplitVh: finished.liveVh });
        } else {
          saveModalGeometry(sheetDialog);
        }
      };
      sheetDragBar.addEventListener('pointerup', finishDrag);
      sheetDragBar.addEventListener('pointercancel', finishDrag);
      sheetDragBar.addEventListener('dblclick', (ev) => {
        if (!isMobileChatSplit()) return;
        if (ev.target && ev.target.closest && ev.target.closest('button, select, input, a')) return;
        applyMobileSplitHeight(MOBILE_SPLIT_DEFAULT_VH);
        saveModalPrefs({ mobileSplitVh: MOBILE_SPLIT_DEFAULT_VH });
      });
    }
    const mobileHandle = document.getElementById('study-sheet-mobile-handle');
    const mobileTabsRow = document.getElementById('study-sheet-tabs');
    const mobileActionsRow = sheetDialog ? sheetDialog.querySelector('.study-sheet-head-actions') : null;
    if (sheetDialog && (mobileHandle || mobileTabsRow || mobileActionsRow)) {
      const getViewportHeight = () =>
        Math.max(1, (window.visualViewport && window.visualViewport.height) || window.innerHeight || 1);
      const bindMobileSheetResize = (targetEl, { immediate = false } = {}) => {
        if (!targetEl) return;
        let drag = null;
        let suppressClickUntil = 0;

        const startDrag = (kind, id, startX, startY, ev) => {
          if (!isMobileChatSplit()) return;
          if (immediate && ev && ev.cancelable) ev.preventDefault();
          const rect = sheetDialog.getBoundingClientRect();
          drag = {
            kind,
            id,
            startX,
            startY,
            origHeightPx: rect.height,
            liveVh: clampMobileSplitVh(Math.round((rect.height / getViewportHeight()) * 100)),
            locked: immediate,
          };
          if (immediate && mobileHandle) mobileHandle.classList.add('is-dragging');
          if (kind === 'pointer' && immediate && targetEl.setPointerCapture) {
            try { targetEl.setPointerCapture(id); } catch { /* ignore */ }
          }
        };

        const moveDrag = (kind, id, clientX, clientY, ev) => {
          if (!drag || drag.kind !== kind || drag.id !== id) return;
          const dx = clientX - drag.startX;
          const dy = clientY - drag.startY;
          if (!drag.locked) {
            if (Math.abs(dx) >= 8 && Math.abs(dx) > Math.abs(dy)) {
              drag = null;
              return;
            }
            if (Math.abs(dy) >= 8 && Math.abs(dy) > Math.abs(dx) * 1.15) {
              drag.locked = true;
              if (mobileHandle) mobileHandle.classList.add('is-dragging');
              if (kind === 'pointer' && targetEl.setPointerCapture) {
                try { targetEl.setPointerCapture(id); } catch { /* ignore */ }
              }
            } else {
              return;
            }
          }
          if (ev && ev.cancelable) ev.preventDefault();
          const nextH = drag.origHeightPx - dy;
          const vh = clampMobileSplitVh(Math.round((nextH / getViewportHeight()) * 100));
          drag.liveVh = vh;
          applyMobileSplitHeight(vh);
        };

        const endDrag = (kind, id) => {
          if (!drag || drag.kind !== kind) return;
          if (id !== null && drag.id !== id) return;
          const finished = drag;
          drag = null;
          if (mobileHandle) mobileHandle.classList.remove('is-dragging');
          if (kind === 'pointer' && targetEl.releasePointerCapture) {
            try { targetEl.releasePointerCapture(finished.id); } catch { /* ignore */ }
          }
          if (finished.locked) {
            if (kind === 'pointer') suppressClickUntil = Date.now() + 80;
            saveModalPrefs({ mobileSplitVh: finished.liveVh });
          }
        };

        targetEl.addEventListener('touchstart', (ev) => {
          if (!ev.touches || ev.touches.length !== 1) return;
          const t = ev.touches[0];
          startDrag('touch', t.identifier, t.clientX, t.clientY, ev);
        }, { passive: !immediate });

        targetEl.addEventListener('touchmove', (ev) => {
          if (!drag || drag.kind !== 'touch' || !ev.changedTouches) return;
          const t = Array.from(ev.changedTouches).find((item) => item.identifier === drag.id);
          if (!t) return;
          moveDrag('touch', t.identifier, t.clientX, t.clientY, ev);
        }, { passive: false });

        targetEl.addEventListener('touchend', (ev) => {
          const t = ev.changedTouches && ev.changedTouches[0];
          endDrag('touch', t ? t.identifier : null);
        });
        targetEl.addEventListener('touchcancel', (ev) => {
          const t = ev.changedTouches && ev.changedTouches[0];
          endDrag('touch', t ? t.identifier : null);
        });

        targetEl.addEventListener('pointerdown', (ev) => {
          if (ev.pointerType === 'touch') return;
          if (ev.button !== 0 && ev.pointerType === 'mouse') return;
          startDrag('pointer', ev.pointerId, ev.clientX, ev.clientY, ev);
        });
        targetEl.addEventListener('pointermove', (ev) => {
          if (ev.pointerType === 'touch') return;
          moveDrag('pointer', ev.pointerId, ev.clientX, ev.clientY, ev);
        });
        targetEl.addEventListener('pointerup', (ev) => {
          if (ev.pointerType === 'touch') return;
          endDrag('pointer', ev.pointerId);
        });
        targetEl.addEventListener('pointercancel', (ev) => {
          if (ev.pointerType === 'touch') return;
          endDrag('pointer', ev.pointerId);
        });

        targetEl.addEventListener('click', (ev) => {
          if (Date.now() < suppressClickUntil) {
            suppressClickUntil = 0;
            ev.preventDefault();
            ev.stopPropagation();
            ev.stopImmediatePropagation();
          }
        }, true);
      };

      bindMobileSheetResize(mobileHandle, { immediate: true });
      bindMobileSheetResize(mobileTabsRow, { immediate: false });
      bindMobileSheetResize(mobileActionsRow, { immediate: false });

      if (mobileHandle) {
        mobileHandle.addEventListener('dblclick', () => {
          if (!isMobileChatSplit()) return;
          applyMobileSplitHeight(MOBILE_SPLIT_DEFAULT_VH);
          saveModalPrefs({ mobileSplitVh: MOBILE_SPLIT_DEFAULT_VH });
        });
      }
    }
    if (sheetDialog && typeof ResizeObserver === 'function') {
      sheetResizeObserver = new ResizeObserver(() => {
        if (!sheetModal || sheetModal.hidden || isMobileViewport()) return;
        syncSideBySideLayout();
        if (geometrySaveTimer) clearTimeout(geometrySaveTimer);
        geometrySaveTimer = setTimeout(() => {
          geometrySaveTimer = null;
          if (sheetModal && !sheetModal.hidden && !isMobileViewport()) {
            saveModalGeometry(sheetDialog);
          }
        }, 160);
      });
      sheetResizeObserver.observe(sheetDialog);
    }
    const tabsResizer = document.getElementById('study-sheet-tabs-resizer');
    const sheetWorkspace = sheetDialog ? sheetDialog.querySelector('.study-sheet-workspace') : null;
    if (tabsResizer && sheetWorkspace && window.ThreadsUI && window.ThreadsUI.attachPaneResizer) {
      const isRtl = () => document.documentElement.dir === 'rtl';
      const clampTabs = (w, wsW) => {
        const maxW = Math.min(TABS_MAX_W, Math.max(TABS_MIN_W, Math.round(wsW - MAIN_MIN_W)));
        return Math.max(TABS_MIN_W, Math.min(maxW, Math.round(w)));
      };
      let liveTabsWidth = TABS_DEFAULT_W;
      let liveTabsCollapsed = false;
      const applyLive = () => {
        sheetWorkspace.style.setProperty('--study-tabs-width', `${liveTabsWidth}px`);
        sheetWorkspace.classList.toggle('tabs-collapsed', liveTabsCollapsed);
        syncSideBySideLayout();
      };
      const syncFromPrefs = () => {
        const p = loadModalPrefs();
        liveTabsWidth = Number.isFinite(p.tabsWidth) ? p.tabsWidth : TABS_DEFAULT_W;
        liveTabsCollapsed = Boolean(p.tabsCollapsed);
      };
      tabsResizer.addEventListener('pointerdown', syncFromPrefs);
      window.ThreadsUI.attachPaneResizer(tabsResizer, {
        onMove(ev) {
          if (isMobileViewport()) return;
          const rect = sheetWorkspace.getBoundingClientRect();
          const raw = isRtl() ? rect.right - ev.clientX : ev.clientX - rect.left;
          if (raw < TABS_SNAP_COLLAPSE) {
            liveTabsCollapsed = true;
          } else {
            liveTabsCollapsed = false;
            liveTabsWidth = clampTabs(raw, rect.width);
          }
          applyLive();
        },
        onEnd() {
          if (isMobileViewport()) return;
          saveModalPrefs({ tabsWidth: liveTabsWidth, tabsCollapsed: liveTabsCollapsed });
        },
        onDblClick() {
          if (isMobileViewport()) return;
          syncFromPrefs();
          if (liveTabsCollapsed) {
            liveTabsCollapsed = false;
          } else {
            liveTabsWidth = TABS_DEFAULT_W;
          }
          applyLive();
          saveModalPrefs({ tabsWidth: liveTabsWidth, tabsCollapsed: liveTabsCollapsed });
        },
        onKeyStep(delta) {
          if (isMobileViewport()) return;
          syncFromPrefs();
          const rect = sheetWorkspace.getBoundingClientRect();
          liveTabsCollapsed = false;
          liveTabsWidth = clampTabs(liveTabsWidth + delta, rect.width);
          applyLive();
          saveModalPrefs({ tabsWidth: liveTabsWidth, tabsCollapsed: liveTabsCollapsed });
        },
      });
    }
    const splitResizer = document.getElementById('study-sheet-split-resizer');
    const sheetPanes = sheetDialog ? sheetDialog.querySelector('.study-sheet-panes') : null;
    if (splitResizer && sheetPanes && window.ThreadsUI && window.ThreadsUI.attachPaneResizer) {
      const isRtl = () => document.documentElement.dir === 'rtl';
      let liveSplitPct = SPLIT_DEFAULT_PCT;
      const syncSplitFromPrefs = () => {
        const p = loadModalPrefs();
        liveSplitPct = Number.isFinite(p.splitRatio) ? clampSplitPct(p.splitRatio) : SPLIT_DEFAULT_PCT;
      };
      const applyLiveSplit = () => {
        applySplitRatioToDom(sheetPanes, liveSplitPct);
      };
      splitResizer.addEventListener('pointerdown', syncSplitFromPrefs);
      window.ThreadsUI.attachPaneResizer(splitResizer, {
        onMove(ev) {
          if (isMobileViewport()) return;
          const rect = sheetPanes.getBoundingClientRect();
          if (!rect.width) return;
          const rawX = isRtl() ? rect.right - ev.clientX : ev.clientX - rect.left;
          const prev = liveSplitPct;
          liveSplitPct = snapSplitPct((rawX / rect.width) * 100);
          applyLiveSplit();
          if (prev >= 100 && liveSplitPct < 100) {
            renderPreviewContent(document.getElementById('study-sheet-preview'));
          }
          if (sheetEditorCtrl) sheetEditorCtrl.refreshInlineBar();
        },
        onEnd() {
          if (isMobileViewport()) return;
          saveModalPrefs({ splitRatio: liveSplitPct });
        },
        onDblClick() {
          if (isMobileViewport()) return;
          liveSplitPct = SPLIT_DEFAULT_PCT;
          applyLiveSplit();
          renderPreviewContent(document.getElementById('study-sheet-preview'));
          saveModalPrefs({ splitRatio: liveSplitPct });
          if (sheetEditorCtrl) sheetEditorCtrl.refreshInlineBar();
        },
        onKeyStep(delta) {
          if (isMobileViewport()) return;
          syncSplitFromPrefs();
          const prev = liveSplitPct;
          liveSplitPct = clampSplitPct(liveSplitPct + (delta > 0 ? 5 : -5));
          applyLiveSplit();
          if (prev >= 100 && liveSplitPct < 100) {
            renderPreviewContent(document.getElementById('study-sheet-preview'));
          }
          saveModalPrefs({ splitRatio: liveSplitPct });
          if (sheetEditorCtrl) sheetEditorCtrl.refreshInlineBar();
        },
      });
    }
    window.addEventListener('resize', () => {
      if (!sheetModal || sheetModal.hidden || !sheetDialog) return;
      applySavedModalGeometry(sheetDialog);
      applySavedTabsWidth(sheetDialog.querySelector('.study-sheet-workspace'));
      syncSideBySideLayout();
    });
    if (sheetModal) {
      sheetModal.addEventListener('click', (ev) => {
        if (!ev.target || !ev.target.closest || !ev.target.closest('.study-sheet-tab-menu, .study-sheet-tab-menu-btn')) {
          sheetModal.querySelectorAll('.study-sheet-tab-menu').forEach((m) => { m.hidden = true; });
        }
        if (!ev.target || !ev.target.closest || !ev.target.closest('#study-sheet-share-wrap')) {
          closeShareMenu();
        }
      });
    }
    const shareBtn = document.getElementById('study-sheet-share-btn');
    const shareMenu = document.getElementById('study-sheet-share-menu');
    const downloadActiveTabMarkdown = () => {
      if (!activeSheetCtx) return;
      if (!activeSheetMd.trim()) {
        if (hooks && hooks.showToast) hooks.showToast('Write content before exporting');
        return;
      }
      const meta = getActiveTabMeta(activeSheetCtx);
      const courseTitle = activeSheetCtx.thread.title || 'course';
      const slugify = window.ThreadsDomain && window.ThreadsDomain.slugify
        ? window.ThreadsDomain.slugify
        : (s) => String(s || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'note';
      const blob = new Blob([activeSheetMd], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slugify(courseTitle)}-${slugify(meta.label)}.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (hooks && hooks.showToast) hooks.showToast('✓ Exported Markdown file');
    };
    const copyActiveTabMarkdown = async () => {
      if (!activeSheetMd.trim()) {
        if (hooks && hooks.showToast) hooks.showToast('Nothing to copy yet');
        return;
      }
      try {
        await navigator.clipboard.writeText(activeSheetMd);
        if (hooks && hooks.showToast) hooks.showToast('✓ Copied tab Markdown');
      } catch {
        if (hooks && hooks.showToast) hooks.showToast('Could not access clipboard');
      }
    };
    const mobileMoreBtn = document.getElementById('study-sheet-mobile-more-btn');
    const mobileMenu = document.getElementById('study-sheet-mobile-menu');
    if (mobileMenu) {
      const populateMobileMenu = () => {
        if (!activeSheetCtx) return;
        if (activeSheetCtx.activeTabId === 'highlights') {
          activeSheetMd = getHighlightsNodeText(activeSheetCtx);
        } else {
          flushSheetSave({ rerender: true });
        }
        mobileMenu.replaceChildren();
        const meta = getActiveTabMeta(activeSheetCtx);
        const badgeText = document.getElementById('study-cluster-badge')?.textContent?.trim() || '';
        const statsText = document.getElementById('study-sheet-stats')?.textContent?.trim() || '';
        const metaRow = document.createElement('div');
        metaRow.className = 'study-sheet-mobile-menu-meta';
        metaRow.textContent = [badgeText, statsText].filter(Boolean).join(' · ');
        if (metaRow.textContent) mobileMenu.appendChild(metaRow);

        const addMobileItem = (label, fn, threadId = '') => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'dropdown-item';
          if (threadId) btn.dataset.threadId = threadId;
          btn.setAttribute('role', 'menuitem');
          btn.textContent = label;
          btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (mobileMenu.hidePopover) {
              try { mobileMenu.hidePopover(); } catch { /* ignore */ }
            }
            fn();
          });
          mobileMenu.appendChild(btn);
        };

        if (activeSheetCtx.activeTabId === 'cheatsheet') {
          addMobileItem('+ Import highlights & notes', () => {
            document.getElementById('study-sheet-import-btn')?.click();
          });
        }
        addMobileItem('🔍 Search notes & highlights', () => {
          sheetSearchOpen = !sheetSearchOpen;
          if (!sheetSearchOpen) sheetSearchQuery = '';
          renderNotebookTabs();
          if (sheetSearchOpen) {
            requestAnimationFrame(() => {
              document.getElementById('study-sheet-search-input')?.focus();
            });
          }
        });
        addMobileItem('⬇ Download .md', downloadActiveTabMarkdown);
        addMobileItem('📋 Copy Markdown', copyActiveTabMarkdown);
        addMobileItem('🖨 Export PDF', () => {
          document.getElementById('study-sheet-pdf-btn')?.click();
        });
        if (hooks && typeof hooks.listShareableThreads === 'function' && typeof hooks.shareMarkdownToThread === 'function') {
          const excludeId = activeSheetCtx.studyThread ? activeSheetCtx.studyThread.id : null;
          const targets = hooks.listShareableThreads(excludeId);
          if (Array.isArray(targets) && targets.length > 0) {
            const sec = document.createElement('div');
            sec.className = 'study-sheet-share-section';
            sec.textContent = 'Share to thread';
            mobileMenu.appendChild(sec);
            for (const target of targets.slice(0, 8)) {
              addMobileItem(`↗ ${target.title}`, async () => {
                if (!activeSheetMd.trim()) {
                  if (hooks && hooks.showToast) hooks.showToast('Write content before sharing');
                  return;
                }
                const res = await hooks.shareMarkdownToThread(target.id, activeSheetMd, meta.label);
                if (res && res.ok) {
                  if (hooks && hooks.showToast) hooks.showToast(`✓ Shared "${meta.label}" to ${res.title}`);
                } else if (hooks && hooks.showToast) {
                  hooks.showToast((res && res.error) || 'Could not share tab');
                }
              }, target.id);
            }
          }
        }
      };
      mobileMenu.addEventListener('beforetoggle', (ev) => {
        if (ev.newState !== 'open') return;
        populateMobileMenu();
        requestAnimationFrame(() => {
          const btnRect = mobileMoreBtn ? mobileMoreBtn.getBoundingClientRect() : null;
          const menuW = mobileMenu.offsetWidth || 220;
          const menuH = mobileMenu.offsetHeight || 220;
          const left = btnRect
            ? Math.max(8, Math.min(window.innerWidth - menuW - 8, Math.round(btnRect.right - menuW)))
            : 8;
          let top = btnRect ? Math.round(btnRect.bottom + 6) : 80;
          if (top + menuH > window.innerHeight - 8 && btnRect) {
            top = Math.max(8, Math.round(btnRect.top - menuH - 6));
          }
          mobileMenu.style.position = 'fixed';
          mobileMenu.style.margin = '0';
          mobileMenu.style.left = `${left}px`;
          mobileMenu.style.top = `${top}px`;
        });
      });
    }
    if (shareBtn && shareMenu) {
      shareBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (!activeSheetCtx) return;
        const willOpen = shareMenu.hidden;
        if (!willOpen) {
          closeShareMenu();
          return;
        }
        if (activeSheetCtx.activeTabId === 'highlights') {
          activeSheetMd = getHighlightsNodeText(activeSheetCtx);
        } else {
          flushSheetSave({ rerender: true });
        }
        shareMenu.replaceChildren();
        const meta = getActiveTabMeta(activeSheetCtx);

        const dlBtn = document.createElement('button');
        dlBtn.id = 'study-sheet-download-md-btn';
        dlBtn.type = 'button';
        dlBtn.className = 'study-sheet-share-item';
        dlBtn.setAttribute('role', 'menuitem');
        dlBtn.textContent = '⬇ Download .md';
        dlBtn.addEventListener('click', () => {
          closeShareMenu();
          downloadActiveTabMarkdown();
        });
        shareMenu.appendChild(dlBtn);

        const copyBtn = document.createElement('button');
        copyBtn.id = 'study-sheet-copy-md-btn';
        copyBtn.type = 'button';
        copyBtn.className = 'study-sheet-share-item';
        copyBtn.setAttribute('role', 'menuitem');
        copyBtn.textContent = '📋 Copy Markdown';
        copyBtn.addEventListener('click', async () => {
          closeShareMenu();
          await copyActiveTabMarkdown();
        });
        shareMenu.appendChild(copyBtn);

        if (hooks && typeof hooks.listShareableThreads === 'function' && typeof hooks.shareMarkdownToThread === 'function') {
          const excludeId = activeSheetCtx.studyThread ? activeSheetCtx.studyThread.id : null;
          const targets = hooks.listShareableThreads(excludeId);
          if (Array.isArray(targets) && targets.length > 0) {
            const sec = document.createElement('div');
            sec.className = 'study-sheet-share-section';
            sec.textContent = 'Share to thread';
            shareMenu.appendChild(sec);
            for (const target of targets.slice(0, 12)) {
              const tBtn = document.createElement('button');
              tBtn.type = 'button';
              tBtn.className = 'study-sheet-share-item study-sheet-share-thread-btn';
              tBtn.dataset.threadId = target.id;
              tBtn.setAttribute('role', 'menuitem');
              tBtn.textContent = `↗ ${target.title}`;
              tBtn.addEventListener('click', async () => {
                closeShareMenu();
                if (!activeSheetMd.trim()) {
                  if (hooks && hooks.showToast) hooks.showToast('Write content before sharing');
                  return;
                }
                const res = await hooks.shareMarkdownToThread(target.id, activeSheetMd, meta.label);
                if (res && res.ok) {
                  if (hooks && hooks.showToast) hooks.showToast(`✓ Shared "${meta.label}" to ${res.title}`);
                } else if (hooks && hooks.showToast) {
                  hooks.showToast((res && res.error) || 'Could not share tab');
                }
              });
              shareMenu.appendChild(tBtn);
            }
          }
        }
        shareMenu.hidden = false;
        shareBtn.setAttribute('aria-expanded', 'true');
      });
    }
    if (sheetEditor) {
      sheetEditor.addEventListener('input', () => {
        activeSheetMd = sheetEditor.value;
        updateSheetStats(activeSheetMd);
        refreshActiveTabOutline(activeSheetMd);
        scheduleLivePreview();
        if (!activeSheetCtx) return;
        const ctxSnap = activeSheetCtx;
        if (sheetSaveTimer) clearTimeout(sheetSaveTimer);
        sheetSaveTimer = setTimeout(() => {
          sheetSaveTimer = null;
          if (activeSheetCtx !== ctxSnap) return;
          saveActiveSheet(activeSheetMd, { rerender: false });
        }, 350);
      });
      if (window.ThreadsMdEditor && window.ThreadsMdEditor.attach) {
        const sheetWorkspace = sheetDialog ? sheetDialog.querySelector('.study-sheet-workspace') : null;
        sheetEditorCtrl = window.ThreadsMdEditor.attach({
          textarea: sheetEditor,
          menuEl: slashMenuEl,
          isVerifiable: () => false,
          createId: hooks && hooks.createId,
          showToast: hooks && hooks.showToast,
          pasteToastText: '✓ Image pasted into My Notebook',
          insertToastText: '✓ Inserted into My Notebook',
          inlineBarHost: sheetDialog,
          inlineBarBefore: sheetWorkspace,
          inlineBarClass: 'inline-media-bar is-study-sheet-bar',
          inlineBarImagesOnly: true,
          canShowInlineBar: () => {
            if (!activeSheetCtx || activeSheetCtx.activeTabId === 'highlights') return false;
            if (isWideForSideBySide()) {
              const panesEl = document.querySelector('#study-sheet-modal .study-sheet-panes');
              return !(panesEl && panesEl.classList.contains('is-editor-collapsed'));
            }
            return !activeSheetPreview;
          },
          resolveInlineMedia: async (mediaId) => {
            if (!window.ThreadsStorage || !window.ThreadsStorage.getMediaBlob) return null;
            const blob = await window.ThreadsStorage.getMediaBlob(mediaId).catch(() => null);
            if (!blob || !(blob.type || '').startsWith('image/')) return null;
            return { id: mediaId, name: 'Image', mime: blob.type || 'image/png', kind: 'image', inline: true };
          },
          onMarkupSaved: async () => {
            if (isWideForSideBySide() || activeSheetPreview) renderPreviewContent(document.getElementById('study-sheet-preview'));
          },
          onMediaInserted: ({ text }) => {
            activeSheetMd = text;
            updateSheetStats(activeSheetMd);
            refreshActiveTabOutline(activeSheetMd);
            scheduleLivePreview();
            saveActiveSheet(activeSheetMd, { rerender: false });
          },
        });
      }
    }
    if (sheetMode) {
      sheetMode.addEventListener('click', () => {
        if (activeSheetCtx && activeSheetCtx.activeTabId === 'highlights') {
          highlightsRawView = !highlightsRawView;
          renderSheetView();
          return;
        }
        flushSheetSave({ rerender: true });
        activeSheetPreview = !activeSheetPreview;
        saveModalPrefs({ previewOn: activeSheetPreview });
        renderSheetView();
      });
    }
    if (sheetImport) {
      sheetImport.addEventListener('click', () => {
        if (!activeSheetCtx || activeSheetCtx.activeTabId !== 'cheatsheet' || !activeSheetCtx.thread) return;
        if (!window.ThreadsDomain || !window.ThreadsDomain.buildStudySheetMarkdown) return;
        const th = activeSheetCtx.thread;
        const nbKey = getNotebookKey(th);
        const wsThreads = getWorkspaceThreads(th);
        const annMap = getAnnotationsMap();
        const wsSheet = annMap[nbKey] && annMap[nbKey].__sheet__ ? annMap[nbKey].__sheet__ : null;
        const sections = [];
        for (const wth of wsThreads) {
          if (!wth || !wth.id) continue;
          const st = getThreadStudyStats(wth.id);
          if (st.annotated === 0) continue;
          const msgs = getDisplayMessages(wth);
          const tMap = annMap[wth.id] || {};
          const combined = wsSheet ? { ...tMap, __sheet__: wsSheet } : tMap;
          sections.push(window.ThreadsDomain.buildStudySheetMarkdown(wth.title || 'Thread', msgs, combined));
        }
        if (sections.length === 0) {
          if (hooks && hooks.showToast) hooks.showToast('Highlight text or add slide notes first to import them');
          return;
        }
        const compiled = sections.join('\n\n---\n\n');
        activeSheetMd = activeSheetMd.trim()
          ? `${activeSheetMd.trimEnd()}\n\n---\n\n${compiled}`
          : compiled;
        if (sheetEditor) sheetEditor.value = activeSheetMd;
        const cur = getNotebookData(nbKey);
        saveNotebookData(nbKey, { sheet: activeSheetMd, tabs: cur.tabs });
        refreshActiveTabOutline(activeSheetMd);
        renderSheetView();
        if (hooks && hooks.showToast) hooks.showToast('✓ Imported highlights & notes');
      });
    }
    if (sheetPdf) {
      sheetPdf.addEventListener('click', () => {
        if (activeSheetCtx && activeSheetCtx.activeTabId === 'highlights') {
          activeSheetMd = getHighlightsNodeText(activeSheetCtx);
        } else {
          flushSheetSave({ rerender: true });
        }
        if (!activeSheetMd.trim()) {
          if (hooks && hooks.showToast) hooks.showToast('Write or import content before exporting PDF');
          return;
        }
        if (hooks && hooks.exportMarkdownAsPdf) {
          const meta = getActiveTabMeta(activeSheetCtx);
          hooks.exportMarkdownAsPdf({
            title: activeSheetTitle || `My Notebook — ${meta.label}`,
            subtitle: `My Notebook · ${meta.label}`,
            markdown: activeSheetMd,
          });
        }
      });
    }
  }

  function renderFlashcardView() {
    const modal = document.getElementById('study-flashcards-modal');
    const body = document.getElementById('study-fc-body');
    const prog = document.getElementById('study-fc-progress');
    if (!modal || !body || !fcState) return;
    body.replaceChildren();

    if (fcState.dueCards && fcState.dueCards.length > 0 && fcState.dueCards.length < fcState.allCards.length) {
      const modeRow = document.createElement('div');
      modeRow.className = 'study-fc-mode-row';
      const dueBtn = document.createElement('button');
      dueBtn.type = 'button';
      dueBtn.className = `study-hl-filter-chip${fcState.dueOnly ? ' is-active' : ''}`;
      dueBtn.textContent = `Due (${fcState.dueCards.length})`;
      dueBtn.addEventListener('click', () => {
        fcState.dueOnly = true;
        fcState.cards = fcState.dueCards;
        fcState.idx = 0;
        fcState.flipped = false;
        renderFlashcardView();
      });
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = `study-hl-filter-chip${!fcState.dueOnly ? ' is-active' : ''}`;
      allBtn.textContent = `All (${fcState.allCards.length})`;
      allBtn.addEventListener('click', () => {
        fcState.dueOnly = false;
        fcState.cards = fcState.allCards;
        fcState.idx = 0;
        fcState.flipped = false;
        renderFlashcardView();
      });
      modeRow.append(dueBtn, allBtn);
      body.appendChild(modeRow);
    }

    if (fcState.idx >= fcState.cards.length) {
      if (prog) prog.textContent = 'Session complete';
      const done = document.createElement('div');
      done.className = 'flashcard-done';
      const strong = document.createElement('strong');
      strong.textContent = 'Nice work! Drill complete.';
      const p = document.createElement('p');
      p.textContent = `${fcState.masteredCount} Got it · ${fcState.reviewCount} marked Again`;
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'btn btn-primary small-btn';
      again.textContent = fcState.dueOnly && fcState.allCards.length > fcState.cards.length ? 'Practice All Cards' : 'Practice Again';
      again.addEventListener('click', () => {
        fcState.dueOnly = false;
        fcState.cards = fcState.allCards;
        fcState.idx = 0;
        fcState.flipped = false;
        fcState.masteredCount = 0;
        fcState.reviewCount = 0;
        renderFlashcardView();
      });
      done.append(strong, p, again);
      body.appendChild(done);
      return;
    }

    const card = fcState.cards[fcState.idx];
    const boxTag = card.srsBox > 0 ? `Box ${card.srsBox}` : 'New';
    if (prog) prog.textContent = `${fcState.idx + 1} / ${fcState.cards.length} · ${boxTag} · ${card.slideTitle}`;

    const stage = document.createElement('button');
    stage.type = 'button';
    stage.className = `flashcard-box is-${card.color || 'yellow'}${fcState.flipped ? ' is-flipped' : ''}`;
    stage.setAttribute('aria-label', fcState.flipped ? 'Show front of card' : 'Flip card to see answer');
    const label = document.createElement('span');
    label.className = 'flashcard-side-label';
    label.textContent = fcState.flipped ? 'Answer / Your Note' : 'Prompt / Highlight (tap to flip)';
    const text = document.createElement('div');
    text.className = 'flashcard-text message-text';
    const content = fcState.flipped ? card.back : card.front;
    if (fcState.flipped && window.ThreadsUI && window.ThreadsUI.renderMarkdown) {
      window.ThreadsUI.renderMarkdown(text, content);
    } else {
      text.textContent = content;
    }
    stage.append(label, text);
    stage.addEventListener('click', () => {
      fcState.flipped = !fcState.flipped;
      renderFlashcardView();
    });
    body.appendChild(stage);

    const actions = document.createElement('div');
    actions.className = 'flashcard-actions';

    const flipBtn = document.createElement('button');
    flipBtn.type = 'button';
    flipBtn.className = 'btn btn-secondary small-btn';
    flipBtn.textContent = fcState.flipped ? 'Show Front' : 'Flip';
    flipBtn.addEventListener('click', () => {
      fcState.flipped = !fcState.flipped;
      renderFlashcardView();
    });

    const recordSrs = (rating) => {
      if (!window.ThreadsDomain || !window.ThreadsDomain.computeNextSrsState) return;
      const nbKey = getNotebookKey(fcState.thread);
      const cur = getNotebookData(nbKey);
      const nextEntry = window.ThreadsDomain.computeNextSrsState(cur.srs[card.id], rating);
      saveNotebookData(nbKey, { sheet: cur.sheet, tabs: cur.tabs, srs: { ...cur.srs, [card.id]: nextEntry } });
    };

    const revBtn = document.createElement('button');
    revBtn.type = 'button';
    revBtn.className = 'btn btn-ghost small-btn study-fc-review-btn';
    revBtn.textContent = '🔖 Again (10m)';
    revBtn.addEventListener('click', () => {
      fcState.reviewCount += 1;
      recordSrs('again');
      mutateEntry(card.threadId || fcState.thread.id, card.messageId, (d) => { d.status = 'review'; }, { rerender: true });
      fcState.idx += 1;
      fcState.flipped = false;
      renderFlashcardView();
    });

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'btn btn-primary small-btn study-fc-ok-btn';
    okBtn.textContent = `✓ Got it (${card.srsNextGoodDays || 1}d)`;
    okBtn.addEventListener('click', () => {
      fcState.masteredCount += 1;
      recordSrs('good');
      mutateEntry(card.threadId || fcState.thread.id, card.messageId, (d) => { d.status = 'mastered'; }, { rerender: true });
      fcState.idx += 1;
      fcState.flipped = false;
      renderFlashcardView();
    });

    actions.append(flipBtn, revBtn, okBtn);
    body.appendChild(actions);
  }

  function openFlashcardsModal(thread) {
    ensureModalsBound();
    const modal = document.getElementById('study-flashcards-modal');
    if (!modal || !thread || !window.ThreadsDomain || !window.ThreadsDomain.buildStudyFlashcards) return;
    const rawCards = [];
    for (const th of getWorkspaceThreads(thread)) {
      const tMap = getAnnotationsMap()[th.id] || {};
      for (const c of window.ThreadsDomain.buildStudyFlashcards(getDisplayMessages(th), tMap)) {
        rawCards.push({ ...c, threadId: th.id });
      }
    }
    if (rawCards.length === 0) {
      if (hooks && hooks.showToast) hooks.showToast('Highlight text or add a note first to generate flashcards');
      return;
    }
    const srsInfo = window.ThreadsDomain.orderStudyFlashcardsBySrs
      ? window.ThreadsDomain.orderStudyFlashcardsBySrs(rawCards, getNotebookData(getNotebookKey(thread)).srs)
      : { ordered: rawCards, dueCards: rawCards, dueCount: rawCards.length };
    const useDue = srsInfo.dueCount > 0;
    fcState = {
      thread,
      allCards: srsInfo.ordered,
      dueCards: srsInfo.dueCards,
      dueOnly: useDue,
      cards: useDue ? srsInfo.dueCards : srsInfo.ordered,
      idx: 0,
      flipped: false,
      masteredCount: 0,
      reviewCount: 0,
    };
    renderFlashcardView();
    window.ThreadsUI.openDialog(modal);
  }

  function renderStudyClusterBadge(wsId) {
    const badge = document.getElementById('study-cluster-badge');
    if (!badge) return;
    const cleanWs = wsId || 'personal';
    const ws = hooks && hooks.getWorkspaceById ? hooks.getWorkspaceById(cleanWs) : null;
    const icon = (ws && ws.icon) || '🏠';
    const name = (ws && ws.name) || 'Personal';
    badge.textContent = `${icon} ${name}`;
    badge.title = `Cluster: ${name}`;
    badge.setAttribute('aria-label', `Cluster: ${name}`);
  }

  function showFloatingNotebook(thread, { slideMsgId = null, tabId = 'cheatsheet', focusEnd = false, studyThreadId = null } = {}) {
    ensureModalsBound();
    flushSheetSave({ rerender: false });
    const modal = document.getElementById('study-sheet-modal');
    const titleEl = document.getElementById('study-sheet-title');
    if (!modal) return;
    let studyThread = null;
    if (studyThreadId && hooks && hooks.getStudyThreads) {
      studyThread = hooks.getStudyThreads().find((t) => t && t.id === studyThreadId) || null;
    }
    if (!studyThread) {
      if (thread && thread.isStudyThread) {
        studyThread = thread;
      } else if (hooks && hooks.ensureStudyThreadForWorkspace) {
        const fallbackWsId = thread ? getWorkspaceIdFor(thread) : 'personal';
        studyThread = hooks.ensureStudyThreadForWorkspace(fallbackWsId, getActiveWorkspaceLabel(fallbackWsId));
      }
    }
    const contextThread = (thread && (!studyThread || getWorkspaceIdFor(thread) === getWorkspaceIdFor(studyThread)))
      ? thread
      : (studyThread || thread);
    if (!contextThread) return;
    const resolvedSlideId = slideMsgId || (contextThread === thread ? (activeMessageId || (resolveActiveMessage(contextThread)?.id || null)) : null);
    const wsId = getWorkspaceIdFor(contextThread);
    const wsLabel = getActiveWorkspaceLabel(contextThread);
    activeSheetCtx = {
      thread: contextThread,
      studyThread,
      slideMsgId: resolvedSlideId,
      activeTabId: tabId,
    };
    highlightsRawView = false;
    syncHighlightsNodeForWorkspace(contextThread, studyThread);
    const meta = getActiveTabMeta(activeSheetCtx);
    activeSheetCtx.activeTabId = meta.id;
    const stLabel = (studyThread && studyThread.title) || wsLabel || 'Notes';
    saveLastTab(getNotebookKey(contextThread), meta.id);
    activeSheetTitle = `${wsLabel || stLabel} — Study Thread · ${meta.label}`;
    activeSheetMd = meta.md;
    activeSheetPreview = Boolean(loadModalPrefs().previewOn);
    if (titleEl) titleEl.textContent = 'Study Thread';
    renderStudyClusterBadge(wsId);
    syncCheatsheetBar(meta.id === 'cheatsheet');
    const editor = document.getElementById('study-sheet-editor');
    if (editor) editor.placeholder = meta.placeholder;
    renderNotebookTabs();
    modal.hidden = false;
    const dialog = modal.querySelector('.study-sheet-modal');
    applySavedModalGeometry(dialog);
    applySavedTabsWidth(dialog ? dialog.querySelector('.study-sheet-workspace') : null);
    applySavedSplitRatio(dialog ? dialog.querySelector('.study-sheet-panes') : null);
    renderSheetView();
    if (hooks && hooks.onStudyBarChanged) hooks.onStudyBarChanged();
    const panesEl = dialog ? dialog.querySelector('.study-sheet-panes') : null;
    if (editor && !editor.hidden && meta.id !== 'highlights' && !(panesEl && panesEl.classList.contains('is-editor-collapsed')) && (!isMobileViewport() || focusEnd)) {
      requestAnimationFrame(() => {
        editor.focus();
        if (focusEnd) {
          editor.setSelectionRange(editor.value.length, editor.value.length);
        }
      });
    }
  }

  function openStudySheetModal(thread, { studyThreadId = null } = {}) {
    let studyThread = null;
    if (studyThreadId && hooks && hooks.getStudyThreads) {
      studyThread = hooks.getStudyThreads().find((t) => t && t.id === studyThreadId) || null;
    } else if (thread && thread.isStudyThread) {
      studyThread = thread;
    } else if (hooks && hooks.ensureStudyThreadForWorkspace) {
      const wsId = thread ? getWorkspaceIdFor(thread) : 'personal';
      studyThread = hooks.ensureStudyThreadForWorkspace(wsId, getActiveWorkspaceLabel(wsId));
    }
    const contextThread = (thread && (!studyThread || getWorkspaceIdFor(thread) === getWorkspaceIdFor(studyThread)))
      ? thread
      : (studyThread || thread);
    if (!contextThread) return;
    const prefs = loadModalPrefs();
    const remembered = prefs.lastTabs && prefs.lastTabs[getNotebookKey(contextThread)];
    showFloatingNotebook(contextThread, { tabId: remembered || 'cheatsheet', studyThreadId: studyThread ? studyThread.id : studyThreadId });
  }

  function openNotebookModal(thread, messageId, { focusEnd = false } = {}) {
    if (!thread || !messageId) return;
    showFloatingNotebook(thread, { slideMsgId: messageId, tabId: 'cheatsheet', focusEnd });
  }

  function closeFlashcardsModal() {
    const fcModal = document.getElementById('study-flashcards-modal');
    if (fcModal) window.ThreadsUI.closeDialog(fcModal);
    fcState = null;
  }

  function closeModals() {
    flushSheetSave({ rerender: true });
    closeShareMenu();
    if (sheetEditorCtrl) {
      sheetEditorCtrl.closeSlash();
      if (sheetEditorCtrl.cancelAudioMemo) sheetEditorCtrl.cancelAudioMemo();
    }
    if (livePreviewTimer) { clearTimeout(livePreviewTimer); livePreviewTimer = null; }
    if (geometrySaveTimer) { clearTimeout(geometrySaveTimer); geometrySaveTimer = null; }
    const sheetModal = document.getElementById('study-sheet-modal');
    const dialog = sheetModal ? sheetModal.querySelector('.study-sheet-modal') : null;
    if (sheetModal && !sheetModal.hidden) saveModalGeometry(dialog);
    closeFlashcardsModal();
    if (sheetModal) sheetModal.hidden = true;
    const closedWsId = activeSheetCtx && activeSheetCtx.thread ? getWorkspaceIdFor(activeSheetCtx.thread) : null;
    editingHlId = null;
    editingColorLabels = false;
    sheetSearchOpen = false;
    sheetSearchQuery = '';
    activeSheetCtx = null;
    if (hooks && hooks.onStudyBarChanged) hooks.onStudyBarChanged();
    if (closedWsId && hooks && hooks.onStudyModalClosed) hooks.onStudyModalClosed(closedWsId);
  }

  function getOpenStudyThreadId() {
    const sheetModal = document.getElementById('study-sheet-modal');
    return (activeSheetCtx && activeSheetCtx.studyThread && sheetModal && !sheetModal.hidden)
      ? activeSheetCtx.studyThread.id
      : null;
  }

  function isModalOpen() {
    const fcModal = document.getElementById('study-flashcards-modal');
    const sheetModal = document.getElementById('study-sheet-modal');
    return Boolean((fcModal && window.ThreadsUI.isDialogOpen(fcModal)) || (sheetModal && !sheetModal.hidden));
  }

  function appendMetaIndicator(bubble, thread, messageId, entry) {
    const metaEl = bubble.querySelector('.message-meta');
    if (!metaEl) return;
    const prev = metaEl.querySelector('.msg-study-meta-btn');
    if (prev) prev.remove();
    if (!hasContent(entry)) return;
    const icons = [];
    if (entry.status === 'review') icons.push('🔖');
    else if (entry.status === 'mastered') icons.push('✓');
    if (entry.note && entry.note.trim()) icons.push('📝');
    if (Array.isArray(entry.highlights) && entry.highlights.length > 0) icons.push('🖍');
    if (icons.length === 0) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `msg-study-meta-btn${entry.status ? ` is-${entry.status}` : ''}`;
    btn.title = 'Open My Notebook Highlights';
    btn.setAttribute('aria-label', 'Open My Notebook');
    btn.textContent = icons.join('');
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openSidebarForMessage(thread.id, messageId);
    });
    metaEl.insertBefore(btn, metaEl.firstChild);
  }

  function decorateThreadMessages(messagesListEl, thread) {
    if (!messagesListEl || !thread) return;
    const rows = messagesListEl.querySelectorAll('.message-row[data-message-id]');
    for (const row of rows) {
      const messageId = row.dataset.messageId;
      if (!messageId) continue;
      const bubble = row.querySelector('.message-bubble');
      if (!bubble || bubble.querySelector('.view-once-pill')) continue;

      const entry = getEntry(thread.id, messageId);
      if (entry && Array.isArray(entry.highlights) && entry.highlights.length > 0) {
        const textEl = bubble.querySelector('.message-text');
        if (textEl) applyHighlightsToTextEl(textEl, thread.id, messageId, entry.highlights);
      }
      appendMetaIndicator(bubble, thread, messageId, entry);
    }
  }

  function decorateSplitCard(cardEl, thread, msg) {
    if (!cardEl || !thread || !msg || !msg.id) return;
    const entry = getEntry(thread.id, msg.id);
    const textEl = cardEl.classList.contains('message-text') ? cardEl : cardEl.querySelector('.message-text');
    if (textEl && entry && Array.isArray(entry.highlights) && entry.highlights.length > 0) {
      applyHighlightsToTextEl(textEl, thread.id, msg.id, entry.highlights);
    }
    if (!activeMessageId) activeMessageId = msg.id;
  }

  function handleSelectionChange() {
    if (selectionTimer) {
      clearTimeout(selectionTimer);
      selectionTimer = null;
    }
    if (!hooks) return;
    const thread = hooks.getActiveThread ? hooks.getActiveThread() : null;
    if (!thread) return;
    const sel = window.getSelection ? window.getSelection() : null;
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    const endEl = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
    if (!startEl || !endEl) return;
    if (startEl.closest(EXCLUDED_SELECTOR) || endEl.closest(EXCLUDED_SELECTOR)) return;

    const textEl = startEl.closest('.message-text');
    if (!textEl || textEl !== endEl.closest('.message-text')) return;
    if (textEl.closest('.study-note-panel')) return;
    const host = textEl.closest('.message-row[data-message-id], .docs-page-card[data-message-id]');
    if (!host || !host.dataset.messageId) return;
    const messagesList = document.getElementById('messages-list');
    const splitPane = document.getElementById('split-editor-pane');
    const inChat = Boolean(messagesList && messagesList.contains(host));
    const inSplit = Boolean(splitPane && splitPane.contains(host));
    if (!inChat && !inSplit) return;

    const { offsets, flatText } = collectEligibleTextNodes(textEl);
    const startIdx = resolveRangeOffset(offsets, range.startContainer, range.startOffset);
    const endIdx = resolveRangeOffset(offsets, range.endContainer, range.endOffset);
    if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return;

    const exact = flatText.slice(startIdx, endIdx).trim();
    if (exact.length < 2 || exact.length > 400) return;
    const leadingTrim = flatText.slice(startIdx, endIdx).indexOf(exact);
    const trimmedStart = startIdx + Math.max(0, leadingTrim);
    const occurrence = countOccurrencesBefore(flatText, exact, trimmedStart);

    const rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return;

    activeMark = null;
    activeScrollContainer = inSplit ? splitPane : document.getElementById('messages-container');
    activeSelection = {
      threadId: thread.id,
      messageId: host.dataset.messageId,
      quote: exact,
      occurrence,
    };
    ensureToolbar();
    if (noteBtnEl) noteBtnEl.hidden = false;
    if (removeBtnEl) removeBtnEl.hidden = true;
    positionToolbar(rect);
  }

  function init(nextHooks) {
    hooks = nextHooks || {};
    ensureToolbar();
    if (bound) return;
    bound = true;

    const messagesList = document.getElementById('messages-list');
    const messagesContainer = document.getElementById('messages-container');
    const splitPane = document.getElementById('split-editor-pane');
    const bindSelectionSource = (el) => {
      if (!el) return;
      el.addEventListener('mouseup', () => setTimeout(handleSelectionChange, 0));
      el.addEventListener('touchend', () => setTimeout(handleSelectionChange, 120));
    };
    const bindScrollClose = (sc) => {
      if (!sc) return;
      sc.addEventListener(
        'scroll',
        () => {
          if (!isToolbarOpen()) return;
          if (activeScrollContainer && activeScrollContainer !== sc) return;
          if (Date.now() - openedAt <= 200) return;
          if (Math.abs(sc.scrollTop - openedScrollTop) <= 24) return;
          hideToolbar();
        },
        { passive: true }
      );
    };
    bindSelectionSource(messagesList);
    bindSelectionSource(splitPane);
    document.addEventListener('selectionchange', () => {
      if (selectionTimer) clearTimeout(selectionTimer);
      selectionTimer = setTimeout(() => {
        selectionTimer = null;
        const sel = window.getSelection ? window.getSelection() : null;
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
          if (isToolbarOpen() && !activeMark) hideToolbar();
          return;
        }
        handleSelectionChange();
      }, 160);
    });
    bindScrollClose(messagesContainer);
    bindScrollClose(splitPane);
    document.addEventListener('pointerdown', (ev) => {
      if (!isToolbarOpen()) return;
      if (toolbarEl && toolbarEl.contains(ev.target)) return;
      if (ev.target && ev.target.closest && ev.target.closest('mark.study-hl')) return;
      hideToolbar();
    });
  }

  function refreshClusterBadge() {
    if (activeSheetCtx && activeSheetCtx.thread) {
      renderStudyClusterBadge(getWorkspaceIdFor(activeSheetCtx.thread));
    }
  }

  window.ThreadsStudyLayer = {
    init,
    decorateThreadMessages,
    decorateSplitCard,
    setActiveMessageId,
    toggleNotebook,
    getOpenStudyThreadId,
    refreshClusterBadge,
    openStudySheetModal,
    openNotebookModal,
    openSidebarForMessage,
    openNoteForMessage,
    resetForThreadSwitch,
    resetForWorkspaceSwitch,
    toggleStatus,
    addHighlight,
    removeHighlight,
    getThreadStudyStats,
    hideToolbar,
    isToolbarOpen,
    closeModals,
    isModalOpen,
  };
})();
