(() => {
  'use strict';

  // Pure headless logic for Browse Directory (zero DOM references).

  function mergeById(...lists) {
    const seen = new Set();
    const merged = [];
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!item || !item.id || seen.has(item.id)) continue;
        seen.add(item.id);
        merged.push(item);
      }
    }
    return merged;
  }

  function computeBoardStats(requests) {
    const list = Array.isArray(requests) ? requests : [];
    return {
      open: list.filter((r) => r && r.status === 'open').length,
      in_progress: list.filter((r) => r && r.status === 'in_progress').length,
      delivered: list.filter((r) => r && r.status === 'delivered').length,
    };
  }

  function filterSectionRequests(requests, activeSection) {
    const list = Array.isArray(requests) ? requests : [];
    return list.filter((r) => {
      if (!r) return false;
      if (activeSection === 'courses') return r.category === 'course';
      if (activeSection === 'channels') return r.category === 'channel';
      if (r.category === 'channel' || r.category === 'course') return false;
      if (activeSection === 'all') return true;
      if (activeSection === 'teachers') return r.category === 'skills';
      if (activeSection === 'other') return r.category === 'other' || r.category === 'club';
      return r.category !== 'skills' && r.category !== 'other' && r.category !== 'club';
    });
  }

  function filterBoardRequests(
    requests,
    { activeSection = 'courses', statusFilter = 'all', categoryFilter = 'all', searchQuery = '', lang = 'en' } = {}
  ) {
    const q = String(searchQuery || '').trim().toLowerCase();
    return (Array.isArray(requests) ? requests : []).filter((req) => {
      if (!req) return false;
      const isContentTab = activeSection === 'courses' || activeSection === 'channels';
      if (activeSection === 'courses' && req.category !== 'course') return false;
      if (activeSection === 'channels' && req.category !== 'channel') return false;
      if (!isContentTab && (req.category === 'channel' || req.category === 'course')) return false;
      if (activeSection === 'teachers' && req.category !== 'skills') return false;
      if (activeSection === 'other' && req.category !== 'other' && req.category !== 'club') return false;
      if (activeSection === 'donations' && (req.category === 'skills' || req.category === 'other' || req.category === 'club')) return false;
      if (isContentTab) {
        if (categoryFilter !== 'all') {
          const topic = req.courseTopic || req.channelTopic || 'other';
          if (topic !== categoryFilter) return false;
        }
      } else {
        if (statusFilter !== 'all' && req.status !== statusFilter) return false;
        if (activeSection === 'donations' && categoryFilter !== 'all' && req.category !== categoryFilter) return false;
      }
      if (!q) return true;
      const loc = req[lang] || req.en || {};
      const topic = req.courseTopic || req.channelTopic || '';
      const hay = `${req.id} ${loc.title || ''} ${loc.location || ''} ${loc.need || ''} ${loc.summary || ''} ${req.vouchedBy || ''} ${req.creatorName || ''} ${topic}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function resolveDevInfo(developersMap, item, fp) {
    const cleanFp = (fp || '').trim();
    if (cleanFp && developersMap && typeof developersMap.has === 'function' && developersMap.has(cleanFp)) {
      return developersMap.get(cleanFp);
    }
    if (item && item.isDevTest) {
      return { github: item.devGithub || 'developer', name: '' };
    }
    return null;
  }

  function getVoucherDeliveredCount(requests, fp) {
    const clean = (fp || '').trim();
    if (!clean) return 0;
    let count = 0;
    for (const r of Array.isArray(requests) ? requests : []) {
      if (r && r.status === 'delivered' && (r.voucherFingerprint || '').trim() === clean) {
        count += 1;
      }
    }
    return count;
  }

  function cleanCardSummary(rawText, { title = '', location = '', need = '' } = {}) {
    const raw = String(rawText || '').trim();
    if (!raw) return '';

    const labelPatterns = [
      'Seller\\s*\\/\\s*Teacher\\s*\\/\\s*Cooperative Name',
      'Location\\s*&\\s*Timezone',
      'Service or Product Offered(?:\\s*\\([^)]*\\))?',
      'Price\\s*&\\s*Availability\\s*\\/\\s*Delivery',
      'Local Voucher\\s*\\/\\s*Community Reference',
      'Contact\\s*\\/\\s*Delivery Notes',
      'School\\s*\\/\\s*Organization(?:\\s*Name)?',
      'City\\s*&\\s*Region',
      'Students\\s*\\/\\s*Families Helped',
      'Exact Need\\s*&\\s*Cost',
      'Fundraising Goal',
      'Local Voucher',
      'Title\\s*\\/\\s*Topic',
      'Location(?:\\s*\\([^)]*\\))?',
      'Details',
      'How to Reach\\s*\\/\\s*Next Steps',
      'اسم البائع\\s*\\/\\s*المعلم\\s*\\/\\s*التعاونية',
      'الموقع والمنطقة الزمنية',
      'الخدمة أو المنتج(?:\\s*\\([^)]*\\))?',
      'السعر والتوفر\\s*\\/\\s*التسليم',
      'الضامن المحلي\\s*\\/\\s*مرجع المجتمع',
      'المدرسة\\s*\\/\\s*الجهة',
      'المدينة والمنطقة',
      'الاحتياج الدقيق والتكلفة',
      'العنوان\\s*\\/\\s*الموضوع',
      'الموقع(?:\\s*\\([^)]*\\))?',
      'التفاصيل',
      'كيفية التواصل\\s*\\/\\s*الخطوات التالية',
    ];
    const splitRe = new RegExp(`(?:^|[\\n\\s]+)(${labelPatterns.join('|')}):\\s*`, 'gi');
    const matches = [...raw.matchAll(splitRe)];
    if (matches.length === 0) return raw;

    const norm = (s) => String(s || '').trim().toLowerCase();
    const nTitle = norm(title);
    const nLoc = norm(location);
    const nNeed = norm(need);
    const needParts = nNeed
      .split(/[·•,|/]+/)
      .map((p) => p.trim())
      .filter(Boolean);

    const isDup = (val) => {
      const nv = norm(val);
      if (!nv) return true;
      if (nTitle && nv === nTitle) return true;
      if (nLoc && nv === nLoc) return true;
      if (nNeed && nv === nNeed) return true;
      if (needParts.includes(nv)) return true;
      return false;
    };

    const parts = [];
    for (let i = 0; i < matches.length; i += 1) {
      const m = matches[i];
      const valStart = m.index + m[0].length;
      const valEnd = i + 1 < matches.length ? matches[i + 1].index : raw.length;
      const val = raw.slice(valStart, valEnd).trim();
      if (isDup(val)) continue;
      const cleanLabel = m[1].replace(/\s*\([^)]*\)/g, '').trim();
      parts.push(`${cleanLabel}: ${val}`);
    }
    return parts.join(' · ');
  }

  function buildStatusMilestone(nextStatus, claimedBy = '', today = new Date().toISOString().slice(0, 10)) {
    return {
      date: today,
      labelEn:
        nextStatus === 'delivered'
          ? 'Marked Delivered & Verified by curator'
          : nextStatus === 'in_progress'
            ? `Claimed & In Progress${claimedBy ? ` (${claimedBy})` : ''}`
            : 'Re-opened on board',
    };
  }

  async function publishBoardItemRemote(relayUrl, item) {
    if (!relayUrl || !item || !item.id) return false;
    try {
      const res = await fetch(`${String(relayUrl).replace(/\/+$/, '')}/board/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async function submitBoardFlagRemote({ relayUrl, kind, itemId, identity }) {
    if (!relayUrl || !kind || !itemId) {
      return { ok: false, voucherMod: false, hiddenGlobally: false };
    }
    try {
      const payloadBody = { id: itemId };
      if (
        identity &&
        identity.privateJwk &&
        identity.publicJwk &&
        identity.fingerprint &&
        typeof window !== 'undefined' &&
        window.ThreadsCrypto
      ) {
        const ts = Date.now();
        const sigPayload = `threads-flag-v1:${kind}:${itemId}:${ts}`;
        const signature = await window.ThreadsCrypto.signHash(identity.privateJwk, sigPayload);
        payloadBody.voucher = {
          fingerprint: identity.fingerprint,
          publicJwk: identity.publicJwk,
          ts,
          signature,
        };
      }
      const res = await fetch(`${String(relayUrl).replace(/\/+$/, '')}/board/${kind}/flag`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadBody),
      });
      if (!res.ok) return { ok: false, voucherMod: false, hiddenGlobally: false };
      const data = await res.json().catch(() => null);
      return {
        ok: true,
        voucherMod: Boolean(data && data.voucherMod),
        hiddenGlobally: Boolean(data && data.hidden),
      };
    } catch {
      return { ok: false, voucherMod: false, hiddenGlobally: false };
    }
  }

  window.ThreadsBoardLogic = {
    mergeById,
    computeBoardStats,
    filterSectionRequests,
    filterBoardRequests,
    resolveDevInfo,
    getVoucherDeliveredCount,
    cleanCardSummary,
    buildStatusMilestone,
    publishBoardItemRemote,
    submitBoardFlagRemote,
  };
})();
