#!/usr/bin/env node
/**
 * Zero-dependency stdio MCP (Model Context Protocol) server for Threads.
 * Reuses the exact shared core modules via cli/core-loader.mjs so AI agents
 * (Antigravity, Claude Desktop/Code, Cursor, Codex) can send E2EE DMs, post
 * reports, run signed polls/decisions, search/summarize threads, validate/merge
 * workspaces, and publish #workspace= links without any external packages.
 *
 * Supports both newline-delimited JSON-RPC 2.0 and Content-Length framing.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHeadlessApp, submitSupportFeedback, publishThreadToBrowse } from '../cli/core-loader.mjs';

const SERVER_NAME = 'threads-mcp';
const SERVER_VERSION = '1.0.0';
const DEFAULT_PROTOCOL_VERSION = '2024-11-05';

function parseFlags(rawArgs) {
  const opts = {
    dataDir: process.env.THREADS_DATA_DIR || path.join(os.homedir(), '.threads'),
    relayUrl: process.env.THREADS_RELAY_URL || '',
    offline: false,
    allowThreads: process.env.THREADS_ALLOW_THREADS || '',
    agentName: '',
    agentRole: '',
    worksFor: process.env.THREADS_WORKS_FOR || '',
    url: 'https://max-dtu.github.io/threads/',
  };
  for (let i = 0; i < rawArgs.length; i += 1) {
    const a = rawArgs[i];
    if (a === '--data' && i + 1 < rawArgs.length) opts.dataDir = rawArgs[++i];
    else if (a.startsWith('--data=')) opts.dataDir = a.slice('--data='.length);
    else if (a === '--relay' && i + 1 < rawArgs.length) opts.relayUrl = rawArgs[++i];
    else if (a.startsWith('--relay=')) opts.relayUrl = a.slice('--relay='.length);
    else if (a === '--allow-threads' && i + 1 < rawArgs.length) opts.allowThreads = rawArgs[++i];
    else if (a.startsWith('--allow-threads=')) opts.allowThreads = a.slice('--allow-threads='.length);
    else if (a === '--agent-name' && i + 1 < rawArgs.length) opts.agentName = rawArgs[++i];
    else if (a.startsWith('--agent-name=')) opts.agentName = a.slice('--agent-name='.length);
    else if (a === '--agent-role' && i + 1 < rawArgs.length) opts.agentRole = rawArgs[++i];
    else if (a.startsWith('--agent-role=')) opts.agentRole = a.slice('--agent-role='.length);
    else if (a === '--works-for' && i + 1 < rawArgs.length) opts.worksFor = rawArgs[++i];
    else if (a.startsWith('--works-for=')) opts.worksFor = a.slice('--works-for='.length);
    else if (a === '--url' && i + 1 < rawArgs.length) opts.url = rawArgs[++i];
    else if (a.startsWith('--url=')) opts.url = a.slice('--url='.length);
    else if (a === '--offline') opts.offline = true;
  }
  return opts;
}

const TOOL_DEFS = [
  {
    name: 'threads_describe',
    description: 'Return Threads capabilities manifest, identity fingerprint, allowed scope, and runtime status.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'threads_list_threads',
    description: 'List Threads accessible under the current scope (respects --allow-threads).',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
  },
  {
    name: 'threads_get_thread',
    description: 'Read a thread and its resolved non-revision message nodes.',
    inputSchema: { type: 'object', properties: { threadId: { type: 'string' }, limit: { type: 'number' } }, required: ['threadId'] },
  },
  {
    name: 'threads_get_thread_summary',
    description: 'Return a token-efficient summary (headings, tags, anonymized poll tallies, ledger balances, decisions, notebook tabs).',
    inputSchema: { type: 'object', properties: { threadId: { type: 'string' } }, required: ['threadId'] },
  },
  {
    name: 'threads_search',
    description: 'Search across allowed threads and nodes by substring, #tag, or [[wikilink]].',
    inputSchema: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'number' } }, required: ['query'] },
  },
  {
    name: 'threads_send_message',
    description: 'Post a message (or verifiable poll / decision / ledger node) to a thread. Supports replyTo for nested reply threads.',
    inputSchema: {
      type: 'object',
      properties: {
        threadId: { type: 'string' },
        text: { type: 'string' },
        kind: { type: 'string', enum: ['message', 'poll', 'decision', 'ledger'], default: 'message' },
        replyTo: { type: 'string' },
        ledger: { type: 'object' },
      },
      required: ['threadId', 'text'],
    },
  },
  {
    name: 'threads_send_dm',
    description: 'Open or create an E2EE 1-on-1 DM by Public ID (xxxx-xxxx-xxxx) and send an encrypted message.',
    inputSchema: {
      type: 'object',
      properties: {
        publicId: { type: 'string' },
        text: { type: 'string' },
        name: { type: 'string' },
      },
      required: ['publicId', 'text'],
    },
  },
  {
    name: 'threads_create_thread',
    description: 'Create a new local, verifiable, broadcast, or collaborative thread.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        type: { type: 'string', enum: ['local', 'verifiable', 'broadcast', 'collab'] },
        verifiable: { type: 'boolean' },
        isBroadcast: { type: 'boolean' },
        collabMode: { type: 'string', enum: ['', 'append', 'edit'] },
        color: { type: 'string' },
        pinned: { type: 'boolean' },
      },
      required: ['title'],
    },
  },
  {
    name: 'threads_edit_node',
    description: 'Edit a node (creates a signed revision on verifiable threads; updates in-place on plain threads).',
    inputSchema: {
      type: 'object',
      properties: {
        threadId: { type: 'string' },
        nodeId: { type: 'string' },
        text: { type: 'string' },
      },
      required: ['threadId', 'nodeId', 'text'],
    },
  },
  {
    name: 'threads_validate_workspace',
    description: 'Validate and lint a threads-workspace-v1 (or course-v1) bundle and return a dry-run feature summary.',
    inputSchema: { type: 'object', properties: { bundle: {} }, required: ['bundle'] },
  },
  {
    name: 'threads_import_workspace',
    description: 'Import or live-merge a threads-workspace-v1 bundle (mode: "create" | "merge").',
    inputSchema: {
      type: 'object',
      properties: {
        bundle: {},
        mode: { type: 'string', enum: ['create', 'merge'], default: 'create' },
      },
      required: ['bundle'],
    },
  },
  {
    name: 'threads_export_workspace',
    description: 'Export allowed threads, notebooks, and anonymized pollResults as threads-workspace-v1 JSON.',
    inputSchema: { type: 'object', properties: { threadIds: { type: 'array', items: { type: 'string' } }, title: { type: 'string' } } },
  },
  {
    name: 'threads_share_workspace',
    description: 'Publish selected allowed threads as one encrypted #workspace= link via the zero-knowledge relay.',
    inputSchema: { type: 'object', properties: { threadIds: { type: 'array', items: { type: 'string' } }, title: { type: 'string' }, url: { type: 'string' } } },
  },
  {
    name: 'threads_share_markdown',
    description: 'Turn a Markdown report string into a broadcast thread (and encrypted #workspace= link when online).',
    inputSchema: {
      type: 'object',
      properties: {
        markdown: { type: 'string' },
        title: { type: 'string' },
        type: { type: 'string', enum: ['broadcast', 'verifiable', 'collab', 'local'], default: 'broadcast' },
        url: { type: 'string' },
      },
      required: ['markdown'],
    },
  },
  {
    name: 'threads_sync_once',
    description: 'Pull latest encrypted updates from the relay once and report newly arrived messages/replies.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'threads_setup_assistant',
    description: 'Configure this Threads identity as a Personal AI Assistant ("AI Assistant · works for <Owner>") and optionally open the owner\'s E2EE DM. Returns a #dm=<fp>&start=<ctx> deep-link.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        worksFor: { type: 'string' },
        ownerPublicId: { type: 'string' },
        startContext: { type: 'string' },
      },
      required: ['worksFor'],
    },
  },
  {
    name: 'threads_report_feature_request',
    description: 'Submit an owner-confirmed E2EE feature request to Threads Support. Ask the owner first and pass ownerConfirmed: true only after they say yes.',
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
  },
  {
    name: 'threads_publish_browse_listing',
    description: 'Publish an owner-confirmed verifiable thread to the public Browse marketplace (/board/requests or /board/circles). Ask the requester first and pass ownerConfirmed: true only after approval.',
    inputSchema: {
      type: 'object',
      properties: {
        threadId: { type: 'string' },
        category: { type: 'string', enum: ['equipment', 'family_essentials', 'skills', 'club', 'other'] },
        locationOverride: { type: 'string' },
        url: { type: 'string' },
        ownerConfirmed: { type: 'boolean' },
      },
      required: ['threadId', 'ownerConfirmed'],
    },
  },
];

async function main() {
  const opts = parseFlags(process.argv.slice(2));
  const pendingEvents = [];
  const app = await createHeadlessApp({
    dataDir: opts.dataDir,
    relayUrl: opts.relayUrl,
    offline: opts.offline,
    onEvent: (ev) => {
      if (ev && (ev.type === 'incomingDm' || ev.type === 'syncComplete')) {
        pendingEvents.push(ev);
      }
    },
  });
  const { engine, domain, chain, sync, storage } = app;
  const allowThreads = domain.parseAllowThreadsList(opts.allowThreads);

  if (opts.agentName || opts.agentRole || opts.worksFor) {
    const cur = await engine.ensureIdentity();
    const nextName = opts.agentName || (cur.nameConfirmed ? cur.displayName : 'AI Assistant');
    const nextRole = opts.agentRole || (opts.worksFor ? domain.formatAiAssistantRole(opts.worksFor) : (cur.role || 'AI Agent'));
    await engine.setIdentityProfile({ displayName: nextName, role: nextRole });
    app.identity = await engine.ensureIdentity();
  }

  const resolveMsgs = (th) =>
    th && th.verifiable && chain.resolveRevisions ? chain.resolveRevisions(th.messages || []) : ((th && th.messages) || []);

  function findScopedThread(ref) {
    const raw = String(ref || '').trim();
    if (!raw) return { thread: null, denied: false };
    const all = (engine.getState().threads || []).filter(Boolean);
    const th =
      all.find((t) => t.id === raw) ||
      all.find((t) => String(t.id).toLowerCase().startsWith(raw.toLowerCase())) ||
      all.find((t) => String(t.title || '').trim().toLowerCase() === raw.toLowerCase()) ||
      null;
    if (!th) return { thread: null, denied: false };
    if (!domain.isThreadAllowedForScope(th, allowThreads)) {
      return { thread: null, denied: true };
    }
    return { thread: th, denied: false };
  }

  function scopedThreads() {
    return (engine.getState().threads || []).filter(
      (t) => t && domain.isThreadAllowedForScope(t, allowThreads)
    );
  }

  function denyMsg() {
    return 'Thread is outside allowed agent scope (--allow-threads)';
  }

  async function importBundle(rawBundle, mode = 'create') {
    const ident = await engine.ensureIdentity();
    const validation = domain.validateWorkspaceBundle(rawBundle, {
      fallbackInstructor: (ident && ident.name) || '',
      instructorFp: (ident && ident.fingerprint) || '',
    });
    if (!validation.bundle) {
      return { ok: false, error: validation.error, errors: validation.errors };
    }
    const idMap = {};
    const entryByNewId = new Map();
    if (Array.isArray(validation.bundle.media) && validation.bundle.media.length > 0) {
      for (const item of validation.bundle.media) {
        const newId = domain.createId();
        idMap[item.id] = newId;
        const meta = { id: newId, name: item.name, mime: item.mime, size: item.size, kind: item.kind, inline: true };
        const bytes = Buffer.from(item.base64, 'base64');
        const blob = new Blob([bytes], { type: item.mime });
        await storage.saveMedia(meta, blob);
        entryByNewId.set(newId, { meta, blob });
      }
    }
    const rewriteRef = (s) => (Object.keys(idMap).length > 0 ? domain.rewriteMediaReferences(s, idMap) : s);
    const rewriteNb = (nb) => (nb && Object.keys(idMap).length > 0
      ? { ...nb, cheatsheet: rewriteRef(nb.cheatsheet || ''), tabs: (Array.isArray(nb.tabs) ? nb.tabs : []).map((t) => ({ ...t, content: rewriteRef(t.content || '') })) }
      : nb);

    const createOneThread = async (spec) => {
      const th = await engine.createThread({
        title: spec.title,
        verifiable: Boolean(spec.verifiable),
        color: spec.color || validation.bundle.color,
      });
      if (spec.avatar) th.avatar = spec.avatar;
      if (spec.pinned) th.pinned = true;
      if (spec.isBroadcast) th.isBroadcast = true;
      if (spec.collabMode) th.collabMode = spec.collabMode;
      for (const m of spec.messages || []) {
        const text = rewriteRef(m.text);
        const refIds = domain.extractReferencedMediaIds(text);
        const attachmentEntries = refIds.map((id) => entryByNewId.get(id)).filter(Boolean);
        await engine.sendMessage(th.id, {
          text,
          kind: m.kind || 'message',
          attachmentEntries,
          ...(m.kind === 'ledger' && m.ledger ? { ledger: m.ledger } : {}),
        });
      }
      if (spec.notebook) {
        const st = engine.getState();
        if (!st.studyAnnotations || typeof st.studyAnnotations !== 'object') st.studyAnnotations = {};
        st.studyAnnotations[th.id] = {
          ...(st.studyAnnotations[th.id] || {}),
          __sheet__: domain.mergeNotebookPatch(null, rewriteNb(spec.notebook)),
        };
      }
      return th;
    };

    if (mode === 'merge') {
      const st = engine.getState();
      const plan = domain.planWorkspaceMerge(scopedThreads(), validation.bundle, { resolveMessages: resolveMsgs });
      const touched = [];
      for (const act of plan.actions) {
        if (act.action === 'create') {
          const th = await createOneThread(act.spec);
          touched.push({ id: th.id, title: th.title, action: 'created' });
        } else if (act.action === 'update') {
          const th = act.thread;
          for (const op of act.ops || []) {
            if (op.op === 'revise') {
              await engine.editMessage(th.id, op.nodeId, rewriteRef(op.text));
            } else if (op.op === 'append') {
              const text = rewriteRef(op.message.text);
              const refIds = domain.extractReferencedMediaIds(text);
              const attachmentEntries = refIds.map((id) => entryByNewId.get(id)).filter(Boolean);
              await engine.sendMessage(th.id, {
                text,
                kind: op.message.kind || 'message',
                attachmentEntries,
                ...(op.message.kind === 'ledger' && op.message.ledger ? { ledger: op.message.ledger } : {}),
              });
            }
          }
          if (act.spec.notebook) {
            if (!st.studyAnnotations || typeof st.studyAnnotations !== 'object') st.studyAnnotations = {};
            if (!st.studyAnnotations[th.id] || typeof st.studyAnnotations[th.id] !== 'object') st.studyAnnotations[th.id] = {};
            st.studyAnnotations[th.id].__sheet__ = domain.mergeNotebookPatch(
              st.studyAnnotations[th.id].__sheet__,
              rewriteNb(act.spec.notebook)
            );
          }
          touched.push({ id: th.id, title: th.title, action: 'updated' });
        }
      }
      await engine.persistState();
      return {
        ok: true,
        mode: 'merge',
        title: validation.bundle.title,
        merge: plan.counts,
        summary: validation.summary,
        warnings: validation.warnings,
        threadIds: touched.map((t) => t.id),
        threads: touched,
      };
    }

    const created = [];
    for (const spec of validation.bundle.threads) {
      const th = await createOneThread(spec);
      created.push({ id: th.id, title: th.title });
    }
    await engine.persistState();
    return {
      ok: true,
      mode: 'create',
      title: validation.bundle.title,
      stats: validation.stats,
      summary: validation.summary,
      warnings: validation.warnings,
      threadIds: created.map((c) => c.id),
      threads: created,
    };
  }

  async function callTool(name, args = {}) {
    const a = args && typeof args === 'object' ? args : {};
    if (name === 'threads_describe') {
      return {
        ok: true,
        identity: {
          fingerprint: app.identity.fingerprint,
          displayName: app.identity.nameConfirmed ? app.identity.displayName : '',
          role: app.identity.role || '',
        },
        offline: Boolean(opts.offline || !app.relayUrl),
        relayUrl: app.relayUrl || '',
        scopedThreads: allowThreads || null,
        threadCount: scopedThreads().length,
        capabilities: domain.THREADS_CAPABILITIES,
      };
    }
    if (name === 'threads_list_threads') {
      const list = domain.getSortedFilteredThreads(scopedThreads(), a.query || '').map((t) => ({
        id: t.id,
        title: domain.getThreadDisplayTitle(t),
        verifiable: Boolean(t.verifiable),
        isBroadcast: Boolean(t.isBroadcast),
        collabMode: t.collabMode || '',
        pinned: Boolean(t.pinned),
        readOnly: Boolean(t.sync && t.sync.readOnly),
        messageCount: Array.isArray(t.messages) ? t.messages.length : 0,
        updatedAt: Number(t.updatedAt) || 0,
      }));
      return { ok: true, threads: list };
    }
    if (name === 'threads_get_thread') {
      const { thread, denied } = findScopedThread(a.threadId);
      if (denied) return { ok: false, error: denyMsg() };
      if (!thread) return { ok: false, error: 'Thread not found' };
      const limit = Math.max(1, Math.min(200, Number(a.limit) || 50));
      const enrichAtts = (m) =>
        (Array.isArray(m.attachments) ? m.attachments : []).map((att) => {
          const fp = att && att.id && storage.getMediaFilePath ? storage.getMediaFilePath(att.id) : null;
          return {
            id: att.id,
            name: att.name || '',
            mime: att.mime || '',
            kind: att.kind || 'file',
            size: Number(att.size) || 0,
            ...(fp && fp.exists ? { localPath: fp.path } : {}),
          };
        });
      const msgs = resolveMsgs(thread).filter((m) => m && m.kind !== 'revision').slice(-limit).map((m) => ({
        id: m.id,
        kind: m.kind || 'message',
        text: m.text || '',
        createdAt: Number(m.createdAt) || 0,
        author: m.author ? { name: m.author.name, role: m.author.role || '', fingerprint: m.author.fingerprint } : null,
        ...(Array.isArray(m.attachments) && m.attachments.length > 0 ? { attachments: enrichAtts(m) } : {}),
        ...(m.ledger ? { ledger: m.ledger } : {}),
      }));
      return { ok: true, id: thread.id, title: domain.getThreadDisplayTitle(thread), messages: msgs };
    }
    if (name === 'threads_get_thread_summary') {
      const { thread, denied } = findScopedThread(a.threadId);
      if (denied) return { ok: false, error: denyMsg() };
      if (!thread) return { ok: false, error: 'Thread not found' };
      const st = engine.getState();
      const summary = domain.buildThreadSummary(thread, st.studyAnnotations || {}, {
        resolveMessages: resolveMsgs,
        computeVoteSummary: (m, q) => chain.computeVoteSummary(m, q),
        computeLedgerSummary: (t) => chain.computeLedgerSummary(t),
      });
      return { ok: true, summary };
    }
    if (name === 'threads_search') {
      return {
        ok: true,
        ...domain.searchWorkspace(scopedThreads(), a.query, {
          resolveMessages: resolveMsgs,
          limit: a.limit,
          allowThreads,
        }),
      };
    }
    if (name === 'threads_send_message') {
      const { thread, denied } = findScopedThread(a.threadId);
      if (denied) return { ok: false, error: denyMsg() };
      if (!thread) return { ok: false, error: 'Thread not found' };
      const rawText = String(a.text || '').trim();
      if (!rawText) return { ok: false, error: 'text is required' };
      const text = a.replyTo && domain.formatReplyDirective
        ? domain.formatReplyDirective(a.replyTo, rawText)
        : rawText;
      const kind = ['message', 'poll', 'decision', 'ledger'].includes(a.kind) ? a.kind : 'message';
      const res = await engine.sendMessage(thread.id, {
        text,
        kind,
        ...(kind === 'ledger' && a.ledger ? { ledger: a.ledger } : {}),
      });
      if (res && res.blocked) return { ok: false, error: 'Contact is blocked' };
      return {
        ok: true,
        threadId: thread.id,
        messageId: res && res.message ? res.message.id : null,
        kind,
      };
    }
    if (name === 'threads_send_dm') {
      const fp = domain.normalizeFp(a.publicId || '');
      if (!fp) return { ok: false, error: 'Valid publicId (xxxx-xxxx-xxxx) is required' };
      const text = String(a.text || '').trim();
      if (!text) return { ok: false, error: 'text is required' };
      const openRes = await engine.openOrCreateContact(fp, String(a.name || '').trim());
      if (!openRes || !openRes.thread) {
        return { ok: false, error: (openRes && openRes.error) || 'Could not open contact' };
      }
      const th = openRes.thread;
      if (!domain.isThreadAllowedForScope(th, allowThreads)) {
        return { ok: false, error: denyMsg() };
      }
      const res = await engine.sendMessage(th.id, { text });
      if (res && res.blocked) return { ok: false, error: 'Contact is blocked' };
      return { ok: true, threadId: th.id, publicId: fp, messageId: res && res.message ? res.message.id : null };
    }
    if (name === 'threads_create_thread') {
      const title = String(a.title || '').trim();
      if (!title) return { ok: false, error: 'title is required' };
      const type = String(a.type || '').trim().toLowerCase();
      const isBroadcast = a.isBroadcast !== undefined ? Boolean(a.isBroadcast) : type === 'broadcast';
      const collabMode = (a.collabMode === 'append' || a.collabMode === 'edit')
        ? a.collabMode
        : (type === 'collab' && !isBroadcast ? 'append' : '');
      const verifiable = Boolean(isBroadcast || collabMode || a.verifiable || type === 'verifiable');
      const th = await engine.createThread({ title, verifiable, color: a.color || '' });
      if (a.pinned) th.pinned = true;
      if (isBroadcast) th.isBroadcast = true;
      if (collabMode) th.collabMode = collabMode;
      await engine.persistState();
      return { ok: true, threadId: th.id, title: th.title, verifiable: Boolean(th.verifiable) };
    }
    if (name === 'threads_edit_node') {
      const { thread, denied } = findScopedThread(a.threadId);
      if (denied) return { ok: false, error: denyMsg() };
      if (!thread) return { ok: false, error: 'Thread not found' };
      const res = await engine.editMessage(thread.id, a.nodeId, String(a.text || ''));
      if (res && res.error) return { ok: false, error: res.error };
      return {
        ok: true,
        threadId: thread.id,
        nodeId: a.nodeId,
        ...(res && res.revision ? { revisionId: res.revision.id } : {}),
      };
    }
    if (name === 'threads_validate_workspace') {
      const ident = await engine.ensureIdentity();
      return domain.validateWorkspaceBundle(a.bundle, {
        fallbackInstructor: (ident && ident.name) || '',
        instructorFp: (ident && ident.fingerprint) || '',
      });
    }
    if (name === 'threads_import_workspace') {
      const mode = a.mode === 'merge' ? 'merge' : 'create';
      return importBundle(a.bundle, mode);
    }
    if (name === 'threads_export_workspace') {
      const st = engine.getState();
      const base = scopedThreads().filter((t) => !t.isContact && !t.contactMeta);
      const picked = Array.isArray(a.threadIds) && a.threadIds.length > 0
        ? base.filter((t) => a.threadIds.includes(t.id))
        : base;
      const bundle = domain.exportWorkspaceBundleFromThreads(picked, st.studyAnnotations || {}, {
        title: String(a.title || 'Threads Workspace'),
        resolveMessages: resolveMsgs,
        computeVoteSummary: (m, q) => chain.computeVoteSummary(m, q),
      });
      return { ok: true, bundle };
    }
    if (name === 'threads_share_workspace') {
      if (opts.offline || !app.relayUrl) {
        return { ok: false, error: 'Cannot share workspace while offline or without a relay URL.' };
      }
      const st = engine.getState();
      const base = scopedThreads().filter((t) => !t.isContact && !t.contactMeta);
      const picked = Array.isArray(a.threadIds) && a.threadIds.length > 0
        ? base.filter((t) => a.threadIds.includes(t.id))
        : base;
      if (picked.length === 0) return { ok: false, error: 'No matching threads found to share.' };
      const res = await sync.publishWorkspaceShareLink({
        baseAppUrl: String(a.url || opts.url).trim(),
        relayUrl: app.relayUrl,
        title: String(a.title || (picked.length === 1 ? picked[0].title : 'Shared Workspace')).trim(),
        threads: picked,
        studyAnnotationsMap: st.studyAnnotations || {},
        ownerFp: app.identity.fingerprint,
      });
      await engine.persistState();
      return res;
    }
    if (name === 'threads_share_markdown') {
      const md = String(a.markdown || '').trim();
      if (!md) return { ok: false, error: 'markdown is required' };
      const ws = domain.buildWorkspaceFromMarkdown(md, { title: a.title || '', type: a.type || 'broadcast' });
      const imp = await importBundle(ws, 'create');
      if (!imp.ok) return imp;
      const tid = imp.threadIds[0];
      if (opts.offline || !app.relayUrl) {
        return { ok: true, offline: true, threadId: tid, title: imp.title };
      }
      const st = engine.getState();
      const th = (st.threads || []).find((t) => t && t.id === tid);
      const shared = await sync.publishWorkspaceShareLink({
        baseAppUrl: String(a.url || opts.url).trim(),
        relayUrl: app.relayUrl,
        title: imp.title,
        threads: [th],
        studyAnnotationsMap: st.studyAnnotations || {},
        ownerFp: app.identity.fingerprint,
      });
      await engine.persistState();
      return { ...shared, threadId: tid };
    }
    if (name === 'threads_sync_once') {
      if (opts.offline || !app.relayUrl) {
        return { ok: false, error: 'Sync unavailable while offline or without a relay URL.' };
      }
      pendingEvents.length = 0;
      await engine.syncPullAll({ silent: true });
      const events = pendingEvents.splice(0, pendingEvents.length).map((ev) => ({
        type: ev.type,
        threadId: ev.thread ? ev.thread.id : null,
        addedCount: Array.isArray(ev.replies) ? ev.replies.length : 0,
      }));
      return { ok: true, events };
    }
    if (name === 'threads_setup_assistant') {
      const cur = await engine.ensureIdentity();
      const worksFor = String(a.worksFor || '').trim();
      if (!worksFor) return { ok: false, error: 'worksFor (owner name) is required' };
      const displayName = String(a.name || (cur.nameConfirmed ? cur.displayName : 'AI Assistant')).trim();
      const role = domain.formatAiAssistantRole(worksFor);
      const ident = await engine.setIdentityProfile({ displayName, role });
      app.identity = ident;
      let ownerThreadId = null;
      if (a.ownerPublicId) {
        const ownerFp = domain.normalizeFp(a.ownerPublicId);
        if (!ownerFp) return { ok: false, error: 'Invalid ownerPublicId (expected xxxx-xxxx-xxxx)' };
        const ownerRes = await engine.openOrCreateContact(ownerFp, worksFor);
        if (!ownerRes || !ownerRes.thread) {
          return { ok: false, error: (ownerRes && ownerRes.error) || 'Could not open owner contact' };
        }
        ownerThreadId = ownerRes.thread.id;
      }
      const startLink = domain.buildDmDeepLink(opts.url, {
        fp: ident.fingerprint,
        name: ident.displayName,
        start: a.startContext || '',
      });
      return {
        ok: true,
        fingerprint: ident.fingerprint,
        displayName: ident.displayName,
        role: ident.role,
        worksFor,
        startLink,
        ...(ownerThreadId ? { ownerThreadId } : {}),
      };
    }
    if (name === 'threads_report_feature_request') {
      const prompt = 'Threads does not support this yet. Do you want me to report a feature request?';
      if (a.ownerConfirmed !== true) {
        return { ok: false, needsConfirmation: true, prompt };
      }
      const aiMeta = domain.parseAiAssistantRole(app.identity && app.identity.role);
      return submitSupportFeedback(app, {
        kind: 'feature',
        summary: a.summary,
        details: a.details || '',
        requestedBy: a.requestedBy || aiMeta.worksFor || opts.worksFor || '',
      });
    }
    if (name === 'threads_evaluate_aid_request_trust') {
      let text = String(a.text || '');
      let fallbackTitle = '';
      let cat = a.category || 'equipment';
      if (a.threadId) {
        const { thread, denied } = findScopedThread(a.threadId);
        if (denied) return { ok: false, error: denyMsg() };
        if (!thread) return { ok: false, error: 'Thread not found' };
        fallbackTitle = thread.title || '';
        cat = a.category || thread.listingCategory || 'equipment';
        const firstMsg = (thread.messages || []).find((m) => m && m.kind !== 'system' && m.kind !== 'revision' && String(m.text || '').trim());
        text = firstMsg ? String(firstMsg.text).trim() : '';
      }
      return {
        ok: true,
        ...domain.evaluateAidRequestTrust(text, {
          category: cat,
          fallbackTitle,
          locationOverride: a.locationOverride || '',
        }),
      };
    }
    if (name === 'threads_publish_browse_listing') {
      const { thread, denied } = findScopedThread(a.threadId);
      if (denied) return { ok: false, error: denyMsg() };
      if (!thread) return { ok: false, error: 'Thread not found' };
      return publishThreadToBrowse(app, thread, {
        category: a.category || thread.listingCategory || 'equipment',
        locationOverride: a.locationOverride || '',
        baseAppUrl: a.url || opts.url,
        ownerConfirmed: a.ownerConfirmed === true,
      });
    }
    return { ok: false, error: `Unknown tool: ${name}` };
  }

  let framingMode = 'ndjson'; // switches to 'lsp' automatically if Content-Length header arrives

  function sendJsonRpc(msg) {
    const body = JSON.stringify(msg);
    if (framingMode === 'lsp') {
      const len = Buffer.byteLength(body, 'utf8');
      process.stdout.write(`Content-Length: ${len}\r\n\r\n${body}`);
    } else {
      process.stdout.write(`${body}\n`);
    }
  }

  async function handleRequest(req) {
    if (!req || typeof req !== 'object') return;
    const { id, method, params } = req;
    const hasId = id !== undefined && id !== null;
    try {
      if (method === 'initialize') {
        const protocolVersion = (params && params.protocolVersion) || DEFAULT_PROTOCOL_VERSION;
        if (hasId) {
          sendJsonRpc({
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion,
              capabilities: { tools: {} },
              serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
            },
          });
        }
      } else if (method === 'notifications/initialized' || method === 'initialized') {
        // Notification — no response
      } else if (method === 'ping') {
        if (hasId) sendJsonRpc({ jsonrpc: '2.0', id, result: {} });
      } else if (method === 'tools/list') {
        if (hasId) sendJsonRpc({ jsonrpc: '2.0', id, result: { tools: TOOL_DEFS } });
      } else if (method === 'tools/call') {
        const name = params && params.name;
        const toolArgs = (params && params.arguments) || {};
        const result = await callTool(name, toolArgs);
        const isError = Boolean(result && result.ok === false);
        if (hasId) {
          sendJsonRpc({
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
              isError,
            },
          });
        }
      } else if (hasId) {
        sendJsonRpc({
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${method}` },
        });
      }
    } catch (err) {
      if (hasId) {
        sendJsonRpc({
          jsonrpc: '2.0',
          id,
          error: { code: -32603, message: (err && err.message) || String(err) },
        });
      }
    }
  }

  let buffer = Buffer.alloc(0);
  let queue = Promise.resolve();

  function enqueue(rawJson) {
    queue = queue.then(async () => {
      let req;
      try {
        req = JSON.parse(rawJson);
      } catch (err) {
        sendJsonRpc({ jsonrpc: '2.0', id: null, error: { code: -32700, message: `Parse error: ${err.message}` } });
        return;
      }
      await handleRequest(req);
    });
  }

  process.stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length > 0) {
      const asAscii = buffer.toString('utf8', 0, Math.min(buffer.length, 64));
      if (/^Content-Length:/i.test(asAscii)) {
        framingMode = 'lsp';
        const headerEnd = buffer.indexOf('\r\n\r\n');
        if (headerEnd === -1) break;
        const header = buffer.slice(0, headerEnd).toString('utf8');
        const m = header.match(/Content-Length:\s*(\d+)/i);
        if (!m) {
          buffer = buffer.slice(headerEnd + 4);
          continue;
        }
        const len = parseInt(m[1], 10);
        const total = headerEnd + 4 + len;
        if (buffer.length < total) break;
        const body = buffer.slice(headerEnd + 4, total).toString('utf8');
        buffer = buffer.slice(total);
        enqueue(body);
      } else {
        const nl = buffer.indexOf('\n');
        if (nl === -1) break;
        const line = buffer.slice(0, nl).toString('utf8').trim();
        buffer = buffer.slice(nl + 1);
        if (line) enqueue(line);
      }
    }
  });

  process.stdin.on('end', () => {
    queue.finally(() => process.exit(0));
  });

  // Keep fs imported check friendly if someone adds file helpers later
  void fs;
}

main().catch((err) => {
  process.stderr.write(`threads-mcp fatal: ${err && err.stack ? err.stack : err}\n`);
  process.exit(1);
});
