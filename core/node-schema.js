(() => {
  'use strict';

  // Formal Node primitive schema, normalization, validation, and message directive helpers.
  // Strictly DOM-free (Logic-Purity Guardrail).

  const NODE_SCHEMA_VERSION = 1;
  const NODE_KINDS = Object.freeze([
    'message',
    'decision',
    'poll',
    'vote',
    'ledger',
    'signoff',
    'revision',
  ]);
  const NODE_KIND_SET = new Set(NODE_KINDS);

  function fallbackId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  /**
   * Produces a canonical Node object while strictly preserving all
   * cryptographic / signed fields verbatim so verifiable chains are never altered.
   */
  function normalizeNode(raw, { createId = fallbackId, nowMs = Date.now() } = {}) {
    if (!raw || typeof raw !== 'object') {
      return {
        id: createId(),
        kind: 'message',
        text: '',
        createdAt: nowMs,
        attachments: [],
      };
    }

    // If this node belongs to a signed hash chain, preserve every field verbatim.
    if (raw.nodeHash || raw.signature) {
      const preserved = { ...raw };
      if (typeof preserved.id !== 'string' || !preserved.id.trim()) {
        preserved.id = createId();
      }
      if (typeof preserved.text !== 'string') preserved.text = '';
      if (!Number.isFinite(Number(preserved.createdAt))) preserved.createdAt = nowMs;
      if (preserved.attachments !== undefined && !Array.isArray(preserved.attachments)) {
        preserved.attachments = [];
      }
      return preserved;
    }

    const rawKind = typeof raw.kind === 'string' ? raw.kind.trim().toLowerCase() : 'message';
    const kind = NODE_KIND_SET.has(rawKind) ? rawKind : 'message';
    const { id: _id, kind: _k, text: _t, createdAt: _ca, attachments: _att, editedAt: _ea, ...rest } = raw;

    return {
      ...rest,
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : createId(),
      kind,
      text: typeof raw.text === 'string' ? raw.text : '',
      createdAt: Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0 ? Number(raw.createdAt) : nowMs,
      attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
      ...(Number.isFinite(Number(raw.editedAt)) && Number(raw.editedAt) > 0 ? { editedAt: Number(raw.editedAt) } : {}),
    };
  }

  /**
   * Validates a single Node against the formal Threads Node contract.
   * Returns { valid, errors, warnings }.
   */
  function validateNode(node) {
    const errors = [];
    const warnings = [];
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      return { valid: false, errors: ['Node must be a non-null object.'], warnings };
    }
    if (typeof node.id !== 'string' || !node.id.trim()) {
      errors.push('Node id must be a non-empty string.');
    }
    const kind = node.kind === undefined ? 'message' : node.kind;
    if (typeof kind !== 'string' || !NODE_KIND_SET.has(kind)) {
      errors.push(`Invalid node kind "${String(kind)}". Expected one of: ${NODE_KINDS.join(', ')}.`);
    }
    if (typeof node.text !== 'string') {
      errors.push('Node text must be a string.');
    }
    if (!Number.isFinite(Number(node.createdAt)) || Number(node.createdAt) < 0) {
      errors.push('Node createdAt must be a finite non-negative timestamp.');
    }
    if (node.attachments !== undefined) {
      if (!Array.isArray(node.attachments)) {
        errors.push('Node attachments must be an array when provided.');
      } else {
        for (let i = 0; i < node.attachments.length; i += 1) {
          const att = node.attachments[i];
          if (!att || typeof att !== 'object' || typeof att.id !== 'string' || !att.id.trim()) {
            errors.push(`Attachment #${i + 1} must be an object with a non-empty string id.`);
          }
        }
      }
    }
    if (kind === 'ledger' && node.ledger !== undefined && node.ledger !== null) {
      if (typeof node.ledger !== 'object') {
        errors.push('Ledger payload must be an object.');
      } else if (!Number.isFinite(Number(node.ledger.amount))) {
        errors.push('Ledger amount must be a finite number.');
      }
    }
    // Signed-node structural consistency checks
    if (node.nodeHash) {
      if (!Number.isInteger(node.index) || node.index < 1) {
        errors.push('Signed node requires an integer index >= 1.');
      }
      if (typeof node.prevHash !== 'string' || !node.prevHash.trim()) {
        errors.push('Signed node requires a non-empty prevHash.');
      }
      if (!node.author || typeof node.author !== 'object' || typeof node.author.fingerprint !== 'string' || !node.author.fingerprint.trim()) {
        errors.push('Signed node requires author.fingerprint.');
      }
      if (typeof node.signature !== 'string' || !node.signature.trim()) {
        errors.push('Signed node requires a non-empty signature.');
      }
    } else if (node.signature) {
      warnings.push('Node contains a signature without nodeHash.');
    }
    return { valid: errors.length === 0, errors, warnings };
  }

  /**
   * Validates every node in a thread and reports aggregate results.
   */
  function validateThreadNodes(thread) {
    if (!thread || typeof thread !== 'object' || !Array.isArray(thread.messages)) {
      return {
        valid: false,
        nodeCount: 0,
        errors: ['Thread must be an object with a messages array.'],
        warnings: [],
      };
    }
    const errors = [];
    const warnings = [];
    const seenIds = new Set();
    for (let i = 0; i < thread.messages.length; i += 1) {
      const m = thread.messages[i];
      const res = validateNode(m);
      for (const err of res.errors) {
        errors.push(`Node #${i + 1}: ${err}`);
      }
      for (const w of res.warnings) {
        warnings.push(`Node #${i + 1}: ${w}`);
      }
      if (m && typeof m.id === 'string' && m.id.trim()) {
        if (seenIds.has(m.id)) {
          errors.push(`Node #${i + 1}: Duplicate node id "${m.id}".`);
        }
        seenIds.add(m.id);
      }
    }
    return {
      valid: errors.length === 0,
      nodeCount: thread.messages.length,
      errors,
      warnings,
    };
  }

  // ---------- Message Directives, Reply Threads & Formatting Helpers ----------
  function parseQuickReplies(text) {
    const raw = String(text || '');
    const options = [];
    const cleanText = raw
      .replace(/\[quick-replies:([^\]]+)\]/gi, (_, inner) => {
        for (const part of String(inner || '').split('|')) {
          const clean = part.trim().slice(0, 60);
          if (clean && options.length < 8 && !options.includes(clean)) {
            options.push(clean);
          }
        }
        return '';
      })
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { options, cleanText };
  }

  function stripBotCommandsDirective(text) {
    return String(text || '')
      .replace(/\[bot-commands:[^\]]*\]/gi, '')
      .replace(/```commands\s*\n[\s\S]*?```/gi, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function extractThreadCustomCommands(thread, { resolveMessages = null } = {}) {
    if (!thread) return [];
    const rawMsgs = typeof resolveMessages === 'function'
      ? (resolveMessages(thread) || [])
      : (Array.isArray(thread.messages) ? thread.messages.filter((m) => m && m.kind !== 'revision') : []);
    const seen = new Set();
    const out = [];
    const pushCmd = (rawEntry) => {
      const m = String(rawEntry || '').trim().match(/^\/?([a-z][a-z0-9_-]{0,23})(?:\s*(?:-|—|:)\s*(.*))?$/i);
      if (!m) return;
      const id = m[1].toLowerCase();
      if (seen.has(id) || out.length >= 16) return;
      seen.add(id);
      const desc = String(m[2] || '').trim().slice(0, 80) || 'Assistant command';
      out.push({ id, label: `/${id}`, icon: '🤖', desc, isCustomBotCmd: true });
    };
    for (let i = rawMsgs.length - 1; i >= 0; i -= 1) {
      const txt = String((rawMsgs[i] && rawMsgs[i].text) || '');
      const inlineRe = /\[bot-commands:([^\]]+)\]/gi;
      let im;
      while ((im = inlineRe.exec(txt)) !== null) {
        for (const part of im[1].split('|')) pushCmd(part);
      }
      const blockRe = /```commands\s*\n([\s\S]*?)```/gi;
      let bm;
      while ((bm = blockRe.exec(txt)) !== null) {
        for (const line of bm[1].split('\n')) {
          if (line.trim()) pushCmd(line);
        }
      }
      if (out.length >= 16) break;
    }
    return out;
  }

  function parseReplyDirective(text) {
    const raw = String(text || '');
    const m = raw.match(/^\s*\[reply-to:([a-zA-Z0-9._-]{1,64})\]\s*\n?/i);
    if (!m) return { replyToId: '', cleanText: raw };
    return { replyToId: m[1], cleanText: raw.slice(m[0].length) };
  }

  function formatReplyDirective(nodeId, text) {
    const cleanId = String(nodeId || '').trim().replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 64);
    const body = String(text || '').trim();
    if (!cleanId) return body;
    return `[reply-to:${cleanId}]\n${body}`;
  }

  function groupThreadReplies(messages) {
    const list = Array.isArray(messages) ? messages : [];
    const ids = new Set(list.map((m) => m && m.id).filter(Boolean));
    const topLevel = [];
    const repliesByParentId = new Map();
    for (const m of list) {
      if (!m) continue;
      const { replyToId } = parseReplyDirective(m.text || '');
      if (replyToId && ids.has(replyToId) && replyToId !== m.id) {
        if (!repliesByParentId.has(replyToId)) repliesByParentId.set(replyToId, []);
        repliesByParentId.get(replyToId).push(m);
      } else {
        topLevel.push(m);
      }
    }
    return { topLevel, repliesByParentId };
  }

  function formatNodeContextForAi({ thread, message, studyEntry = null, colorLabels = null } = {}) {
    const thTitle = String((thread && thread.title) || 'Thread').trim();
    const rawText = String((message && message.text) || '').trim();
    const noReply = parseReplyDirective(rawText).cleanText;
    const noQr = parseQuickReplies(noReply).cleanText;
    const cleanBody = stripBotCommandsDirective(noQr).trim();
    const lines = [
      `# Context from Threads — ${thTitle}`,
      '',
      cleanBody || '(empty node)',
    ];
    if (studyEntry && typeof studyEntry === 'object') {
      const resolver = window.ThreadsDomain && window.ThreadsDomain.resolveStudyHighlightLabels;
      const labels = resolver
        ? resolver(colorLabels)
        : { yellow: 'Key Idea', green: 'Definition', blue: 'Example', pink: 'Exam', ...(colorLabels || {}) };
      const hls = Array.isArray(studyEntry.highlights) ? studyEntry.highlights : [];
      if (hls.length > 0) {
        lines.push('', '## My Highlights');
        for (const h of hls) {
          const tag = h.color === 'note' ? 'Note' : (labels[h.color] || h.color || 'Highlight');
          lines.push(`- **[${tag}]** ${h.quote}${h.note ? ` — *${h.note}*` : ''}`);
        }
      }
      if (studyEntry.note && String(studyEntry.note).trim()) {
        lines.push('', '## My Private Note', String(studyEntry.note).trim());
      }
    }
    return lines.join('\n');
  }

  function formatMessageForTerminal(text) {
    const D = window.ThreadsDomain || {};
    let out = String(text || '');
    out = out.replace(/```embed\n([\s\S]*?)```/gi, (_, body) => {
      const parsed = D.parseEmbedBlock ? D.parseEmbedBlock(body) : null;
      return parsed ? `[Embed: ${parsed.title} — ${parsed.openUrl}]` : '[Invalid embed]';
    });
    out = out.replace(/```(?:app|html-app)\n([\s\S]*?)```/gi, (_, body) => {
      const parsed = D.parseMiniAppBlock ? D.parseMiniAppBlock(body) : { title: 'Mini-App' };
      const lineCount = String(body || '').trim().split(/\r?\n/).filter(Boolean).length;
      return `[Mini-App: ${parsed.title} (${lineCount} lines — open in Web GUI to run)]`;
    });
    out = out.replace(
      /^\[embed(?::([^\]]+))?\]\((https?:\/\/[^\s)]+)\)$/gim,
      (_, customTitle, url) => {
        const parsed = D.parseEmbedBlock ? D.parseEmbedBlock(url, customTitle || '') : null;
        return parsed ? `[Embed: ${parsed.title} — ${parsed.openUrl}]` : url;
      }
    );
    return out;
  }

  window.ThreadsNodeSchema = {
    NODE_SCHEMA_VERSION,
    NODE_KINDS,
    normalizeNode,
    validateNode,
    validateThreadNodes,
    parseQuickReplies,
    stripBotCommandsDirective,
    extractThreadCustomCommands,
    parseReplyDirective,
    formatReplyDirective,
    groupThreadReplies,
    formatNodeContextForAi,
    formatMessageForTerminal,
  };
})();
