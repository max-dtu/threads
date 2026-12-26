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

  function getMessagePreviewText(msg) {
    if (!msg) return 'No messages yet';
    if (msg.text && msg.text.trim()) {
      return msg.text.replace(/\s+/g, ' ');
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
    return { nameVal, locVal, needVal, priceVal, voucherVal, socialVideoUrl, villageGroupUrl };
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
    const norm = String(fingerprint || '').trim().toUpperCase();
    if (!norm) return null;
    const list = Array.isArray(vouchersList) ? vouchersList : [];
    return (
      list.find((v) => {
        if (!v) return false;
        const fps = Array.isArray(v.devices)
          ? v.devices.map((d) => d && d.fingerprint).filter(Boolean)
          : Array.isArray(v.fingerprints)
            ? v.fingerprints
            : v.fingerprint
              ? [v.fingerprint]
              : [];
        return fps.some((f) => String(f || '').trim().toUpperCase() === norm);
      }) || null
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

  window.ThreadsDomain = {
    createId,
    formatBytes,
    formatDuration,
    classifyFile,
    getInitials,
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
  };
})();
