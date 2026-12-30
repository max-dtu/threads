(() => {
  'use strict';

  // Workspaces, Study Notebook / Highlights / SRS, and Workspace/Course Bundle Schema & Validation.
  // Extracted from core/domain.js. Strictly DOM-free (Logic-Purity Guardrail).
  const D = () => window.ThreadsDomain || {};
  const createId = (...a) => D().createId(...a);
  const normalizeFp = (...a) => D().normalizeFp(...a);
  const sanitizeAvatarColor = (...a) => D().sanitizeAvatarColor(...a);
  const sanitizeThreadAvatar = (...a) => D().sanitizeThreadAvatar(...a);
  const classifyMediaByNameOrMime = (...a) => D().classifyMediaByNameOrMime(...a);
  const isAiAgentRole = (...a) => D().isAiAgentRole(...a);
  const isThreadAllowedForScope = (...a) => D().isThreadAllowedForScope(...a);

  const DEFAULT_WORKSPACE_ID = 'personal';
  const DEFAULT_WORK_WORKSPACE_ID = 'work_school';
  const WORKSPACE_NOTEBOOK_PREFIX = 'ws_nb:';
  const WORKSPACE_PRESETS = [
    { kind: 'school', name: 'School', icon: '🎓' },
    { kind: 'work', name: 'Work', icon: '💼' },
    { kind: 'custom', name: 'Project', icon: '📁' },
  ];

  function sanitizeWorkspaceIcon(icon, kind) {
    const clean = typeof icon === 'string' ? icon.trim() : '';
    if (clean && clean.length <= 4) return clean;
    if (kind === 'personal') return '🏠';
    if (kind === 'school') return '🎓';
    if (kind === 'work') return '💼';
    return '📁';
  }

  function sanitizeWorkspaces(rawList) {
    const list = Array.isArray(rawList) ? rawList : [];
    const rawPersonal = list.find((w) => w && w.id === DEFAULT_WORKSPACE_ID);
    const personalName = (rawPersonal && typeof rawPersonal.name === 'string' && rawPersonal.name.trim().slice(0, 32)) || 'Personal';
    const personalStudyPlan = window.ThreadsCourseSchedule && window.ThreadsCourseSchedule.sanitizeStudentStudyPlan
      ? window.ThreadsCourseSchedule.sanitizeStudentStudyPlan(rawPersonal && rawPersonal.studyPlan)
      : null;
    const out = [
      {
        id: DEFAULT_WORKSPACE_ID,
        name: personalName,
        icon: sanitizeWorkspaceIcon(rawPersonal && rawPersonal.icon, 'personal'),
        kind: 'personal',
        createdAt: 0,
        ...(rawPersonal && rawPersonal.collapsed ? { collapsed: true } : {}),
        ...(personalStudyPlan ? { studyPlan: personalStudyPlan } : {}),
      },
    ];
    const seen = new Set([DEFAULT_WORKSPACE_ID]);
    for (const item of list) {
      if (out.length >= 20) break;
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' ? item.id.trim().slice(0, 40) : '';
      if (!id || seen.has(id)) continue;
      const name = typeof item.name === 'string' ? item.name.trim().slice(0, 32) : '';
      if (!name) continue;
      const kind = item.kind === 'school' || item.kind === 'work' ? item.kind : 'custom';
      const studyPlan = window.ThreadsCourseSchedule && window.ThreadsCourseSchedule.sanitizeStudentStudyPlan
        ? window.ThreadsCourseSchedule.sanitizeStudentStudyPlan(item.studyPlan)
        : null;
      seen.add(id);
      out.push({
        id,
        name,
        icon: sanitizeWorkspaceIcon(item.icon, kind),
        kind,
        createdAt: Number(item.createdAt) > 0 ? Number(item.createdAt) : 0,
        ...(item.collapsed ? { collapsed: true } : {}),
        ...(studyPlan ? { studyPlan } : {}),
      });
    }
    return out;
  }

  function ensureWorkspacesState(stateObj) {
    if (!stateObj || typeof stateObj !== 'object') {
      return { workspaces: sanitizeWorkspaces([]), activeWorkspaceId: DEFAULT_WORKSPACE_ID };
    }
    stateObj.workspaces = sanitizeWorkspaces(stateObj.workspaces);
    const activeId = typeof stateObj.activeWorkspaceId === 'string' ? stateObj.activeWorkspaceId : '';
    stateObj.activeWorkspaceId = stateObj.workspaces.some((w) => w.id === activeId)
      ? activeId
      : DEFAULT_WORKSPACE_ID;
    return { workspaces: stateObj.workspaces, activeWorkspaceId: stateObj.activeWorkspaceId };
  }

  function getThreadWorkspaceId(thread, workspaces) {
    if (!thread || typeof thread.workspaceId !== 'string') return DEFAULT_WORKSPACE_ID;
    const raw = thread.workspaceId.trim();
    if (!raw || raw === DEFAULT_WORKSPACE_ID) return DEFAULT_WORKSPACE_ID;
    if (Array.isArray(workspaces) && workspaces.length > 0) {
      return workspaces.some((w) => w && w.id === raw) ? raw : DEFAULT_WORKSPACE_ID;
    }
    return raw;
  }

  function getWorkspaceNotebookKey(workspaceId) {
    const clean = typeof workspaceId === 'string' && workspaceId.trim()
      ? workspaceId.trim().slice(0, 40)
      : DEFAULT_WORKSPACE_ID;
    return `${WORKSPACE_NOTEBOOK_PREFIX}${clean}`;
  }

  function migrateLegacyNotebooksToWorkspaces(stateObj) {
    if (!stateObj || typeof stateObj !== 'object') return false;
    ensureWorkspacesState(stateObj);
    const map = stateObj.studyAnnotations;
    if (!map || typeof map !== 'object' || Array.isArray(map)) return false;
    const threadById = new Map();
    for (const th of Array.isArray(stateObj.threads) ? stateObj.threads : []) {
      if (th && th.id) threadById.set(th.id, th);
    }
    let migrated = false;
    for (const key of Object.keys(map)) {
      if (!key || key.startsWith(WORKSPACE_NOTEBOOK_PREFIX)) continue;
      const entry = map[key];
      if (!entry || typeof entry !== 'object' || !entry.__sheet__ || typeof entry.__sheet__ !== 'object') continue;
      const legacy = entry.__sheet__;
      const wsId = getThreadWorkspaceId(threadById.get(key), stateObj.workspaces);
      const wsKey = getWorkspaceNotebookKey(wsId);
      if (!map[wsKey] || typeof map[wsKey] !== 'object') map[wsKey] = {};
      const prev = map[wsKey].__sheet__ && typeof map[wsKey].__sheet__ === 'object' ? map[wsKey].__sheet__ : {};
      const prevText = typeof prev.sheet === 'string' ? prev.sheet.trim() : '';
      const incText = typeof legacy.sheet === 'string' ? legacy.sheet.trim() : '';
      const mergedSheet = !prevText
        ? (typeof legacy.sheet === 'string' ? legacy.sheet : '')
        : !incText || prevText === incText || prevText.includes(incText)
          ? prev.sheet
          : `${prev.sheet.trimEnd()}\n\n---\n\n${incText}`.slice(0, 60000);
      const mergedPatch = mergeNotebookPatch(prev, {
        cheatsheet: mergedSheet,
        tabs: Array.isArray(legacy.tabs) ? legacy.tabs : [],
        colorLabels: legacy.colorLabels,
      }, Math.max(Number(prev.updatedAt) || 0, Number(legacy.updatedAt) || 0, Date.now()));
      const mergedSrs = sanitizeStudySrs({ ...(prev.srs || {}), ...(legacy.srs || {}) });
      map[wsKey].__sheet__ = {
        ...mergedPatch,
        ...(Object.keys(mergedSrs).length > 0 ? { srs: mergedSrs } : {}),
      };
      delete entry.__sheet__;
      if (Object.keys(entry).length === 0) delete map[key];
      migrated = true;
    }
    return migrated;
  }

  function filterThreadsByWorkspace(threads, workspaceId, workspaces) {
    const targetId = typeof workspaceId === 'string' && workspaceId.trim() ? workspaceId.trim() : DEFAULT_WORKSPACE_ID;
    return (Array.isArray(threads) ? threads : []).filter(
      (t) => t && getThreadWorkspaceId(t, workspaces) === targetId
    );
  }

  const STUDY_HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink'];
  const STUDY_SRS_INTERVAL_DAYS = [1, 3, 7, 14];
  function isValidHighlightColor(c) {
    return c === 'note' || STUDY_HIGHLIGHT_COLORS.includes(c);
  }
  function sanitizeStudySrs(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    let count = 0;
    for (const [cardId, rec] of Object.entries(raw)) {
      if (!cardId || !rec || typeof rec !== 'object') continue;
      const cleanId = String(cardId).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 96);
      if (!cleanId) continue;
      const box = Math.max(1, Math.min(4, Math.floor(Number(rec.box) || 1)));
      const nextDue = Number.isFinite(Number(rec.nextDue)) && Number(rec.nextDue) >= 0 ? Math.floor(Number(rec.nextDue)) : 0;
      const reps = Math.max(0, Math.floor(Number(rec.reps) || 0));
      out[cleanId] = { box, nextDue, reps };
      count += 1;
      if (count >= 300) break;
    }
    return out;
  }
  function computeNextSrsState(prev, rating, now = Date.now()) {
    const prevReps = prev && Number.isFinite(Number(prev.reps)) ? Math.max(0, Math.floor(Number(prev.reps))) : 0;
    if (rating === 'again') {
      return { box: 1, nextDue: now + 10 * 60 * 1000, reps: prevReps + 1 };
    }
    const prevBox = prev && Number.isFinite(Number(prev.box)) ? Math.max(0, Math.min(4, Math.floor(Number(prev.box)))) : 0;
    const nextBox = Math.min(4, prevBox + 1);
    const days = STUDY_SRS_INTERVAL_DAYS[nextBox - 1];
    return { box: nextBox, nextDue: now + days * 86400000, reps: prevReps + 1 };
  }
  function orderStudyFlashcardsBySrs(cards, srsMap, now = Date.now()) {
    const list = Array.isArray(cards) ? cards : [];
    const srs = sanitizeStudySrs(srsMap);
    const dueReviewed = [];
    const dueNew = [];
    const upcoming = [];
    for (let i = 0; i < list.length; i += 1) {
      const card = list[i];
      const rec = card && card.id ? srs[card.id] : null;
      const box = rec ? rec.box : 0;
      const isDue = !rec || rec.nextDue <= now;
      const nextGoodDays = STUDY_SRS_INTERVAL_DAYS[Math.min(4, box + 1) - 1];
      const enriched = {
        ...card,
        srsBox: box,
        srsDue: isDue,
        srsNextDue: rec ? rec.nextDue : 0,
        srsNextGoodDays: nextGoodDays,
        _origIdx: i,
      };
      if (!rec) dueNew.push(enriched);
      else if (isDue) dueReviewed.push(enriched);
      else upcoming.push(enriched);
    }
    dueReviewed.sort((a, b) => (a.srsBox - b.srsBox) || (a.srsNextDue - b.srsNextDue) || (a._origIdx - b._origIdx));
    upcoming.sort((a, b) => (a.srsNextDue - b.srsNextDue) || (a._origIdx - b._origIdx));
    const dueCards = [...dueReviewed, ...dueNew].map(({ _origIdx, ...c }) => c);
    const futureCards = upcoming.map(({ _origIdx, ...c }) => c);
    return {
      ordered: [...dueCards, ...futureCards],
      dueCards,
      dueCount: dueCards.length,
      nextDueAt: futureCards.length > 0 ? futureCards[0].srsNextDue : 0,
    };
  }
  function searchStudyNotebook(messages, studyMap, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    const map = studyMap && typeof studyMap === 'object' ? studyMap : {};
    const sheetRec = map.__sheet__ && typeof map.__sheet__ === 'object' ? map.__sheet__ : {};
    const results = [];
    const pushHit = (hit) => {
      if (results.length < 30) results.push(hit);
    };
    const scanTab = (tabId, tabLabel, content) => {
      if (results.length >= 30) return;
      const lines = String(content || '').split('\n');
      let matched = false;
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (line.toLowerCase().includes(q)) {
          const clean = line.trim();
          pushHit({
            kind: 'tab',
            tabId,
            tabLabel,
            lineIndex: i,
            snippet: clean.length > 90 ? `${clean.slice(0, 90).trim()}…` : clean,
          });
          matched = true;
          if (results.length >= 30) return;
        }
      }
      if (!matched && tabLabel.toLowerCase().includes(q)) {
        pushHit({ kind: 'tab', tabId, tabLabel, lineIndex: 0, snippet: tabLabel });
      }
    };
    scanTab('cheatsheet', 'Cheatsheet', sheetRec.sheet || '');
    for (const tab of Array.isArray(sheetRec.tabs) ? sheetRec.tabs : []) {
      if (!tab || !tab.id) continue;
      scanTab(tab.id, tab.title || 'Note', tab.content || '');
      if (results.length >= 30) return results;
    }
    for (const msg of Array.isArray(messages) ? messages : []) {
      if (!msg || !msg.id) continue;
      const entry = map[msg.id];
      const hls = entry && Array.isArray(entry.highlights) ? entry.highlights : [];
      for (const h of hls) {
        if (!h || !h.id) continue;
        const quoteHit = String(h.quote || '').toLowerCase().includes(q);
        const noteHit = String(h.note || '').toLowerCase().includes(q);
        if (quoteHit || noteHit) {
          pushHit({
            kind: 'highlight',
            hlId: h.id,
            messageId: msg.id,
            color: isValidHighlightColor(h.color) ? h.color : 'yellow',
            snippet: String(h.quote || '').slice(0, 80),
            noteSnippet: h.note ? String(h.note).trim().slice(0, 80) : '',
          });
          if (results.length >= 30) return results;
        }
      }
    }
    return results;
  }
  const DEFAULT_STUDY_HIGHLIGHT_LABELS = {
    yellow: 'Key Idea',
    green: 'Definition',
    blue: 'Example',
    pink: 'Exam',
  };

  function sanitizeStudyHighlightLabels(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const color of STUDY_HIGHLIGHT_COLORS) {
      const val = typeof raw[color] === 'string'
        ? raw[color].replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 28)
        : '';
      if (val && val !== DEFAULT_STUDY_HIGHLIGHT_LABELS[color]) {
        out[color] = val;
      }
    }
    return out;
  }

  function resolveStudyHighlightLabels(raw) {
    const custom = sanitizeStudyHighlightLabels(raw);
    return {
      yellow: custom.yellow || DEFAULT_STUDY_HIGHLIGHT_LABELS.yellow,
      green: custom.green || DEFAULT_STUDY_HIGHLIGHT_LABELS.green,
      blue: custom.blue || DEFAULT_STUDY_HIGHLIGHT_LABELS.blue,
      pink: custom.pink || DEFAULT_STUDY_HIGHLIGHT_LABELS.pink,
    };
  }

  function sanitizeStudyAnnotations(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [threadId, threadMap] of Object.entries(raw)) {
      if (!threadId || !threadMap || typeof threadMap !== 'object' || Array.isArray(threadMap)) continue;
      const cleanThread = {};
      for (const [msgId, entry] of Object.entries(threadMap)) {
        if (!msgId || !entry || typeof entry !== 'object') continue;
        if (msgId === '__sheet__') {
          const sheet = typeof entry.sheet === 'string' ? entry.sheet.slice(0, 60000) : '';
          const rawTabs = Array.isArray(entry.tabs) ? entry.tabs : [];
          const tabs = [];
          const seenIds = new Set(['cheatsheet', 'slide', 'highlights']);
          for (const t of rawTabs) {
            if (!t || typeof t !== 'object') continue;
            const id = String(t.id || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
            if (!id || seenIds.has(id)) continue;
            seenIds.add(id);
            const title = String(t.title || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40) || `Note ${tabs.length + 1}`;
            const content = typeof t.content === 'string' ? t.content.slice(0, 60000) : '';
            tabs.push({ id, title, content, updatedAt: Number(t.updatedAt) || 0 });
            if (tabs.length >= 24) break;
          }
          const colorLabels = sanitizeStudyHighlightLabels(entry.colorLabels);
          const hasLabels = Object.keys(colorLabels).length > 0;
          const srs = sanitizeStudySrs(entry.srs);
          const hasSrs = Object.keys(srs).length > 0;
          if (sheet.trim().length > 0 || tabs.length > 0 || hasLabels || hasSrs) {
            cleanThread.__sheet__ = {
              sheet,
              ...(tabs.length > 0 ? { tabs } : {}),
              ...(hasLabels ? { colorLabels } : {}),
              ...(hasSrs ? { srs } : {}),
              updatedAt: Number(entry.updatedAt) || 0,
            };
          }
          continue;
        }
        const rawHls = Array.isArray(entry.highlights) ? entry.highlights : [];
        const highlights = [];
        for (const h of rawHls) {
          if (!h || typeof h !== 'object') continue;
          const quote = String(h.quote || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 400);
          if (!quote) continue;
          const id = String(h.id || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40) || `hl-${highlights.length}`;
          const color = isValidHighlightColor(h.color) ? h.color : 'yellow';
          const occurrence = Math.max(0, Math.floor(Number(h.occurrence) || 0));
          const hNote = typeof h.note === 'string' ? h.note.slice(0, 2000) : '';
          highlights.push({
            id,
            quote,
            occurrence,
            color,
            ...(hNote.trim() ? { note: hNote } : {}),
            createdAt: Number(h.createdAt) || 0,
          });
          if (highlights.length >= 60) break;
        }
        const note = typeof entry.note === 'string' ? entry.note.slice(0, 40000) : '';
        const status = entry.status === 'review' || entry.status === 'mastered' ? entry.status : '';
        const cleanEntry = {
          highlights,
          note,
          status,
          updatedAt: Number(entry.updatedAt) || 0,
        };
        if (hasStudyAnnotation(cleanEntry)) {
          cleanThread[msgId] = cleanEntry;
        }
      }
      if (Object.keys(cleanThread).length > 0) {
        out[threadId] = cleanThread;
      }
    }
    return out;
  }

  function hasStudyAnnotation(entry) {
    return Boolean(
      entry &&
        ((Array.isArray(entry.highlights) && entry.highlights.length > 0) ||
          (typeof entry.note === 'string' && entry.note.trim().length > 0) ||
          entry.status === 'review' ||
          entry.status === 'mastered')
    );
  }

  function matchesStudyFilter(entry, filter) {
    if (!filter || filter === 'all') return true;
    if (filter === 'review') return Boolean(entry && entry.status === 'review');
    if (filter === 'mastered') return Boolean(entry && entry.status === 'mastered');
    if (filter === 'annotated') return hasStudyAnnotation(entry);
    return true;
  }

  function extractDocOutline(markdownText) {
    const lines = String(markdownText || '').split(/\r?\n/);
    const headings = [];
    let inFence = false;
    let fenceChar = '';
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
      if (fenceMatch) {
        const ch = fenceMatch[1][0];
        if (!inFence) {
          inFence = true;
          fenceChar = ch;
        } else if (ch === fenceChar) {
          inFence = false;
          fenceChar = '';
        }
        continue;
      }
      if (inFence) continue;
      const m = line.match(/^(#{1,4})\s+(.+?)\s*$/);
      if (!m) continue;
      const text = m[2]
        .replace(/`([^`]*)`/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/_([^_]+)_/g, '$1')
        .replace(/\s+#+\s*$/, '')
        .trim();
      if (!text) continue;
      headings.push({ level: m[1].length, text: text.slice(0, 120), lineIndex: i, index: headings.length });
    }
    return headings;
  }

  function computeDocStats(markdownText) {
    const raw = String(markdownText || '');
    const headings = extractDocOutline(raw);
    const cleaned = raw
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/~~~[\s\S]*?~~~/g, ' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\(media:[^)]+\)/g, ' ')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/\[vote-options:[^\]]*\]/gi, ' ')
      .replace(/!\[[^\]]*\]/g, ' ')
      .replace(/[`#>*_~|\[\]()]+/g, ' ')
      .trim();
    const chars = cleaned.replace(/\s+/g, ' ').length;
    const words = cleaned
      ? cleaned.split(/\s+/).filter((tok) => /[\p{L}\p{N}]/u.test(tok)).length
      : 0;
    const readingMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));
    return { words, chars, readingMinutes, headings };
  }

  function slideHeadingForStudy(msg, idx) {
    const outline = extractDocOutline((msg && msg.text) || '');
    if (outline.length > 0) return outline[0].text;
    const first = String((msg && msg.text) || '')
      .split('\n')
      .map((l) => l.trim())
      .find(Boolean);
    if (!first) return `Slide ${idx + 1}`;
    const clean = first.replace(/^#+\s*/, '').replace(/[`*_]/g, '').trim();
    return clean.length > 72 ? `${clean.slice(0, 72).trim()}…` : clean || `Slide ${idx + 1}`;
  }

  function buildStudySheetMarkdown(threadTitle, messages, studyMap) {
    const list = Array.isArray(messages) ? messages : [];
    const map = studyMap && typeof studyMap === 'object' ? studyMap : {};
    let mastered = 0;
    let review = 0;
    let totalHighlights = 0;
    const sections = [];

    const ordered = list
      .map((msg, idx) => ({ msg, idx, entry: msg && msg.id ? map[msg.id] : null }))
      .filter((item) => item.entry && hasStudyAnnotation(item.entry))
      .sort((a, b) => {
        const ra = a.entry.status === 'review' ? 0 : 1;
        const rb = b.entry.status === 'review' ? 0 : 1;
        if (ra !== rb) return ra - rb;
        return a.idx - b.idx;
      });

    for (const item of ordered) {
      const { msg, idx, entry } = item;
      if (entry.status === 'mastered') mastered += 1;
      if (entry.status === 'review') review += 1;
      const hls = Array.isArray(entry.highlights) ? entry.highlights : [];
      totalHighlights += hls.length;
      const heading = slideHeadingForStudy(msg, idx);
      const badge =
        entry.status === 'review'
          ? ' *(Needs Review)*'
          : entry.status === 'mastered'
            ? ' *(Understood)*'
            : '';
      const lines = [`## ${heading}${badge}`];
      if (hls.length > 0) {
        const colorLabels = resolveStudyHighlightLabels(map.__sheet__ && map.__sheet__.colorLabels);
        lines.push('');
        lines.push('**Highlights:**');
        for (const h of hls) {
          const tag = h.color === 'note'
            ? 'Note'
            : colorLabels[STUDY_HIGHLIGHT_COLORS.includes(h.color) ? h.color : 'yellow'];
          lines.push(`> **[${tag}]** ${h.quote}`);
          if (h.note && h.note.trim()) {
            lines.push(`  *Note: ${h.note.trim()}*`);
          }
        }
      }
      if (entry.note && entry.note.trim()) {
        lines.push('');
        lines.push('**Private Note:**');
        lines.push(entry.note.trim());
      }
      sections.push(lines.join('\n'));
    }

    const header = `# Exam Study Sheet — ${String(threadTitle || 'Course').trim()}`;
    const summary = `*${mastered} / ${list.length} Understood · ${review} Needs Review · ${totalHighlights} ${totalHighlights === 1 ? 'Highlight' : 'Highlights'}*`;
    if (sections.length === 0) {
      return `${header}\n\n${summary}\n\nNo highlights or private study notes yet. Select text on any slide to highlight it or open the Study Sidebar to add notes.`;
    }
    return `${header}\n\n${summary}\n\n---\n\n${sections.join('\n\n---\n\n')}`;
  }

  function buildClusterHighlightsMarkdown(threads, studyAnnotations, colorLabels = {}, resolveMessages = null) {
    const list = (Array.isArray(threads) ? threads : []).filter((t) => t && !t.isStudyThread);
    const annMap = studyAnnotations && typeof studyAnnotations === 'object' ? studyAnnotations : {};
    const labels = resolveStudyHighlightLabels(colorLabels);
    const sections = [];

    for (const th of list) {
      const tMap = th.id && annMap[th.id] && typeof annMap[th.id] === 'object' ? annMap[th.id] : null;
      if (!tMap) continue;
      const msgs = typeof resolveMessages === 'function'
        ? resolveMessages(th)
        : (Array.isArray(th.messages) ? th.messages : []);
      const threadBlocks = [];
      for (let idx = 0; idx < msgs.length; idx += 1) {
        const msg = msgs[idx];
        const entry = msg && msg.id ? tMap[msg.id] : null;
        if (!entry || typeof entry !== 'object') continue;
        const hls = Array.isArray(entry.highlights) ? entry.highlights.filter((h) => h && h.quote) : [];
        const note = typeof entry.note === 'string' ? entry.note.trim() : '';
        if (hls.length === 0 && !note) continue;
        const lines = [`### ${slideHeadingForStudy(msg, idx)}`];
        for (const h of hls) {
          const cKey = h.color === 'note' ? 'note' : (STUDY_HIGHLIGHT_COLORS.includes(h.color) ? h.color : 'yellow');
          const tag = cKey === 'note' ? 'Note' : (labels[cKey] || 'Highlight');
          lines.push(`> ==${String(h.quote).trim()}== *(${tag})*`);
          if (typeof h.note === 'string' && h.note.trim()) {
            lines.push(`> Note: ${h.note.trim()}`);
          }
        }
        if (note) {
          lines.push(`> Note: ${note}`);
        }
        threadBlocks.push(lines.join('\n'));
      }
      if (threadBlocks.length > 0) {
        const title = String(th.title || 'Untitled Thread').trim();
        sections.push(`## ${title}\n\n${threadBlocks.join('\n\n')}`);
      }
    }

    if (sections.length === 0) return '';
    return `# Highlights\n\n${sections.join('\n\n---\n\n')}`;
  }

  function buildStudyFlashcards(messages, studyMap) {
    const list = Array.isArray(messages) ? messages : [];
    const map = studyMap && typeof studyMap === 'object' ? studyMap : {};
    const ordered = list
      .map((msg, idx) => ({ msg, idx, entry: msg && msg.id ? map[msg.id] : null }))
      .filter((item) => item.entry && hasStudyAnnotation(item.entry))
      .sort((a, b) => {
        const ra = a.entry.status === 'review' ? 0 : 1;
        const rb = b.entry.status === 'review' ? 0 : 1;
        if (ra !== rb) return ra - rb;
        return a.idx - b.idx;
      });

    const cards = [];
    for (const item of ordered) {
      const { msg, idx, entry } = item;
      const slideTitle = slideHeadingForStudy(msg, idx);
      const note = entry.note && entry.note.trim() ? entry.note.trim() : '';
      const hls = Array.isArray(entry.highlights) ? entry.highlights : [];
      if (hls.length > 0) {
        for (const h of hls) {
          cards.push({
            id: `${msg.id}:${h.id}`,
            messageId: msg.id,
            slideTitle,
            front: h.quote,
            back: (h.note && h.note.trim()) || note || slideTitle,
            color: isValidHighlightColor(h.color) ? h.color : 'yellow',
            status: entry.status || '',
          });
        }
      } else if (note) {
        cards.push({
          id: `${msg.id}:note`,
          messageId: msg.id,
          slideTitle,
          front: slideTitle,
          back: note,
          color: 'blue',
          status: entry.status || '',
        });
      }
    }
    return cards;
  }

  function buildClassroomPackSpec(courseName, instructorName = '', instructorFp = '') {
    const course = String(courseName || 'Course 101').trim().slice(0, 60) || 'Course 101';
    const teacher = String(instructorName || '').trim().slice(0, 60);
    const fp = normalizeFp(instructorFp || '');
    const byLine = teacher ? `Instructor: ${teacher}\n` : '';
    const handInLine = fp
      ? `- **Private Hand-In:** DM your solution to \`${fp}\` (encrypted, signed & timestamped — classmates cannot see your work).\n`
      : `- **Private Hand-In:** DM your solution to the instructor's Contact thread (encrypted, signed & timestamped — classmates cannot see your work).\n`;
    return [
      {
        role: 'announcements',
        title: `📢 ${course} — Announcements`,
        color: '#2563eb',
        verifiable: true,
        isBroadcast: true,
        starterMessages: [
          {
            kind: 'message',
            text: `# Welcome to ${course}\n${byLine}\nRead-only course announcements channel. Students can follow without creating an account.\n\n- **Schedule:** Add lecture times here\n- **Office Hours:** Add time & room / link here\n- **Syllabus / Materials:** Drop PDFs or links inline with \`/insert\``,
          },
        ],
      },
      {
        role: 'lectures',
        title: `📚 ${course} — Lectures & Labs`,
        color: '#6366f1',
        verifiable: true,
        isBroadcast: true,
        starterMessages: [
          {
            kind: 'message',
            text: `# Lecture 1 — ${course}\n\nSummary: Replace this starter note with your lecture slides, math, drawings (\`/draw\`), PDFs (\`/insert\`), and runnable code (\`/code\`).\n\n$$\nf(x) = \\sum_{i=1}^{n} w_i x_i + b\n$$\n\n\`\`\`js\nconst scores = [82, 91, 76, 95];\nconst avg = scores.reduce((a, b) => a + b, 0) / scores.length;\nconsole.log("Class average:", avg.toFixed(1));\navg\n\`\`\`\n\nQuiz: Do students need an account to join this course?\n- [ ] Yes, institutional email required\n- [x] No — scan the Slide-1 QR code and participate right away\n\n*Students: select any text to highlight, or tap **📝 My Note** / **🔖 Review** below — your annotations stay private on your device.*`,
          },
          {
            kind: 'message',
            text: `# Lab 1 — Mandatory Exercises (${course})\n${byLine}\nMandatory post-lecture lab sheet in the same read-only stream.\n\n- **Due:** Add deadline (date & time)\n${handInLine}- **Files:** Attach PDFs or starter notebooks inline with \`/insert\`.\n\n## Tasks\n- [ ] Task 1: Describe exercise 1\n- [ ] Task 2: Describe exercise 2\n\n\`\`\`js\n// Starter code — edit & run right inside the thread\nfunction solve(input) {\n  return input;\n}\nconsole.log("Sample output:", solve([1, 2, 3]));\n\`\`\``,
          },
        ],
      },
      {
        role: 'qa',
        title: `💬 ${course} — Q&A & Live Polls`,
        color: '#10b981',
        verifiable: true,
        collabMode: 'append',
        starterMessages: [
          {
            kind: 'message',
            text: `# ${course} — Q&A & Live Polls\nUse tags like #week1, #lab, or #exam so questions stay organized.\n\n- Teachers: type \`/checkin\` for attendance polls, or tap **📺 Project** on any poll for lecture-hall view + QR code.\n- Export results anytime with **↓ CSV**.`,
          },
          {
            kind: 'poll',
            text: '[vote-options:Got it!|Need another example|Slow down]\nQuick Lecture Check: How is the pace so far?',
          },
        ],
      },
    ];
  }

  const COURSE_BUNDLE_FORMAT = 'threads-course-v1';
  const WORKSPACE_BUNDLE_FORMAT = 'threads-workspace-v1';
  const WORKSPACE_DEFAULT_COLORS = ['#2563eb', '#6366f1', '#10b981', '#d97706', '#ec4899', '#0891b2'];
  const WORKSPACE_NODE_KINDS = ['message', 'poll', 'decision', 'ledger'];
  const MAX_WORKSPACE_MEDIA_ITEMS = 40;
  const MAX_WORKSPACE_MEDIA_BYTES = 15 * 1024 * 1024;
  const ALLOWED_WORKSPACE_MEDIA_MIMES = new Set([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/avif',
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'video/ogg',
    'audio/mpeg',
    'audio/mp4',
    'audio/webm',
    'audio/ogg',
    'audio/wav',
    'audio/aac',
    'audio/flac',
    'application/pdf',
    'text/plain',
    'text/markdown',
    'text/csv',
    'application/json',
  ]);
  const EXT_MIME_MAP = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    avif: 'image/avif',
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    ogv: 'video/ogg',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/ogg',
    aac: 'audio/aac',
    flac: 'audio/flac',
    pdf: 'application/pdf',
    txt: 'text/plain',
    md: 'text/markdown',
    csv: 'text/csv',
    json: 'application/json',
  };

  function isAllowedWorkspaceMediaMime(mime) {
    const base = String(mime || '').split(';')[0].trim().toLowerCase();
    return ALLOWED_WORKSPACE_MEDIA_MIMES.has(base);
  }

  function inferMimeFromFilename(name) {
    const m = String(name || '').trim().toLowerCase().match(/\.([a-z0-9]+)$/);
    return m && EXT_MIME_MAP[m[1]] ? EXT_MIME_MAP[m[1]] : '';
  }

  function stripDataUrlBase64(raw) {
    const str = String(raw || '').trim();
    if (!str) return '';
    const comma = str.startsWith('data:') ? str.indexOf(',') : -1;
    const body = comma !== -1 ? str.slice(comma + 1) : str;
    return body.replace(/\s+/g, '');
  }

  function sanitizeWorkspaceMediaItem(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const rawId = String(raw.id || '').trim();
    if (!/^[a-zA-Z0-9._-]{1,64}$/.test(rawId)) return null;
    const name = String(raw.name || rawId).replace(/[\u0000-\u001f\u007f\[\]]/g, '').trim().slice(0, 120) || rawId;
    const rawMime = String(raw.mime || '').split(';')[0].trim().toLowerCase() || inferMimeFromFilename(name);
    if (!isAllowedWorkspaceMediaMime(rawMime)) return null;
    const base64 = stripDataUrlBase64(raw.base64);
    if (!base64 || !/^[A-Za-z0-9+/=]+$/.test(base64)) return null;
    const pad = base64.endsWith('==') ? 2 : (base64.endsWith('=') ? 1 : 0);
    const size = Math.max(0, Math.floor((base64.length * 3) / 4) - pad);
    if (size === 0 || size > MAX_WORKSPACE_MEDIA_BYTES) return null;
    const kind = classifyMediaByNameOrMime(name, rawMime, { defaultEmbed: false });
    return { id: rawId, name, mime: rawMime, kind, size, base64 };
  }

  function extractReferencedMediaIds(text) {
    const str = String(text || '');
    if (!str.includes('(media:')) return [];
    const seen = new Set();
    const out = [];
    const re = /\]\(media:([^\s)]+)\)/g;
    let m;
    while ((m = re.exec(str)) !== null) {
      const id = m[1];
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function rewriteMediaReferences(text, idMap) {
    const str = String(text || '');
    if (!str || !idMap || typeof idMap !== 'object' || !str.includes('(media:')) return str;
    return str.replace(/\]\(media:([^\s)]+)\)/g, (full, oldId) =>
      Object.prototype.hasOwnProperty.call(idMap, oldId) ? `](media:${idMap[oldId]})` : full
    );
  }

  const THREADS_CAPABILITIES = {
    version: '2.0',
    nodeSchemaVersion: 1,
    workspaceFormat: WORKSPACE_BUNDLE_FORMAT,
    legacyCourseFormat: COURSE_BUNDLE_FORMAT,
    limits: {
      maxThreadsPerBundle: 40,
      maxMessagesPerThread: 100,
      maxNotebookTabs: 24,
      maxMarkdownChars: 60000,
      maxTitleChars: 80,
      maxMediaItems: MAX_WORKSPACE_MEDIA_ITEMS,
      maxMediaBytes: MAX_WORKSPACE_MEDIA_BYTES,
    },
    media: {
      maxItems: MAX_WORKSPACE_MEDIA_ITEMS,
      maxBytes: MAX_WORKSPACE_MEDIA_BYTES,
      allowedExtensions: Object.keys(EXT_MIME_MAP),
      allowedMimes: Array.from(ALLOWED_WORKSPACE_MEDIA_MIMES),
      blockedTypes: ['image/svg+xml', 'text/html', 'executables/archives'],
    },
    nodeKinds: WORKSPACE_NODE_KINDS.slice(),
    threadTypes: [
      { id: 'local', label: 'Local Note', flags: 'verifiable: false', description: 'Private local note or scratchpad; freely editable, not hash-chained.' },
      { id: 'verifiable', label: 'Verifiable Record', flags: 'verifiable: true', description: 'Tamper-proof signed hash-chain record supporting poll, decision, and ledger nodes plus signed revisions; read-only for viewers when shared.' },
      { id: 'broadcast', label: 'Broadcast Channel', flags: 'verifiable: true, isBroadcast: true', description: '1-to-many read-only stream with emoji reactions (ideal for Announcements, Lectures & Labs).' },
      { id: 'collab', label: 'Collaborative Thread', flags: 'verifiable: true, collabMode: "append" | "edit"', description: 'Multi-party verifiable stream where members can post/vote ("append", e.g. Q&A & Polls) or co-edit ("edit").' },
    ],
    nonBundleThreadTypes: ['dm', 'group'],
    threadFields: [
      { name: 'id', type: 'string', required: false, description: 'Optional existing thread ID used to match and update threads during merge/sync.' },
      { name: 'title', type: 'string', required: true, description: 'Thread display title (1-80 chars).' },
      { name: 'type', type: 'string', required: false, description: 'Optional shorthand: "local", "verifiable", "broadcast", or "collab" (sets default verifiable/isBroadcast/collabMode flags).' },
      { name: 'color', type: 'string', required: false, description: 'Hex avatar color (#rrggbb).' },
      { name: 'avatar', type: 'string | object', required: false, description: 'Optional custom override (omit by default so the rail shows a readable 2-word title label).' },
      { name: 'pinned', type: 'boolean', required: false, description: 'Pin thread to the top of the list.' },
      { name: 'verifiable', type: 'boolean', required: false, description: 'Enable signed hash-chain record mode.' },
      { name: 'isBroadcast', type: 'boolean', required: false, description: 'Read-only 1-to-many broadcast channel (implies verifiable).' },
      { name: 'collabMode', type: 'string', required: false, description: '"append" or "edit" collaboration mode (implies verifiable; legacy "open" normalizes to "edit").' },
      { name: 'messages', type: 'array', required: false, description: 'Ordered nodes (plain Markdown strings or { kind, text, ledger? }).' },
      { name: 'notebook', type: 'object', required: false, description: 'Optional starter My Notebook ({ cheatsheet, tabs[], colorLabels }).' },
    ],
    markdownFeatures: [
      { id: 'headings', label: 'Headings & Outline', syntax: '# H1 / ## H2 / ### H3', description: 'Builds automatic floating Outline rail and nested notebook outline.' },
      { id: 'tex-math', label: 'TeX Math', syntax: '$inline$ and $$block$$', description: 'Offline TeX-to-MathML renderer (supports \\frac, \\sqrt, \\binom, \\boxed, \\underset, \\overset, \\underbrace, \\|, \\color, Greek/operators, \\mathbb, \\mathbf/\\mathcal, \\text/\\operatorname, accents, and matrix/pmatrix/bmatrix/cases/aligned/array; avoid \\newcommand, \\tikz, \\usepackage).' },
      { id: 'cloze', label: 'Active-Recall Blanks', syntax: '{{hidden answer}}', description: 'Blurred in Preview until clicked; visible when printed.' },
      { id: 'checklist', label: 'Checklists', syntax: '- [ ] Task / - [x] Done', description: 'Interactive task lists inside lessons, labs, and notebooks.' },
      { id: 'quiz', label: 'Self-Check Quiz', syntax: 'Quiz: ...\\n- [x] Right\\n- [ ] Wrong', description: 'Graded self-check questions in plain Markdown.' },
      { id: 'js-code', label: 'Runnable JS Cells', syntax: '```js ... ```', description: 'Jupyter-style offline sandboxed JavaScript execution (headless: prints console.log and auto-prints the final expression value; use ```app for DOM/Canvas/SVG widgets).' },
      { id: 'mini-app', label: 'Interactive Mini-Apps', syntax: '```app ... ```', description: 'Sandboxed offline HTML/CSS/JS widgets (same as /app) for interactive visualizers, simulators, and practice tools; supports <!-- title: ... --> and <!-- height: 160-900 -->.' },
      { id: 'mermaid', label: 'Mermaid Diagrams', syntax: '```mermaid ... ```', description: 'Live themed SVG diagrams (flowcharts, sequence, state, ER, class); falls back cleanly to readable source offline.' },
      { id: 'embed', label: 'Click-to-Load Embeds', syntax: '```embed\\nurl: ...\\n```', description: 'Privacy-preserving external embeds (```embed\\nurl: ...\\n``` or [embed:Title](https://...)); bare YouTube/Vimeo URLs on their own line auto-render as playable video cards and other bare URLs as rich link cards.' },
      { id: 'tables', label: 'Markdown Tables', syntax: '| A | B |\\n| --- | --- |', description: 'Structured comparison and data tables.' },
      { id: 'wikilinks', label: 'Wikilinks & Tags', syntax: '[[Topic]] and #tag', description: 'Cross-referencing and filtering across nodes.' },
      { id: 'polls', label: 'Signed Polls', syntax: '[vote-options:A|B|C]\\nQuestion?', description: 'Verifiable polls, attendance check-ins, and live projector mode.' },
      { id: 'callouts', label: 'Callout Cards', syntax: '> [!TIP] Title\\n> Body', description: 'Styled NOTE, TIP, IMPORTANT, WARNING, and CAUTION callout cards inside lessons and AI reports.' },
      { id: 'details', label: 'Collapsible Details / Hints', syntax: ':::details Title\\nHidden body\\n:::', description: 'Expandable drawers for AI sources, reasoning steps, or exercise hints/solutions.' },
      { id: 'quick-replies', label: 'Quick-Reply Pills', syntax: '[quick-replies:Approve|Hold|Explain]', description: 'One-tap signed reply buttons under any assistant or interactive message (like Telegram inline keyboards).' },
      { id: 'bot-commands', label: 'Custom Bot / Commands', syntax: '[bot-commands:/quiz - Quiz me|/sum - Summarize]', description: 'Per-thread or per-assistant slash commands surfaced automatically inside the / menu.' },
      { id: 'reply-threads', label: 'Per-Node Reply Threads', syntax: '[reply-to:<nodeId>]\\nReply text', description: 'Slack-style nested replies grouped cleanly under a parent node.' },
      { id: 'inline-media', label: 'Offline Media (/insert)', syntax: '![clip.mp4](media:<id>) / [doc.pdf](media:<id>)', description: 'Embedded local files stored offline via media[] or addMedia() (images, video, audio, PDF, CSV, JSON, text; max 15 MB each; SVG/HTML blocked).' },
    ],
    slashCommands: [
      'draw',
      'insert',
      'audio',
      'cloze',
      'code',
      'flashcards',
      'whiteboard',
      'embed',
      'app',
      'table',
      'checklist',
      'math',
      'poll',
      'checkin',
      'ledger',
      'decision',
    ],
    agentMethods: [
      { name: 'describe', category: 'discover', summary: 'Return live runtime capabilities manifest, URLs, and workspace status.' },
      { name: 'getCapabilities', category: 'discover', summary: 'Return capabilities summary, supported formats, and method list.' },
      { name: 'getSchema', category: 'discover', summary: 'Return workspace/course formats, AI teacher prompt, and example bundles.' },
      { name: 'getNodeLanguage', category: 'discover', summary: 'Return The Node Language v1.0 spec, hosted node-lang.md URL, and paste-ready AI prompt.' },
      { name: 'validateWorkspace', category: 'discover', summary: 'Validate a threads-workspace-v1 (or course-v1) bundle, checking schema, JS syntax, media refs, TeX macros, and design lints, and return a dry-run summary.' },
      { name: 'listThreads', category: 'read', summary: 'List threads currently stored in the workspace.' },
      { name: 'getThread', category: 'read', summary: 'Read a thread and its resolved message nodes.' },
      { name: 'getThreadSummary', category: 'read', summary: 'Return a token-efficient structured summary of a thread (headings, tags, anonymized poll tallies, ledger balances, decisions, notebook tabs).' },
      { name: 'search', category: 'read', summary: 'Search across threads and nodes by text, #tag, or [[wikilink]] and return compact snippets.' },
      { name: 'getNotebook', category: 'read', summary: 'Read a thread\'s My Notebook (cheatsheet, tabs, colorLabels, highlightsCount).' },
      { name: 'createThread', category: 'threads', summary: 'Create a single thread with full metadata and optional starter messages/notebook.' },
      { name: 'updateThread', category: 'threads', summary: 'Update a thread\'s title, color, avatar, or pinned state.' },
      { name: 'importWorkspace', category: 'threads', summary: 'Bulk-import a threads-workspace-v1 (or legacy threads-course-v1) bundle with 1-click Undo; supports mode: "create" | "merge" (updating matching existing threads via signed revisions without duplicating).' },
      { name: 'exportWorkspace', category: 'threads', summary: 'Export selected or all threads (plus notebooks and anonymized pollResults tallies for AI co-teacher feedback loops) as threads-workspace-v1 JSON.' },
      { name: 'shareWorkspace', category: 'threads', summary: 'Publish selected threads + starter notebooks to the zero-knowledge relay and return a single 1-scan #workspace= link & QR.' },
      { name: 'undoLastImport', category: 'threads', summary: 'Revert the most recent bulk AI import cleanly.' },
      { name: 'importCourse', category: 'threads', summary: 'Backwards-compatible alias to import a threads-course-v1 bundle.' },
      { name: 'exportCourse', category: 'threads', summary: 'Backwards-compatible alias to export a single thread as threads-course-v1.' },
      { name: 'addNode', category: 'content', summary: 'Append a Markdown node (or typed { kind, text, ledger? } node) to a writable thread.' },
      { name: 'editNode', category: 'content', summary: 'Edit a node (signed revision on verifiable threads, in-place on plain threads).' },
      { name: 'addMedia', category: 'content', summary: 'Store an offline media file (video, audio, image, PDF, text) in local storage and return its mediaId and inline Markdown tag.' },
      { name: 'setNotebookTab', category: 'study', summary: 'Create or update the Cheatsheet or a custom tab inside a thread\'s My Notebook.' },
      { name: 'setHighlightLabels', category: 'study', summary: 'Rename highlight color labels for a thread\'s study layer.' },
      { name: 'reportFeatureRequest', category: 'support', summary: 'Submit an owner-confirmed E2EE feature request (or bug report) to Threads Support.' },
      { name: 'evaluateAidRequestTrust', category: 'browse', summary: 'Score an aid/Browse listing draft for donor trust and list missing high-trust fields (English & Arabic).' },
      { name: 'publishBrowseListing', category: 'browse', summary: 'Publish an owner-confirmed verifiable thread to the public Browse marketplace (/board/requests or /board/circles).' },
    ],
    aidRequestProtocol: {
      categories: ['equipment', 'family_essentials', 'skills', 'club', 'other'],
      requiredFields: ['School / Organization (or اسم المدرسة)', 'City / Area (or المدينة)', 'Equipment Requested (or المعدات المطلوبة)'],
      trustBoosters: ['Students Impacted (or عدد الطلاب)', 'Price / budget breakdown (or السعر)', 'School Social video/page URL', 'Village / Town community group URL', 'Local Voucher / coordinator sign-off'],
      requireOwnerConfirmationBeforePublishing: true,
      publishTools: [
        'window.ThreadsAgent.publishBrowseListing',
        'threads_publish_browse_listing',
        'node cli/threads.mjs browse publish',
      ],
    },
    assistantProtocol: {
      roleFormat: 'AI Assistant · works for <Owner Name>',
      unsupportedFeaturePrompt: 'Threads does not support this yet. Do you want me to report a feature request?',
      requireOwnerConfirmationBeforeReporting: true,
      reportTools: [
        'window.ThreadsAgent.reportFeatureRequest',
        'threads_report_feature_request',
        'node cli/threads.mjs feedback feature',
      ],
    },
    safetyBoundary: 'Creation and editing are undoable; destructive actions (deleteThread, erase) remain human-confirmed in the UI.',
    scheduleModes: [
      { id: 'self_paced', label: 'Self-Paced', description: 'Prompts students on join to pick study days & time; sends notifications for the next un-mastered node and advances automatically when marked Done.' },
      { id: 'scheduled', label: 'University / Scheduled', description: 'Includes weekly sessions[] (lectures, labs, TA hours with room/location) and dated deadlines[] (assignments, project, exam) with .ics export and pre-event reminders.' },
    ],
    designGuidelines: [
      '**Group by stream/role, not by week/item:** Create a separate thread only when the purpose or permissions differ (e.g. `Announcements`, `Lectures & Labs`, `Q&A & Polls`, `Project & Exam`). Keep sequential items of the same type (`Lecture 1`, `Lab 1` … `Lecture 10`, `Lab 10`) as ordered nodes in ONE thread so students get a single continuous stream and one unified `My Notebook` (cheatsheet, highlights, flashcards).',
      '**Omit `avatar` by default:** Leave `avatar` unset unless the user explicitly asks for custom icons or images. Threads automatically displays the first 2 words of the title as a readable avatar in the compact rail and already shows a bottom-right scope badge (`📢` broadcast / `🔒` private). Emoji avatars hide thread names and duplicate the scope badge.',
      '**Make the first 2 words of each `title` distinct:** Because the compact rail renders the first 2 words of each title (ignoring leading emojis), name threads like `"Announcements"`, `"Lectures & Labs"`, `"Q&A & Polls"`, `"Project & Exam"` instead of prefixing every thread with the same course name (`"Machine Learning — ..."`).',
      '**Start every node with `# Heading` + a concise summary:** Bubbles land collapsed showing the heading and first ~2 lines, so leading with `# Title` plus a 1–2 sentence overview makes the left stream scannable and builds clean Outline navigation.',
    ],
  };

  function stripJsonCodeFences(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return '';
    if (text.startsWith('{')) return text;
    const outerFence = text.match(/^```(?:json)?\s*\r?\n([\s\S]*)\r?\n```\s*$/i);
    if (outerFence && outerFence[1]) return outerFence[1].trim();
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return text.slice(firstBrace, lastBrace + 1).trim();
    }
    const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence && fence[1]) return fence[1].trim();
    return text;
  }

  function sanitizeBundleNotebook(rawNotebook) {
    if (!rawNotebook || typeof rawNotebook !== 'object' || Array.isArray(rawNotebook)) return null;
    const cheatsheet = typeof rawNotebook.cheatsheet === 'string' ? rawNotebook.cheatsheet.slice(0, 60000) : '';
    const tabs = [];
    const seenTitles = new Set();
    for (const t of Array.isArray(rawNotebook.tabs) ? rawNotebook.tabs : []) {
      if (!t || typeof t !== 'object') continue;
      const tabTitle = String(t.title || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40) || `Note ${tabs.length + 1}`;
      const content = typeof t.content === 'string' ? t.content.slice(0, 60000) : (typeof t.markdown === 'string' ? t.markdown.slice(0, 60000) : '');
      if (!content.trim() && seenTitles.has(tabTitle)) continue;
      seenTitles.add(tabTitle);
      tabs.push({ title: tabTitle, content });
      if (tabs.length >= 24) break;
    }
    const colorLabels = sanitizeStudyHighlightLabels(rawNotebook.colorLabels);
    const hasLabels = Object.keys(colorLabels).length > 0;
    if (!cheatsheet.trim() && tabs.length === 0 && !hasLabels) return null;
    return {
      cheatsheet,
      tabs,
      ...(hasLabels ? { colorLabels } : {}),
    };
  }

  function sanitizeLedgerPayload(rawLedger) {
    if (!rawLedger || typeof rawLedger !== 'object' || Array.isArray(rawLedger)) return null;
    const direction = rawLedger.direction === 'out' ? 'out' : 'in';
    const amount = Number(rawLedger.amount);
    if (!Number.isFinite(amount) || amount < 0) return null;
    const currency = String(rawLedger.currency || 'USD').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'USD';
    const ref = String(rawLedger.ref || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 24);
    return { direction, amount, currency, ...(ref ? { ref } : {}) };
  }

  function sanitizeCourseBundle(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const title = String(raw.title || 'Untitled Course').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80) || 'Untitled Course';
    const instructor = String(raw.instructor || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60);
    const color = sanitizeAvatarColor(raw.color) || '#2563eb';

    const announcements = (Array.isArray(raw.announcements) ? raw.announcements : [])
      .map((x) => (typeof x === 'string' ? x : (x && typeof x.markdown === 'string' ? x.markdown : (x && typeof x.text === 'string' ? x.text : ''))))
      .map((s) => s.slice(0, 60000).trim())
      .filter(Boolean)
      .slice(0, 20);

    const qa = (Array.isArray(raw.qa) ? raw.qa : [])
      .map((x) => (typeof x === 'string' ? x : (x && typeof x.markdown === 'string' ? x.markdown : (x && typeof x.text === 'string' ? x.text : ''))))
      .map((s) => s.slice(0, 60000).trim())
      .filter(Boolean)
      .slice(0, 20);

    const normalizeItem = (item, fallbackTitle) => {
      if (typeof item === 'string') {
        const md = item.slice(0, 60000).trim();
        return md ? { title: fallbackTitle, markdown: md } : null;
      }
      if (!item || typeof item !== 'object') return null;
      const md = String(item.markdown ?? item.content ?? item.body ?? '').slice(0, 60000).trim();
      if (!md) return null;
      const itemTitle = String(item.title || fallbackTitle).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) || fallbackTitle;
      return { title: itemTitle, markdown: md };
    };

    const lectures = [];
    const rawLectures = Array.isArray(raw.lectures) ? raw.lectures.slice(0, 60) : [];
    const rawLabs = Array.isArray(raw.labs) ? raw.labs.slice(0, 60) : [];
    for (let i = 0; i < rawLectures.length; i += 1) {
      const entry = rawLectures[i];
      const base = normalizeItem(entry, `Lecture ${i + 1}`);
      if (!base) continue;
      let lab = null;
      if (entry && typeof entry === 'object' && entry.lab) {
        lab = normalizeItem(entry.lab, `Lab ${i + 1}`);
      } else if (i < rawLabs.length && rawLabs[i]) {
        lab = normalizeItem(rawLabs[i], `Lab ${i + 1}`);
      }
      lectures.push(lab ? { ...base, lab } : base);
    }
    // Append any extra standalone labs beyond lectures.length
    for (let j = rawLectures.length; j < rawLabs.length; j += 1) {
      const extraLab = normalizeItem(rawLabs[j], `Lab ${j + 1}`);
      if (extraLab) {
        lectures.push({ title: extraLab.title, markdown: extraLab.markdown, isStandaloneLab: true });
      }
    }

    const notebook = sanitizeBundleNotebook(raw.notebook);

    if (lectures.length === 0 && announcements.length === 0 && qa.length === 0) {
      return null;
    }

    return {
      format: COURSE_BUNDLE_FORMAT,
      title,
      instructor,
      color,
      announcements,
      lectures,
      qa,
      ...(notebook ? { notebook } : {}),
    };
  }

  function sanitizeWorkspaceBundle(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.threads)) return null;
    const title = String(raw.title || 'AI Workspace').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80) || 'AI Workspace';
    const bundleColor = sanitizeAvatarColor(raw.color) || '#2563eb';
    const threads = [];
    const rawThreads = raw.threads.slice(0, THREADS_CAPABILITIES.limits.maxThreadsPerBundle);
    for (let i = 0; i < rawThreads.length; i += 1) {
      const t = rawThreads[i];
      if (!t || typeof t !== 'object' || Array.isArray(t)) continue;
      const thTitle = String(t.title || `Thread ${i + 1}`).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80) || `Thread ${i + 1}`;
      const color = sanitizeAvatarColor(t.color) || WORKSPACE_DEFAULT_COLORS[i % WORKSPACE_DEFAULT_COLORS.length];
      let avatar = null;
      if (typeof t.avatar === 'string' && t.avatar.trim()) {
        avatar = sanitizeThreadAvatar({ kind: 'emoji', value: t.avatar });
      } else if (t.avatar && typeof t.avatar === 'object') {
        avatar = sanitizeThreadAvatar(t.avatar);
      }
      const pinned = Boolean(t.pinned);
      const rawType = typeof t.type === 'string' ? t.type.trim().toLowerCase() : '';
      const isBroadcast = t.isBroadcast !== undefined ? Boolean(t.isBroadcast) : rawType === 'broadcast';
      const rawCollab = typeof t.collabMode === 'string' ? t.collabMode.trim().toLowerCase() : '';
      const normalizedCollab = rawCollab === 'open' ? 'edit' : rawCollab;
      const collabMode = (normalizedCollab === 'append' || normalizedCollab === 'edit')
        ? normalizedCollab
        : (rawType === 'collab' && !isBroadcast ? 'append' : '');
      const rawMessages = Array.isArray(t.messages) ? t.messages : (Array.isArray(t.starterMessages) ? t.starterMessages : []);
      const messages = [];
      for (const m of rawMessages.slice(0, THREADS_CAPABILITIES.limits.maxMessagesPerThread)) {
        if (typeof m === 'string') {
          const text = m.slice(0, 60000).trim();
          if (text) messages.push({ kind: 'message', text });
          continue;
        }
        if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
        const kind = WORKSPACE_NODE_KINDS.includes(m.kind) ? m.kind : 'message';
        const text = String(m.text ?? m.markdown ?? m.content ?? '').slice(0, 60000).trim();
        if (!text) continue;
        const entry = { kind, text };
        if (kind === 'ledger') {
          const ledger = sanitizeLedgerPayload(m.ledger);
          if (ledger) entry.ledger = ledger;
        }
        messages.push(entry);
      }
      const verifiable = Boolean(
        isBroadcast ||
        collabMode ||
        messages.some((m) => m.kind !== 'message') ||
        (t.verifiable !== undefined ? t.verifiable === true : rawType === 'verifiable')
      );
      const role = typeof t.role === 'string' ? t.role.replace(/[^a-z0-9_-]/gi, '').slice(0, 24) : '';
      const rawId = typeof t.id === 'string' ? t.id.trim() : '';
      const id = rawId && /^[a-zA-Z0-9._-]{1,64}$/.test(rawId) ? rawId : '';
      const notebook = sanitizeBundleNotebook(t.notebook);
      threads.push({
        ...(id ? { id } : {}),
        ...(role ? { role } : {}),
        title: thTitle,
        color,
        ...(avatar ? { avatar } : {}),
        pinned,
        verifiable,
        ...(isBroadcast ? { isBroadcast: true } : {}),
        ...(collabMode ? { collabMode } : {}),
        messages,
        ...(notebook ? { notebook } : {}),
      });
    }
    if (threads.length === 0) return null;
    const media = [];
    if (Array.isArray(raw.media)) {
      const seenMediaIds = new Set();
      for (const item of raw.media) {
        const clean = sanitizeWorkspaceMediaItem(item);
        if (!clean || seenMediaIds.has(clean.id)) continue;
        seenMediaIds.add(clean.id);
        media.push(clean);
        if (media.length >= MAX_WORKSPACE_MEDIA_ITEMS) break;
      }
    }
    const schedule = window.ThreadsCourseSchedule && window.ThreadsCourseSchedule.sanitizeCourseSchedule
      ? window.ThreadsCourseSchedule.sanitizeCourseSchedule(raw.schedule)
      : null;
    return {
      format: WORKSPACE_BUNDLE_FORMAT,
      title,
      color: bundleColor,
      threads,
      ...(media.length > 0 ? { media } : {}),
      ...(schedule ? { schedule } : {}),
    };
  }

  function courseBundleToWorkspaceBundle(courseBundle, fallbackInstructor = '', instructorFp = '') {
    const specs = buildCoursePackSpecsFromBundle(courseBundle, fallbackInstructor, instructorFp);
    const threads = specs.map((spec) => ({
      role: spec.role,
      title: spec.title,
      color: spec.color || courseBundle.color || '#2563eb',
      pinned: false,
      verifiable: Boolean(spec.verifiable),
      ...(spec.isBroadcast ? { isBroadcast: true } : {}),
      ...(spec.collabMode ? { collabMode: spec.collabMode } : {}),
      messages: (spec.starterMessages || []).map((m) => ({
        kind: WORKSPACE_NODE_KINDS.includes(m.kind) ? m.kind : 'message',
        text: String(m.text || ''),
      })),
      ...(spec.role === 'lectures' && courseBundle.notebook ? { notebook: courseBundle.notebook } : {}),
    }));
    return {
      format: WORKSPACE_BUNDLE_FORMAT,
      title: courseBundle.title || 'Course',
      color: courseBundle.color || '#2563eb',
      threads,
    };
  }

  function computeWorkspaceStats(bundle) {
    const threads = Array.isArray(bundle && bundle.threads) ? bundle.threads : [];
    let messageCount = 0;
    let notebookCount = 0;
    let notebookTabCount = 0;
    for (const t of threads) {
      messageCount += Array.isArray(t.messages) ? t.messages.length : 0;
      if (t.notebook) {
        notebookCount += 1;
        const tabsLen = Array.isArray(t.notebook.tabs) ? t.notebook.tabs.length : 0;
        const hasSheet = typeof t.notebook.cheatsheet === 'string' && t.notebook.cheatsheet.trim().length > 0;
        notebookTabCount += tabsLen + (hasSheet ? 1 : 0);
      }
    }
    return {
      threadCount: threads.length,
      messageCount,
      notebookCount,
      notebookTabCount,
      mediaCount: Array.isArray(bundle && bundle.media) ? bundle.media.length : 0,
    };
  }

  function parseCourseBundleJson(rawInput) {
    let obj = rawInput;
    if (typeof rawInput === 'string') {
      const cleaned = stripJsonCodeFences(rawInput);
      if (!cleaned) return { ok: false, error: 'Paste or upload a threads-course-v1 JSON bundle.' };
      try {
        obj = JSON.parse(cleaned);
      } catch (err) {
        return { ok: false, error: `Invalid JSON: ${err && err.message ? err.message : 'parse error'}` };
      }
    }
    const bundle = sanitizeCourseBundle(obj);
    if (!bundle) {
      return { ok: false, error: 'Bundle must include a title and at least one lecture, announcement, or Q&A post.' };
    }
    const lectureCount = bundle.lectures.filter((l) => !l.isStandaloneLab).length;
    const labCount = bundle.lectures.reduce((sum, l) => sum + (l.isStandaloneLab ? 1 : (l.lab ? 1 : 0)), 0);
    return {
      ok: true,
      bundle,
      stats: {
        lectureCount,
        labCount,
        announcementCount: bundle.announcements.length,
        qaCount: bundle.qa.length,
        notebookTabCount: bundle.notebook ? (bundle.notebook.tabs.length + (bundle.notebook.cheatsheet.trim() ? 1 : 0)) : 0,
      },
    };
  }

  function parseWorkspaceBundleJson(rawInput, { fallbackInstructor = '', instructorFp = '' } = {}) {
    let obj = rawInput;
    if (typeof rawInput === 'string') {
      const cleaned = stripJsonCodeFences(rawInput);
      if (!cleaned) {
        return { ok: false, error: 'Paste or upload a threads-workspace-v1 or threads-course-v1 JSON bundle.' };
      }
      try {
        obj = JSON.parse(cleaned);
      } catch (err) {
        return { ok: false, error: `Invalid JSON: ${err && err.message ? err.message : 'parse error'}` };
      }
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return { ok: false, error: 'Bundle must be a JSON object.' };
    }
    if (obj.format === WORKSPACE_BUNDLE_FORMAT || Array.isArray(obj.threads)) {
      const bundle = sanitizeWorkspaceBundle(obj);
      if (!bundle) {
        return { ok: false, error: 'Workspace bundle must include a non-empty threads[] array.' };
      }
      return {
        ok: true,
        sourceFormat: WORKSPACE_BUNDLE_FORMAT,
        bundle,
        stats: computeWorkspaceStats(bundle),
      };
    }
    if (
      obj.format === COURSE_BUNDLE_FORMAT ||
      Array.isArray(obj.lectures) ||
      Array.isArray(obj.announcements) ||
      Array.isArray(obj.qa) ||
      Array.isArray(obj.labs)
    ) {
      const parsed = parseCourseBundleJson(obj);
      if (!parsed.ok) return parsed;
      const wsBundle = courseBundleToWorkspaceBundle(parsed.bundle, fallbackInstructor, instructorFp);
      const wsStats = computeWorkspaceStats(wsBundle);
      return {
        ok: true,
        sourceFormat: COURSE_BUNDLE_FORMAT,
        bundle: wsBundle,
        courseBundle: parsed.bundle,
        stats: {
          ...parsed.stats,
          ...wsStats,
        },
      };
    }
    return {
      ok: false,
      error: 'Bundle must be threads-workspace-v1 (with threads[]) or threads-course-v1 (with title & lectures/announcements/qa).',
    };
  }

  function ensureHeadingPrefix(title, markdown) {
    const md = String(markdown || '').trim();
    if (!title || /^#\s+/.test(md)) return md;
    return `# ${title}\n\n${md}`;
  }

  function buildCoursePackSpecsFromBundle(bundle, fallbackInstructor = '', instructorFp = '') {
    const course = bundle.title || 'Course 101';
    const teacher = bundle.instructor || String(fallbackInstructor || '').trim().slice(0, 60);
    const byLine = teacher ? `\nInstructor: ${teacher}\n` : '';
    const annMessages = bundle.announcements.length > 0
      ? bundle.announcements.map((text) => ({ kind: 'message', text }))
      : [{ kind: 'message', text: `# Welcome to ${course}${byLine}\nRead-only course announcements channel. Students can follow without creating an account.` }];

    const lectureMessages = [];
    for (const lec of bundle.lectures) {
      lectureMessages.push({
        kind: 'message',
        text: ensureHeadingPrefix(lec.title, lec.markdown),
      });
      if (lec.lab && lec.lab.markdown) {
        lectureMessages.push({
          kind: 'message',
          text: ensureHeadingPrefix(lec.lab.title, lec.lab.markdown),
        });
      }
    }

    const fp = normalizeFp(instructorFp || '');
    const handInHint = fp ? `\n- Private lab hand-in: DM \`${fp}\`.` : '';
    const qaMessages = bundle.qa.length > 0
      ? bundle.qa.map((text) => ({ kind: 'message', text }))
      : [
          {
            kind: 'message',
            text: `# ${course} — Q&A & Live Polls\nUse tags like #week1, #lab, or #exam to keep questions organized.${handInHint}`,
          },
          {
            kind: 'poll',
            text: '[vote-options:Got it!|Need another example|Slow down]\nQuick Lecture Check: How is the pace so far?',
          },
        ];

    return [
      {
        role: 'announcements',
        title: `📢 ${course} — Announcements`,
        color: bundle.color || '#2563eb',
        verifiable: true,
        isBroadcast: true,
        starterMessages: annMessages,
      },
      {
        role: 'lectures',
        title: `📚 ${course} — Lectures & Labs`,
        color: '#6366f1',
        verifiable: true,
        isBroadcast: true,
        starterMessages: lectureMessages,
      },
      {
        role: 'qa',
        title: `💬 ${course} — Q&A & Live Polls`,
        color: '#10b981',
        verifiable: true,
        collabMode: 'append',
        starterMessages: qaMessages,
      },
    ];
  }

  function exportCourseBundleFromThreads({ title, instructor = '', color = '#2563eb', announcementsThread = null, lecturesThread = null, qaThread = null, studyMap = null } = {}) {
    const pickTexts = (th) =>
      th && Array.isArray(th.messages)
        ? th.messages
            .filter((m) => m && typeof m.text === 'string' && m.text.trim() && m.kind !== 'revision')
            .map((m) => m.text.trim())
        : [];
    const rawTitle = String(title || (lecturesThread && lecturesThread.title) || 'Course')
      .replace(/^[^\p{L}\p{N}]+/u, '')
      .replace(/\s+[—–-]\s+(Announcements|Lectures\s*&\s*Labs|Q&A\s*&\s*Live\s*Polls)$/i, '')
      .trim() || 'Course';
    const lecTexts = pickTexts(lecturesThread);
    const lectures = lecTexts.map((md, idx) => {
      const m = md.match(/^#\s+(.+)$/m);
      return {
        title: m ? m[1].trim().slice(0, 120) : `Node ${idx + 1}`,
        markdown: md,
      };
    });
    const sheetRec = studyMap && studyMap.__sheet__ && typeof studyMap.__sheet__ === 'object' ? studyMap.__sheet__ : null;
    const notebook = sheetRec && ((sheetRec.sheet && sheetRec.sheet.trim()) || (Array.isArray(sheetRec.tabs) && sheetRec.tabs.length > 0))
      ? {
          cheatsheet: sheetRec.sheet || '',
          tabs: (Array.isArray(sheetRec.tabs) ? sheetRec.tabs : []).map((t) => ({
            title: t.title || 'Note',
            content: t.content || '',
          })),
        }
      : undefined;
    return {
      format: COURSE_BUNDLE_FORMAT,
      title: rawTitle.slice(0, 80),
      ...(instructor ? { instructor: String(instructor).slice(0, 60) } : {}),
      color: sanitizeAvatarColor(color) || '#2563eb',
      announcements: pickTexts(announcementsThread),
      lectures,
      qa: pickTexts(qaThread),
      ...(notebook ? { notebook } : {}),
    };
  }

  const _nodeLang = () => (typeof window !== 'undefined' && window.ThreadsNodeLang ? window.ThreadsNodeLang : null);
  const SUPPORTED_TEX_MACROS = _nodeLang() && _nodeLang().SUPPORTED_TEX_MACROS
    ? _nodeLang().SUPPORTED_TEX_MACROS
    : new Set();

  function extractRailLabelKey(title) {
    const cleaned = String(title || '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
    if (!cleaned) return '';
    return cleaned.split(/\s+/).slice(0, 2).join(' ').toLowerCase();
  }

  function validateWorkspaceBundle(rawInput, { existingMediaIds = [], fallbackInstructor = '', instructorFp = '' } = {}) {
    const parsed = parseWorkspaceBundleJson(rawInput, { fallbackInstructor, instructorFp });
    if (!parsed.ok) {
      return {
        ok: false,
        valid: false,
        error: parsed.error,
        errors: [{ code: 'parse_error', message: parsed.error }],
        warnings: [],
        summary: null,
      };
    }

    const { bundle, stats, sourceFormat } = parsed;
    const errors = [];
    const warnings = [];
    const knownMedia = new Set(Array.isArray(existingMediaIds) ? existingMediaIds : []);
    for (const m of bundle.media || []) {
      if (m && m.id) knownMedia.add(m.id);
    }

    const threadTypes = { local: 0, verifiable: 0, broadcast: 0, collab: 0 };
    const nodeKinds = { message: 0, poll: 0, decision: 0, ledger: 0 };
    const features = {
      texMath: 0,
      cloze: 0,
      quiz: 0,
      jsCells: 0,
      appWidgets: 0,
      mermaidDiagrams: 0,
      embeds: 0,
      checklists: 0,
      tables: 0,
    };

    const railLabelCounts = new Map();
    let fragmentedWeekCount = 0;

    const scanTextCommon = (text, loc) => {
      const str = String(text || '');
      if (!str) return;
      const nl = _nodeLang();
      if (nl && nl.lintNodeMarkdown) {
        const res = nl.lintNodeMarkdown(str, { knownMediaIds: knownMedia });
        for (const err of res.errors) errors.push({ ...err, ...loc });
        for (const warn of res.warnings) warnings.push({ ...warn, ...loc });
        for (const key of Object.keys(features)) {
          features[key] += res.stats[key] || 0;
        }
        return;
      }
      for (const refId of extractReferencedMediaIds(str)) {
        if (!knownMedia.has(refId)) {
          errors.push({ code: 'missing_media_ref', ...loc, message: `Missing media reference: media:${refId}` });
        }
      }
    };

    for (let ti = 0; ti < bundle.threads.length; ti += 1) {
      const th = bundle.threads[ti];
      const thTitle = th.title || `Thread ${ti + 1}`;
      if (th.isBroadcast) threadTypes.broadcast += 1;
      else if (th.collabMode === 'append' || th.collabMode === 'edit') threadTypes.collab += 1;
      else if (th.verifiable) threadTypes.verifiable += 1;
      else threadTypes.local += 1;

      if (th.avatar) {
        warnings.push({
          code: 'emoji_avatar',
          threadIndex: ti,
          threadTitle: thTitle,
          message: `"${thTitle}" sets a custom avatar; omit avatar by default so the rail shows a 2-word title label`,
        });
      }

      const key = extractRailLabelKey(thTitle);
      if (key) {
        railLabelCounts.set(key, (railLabelCounts.get(key) || 0) + 1);
      }

      if (/^(?:week|lecture|module|chapter|unit)\s*\d+/i.test(thTitle.replace(/^[^\p{L}\p{N}]+/u, '').trim())) {
        fragmentedWeekCount += 1;
      }

      const msgs = Array.isArray(th.messages) ? th.messages : [];
      if (msgs.length === 0) {
        warnings.push({
          code: 'empty_thread',
          threadIndex: ti,
          threadTitle: thTitle,
          message: `"${thTitle}" has no messages`,
        });
      }

      for (let mi = 0; mi < msgs.length; mi += 1) {
        const m = msgs[mi];
        const kind = WORKSPACE_NODE_KINDS.includes(m.kind) ? m.kind : 'message';
        nodeKinds[kind] += 1;
        const loc = { threadIndex: ti, threadTitle: thTitle, nodeIndex: mi };
        const txt = String(m.text || '');
        scanTextCommon(txt, loc);

        if (kind === 'poll') {
          const pm = txt.match(/\[vote-options:([^\]]*)\]/i);
          if (pm) {
            const opts = pm[1].split('|').map((s) => s.trim()).filter(Boolean);
            if (opts.length < 2) {
              errors.push({
                code: 'empty_poll_options',
                ...loc,
                message: `Poll must define at least 2 options inside [vote-options:A|B]`,
              });
            }
          }
        } else if (kind === 'message' && txt.length > 240 && !/^#\s+/.test(txt.trim())) {
          warnings.push({
            code: 'missing_heading',
            ...loc,
            message: `Long node (${txt.length} chars) does not start with "# Heading" for collapsed preview & Outline`,
          });
        }
      }

      if (th.notebook) {
        if (typeof th.notebook.cheatsheet === 'string' && th.notebook.cheatsheet.trim()) {
          scanTextCommon(th.notebook.cheatsheet, { threadIndex: ti, threadTitle: thTitle, notebookTab: 'Cheatsheet' });
        }
        for (const tab of Array.isArray(th.notebook.tabs) ? th.notebook.tabs : []) {
          if (tab && typeof tab.content === 'string' && tab.content.trim()) {
            scanTextCommon(tab.content, { threadIndex: ti, threadTitle: thTitle, notebookTab: tab.title || 'Tab' });
          }
        }
      }
    }

    for (const [labelKey, count] of railLabelCounts.entries()) {
      if (count > 1) {
        warnings.push({
          code: 'duplicate_rail_label',
          message: `${count} threads share the same 2-word rail label "${labelKey}"`,
        });
      }
    }

    if (fragmentedWeekCount >= 5) {
      warnings.push({
        code: 'fragmented_weeks',
        message: `${fragmentedWeekCount} threads start with Week/Lecture/Module/Chapter/Unit N — group sequential lessons as nodes inside one thread instead`,
      });
    }

    const summary = {
      title: bundle.title,
      sourceFormat,
      threadCount: stats.threadCount,
      messageCount: stats.messageCount,
      notebookTabCount: stats.notebookTabCount,
      mediaCount: stats.mediaCount,
      threadTypes,
      nodeKinds,
      features,
    };

    return {
      ok: errors.length === 0,
      valid: errors.length === 0,
      sourceFormat,
      bundle,
      stats,
      summary,
      errors,
      warnings,
    };
  }

  function mergeNotebookPatch(existingSheetRec, incomingNotebook, now = Date.now()) {
    const prev = existingSheetRec && typeof existingSheetRec === 'object' ? existingSheetRec : {};
    const nb = incomingNotebook && typeof incomingNotebook === 'object' ? incomingNotebook : {};
    const prevSheetText = typeof prev.sheet === 'string' ? prev.sheet : '';
    const nextSheetText = typeof nb.cheatsheet === 'string' && nb.cheatsheet.trim()
      ? nb.cheatsheet.slice(0, 60000)
      : prevSheetText;

    const tabs = Array.isArray(prev.tabs)
      ? prev.tabs.map((t) => ({ ...t }))
      : [];
    for (let i = 0; i < (Array.isArray(nb.tabs) ? nb.tabs : []).length; i += 1) {
      const inc = nb.tabs[i];
      if (!inc || typeof inc !== 'object') continue;
      const title = String(inc.title || `Note ${tabs.length + 1}`).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40) || `Note ${tabs.length + 1}`;
      const content = String(inc.content || '').slice(0, 60000);
      const matchIdx = tabs.findIndex((t) => t && String(t.title || '').trim().toLowerCase() === title.toLowerCase());
      if (matchIdx !== -1) {
        tabs[matchIdx] = { ...tabs[matchIdx], title, content, updatedAt: now };
      } else {
        tabs.push({ id: `tab-${createId().slice(0, 12)}`, title, content, updatedAt: now });
      }
      if (tabs.length >= 24) break;
    }

    const prevLabels = sanitizeStudyHighlightLabels(prev.colorLabels);
    const incLabels = sanitizeStudyHighlightLabels(nb.colorLabels);
    const mergedLabels = { ...prevLabels, ...incLabels };
    const hasLabels = Object.keys(mergedLabels).length > 0;

    return {
      ...prev,
      sheet: nextSheetText,
      ...(tabs.length > 0 ? { tabs } : {}),
      ...(hasLabels ? { colorLabels: mergedLabels } : {}),
      updatedAt: now,
    };
  }

  function planWorkspaceMerge(existingThreads, incomingBundle, { resolveMessages = null } = {}) {
    const existingList = (Array.isArray(existingThreads) ? existingThreads : []).filter(
      (t) => t && !t.isContact && !t.contactMeta
    );
    const normTitle = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const matchedIds = new Set();
    const actions = [];
    const counts = {
      createdThreads: 0,
      updatedThreads: 0,
      revisedNodes: 0,
      appendedNodes: 0,
      unchangedNodes: 0,
      skippedReadOnly: 0,
    };

    for (const spec of (incomingBundle && Array.isArray(incomingBundle.threads) ? incomingBundle.threads : [])) {
      let target = null;
      if (spec.id) {
        target = existingList.find((t) => !matchedIds.has(t.id) && t.id === spec.id) || null;
      }
      if (!target) {
        const key = normTitle(spec.title);
        if (key) {
          target = existingList.find((t) => !matchedIds.has(t.id) && normTitle(t.title) === key) || null;
        }
      }
      if (!target) {
        actions.push({ action: 'create', spec });
        counts.createdThreads += 1;
        continue;
      }
      matchedIds.add(target.id);
      if ((target.sync && target.sync.readOnly) || target.sealed) {
        actions.push({ action: 'skip', reason: 'readOnly', threadId: target.id, title: spec.title });
        counts.skippedReadOnly += 1;
        continue;
      }
      const rawMsgs = typeof resolveMessages === 'function'
        ? (resolveMessages(target) || [])
        : (Array.isArray(target.messages) ? target.messages : []);
      const existingMsgs = rawMsgs.filter((m) => m && m.kind !== 'revision');
      const incomingMsgs = Array.isArray(spec.messages) ? spec.messages : [];
      const ops = [];
      for (let i = 0; i < incomingMsgs.length; i += 1) {
        const inc = incomingMsgs[i];
        const incText = String(inc && inc.text !== undefined ? inc.text : '').trim();
        if (!incText) continue;
        if (i < existingMsgs.length) {
          const curText = String(existingMsgs[i].text || '').trim();
          if (curText !== incText) {
            ops.push({ op: 'revise', nodeId: existingMsgs[i].id, text: incText });
            counts.revisedNodes += 1;
          } else {
            counts.unchangedNodes += 1;
          }
        } else {
          ops.push({ op: 'append', message: { ...inc, text: incText } });
          counts.appendedNodes += 1;
        }
      }
      actions.push({ action: 'update', threadId: target.id, thread: target, spec, ops });
      counts.updatedThreads += 1;
    }

    return { actions, counts };
  }

  function exportWorkspaceBundleFromThreads(threads, studyAnnotationsMap = {}, { title = '', resolveMessages = null, computeVoteSummary = null, schedule = null } = {}) {
    const list = (Array.isArray(threads) ? threads : []).filter(Boolean);
    const wsKey = getWorkspaceNotebookKey(list[0] && list[0].workspaceId);
    const wsSheetRec = studyAnnotationsMap && studyAnnotationsMap[wsKey] && studyAnnotationsMap[wsKey].__sheet__ && typeof studyAnnotationsMap[wsKey].__sheet__ === 'object'
      ? studyAnnotationsMap[wsKey].__sheet__
      : null;
    const formatSheetRec = (sheetRec) => {
      if (!sheetRec || typeof sheetRec !== 'object') return undefined;
      const colorLabels = sanitizeStudyHighlightLabels(sheetRec.colorLabels);
      const hasLabels = Object.keys(colorLabels).length > 0;
      const tabs = Array.isArray(sheetRec.tabs)
        ? sheetRec.tabs.map((t) => ({ title: t.title || 'Note', content: t.content || '' }))
        : [];
      const cheatsheet = typeof sheetRec.sheet === 'string' ? sheetRec.sheet : '';
      return (cheatsheet.trim() || tabs.length > 0 || hasLabels)
        ? {
            cheatsheet,
            tabs,
            ...(hasLabels ? { colorLabels } : {}),
          }
        : undefined;
    };
    const workspaceNotebook = formatSheetRec(wsSheetRec);
    const outThreads = list.map((th, idx) => {
      const rawMsgs = typeof resolveMessages === 'function'
        ? (resolveMessages(th) || [])
        : (Array.isArray(th.messages) ? th.messages.filter((m) => m && m.kind !== 'revision') : []);
      const messages = rawMsgs
        .filter((m) => m && typeof m.text === 'string' && m.text.trim())
        .map((m) => {
          const kind = WORKSPACE_NODE_KINDS.includes(m.kind) ? m.kind : 'message';
          const entry = { kind, text: m.text.trim() };
          if (kind === 'ledger' && m.ledger && typeof m.ledger === 'object') {
            const ledger = sanitizeLedgerPayload(m.ledger);
            if (ledger) entry.ledger = ledger;
          }
          if (kind === 'poll' && typeof computeVoteSummary === 'function') {
            const vs = computeVoteSummary(m, th.quorumSize || 0);
            if (vs && Array.isArray(vs.counts)) {
              entry.pollResults = {
                total: Number(vs.total) || 0,
                ...(vs.quorumSize > 0 ? { quorumSize: vs.quorumSize, quorumMet: Boolean(vs.quorumMet) } : {}),
                counts: vs.counts.map((c) => ({
                  label: c.label,
                  count: Number(c.count) || 0,
                  pct: Number(c.pct) || 0,
                })),
              };
            }
          }
          return entry;
        });
      const studyMap = studyAnnotationsMap && th.id ? studyAnnotationsMap[th.id] : null;
      const sheetRec = studyMap && studyMap.__sheet__ && typeof studyMap.__sheet__ === 'object' ? studyMap.__sheet__ : null;
      const notebook = formatSheetRec(sheetRec) || (idx === 0 ? workspaceNotebook : undefined);
      const avatar = sanitizeThreadAvatar(th.avatar);
      return {
        ...(th.id ? { id: String(th.id).slice(0, 64) } : {}),
        title: String(th.title || `Thread ${idx + 1}`).slice(0, 80),
        color: sanitizeAvatarColor(th.color) || WORKSPACE_DEFAULT_COLORS[idx % WORKSPACE_DEFAULT_COLORS.length],
        ...(avatar ? { avatar } : {}),
        pinned: Boolean(th.pinned),
        verifiable: Boolean(th.verifiable),
        ...(th.isBroadcast ? { isBroadcast: true } : {}),
        ...(th.collabMode === 'append' || th.collabMode === 'edit' ? { collabMode: th.collabMode } : {}),
        messages,
        ...(notebook ? { notebook } : {}),
      };
    });
    const cleanTitle = String(title || (outThreads.length === 1 ? outThreads[0].title : 'Threads Workspace'))
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .trim()
      .slice(0, 80) || 'Threads Workspace';
    const cleanSchedule = window.ThreadsCourseSchedule && window.ThreadsCourseSchedule.sanitizeCourseSchedule
      ? window.ThreadsCourseSchedule.sanitizeCourseSchedule(schedule)
      : null;
    return {
      format: WORKSPACE_BUNDLE_FORMAT,
      title: cleanTitle,
      threads: outThreads,
      ...(workspaceNotebook ? { notebook: workspaceNotebook } : {}),
      ...(cleanSchedule ? { schedule: cleanSchedule } : {}),
    };
  }

  function buildAiTeacherPrompt(topicHint = '', siteUrl = 'https://max-dtu.github.io/threads/') {
    const cleanTopic = String(topicHint || '').trim() || '<YOUR TOPIC, e.g. Machine Learning (10 lectures with 10 labs & exam prep)>';
    const base = String(siteUrl || 'https://max-dtu.github.io/threads/').replace(/\/[^/]*$/, '/');
    return [
      `Build a complete Threads workspace bundle for: ${cleanTopic}`,
      `Format guide: ${base}llms.txt (schema: ${base}workspace-schema.json)`,
      '',
      'Return ONLY ONE valid JSON code block matching "threads-workspace-v1":',
      '{',
      '  "format": "threads-workspace-v1",',
      '  "title": "Workspace Title",',
      '  "threads": [',
      '    {',
      '      "title": "Announcements",',
      '      "color": "#2563eb",',
      '      "pinned": true,',
      '      "verifiable": true,',
      '      "isBroadcast": true,',
      '      "messages": ["# Welcome\\n\\nSchedule, grading & office hours."]',
      '    },',
      '    {',
      '      "title": "Lectures & Labs",',
      '      "color": "#6366f1",',
      '      "verifiable": true,',
      '      "isBroadcast": true,',
      '      "messages": [',
      '        "# Lecture 1 — Topic\\n\\nUse $math$, $$blocks$$, {{cloze blanks}}, Quiz: checklists, and runnable ```js cells.",',
      '        "# Lab 1 — Exercises\\n\\n## Tasks\\n- [ ] Task 1",',
      '        "# Lecture 2 — Next Topic\\n\\nKeep all lectures & labs as ordered nodes in this one thread."',
      '      ],',
      '      "notebook": {',
      '        "cheatsheet": "# Cheatsheet\\n\\nKey formulas & {{active recall}} prompts.",',
      '        "tabs": [{ "title": "Glossary", "content": "# Glossary\\n\\n- **Term**: Definition." }],',
      '        "colorLabels": { "yellow": "Core Idea", "pink": "Exam Focus" }',
      '      }',
      '    },',
      '    {',
      '      "title": "Q&A & Polls",',
      '      "color": "#10b981",',
      '      "verifiable": true,',
      '      "collabMode": "append",',
      '      "messages": [',
      '        "# Q&A\\nTag questions with #week1, #lab1, or #exam.",',
      '        { "kind": "poll", "text": "[vote-options:Got it!|Need an example|Slow down]\\nHow is the pace?" }',
      '      ]',
      '    }',
      '  ]',
      '}',
      '',
      'Rules:',
      '- Group by stream/role, not by week/item: keep Lecture 1, Lab 1 ... Lecture 10, Lab 10 as ordered nodes inside ONE "Lectures & Labs" thread so students get one continuous stream and one unified My Notebook. Only add extra threads when the purpose or permissions differ (e.g. Project & Exam).',
      '- Omit "avatar" by default so the compact rail shows readable 2-word title labels instead of emojis (Threads already displays a bottom-right scope badge).',
      '- Make the first 2 words of each thread title distinct (e.g. "Announcements", "Lectures & Labs", "Q&A & Polls") — do not repeat the course name prefix on every title.',
      '- Message kinds: "message" (default), "poll", "decision", or "ledger" (on verifiable threads).',
      '- Use plain Markdown with TeX math ($inline$, $$block$$), {{cloze}} active-recall blanks, Quiz: checkboxes (- [x] correct / - [ ] wrong), ```mermaid diagrams, runnable ```js code cells, and ```app interactive HTML/CSS/JS mini-apps (simulators, visualizers, interactive drills; supports <!-- title: ... --> and <!-- height: 160-900 -->) where helpful.',
      '- Start every node with `# Heading` + a 1–2 sentence overview (bubbles land collapsed showing the title and first ~2 lines, and headings power Outline navigation). Bare YouTube/Vimeo URLs on their own line auto-render as playable video cards.',
      '- Optional offline files via top-level media[] (images, video, audio, PDF, CSV, JSON, text; max 15 MB each; SVG/HTML blocked): reference with ![clip.mp4](media:<id>) or [data.csv](media:<id>).',
      '- Output valid JSON only so I can paste it straight into Threads.',
    ].join('\n');
  }

  function extractMediaIdAtCursor(text, cursorPos) {
    const str = String(text || '');
    if (!str) return null;
    const rawPos = typeof cursorPos === 'number' && Number.isFinite(cursorPos) ? cursorPos : str.length;
    const pos = Math.max(0, Math.min(str.length, rawPos));
    const lineStart = str.lastIndexOf('\n', pos - 1) + 1;
    const nextNl = str.indexOf('\n', pos);
    const lineEnd = nextNl === -1 ? str.length : nextNl;
    const line = str.slice(lineStart, lineEnd);
    const relPos = pos - lineStart;
    const re = /!\[[^\]]*\]\(media:([^\s)]+)\)/g;
    let firstId = null;
    let m;
    while ((m = re.exec(line)) !== null) {
      if (!firstId) firstId = m[1];
      const mStart = m.index;
      const mEnd = m.index + m[0].length;
      if (relPos >= mStart && relPos <= mEnd) return m[1];
    }
    return firstId;
  }

  function extractInlineTags(text) {
    const str = String(text || '');
    const seen = new Set();
    const out = [];
    const re = /(?:^|[\s(])(#[a-zA-Z][\w-]{0,31})/g;
    let m;
    while ((m = re.exec(str)) !== null) {
      const tag = m[1].toLowerCase();
      if (!seen.has(tag)) {
        seen.add(tag);
        out.push(tag);
      }
    }
    return out;
  }

  function searchWorkspace(threads, query, { resolveMessages = null, limit = 50, allowThreads = null } = {}) {
    const cleanQuery = String(query || '').trim();
    const maxResults = Math.max(1, Math.min(200, Number(limit) || 50));
    const list = (Array.isArray(threads) ? threads : []).filter(
      (t) => t && isThreadAllowedForScope(t, allowThreads)
    );
    if (!cleanQuery) {
      return { query: '', totalMatches: 0, results: [] };
    }
    const qLower = cleanQuery.toLowerCase();
    const isWiki = qLower.startsWith('[[') && qLower.endsWith(']]') && qLower.length > 4;
    const wikiNeedle = isWiki ? qLower.slice(2, -2).trim() : '';
    const isTag = qLower.startsWith('#') && qLower.length > 1;
    const results = [];
    let totalMatches = 0;

    const buildSnippet = (src, needle) => {
      const text = String(src || '').replace(/\s+/g, ' ').trim();
      if (text.length <= 180) return text;
      const idx = text.toLowerCase().indexOf(needle.toLowerCase());
      if (idx === -1) return `${text.slice(0, 177).trim()}…`;
      const start = Math.max(0, idx - 60);
      const end = Math.min(text.length, idx + needle.length + 100);
      return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
    };

    for (const th of list) {
      const thTitle = String(th.title || 'Untitled Thread');
      const rawMsgs = typeof resolveMessages === 'function'
        ? (resolveMessages(th) || [])
        : (Array.isArray(th.messages) ? th.messages.filter((m) => m && m.kind !== 'revision') : []);
      const msgs = rawMsgs.filter((m) => m && m.kind !== 'revision');

      for (const m of msgs) {
        const text = String(m.text || '');
        const lower = text.toLowerCase();
        const tags = extractInlineTags(text);
        let matched = false;
        let needle = qLower;
        if (isWiki) {
          needle = `[[${wikiNeedle}]]`;
          matched = lower.includes(needle) || lower.includes(`[[${wikiNeedle}|`);
        } else if (isTag) {
          matched = tags.includes(qLower);
        } else {
          matched = lower.includes(qLower) || thTitle.toLowerCase().includes(qLower);
        }
        if (matched) {
          totalMatches += 1;
          if (results.length < maxResults) {
            results.push({
              threadId: th.id,
              threadTitle: thTitle,
              nodeId: m.id,
              kind: m.kind || 'message',
              createdAt: Number(m.createdAt) || 0,
              snippet: buildSnippet(text, needle),
              matchedTags: isTag ? [qLower] : tags.slice(0, 5),
            });
          }
        }
      }
      if (msgs.length === 0 && !isTag && !isWiki && thTitle.toLowerCase().includes(qLower)) {
        totalMatches += 1;
        if (results.length < maxResults) {
          results.push({
            threadId: th.id,
            threadTitle: thTitle,
            nodeId: null,
            kind: 'thread',
            createdAt: Number(th.updatedAt) || Number(th.createdAt) || 0,
            snippet: thTitle,
            matchedTags: [],
          });
        }
      }
    }
    return { query: cleanQuery, totalMatches, results };
  }

  function buildThreadSummary(thread, studyAnnotationsMap = {}, { resolveMessages = null, computeVoteSummary = null, computeLedgerSummary = null } = {}) {
    if (!thread) return null;
    const rawMsgs = typeof resolveMessages === 'function'
      ? (resolveMessages(thread) || [])
      : (Array.isArray(thread.messages) ? thread.messages.filter((m) => m && m.kind !== 'revision') : []);
    const msgs = rawMsgs.filter((m) => m && m.kind !== 'revision');
    const type = thread.isGroup
      ? 'group'
      : thread.isContact
        ? 'dm'
        : thread.isBroadcast
          ? 'broadcast'
          : (thread.collabMode === 'append' || thread.collabMode === 'edit')
            ? 'collab'
            : thread.verifiable
              ? 'verifiable'
              : 'local';

    const headings = [];
    const tagSet = new Set();
    const polls = [];
    const decisions = [];

    for (let i = 0; i < msgs.length; i += 1) {
      const m = msgs[i];
      const txt = String(m.text || '').trim();
      const firstHeading = txt.match(/^#+\s+(.+)$/m);
      const firstLine = txt.split('\n').map((l) => l.trim()).find(Boolean) || '';
      const headingText = (firstHeading ? firstHeading[1] : firstLine).replace(/[`*_]/g, '').trim().slice(0, 80);
      if (headingText && headings.length < 100) {
        headings.push({ nodeId: m.id, title: headingText });
      }
      for (const tg of extractInlineTags(txt)) tagSet.add(tg);

      if (m.kind === 'poll' && typeof computeVoteSummary === 'function') {
        const vs = computeVoteSummary(m, thread.quorumSize || 0);
        if (vs && Array.isArray(vs.counts)) {
          polls.push({
            nodeId: m.id,
            prompt: String(vs.promptText || headingText || 'Poll').slice(0, 140),
            total: Number(vs.total) || 0,
            ...(vs.quorumSize > 0 ? { quorumSize: vs.quorumSize, quorumMet: Boolean(vs.quorumMet) } : {}),
            counts: vs.counts.map((c) => ({
              label: c.label,
              count: Number(c.count) || 0,
              pct: Number(c.pct) || 0,
            })),
          });
        }
      } else if (m.kind === 'decision') {
        decisions.push({
          nodeId: m.id,
          text: txt.slice(0, 240),
          createdAt: Number(m.createdAt) || 0,
        });
      }
    }

    const ledger = (thread.verifiable && typeof computeLedgerSummary === 'function')
      ? (computeLedgerSummary(thread) || [])
      : [];

    const tMap = studyAnnotationsMap && thread.id ? studyAnnotationsMap[thread.id] : null;
    const sheetRec = tMap && tMap.__sheet__ && typeof tMap.__sheet__ === 'object' ? tMap.__sheet__ : null;
    const tabTitles = sheetRec && Array.isArray(sheetRec.tabs)
      ? sheetRec.tabs.map((t) => String((t && t.title) || 'Note'))
      : [];

    return {
      id: thread.id,
      title: String(thread.title || 'Untitled Thread'),
      type,
      pinned: Boolean(thread.pinned),
      readOnly: Boolean(thread.sync && thread.sync.readOnly),
      messageCount: msgs.length,
      updatedAt: Number(thread.updatedAt) || Number(thread.createdAt) || 0,
      headings,
      tags: Array.from(tagSet).slice(0, 60),
      polls,
      ledger,
      decisions,
      notebook: {
        hasCheatsheet: Boolean(sheetRec && typeof sheetRec.sheet === 'string' && sheetRec.sheet.trim()),
        tabCount: tabTitles.length,
        tabTitles,
      },
    };
  }

  function buildWorkspaceFromMarkdown(markdown, { title = '', fileName = '', type = 'broadcast', color = '#2563eb', media = [] } = {}) {
    const body = String(markdown || '').trim();
    const headingMatch = body.match(/^#\s+(.+)$/m);
    const baseFromFile = String(fileName || '')
      .replace(/^.*[\\/]/, '')
      .replace(/\.(md|markdown|txt)$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    const cleanTitle = String(title || (headingMatch && headingMatch[1]) || baseFromFile || 'Shared Report')
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .trim()
      .slice(0, 80) || 'Shared Report';
    const rawType = String(type || 'broadcast').trim().toLowerCase();
    const threadType = ['local', 'verifiable', 'broadcast', 'collab'].includes(rawType) ? rawType : 'broadcast';
    const thread = {
      title: cleanTitle,
      type: threadType,
      color: sanitizeAvatarColor(color) || '#2563eb',
      verifiable: threadType !== 'local',
      ...(threadType === 'broadcast' ? { isBroadcast: true } : {}),
      ...(threadType === 'collab' ? { collabMode: 'append' } : {}),
      messages: body ? [body] : [],
    };
    return {
      format: WORKSPACE_BUNDLE_FORMAT,
      title: cleanTitle,
      threads: [thread],
      ...(Array.isArray(media) && media.length > 0 ? { media } : {}),
    };
  }

  const api = {
    DEFAULT_WORKSPACE_ID,
    DEFAULT_WORK_WORKSPACE_ID,
    WORKSPACE_NOTEBOOK_PREFIX,
    WORKSPACE_PRESETS,
    sanitizeWorkspaces,
    ensureWorkspacesState,
    getThreadWorkspaceId,
    getWorkspaceNotebookKey,
    migrateLegacyNotebooksToWorkspaces,
    filterThreadsByWorkspace,
    isClusterUnused,
    STUDY_HIGHLIGHT_COLORS,
    STUDY_SRS_INTERVAL_DAYS,
    DEFAULT_STUDY_HIGHLIGHT_LABELS,
    sanitizeStudyHighlightLabels,
    resolveStudyHighlightLabels,
    sanitizeStudySrs,
    computeNextSrsState,
    orderStudyFlashcardsBySrs,
    searchStudyNotebook,
    sanitizeStudyAnnotations,
    hasStudyAnnotation,
    matchesStudyFilter,
    extractDocOutline,
    computeDocStats,
    buildStudySheetMarkdown,
    buildClusterHighlightsMarkdown,
    buildStudyFlashcards,
    buildClassroomPackSpec,
    COURSE_BUNDLE_FORMAT,
    WORKSPACE_BUNDLE_FORMAT,
    ALLOWED_WORKSPACE_MEDIA_MIMES,
    isAllowedWorkspaceMediaMime,
    inferMimeFromFilename,
    stripDataUrlBase64,
    sanitizeWorkspaceMediaItem,
    extractReferencedMediaIds,
    rewriteMediaReferences,
    THREADS_CAPABILITIES,
    sanitizeBundleNotebook,
    sanitizeCourseBundle,
    sanitizeWorkspaceBundle,
    courseBundleToWorkspaceBundle,
    parseCourseBundleJson,
    parseWorkspaceBundleJson,
    buildCoursePackSpecsFromBundle,
    exportCourseBundleFromThreads,
    SUPPORTED_TEX_MACROS,
    NODE_LANGUAGE_SPEC: _nodeLang() ? _nodeLang().NODE_LANGUAGE_SPEC : null,
    buildNodeLanguageMarkdown: (...args) => (_nodeLang() ? _nodeLang().buildNodeLanguageMarkdown(...args) : ''),
    buildNodeLanguagePrompt: (...args) => (_nodeLang() ? _nodeLang().buildNodeLanguagePrompt(...args) : ''),
    lintNodeMarkdown: (...args) => (_nodeLang() ? _nodeLang().lintNodeMarkdown(...args) : { ok: true, errors: [], warnings: [], stats: {} }),
    validateWorkspaceBundle,
    mergeNotebookPatch,
    planWorkspaceMerge,
    exportWorkspaceBundleFromThreads,
    buildAiTeacherPrompt,
    extractMediaIdAtCursor,
    searchWorkspace,
    buildThreadSummary,
    buildWorkspaceFromMarkdown,
  };

  function isClusterUnused(state, wsId) {
    if (!state || !wsId || wsId === 'personal') return false;
    const list = ensureWorkspacesState(state).workspaces;
    if (!list.some((w) => w && w.id === wsId)) return false;
    const threads = Array.isArray(state.threads) ? state.threads : [];
    for (const t of threads) {
      if (!t) continue;
      if (getThreadWorkspaceId(t, list) !== wsId) continue;
      if (!t.isStudyThread) return false;
      const msgs = Array.isArray(t.messages) ? t.messages : [];
      if (msgs.some((m) => m && (
        String(m.text || '').trim().length > 0 ||
        (Array.isArray(m.attachments) && m.attachments.length > 0)
      ))) {
        return false;
      }
    }
    const nbKey = getWorkspaceNotebookKey(wsId);
    const sheetRec = state.studyAnnotations && state.studyAnnotations[nbKey] && state.studyAnnotations[nbKey].__sheet__;
    if (sheetRec && typeof sheetRec === 'object') {
      if (typeof sheetRec.sheet === 'string' && sheetRec.sheet.trim().length > 0) return false;
      if (Array.isArray(sheetRec.tabs) && sheetRec.tabs.some((tab) => tab && String(tab.content || '').trim().length > 0)) {
        return false;
      }
    }
    return true;
  }

  window.ThreadsWorkspaceDomain = api;
  if (window.ThreadsDomain) {
    Object.assign(window.ThreadsDomain, api);
  }
})();
