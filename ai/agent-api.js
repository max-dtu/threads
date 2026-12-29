(() => {
  'use strict';

  // Programmatic browser-agent API (window.ThreadsAgent) + optional WebMCP
  // tool registration derived from the single THREADS_CAPABILITIES registry
  // in core/domain.js so humans and AI agents share full feature parity.

  let hooks = null;
  let webMcpRegistered = false;

  const EXAMPLE_WORKSPACE_BUNDLE = {
    format: 'threads-workspace-v1',
    title: 'Sample ML Workspace',
    threads: [
      {
        title: 'Announcements',
        color: '#2563eb',
        pinned: true,
        verifiable: true,
        isBroadcast: true,
        messages: ['# Welcome\n\nSchedule and office hours.'],
      },
      {
        title: 'Lectures & Labs',
        color: '#6366f1',
        verifiable: true,
        isBroadcast: true,
        messages: [
          '# Lecture 1 — Intro\n\nKey term: {{active recall}}.\n\n```js\nconsole.log("Hello, workspace!");\n42\n```',
          '# Lab 1 — Practice\n\n- [ ] Complete exercise 1',
        ],
        notebook: {
          cheatsheet: '# Cheatsheet\n\n- Core concept: {{remember this}}',
          tabs: [{ title: 'Glossary', content: '# Terms\n\n- **Node**: A lecture or lab card.' }],
          colorLabels: { yellow: 'Core Idea', pink: 'Exam Focus' },
        },
      },
      {
        title: 'Q&A & Polls',
        color: '#10b981',
        verifiable: true,
        collabMode: 'append',
        messages: [
          '# Q&A\nAsk questions with #week1.',
          { kind: 'poll', text: '[vote-options:Got it!|Need example|Slow down]\nHow is the pace?' },
        ],
      },
    ],
  };

  const EXAMPLE_COURSE_BUNDLE = {
    format: 'threads-course-v1',
    title: 'Sample Course 101',
    instructor: 'AI Teacher',
    color: '#2563eb',
    announcements: ['# Welcome\n\nSchedule and office hours.'],
    lectures: [
      {
        title: 'Lecture 1 — Intro',
        markdown: '# Lecture 1 — Intro\n\nKey term: {{active recall}}.',
        lab: {
          title: 'Lab 1 — Practice',
          markdown: '# Lab 1 — Practice\n\n- [ ] Complete exercise 1',
        },
      },
    ],
    qa: ['# Q&A\nAsk questions with #week1.'],
    notebook: {
      cheatsheet: '# Cheatsheet\n\n- Core concept: {{remember this}}',
      tabs: [{ title: 'Glossary', content: '# Terms\n\n- **Node**: A lecture or lab card.' }],
    },
  };

  function getSiteUrl() {
    if (hooks && typeof hooks.getSiteUrl === 'function') return hooks.getSiteUrl();
    if (typeof window !== 'undefined' && window.location) {
      return `${window.location.origin}${window.location.pathname}`;
    }
    return 'https://max-dtu.github.io/threads/';
  }

  function getBaseUrl() {
    return getSiteUrl().replace(/\/[^/]*$/, '/');
  }

  function getRegistry() {
    return (typeof window !== 'undefined' && window.ThreadsDomain && window.ThreadsDomain.THREADS_CAPABILITIES) || null;
  }

  function describe() {
    const reg = getRegistry();
    const base = getBaseUrl();
    const state = hooks && typeof hooks.getState === 'function' ? hooks.getState() : null;
    const threads = state && Array.isArray(state.threads) ? state.threads.filter(Boolean) : [];
    const canUndoLastImport = Boolean(
      hooks && typeof hooks.hasUndoableImport === 'function' && hooks.hasUndoableImport()
    );
    return {
      version: (reg && reg.version) || '2.0',
      siteUrl: getSiteUrl(),
      llmsUrl: `${base}llms.txt`,
      nodeLangUrl: `${base}node-lang.md`,
      workspaceSchemaUrl: `${base}workspace-schema.json`,
      courseSchemaUrl: `${base}course-schema.json`,
      capabilities: reg || {
        version: '2.0',
        workspaceFormat: 'threads-workspace-v1',
        legacyCourseFormat: 'threads-course-v1',
      },
      runtime: {
        initialized: Boolean(hooks),
        threadCount: threads.length,
        activeThreadId: (state && state.activeThreadId) || null,
        canUndoLastImport,
      },
    };
  }

  function getCapabilities() {
    const reg = getRegistry();
    const base = getBaseUrl();
    return {
      version: (reg && reg.version) || '2.0',
      format: (reg && reg.workspaceFormat) || 'threads-workspace-v1',
      legacyFormat: (reg && reg.legacyCourseFormat) || 'threads-course-v1',
      llmsUrl: `${base}llms.txt`,
      nodeLangUrl: `${base}node-lang.md`,
      workspaceSchemaUrl: `${base}workspace-schema.json`,
      schemaUrl: `${base}course-schema.json`,
      features: reg ? reg.markdownFeatures.map((f) => f.id) : [],
      slashCommands: reg ? reg.slashCommands.slice() : [],
      methods: reg ? reg.agentMethods.map((m) => m.name) : [],
    };
  }

  function getSchema(topicHint = '') {
    const prompt = typeof window !== 'undefined' && window.ThreadsDomain && window.ThreadsDomain.buildAiTeacherPrompt
      ? window.ThreadsDomain.buildAiTeacherPrompt(topicHint, getSiteUrl())
      : '';
    const reg = getRegistry();
    return {
      format: (reg && reg.workspaceFormat) || 'threads-workspace-v1',
      legacyFormat: (reg && reg.legacyCourseFormat) || 'threads-course-v1',
      prompt,
      example: EXAMPLE_WORKSPACE_BUNDLE,
      legacyExample: EXAMPLE_COURSE_BUNDLE,
    };
  }

  function getNodeLanguage(topicHint = '') {
    const base = getBaseUrl();
    const nl = typeof window !== 'undefined' && window.ThreadsNodeLang ? window.ThreadsNodeLang : null;
    const spec = nl ? nl.NODE_LANGUAGE_SPEC : null;
    return {
      name: (spec && spec.name) || 'The Node Language',
      version: (spec && spec.version) || '1.0',
      url: `${base}${(spec && spec.specFile) || 'node-lang.md'}`,
      spec,
      markdown: nl && nl.buildNodeLanguageMarkdown ? nl.buildNodeLanguageMarkdown(getSiteUrl()) : '',
      prompt: nl && nl.buildNodeLanguagePrompt ? nl.buildNodeLanguagePrompt(topicHint, getSiteUrl()) : '',
    };
  }

  function validateWorkspace(bundleOrJson) {
    if (typeof window === 'undefined' || !window.ThreadsDomain || !window.ThreadsDomain.validateWorkspaceBundle) {
      return { ok: false, valid: false, error: 'Validator unavailable', errors: [], warnings: [], summary: null };
    }
    return window.ThreadsDomain.validateWorkspaceBundle(bundleOrJson);
  }

  function listThreads() {
    const state = hooks && typeof hooks.getState === 'function' ? hooks.getState() : null;
    if (!state || !Array.isArray(state.threads)) return [];
    return state.threads
      .filter(Boolean)
      .map((t) => ({
        id: t.id,
        title: t.title || 'Untitled Thread',
        color: t.color || null,
        avatar: t.avatar || null,
        pinned: Boolean(t.pinned),
        verifiable: Boolean(t.verifiable),
        isBroadcast: Boolean(t.isBroadcast),
        collabMode: t.collabMode || '',
        readOnly: Boolean(t.sync && t.sync.readOnly),
        messageCount: Array.isArray(t.messages) ? t.messages.length : 0,
        updatedAt: Number(t.updatedAt) || 0,
      }));
  }

  function getThread(threadId) {
    if (!hooks || typeof hooks.getThread !== 'function') return null;
    return hooks.getThread(threadId);
  }

  function getThreadSummary(threadId) {
    if (!hooks || typeof hooks.getThreadSummary !== 'function') return null;
    return hooks.getThreadSummary(threadId);
  }

  function search(query, opts = {}) {
    if (hooks && typeof hooks.search === 'function') {
      return hooks.search(query, opts);
    }
    const state = hooks && typeof hooks.getState === 'function' ? hooks.getState() : null;
    if (typeof window !== 'undefined' && window.ThreadsDomain && window.ThreadsDomain.searchWorkspace && state) {
      return window.ThreadsDomain.searchWorkspace(state.threads || [], query, opts);
    }
    return { query: String(query || '').trim(), totalMatches: 0, results: [] };
  }

  function getNotebook(threadId) {
    if (!hooks || typeof hooks.getNotebook !== 'function') return null;
    return hooks.getNotebook(threadId);
  }

  async function createThread(spec) {
    if (!hooks || typeof hooks.createThread !== 'function') {
      return { ok: false, error: 'ThreadsAgent is not initialized yet' };
    }
    return hooks.createThread(spec);
  }

  async function updateThread(threadId, patch) {
    if (!hooks || typeof hooks.updateThread !== 'function') {
      return { ok: false, error: 'ThreadsAgent is not initialized yet' };
    }
    return hooks.updateThread(threadId, patch);
  }

  async function addNode(threadId, nodeOrMarkdown) {
    if (!hooks || typeof hooks.addNodeToThread !== 'function') {
      return { ok: false, error: 'ThreadsAgent is not initialized yet' };
    }
    return hooks.addNodeToThread(threadId, nodeOrMarkdown);
  }

  async function editNode(threadId, nodeId, text) {
    if (!hooks || typeof hooks.editNodeInThread !== 'function') {
      return { ok: false, error: 'ThreadsAgent is not initialized yet' };
    }
    return hooks.editNodeInThread(threadId, nodeId, text);
  }

  async function addMedia(spec) {
    if (!hooks || typeof hooks.addMedia !== 'function') {
      return { ok: false, error: 'ThreadsAgent is not initialized yet' };
    }
    return hooks.addMedia(spec);
  }

  async function setNotebookTab(threadId, spec) {
    if (!hooks || typeof hooks.setNotebookTab !== 'function') {
      return { ok: false, error: 'ThreadsAgent is not initialized yet' };
    }
    return hooks.setNotebookTab(threadId, spec);
  }

  async function setHighlightLabels(threadId, labels) {
    if (!hooks || typeof hooks.setHighlightLabels !== 'function') {
      return { ok: false, error: 'ThreadsAgent is not initialized yet' };
    }
    return hooks.setHighlightLabels(threadId, labels);
  }

  async function reportFeatureRequest(spec) {
    const promptText = 'Threads does not support this yet. Do you want me to report a feature request?';
    if (!spec || spec.ownerConfirmed !== true) {
      return { ok: false, needsConfirmation: true, prompt: promptText };
    }
    if (!hooks || typeof hooks.reportFeatureRequest !== 'function') {
      return { ok: false, error: 'ThreadsAgent is not initialized yet' };
    }
    return hooks.reportFeatureRequest(spec);
  }

  function evaluateAidRequestTrust(textOrThreadId, opts = {}) {
    if (typeof window === 'undefined' || !window.ThreadsDomain || !window.ThreadsDomain.evaluateAidRequestTrust) {
      return { ok: false, error: 'Trust evaluator unavailable' };
    }
    let text = String(textOrThreadId || '');
    const state = hooks && typeof hooks.getState === 'function' ? hooks.getState() : null;
    const th = state && Array.isArray(state.threads)
      ? state.threads.find((t) => t && t.id === textOrThreadId)
      : null;
    let fallbackTitle = '';
    if (th) {
      fallbackTitle = th.title || '';
      const firstMsg = (th.messages || []).find((m) => m && m.kind !== 'system' && m.kind !== 'revision' && String(m.text || '').trim());
      text = firstMsg ? String(firstMsg.text) : '';
    }
    return {
      ok: true,
      ...window.ThreadsDomain.evaluateAidRequestTrust(text, {
        category: opts.category || (th && th.listingCategory) || 'equipment',
        fallbackTitle,
        locationOverride: opts.locationOverride || '',
      }),
    };
  }

  async function publishBrowseListing(threadId, opts = {}) {
    if (!opts || opts.ownerConfirmed !== true) {
      return {
        ok: false,
        needsConfirmation: true,
        prompt: 'Please confirm with the requester before publishing this listing publicly to Browse.',
      };
    }
    if (!hooks || typeof hooks.publishBrowseListing !== 'function') {
      return { ok: false, error: 'ThreadsAgent is not initialized yet' };
    }
    return hooks.publishBrowseListing(threadId, opts);
  }

  async function importWorkspace(bundleOrJson, opts = {}) {
    if (!hooks || typeof hooks.importWorkspaceBundle !== 'function') {
      return { ok: false, error: 'ThreadsAgent is not initialized yet' };
    }
    return hooks.importWorkspaceBundle(bundleOrJson, opts);
  }

  function exportWorkspace(threadIds) {
    if (!hooks || typeof hooks.exportWorkspaceBundle !== 'function') {
      return null;
    }
    return hooks.exportWorkspaceBundle(threadIds);
  }

  async function shareWorkspace(threadIds, opts = {}) {
    if (!hooks || typeof hooks.shareWorkspace !== 'function') {
      return { ok: false, error: 'ThreadsAgent is not initialized yet' };
    }
    return hooks.shareWorkspace(threadIds, opts);
  }

  async function undoLastImport() {
    if (!hooks || typeof hooks.undoLastImport !== 'function') {
      return { ok: false, error: 'ThreadsAgent is not initialized yet' };
    }
    return hooks.undoLastImport();
  }

  async function importCourse(bundleOrJson, opts = {}) {
    if (!hooks || typeof hooks.importCourseBundle !== 'function') {
      return { ok: false, error: 'ThreadsAgent is not initialized yet' };
    }
    return hooks.importCourseBundle(bundleOrJson, opts);
  }

  function exportCourse(threadId) {
    if (!hooks || typeof hooks.exportCourseForThread !== 'function') {
      return null;
    }
    return hooks.exportCourseForThread(threadId);
  }

  function registerWebMcpTools() {
    if (webMcpRegistered) return;
    if (typeof navigator === 'undefined' || !navigator.modelContext || typeof navigator.modelContext.registerTool !== 'function') {
      return;
    }
    webMcpRegistered = true;
    const tools = [
      {
        name: 'threads_describe',
        description: 'Return the live Threads capabilities manifest (threads-workspace-v1, Markdown features, slash commands, methods, safety boundary).',
        inputSchema: { type: 'object', properties: {} },
        execute: async () => describe(),
      },
      {
        name: 'threads_get_course_schema',
        description: 'Return the Threads workspace/course schemas, AI prompt, and example JSON bundles.',
        inputSchema: { type: 'object', properties: { topic: { type: 'string' } } },
        execute: async (input) => getSchema((input && input.topic) || ''),
      },
      {
        name: 'threads_list_threads',
        description: 'List threads currently stored in this Threads workspace.',
        inputSchema: { type: 'object', properties: {} },
        execute: async () => ({ threads: listThreads() }),
      },
      {
        name: 'threads_get_thread',
        description: 'Read a thread and its resolved message nodes.',
        inputSchema: { type: 'object', properties: { threadId: { type: 'string' } }, required: ['threadId'] },
        execute: async (input) => getThread(input && input.threadId),
      },
      {
        name: 'threads_get_thread_summary',
        description: 'Return a token-efficient structured summary of a thread (headings, tags, anonymized poll tallies, ledger balances, decisions, notebook tabs).',
        inputSchema: { type: 'object', properties: { threadId: { type: 'string' } }, required: ['threadId'] },
        execute: async (input) => getThreadSummary(input && input.threadId),
      },
      {
        name: 'threads_search',
        description: 'Search across threads and nodes by text, #tag, or [[wikilink]] and return compact snippets.',
        inputSchema: {
          type: 'object',
          properties: { query: { type: 'string' }, limit: { type: 'number' } },
          required: ['query'],
        },
        execute: async (input) => search(input && input.query, { limit: input && input.limit }),
      },
      {
        name: 'threads_get_notebook',
        description: 'Read a thread\'s My Notebook (cheatsheet, tabs, colorLabels, highlightsCount).',
        inputSchema: { type: 'object', properties: { threadId: { type: 'string' } }, required: ['threadId'] },
        execute: async (input) => getNotebook(input && input.threadId),
      },
      {
        name: 'threads_create_thread',
        description: 'Create a single thread with full metadata and optional starter messages and notebook.',
        inputSchema: { type: 'object', properties: { spec: { type: 'object' } }, required: ['spec'] },
        execute: async (input) => createThread(input && input.spec),
      },
      {
        name: 'threads_update_thread',
        description: 'Update a thread\'s title, color, avatar, or pinned state.',
        inputSchema: {
          type: 'object',
          properties: { threadId: { type: 'string' }, patch: { type: 'object' } },
          required: ['threadId', 'patch'],
        },
        execute: async (input) => updateThread(input && input.threadId, input && input.patch),
      },
      {
        name: 'threads_add_node',
        description: 'Append a Markdown lesson, lab, announcement, or typed node (poll/decision/ledger) to a writable thread.',
        inputSchema: {
          type: 'object',
          properties: {
            threadId: { type: 'string' },
            node: { oneOf: [{ type: 'string' }, { type: 'object' }] },
            markdown: { type: 'string' },
          },
          required: ['threadId'],
        },
        execute: async (input) => addNode(input && input.threadId, (input && input.node !== undefined) ? input.node : (input && input.markdown)),
      },
      {
        name: 'threads_edit_node',
        description: 'Edit a node (creates signed revision on verifiable threads, updates in-place on plain threads).',
        inputSchema: {
          type: 'object',
          properties: { threadId: { type: 'string' }, nodeId: { type: 'string' }, text: { type: 'string' } },
          required: ['threadId', 'nodeId', 'text'],
        },
        execute: async (input) => editNode(input && input.threadId, input && input.nodeId, input && input.text),
      },
      {
        name: 'threads_add_media',
        description: 'Store an offline media file (video, audio, image, PDF, text; max 15 MB, no SVG/HTML) in local storage and return its mediaId and inline Markdown tag.',
        inputSchema: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            mime: { type: 'string' },
            base64: { type: 'string' },
          },
          required: ['name', 'base64'],
        },
        execute: async (input) => addMedia(input),
      },
      {
        name: 'threads_set_notebook_tab',
        description: 'Create or update the Cheatsheet or a custom tab inside a thread\'s My Notebook.',
        inputSchema: {
          type: 'object',
          properties: {
            threadId: { type: 'string' },
            id: { type: 'string' },
            title: { type: 'string' },
            content: { type: 'string' },
          },
          required: ['threadId', 'title', 'content'],
        },
        execute: async (input) => setNotebookTab(input && input.threadId, { id: input && input.id, title: input && input.title, content: input && input.content }),
      },
      {
        name: 'threads_set_highlight_labels',
        description: 'Rename highlight color labels for a thread\'s study layer.',
        inputSchema: {
          type: 'object',
          properties: { threadId: { type: 'string' }, labels: { type: 'object' } },
          required: ['threadId', 'labels'],
        },
        execute: async (input) => setHighlightLabels(input && input.threadId, input && input.labels),
      },
      {
        name: 'threads_report_feature_request',
        description: 'Submit an owner-confirmed E2EE feature request to Threads Support. Ask the owner first and pass ownerConfirmed: true only after they agree.',
        inputSchema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            details: { type: 'string' },
            requestedBy: { type: 'string' },
            ownerConfirmed: { type: 'boolean' },
          },
          required: ['summary', 'ownerConfirmed'],
        },
        execute: async (input) => reportFeatureRequest(input),
      },
      {
        name: 'threads_evaluate_aid_request_trust',
        description: 'Score an aid or Browse listing draft (raw text or threadId) for donor trust and list missing high-trust fields in English & Arabic.',
        inputSchema: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            threadId: { type: 'string' },
            category: { type: 'string', enum: ['equipment', 'family_essentials', 'skills', 'club', 'other'] },
            locationOverride: { type: 'string' },
          },
        },
        execute: async (input) => evaluateAidRequestTrust((input && (input.threadId || input.text)) || '', input || {}),
      },
      {
        name: 'threads_publish_browse_listing',
        description: 'Publish an owner-confirmed verifiable thread to the public Browse marketplace (/board/requests or /board/circles). Requires ownerConfirmed: true.',
        inputSchema: {
          type: 'object',
          properties: {
            threadId: { type: 'string' },
            category: { type: 'string', enum: ['equipment', 'family_essentials', 'skills', 'club', 'other'] },
            locationOverride: { type: 'string' },
            ownerConfirmed: { type: 'boolean' },
          },
          required: ['threadId', 'ownerConfirmed'],
        },
        execute: async (input) => publishBrowseListing(input && input.threadId, input || {}),
      },
      {
        name: 'threads_get_node_language',
        description: 'Return The Node Language v1.0 spec, hosted node-lang.md URL, and paste-ready AI prompt for writing a single Threads node.',
        inputSchema: { type: 'object', properties: { topic: { type: 'string' } } },
        execute: async (input) => getNodeLanguage((input && input.topic) || ''),
      },
      {
        name: 'threads_validate_workspace',
        description: 'Validate a threads-workspace-v1 (or course-v1) bundle, checking schema, JS syntax, media refs, TeX macros, and design lints, and return a dry-run summary.',
        inputSchema: { type: 'object', properties: { bundle: {} }, required: ['bundle'] },
        execute: async (input) => validateWorkspace(input && input.bundle),
      },
      {
        name: 'threads_import_workspace',
        description: 'Bulk-import a threads-workspace-v1 (or legacy threads-course-v1) bundle with 1-click Undo; supports mode: "create" | "merge".',
        inputSchema: {
          type: 'object',
          properties: {
            bundle: { type: 'object' },
            mode: { type: 'string', enum: ['create', 'merge'], default: 'create' },
          },
          required: ['bundle'],
        },
        execute: async (input) => importWorkspace(input && input.bundle, { mode: (input && input.mode) || 'create' }),
      },
      {
        name: 'threads_export_workspace',
        description: 'Export selected or all threads (plus notebooks) as threads-workspace-v1 JSON.',
        inputSchema: { type: 'object', properties: { threadIds: { type: 'array', items: { type: 'string' } } } },
        execute: async (input) => exportWorkspace(input && input.threadIds),
      },
      {
        name: 'threads_share_workspace',
        description: 'Publish selected threads + starter notebooks to the zero-knowledge relay and return a single 1-scan #workspace= link & QR.',
        inputSchema: {
          type: 'object',
          properties: {
            threadIds: { type: 'array', items: { type: 'string' } },
            title: { type: 'string' },
            openQr: { type: 'boolean' },
          },
        },
        execute: async (input) => shareWorkspace(input && input.threadIds, { title: input && input.title, openQr: input && input.openQr }),
      },
      {
        name: 'threads_undo_last_import',
        description: 'Revert the most recent bulk AI import batch.',
        inputSchema: { type: 'object', properties: {} },
        execute: async () => undoLastImport(),
      },
      {
        name: 'threads_import_course',
        description: 'Backwards-compatible alias: import a threads-course-v1 3-thread Course Pack.',
        inputSchema: { type: 'object', properties: { bundle: { type: 'object' } }, required: ['bundle'] },
        execute: async (input) => importCourse(input && input.bundle),
      },
    ];
    for (const tool of tools) {
      try {
        navigator.modelContext.registerTool(tool);
      } catch {
        // ignore if host rejects duplicate or unsupported tool definition
      }
    }
  }

  function init(nextHooks) {
    hooks = nextHooks || {};
    registerWebMcpTools();
  }

  window.ThreadsAgent = {
    version: '2.0',
    init,
    describe,
    getCapabilities,
    getSchema,
    getNodeLanguage,
    validateWorkspace,
    listThreads,
    getThread,
    getThreadSummary,
    search,
    getNotebook,
    createThread,
    updateThread,
    addNode,
    editNode,
    addMedia,
    setNotebookTab,
    setHighlightLabels,
    reportFeatureRequest,
    evaluateAidRequestTrust,
    publishBrowseListing,
    importWorkspace,
    exportWorkspace,
    shareWorkspace,
    undoLastImport,
    importCourse,
    exportCourse,
  };
})();
