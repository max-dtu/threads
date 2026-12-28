(() => {
  'use strict';

  // Pure headless domain & formatting logic (zero DOM references).
  // Every function takes explicit inputs so it can be unit-tested in Node.

  // ---------- ID, File & Formatting Helpers ----------
  function createId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatDuration(sec) {
    const total = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function classifyFile(file) {
    if (!file) return 'file';
    if (file.type && file.type.startsWith('image/')) return 'image';
    if (file.type && file.type.startsWith('audio/')) return 'audio';
    return 'file';
  }

  function getInitials(title) {
    const cleaned = (title || '').trim();
    if (!cleaned) return '#';
    const words = cleaned.split(/\s+/);
    if (words.length >= 2) {
      return (words[0][0] + words[1][0]).toUpperCase();
    }
    return cleaned.slice(0, 2).toUpperCase();
  }

  function getAvatarLabel(title) {
    const cleaned = (title || '').trim();
    if (!cleaned) return '#';
    const tokens = cleaned.split(/\s+/);
    const out = [];
    let words = 0;
    for (const tok of tokens) {
      if (/[\p{L}\p{N}]/u.test(tok)) {
        out.push(tok);
        words += 1;
        if (words >= 2) break;
      } else if (/\p{Extended_Pictographic}/u.test(tok)) {
        out.push(tok);
      }
    }
    return out.length ? out.join(' ') : cleaned.slice(0, 12);
  }

  function isSameDay(a, b) {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  function formatTime(ts) {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function formatDateLabel(ts, nowDate = new Date()) {
    const date = new Date(ts);
    const now = nowDate instanceof Date ? nowDate : new Date(nowDate);
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);

    if (isSameDay(date, now)) return 'Today';
    if (isSameDay(date, yesterday)) return 'Yesterday';

    const opts = { weekday: 'short', month: 'short', day: 'numeric' };
    if (date.getFullYear() !== now.getFullYear()) {
      opts.year = 'numeric';
    }
    return date.toLocaleDateString([], opts);
  }

  function formatListTime(ts, nowDate = new Date()) {
    if (!ts) return '';
    const date = new Date(ts);
    const now = nowDate instanceof Date ? nowDate : new Date(nowDate);
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);

    if (isSameDay(date, now)) return formatTime(ts);
    if (isSameDay(date, yesterday)) return 'Yesterday';

    const opts = { month: 'short', day: 'numeric' };
    if (date.getFullYear() !== now.getFullYear()) {
      opts.year = '2-digit';
    }
    return date.toLocaleDateString([], opts);
  }

  function parseEphemeralMeta(msg) {
    if (!msg || typeof msg !== 'object') {
      return { viewOnce: false, expiresAt: 0, cleanText: '' };
    }
    let viewOnce = Boolean(msg.viewOnce);
    let expiresAt = Number(msg.expiresAt) || 0;
    let raw = String(msg.text || '');
    while (raw) {
      const voMatch = raw.match(/^\[view-once\](?:\r?\n|$)/i);
      if (voMatch) {
        viewOnce = true;
        raw = raw.slice(voMatch[0].length);
        continue;
      }
      const expMatch = raw.match(/^\[expires:(\d+)\](?:\r?\n|$)/i);
      if (expMatch) {
        const ts = Number(expMatch[1]) || 0;
        if (ts > 0 && (!expiresAt || ts < expiresAt)) expiresAt = ts;
        raw = raw.slice(expMatch[0].length);
        continue;
      }
      break;
    }
    return { viewOnce, expiresAt, cleanText: raw };
  }

  function isMessageExpired(msg, thread, nowMs = Date.now()) {
    if (!msg || typeof msg !== 'object') return false;
    const kind = msg.kind || 'message';
    if (kind === 'system' || kind === 'cosign' || kind === 'vote' || kind === 'revision') return false;
    const meta = parseEphemeralMeta(msg);
    if (meta.expiresAt > 0 && nowMs >= meta.expiresAt) return true;
    const timerMs = Number(thread && thread.disappearAfterMs) || 0;
    if (timerMs > 0 && msg.createdAt && nowMs - Number(msg.createdAt) >= timerMs) return true;
    return false;
  }

  function formatDisappearLabel(ms) {
    const n = Number(ms) || 0;
    if (n <= 0) return 'Off';
    const hour = 3600 * 1000;
    const day = 24 * hour;
    if (n === day) return '24h';
    if (n % day === 0) return `${n / day}d`;
    if (n % hour === 0) return `${n / hour}h`;
    const mins = Math.max(1, Math.round(n / 60000));
    return `${mins}m`;
  }

  function getMessagePreviewText(msg) {
    if (!msg) return 'No messages yet';
    const eph = parseEphemeralMeta(msg);
    if (eph.viewOnce) return '👁 View-once message';
    if (eph.cleanText && eph.cleanText.trim()) {
      return eph.cleanText.replace(/\s+/g, ' ');
    }
    const atts = msg.attachments || [];
    if (atts.length === 0) return 'Empty message';
    if (atts.length === 1) {
      const a = atts[0];
      if (a.kind === 'image') return 'Photo';
      if (a.kind === 'audio') return `Voice note (${formatDuration(a.duration)})`;
      return `File: ${a.name}`;
    }
    return `${atts.length} attachments`;
  }

  // ---------- Thread Queries, Metadata & Extraction ----------
  function getSortedFilteredThreads(threads, searchQuery = '') {
    const q = String(searchQuery || '').trim().toLowerCase();
    const list = Array.isArray(threads) ? threads : [];
    const filtered = list.filter((thread) => {
      if (!q) return true;
      if (String(thread.title || '').toLowerCase().includes(q)) return true;
      return (thread.messages || []).some((m) => {
        if (m.text && m.text.toLowerCase().includes(q)) return true;
        return (m.attachments || []).some((a) => a.name && a.name.toLowerCase().includes(q));
      });
    });

    return filtered.slice().sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      return (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt);
    });
  }

  function getThreadScopeInfo(thread) {
    if (thread.isContact) {
      return {
        cls: 'is-contact',
        color: '#6366f1',
        icon: '👤',
        label: '👤 Contact',
        title: 'Direct encrypted contact thread',
      };
    }
    if (thread.isBroadcast) {
      const isReadOnly = Boolean(thread.sync && thread.sync.readOnly);
      return {
        cls: 'scope-broadcast',
        color: thread.color || '#f59e0b',
        icon: '📢',
        label: isReadOnly ? '📢 Channel (Read-only)' : '📢 Broadcast Channel',
        title: isReadOnly
          ? 'Broadcast Channel — read-only subscriber feed'
          : 'Broadcast Channel — only you can post; share subscribe link for followers',
      };
    }
    if (thread.listedOnBoard || thread.listingCategory || thread.published) {
      return {
        cls: 'is-public',
        color: '#f59e0b',
        icon: '🌐',
        label: '🌐 Public',
        title: 'Publicly listed on Browse',
      };
    }
    if (thread.sync || thread.joinedAsViewer || thread.isGroup) {
      const hasPw = Boolean(thread.sync && thread.sync.passwordProtected);
      return {
        cls: 'is-invite',
        color: '#3b82f6',
        icon: hasPw ? '🔐' : '👥',
        label: hasPw ? '🔐 Link + Password' : '👥 Invite-Only',
        title: hasPw
          ? 'Encrypted invite-only group protected by Link + Password'
          : 'Encrypted invite-only group — optionally protect with Link + Password in Share',
      };
    }
    return {
      cls: 'is-private',
      color: '#10b981',
      icon: '🔒',
      label: '🔒 Private',
      title: thread.verifiable
        ? 'Private — your messages stay only on this device (only a proof hash is anchored on-chain)'
        : 'Private — stays only on this device',
    };
  }

  function hasParticipatedInThread(thread, myFp = '') {
    if (!thread) return true;
    if (!thread.joinedAsViewer || thread.participated) return true;
    if (myFp) {
      return (thread.messages || []).some(
        (m) => m && m.author && m.author.fingerprint === myFp
      );
    }
    return false;
  }

  function formatThreadPublicIdLabel(thread) {
    if (!thread) return '';
    const pubId = thread.listingId || (thread.listingCategory ? thread.id.slice(0, 8) : '');
    if (!pubId) return '';
    const cat = thread.listingCategory || '';
    if (thread.isBroadcast || cat === 'channel') return thread.title || pubId;
    if (cat === 'skills') return `service/sell ${pubId}`;
    if (cat === 'club' || String(pubId).startsWith('circle-')) return `club ${pubId}`;
    if (cat === 'intro') return `intro ${pubId}`;
    if (cat === 'other') return `other ${pubId}`;
    return `donation ${pubId}`;
  }

  function getThreadDisplayTitle(thread) {
    if (!thread) return '';
    if (thread.isContact && thread.contactMeta && thread.contactMeta.name) {
      return thread.contactMeta.name;
    }
    if (thread.isBroadcast) return thread.title || '';
    if (thread.listingCategory || thread.listingId) {
      return formatThreadPublicIdLabel(thread) || thread.title;
    }
    return thread.title;
  }

  function collectThreadMedia(thread) {
    const gallery = [];
    const documents = [];
    const audio = [];
    const links = [];
    const urlRegex = /https?:\/\/[^\s<>"']+/gi;
    const msgs = (thread && thread.messages) || [];
    for (let msgIdx = 0; msgIdx < msgs.length; msgIdx += 1) {
      const msg = msgs[msgIdx];
      for (const att of msg.attachments || []) {
        const entry = {
          att,
          messageId: msg.id,
          createdAt: msg.createdAt,
          caption: msg.text || '',
        };
        if (att.kind === 'image') gallery.push(entry);
        else if (att.kind === 'audio') audio.push(entry);
        else documents.push(entry);
      }
      if (msg.text) {
        const matches = msg.text.match(urlRegex) || [];
        for (const rawUrl of matches) {
          const cleanUrl = rawUrl.replace(/[.,;:!?)\]]+$/, '');
          if (!/^https?:\/\//i.test(cleanUrl)) continue;
          links.push({
            url: cleanUrl,
            messageId: msg.id,
            createdAt: msg.createdAt,
          });
        }
      }
    }
    // Newest first inside media tabs
    gallery.reverse();
    documents.reverse();
    audio.reverse();
    links.reverse();
    return { gallery, documents, audio, links };
  }

  function findBacklinks(threads, thread) {
    if (!thread) return [];
    const curTitleLower = getThreadDisplayTitle(thread).trim().toLowerCase();
    const rawTitleLower = String(thread.title || '').trim().toLowerCase();
    if (!curTitleLower && !rawTitleLower) return [];
    return (threads || []).filter((other) => {
      if (!other || other.id === thread.id) return false;
      return (other.messages || []).some((m) => {
        if (!m || !m.text || !m.text.includes('[[')) return false;
        const matches = m.text.match(/\[\[[^\]\n]+\]\]/g) || [];
        return matches.some((tok) => {
          const inner = tok.slice(2, -2).trim().toLowerCase();
          return inner && (inner === curTitleLower || inner === rawTitleLower);
        });
      });
    });
  }

  // ---------- Contacts, Blocking & Group Membership ----------
  function normalizeFp(fp) {
    return String(fp || '').trim().toLowerCase();
  }

  function isContactBlocked(blockedContacts, fp) {
    const norm = normalizeFp(fp);
    if (!norm) return false;
    const list = Array.isArray(blockedContacts) ? blockedContacts : [];
    return list.some((b) => b && normalizeFp(b.fp) === norm);
  }

  function getThreadContactFp(thread) {
    if (!thread || !thread.isContact || thread.isGroup || !thread.contactMeta) return '';
    return normalizeFp(thread.contactMeta.publicId);
  }

  function isThreadBlocked(blockedContacts, thread) {
    const fp = getThreadContactFp(thread);
    return Boolean(fp && isContactBlocked(blockedContacts, fp));
  }

  function getThreadOwnerFp(thread) {
    if (!thread) return '';
    if (thread.ownerFp) return normalizeFp(thread.ownerFp);
    const first = thread.messages && thread.messages[0];
    return normalizeFp(first && first.author && first.author.fingerprint);
  }

  function resolveFriendlyNameForFp(threads, thread, fp) {
    const norm = normalizeFp(fp);
    if (!norm) return '';
    const msgs = (thread && thread.messages) || [];
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      const a = msgs[i] && msgs[i].author;
      if (a && normalizeFp(a.fingerprint) === norm && a.name && normalizeFp(a.name) !== norm) {
        return a.name;
      }
    }
    const contact = (threads || []).find(
      (th) => th && th.isContact && th.contactMeta && normalizeFp(th.contactMeta.publicId) === norm
    );
    if (contact && contact.contactMeta && contact.contactMeta.name) {
      return contact.contactMeta.name;
    }
    return norm;
  }

  function collectThreadMembers(threads, thread, myFp, signingIdentity) {
    if (!thread) return [];
    const ownerFp = getThreadOwnerFp(thread);
    const removed = new Set(
      (Array.isArray(thread.removedMemberFps) ? thread.removedMemberFps : []).map(normalizeFp).filter(Boolean)
    );
    const leftSet = new Set();
    const lastLeaveIdx = new Map();
    const lastActiveIdx = new Map();
    (thread.messages || []).forEach((m, idx) => {
      const aFp = normalizeFp(m && m.author && m.author.fingerprint);
      if (!aFp) return;
      if (m.kind === 'system' && typeof m.text === 'string') {
        const lm = m.text.match(/^👋 .+ \(([a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4})\) left the group\.$/i);
        if (lm && normalizeFp(lm[1]) === aFp) {
          lastLeaveIdx.set(aFp, idx);
        }
      } else {
        lastActiveIdx.set(aFp, idx);
      }
    });
    for (const [fp, lIdx] of lastLeaveIdx.entries()) {
      const aIdx = lastActiveIdx.has(fp) ? lastActiveIdx.get(fp) : -1;
      if (lIdx > aIdx) leftSet.add(fp);
    }

    const myFpNorm = normalizeFp(myFp);
    const map = new Map();
    const add = (rawFp, fallbackName = '') => {
      const fp = normalizeFp(rawFp);
      if (!fp || removed.has(fp) || leftSet.has(fp) || !/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(fp)) return;
      if (!map.has(fp)) {
        const name = fallbackName || resolveFriendlyNameForFp(threads, thread, fp) || fp;
        map.set(fp, {
          fp,
          name,
          isOwner: Boolean(ownerFp && fp === ownerFp),
          isMe: Boolean(myFpNorm && fp === myFpNorm),
        });
      }
    };

    if (ownerFp) add(ownerFp);
    if (myFpNorm && (thread.isGroup || thread.sync)) {
      const myName =
        signingIdentity && signingIdentity.nameConfirmed && signingIdentity.displayName
          ? signingIdentity.displayName
          : resolveFriendlyNameForFp(threads, thread, myFpNorm);
      add(myFpNorm, myName);
    }
    for (const fp of Array.isArray(thread.groupMemberFps) ? thread.groupMemberFps : []) {
      add(fp);
    }
    for (const m of thread.messages || []) {
      if (m && m.author && m.author.fingerprint) {
        add(m.author.fingerprint);
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
      if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  // ---------- Browse Listing & Voucher Logic ----------
  function parseLabeledField(text, patterns) {
    const lines = String(text || '').split(/\r?\n/);
    for (const line of lines) {
      for (const re of patterns) {
        const m = line.match(re);
        if (m && m[1] && m[1].trim()) return m[1].trim();
      }
    }
    return '';
  }

  function parseBrowseListingFields(text, fallbackTitle, locationOverride = '') {
    const nameVal =
      parseLabeledField(text, [
        /^Family Code[^:]*:\s*(.+)$/i,
        /^رمز الأسرة[^:]*:\s*(.+)$/i,
        /^Seller\s*\/\s*Teacher[^:]*:\s*(.+)$/i,
        /^اسم البائع[^:]*:\s*(.+)$/i,
        /^School\s*\/\s*Organization[^:]*:\s*(.+)$/i,
        /^اسم المدرسة[^:]*:\s*(.+)$/i,
        /^Club\s*\/\s*Group[^:]*:\s*(.+)$/i,
        /^اسم النادي[^:]*:\s*(.+)$/i,
        /^Title\s*\/\s*Topic[^:]*:\s*(.+)$/i,
        /^العنوان[^:]*:\s*(.+)$/i,
        /^Circle\s*\/\s*Cooperative[^:]*:\s*(.+)$/i,
      ]) || fallbackTitle;
    const locVal =
      (locationOverride || '').trim() ||
      parseLabeledField(text, [/^City\s*\/\s*Area[^:]*:\s*(.+)$/i, /^المدينة[^:]*:\s*(.+)$/i, /^الموقع[^:]*:\s*(.+)$/i, /^Location[^:]*:\s*(.+)$/i]) ||
      'Local / Online';
    const needVal =
      parseLabeledField(text, [
        /^Household[^:]*:\s*(.+)$/i,
        /^الاحتياجات الشهرية[^:]*:\s*(.+)$/i,
        /^Service or Product[^:]*:\s*(.+)$/i,
        /^الخدمة أو المنتج[^:]*:\s*(.+)$/i,
        /^Equipment Requested[^:]*:\s*(.+)$/i,
        /^المعدات المطلوبة[^:]*:\s*(.+)$/i,
        /^Topic\s*\/\s*Activity[^:]*:\s*(.+)$/i,
        /^المجال[^:]*:\s*(.+)$/i,
        /^Details[^:]*:\s*(.+)$/i,
        /^التفاصيل[^:]*:\s*(.+)$/i,
        /^Goal[^:]*:\s*(.+)$/i,
        /^الهدف[^:]*:\s*(.+)$/i,
      ]) || nameVal;
    const priceVal = parseLabeledField(text, [/^Price[^:]*:\s*(.+)$/i, /^السعر[^:]*:\s*(.+)$/i]);
    const voucherVal =
      parseLabeledField(text, [
        /^Trusted Female Voucher[^:]*:\s*(.+)$/i,
        /^الجهة الضامنة[^:]*:\s*(.+)$/i,
        /^Local Voucher[^:]*:\s*(.+)$/i,
      ]) ||
      'Pending local voucher sign-off';
    const rawSocialUrl = parseLabeledField(text, [
      /^School Social[^:]*:\s*(.+)$/i,
      /^رابط صفحة المدرسة[^:]*:\s*(.+)$/i,
      /^رابط فيديو من داخل المدرسة[^:]*:\s*(.+)$/i,
    ]);
    const rawVillageUrl = parseLabeledField(text, [
      /^Village\s*\/\s*Town[^:]*:\s*(.+)$/i,
      /^رابط مجموعة القرية[^:]*:\s*(.+)$/i,
    ]);
    const socialVideoUrl = /^https?:\/\/\S+$/i.test(rawSocialUrl) ? rawSocialUrl : '';
    const villageGroupUrl = /^https?:\/\/\S+$/i.test(rawVillageUrl) ? rawVillageUrl : '';
    const rawStudents = parseLabeledField(text, [
      /^Students\s*Impacted[^:]*:\s*(.+)$/i,
      /^Number\s*of\s*Students[^:]*:\s*(.+)$/i,
      /^عدد\s*الطلاب[^:]*:\s*(.+)$/i,
    ]);
    const normalizedStudents = String(rawStudents || '').replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
    const studentsMatch = normalizedStudents.match(/(\d+)/);
    const studentsParsed = studentsMatch ? parseInt(studentsMatch[1], 10) : 0;
    const studentsImpacted = Number.isFinite(studentsParsed) && studentsParsed > 0
      ? Math.min(100000, studentsParsed)
      : 0;
    return { nameVal, locVal, needVal, priceVal, voucherVal, socialVideoUrl, villageGroupUrl, studentsImpacted };
  }

  function isFirstAnnouncementNode(thread, nodeId) {
    if (!thread || !nodeId || !thread.listingCategory) return false;
    if (thread.listingCategory === 'intro') return false;
    const firstNode = (thread.messages || []).find(
      (m) => m && m.kind !== 'revision' && m.kind !== 'system' && m.kind !== 'vote'
    );
    return Boolean(firstNode && firstNode.id === nodeId);
  }

  function isFirstListingNode(thread, nodeId) {
    return Boolean(thread && thread.listedOnBoard && thread.listingId && isFirstAnnouncementNode(thread, nodeId));
  }

  function matchTrustedVoucher(vouchersList, fingerprint) {
    const norm = normalizeFp(fingerprint);
    if (!norm) return null;
    const list = Array.isArray(vouchersList) ? vouchersList : [];
    return (
      list.find((v) => v && extractVoucherFingerprints(v).includes(norm)) || null
    );
  }

  // ---------- Pure State Mutation Helpers ----------
  function removeAttachmentFromMessage(thread, messageId, attachmentId) {
    if (!thread || !messageId || !attachmentId) return false;
    const ownerMsg = (thread.messages || []).find((m) => m && m.id === messageId);
    if (!ownerMsg) return false;
    let changed = false;
    if (Array.isArray(ownerMsg.attachments)) {
      const next = ownerMsg.attachments.filter((a) => a && a.id !== attachmentId);
      if (next.length !== ownerMsg.attachments.length) {
        ownerMsg.attachments = next;
        changed = true;
      }
    }
    if (ownerMsg.text && ownerMsg.text.includes(`(media:${attachmentId})`)) {
      const escapedId = String(attachmentId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      ownerMsg.text = ownerMsg.text
        .replace(new RegExp(`!\\[[^\\]\\n]*\\]\\(media:${escapedId}\\)\\n?`, 'g'), '')
        .trim();
      ownerMsg.editedAt = Date.now();
      changed = true;
    }
    if (changed) {
      thread.updatedAt = Date.now();
    }
    return changed;
  }

  // ---------- Fund / Ledger View-Model Logic ----------
  function formatFundNum(num) {
    const n = Number(num) || 0;
    return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  function findLedgerEntryByRef(ledgerEntries, refCode) {
    const clean = String(refCode || '').trim().toUpperCase();
    if (!clean) return null;
    const list = Array.isArray(ledgerEntries) ? ledgerEntries : [];
    return (
      list.find(
        (m) => m && m.ledger && String(m.ledger.ref || '').trim().toUpperCase() === clean
      ) || null
    );
  }

  function filterLedgerEntries(ledgerEntries, filterKey = 'all') {
    const list = Array.isArray(ledgerEntries) ? ledgerEntries : [];
    return list
      .slice()
      .reverse()
      .filter((m) => {
        if (!m || !m.ledger) return false;
        if (filterKey === 'in') return m.ledger.direction !== 'out';
        if (filterKey === 'out') return m.ledger.direction === 'out';
        if (filterKey === 'receipts') {
          return Array.isArray(m.attachments) && m.attachments.some((a) => a && a.kind === 'image');
        }
        return true;
      });
  }

  function computeFundViewModel(thread, summary, { filter = 'all', highlightRef = '' } = {}) {
    const safeSummary = Array.isArray(summary) ? summary : [];
    const isWritable = Boolean(
      thread && !(thread.sync && thread.sync.readOnly) && !(thread.verifiable && thread.sealed)
    );
    const ledgerEntries = ((thread && thread.messages) || []).filter(
      (m) => m && m.kind === 'ledger' && m.ledger
    );
    const goalCur = String(
      (thread && thread.fundGoal && thread.fundGoal.currency) ||
        (safeSummary[0] && safeSummary[0].currency) ||
        'USD'
    ).toUpperCase();
    const goalAmt = Number(thread && thread.fundGoal && thread.fundGoal.amount) || 0;
    const primary = safeSummary.find((s) => s.currency === goalCur) || {
      currency: goalCur,
      totalIn: 0,
      totalOut: 0,
      balance: 0,
      count: 0,
    };
    const pct = goalAmt > 0 ? Math.min(100, Math.round((primary.totalIn / goalAmt) * 100)) : 0;
    const cleanHighlightRef = String(highlightRef || '').trim().toUpperCase();
    const lookupMatch = cleanHighlightRef
      ? findLedgerEntryByRef(ledgerEntries, cleanHighlightRef)
      : null;
    const filtered = filterLedgerEntries(ledgerEntries, filter);
    return {
      isWritable,
      ledgerEntries,
      goalCur,
      goalAmt,
      primary,
      pct,
      filtered,
      lookupMatch,
      cleanHighlightRef,
    };
  }

  // ---------- Backup & Transfer Logic ----------
  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[ch]);
  }

  function formatBackupAge(ts, nowMs = Date.now()) {
    if (!ts || ts <= 0) return 'Never';
    const diff = nowMs - ts;
    if (diff < 60 * 60 * 1000) return 'Just now';
    const days = Math.floor(diff / (24 * 60 * 60 * 1000));
    if (days <= 0) return 'Today';
    if (days === 1) return '1d ago';
    return `${days}d ago`;
  }

  function computeBackupReminderState({
    threads,
    lastBackupAt = 0,
    snoozeUntil = 0,
    nowMs = Date.now(),
    staleMs = 30 * 24 * 60 * 60 * 1000,
  } = {}) {
    const badgeText = formatBackupAge(lastBackupAt, nowMs);
    const isWarn = !lastBackupAt || nowMs - lastBackupAt > staleMs;
    const realThreads = (Array.isArray(threads) ? threads : []).filter((th) => th && !th.isSandbox);
    const hasImportantActivity = realThreads.some(
      (th) =>
        (Array.isArray(th.messages) && th.messages.length > 0) ||
        th.isContact ||
        th.isGroup ||
        th.verifiable ||
        th.listedOnBoard
    );
    if (!hasImportantActivity || snoozeUntil > nowMs) {
      return { badgeText, isWarn, showReminder: false, reminderMessage: '' };
    }
    if (lastBackupAt > 0) {
      const latestActivity = realThreads.reduce(
        (max, th) => Math.max(max, Number(th.updatedAt) || 0),
        0
      );
      if (nowMs - lastBackupAt <= staleMs || latestActivity <= lastBackupAt) {
        return { badgeText, isWarn, showReminder: false, reminderMessage: '' };
      }
      return {
        badgeText,
        isWarn,
        showReminder: true,
        reminderMessage: 'It has been over 30 days since your last backup. Save a fresh copy.',
      };
    }
    return {
      badgeText,
      isWarn,
      showReminder: true,
      reminderMessage: 'Save your backup key so you never lose your ID or chats.',
    };
  }

  function parseTransferCode(raw) {
    let text = String(raw || '').trim();
    if (!text) return null;
    const hashIdx = text.indexOf('#transfer=');
    if (hashIdx !== -1) {
      text = text.slice(hashIdx + '#transfer='.length).split('&')[0].trim();
    }
    const dotIdx = text.indexOf('.');
    if (dotIdx <= 0) return null;
    const transferId = text.slice(0, dotIdx).trim().toLowerCase();
    const transferKey = text.slice(dotIdx + 1).trim();
    if (!/^[a-f0-9]{32}$/.test(transferId) || transferKey.length < 20) return null;
    return { transferId, transferKey };
  }

  function sanitizeAvatarColor(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim().toLowerCase();
    return /^#[0-9a-f]{6}$/.test(trimmed) ? trimmed : null;
  }

  function sanitizeThreadAvatar(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.kind === 'emoji') {
      if (typeof raw.value !== 'string') return null;
      const value = raw.value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 8);
      return value ? { kind: 'emoji', value } : null;
    }
    if (raw.kind === 'image') {
      if (typeof raw.dataUrl !== 'string' || raw.dataUrl.length > 80000) return null;
      if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(raw.dataUrl)) return null;
      return { kind: 'image', dataUrl: raw.dataUrl };
    }
    return null;
  }

  function sanitizeBackupThreads(rawThreads, defaultColor = '#10b981', idFn = createId, nowMs = Date.now()) {
    const list = Array.isArray(rawThreads) ? rawThreads : [];
    return list
      .filter((t) => t && typeof t.title === 'string' && Array.isArray(t.messages))
      .map((t) => {
        const cleanAvatar = sanitizeThreadAvatar(t.avatar);
        const cleanAvatarColor = sanitizeAvatarColor(t.avatarColor);
        const avatarUpdatedAt = Number(t.avatarUpdatedAt) || 0;
        const { avatar: _a, avatarColor: _ac, avatarUpdatedAt: _au, ...rest } = t;
        return {
          ...rest,
          id: typeof t.id === 'string' ? t.id : idFn(),
          title: t.title.slice(0, 60),
          color: typeof t.color === 'string' ? t.color : defaultColor,
          ...(cleanAvatar ? { avatar: cleanAvatar } : {}),
          ...(cleanAvatarColor ? { avatarColor: cleanAvatarColor } : {}),
          ...(avatarUpdatedAt > 0 ? { avatarUpdatedAt } : {}),
          pinned: Boolean(t.pinned),
          createdAt: Number(t.createdAt) || nowMs,
          updatedAt: Number(t.updatedAt) || nowMs,
          messages: t.messages
            .filter((m) => m && (typeof m.text === 'string' || Array.isArray(m.attachments)))
            .map((m) => ({
              ...m,
              id: typeof m.id === 'string' ? m.id : idFn(),
              text: typeof m.text === 'string' ? m.text : '',
              createdAt: Number(m.createdAt) || nowMs,
              ...(m.editedAt ? { editedAt: Number(m.editedAt) } : {}),
              ...(Array.isArray(m.attachments) ? { attachments: m.attachments } : {}),
            })),
        };
      });
  }

  function sanitizeBlockedContacts(rawList, nowMs = Date.now()) {
    if (!Array.isArray(rawList)) return null;
    const seenFp = new Set();
    return rawList
      .filter((b) => b && (typeof b === 'string' || b.fp))
      .map((b) => {
        const fp = normalizeFp(typeof b === 'string' ? b : b.fp);
        return {
          fp,
          name: typeof b === 'string' ? fp : String(b.name || fp).slice(0, 80),
          blockedAt: typeof b === 'string' ? nowMs : Number(b.blockedAt) || nowMs,
        };
      })
      .filter((b) => {
        if (!b.fp || seenFp.has(b.fp)) return false;
        seenFp.add(b.fp);
        return true;
      });
  }

  // ---------- Device Summary & Support Helpers ----------
  function parseUserAgentSummary(uaString, { isBrave = false, hints = null } = {}) {
    const ua = String(uaString || '');
    const browser = /SamsungBrowser/i.test(ua)
      ? 'Samsung Internet'
      : /OPR|Opera/i.test(ua)
        ? 'Opera'
        : /DuckDuckGo/i.test(ua)
          ? 'DuckDuckGo'
          : /EdgA?|EdgiOS|Edge/i.test(ua)
            ? 'Edge'
            : /Firefox|FxiOS/i.test(ua)
              ? 'Firefox'
              : isBrave
                ? 'Brave'
                : /Chrome|CriOS/i.test(ua)
                  ? 'Chrome'
                  : /Safari/i.test(ua)
                    ? 'Safari'
                    : 'Browser';

    let model = '';
    let platform = '';
    let osVersion = '';
    if (hints && typeof hints === 'object') {
      if (hints.model) model = String(hints.model).trim();
      if (hints.platform) platform = String(hints.platform).trim();
      if (hints.platformVersion) osVersion = String(hints.platformVersion).trim().replace(/\.0+$/, '');
    }
    if (!model) {
      const androidMatch = ua.match(/Android[^;]*;\s*([^;)]+?)(?:\s+Build\/|\))/i);
      if (androidMatch && androidMatch[1] && androidMatch[1].trim() !== 'K') {
        model = androidMatch[1].trim();
      } else if (/iPhone/i.test(ua)) {
        model = 'iPhone';
      } else if (/iPad/i.test(ua)) {
        model = 'iPad';
      } else if (/Macintosh/i.test(ua)) {
        model = 'Mac';
      } else if (/Windows/i.test(ua)) {
        model = 'Windows PC';
      } else if (/Android/i.test(ua)) {
        model = 'Android Phone';
      } else {
        model = 'Unknown Device';
      }
    }
    if (!platform) {
      platform = /Android/i.test(ua)
        ? 'Android'
        : /iPhone|iPad|iPod/i.test(ua)
          ? 'iOS'
          : /Macintosh/i.test(ua)
            ? 'macOS'
            : /Windows/i.test(ua)
              ? 'Windows'
              : 'Web';
    }
    if (!osVersion) {
      const aVer = ua.match(/Android\s+([0-9.]+)/i);
      const iVer = ua.match(/OS\s+([0-9_]+)\s+like Mac OS X/i);
      const mVer = ua.match(/Mac OS X\s+([0-9_]+)/i);
      const wVer = ua.match(/Windows NT\s+([0-9.]+)/i);
      if (aVer) osVersion = aVer[1];
      else if (iVer) osVersion = iVer[1].replace(/_/g, '.');
      else if (mVer) osVersion = mVer[1].replace(/_/g, '.');
      else if (wVer) osVersion = wVer[1];
    }
    const osLabel = osVersion ? `${platform} ${osVersion}` : platform;
    return { model, os: osLabel, browser, label: `${model} · ${osLabel} · ${browser}` };
  }

  async function getDeviceSummary(navObj) {
    const nav = navObj || (typeof navigator !== 'undefined' ? navigator : null);
    const ua = (nav && nav.userAgent) || '';
    const isBrave = Boolean(nav && nav.brave && typeof nav.brave.isBrave === 'function');
    let hints = null;
    if (nav && nav.userAgentData && typeof nav.userAgentData.getHighEntropyValues === 'function') {
      try {
        hints = await nav.userAgentData.getHighEntropyValues(['model', 'platform', 'platformVersion']);
      } catch {
        hints = null;
      }
    }
    return parseUserAgentSummary(ua, { isBrave, hints });
  }

  function extractVoucherFingerprints(voucher) {
    if (!voucher || typeof voucher !== 'object') return [];
    const rawList = Array.isArray(voucher.devices)
      ? voucher.devices.map((d) => d && d.fingerprint).filter(Boolean)
      : Array.isArray(voucher.fingerprints)
        ? voucher.fingerprints
        : voucher.fingerprint
          ? [voucher.fingerprint]
          : [];
    return Array.from(
      new Set(
        rawList
          .map((fp) => normalizeFp(fp))
          .filter((fp) => /^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(fp))
      )
    );
  }

  function formatFeedbackText({ kind = 'bug', userText = '', includeDiag = true, diagText = '' } = {}) {
    const label = kind === 'feature' ? 'Feature Request' : 'Bug Report';
    const body = String(userText || '').trim();
    return `[${label}]\n${body}${includeDiag && diagText ? `\n\n--- Technical Debug Info ---\n${diagText}` : ''}`;
  }

  // ---------- Browse Listing Validation & Payload Builders ----------
  function hasMinimumListingContent(firstText, minLen = 15) {
    const strippedContent = String(firstText || '')
      .split('\n')
      .map((line) => {
        const tr = line.trim();
        if (!tr || /^---.*---$/.test(tr)) return '';
        const ci = tr.indexOf(':');
        return ci > 0 && ci < 70 ? tr.slice(ci + 1).trim() : tr;
      })
      .filter(Boolean)
      .join(' ')
      .trim();
    return strippedContent.length >= minLen;
  }

  function buildBrowseListingPayload({
    thread,
    firstText,
    identity,
    locationOverride = '',
    devGithub = '',
    liveLink = '',
    deleteTokenHash = '',
    today = new Date().toISOString().slice(0, 10),
  }) {
    const cat = thread.listingCategory || 'equipment';
    const { nameVal, locVal, needVal, priceVal, voucherVal, socialVideoUrl, villageGroupUrl, studentsImpacted } =
      parseBrowseListingFields(firstText, thread.title, locationOverride);
    const needLine = priceVal ? `${needVal} · ${priceVal}` : needVal;
    const isClub = cat === 'club';
    const id = thread.listingId || `${thread.id.slice(0, 8)}-${Date.now().toString(36).slice(-4)}`;

    if (isClub) {
      return {
        id,
        status: 'open',
        category: 'club',
        seatsTaken: 1,
        seatsMax: 6,
        hostName: identity.displayName || nameVal,
        hostFingerprint: identity.fingerprint || '',
        deleteTokenHash,
        ...(devGithub ? { isDevTest: true, devGithub } : {}),
        ...(liveLink ? { liveLink } : {}),
        createdAt: today,
        en: {
          title: nameVal,
          location: locVal,
          summary: String(firstText || '').slice(0, 380),
        },
        ar: {
          title: nameVal,
          location: locVal,
          summary: String(firstText || '').slice(0, 380),
        },
      };
    }

    return {
      id,
      status: 'open',
      category: cat,
      studentsImpacted: studentsImpacted || 1,
      timestamped: (thread.anchors || []).length > 0,
      vouchedBy: voucherVal,
      voucherFingerprint: '',
      requesterName: identity.displayName || nameVal,
      requesterFingerprint: identity.fingerprint || '',
      deleteTokenHash,
      ...(socialVideoUrl ? { socialVideoUrl } : {}),
      ...(villageGroupUrl ? { villageGroupUrl } : {}),
      ...(cat === 'family_essentials' ? { anonymousFamily: true } : {}),
      ...(devGithub ? { isDevTest: true, devGithub } : {}),
      tipHash: (thread.messages[thread.messages.length - 1] && thread.messages[thread.messages.length - 1].nodeHash) || '',
      ...(liveLink ? { liveLink } : {}),
      createdAt: today,
      en: {
        title: nameVal,
        location: locVal,
        need: needLine,
        summary: String(firstText || '').slice(0, 380),
      },
      ar: {
        title: nameVal,
        location: locVal,
        need: needLine,
        summary: String(firstText || '').slice(0, 380),
      },
      milestones: [
        {
          date: today,
          labelEn: `Signed by ${identity.displayName || nameVal} & added to Browse`,
        },
      ],
    };
  }

  function buildRevisedListingPayload({
    thread,
    existing = {},
    newText,
    identity,
    liveLink = '',
    deleteTokenHash = '',
    today = new Date().toISOString().slice(0, 10),
  }) {
    const cat = thread.listingCategory;
    const isClub = cat === 'club';
    const { nameVal, locVal, needVal, priceVal, voucherVal, socialVideoUrl, villageGroupUrl } =
      parseBrowseListingFields(newText, thread.title);
    const needLine = priceVal ? `${needVal} · ${priceVal}` : needVal;

    if (isClub) {
      return {
        ...existing,
        id: thread.listingId,
        status: 'open',
        category: 'club',
        seatsTaken: existing.seatsTaken || 1,
        seatsMax: existing.seatsMax || 6,
        hostName: existing.hostName || identity.displayName || nameVal,
        hostFingerprint: existing.hostFingerprint || identity.fingerprint || '',
        ...(deleteTokenHash ? { deleteTokenHash } : {}),
        ...(liveLink ? { liveLink } : {}),
        createdAt: existing.createdAt || today,
        en: { title: nameVal, location: locVal, summary: String(newText || '').slice(0, 380) },
        ar: { title: nameVal, location: locVal, summary: String(newText || '').slice(0, 380) },
      };
    }

    return {
      ...existing,
      id: thread.listingId,
      status: 'open',
      category: cat,
      vouched: Boolean(existing.vouched),
      vouchedBy: existing.vouched ? existing.vouchedBy : voucherVal,
      requesterName: existing.requesterName || identity.displayName || nameVal,
      requesterFingerprint: existing.requesterFingerprint || identity.fingerprint || '',
      ...(deleteTokenHash ? { deleteTokenHash } : {}),
      ...(socialVideoUrl ? { socialVideoUrl } : {}),
      ...(villageGroupUrl ? { villageGroupUrl } : {}),
      tipHash:
        (thread.messages[thread.messages.length - 1] && thread.messages[thread.messages.length - 1].nodeHash) ||
        existing.tipHash ||
        '',
      ...(liveLink ? { liveLink } : {}),
      createdAt: existing.createdAt || today,
      en: { title: nameVal, location: locVal, need: needLine, summary: String(newText || '').slice(0, 380) },
      ar: { title: nameVal, location: locVal, need: needLine, summary: String(newText || '').slice(0, 380) },
    };
  }

  // ---------- Sandboxed Website Embeds & Offline Mini-Apps ----------
  function normalizeEmbedUrl(rawUrl) {
    const raw = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(raw)) return null;
    let u;
    try {
      u = new URL(raw);
    } catch {
      return null;
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.replace(/^www\./i, '');
    let embedUrl = u.href;

    // Auto-convert YouTube / Vimeo share links to privacy-friendly embed URLs
    let provider = null;
    let isShort = false;
    let videoId = null;
    const ytMatch =
      /(?:^|\.)youtube\.com$/i.test(u.hostname)
        ? u.pathname === '/watch'
          ? u.searchParams.get('v')
          : (u.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{6,20})/) || [])[1]
        : /(?:^|\.)youtu\.be$/i.test(u.hostname)
          ? (u.pathname.match(/^\/([a-zA-Z0-9_-]{6,20})/) || [])[1]
          : null;
    if (ytMatch && /^[a-zA-Z0-9_-]{6,20}$/.test(ytMatch)) {
      provider = 'youtube';
      isShort = /(?:^|\.)youtube\.com$/i.test(u.hostname) && /^\/shorts\//i.test(u.pathname);
      videoId = ytMatch;
      embedUrl = `https://www.youtube-nocookie.com/embed/${ytMatch}`;
    } else if (/^(?:www\.)?vimeo\.com$/i.test(u.hostname)) {
      const vm = u.pathname.match(/^\/(\d+)/);
      if (vm) {
        provider = 'vimeo';
        videoId = vm[1];
        embedUrl = `https://player.vimeo.com/video/${vm[1]}`;
      }
    }

    return { embedUrl, openUrl: u.href, host, provider, isShort, videoId };
  }

  function parseEmbedBlock(rawText, defaultTitle = '') {
    const lines = String(rawText || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    let url = '';
    let title = String(defaultTitle || '').trim();
    let height = null;

    for (const line of lines) {
      const urlKv = line.match(/^url\s*:\s*(.+)$/i);
      const titleKv = line.match(/^title\s*:\s*(.+)$/i);
      const heightKv = line.match(/^height\s*:\s*(\d+)/i);
      if (urlKv) {
        url = urlKv[1].trim();
      } else if (titleKv) {
        title = titleKv[1].trim().slice(0, 80);
      } else if (heightKv) {
        const h = parseInt(heightKv[1], 10);
        if (Number.isFinite(h)) height = Math.max(180, Math.min(900, h));
      } else if (!url && /^https?:\/\//i.test(line)) {
        url = line;
      }
    }

    const norm = normalizeEmbedUrl(url);
    if (!norm) return null;
    const defaultLabel = norm.isShort
      ? 'YouTube Short'
      : norm.provider === 'youtube'
        ? 'YouTube Video'
        : norm.provider === 'vimeo'
          ? 'Vimeo Video'
          : norm.host;
    return {
      embedUrl: norm.embedUrl,
      openUrl: norm.openUrl,
      host: norm.host,
      provider: norm.provider,
      isShort: norm.isShort,
      title: title || defaultLabel,
      height: height !== null ? height : (norm.isShort ? 460 : 380),
    };
  }

  function classifyBareLink(rawUrl) {
    const norm = normalizeEmbedUrl(rawUrl);
    if (!norm) return null;
    if (norm.provider === 'youtube' || norm.provider === 'vimeo') {
      return {
        kind: 'video',
        embedUrl: norm.embedUrl,
        openUrl: norm.openUrl,
        host: norm.host,
        provider: norm.provider,
        isShort: norm.isShort,
        title: norm.isShort ? 'YouTube Short' : norm.provider === 'youtube' ? 'YouTube Video' : 'Vimeo Video',
        height: norm.isShort ? 460 : 340,
      };
    }
    let cleanPath = '';
    try {
      const u = new URL(norm.openUrl);
      cleanPath = decodeURIComponent(u.pathname || '').replace(/\/+$/, '');
    } catch {
      cleanPath = '';
    }
    const segs = cleanPath.split('/').filter(Boolean);
    const lastSeg = segs.length > 0 ? segs[segs.length - 1] : '';
    const readableTitle = lastSeg
      ? lastSeg.replace(/[-_]+/g, ' ').replace(/\.(html?|php|aspx?)$/i, '').trim()
      : '';
    const title = readableTitle
      ? (readableTitle.length > 60 ? `${readableTitle.slice(0, 57).trim()}…` : readableTitle)
      : norm.host;
    const subRaw = cleanPath && cleanPath !== '/' ? `${norm.host}${cleanPath}` : norm.host;
    const subtitle = subRaw.length > 64 ? `${subRaw.slice(0, 61).trim()}…` : subRaw;
    return {
      kind: 'link',
      openUrl: norm.openUrl,
      host: norm.host,
      title,
      subtitle,
    };
  }

  function parseMiniAppBlock(codeText) {
    const source = String(codeText || '');
    const titleMatch = source.match(/<!--\s*title:\s*([^-\n][^>\n]*?)\s*-->/i);
    const heightMatch = source.match(/<!--\s*height:\s*(\d+)\s*-->/i);
    const title = titleMatch ? titleMatch[1].trim().slice(0, 60) : 'Mini-App';
    const rawHeight = heightMatch ? parseInt(heightMatch[1], 10) : 360;
    const height = Number.isFinite(rawHeight) ? Math.max(160, Math.min(900, rawHeight)) : 360;
    const hasDocShell = /<!doctype\s+html|<html[\s>]/i.test(source);
    const srcdoc = hasDocShell
      ? source
      : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:12px;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;}*,*::before,*::after{box-sizing:inherit;}</style></head><body>${source}</body></html>`;
    return { title, height, srcdoc, source };
  }

  function formatMessageForTerminal(text) {
    let out = String(text || '');
    out = out.replace(/```embed\n([\s\S]*?)```/gi, (_, body) => {
      const parsed = parseEmbedBlock(body);
      return parsed ? `[Embed: ${parsed.title} — ${parsed.openUrl}]` : '[Invalid embed]';
    });
    out = out.replace(/```(?:app|html-app)\n([\s\S]*?)```/gi, (_, body) => {
      const parsed = parseMiniAppBlock(body);
      const lineCount = String(body || '').trim().split(/\r?\n/).filter(Boolean).length;
      return `[Mini-App: ${parsed.title} (${lineCount} lines — open in Web GUI to run)]`;
    });
    out = out.replace(
      /^\[embed(?::([^\]]+))?\]\((https?:\/\/[^\s)]+)\)$/gim,
      (_, customTitle, url) => {
        const parsed = parseEmbedBlock(url, customTitle || '');
        return parsed ? `[Embed: ${parsed.title} — ${parsed.openUrl}]` : url;
      }
    );
    return out;
  }

  function sanitizeCustomTemplates(rawList) {
    if (!Array.isArray(rawList)) return [];
    const seen = new Set();
    const out = [];
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || '').trim();
      const name = String(item.name || '').trim().slice(0, 60);
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      const seedMessages = Array.isArray(item.seedMessages)
        ? item.seedMessages.map((s) => String(s || '')).filter((s) => s.trim()).slice(0, 10)
        : [];
      const starterDraft = String(item.starterDraft || (seedMessages[0] || ''));
      out.push({
        id,
        name,
        subtitle: String(item.subtitle || 'Custom template').trim().slice(0, 90) || 'Custom template',
        color: String(item.color || '#10b981'),
        verifiable: Boolean(item.verifiable),
        isBroadcast: Boolean(item.isBroadcast),
        starterDraft,
        seedMessages,
        custom: true,
        createdAt: Number(item.createdAt) || 0,
      });
    }
    return out;
  }

  function buildCustomTemplateFromThread(thread, customName, customSubtitle, id, nowMs) {
    const safeName = String(customName || (thread && thread.title) || 'Template').trim().slice(0, 60) || 'Template';
    const texts = ((thread && thread.messages) || [])
      .filter((m) => m && m.text && String(m.text).trim() && m.kind !== 'system' && m.kind !== 'vote' && m.kind !== 'revision')
      .map((m) => String(m.text))
      .slice(0, 10);
    const safeSubtitle = String(
      customSubtitle || (texts.length > 1 ? `${texts.length} starter nodes` : 'Custom thread template')
    ).trim().slice(0, 90) || 'Custom thread template';
    return {
      id: String(id || createId()),
      name: safeName,
      subtitle: safeSubtitle,
      color: (thread && thread.color) || '#10b981',
      verifiable: Boolean(thread && thread.verifiable),
      isBroadcast: Boolean(thread && thread.isBroadcast),
      starterDraft: texts[0] || '',
      seedMessages: texts.length > 1 ? texts : [],
      custom: true,
      createdAt: Number(nowMs) || Date.now(),
    };
  }

  const REACTION_EMOJIS = ['👍', '❤️', '🔥'];
  const CHANNEL_TOPICS = [
    { id: 'learning', label: 'Learning' },
    { id: 'community', label: 'Community & Media' },
    { id: 'village', label: 'Village & Trade' },
    { id: 'other', label: 'Other' },
  ];

  function buildDiscoverChannelListing({
    thread,
    liveLink,
    topic = 'community',
    description = '',
    creatorName = 'Community',
    creatorFp = '',
    deleteToken = '',
    today = new Date().toISOString().slice(0, 10),
  }) {
    const cleanTopic = CHANNEL_TOPICS.some((t) => t.id === topic) ? topic : 'other';
    const listingId = (thread && thread.listingId) || `ch-${String((thread && thread.id) || createId()).slice(0, 8)}-${Date.now().toString(36).slice(-4)}`;
    const title = String((thread && thread.title) || 'Broadcast Channel').trim().slice(0, 60);
    const summary = String(description || `${title} — read-only Broadcast Channel`).trim().slice(0, 220);
    const locLabel = String(creatorName || 'Community').trim().slice(0, 60);
    const token = String(deleteToken || createId() + createId());
    const item = {
      id: listingId,
      category: 'channel',
      channelTopic: cleanTopic,
      status: 'open',
      liveLink: String(liveLink || ''),
      createdAt: today,
      updatedAt: today,
      creatorName: locLabel,
      creatorFp: normalizeFp(creatorFp),
      en: {
        title,
        summary,
        location: locLabel,
      },
      ar: {
        title,
        summary,
        location: locLabel,
      },
    };
    return { item, deleteToken: token };
  }

  function mergeReactionIntoCounts(reactionCounts, reactionSenders, { msgId, emoji, senderFp, toggle = false }) {
    const counts = reactionCounts && typeof reactionCounts === 'object' ? { ...reactionCounts } : {};
    const senders = reactionSenders && typeof reactionSenders === 'object' ? { ...reactionSenders } : {};
    const safeMsgId = String(msgId || '').trim();
    const safeEmoji = REACTION_EMOJIS.includes(emoji) ? emoji : '';
    const safeFp = normalizeFp(senderFp);
    if (!safeMsgId || !safeEmoji || !safeFp) {
      return { reactionCounts: counts, reactionSenders: senders, active: false, changed: false };
    }
    const msgSenders = senders[safeMsgId] && typeof senders[safeMsgId] === 'object' ? { ...senders[safeMsgId] } : {};
    const list = Array.isArray(msgSenders[safeEmoji]) ? [...msgSenders[safeEmoji]] : [];
    const idx = list.indexOf(safeFp);
    let active = false;
    let changed = false;
    if (toggle && idx >= 0) {
      list.splice(idx, 1);
      active = false;
      changed = true;
    } else if (idx < 0) {
      list.push(safeFp);
      active = true;
      changed = true;
    } else {
      active = true;
    }
    msgSenders[safeEmoji] = list;
    senders[safeMsgId] = msgSenders;
    const msgCounts = counts[safeMsgId] && typeof counts[safeMsgId] === 'object' ? { ...counts[safeMsgId] } : {};
    msgCounts[safeEmoji] = list.length;
    counts[safeMsgId] = msgCounts;
    return { reactionCounts: counts, reactionSenders: senders, active, changed };
  }

  function buildBroadcastPostShareText({ channelTitle, postText, liveLink }) {
    const eph = parseEphemeralMeta({ text: postText || '' });
    const stripped = String(eph.cleanText || '').replace(/```[\s\S]*?```/g, '[interactive mini-app]').replace(/\s+/g, ' ').trim();
    const excerpt = stripped.length > 180 ? `${stripped.slice(0, 177).trim()}…` : stripped;
    const title = String(channelTitle || 'Threads Channel').trim();
    const link = String(liveLink || '').trim();
    const parts = [`📢 ${title}`];
    if (excerpt) parts.push(excerpt);
    if (link) parts.push(`Follow free & encrypted (no signup): ${link}`);
    return parts.join('\n\n');
  }

  function optimizeAudioSdp(sdp) {
    const raw = String(sdp || '');
    if (!raw) return raw;
    const match = raw.match(/a=rtpmap:(\d+)\s+opus\/48000(?:\/2)?/i);
    if (!match) return raw;
    const pt = match[1];
    const desired = {
      useinbandfec: '1',
      usedtx: '1',
      stereo: '0',
      'sprop-stereo': '0',
      maxaveragebitrate: '32000',
    };
    const eol = raw.includes('\r\n') ? '\r\n' : '\n';
    const fmtpRe = new RegExp(`^a=fmtp:${pt}\\s+(.+)$`, 'mi');
    const existing = raw.match(fmtpRe);
    if (existing) {
      const map = new Map();
      for (const part of existing[1].split(';')) {
        const kv = part.trim();
        if (!kv) continue;
        const eq = kv.indexOf('=');
        if (eq > 0) map.set(kv.slice(0, eq).trim().toLowerCase(), kv.slice(eq + 1).trim());
        else map.set(kv.toLowerCase(), '');
      }
      for (const [k, v] of Object.entries(desired)) {
        map.set(k, v);
      }
      const nextParams = Array.from(map.entries())
        .map(([k, v]) => (v === '' ? k : `${k}=${v}`))
        .join(';');
      return raw.replace(fmtpRe, `a=fmtp:${pt} ${nextParams}`);
    }
    const fmtpLine = `a=fmtp:${pt} ${Object.entries(desired).map(([k, v]) => `${k}=${v}`).join(';')}`;
    return raw.replace(new RegExp(`(a=rtpmap:${pt}\\s+opus\\/48000(?:\\/2)?)`, 'i'), `$1${eol}${fmtpLine}`);
  }

  function classifyMediaByNameOrMime(name, mime, { defaultEmbed = false } = {}) {
    const m = String(mime || '').trim().toLowerCase();
    if (m.startsWith('image/')) return 'image';
    if (m.startsWith('video/')) return 'video';
    if (m.startsWith('audio/')) return 'audio';
    if (m === 'application/pdf') return 'pdf';
    if (m.startsWith('text/') || m === 'application/json') return 'text';
    const clean = String(name || '').replace(/\|\s*\d+(?:\s*x\s*\d+)?(?:\s*\([^)]*\))?\s*$/i, '').trim().toLowerCase();
    const dot = clean.lastIndexOf('.');
    const ext = dot >= 0 ? clean.slice(dot + 1) : '';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp', 'ico'].includes(ext)) return 'image';
    if (['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv'].includes(ext)) return 'video';
    if (['mp3', 'm4a', 'wav', 'ogg', 'oga', 'opus', 'aac', 'flac'].includes(ext)) return 'audio';
    if (ext === 'pdf') return 'pdf';
    if (['txt', 'md', 'csv', 'json', 'log', 'xml', 'yaml', 'yml'].includes(ext)) return 'text';
    return defaultEmbed ? 'image' : 'file';
  }

  function formatInlineMediaMarkdown(name, mediaId, { mediaType = 'file', dimTag = '' } = {}) {
    const safeName = String(name || 'file').replace(/[\[\]]/g, '');
    if (mediaType === 'image') return `![${safeName}${dimTag}](media:${mediaId})`;
    if (mediaType === 'video' || mediaType === 'audio') return `![${safeName}](media:${mediaId})`;
    return `[${safeName}](media:${mediaId})`;
  }

  function buildCodeCellSrcdoc(code, runId) {
    const safeCode = JSON.stringify(String(code || ''))
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    const safeRunId = JSON.stringify(String(runId || ''))
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e');
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval';"></head><body><script>(function(){
  const RUN_ID = ${safeRunId};
  const CODE = ${safeCode};
  const logs = [];
  const MAX_LOGS = 200;
  function fmt(v) {
    if (typeof v === 'string') return v;
    if (v === undefined) return 'undefined';
    if (v === null) return 'null';
    if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint' || typeof v === 'symbol') return String(v);
    if (typeof v === 'function') return '[Function' + (v.name ? ': ' + v.name : '') + ']';
    if (v instanceof Error) return (v.name || 'Error') + ': ' + (v.message || '');
    try {
      const seen = new WeakSet();
      const s = JSON.stringify(v, function(k, val) {
        if (typeof val === 'bigint') return val.toString() + 'n';
        if (typeof val === 'object' && val !== null) {
          if (seen.has(val)) return '[Circular]';
          seen.add(val);
        }
        return val;
      }, 2);
      if (typeof s === 'string') return s.length > 4000 ? s.slice(0, 4000) + '…' : s;
    } catch {}
    try { return String(v); } catch { return '[Unprintable]'; }
  }
  function pushLog(level, args) {
    if (logs.length >= MAX_LOGS) return;
    logs.push({ level, text: Array.prototype.map.call(args, fmt).join(' ') });
  }
  console.log = function() { pushLog('log', arguments); };
  console.info = function() { pushLog('log', arguments); };
  console.warn = function() { pushLog('warn', arguments); };
  console.error = function() { pushLog('error', arguments); };
  console.table = function(data) { pushLog('log', [data]); };
  const t0 = Date.now();
  function send(payload) {
    parent.postMessage(Object.assign({ __threadsCodeRun: RUN_ID, logs, ms: Date.now() - t0 }, payload), '*');
  }
  (async function() {
    try {
      let res;
      try {
        res = (0, eval)(CODE);
      } catch (err) {
        if (err && err.name === 'SyntaxError' && /\\bawait\\b/.test(CODE)) {
          const AsyncFn = Object.getPrototypeOf(async function(){}).constructor;
          res = await (new AsyncFn(CODE))();
        } else {
          throw err;
        }
      }
      if (res && typeof res.then === 'function') res = await res;
      const hasResult = res !== undefined;
      send({ status: 'ok', hasResult, result: hasResult ? fmt(res) : '' });
    } catch (err) {
      send({ status: 'error', hasResult: false, result: '', error: fmt(err) });
    }
  })();
})();<\\/script></body></html>`.replace('<\\/script>', '</script>');
  }

  function csvCell(val) {
    const s = String(val ?? '');
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  function buildPollResultsCsv(threadTitle, promptText, voteSummary) {
    const vs = voteSummary && typeof voteSummary === 'object' ? voteSummary : { voters: [], counts: [] };
    const title = String(threadTitle || 'Poll');
    const question = String(promptText || '');
    const rows = [
      ['Course / Thread', 'Question', 'Voter', 'Verification ID', 'Choice', 'Timestamp', 'Signature Hash']
        .map(csvCell)
        .join(','),
    ];
    for (const v of Array.isArray(vs.voters) ? vs.voters : []) {
      const tsRaw = v.votedAt || v.createdAt || '';
      const ts = tsRaw ? new Date(tsRaw).toISOString() : '';
      rows.push(
        [
          title,
          question,
          v.name || '',
          v.fingerprint || '',
          v.choice || '',
          ts,
          v.nodeHash || '',
        ]
          .map(csvCell)
          .join(',')
      );
    }
    rows.push('');
    rows.push(['Option', 'Votes', 'Percent'].map(csvCell).join(','));
    for (const opt of Array.isArray(vs.counts) ? vs.counts : []) {
      rows.push([opt.label || '', Number(opt.count) || 0, `${Number(opt.pct) || 0}%`].map(csvCell).join(','));
    }
    return rows.join('\n');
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
      { id: 'tex-math', label: 'TeX Math', syntax: '$inline$ and $$block$$', description: 'Offline TeX-to-MathML renderer (supports \\frac, \\sqrt, \\binom, Greek/operators, \\mathbb, \\mathbf/\\mathcal, \\text/\\operatorname, accents, and pmatrix/bmatrix/cases/aligned; avoid \\underset, \\overset, \\underbrace, \\boxed, \\color).' },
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
    return {
      format: WORKSPACE_BUNDLE_FORMAT,
      title,
      color: bundleColor,
      threads,
      ...(media.length > 0 ? { media } : {}),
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

  const SUPPORTED_TEX_MACROS = new Set([
    'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon',
    'zeta', 'eta', 'theta', 'vartheta', 'iota', 'kappa',
    'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma',
    'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega',
    'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi',
    'Sigma', 'Phi', 'Psi', 'Omega', 'ell', 'hbar',
    'partial', 'nabla', 'infty', 'pm', 'mp', 'times',
    'cdot', 'div', 'circ', 'star', 'oplus', 'otimes',
    'leq', 'le', 'geq', 'ge', 'neq', 'ne',
    'approx', 'sim', 'simeq', 'cong', 'equiv', 'propto',
    'to', 'rightarrow', 'leftarrow', 'mapsto',
    'Rightarrow', 'Leftarrow', 'implies', 'iff',
    'in', 'notin', 'subset', 'subseteq', 'supset', 'supseteq',
    'cup', 'cap', 'emptyset', 'varnothing',
    'forall', 'exists', 'neg', 'land', 'lor',
    'perp', 'parallel', 'mid', 'angle', 'triangle',
    'therefore', 'because', 'sum', 'prod', 'int', 'iint', 'oint',
    'ldots', 'cdots', 'vdots', 'ddots',
    'langle', 'rangle', 'lceil', 'rceil', 'lfloor', 'rfloor',
    'quad', 'qquad',
    'hat', 'widehat', 'bar', 'overline', 'vec', 'tilde', 'widetilde', 'dot', 'ddot',
    'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan',
    'sinh', 'cosh', 'tanh', 'log', 'ln', 'exp', 'lim', 'limsup', 'liminf',
    'sup', 'inf', 'max', 'min', 'arg', 'argmax', 'argmin', 'det', 'dim', 'Pr', 'deg', 'gcd', 'mod', 'softmax',
    'begin', 'end', 'frac', 'dfrac', 'tfrac', 'binom', 'sqrt',
    'text', 'mathrm', 'operatorname', 'mathbb', 'mathbf', 'boldsymbol', 'bm', 'mathcal',
    'left', 'right', 'big', 'Big', 'bigg',
  ]);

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
      for (const refId of extractReferencedMediaIds(str)) {
        if (!knownMedia.has(refId)) {
          errors.push({ code: 'missing_media_ref', ...loc, message: `Missing media reference: media:${refId}` });
        }
      }

      const fenceRe = /```([^\n]*)\n([\s\S]*?)```/g;
      let match;
      while ((match = fenceRe.exec(str)) !== null) {
        const lang = String(match[1] || '').trim().toLowerCase();
        const body = match[2] || '';
        if (lang === 'js' || lang === 'javascript' || lang === 'run') {
          features.jsCells += 1;
          try {
            // Parse syntax only — never invoke the constructed function.
            // eslint-disable-next-line no-new-func
            new Function(body);
          } catch (err) {
            errors.push({
              code: 'js_syntax_error',
              ...loc,
              message: `JS syntax error: ${err && err.message ? err.message : 'invalid syntax'}`,
            });
          }
        } else if (lang === 'app' || lang === 'html-app') {
          features.appWidgets += 1;
        } else if (lang === 'mermaid') {
          features.mermaidDiagrams += 1;
        } else if (lang === 'embed') {
          features.embeds += 1;
        }
      }

      const noFences = str.replace(/```[^\n]*\n[\s\S]*?```/g, ' ');
      const noInlineCode = noFences.replace(/`[^`\n]+`/g, ' ');

      const seenBadMacros = new Set();
      const checkTexExpr = (expr) => {
        features.texMath += 1;
        const macRe = /\\([a-zA-Z]+)/g;
        let mm;
        while ((mm = macRe.exec(expr)) !== null) {
          const macro = mm[1];
          if (!SUPPORTED_TEX_MACROS.has(macro) && !seenBadMacros.has(macro)) {
            seenBadMacros.add(macro);
            warnings.push({
              code: 'unsupported_tex_macro',
              ...loc,
              message: `Unsupported TeX macro \\${macro} (not in offline MathML renderer)`,
            });
          }
        }
      };

      const withoutDisplay = noInlineCode.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => {
        checkTexExpr(expr);
        return ' ';
      });
      withoutDisplay.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (_, expr) => {
        if (/^\d+(?:[.,]\d+)?$/.test(expr.trim())) return _;
        checkTexExpr(expr);
        return ' ';
      });

      const clozeMatches = noInlineCode.match(/\{\{[^}\n]+\}\}/g);
      if (clozeMatches) features.cloze += clozeMatches.length;

      const embedLineMatches = noInlineCode.match(/^\[embed(?::[^\]]+)?\]\(https?:\/\/[^\s)]+\)$/gim);
      if (embedLineMatches) features.embeds += embedLineMatches.length;

      const tableMatches = noInlineCode.match(/^\|?[\s:-]+\|[\s|:-]*$/gm);
      if (tableMatches) features.tables += tableMatches.length;

      const lines = noFences.split('\n');
      for (let li = 0; li < lines.length; li += 1) {
        const trimmed = lines[li].trim();
        if (/^[-*]\s+\[[ xX]\]\s+/.test(trimmed)) {
          features.checklists += 1;
        }
        if (/^quiz\s*:\s*.+$/i.test(trimmed)) {
          let hasOpt = false;
          let hasCorrect = false;
          for (let j = li + 1; j < lines.length; j += 1) {
            const optLine = lines[j].trim();
            const optMatch = optLine.match(/^[-*]\s+\[([ xX])\]\s+/);
            if (!optMatch) break;
            hasOpt = true;
            if (optMatch[1].toLowerCase() === 'x') hasCorrect = true;
          }
          if (hasOpt) {
            features.quiz += 1;
            if (!hasCorrect) {
              warnings.push({
                code: 'ungraded_quiz',
                ...loc,
                message: `Quiz block has no [x] correct answer marked`,
              });
            }
          }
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

  function exportWorkspaceBundleFromThreads(threads, studyAnnotationsMap = {}, { title = '', resolveMessages = null, computeVoteSummary = null } = {}) {
    const list = (Array.isArray(threads) ? threads : []).filter(Boolean);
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
      const colorLabels = sheetRec ? sanitizeStudyHighlightLabels(sheetRec.colorLabels) : {};
      const hasLabels = Object.keys(colorLabels).length > 0;
      const tabs = sheetRec && Array.isArray(sheetRec.tabs)
        ? sheetRec.tabs.map((t) => ({ title: t.title || 'Note', content: t.content || '' }))
        : [];
      const cheatsheet = sheetRec && typeof sheetRec.sheet === 'string' ? sheetRec.sheet : '';
      const notebook = (cheatsheet.trim() || tabs.length > 0 || hasLabels)
        ? {
            cheatsheet,
            tabs,
            ...(hasLabels ? { colorLabels } : {}),
          }
        : undefined;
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
    return {
      format: WORKSPACE_BUNDLE_FORMAT,
      title: cleanTitle,
      threads: outThreads,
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

  function isAiAgentRole(role) {
    const clean = String(role || '').trim();
    if (!clean) return false;
    return /^(?:ai|ai[-_\s]?agent|agent|bot|llm|assistant)(?:\b|:|\/|\s|$)/i.test(clean);
  }

  function formatAiAssistantRole(worksFor = '', prefix = 'AI Assistant') {
    const cleanPrefix = String(prefix || 'AI Assistant').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 24) || 'AI Assistant';
    const cleanOwner = String(worksFor || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 36);
    if (!cleanOwner) return cleanPrefix;
    return `${cleanPrefix} · works for ${cleanOwner}`.slice(0, 64);
  }

  function parseAiAssistantRole(role) {
    const clean = String(role || '').trim();
    if (!isAiAgentRole(clean)) {
      return { isAi: false, worksFor: '', badgeText: '' };
    }
    const m = clean.match(/(?:·|-|\||,|\s)\s*works\s+for\s+(.+)$/i);
    const worksFor = m && m[1] ? m[1].trim().slice(0, 36) : '';
    return {
      isAi: true,
      worksFor,
      badgeText: worksFor ? `🤖 AI Assistant · works for ${worksFor}` : '🤖 AI',
    };
  }

  function formatAssistantFeatureRequest({ summary, details = '', requestedBy = '', assistantName = '', assistantFp = '' } = {}) {
    const cleanSummary = String(summary || '').trim();
    const cleanDetails = String(details || '').trim();
    const cleanOwner = String(requestedBy || '').trim();
    const cleanBot = String(assistantName || '').trim();
    const cleanFp = String(assistantFp || '').trim();
    const userText = cleanDetails ? `${cleanSummary}\n\n${cleanDetails}` : cleanSummary;
    const diagLines = [];
    if (cleanOwner) diagLines.push(`Requested by: ${cleanOwner}`);
    if (cleanBot || cleanFp) {
      diagLines.push(`Reported via AI Assistant: ${cleanBot || 'AI Assistant'}${cleanFp ? ` (${cleanFp})` : ''}`);
    }
    diagLines.push(`Time: ${new Date().toISOString()}`);
    return formatFeedbackText({
      kind: 'feature',
      userText,
      includeDiag: diagLines.length > 0,
      diagText: diagLines.join('\n'),
    });
  }

  function parseAllowThreadsList(raw) {
    if (Array.isArray(raw)) {
      const items = raw.map((x) => String(x || '').trim()).filter(Boolean);
      return items.length > 0 ? items : null;
    }
    const str = String(raw || '').trim();
    if (!str) return null;
    const items = str.split(',').map((x) => x.trim()).filter(Boolean);
    return items.length > 0 ? items : null;
  }

  function isThreadAllowedForScope(thread, allowList) {
    const list = Array.isArray(allowList) ? allowList : parseAllowThreadsList(allowList);
    if (!list || list.length === 0) return true;
    if (!thread) return false;
    const tid = String(thread.id || '').trim();
    const titleLower = String(thread.title || '').trim().toLowerCase();
    return list.some((entry) => {
      const e = String(entry || '').trim();
      if (!e) return false;
      return e === tid || e.toLowerCase() === titleLower;
    });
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

  const THREADS_SIDEBAR_FOLDERS = ['all', 'courses', 'dms', 'ai', 'channels'];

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

  function parseDmDeepLinkHash(hash) {
    const raw = String(hash || '').trim();
    if (!raw.startsWith('#contact=') && !raw.startsWith('#dm=')) return null;
    const qs = new URLSearchParams(raw.slice(1));
    const fp = normalizeFp(qs.get('dm') || qs.get('contact') || '');
    if (!/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(fp)) return null;
    const name = String(qs.get('name') || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60);
    const start = String(qs.get('start') || '').trim().slice(0, 400);
    return { fp, name, start };
  }

  function buildDmDeepLink(baseAppUrl, { fp, name = '', start = '' } = {}) {
    const cleanFp = normalizeFp(fp || '');
    if (!/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(cleanFp)) return '';
    const base = String(baseAppUrl || 'https://max-dtu.github.io/threads/').split('#')[0];
    const params = new URLSearchParams();
    params.set('dm', cleanFp);
    const cleanName = String(name || '').trim().slice(0, 60);
    if (cleanName) params.set('name', cleanName);
    const cleanStart = String(start || '').trim().slice(0, 400);
    if (cleanStart) params.set('start', cleanStart);
    return `${base}#${params.toString()}`;
  }

  function matchesSidebarFolder(thread, folder, studyAnnotationsMap = {}) {
    const key = String(folder || 'all').toLowerCase();
    if (!key || key === 'all') return true;
    if (!thread) return false;
    if (key === 'dms') return Boolean(thread.isContact || thread.isGroup);
    if (key === 'channels') {
      return Boolean(thread.isBroadcast || thread.collabMode === 'append' || thread.collabMode === 'edit');
    }
    if (key === 'ai') {
      if (/\b(?:ai|assistant|bot)\b/i.test(String(thread.title || ''))) return true;
      const msgs = Array.isArray(thread.messages) ? thread.messages : [];
      return msgs.some((m) => m && m.author && isAiAgentRole(m.author.role));
    }
    if (key === 'courses') {
      const tMap = studyAnnotationsMap && thread.id ? studyAnnotationsMap[thread.id] : null;
      const sheetRec = tMap && tMap.__sheet__ && typeof tMap.__sheet__ === 'object' ? tMap.__sheet__ : null;
      if (sheetRec && ((typeof sheetRec.sheet === 'string' && sheetRec.sheet.trim()) || (Array.isArray(sheetRec.tabs) && sheetRec.tabs.length > 0))) {
        return true;
      }
      return /\b(?:course|lecture|lab|syllabus|exam|week|module|study)\b/i.test(String(thread.title || ''));
    }
    return true;
  }

  function matchesMention(text, handles = []) {
    const str = String(text || '');
    if (!str) return false;
    const list = (Array.isArray(handles) ? handles : [handles])
      .map((h) => String(h || '').replace(/^@+/, '').trim())
      .filter(Boolean);
    if (list.length === 0) return false;
    return list.some((h) => {
      const esc = h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:^|[^\\w@])@${esc}(?:$|[^\\w-])`, 'i');
      return re.test(str);
    });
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

  const BROWSE_LISTING_CATEGORIES = ['equipment', 'family_essentials', 'skills', 'club', 'other'];

  function evaluateAidRequestTrust(text, { category = 'equipment', fallbackTitle = '', locationOverride = '' } = {}) {
    const cleanText = String(text || '').trim();
    const cat = BROWSE_LISTING_CATEGORIES.includes(category) ? category : 'equipment';
    const fields = parseBrowseListingFields(cleanText, fallbackTitle, locationOverride);
    const hasMinimumContent = hasMinimumListingContent(cleanText, 15);
    const missingTrustBoosters = [];
    let score = hasMinimumContent ? 25 : 0;

    if (fields.locVal && fields.locVal !== 'Local / Online') {
      score += 15;
    } else {
      missingTrustBoosters.push({
        field: 'location',
        label: 'City / Area',
        promptEn: 'Which city/town and neighborhood is the school or requester in?',
        promptAr: 'في أي مدينة أو بلدة ومنطقة تقع المدرسة؟',
      });
    }

    if (cat === 'equipment') {
      if (fields.studentsImpacted > 0) {
        score += 10;
      } else {
        missingTrustBoosters.push({
          field: 'studentsImpacted',
          label: 'Students Impacted',
          promptEn: 'How many students will directly benefit from this request?',
          promptAr: 'كم عدد الطلاب الذين سيستفيدون مباشرة من هذا الطلب؟',
        });
      }
    } else {
      score += 10;
    }

    if (fields.priceVal) {
      score += 10;
    } else {
      missingTrustBoosters.push({
        field: 'price',
        label: 'Estimated Budget / Price',
        promptEn: 'What is the estimated total budget or unit cost (e.g. $250/laptop)?',
        promptAr: 'ما هي التكلفة التقديرية الإجمالية أو سعر الوحدة (مثال: 250$ للجهاز)؟',
      });
    }

    if (fields.socialVideoUrl) {
      score += 15;
    } else {
      missingTrustBoosters.push({
        field: 'socialVideoUrl',
        label: 'School Video / Official Page',
        promptEn: 'Can you share a short video from inside the school or an official Facebook/Instagram page link?',
        promptAr: 'هل يمكنك مشاركة رابط فيديو قصير من داخل المدرسة أو صفحتها الرسمية؟',
      });
    }

    if (fields.villageGroupUrl) {
      score += 10;
    } else {
      missingTrustBoosters.push({
        field: 'villageGroupUrl',
        label: 'Village / Community Group',
        promptEn: 'Is there a village/town community group link where donors can cross-check?',
        promptAr: 'هل يوجد رابط لمجموعة القرية أو البلدة ليتحقق المتبرعون؟',
      });
    }

    const hasVoucher = Boolean(fields.voucherVal && fields.voucherVal !== 'Pending local voucher sign-off');
    if (hasVoucher) {
      score += 15;
    } else {
      missingTrustBoosters.push({
        field: 'voucher',
        label: 'Local Voucher / Coordinator',
        promptEn: 'Do you know a trusted local voucher/NGO/coordinator who can co-sign your request?',
        promptAr: 'هل لديك جهة ضامنة أو منسق محلي موثوق يمكنه التوقيع المشترك على الطلب؟',
      });
    }

    return {
      readyToPublish: hasMinimumContent,
      hasMinimumContent,
      category: cat,
      trustScore: Math.max(0, Math.min(100, score)),
      fields,
      missingTrustBoosters,
      recommendedQuickReplies: ['Publish to Browse', 'Edit details', 'Cancel'],
    };
  }

  function formatAidRequestMarkdown({
    schoolName = '',
    cityArea = '',
    equipment = '',
    studentsImpacted = 0,
    budget = '',
    details = '',
    socialVideoUrl = '',
    villageGroupUrl = '',
    voucher = '',
    lang = 'en',
  } = {}) {
    const ar = String(lang || '').toLowerCase() === 'ar';
    const cleanStudents = Number(studentsImpacted) > 0 ? Math.min(100000, Math.round(Number(studentsImpacted))) : 0;
    const lines = [];
    if (ar) {
      if (schoolName) lines.push(`# ${schoolName}`);
      if (schoolName) lines.push(`اسم المدرسة: ${schoolName}`);
      if (cityArea) lines.push(`المدينة: ${cityArea}`);
      if (equipment) lines.push(`المعدات المطلوبة: ${equipment}`);
      if (cleanStudents > 0) lines.push(`عدد الطلاب: ${cleanStudents}`);
      if (budget) lines.push(`السعر: ${budget}`);
      if (socialVideoUrl) lines.push(`رابط فيديو من داخل المدرسة: ${socialVideoUrl}`);
      if (villageGroupUrl) lines.push(`رابط مجموعة القرية: ${villageGroupUrl}`);
      if (voucher) lines.push(`الجهة الضامنة: ${voucher}`);
      if (details) lines.push('', `التفاصيل: ${details}`);
    } else {
      if (schoolName) lines.push(`# ${schoolName}`);
      if (schoolName) lines.push(`School / Organization: ${schoolName}`);
      if (cityArea) lines.push(`City / Area: ${cityArea}`);
      if (equipment) lines.push(`Equipment Requested: ${equipment}`);
      if (cleanStudents > 0) lines.push(`Students Impacted: ${cleanStudents}`);
      if (budget) lines.push(`Price: ${budget}`);
      if (socialVideoUrl) lines.push(`School Social: ${socialVideoUrl}`);
      if (villageGroupUrl) lines.push(`Village / Town: ${villageGroupUrl}`);
      if (voucher) lines.push(`Local Voucher: ${voucher}`);
      if (details) lines.push('', `Details: ${details}`);
    }
    return lines.join('\n').trim();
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
      const labels = resolveStudyHighlightLabels(colorLabels);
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

  function buildAiAssistantPairPrompt({ ownerName = '', ownerFp = '', siteUrl = 'https://max-dtu.github.io/threads/' } = {}) {
    const cleanOwner = String(ownerName || '').trim() || '<YOUR NAME>';
    const cleanFp = normalizeFp(ownerFp || '') || '<YOUR PUBLIC ID>';
    const base = String(siteUrl || 'https://max-dtu.github.io/threads/').replace(/\/[^/]*$/, '/');
    return [
      `Create a Threads AI Assistant profile for me so I can chat with you end-to-end encrypted right inside Threads.`,
      `Guide: ${base}llms.txt`,
      '',
      '1. Initialize your assistant profile using the headless CLI (or MCP tool threads_setup_assistant):',
      `   node cli/threads.mjs --data ~/.threads-assistant assistant init --name "Nova" --works-for "${cleanOwner}" --owner-id ${cleanFp} --json`,
      '2. Reply with your Threads Public ID (xxxx-xxxx-xxxx) and your #dm= link so I can add you under Add Contact.',
      '3. Start listening for my messages with:',
      '   node cli/threads.mjs --data ~/.threads-assistant watch --json',
      '   (In shared groups/Q&A, add --mentions-only. Or connect via node ai/mcp-server.mjs --works-for "' + cleanOwner + '".)',
      '',
      'Rules:',
      '- Every message you sign will display "🤖 AI Assistant · works for ' + cleanOwner + '".',
      '- Use [quick-replies:A|B|C] for 1-tap approvals, > [!TIP] callouts, and :::details drawers when helpful.',
      '- If I ask for something Threads does not support, tell me: "Threads does not support this yet. Do you want me to report a feature request?" and only report after I say yes.',
    ].join('\n');
  }

  function slugify(str, { fallback = 'threads', maxLen = 48 } = {}) {
    const base = String(str || fallback)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, maxLen);
    return base || fallback;
  }

  window.ThreadsDomain = {
    slugify,
    createId,
    formatBytes,
    formatDuration,
    classifyFile,
    getInitials,
    getAvatarLabel,
    isSameDay,
    formatTime,
    formatDateLabel,
    formatListTime,
    getMessagePreviewText,
    getSortedFilteredThreads,
    getThreadScopeInfo,
    hasParticipatedInThread,
    formatThreadPublicIdLabel,
    getThreadDisplayTitle,
    collectThreadMedia,
    findBacklinks,
    normalizeFp,
    isContactBlocked,
    getThreadContactFp,
    isThreadBlocked,
    getThreadOwnerFp,
    resolveFriendlyNameForFp,
    collectThreadMembers,
    parseLabeledField,
    parseBrowseListingFields,
    isFirstAnnouncementNode,
    isFirstListingNode,
    matchTrustedVoucher,
    removeAttachmentFromMessage,
    formatFundNum,
    findLedgerEntryByRef,
    filterLedgerEntries,
    computeFundViewModel,
    escapeHtml,
    formatBackupAge,
    computeBackupReminderState,
    parseTransferCode,
    sanitizeAvatarColor,
    sanitizeThreadAvatar,
    sanitizeBackupThreads,
    sanitizeBlockedContacts,
    sanitizeCustomTemplates,
    buildCustomTemplateFromThread,
    parseEphemeralMeta,
    isMessageExpired,
    formatDisappearLabel,
    optimizeAudioSdp,
    REACTION_EMOJIS,
    CHANNEL_TOPICS,
    buildDiscoverChannelListing,
    mergeReactionIntoCounts,
    buildBroadcastPostShareText,
    parseUserAgentSummary,
    getDeviceSummary,
    extractVoucherFingerprints,
    formatFeedbackText,
    hasMinimumListingContent,
    buildBrowseListingPayload,
    buildRevisedListingPayload,
    BROWSE_LISTING_CATEGORIES,
    evaluateAidRequestTrust,
    formatAidRequestMarkdown,
    normalizeEmbedUrl,
    parseEmbedBlock,
    classifyBareLink,
    parseMiniAppBlock,
    buildCodeCellSrcdoc,
    buildPollResultsCsv,
    extractDocOutline,
    computeDocStats,
    buildStudySheetMarkdown,
    buildStudyFlashcards,
    buildClassroomPackSpec,
    THREADS_CAPABILITIES,
    WORKSPACE_BUNDLE_FORMAT,
    COURSE_BUNDLE_FORMAT,
    sanitizeBundleNotebook,
    sanitizeCourseBundle,
    sanitizeWorkspaceBundle,
    courseBundleToWorkspaceBundle,
    parseCourseBundleJson,
    parseWorkspaceBundleJson,
    SUPPORTED_TEX_MACROS,
    validateWorkspaceBundle,
    planWorkspaceMerge,
    mergeNotebookPatch,
    buildCoursePackSpecsFromBundle,
    exportCourseBundleFromThreads,
    exportWorkspaceBundleFromThreads,
    buildAiTeacherPrompt,
    buildAiAssistantPairPrompt,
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
    classifyMediaByNameOrMime,
    formatInlineMediaMarkdown,
    extractMediaIdAtCursor,
    ALLOWED_WORKSPACE_MEDIA_MIMES,
    isAllowedWorkspaceMediaMime,
    inferMimeFromFilename,
    stripDataUrlBase64,
    sanitizeWorkspaceMediaItem,
    extractReferencedMediaIds,
    rewriteMediaReferences,
    isAiAgentRole,
    formatAiAssistantRole,
    parseAiAssistantRole,
    formatAssistantFeatureRequest,
    parseAllowThreadsList,
    isThreadAllowedForScope,
    searchWorkspace,
    buildThreadSummary,
    buildWorkspaceFromMarkdown,
    THREADS_SIDEBAR_FOLDERS,
    parseQuickReplies,
    stripBotCommandsDirective,
    extractThreadCustomCommands,
    parseDmDeepLinkHash,
    buildDmDeepLink,
    matchesSidebarFolder,
    matchesMention,
    parseReplyDirective,
    formatReplyDirective,
    groupThreadReplies,
    formatNodeContextForAi,
    formatMessageForTerminal,
  };
})();
