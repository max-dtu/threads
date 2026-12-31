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

    return filtered.slice().sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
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
    if (thread.isBroadcast || cat === 'channel' || cat === 'course' || String(pubId).startsWith('course-')) return thread.title || pubId;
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

  const THREAD_ROLE_RANK = Object.freeze({ owner: 4, editor: 3, member: 2, viewer: 1 });
  const THREAD_ROLE_META = Object.freeze({
    owner: Object.freeze({
      key: 'owner',
      label: 'Owner',
      fullLabel: 'Owner',
      desc: 'Full control — manage people, roles, key rotation & sealing',
    }),
    editor: Object.freeze({
      key: 'editor',
      label: 'Editor',
      fullLabel: 'Editor',
      desc: 'Can add nodes, edit any node & publish in Broadcast',
    }),
    member: Object.freeze({
      key: 'member',
      label: 'Member',
      fullLabel: 'Member (Appender)',
      desc: 'Can add new nodes & edit own nodes, cannot edit others’ nodes',
    }),
    viewer: Object.freeze({
      key: 'viewer',
      label: 'Viewer',
      fullLabel: 'Viewer',
      desc: 'Read-only — can read, export & study privately',
    }),
  });

  function normalizeMemberRole(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (s === 'editor' || s === 'ta' || s === 'co-teacher') return 'editor';
    if (s === 'member' || s === 'member (appender)' || s === 'appender') return 'member';
    if (s === 'viewer' || s === 'read-only' || s === 'readonly') return 'viewer';
    return '';
  }

  function resolveThreadMemberRoles(thread) {
    const roles = {};
    if (!thread) return roles;
    const ownerFp = getThreadOwnerFp(thread);
    const msgs = Array.isArray(thread.messages) ? thread.messages : [];
    const shouldSeed = !thread.verifiable || msgs.length === 0;
    if (shouldSeed && thread.memberRoles && typeof thread.memberRoles === 'object') {
      for (const [rawFp, rawRole] of Object.entries(thread.memberRoles)) {
        const fp = normalizeFp(rawFp);
        const role = normalizeMemberRole(rawRole);
        if (fp && role && fp !== ownerFp) roles[fp] = role;
      }
    }
    if (thread.verifiable && ownerFp) {
      const re = /^🛡️ Role updated: .+ \(([a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4})\) → (Editor|Member \(Appender\)|Member|Viewer)\.?$/i;
      for (const m of msgs) {
        if (!m || m.kind !== 'system' || typeof m.text !== 'string') continue;
        const aFp = normalizeFp(m.author && m.author.fingerprint);
        if (!aFp || aFp !== ownerFp) continue;
        const match = m.text.match(re);
        if (!match) continue;
        const targetFp = normalizeFp(match[1]);
        const role = normalizeMemberRole(match[2]);
        if (targetFp && role && targetFp !== ownerFp) {
          roles[targetFp] = role;
        }
      }
    }
    return roles;
  }

  function getMemberRole(thread, fp) {
    if (!thread) return 'owner';
    if (!thread.verifiable && !thread.sync && !thread.isGroup) return 'owner';
    const normFp = normalizeFp(fp);
    const ownerFp = getThreadOwnerFp(thread);
    if (ownerFp && normFp && normFp === ownerFp) return 'owner';
    if (!ownerFp && !(thread.sync && thread.sync.readOnly)) return 'owner';
    const map = resolveThreadMemberRoles(thread);
    if (normFp && map[normFp]) return map[normFp];
    if (thread.sync && thread.sync.readOnly) return 'viewer';
    if (thread.isBroadcast) return 'viewer';
    if (thread.collabMode === 'edit') return 'editor';
    if (thread.collabMode === 'append') return 'member';
    return 'member';
  }

  function canMemberPost(thread, fp) {
    if (!thread) return false;
    if (thread.verifiable && thread.sealed) return false;
    if (thread.sync && thread.sync.readOnly) return false;
    return getMemberRole(thread, fp) !== 'viewer';
  }

  function canMemberEditNode(thread, fp, msg) {
    if (!thread) return false;
    if (!thread.verifiable) return true;
    if (thread.sealed || (thread.sync && thread.sync.readOnly)) return false;
    const role = getMemberRole(thread, fp);
    if (role === 'owner' || role === 'editor') return true;
    if (role === 'member') {
      const normFp = normalizeFp(fp);
      const authorFp = normalizeFp(msg && msg.author && msg.author.fingerprint);
      return Boolean(normFp && authorFp && normFp === authorFp);
    }
    return false;
  }

  function canMemberManageAccess(thread, fp) {
    return getMemberRole(thread, fp) === 'owner';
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
        const role = getMemberRole(thread, fp);
        map.set(fp, {
          fp,
          name,
          isOwner: Boolean(ownerFp && fp === ownerFp),
          isMe: Boolean(myFpNorm && fp === myFpNorm),
          role,
          roleMeta: THREAD_ROLE_META[role] || THREAD_ROLE_META.member,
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
      const rankDiff = (THREAD_ROLE_RANK[b.role] || 0) - (THREAD_ROLE_RANK[a.role] || 0);
      if (rankDiff !== 0) return rankDiff;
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
    const hasImportantActivity = realThreads.some((th) => {
      if (th.isStudyThread) {
        return Array.isArray(th.messages) && th.messages.some(
          (m) => m && ((typeof m.text === 'string' && m.text.trim().length > 0) || (Array.isArray(m.attachments) && m.attachments.length > 0))
        );
      }
      return (
        (Array.isArray(th.messages) && th.messages.length > 0) ||
        th.isContact ||
        th.isGroup ||
        th.verifiable ||
        th.listedOnBoard
      );
    });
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


  const DEFAULT_WORKSPACE_ID = 'personal';

  function sanitizeBackupThreads(rawThreads, defaultColor = '#10b981', idFn = createId, nowMs = Date.now()) {
    const list = Array.isArray(rawThreads) ? rawThreads : [];
    return list
      .filter((t) => t && typeof t.title === 'string' && Array.isArray(t.messages))
      .map((t) => {
        const cleanAvatar = sanitizeThreadAvatar(t.avatar);
        const cleanAvatarColor = sanitizeAvatarColor(t.avatarColor);
        const avatarUpdatedAt = Number(t.avatarUpdatedAt) || 0;
        const cleanWsId = typeof t.workspaceId === 'string' && t.workspaceId.trim() && t.workspaceId.trim() !== DEFAULT_WORKSPACE_ID
          ? t.workspaceId.trim().slice(0, 40)
          : '';
        const { avatar: _a, avatarColor: _ac, avatarUpdatedAt: _au, workspaceId: _ws, ...rest } = t;
        return {
          ...rest,
          id: typeof t.id === 'string' ? t.id : idFn(),
          title: t.title.slice(0, 60),
          color: typeof t.color === 'string' ? t.color : defaultColor,
          ...(cleanAvatar ? { avatar: cleanAvatar } : {}),
          ...(cleanAvatarColor ? { avatarColor: cleanAvatarColor } : {}),
          ...(avatarUpdatedAt > 0 ? { avatarUpdatedAt } : {}),
          ...(cleanWsId ? { workspaceId: cleanWsId } : {}),
          pinned: Boolean(t.pinned),
          createdAt: Number(t.createdAt) || nowMs,
          updatedAt: Number(t.updatedAt) || nowMs,
          messages: t.messages
            .filter((m) => m && (typeof m.text === 'string' || Array.isArray(m.attachments)))
            .map((m) =>
              window.ThreadsNodeSchema && window.ThreadsNodeSchema.normalizeNode
                ? window.ThreadsNodeSchema.normalizeNode(m, { createId: idFn, nowMs })
                : {
                    ...m,
                    id: typeof m.id === 'string' ? m.id : idFn(),
                    text: typeof m.text === 'string' ? m.text : '',
                    createdAt: Number(m.createdAt) || nowMs,
                    ...(m.editedAt ? { editedAt: Number(m.editedAt) } : {}),
                    ...(Array.isArray(m.attachments) ? { attachments: m.attachments } : {}),
                  }
            ),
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
    courseTopic = 'learning',
    courseDesc = '',
  }) {
    const rawCat = thread.listingCategory || 'equipment';
    const cat = rawCat === 'club' ? 'other' : rawCat;
    const { nameVal, locVal, needVal, priceVal, voucherVal, socialVideoUrl, villageGroupUrl, studentsImpacted } =
      parseBrowseListingFields(firstText, thread.title, locationOverride);
    const needLine = priceVal ? `${needVal} · ${priceVal}` : needVal;

    if (cat === 'course') {
      const chapterCount = (Array.isArray(thread && thread.messages) ? thread.messages : []).filter(
        (m) =>
          m &&
          m.kind !== 'system' &&
          m.kind !== 'revision' &&
          (String(m.text || '').trim() || (Array.isArray(m.attachments) && m.attachments.length > 0))
      ).length;
      const cleanTopic = CHANNEL_TOPICS.some((t) => t.id === courseTopic) ? courseTopic : 'learning';
      const creatorName =
        identity && identity.displayName && identity.displayName !== 'Me'
          ? String(identity.displayName).trim().slice(0, 60)
          : 'Community';
      const title = String((thread && thread.title) || nameVal || 'Course').trim().slice(0, 80);
      const cleaned = String(courseDesc || firstText || '')
        .replace(/^#+\s*/gm, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, label) => label || target)
        .replace(/==([^=]+)==/g, '$1')
        .replace(/[*_`~]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      let rawSummary = cleaned;
      if (rawSummary.length > 220) {
        const cut = rawSummary.slice(0, 220);
        const lastSpace = cut.lastIndexOf(' ');
        rawSummary = `${(lastSpace > 140 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\-–—]+$/, '').trim()}…`;
      }
      const summary = rawSummary || `${title} — interactive study thread`;
      const courseId =
        thread.listingId || `course-${String(thread.id || '').slice(0, 8)}-${Date.now().toString(36).slice(-4)}`;
      return {
        id: courseId,
        status: 'open',
        category: 'course',
        courseTopic: cleanTopic,
        chapterCount,
        creatorName,
        creatorFp: normalizeFp(identity && identity.fingerprint),
        deleteTokenHash,
        ...(devGithub ? { isDevTest: true, devGithub } : {}),
        ...(liveLink ? { liveLink } : {}),
        createdAt: today,
        updatedAt: today,
        en: { title, location: creatorName, summary },
        ar: { title, location: creatorName, summary },
      };
    }

    const id = thread.listingId || `${thread.id.slice(0, 8)}-${Date.now().toString(36).slice(-4)}`;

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
      : `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:;"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:12px;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;}*,*::before,*::after{box-sizing:inherit;}</style></head><body>${source}</body></html>`;
    return { title, height, srcdoc, source };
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


  const THREADS_SIDEBAR_FOLDERS = ['all', 'courses', 'dms', 'ai', 'channels'];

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

  function getThreadAccessKind(thread) {
    if (!thread) return 'private';
    if (thread.isContact && !thread.isGroup) return 'contact';
    if (thread.isBroadcast) return 'public';
    if (thread.isGroup || thread.collabMode === 'append' || thread.collabMode === 'edit') return 'group';
    return 'private';
  }

  function matchesSidebarFolder(thread, folder, studyAnnotationsMap = {}) {
    const key = String(folder || 'all').toLowerCase();
    if (!key || key === 'all') return true;
    if (!thread) return false;
    const access = getThreadAccessKind(thread);
    if (key === 'private') return access === 'private';
    if (key === 'contacts') return access === 'contact';
    if (key === 'groups') return access === 'group';
    if (key === 'public') return access === 'public';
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


  const BROWSE_LISTING_CATEGORIES = ['course', 'equipment', 'family_essentials', 'skills', 'other'];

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
    THREAD_ROLE_RANK,
    THREAD_ROLE_META,
    normalizeMemberRole,
    resolveThreadMemberRoles,
    getMemberRole,
    canMemberPost,
    canMemberEditNode,
    canMemberManageAccess,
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
    buildAiAssistantPairPrompt,
    classifyMediaByNameOrMime,
    formatInlineMediaMarkdown,
    isAiAgentRole,
    formatAiAssistantRole,
    parseAiAssistantRole,
    formatAssistantFeatureRequest,
    parseAllowThreadsList,
    isThreadAllowedForScope,
    THREADS_SIDEBAR_FOLDERS,
    parseDmDeepLinkHash,
    buildDmDeepLink,
    getThreadAccessKind,
    matchesSidebarFolder,
    matchesMention,
  };
  if (window.ThreadsNodeSchema) Object.assign(window.ThreadsDomain, window.ThreadsNodeSchema);
  if (window.ThreadsWorkspaceDomain) Object.assign(window.ThreadsDomain, window.ThreadsWorkspaceDomain);
})();
