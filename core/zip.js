(() => {
  'use strict';

  // Pure, DOM-free zero-dependency ZIP Store writer, Store/Deflate reader,
  // and Raw Markdown archive helpers for Threads 3x3 export/import.
  // Universal export: window.ThreadsZip / globalThis.ThreadsZip / module.exports.

  const enc = new TextEncoder();
  const dec = new TextDecoder('utf-8');

  // ---------- IEEE 802.3 CRC-32 ----------
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let c = i;
      for (let k = 0; k < 8; k += 1) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i += 1) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function toDosDateTime(date = new Date()) {
    const yr = Math.max(1980, Math.min(2107, date.getFullYear()));
    const dosTime =
      ((date.getHours() & 0x1f) << 11) |
      ((date.getMinutes() & 0x3f) << 5) |
      ((Math.floor(date.getSeconds() / 2)) & 0x1f);
    const dosDate =
      (((yr - 1980) & 0x7f) << 9) |
      (((date.getMonth() + 1) & 0x0f) << 5) |
      (date.getDate() & 0x1f);
    return { dosTime, dosDate };
  }

  function normalizeZipPath(raw) {
    return String(raw || '')
      .replace(/\\/g, '/')
      .replace(/^(\.\/)+/, '')
      .replace(/^\/+/, '')
      .replace(/\/{2,}/g, '/');
  }

  // ---------- ZIP Store Writer (method 0, UTF-8 filenames) ----------
  function buildZip(entries) {
    const list = Array.isArray(entries) ? entries : [];
    const { dosTime, dosDate } = toDosDateTime();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const item of list) {
      if (!item || !item.name) continue;
      const nameStr = normalizeZipPath(item.name);
      if (!nameStr) continue;
      const nameBytes = enc.encode(nameStr);
      const rawData = item.data instanceof Uint8Array
        ? item.data
        : item.data instanceof ArrayBuffer
          ? new Uint8Array(item.data)
          : enc.encode(String(item.data === undefined || item.data === null ? '' : item.data));
      const crc = crc32(rawData);
      const size = rawData.length;

      // Local file header (30 + nameBytes.length)
      const local = new Uint8Array(30 + nameBytes.length);
      const ldv = new DataView(local.buffer);
      ldv.setUint32(0, 0x04034b50, true);
      ldv.setUint16(4, 20, true);       // version needed
      ldv.setUint16(6, 0x0800, true);   // UTF-8 filename flag
      ldv.setUint16(8, 0, true);        // method 0 (Store)
      ldv.setUint16(10, dosTime, true);
      ldv.setUint16(12, dosDate, true);
      ldv.setUint32(14, crc, true);
      ldv.setUint32(18, size, true);
      ldv.setUint32(22, size, true);
      ldv.setUint16(26, nameBytes.length, true);
      ldv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      localParts.push(local, rawData);

      // Central directory entry (46 + nameBytes.length)
      const cd = new Uint8Array(46 + nameBytes.length);
      const cdv = new DataView(cd.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true);       // version made by
      cdv.setUint16(6, 20, true);       // version needed
      cdv.setUint16(8, 0x0800, true);   // UTF-8 filename flag
      cdv.setUint16(10, 0, true);       // method 0 (Store)
      cdv.setUint16(12, dosTime, true);
      cdv.setUint16(14, dosDate, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, size, true);
      cdv.setUint32(24, size, true);
      cdv.setUint16(28, nameBytes.length, true);
      cdv.setUint16(30, 0, true);
      cdv.setUint16(32, 0, true);
      cdv.setUint16(34, 0, true);
      cdv.setUint16(36, 0, true);
      cdv.setUint32(38, 0, true);
      cdv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);

      centralParts.push(cd);
      offset += local.length + rawData.length;
    }

    const cdSize = centralParts.reduce((sum, p) => sum + p.length, 0);
    const eocd = new Uint8Array(22);
    const edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(4, 0, true);
    edv.setUint16(6, 0, true);
    edv.setUint16(8, centralParts.length, true);
    edv.setUint16(10, centralParts.length, true);
    edv.setUint32(12, cdSize, true);
    edv.setUint32(16, offset, true);
    edv.setUint16(20, 0, true);

    const totalSize = offset + cdSize + eocd.length;
    const out = new Uint8Array(totalSize);
    let pos = 0;
    for (const p of localParts) { out.set(p, pos); pos += p.length; }
    for (const p of centralParts) { out.set(p, pos); pos += p.length; }
    out.set(eocd, pos);
    return out;
  }

  // ---------- ZIP Reader (method 0 Store + method 8 Deflate) ----------
  async function inflateRaw(compBytes) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('This runtime cannot decompress deflated ZIP entries (missing DecompressionStream).');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compBytes);
    writer.close();
    const reader = ds.readable.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.length;
      }
    }
    const out = new Uint8Array(total);
    let pos = 0;
    for (const c of chunks) { out.set(c, pos); pos += c.length; }
    return out;
  }

  async function parseZip(input) {
    const bytes = input instanceof Uint8Array
      ? input
      : input instanceof ArrayBuffer
        ? new Uint8Array(input)
        : new Uint8Array(0);
    if (bytes.length < 22) throw new Error('Invalid or empty ZIP archive.');

    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const minOff = Math.max(0, bytes.length - 65557);
    let eocdOff = -1;
    for (let i = bytes.length - 22; i >= minOff; i -= 1) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        eocdOff = i;
        break;
      }
    }
    if (eocdOff < 0) throw new Error('Could not find ZIP end-of-central-directory record.');

    const totalEntries = dv.getUint16(eocdOff + 10, true);
    const cdOffset = dv.getUint32(eocdOff + 16, true);
    if (cdOffset >= bytes.length) throw new Error('Corrupt ZIP central directory offset.');

    const out = [];
    let pos = cdOffset;
    for (let i = 0; i < totalEntries; i += 1) {
      if (pos + 46 > bytes.length) break;
      if (dv.getUint32(pos, true) !== 0x02014b50) break;

      const method = dv.getUint16(pos + 10, true);
      const compSize = dv.getUint32(pos + 20, true);
      const nameLen = dv.getUint16(pos + 28, true);
      const extraLen = dv.getUint16(pos + 30, true);
      const commentLen = dv.getUint16(pos + 32, true);
      const localOff = dv.getUint32(pos + 42, true);

      const nameStart = pos + 46;
      const name = normalizeZipPath(dec.decode(bytes.subarray(nameStart, nameStart + nameLen)));
      pos = nameStart + nameLen + extraLen + commentLen;

      if (!name || name.endsWith('/')) continue;
      if (name.startsWith('__MACOSX/') || name.includes('/__MACOSX/')) continue;
      const base = name.split('/').pop() || '';
      if (!base || base.startsWith('.')) continue;

      if (localOff + 30 > bytes.length || dv.getUint32(localOff, true) !== 0x04034b50) continue;
      const lNameLen = dv.getUint16(localOff + 26, true);
      const lExtraLen = dv.getUint16(localOff + 28, true);
      const dataStart = localOff + 30 + lNameLen + lExtraLen;
      const dataEnd = dataStart + compSize;
      if (dataEnd > bytes.length) continue;

      const compSlice = bytes.subarray(dataStart, dataEnd);
      let entryBytes;
      if (method === 0) {
        entryBytes = compSlice.slice();
      } else if (method === 8) {
        entryBytes = await inflateRaw(compSlice);
      } else {
        continue;
      }

      out.push({
        name,
        bytes: entryBytes,
        text: dec.decode(entryBytes),
      });
    }
    return out;
  }

  // ---------- Raw Markdown Archive Helpers ----------
  function slugifySegment(raw, fallback = 'item') {
    const clean = String(raw || '')
      .toLowerCase()
      .replace(/\.zip$/i, '')
      .replace(/\.(node\.)?(md|markdown)$/i, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56);
    return clean || fallback;
  }

  function padIndex(idx, total) {
    const width = Math.max(2, String(Math.max(1, total)).length);
    return String(idx).padStart(width, '0');
  }

  function uniqueName(name, usedSet) {
    if (!usedSet.has(name)) {
      usedSet.add(name);
      return name;
    }
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    let n = 2;
    while (usedSet.has(`${stem}-${n}${ext}`)) n += 1;
    const next = `${stem}-${n}${ext}`;
    usedSet.add(next);
    return next;
  }

  function cleanDisplayTitle(rawName, fallback = 'Untitled') {
    let s = String(rawName || '')
      .replace(/\.zip$/i, '')
      .replace(/\.(node\.)?(md|markdown)$/i, '')
      .replace(/^\d+[-_.\s]+/, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    if (!s) return fallback;
    if (s === s.toLowerCase()) {
      s = s.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
    }
    return s.slice(0, 80);
  }

  function nodeSlugFromMarkdown(md, fallback = 'node') {
    const nl = typeof globalThis !== 'undefined' && globalThis.ThreadsNodeLang;
    if (nl && typeof nl.deriveNodeFilename === 'function') {
      return nl.deriveNodeFilename(md, fallback).replace(/\.md$/i, '');
    }
    const m = String(md || '').match(/^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*#*$/m);
    return slugifySegment(m ? m[1] : fallback, 'node');
  }

  function resolveNodeText(msg, getNodeText) {
    if (!msg) return '';
    const raw = typeof msg === 'string' ? msg : String(msg.text || '');
    if (typeof getNodeText === 'function' && typeof msg === 'object') {
      return String(getNodeText(msg, raw) || '');
    }
    return raw;
  }

  function buildThreadRawZip(thread, { getNodeText } = {}) {
    const msgs = Array.isArray(thread && thread.messages) ? thread.messages : [];
    const textMsgs = [];
    for (const m of msgs) {
      if (m && typeof m === 'object' && m.kind === 'revision') continue;
      const text = resolveNodeText(m, getNodeText);
      if (text.trim()) textMsgs.push(text);
    }
    const entries = [];
    const used = new Set();
    let hasLocalMedia = false;
    for (let i = 0; i < textMsgs.length; i += 1) {
      const text = textMsgs[i];
      if (/\(media:[^)]+\)/.test(text)) hasLocalMedia = true;
      const slug = nodeSlugFromMarkdown(text, `node-${i + 1}`);
      const fname = uniqueName(`${padIndex(i + 1, textMsgs.length)}-${slug}.md`, used);
      entries.push({ name: fname, data: text });
    }
    const filename = `${slugifySegment(thread && thread.title, 'thread')}.zip`;
    return {
      filename,
      bytes: buildZip(entries),
      count: entries.length,
      entries,
      hasLocalMedia,
    };
  }

  function normalizeNotebookTabs(rawNotebook) {
    const out = [];
    if (!rawNotebook) return out;
    if (Array.isArray(rawNotebook)) {
      for (const t of rawNotebook) {
        if (!t) continue;
        const content = String(t.content !== undefined ? t.content : (t.md || ''));
        if (content.trim()) {
          out.push({ title: String(t.title || t.label || 'Note').trim() || 'Note', content });
        }
      }
      return out;
    }
    if (typeof rawNotebook === 'object') {
      const sheet = String(rawNotebook.cheatsheet !== undefined ? rawNotebook.cheatsheet : (rawNotebook.sheet || ''));
      if (sheet.trim()) out.push({ title: 'Cheatsheet', content: sheet });
      if (Array.isArray(rawNotebook.tabs)) {
        for (const t of rawNotebook.tabs) {
          if (!t) continue;
          const content = String(t.content !== undefined ? t.content : (t.md || ''));
          if (content.trim()) {
            out.push({ title: String(t.title || t.label || 'Note').trim() || 'Note', content });
          }
        }
      }
    }
    return out;
  }

  function buildWorkspaceRawZip(bundle, { getNodeText } = {}) {
    const threads = Array.isArray(bundle && bundle.threads) ? bundle.threads : [];
    const entries = [];
    const usedFolders = new Set();
    let nodeCount = 0;
    let hasLocalMedia = false;

    for (let tIdx = 0; tIdx < threads.length; tIdx += 1) {
      const th = threads[tIdx];
      if (!th) continue;
      const folder = uniqueName(`${padIndex(tIdx + 1, threads.length)}-${slugifySegment(th.title, 'thread')}`, usedFolders);
      const msgs = Array.isArray(th.messages) ? th.messages : [];
      const textMsgs = [];
      for (const m of msgs) {
        if (m && typeof m === 'object' && m.kind === 'revision') continue;
        const text = resolveNodeText(m, getNodeText);
        if (text.trim()) textMsgs.push(text);
      }
      const usedFiles = new Set();
      for (let nIdx = 0; nIdx < textMsgs.length; nIdx += 1) {
        const text = textMsgs[nIdx];
        if (/\(media:[^)]+\)/.test(text)) hasLocalMedia = true;
        const slug = nodeSlugFromMarkdown(text, `node-${nIdx + 1}`);
        const fname = uniqueName(`${padIndex(nIdx + 1, textMsgs.length)}-${slug}.md`, usedFiles);
        entries.push({ name: `${folder}/${fname}`, data: text });
        nodeCount += 1;
      }
    }

    // Collect notebook tabs from bundle.notebookTabs / studySheetTabs / notebook or first thread.notebook
    let nbTabs = normalizeNotebookTabs(
      (bundle && (bundle.notebookTabs || bundle.studySheetTabs || bundle.notebook)) || null
    );
    if (nbTabs.length === 0) {
      for (const th of threads) {
        if (th && th.notebook) {
          nbTabs = normalizeNotebookTabs(th.notebook);
          if (nbTabs.length > 0) break;
        }
      }
    }
    const usedNb = new Set();
    for (let k = 0; k < nbTabs.length; k += 1) {
      const tab = nbTabs[k];
      if (/\(media:[^)]+\)/.test(tab.content)) hasLocalMedia = true;
      const fname = uniqueName(`${padIndex(k + 1, nbTabs.length)}-${slugifySegment(tab.title, 'note')}.md`, usedNb);
      entries.push({ name: `_notebook/${fname}`, data: tab.content });
    }

    const filename = `${slugifySegment(bundle && bundle.title, 'workspace')}.zip`;
    return {
      filename,
      bytes: buildZip(entries),
      threadCount: threads.length,
      nodeCount,
      notebookCount: nbTabs.length,
      hasLocalMedia,
    };
  }

  function parseRawMarkdownArchive(rawEntries, fallbackTitle = 'Imported Workspace') {
    const mdEntries = [];
    for (const item of Array.isArray(rawEntries) ? rawEntries : []) {
      if (!item || !item.name) continue;
      const p = normalizeZipPath(item.name);
      if (!p || p.startsWith('__MACOSX/') || p.includes('/__MACOSX/')) continue;
      const base = p.split('/').pop() || '';
      if (!base || base.startsWith('.')) continue;
      if (!/\.(md|markdown)$/i.test(base)) continue;
      const text = String(item.text !== undefined ? item.text : (item.data || '')).replace(/^\uFEFF/, '');
      if (!text.trim()) continue;
      mdEntries.push({ path: p, text });
    }

    if (mdEntries.length === 0) {
      return { kind: 'empty', title: cleanDisplayTitle(fallbackTitle, 'Imported Notes'), nodes: [] };
    }

    // Strip a single shared wrapper directory (e.g. macOS zipping a folder)
    let rootTitle = '';
    while (mdEntries.length > 0 && mdEntries.every((e) => e.path.includes('/'))) {
      const firstSeg = mdEntries[0].path.split('/')[0];
      if (firstSeg && mdEntries.every((e) => e.path.split('/')[0] === firstSeg)) {
        if (/^_?notebook$/i.test(firstSeg)) break;
        rootTitle = cleanDisplayTitle(firstSeg, rootTitle || 'Imported Workspace');
        for (const e of mdEntries) {
          e.path = e.path.slice(firstSeg.length + 1);
        }
      } else {
        break;
      }
    }

    mdEntries.sort((a, b) =>
      a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' })
    );

    const hasSubfolder = mdEntries.some((e) => e.path.includes('/'));
    if (!hasSubfolder) {
      return {
        kind: 'thread',
        title: rootTitle || cleanDisplayTitle(fallbackTitle, 'Imported Thread'),
        nodes: mdEntries.map((e) => ({ filename: e.path, text: e.text })),
      };
    }

    const folderMap = new Map();
    const notebookRaw = [];
    const rootLoose = [];

    for (const e of mdEntries) {
      if (!e.path.includes('/')) {
        rootLoose.push(e);
        continue;
      }
      const slash = e.path.indexOf('/');
      const dir = e.path.slice(0, slash);
      const rest = e.path.slice(slash + 1);
      if (/^_notebook$/i.test(dir) || /^notebook$/i.test(dir)) {
        notebookRaw.push({ name: rest.split('/').pop() || rest, text: e.text });
        continue;
      }
      if (!folderMap.has(dir)) folderMap.set(dir, []);
      folderMap.get(dir).push({ name: rest, text: e.text });
    }

    const threads = [];
    for (const [dir, items] of folderMap.entries()) {
      threads.push({
        title: cleanDisplayTitle(dir, 'Thread'),
        verifiable: false,
        messages: items.map((x) => ({ kind: 'message', text: x.text })),
      });
    }
    if (rootLoose.length > 0) {
      threads.unshift({
        title: 'Notes',
        verifiable: false,
        messages: rootLoose.map((x) => ({ kind: 'message', text: x.text })),
      });
    }

    let notebookObj;
    if (notebookRaw.length > 0) {
      let cheatsheet = '';
      const tabs = [];
      for (const item of notebookRaw) {
        const title = cleanDisplayTitle(item.name, 'Note');
        if (!cheatsheet && /^cheatsheet$/i.test(title)) {
          cheatsheet = item.text;
        } else {
          tabs.push({ title, content: item.text });
        }
      }
      notebookObj = { cheatsheet, tabs };
    }

    if (threads.length === 0 && notebookObj) {
      threads.push({
        title: 'Notebook',
        verifiable: false,
        messages: notebookRaw.map((x) => ({ kind: 'message', text: x.text })),
        notebook: notebookObj,
      });
    } else if (threads.length > 0 && notebookObj) {
      threads[0].notebook = notebookObj;
    }

    return {
      kind: 'workspace',
      bundle: {
        format: 'threads-workspace-v1',
        title: rootTitle || cleanDisplayTitle(fallbackTitle, 'Imported Workspace'),
        threads,
      },
    };
  }

  const api = {
    crc32,
    buildZip,
    parseZip,
    slugifySegment,
    cleanDisplayTitle,
    buildThreadRawZip,
    buildWorkspaceRawZip,
    parseRawMarkdownArchive,
  };
  if (typeof window !== 'undefined') window.ThreadsZip = api;
  if (typeof globalThis !== 'undefined') globalThis.ThreadsZip = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
