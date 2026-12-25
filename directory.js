(() => {
  'use strict';

  const THEME_KEY = 'threads_theme_v1';
  const LANG_KEY = 'threads_lang_v1';
  const CURATOR_KEY = 'threads_curator_v1';
  const LOCAL_BOARD_KEY = 'threads_board_local_v1';
  const LOCAL_CIRCLES_KEY = 'threads_circles_local_v1';
  const FLAGGED_KEY = 'threads_flagged_ids_v1';
  const DEFAULT_RELAY_URL =
    (window.ThreadsConfig && window.ThreadsConfig.DEFAULT_RELAY_URL) ||
    'https://threads-zk-relay.xthreads.workers.dev';
  const REMOVED_DEMO_IDS = new Set([
    'al-noor-aleppo-2026',
    'al-amal-idlib-2026',
    'damascus-youth-lib-2026',
    'al-salam-homs-2026',
    'nour-women-tutoring-2026',
    'yasmin-craft-coop-2026',
    'aarhus-harbor-walk-2026',
    'aarhus-laptop-purpose-2026',
    'cph-womens-walk-2026',
    'malmo-silent-cowork-2026',
    'cph-language-swap-2026',
  ]);

  const COPY = {
    en: {
      backToApp: '← Open App',
      navTitle: 'Browse',
      vouchersBtn: 'Trusted Vouchers',
      vouchersModalTitle: 'Trusted Vouchers Registry',
      vouchersModalDesc: 'Organizations, local mosques/churches, school offices, and regional coordinators whose public Verification IDs have been confirmed.',
      vouchersEmpty: 'No trusted vouchers listed yet. Verified partner NGOs, local coordinators, and community references will appear here.',
      viewRawRegistry: 'Inspect raw public list (vouchers.json) ↗',
      curatorBtn: 'Curator',
      tabDonations: 'Donations',
      tabTeachers: 'Services & Goods',
      tabClubs: 'Find a Club or Member',
      tabAll: 'All',
      tabOther: 'Other',
      heroTitle: 'Browse Verified Community Marketplace',
      heroSub:
        'Support vetted schools & relief funds, book direct online teachers & skill circles, or join a 4–6 person local club—100% transparent.',
      submitBtn: 'Vet & Add Listing',
      hostClubBtn: 'Host a Club',
      mixed: 'Mixed',
      women_only: 'Women-Only',
      walk: 'Walk & Coffee',
      purpose: 'Do Good Together',
      cowork: 'Co-Working',
      language: 'Language Swap',
      platonic: 'Activity-First',
      miniCrew: '3-Week Mini-Crew',
      icebreaker: 'Icebreaker',
      seatsFilled: 'seats filled',
      spotsLeft: 'spots left',
      spotLeft: 'spot left',
      full: 'Table Full',
      takeSeat: 'Take a Seat',
      demoBanner:
        'Showing sample pilot requests. Use "Vet & Add Request" to verify a .vthread.json and publish it to the board.',
      searchPlaceholder: 'Search schools, cities, or equipment...',
      all: 'All',
      open: 'Open',
      in_progress: 'In Progress',
      delivered: 'Met',
      equipment: 'Equipment',
      funds: 'Funds',
      family_essentials: 'Family Essentials',
      skills: 'Skills & Tutoring',
      students: 'students',
      families: 'family (anonymous)',
      members: 'members',
      vouchedBy: 'Vouched by',
      anonymousShield: '🔒 Anonymous · Voucher-Mediated (No Direct Contact)',
      tierTrusted: '✓ Trusted Partner Verified',
      tierCommunity: '✓ Community Vouched',
      tierUnvouched: '⚠ Not yet vouched',
      pastDeliveryOne: '★ 1 past delivery vouched',
      pastDeliveriesMany: '★ {n} past deliveries vouched',
      verifyBtnLabel: 'Verify',
      viewThreadBtn: 'View Thread',
      verifyGroupLabel: 'Verify first',
      sendGroupLabel: 'Send donation',
      sponsorGroupLabel: 'Sponsor safely (via voucher / vendor)',
      verifyChecklistTitle: 'Verify & Donate Safely',
      askProofQuickBtn: 'Ask for Live Proof (photo / video + social links)',
      askSocialQuickBtn: 'Ask for Social / Village Links',
      askVoucherQuickBtn: 'Ask for Voucher (e.g. village mosque / church / NGO)',
      verifyWithVoucherBtn: 'Verify with Voucher (e.g. mosque / church / cooperative)',
      payLocalVendorBtn: 'Pay Local Vendor / Landlord (grocery / pharmacy / rent)',
      joinMonthlyCircleBtn: 'Join Monthly Circle (e.g. $25/mo)',
      sendSampleBtn: 'Send Them a Sample (e.g. 3–5 items first)',
      sendThirdPartyBtn: 'Send to a Trusted Third Party (e.g. local shop / NGO)',
      sendDirectlyBtn: 'Send Directly (if you know them)',
      checkMapsBtn: 'Check on Maps ↗',
      schoolSocialBtn: 'School Video / Page ↗',
      villageGroupBtn: 'Village FB Group ↗',
      publicProofBtn: 'Public ID Post ↗',
      auditGroupLabel: 'Community Audit & Accountability',
      openRecordThreadBtn: 'Open Signed Record / Thread',
      disputeDeliveryBtn: '⚑ Report / Dispute Record',
      regionalChainPrefix: 'Confirmed via Regional Coordinator',
      timestamped: '✓ Timestamped',
      claimedBy: 'Donor',
      inspectProof: 'Inspect Proof',
      openProofPage: 'Open Proof Page ↗',
      fulfillBtn: 'Fulfill Request',
      connectSkillBtn: 'Connect / Book',
      viewDelivered: 'Verified Delivered',
      inTransit: 'Claimed & In Progress',
      noResults: 'No matching requests found.',
      proofTitle: 'Verification & Chain of Custody',
      requester: 'Signed by',
      voucher: 'Independent voucher',
      tipHash: 'SHA-256 Proof',
      listingIdLabel: 'Public Item ID',
      copiedIdToast: '✓ Copied ID',
      milestones: 'Verified Timeline',
      submitTitle: 'Vet & Add Request to Board',
      dropTitle: 'Select signed record (.vthread.json)',
      dropSub: 'Automatically verifies signatures, independent voucher sign-off, and timestamps.',
      close: 'Close',
      startInApp: 'Create Request in Threads',
      approveBtn: 'Approve & Add to Board',
      reportBtn: 'Report',
      reportConfirm: 'Report this listing as spam, misleading, or unsafe? It will be hidden for you immediately.',
      reportDone: '✓ Reported — thank you for keeping Browse safe.',
    },
  };

  let lang = 'en';
  let activeSection = 'all'; // 'all' | 'donations' | 'teachers' | 'clubs' | 'other'
  let statusFilter = 'open';
  let categoryFilter = 'all';
  let clubAudienceFilter = 'all';
  let clubActivityFilter = 'all';
  let searchQuery = '';
  let dataset = { version: 1, isDemo: false, requests: [] };
  let circlesData = { version: 1, isDemo: true, circles: [] };
  let trustedVouchersMap = new Map();
  let developersMap = new Map();
  let curatorCfg = loadCuratorConfig();
  let vettedCandidate = null; // { thread, verification }
  let toastTimer = null;

  const el = {
    openAppLink: document.getElementById('open-app-link'),
    navBrandTitle: document.getElementById('nav-brand-title'),
    vouchersBtn: document.getElementById('vouchers-btn'),
    curatorBtn: document.getElementById('curator-btn'),
    langToggle: document.getElementById('dir-lang-toggle'),
    themeToggle: document.getElementById('dir-theme-toggle'),
    heroTitle: document.getElementById('hero-title'),
    heroSubtitle: document.getElementById('hero-subtitle'),
    submitReqBtn: document.getElementById('submit-req-btn'),
    dirStats: document.getElementById('dir-stats'),
    demoBanner: document.getElementById('demo-banner'),
    demoBannerText: document.getElementById('demo-banner-text'),
    dirSearch: document.getElementById('dir-search'),
    browseTabs: Array.from(document.querySelectorAll('.browse-tab')),
    statusFilters: document.getElementById('status-filters'),
    categoryFilters: document.getElementById('category-filters'),
    reqGrid: document.getElementById('req-grid'),

    proofModal: document.getElementById('proof-modal'),
    proofModalTitle: document.getElementById('proof-modal-title'),
    proofModalBody: document.getElementById('proof-modal-body'),
    vouchersModal: document.getElementById('vouchers-modal'),
    vouchersCloseBtn: document.getElementById('vouchers-close-btn'),
    vouchersModalTitle: document.getElementById('vouchers-modal-title'),
    vouchersModalBody: document.getElementById('vouchers-modal-body'),
    proofCloseBtn: document.getElementById('proof-close-btn'),

    submitModal: document.getElementById('submit-modal'),
    submitModalTitle: document.getElementById('submit-modal-title'),
    submitCloseBtn: document.getElementById('submit-close-btn'),
    submitDoneBtn: document.getElementById('submit-done-btn'),
    vetCancelBtn: document.getElementById('vet-cancel-btn'),
    submitOpenAppBtn: document.getElementById('submit-open-app-btn'),
    vetDropzone: document.getElementById('vet-dropzone'),
    vetDropTitle: document.getElementById('vet-drop-title'),
    vetDropSub: document.getElementById('vet-drop-sub'),
    vetFileInput: document.getElementById('vet-file-input'),
    vetChecks: document.getElementById('vet-checks'),
    vetForm: document.getElementById('vet-form'),
    vetNofileFooter: document.getElementById('vet-nofile-footer'),
    vetTitle: document.getElementById('vet-title'),
    vetLocation: document.getElementById('vet-location'),
    vetCategory: document.getElementById('vet-category'),
    vetStudents: document.getElementById('vet-students'),
    vetNeed: document.getElementById('vet-need'),
    vetSummary: document.getElementById('vet-summary'),
    vetProofUrl: document.getElementById('vet-proof-url'),
    vetError: document.getElementById('vet-error'),
    toast: document.getElementById('dir-toast'),
  };

  const { h } = window.ThreadsUI;
  const showToast = window.ThreadsUI.createToaster(el.toast);

  function copyBrowseListingLink(section, item) {
    const url =
      item && item.liveLink && item.liveLink.includes('#live=')
        ? `${item.liveLink}&vouch=1`
        : `${window.location.origin}${window.location.pathname}?tab=${encodeURIComponent(section)}&id=${encodeURIComponent(item.id)}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => showToast('✓ Link copied!'))
        .catch(() => window.prompt('Copy link:', url));
    } else {
      window.prompt('Copy link:', url);
    }
  }

  function loadCuratorConfig() {
    try {
      const raw = localStorage.getItem(CURATOR_KEY);
      return raw ? JSON.parse(raw) : { owner: '', repo: '', token: '', curatorMode: false };
    } catch {
      return { owner: '', repo: '', token: '', curatorMode: false };
    }
  }

  function saveCuratorConfig() {
    try {
      localStorage.setItem(CURATOR_KEY, JSON.stringify(curatorCfg));
    } catch {
      // ignore
    }
  }

  function saveLocalBoard() {
    try {
      localStorage.setItem(LOCAL_BOARD_KEY, JSON.stringify(dataset));
    } catch {
      // ignore
    }
  }

  function loadLocalBoard() {
    try {
      const raw = localStorage.getItem(LOCAL_BOARD_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function c(key) {
    return COPY.en[key] || key;
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {
      saved = null;
    }
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', saved || (prefersDark ? 'dark' : 'light'));
  }

  function toggleTheme() {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
  }

  function applyLang() {
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    if (el.langToggle) el.langToggle.hidden = true;
    if (el.openAppLink) el.openAppLink.textContent = c('backToApp');
    el.navBrandTitle.textContent = c('navTitle');
    if (el.vouchersBtn) el.vouchersBtn.textContent = c('vouchersBtn');
    if (el.curatorBtn) el.curatorBtn.textContent = c('curatorBtn');
    el.heroTitle.textContent = c('heroTitle');
    el.heroSubtitle.textContent = c('heroSub');
    if (el.submitReqBtn) {
      el.submitReqBtn.textContent = activeSection === 'clubs' ? c('hostClubBtn') : c('submitBtn');
    }
    el.browseTabs.forEach((tab) => {
      const sec = tab.dataset.section;
      if (sec === 'all') tab.textContent = c('tabAll');
      if (sec === 'donations') tab.textContent = c('tabDonations');
      if (sec === 'teachers') tab.textContent = c('tabTeachers');
      if (sec === 'clubs') tab.textContent = c('tabClubs');
      if (sec === 'other') tab.textContent = c('tabOther');
      const isAct = sec === activeSection;
      tab.classList.toggle('is-active', isAct);
      tab.setAttribute('aria-selected', String(isAct));
    });
    el.demoBannerText.textContent = c('demoBanner');
    el.dirSearch.placeholder = c('searchPlaceholder');
    if (el.proofModalTitle) el.proofModalTitle.textContent = c('proofTitle');
    if (el.submitModalTitle) el.submitModalTitle.textContent = c('submitTitle');
    if (el.vetDropTitle) el.vetDropTitle.textContent = c('dropTitle');
    if (el.vetDropSub) el.vetDropSub.textContent = c('dropSub');
    if (el.vetCancelBtn) el.vetCancelBtn.textContent = c('close');
    if (el.submitOpenAppBtn) el.submitOpenAppBtn.textContent = c('startInApp');
    if (el.vetApproveBtn) el.vetApproveBtn.textContent = c('approveBtn');
  }

  function renderStats() {
    if (!el.dirStats) return;
    const list = dataset.requests || [];
    const openCount = list.filter((r) => r.status === 'open').length;
    const progCount = list.filter((r) => r.status === 'in_progress').length;
    const delCount = list.filter((r) => r.status === 'delivered').length;
    el.dirStats.innerHTML = '';
    for (const [label, num] of [
      [c('open'), openCount],
      [c('in_progress'), progCount],
      [c('delivered'), delCount],
    ]) {
      const pill = document.createElement('span');
      pill.className = 'stat-pill';
      const strong = document.createElement('strong');
      strong.textContent = String(num);
      pill.append(strong, document.createTextNode(` ${label}`));
      el.dirStats.appendChild(pill);
    }
  }

  function renderFilters() {
    el.statusFilters.innerHTML = '';
    el.categoryFilters.innerHTML = '';

    if (activeSection === 'clubs') {
      for (const val of ['all', 'mixed', 'women_only']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `entry-pill${clubAudienceFilter === val ? ' is-active' : ''}`;
        btn.textContent = c(val);
        btn.addEventListener('click', () => {
          clubAudienceFilter = val;
          renderFilters();
          renderGrid();
        });
        el.statusFilters.appendChild(btn);
      }
      for (const val of ['all', 'walk', 'purpose', 'cowork', 'language']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `entry-pill${clubActivityFilter === val ? ' is-active' : ''}`;
        btn.textContent = c(val);
        btn.addEventListener('click', () => {
          clubActivityFilter = val;
          renderFilters();
          renderGrid();
        });
        el.categoryFilters.appendChild(btn);
      }
      return;
    }

    const reqItems = (dataset.requests || []).filter((r) => {
      if (activeSection === 'all') return true;
      if (activeSection === 'teachers') return r.category === 'skills';
      if (activeSection === 'other') return r.category === 'other';
      return r.category !== 'skills' && r.category !== 'other';
    });
    const clubItems =
      activeSection === 'all'
        ? (circlesData.circles || []).filter((ci) => Boolean(ci)).map((ci) => ({ ...ci, status: ci.status || 'open' }))
        : [];
    const sectionItems = [...reqItems, ...clubItems];
    const counts = {
      open: sectionItems.filter((r) => r.status === 'open').length,
      in_progress: sectionItems.filter((r) => r.status === 'in_progress').length,
      delivered: sectionItems.filter((r) => r.status === 'delivered').length,
      all: sectionItems.length,
    };

    for (const val of ['open', 'in_progress', 'delivered', 'all']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `entry-pill${statusFilter === val ? ' is-active' : ''}`;
      btn.textContent = `${c(val)} (${counts[val]})`;
      btn.addEventListener('click', () => {
        statusFilter = val;
        renderFilters();
        renderGrid();
      });
      el.statusFilters.appendChild(btn);
    }

    if (activeSection === 'donations') {
      for (const val of ['all', 'equipment', 'funds', 'family_essentials']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `entry-pill${categoryFilter === val ? ' is-active' : ''}`;
        btn.textContent = c(val);
        btn.addEventListener('click', () => {
          categoryFilter = val;
          renderFilters();
          renderGrid();
        });
        el.categoryFilters.appendChild(btn);
      }
    }
  }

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

  async function publishBoardItemRemote(item) {
    if (!item || !item.id) return false;
    try {
      const res = await fetch(`${DEFAULT_RELAY_URL}/board/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async function persistBoard(commitMessage, changedItem = null) {
    dataset.updatedAt = new Date().toISOString();
    saveLocalBoard();
    renderStats();
    renderFilters();
    renderGrid();

    const itemToSync = changedItem || (dataset.requests && dataset.requests[0]) || null;
    const syncedRemote = itemToSync ? await publishBoardItemRemote(itemToSync) : false;

    if (curatorCfg.token && curatorCfg.owner && curatorCfg.repo) {
      try {
        await window.ThreadsPublish.pushRequestsJson({
          token: curatorCfg.token,
          owner: curatorCfg.owner,
          repo: curatorCfg.repo,
          dataset,
          commitMessage,
        });
        showToast('Published live to GitHub & Browse!');
      } catch (err) {
        showToast(syncedRemote ? 'Published live to Browse!' : `Saved locally (GitHub sync failed: ${err.message})`);
      }
    } else if (syncedRemote) {
      showToast('Published live to Browse!');
    } else {
      showToast('Board updated locally (offline)');
    }
  }

  async function updateRequestStatus(req, nextStatus) {
    req.status = nextStatus;
    if (nextStatus === 'in_progress' && !req.claimedBy) {
      const donor = window.prompt('Donor / University name (optional):', '');
      if (donor && donor.trim()) req.claimedBy = donor.trim();
    }
    const today = new Date().toISOString().slice(0, 10);
    req.milestones = req.milestones || [];
    req.milestones.push({
      date: today,
      labelEn:
        nextStatus === 'delivered'
          ? 'Marked Delivered & Verified by curator'
          : nextStatus === 'in_progress'
            ? `Claimed & In Progress${req.claimedBy ? ` (${req.claimedBy})` : ''}`
            : 'Re-opened on board',
    });
    await persistBoard(`Update status for ${req.id} -> ${nextStatus}`);
  }

  function getFlaggedSet() {
    try {
      const raw = localStorage.getItem(FLAGGED_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  async function flagBoardItem(kind, itemId, btnEl = null) {
    if (!window.confirm(c('reportConfirm'))) return;
    if (btnEl) btnEl.disabled = true;
    let voucherMod = false;
    let hiddenGlobally = false;
    let ok = false;
    try {
      const payloadBody = { id: itemId };
      if (window.ThreadsStorage && window.ThreadsCrypto) {
        const ident = await window.ThreadsStorage.getIdentity().catch(() => null);
        if (ident && ident.privateJwk && ident.publicJwk && ident.fingerprint) {
          const ts = Date.now();
          const sigPayload = `threads-flag-v1:${kind}:${itemId}:${ts}`;
          const signature = await window.ThreadsCrypto.signHash(ident.privateJwk, sigPayload);
          payloadBody.voucher = {
            fingerprint: ident.fingerprint,
            publicJwk: ident.publicJwk,
            ts,
            signature,
          };
        }
      }
      const res = await fetch(`${DEFAULT_RELAY_URL}/board/${kind}/flag`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadBody),
      });
      if (res.ok) {
        ok = true;
        const data = await res.json().catch(() => null);
        if (data && data.voucherMod) voucherMod = true;
        if (data && data.hidden) hiddenGlobally = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      if (btnEl) btnEl.disabled = false;
      showToast('Could not send report. Please try again.');
      return;
    }
    const set = getFlaggedSet();
    set.add(itemId);
    try {
      localStorage.setItem(FLAGGED_KEY, JSON.stringify(Array.from(set)));
    } catch {
      // ignore
    }
    if (voucherMod || hiddenGlobally) {
      if (kind === 'circles') {
        circlesData.circles = (circlesData.circles || []).filter((x) => x && x.id !== itemId);
      } else {
        dataset.requests = (dataset.requests || []).filter((x) => x && x.id !== itemId);
      }
      renderStats();
      renderFilters();
      renderGrid();
      showToast(voucherMod ? '✓ Hidden immediately (Trusted Voucher)' : '✓ Hidden after community reports');
      return;
    }
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = 'Report sent';
      btnEl.style.opacity = '0.6';
      btnEl.style.cursor = 'default';
    }
    showToast('Report sent');
  }

  function resolveDevInfo(item, fp) {
    const cleanFp = (fp || '').trim();
    if (cleanFp && developersMap.has(cleanFp)) {
      return developersMap.get(cleanFp);
    }
    if (item && item.isDevTest) {
      return { github: item.devGithub || 'developer', name: '' };
    }
    return null;
  }

  function createDevTestBadge(devInfo, fp) {
    const badge = document.createElement('span');
    badge.className = 'dev-test-badge';
    const label = '🛠 Demo / Test Item · ';
    badge.appendChild(document.createTextNode(label));
    if (devInfo.github && /^[a-zA-Z0-9-]{1,39}$/.test(devInfo.github)) {
      const link = document.createElement('a');
      link.href = `https://github.com/${devInfo.github}`;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = `@${devInfo.github}`;
      badge.appendChild(link);
    } else {
      badge.appendChild(document.createTextNode(devInfo.name || 'dev'));
    }
    if (fp) {
      badge.appendChild(document.createTextNode(` (${fp})`));
    }
    return badge;
  }

  function getVoucherDeliveredCount(fp) {
    const clean = (fp || '').trim();
    if (!clean) return 0;
    let count = 0;
    for (const r of dataset.requests || []) {
      if (r && r.status === 'delivered' && (r.voucherFingerprint || '').trim() === clean) {
        count += 1;
      }
    }
    return count;
  }

  function formatTrackRecord(count) {
    if (count === 1) return c('pastDeliveryOne');
    return c('pastDeliveriesMany').replace('{n}', String(count));
  }

  function createPublicIdChip(itemId, kind = 'donation') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'public-id-chip';
    const prefix =
      kind === 'skills' ? 'service/sell' : kind === 'club' ? 'club' : kind === 'other' ? 'other' : 'donation';
    btn.title = `${c('listingIdLabel')}: ${itemId}`;
    btn.textContent = `${prefix} ${itemId}`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(itemId).then(() => showToast(`${c('copiedIdToast')}: ${itemId}`)).catch(() => { });
      }
    });
    return btn;
  }

  function renderClubsGrid({ append = false } = {}) {
    const flagged = getFlaggedSet();
    const q = searchQuery.trim().toLowerCase();
    const list = (circlesData.circles || []).filter((item) => {
      if (!append) {
        if (clubAudienceFilter !== 'all' && item.audience !== clubAudienceFilter) return false;
        if (clubActivityFilter !== 'all' && item.activity !== clubActivityFilter) return false;
      }
      if (!q) return true;
      const loc = item[lang] || item.en;
      const hay = `${item.id} ${loc.title || ''} ${loc.city || loc.location || ''} ${loc.venue || ''} ${loc.summary || ''} ${item.vouchedBy || ''}`.toLowerCase();
      return hay.includes(q);
    });

    if (!append) {
      el.reqGrid.innerHTML = '';
      if (list.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'media-empty';
        empty.textContent = c('noResults');
        el.reqGrid.appendChild(empty);
        return 0;
      }
    }

    for (const item of list) {
      const loc = item[lang] || item.en;
      const left = Math.max(0, (item.seatsMax || 5) - (item.seatsTaken || 0));
      const pct = Math.min(100, Math.round(((item.seatsTaken || 0) / (item.seatsMax || 5)) * 100));

      const card = document.createElement('article');
      card.className = 'req-card';

      const top = document.createElement('div');
      top.className = 'req-card-top';
      const head = document.createElement('div');
      const title = document.createElement('h2');
      title.className = 'req-title';
      title.textContent = loc.title;
      const city = document.createElement('div');
      city.className = 'req-location';
      city.textContent = `${loc.city} · ${loc.schedule}`;
      head.append(title, city);
      const badge = document.createElement('span');
      badge.className = 'status-badge open';
      badge.textContent = c('platonic');
      top.append(head, badge);

      const venueBox = document.createElement('div');
      venueBox.className = 'req-need-box';
      venueBox.textContent = loc.venue;

      const summary = document.createElement('p');
      summary.className = 'req-summary';
      summary.textContent = loc.summary;

      const ice = document.createElement('div');
      ice.className = 'icebreaker-box';
      ice.textContent = `${c('icebreaker')}: ${loc.icebreaker}`;

      const trust = document.createElement('div');
      trust.className = 'req-trust-strip';
      const vChip = document.createElement('span');
      vChip.className = 'participant-chip';
      vChip.textContent = `✓ ${c('vouchedBy')}: ${item.vouchedBy}`;
      trust.appendChild(vChip);
      const crewChip = document.createElement('span');
      crewChip.className = 'participant-chip';
      crewChip.textContent = c('miniCrew');
      trust.appendChild(crewChip);
      if (item.audience === 'women_only') {
        const wb = document.createElement('span');
        wb.className = 'badge-women';
        wb.textContent = c('women_only');
        trust.appendChild(wb);
      }

      const clubDev = resolveDevInfo(item, item.hostFingerprint);
      if (clubDev) {
        trust.appendChild(createDevTestBadge(clubDev, item.hostFingerprint));
      }

      const seatWrap = document.createElement('div');
      seatWrap.className = 'seat-wrap';
      const seatRow = document.createElement('div');
      seatRow.className = 'seat-label-row';
      const sL = document.createElement('span');
      sL.textContent = `${item.seatsTaken} / ${item.seatsMax} ${c('seatsFilled')}`;
      const sR = document.createElement('span');
      sR.textContent = left === 0 ? c('full') : `${left} ${left === 1 ? c('spotLeft') : c('spotsLeft')}`;
      seatRow.append(sL, sR);
      const track = document.createElement('div');
      track.className = 'seat-track';
      const fill = document.createElement('div');
      fill.className = 'seat-fill';
      fill.style.width = `${pct}%`;
      track.appendChild(fill);
      seatWrap.append(seatRow, track);

      const actions = document.createElement('div');
      actions.className = 'req-actions';
      if (left > 0) {
        const joinLink = document.createElement('a');
        joinLink.className = 'btn btn-primary small-btn';
        joinLink.textContent = c('takeSeat');
        joinLink.href =
          item.liveLink && item.liveLink.includes('#live=')
            ? item.liveLink
            : `./index.html?circle=${encodeURIComponent(item.id)}`;
        actions.appendChild(joinLink);
      } else {
        const fullNote = document.createElement('span');
        fullNote.className = 'published-time';
        fullNote.textContent = c('full');
        actions.appendChild(fullNote);
      }

      actions.append(
        h(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost small-btn',
            style: 'border:1px solid var(--border)',
            onclick: () => copyBrowseListingLink('clubs', item),
          },
          'Copy'
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'flag-link-btn',
            title: flagged.has(item.id) ? 'Report sent' : c('reportBtn'),
            disabled: flagged.has(item.id),
            style: flagged.has(item.id) ? 'opacity:0.6;cursor:default' : '',
            onclick: (ev) => flagBoardItem('circles', item.id, ev.currentTarget),
          },
          flagged.has(item.id) ? 'Report sent' : `⚑ ${c('reportBtn')}`
        )
      );

      card.append(top, venueBox, summary, ice, trust, seatWrap, actions);
      el.reqGrid.appendChild(card);
    }
    return list.length;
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
      'اسم البائع\\s*\\/\\s*المعلم\\s*\\/\\s*التعاونية',
      'الموقع والمنطقة الزمنية',
      'الخدمة أو المنتج(?:\\s*\\([^)]*\\))?',
      'السعر والتوفر\\s*\\/\\s*التسليم',
      'الضامن المحلي\\s*\\/\\s*مرجع المجتمع',
      'المدرسة\\s*\\/\\s*الجهة',
      'المدينة والمنطقة',
      'الاحتياج الدقيق والتكلفة',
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

  function renderGrid() {
    if (activeSection === 'clubs') {
      renderClubsGrid();
      return;
    }

    const flagged = getFlaggedSet();
    const q = searchQuery.trim().toLowerCase();
    const filtered = (dataset.requests || []).filter((req) => {
      if (activeSection === 'teachers' && req.category !== 'skills') return false;
      if (activeSection === 'other' && req.category !== 'other') return false;
      if (activeSection === 'donations' && (req.category === 'skills' || req.category === 'other')) return false;
      if (statusFilter !== 'all' && req.status !== statusFilter) return false;
      if (activeSection === 'donations' && categoryFilter !== 'all' && req.category !== categoryFilter) return false;
      if (!q) return true;
      const loc = req[lang] || req.en;
      const hay = `${req.id} ${loc.title} ${loc.location} ${loc.need} ${loc.summary} ${req.vouchedBy || ''}`.toLowerCase();
      return hay.includes(q);
    });

    el.reqGrid.innerHTML = '';
    const includeClubs = activeSection === 'all' && (statusFilter === 'all' || statusFilter === 'open');
    if (filtered.length === 0 && !includeClubs) {
      const empty = document.createElement('div');
      empty.className = 'media-empty';
      empty.textContent = c('noResults');
      el.reqGrid.appendChild(empty);
      return;
    }

    for (const req of filtered) {
      const loc = req[lang] || req.en;
      const card = document.createElement('article');
      card.className = 'req-card';

      const top = document.createElement('div');
      top.className = 'req-card-top';

      const headLeft = document.createElement('div');
      const title = document.createElement('h2');
      title.className = 'req-title';
      title.textContent = loc.title;
      const isNonDonation = req.category === 'skills' || req.category === 'other';
      const locLine = document.createElement('div');
      locLine.className = 'req-location';
      if (isNonDonation) {
        locLine.textContent = loc.location || '';
      } else {
        const unitLabel = req.category === 'family_essentials' ? c('families') : c('students');
        locLine.textContent = `${loc.location} · ${req.studentsImpacted} ${unitLabel}`;
      }
      headLeft.append(title, locLine);

      const badge = document.createElement('span');
      badge.className = `status-badge ${req.status}`;
      badge.textContent = c(req.status);
      top.append(headLeft, badge);

      const needBox = document.createElement('div');
      needBox.className = 'req-need-box';
      needBox.textContent = loc.need;

      const cleanedSummary = cleanCardSummary(loc.summary, {
        title: loc.title,
        location: loc.location,
        need: loc.need,
      });
      const summary = cleanedSummary ? document.createElement('p') : null;
      if (summary) {
        summary.className = 'req-summary';
        summary.textContent = cleanedSummary;
      }

      const trust = document.createElement('div');
      trust.className = 'req-trust-strip';

      const reqDev = resolveDevInfo(req, req.requesterFingerprint);
      if (reqDev) {
        trust.appendChild(createDevTestBadge(reqDev, req.requesterFingerprint));
      }

      if (req.category === 'family_essentials' || req.anonymousFamily) {
        const shield = document.createElement('span');
        shield.className = 'privacy-shield-badge';
        shield.textContent = c('anonymousShield');
        trust.appendChild(shield);
      }

      const fp = (req.voucherFingerprint || '').trim();
      const trustedMatch = fp ? trustedVouchersMap.get(fp) : null;
      if (trustedMatch) {
        const tierBadge = document.createElement('span');
        tierBadge.className = 'trust-tier-badge is-trusted';
        tierBadge.textContent = `${c('tierTrusted')}: ${trustedMatch.name}`;
        trust.appendChild(tierBadge);
      } else if (fp) {
        const tierBadge = document.createElement('span');
        tierBadge.className = 'trust-tier-badge is-community';
        tierBadge.textContent = `${c('tierCommunity')}: ${req.vouchedBy}`;
        trust.appendChild(tierBadge);
      } else if (!isNonDonation) {
        const tierBadge = document.createElement('span');
        tierBadge.className = 'trust-tier-badge is-unvouched';
        tierBadge.textContent = c('tierUnvouched');
        trust.appendChild(tierBadge);
      }

      const pastCount = fp ? getVoucherDeliveredCount(fp) : 0;
      if (pastCount > 0) {
        const trBadge = document.createElement('span');
        trBadge.className = 'track-record-badge';
        trBadge.textContent = formatTrackRecord(pastCount);
        trust.appendChild(trBadge);
      }

      if (req.timestamped) {
        const tChip = document.createElement('span');
        tChip.className = 'participant-chip';
        tChip.textContent = c('timestamped');
        trust.appendChild(tChip);
      }

      if (req.claimedBy) {
        const cChip = document.createElement('span');
        cChip.className = 'participant-chip';
        cChip.textContent = `${c('claimedBy')}: ${req.claimedBy}`;
        trust.appendChild(cChip);
      }

      const actions = document.createElement('div');
      actions.className = 'req-actions';

      if (isNonDonation) {
        if (req.status === 'open') {
          const fulfillLink = document.createElement('a');
          fulfillLink.className = 'btn btn-primary small-btn';
          fulfillLink.href =
            req.liveLink && req.liveLink.includes('#live=')
              ? req.liveLink
              : `./index.html?fulfill=${encodeURIComponent(req.id)}`;
          fulfillLink.textContent = req.category === 'skills' ? c('connectSkillBtn') : c('viewThreadBtn');
          actions.appendChild(fulfillLink);
        } else {
          if (req.liveLink && req.liveLink.includes('#live=')) {
            const viewThreadLink = document.createElement('a');
            viewThreadLink.className = 'btn btn-primary small-btn';
            viewThreadLink.href = req.liveLink;
            viewThreadLink.textContent = c('viewThreadBtn');
            actions.appendChild(viewThreadLink);
          }
          const statusNote = document.createElement('span');
          statusNote.className = 'published-time';
          statusNote.textContent = req.status === 'delivered' ? c('viewDelivered') : c('inTransit');
          actions.appendChild(statusNote);
        }
      } else if (req.status === 'open') {
        const verifyBtn = document.createElement('button');
        verifyBtn.type = 'button';
        verifyBtn.className = 'btn btn-primary small-btn';
        verifyBtn.textContent = c('verifyBtnLabel');
        verifyBtn.addEventListener('click', () => openProofModal(req));
        actions.appendChild(verifyBtn);

        const viewThreadLink = document.createElement('a');
        viewThreadLink.className = 'btn btn-primary small-btn';
        viewThreadLink.href =
          req.liveLink && req.liveLink.includes('#live=')
            ? req.liveLink
            : `./index.html?fulfill=${encodeURIComponent(req.id)}`;
        viewThreadLink.textContent = c('viewThreadBtn');
        actions.appendChild(viewThreadLink);
      } else {
        const inspectBtn = document.createElement('button');
        inspectBtn.type = 'button';
        inspectBtn.className = 'btn btn-primary small-btn';
        inspectBtn.textContent = c('inspectProof');
        inspectBtn.addEventListener('click', () => openProofModal(req));
        actions.appendChild(inspectBtn);

        if (req.status === 'open') {
          const fulfillLink = document.createElement('a');
          fulfillLink.className = 'btn btn-primary small-btn';
          fulfillLink.href =
            req.liveLink && req.liveLink.includes('#live=')
              ? req.liveLink
              : `./index.html?fulfill=${encodeURIComponent(req.id)}`;
          fulfillLink.textContent = c('connectSkillBtn');
          actions.appendChild(fulfillLink);
        } else {
          if (req.liveLink && req.liveLink.includes('#live=')) {
            const viewThreadLink = document.createElement('a');
            viewThreadLink.className = 'btn btn-primary small-btn';
            viewThreadLink.href = req.liveLink;
            viewThreadLink.textContent = c('viewThreadBtn');
            actions.appendChild(viewThreadLink);
          }
          const statusNote = document.createElement('span');
          statusNote.className = 'published-time';
          statusNote.textContent = req.status === 'delivered' ? c('viewDelivered') : c('inTransit');
          actions.appendChild(statusNote);
        }
      }

      actions.append(
        h(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost small-btn',
            style: 'border:1px solid var(--border)',
            onclick: () => copyBrowseListingLink(activeSection, req),
          },
          'Copy'
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'flag-link-btn',
            title: flagged.has(req.id) ? 'Report sent' : c('reportBtn'),
            disabled: flagged.has(req.id),
            style: flagged.has(req.id) ? 'opacity:0.6;cursor:default' : '',
            onclick: (ev) => flagBoardItem('requests', req.id, ev.currentTarget),
          },
          flagged.has(req.id) ? 'Report sent' : `⚑ ${c('reportBtn')}`
        )
      );

      card.append(top, needBox);
      if (summary) card.appendChild(summary);
      if (trust.childNodes.length > 0) card.appendChild(trust);
      card.appendChild(actions);

      if (curatorCfg.curatorMode) {
        const cBar = document.createElement('div');
        cBar.className = 'curator-bar';
        for (const st of ['open', 'in_progress', 'delivered']) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = `entry-pill${req.status === st ? ' is-active' : ''}`;
          b.textContent = c(st);
          b.addEventListener('click', () => updateRequestStatus(req, st));
          cBar.appendChild(b);
        }
        card.appendChild(cBar);
      }

      el.reqGrid.appendChild(card);
    }

    const clubCount = includeClubs ? renderClubsGrid({ append: true }) : 0;
    if (filtered.length === 0 && clubCount === 0) {
      const empty = document.createElement('div');
      empty.className = 'media-empty';
      empty.textContent = c('noResults');
      el.reqGrid.appendChild(empty);
    }
  }

  function openProofModal(req) {
    const loc = req[lang] || req.en;
    el.proofModalBody.innerHTML = '';

    const statusBox = document.createElement('div');
    statusBox.className = 'security-status-box';
    const boxDiv = document.createElement('div');
    const st = document.createElement('strong');
    st.textContent = loc.title;
    const sp = document.createElement('span');
    const fp = (req.voucherFingerprint || '').trim();
    const trustedMatch = fp ? trustedVouchersMap.get(fp) : null;
    const voucherSummary = trustedMatch
      ? `${c('tierTrusted')}: ${trustedMatch.name} (${fp})${trustedMatch.confirmedBy ? ` · ${c('regionalChainPrefix')}: ${trustedMatch.confirmedBy}` : ''}`
      : fp
        ? `${c('tierCommunity')}: ${req.vouchedBy} (${fp})`
        : c('tierUnvouched');
    sp.textContent = `${c('requester')}: ${req.requesterName}${req.requesterFingerprint ? ` (${req.requesterFingerprint})` : ''} · ${voucherSummary}`;
    boxDiv.append(st, sp);
    statusBox.appendChild(boxDiv);
    el.proofModalBody.appendChild(statusBox);

    const modalDev = resolveDevInfo(req, req.requesterFingerprint);
    const modalPastCount = fp ? getVoucherDeliveredCount(fp) : 0;
    if (modalDev || modalPastCount > 0) {
      const badgeRow = document.createElement('div');
      badgeRow.style.display = 'flex';
      badgeRow.style.flexWrap = 'wrap';
      badgeRow.style.gap = '6px';
      badgeRow.style.marginTop = '10px';
      if (modalDev) {
        badgeRow.appendChild(createDevTestBadge(modalDev, req.requesterFingerprint));
      }
      if (modalPastCount > 0) {
        const trBadge = document.createElement('span');
        trBadge.className = 'track-record-badge';
        trBadge.textContent = formatTrackRecord(modalPastCount);
        badgeRow.appendChild(trBadge);
      }
      el.proofModalBody.appendChild(badgeRow);
    }

    if (req.status === 'open') {
      const checklist = document.createElement('div');
      checklist.className = 'verify-checklist-box';

      const baseThreadHref =
        req.liveLink && req.liveLink.includes('#live=')
          ? req.liveLink
          : `./index.html?fulfill=${encodeURIComponent(req.id)}`;

      const isAnonFamily = req.category === 'family_essentials' || req.anonymousFamily;

      const verifyLabel = document.createElement('strong');
      verifyLabel.textContent = c('verifyGroupLabel');
      const verifyBar = document.createElement('div');
      verifyBar.className = 'verify-quick-actions';

      const addVerifyAction = (actionParam, label) => {
        const a = document.createElement('a');
        a.className = 'action-verify';
        a.href = `${baseThreadHref}&action=${actionParam}`;
        a.textContent = label;
        verifyBar.appendChild(a);
      };

      if (isAnonFamily) {
        addVerifyAction('verify_voucher', c('verifyWithVoucherBtn'));
        if (!fp) {
          addVerifyAction('ask_voucher', c('askVoucherQuickBtn'));
        }
      } else {
        addVerifyAction('proof', c('askProofQuickBtn'));
        if (!fp) {
          addVerifyAction('ask_voucher', c('askVoucherQuickBtn'));
        }
        if (req.socialVideoUrl && /^https?:\/\//i.test(req.socialVideoUrl)) {
          const svLink = document.createElement('a');
          svLink.className = 'action-verify';
          svLink.target = '_blank';
          svLink.rel = 'noopener noreferrer';
          svLink.href = req.socialVideoUrl;
          svLink.textContent = c('schoolSocialBtn');
          verifyBar.appendChild(svLink);
        }
        if (req.villageGroupUrl && /^https?:\/\//i.test(req.villageGroupUrl)) {
          const vgLink = document.createElement('a');
          vgLink.className = 'action-verify';
          vgLink.target = '_blank';
          vgLink.rel = 'noopener noreferrer';
          vgLink.href = req.villageGroupUrl;
          vgLink.textContent = c('villageGroupBtn');
          verifyBar.appendChild(vgLink);
        }
        if (loc.location && loc.location !== 'Local / Online') {
          const mapsLink = document.createElement('a');
          mapsLink.className = 'action-verify';
          mapsLink.target = '_blank';
          mapsLink.rel = 'noopener noreferrer';
          mapsLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${loc.title} ${loc.location}`)}`;
          mapsLink.textContent = c('checkMapsBtn');
          verifyBar.appendChild(mapsLink);
        }
      }

      if (trustedMatch && trustedMatch.publicProofUrl && /^https?:\/\//i.test(trustedMatch.publicProofUrl)) {
        const pubProof = document.createElement('a');
        pubProof.className = 'action-verify';
        pubProof.target = '_blank';
        pubProof.rel = 'noopener noreferrer';
        pubProof.href = trustedMatch.publicProofUrl;
        pubProof.textContent = c('publicProofBtn');
        verifyBar.appendChild(pubProof);
      }

      const sendLabel = document.createElement('strong');
      sendLabel.className = 'action-group-gap';
      sendLabel.textContent = isAnonFamily ? c('sponsorGroupLabel') : c('sendGroupLabel');
      const sendBar = document.createElement('div');
      sendBar.className = 'verify-quick-actions';

      const addSendAction = (actionParam, label) => {
        const a = document.createElement('a');
        a.className = 'action-send';
        a.href = `${baseThreadHref}&action=${actionParam}`;
        a.textContent = label;
        sendBar.appendChild(a);
      };

      if (isAnonFamily) {
        addSendAction('third_party', c('payLocalVendorBtn'));
        addSendAction('monthly_circle', c('joinMonthlyCircleBtn'));
      } else {
        addSendAction('send_sample', c('sendSampleBtn'));
        addSendAction('third_party', c('sendThirdPartyBtn'));
        addSendAction('send_direct', c('sendDirectlyBtn'));
      }

      checklist.append(verifyLabel, verifyBar, sendLabel, sendBar);
      el.proofModalBody.appendChild(checklist);
    } else {
      // Built-in Community Audit & Accountability for In Progress and Met (Delivered) records
      const auditBox = document.createElement('div');
      auditBox.className = 'verify-checklist-box';
      const auditLabel = document.createElement('strong');
      auditLabel.textContent = c('auditGroupLabel');
      const auditBar = document.createElement('div');
      auditBar.className = 'verify-quick-actions';

      if (req.liveLink && req.liveLink.includes('#live=')) {
        const openRec = document.createElement('a');
        openRec.className = 'action-verify';
        openRec.href = req.liveLink;
        openRec.textContent = c('openRecordThreadBtn');
        auditBar.appendChild(openRec);
      }
      if (req.socialVideoUrl && /^https?:\/\//i.test(req.socialVideoUrl)) {
        const sv = document.createElement('a');
        sv.className = 'action-verify';
        sv.target = '_blank';
        sv.rel = 'noopener noreferrer';
        sv.href = req.socialVideoUrl;
        sv.textContent = c('schoolSocialBtn');
        auditBar.appendChild(sv);
      }
      if (req.villageGroupUrl && /^https?:\/\//i.test(req.villageGroupUrl)) {
        const vg = document.createElement('a');
        vg.className = 'action-verify';
        vg.target = '_blank';
        vg.rel = 'noopener noreferrer';
        vg.href = req.villageGroupUrl;
        vg.textContent = c('villageGroupBtn');
        auditBar.appendChild(vg);
      }
      if (trustedMatch && trustedMatch.publicProofUrl && /^https?:\/\//i.test(trustedMatch.publicProofUrl)) {
        const pub = document.createElement('a');
        pub.className = 'action-verify';
        pub.target = '_blank';
        pub.rel = 'noopener noreferrer';
        pub.href = trustedMatch.publicProofUrl;
        pub.textContent = c('publicProofBtn');
        auditBar.appendChild(pub);
      }
      const disputeBtn = document.createElement('button');
      disputeBtn.type = 'button';
      disputeBtn.className = 'flag-link-btn';
      disputeBtn.style.marginInlineStart = '0';
      disputeBtn.textContent = c('disputeDeliveryBtn');
      disputeBtn.addEventListener('click', () => {
        el.proofModal.hidden = true;
        flagBoardItem('requests', req.id);
      });
      auditBar.appendChild(disputeBtn);

      auditBox.append(auditLabel, auditBar);
      el.proofModalBody.appendChild(auditBox);
    }

    if (req.id) {
      const idLine = document.createElement('div');
      idLine.className = 'fingerprint-box';
      const inner = document.createElement('div');
      const lbl = document.createElement('span');
      lbl.className = 'site-banner-label';
      lbl.textContent = c('listingIdLabel');
      const code = document.createElement('code');
      code.className = 'fingerprint-code';
      code.textContent = req.id;
      inner.append(lbl, code);
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'jump-pill-btn';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(req.id).then(() => showToast(`${c('copiedIdToast')}: ${req.id}`)).catch(() => { });
        }
      });
      idLine.append(inner, copyBtn);
      el.proofModalBody.appendChild(idLine);
    }

    if (req.tipHash) {
      const hashLine = document.createElement('div');
      hashLine.className = 'fingerprint-box';
      const inner = document.createElement('div');
      const lbl = document.createElement('span');
      lbl.className = 'site-banner-label';
      lbl.textContent = c('tipHash');
      const code = document.createElement('code');
      code.className = 'fingerprint-code';
      code.textContent = `${req.tipHash.slice(0, 28)}…`;
      inner.append(lbl, code);
      hashLine.appendChild(inner);
      el.proofModalBody.appendChild(hashLine);
    }

    const mlTitle = document.createElement('div');
    mlTitle.className = 'field-label field-gap';
    mlTitle.textContent = c('milestones');
    el.proofModalBody.appendChild(mlTitle);

    const ul = document.createElement('ul');
    ul.className = 'milestone-list';
    for (const m of req.milestones || []) {
      const li = document.createElement('li');
      li.className = 'milestone-item';
      const dt = document.createElement('span');
      dt.className = 'milestone-date';
      dt.textContent = m.date;
      const txt = document.createElement('span');
      txt.textContent = lang === 'ar' ? m.labelAr : m.labelEn;
      li.append(dt, txt);
      ul.appendChild(li);
    }
    el.proofModalBody.appendChild(ul);
    el.proofModal.hidden = false;
  }

  function openVouchersModal() {
    if (!el.vouchersModal || !el.vouchersModalBody) return;
    el.vouchersModalTitle.textContent = c('vouchersModalTitle');
    el.vouchersModalBody.innerHTML = '';

    const desc = document.createElement('p');
    desc.className = 'modal-desc';
    desc.textContent = c('vouchersModalDesc');
    el.vouchersModalBody.appendChild(desc);

    const entries = Array.from(new Set(trustedVouchersMap.values()));
    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'security-status-box';
      empty.textContent = c('vouchersEmpty');
      el.vouchersModalBody.appendChild(empty);
    } else {
      const list = document.createElement('div');
      list.style.display = 'flex';
      list.style.flexDirection = 'column';
      list.style.gap = '10px';

      for (const v of entries) {
        const card = document.createElement('div');
        card.className = 'security-status-box';
        card.style.flexDirection = 'column';
        card.style.alignItems = 'flex-start';
        card.style.gap = '6px';

        const top = document.createElement('div');
        top.style.display = 'flex';
        top.style.flexWrap = 'wrap';
        top.style.alignItems = 'center';
        top.style.gap = '8px';

        const vFps = Array.isArray(v.devices)
          ? v.devices.map((d) => String((d && d.fingerprint) || '').trim()).filter(Boolean)
          : Array.isArray(v.fingerprints)
            ? v.fingerprints.map((f) => String(f || '').trim()).filter(Boolean)
            : v.fingerprint
              ? [String(v.fingerprint).trim()]
              : [];
        const nameEl = document.createElement('strong');
        const baseName = v.legalName || v.name || vFps[0] || '';
        const aka = v.knownAs ? String(v.knownAs).trim() : '';
        const displayTitle = aka ? `${baseName} (known as: ${aka})` : baseName;
        nameEl.textContent = `✓ ${displayTitle}`;
        top.appendChild(nameEl);
        for (const fp of vFps) {
          const fpCode = document.createElement('code');
          fpCode.className = 'fingerprint-code';
          fpCode.dir = 'ltr';
          fpCode.style.unicodeBidi = 'isolate';
          fpCode.textContent = fp;
          top.appendChild(fpCode);
        }
        card.appendChild(top);

        const metaParts = [];
        if (v.role) metaParts.push(v.role);
        if (v.region) metaParts.push(v.region);
        if (v.confirmedBy) metaParts.push(`${c('regionalChainPrefix')}: ${v.confirmedBy}`);
        if (v.verifiedBy && !v.confirmedBy) metaParts.push(v.verifiedBy);
        if (metaParts.length > 0) {
          const meta = document.createElement('span');
          meta.textContent = metaParts.join(' · ');
          card.appendChild(meta);
        }

        const badgeBar = document.createElement('div');
        badgeBar.className = 'verify-quick-actions';
        badgeBar.style.marginTop = '4px';

        const pastCount = vFps.reduce((sum, fp) => sum + getVoucherDeliveredCount(fp), 0);
        if (pastCount > 0) {
          const tr = document.createElement('span');
          tr.className = 'track-record-badge';
          tr.textContent = formatTrackRecord(pastCount);
          badgeBar.appendChild(tr);
        }

        if (v.cvr) {
          const cleanCvr = String(v.cvr).replace(/\D/g, '');
          const cvrLink = document.createElement('a');
          cvrLink.className = 'action-verify';
          cvrLink.href = cleanCvr
            ? `https://datacvr.virk.dk/enhed/virksomhed/${encodeURIComponent(cleanCvr)}`
            : 'https://datacvr.virk.dk/';
          cvrLink.target = '_blank';
          cvrLink.rel = 'noopener noreferrer';
          cvrLink.dir = 'ltr';
          cvrLink.textContent = `CVR: ${cleanCvr || v.cvr} ↗`;
          badgeBar.appendChild(cvrLink);
        } else if (v.orgReg) {
          const regEl = document.createElement(v.orgRegUrl && /^https?:\/\//i.test(v.orgRegUrl) ? 'a' : 'span');
          regEl.className = 'action-verify';
          if (regEl.tagName === 'A') {
            regEl.href = v.orgRegUrl;
            regEl.target = '_blank';
            regEl.rel = 'noopener noreferrer';
          }
          regEl.textContent = `${v.orgReg}${regEl.tagName === 'A' ? ' ↗' : ''}`;
          badgeBar.appendChild(regEl);
        }

        const socialDefs = [
          ['linkedin', 'LinkedIn'],
          ['github', 'GitHub'],
          ['facebook', 'Facebook'],
          ['x', 'X'],
          ['website', 'Website'],
        ];
        for (const [key, label] of socialDefs) {
          const url = v[key];
          if (url && /^https?:\/\//i.test(url)) {
            const sLink = document.createElement('a');
            sLink.className = 'action-verify';
            sLink.href = url;
            sLink.target = '_blank';
            sLink.rel = 'noopener noreferrer';
            sLink.textContent = `${label} ↗`;
            badgeBar.appendChild(sLink);
          }
        }

        if (v.publicProofUrl && /^https?:\/\//i.test(v.publicProofUrl)) {
          const pubLink = document.createElement('a');
          pubLink.className = 'action-verify';
          pubLink.href = v.publicProofUrl;
          pubLink.target = '_blank';
          pubLink.rel = 'noopener noreferrer';
          pubLink.textContent = c('publicProofBtn');
          badgeBar.appendChild(pubLink);
        }

        if (badgeBar.childElementCount > 0) {
          card.appendChild(badgeBar);
        }
        list.appendChild(card);
      }
      el.vouchersModalBody.appendChild(list);
    }

    const footer = document.createElement('div');
    footer.style.marginTop = '14px';
    footer.style.fontSize = '0.82rem';
    const rawLink = document.createElement('a');
    rawLink.href = './vouchers.json';
    rawLink.target = '_blank';
    rawLink.rel = 'noopener noreferrer';
    rawLink.style.color = 'var(--accent)';
    rawLink.style.fontWeight = '600';
    rawLink.textContent = c('viewRawRegistry');
    footer.appendChild(rawLink);
    el.vouchersModalBody.appendChild(footer);

    el.vouchersModal.hidden = false;
  }

  async function init() {
    window.ThreadsUI.initTheme();
    applyLang();

    el.themeToggle.addEventListener('click', () => window.ThreadsUI.toggleTheme());

    el.dirSearch.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderGrid();
    });

    el.browseTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        activeSection = tab.dataset.section || 'donations';
        applyLang();
        renderFilters();
        renderGrid();
      });
    });

    if (el.vouchersBtn) {
      el.vouchersBtn.addEventListener('click', openVouchersModal);
    }
    if (el.vouchersCloseBtn) {
      el.vouchersCloseBtn.addEventListener('click', () => (el.vouchersModal.hidden = true));
    }
    if (el.vouchersModal) {
      el.vouchersModal.addEventListener('click', (e) => {
        if (e.target === el.vouchersModal) el.vouchersModal.hidden = true;
      });
    }
    el.proofCloseBtn.addEventListener('click', () => (el.proofModal.hidden = true));
    el.proofModal.addEventListener('click', (e) => {
      if (e.target === el.proofModal) el.proofModal.hidden = true;
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        el.proofModal.hidden = true;
        if (el.vouchersModal) el.vouchersModal.hidden = true;
      }
    });

    let staticBoard = { version: 1, isDemo: true, requests: [] };
    try {
      const vRes = await fetch('./vouchers.json');
      if (vRes.ok) {
        const vData = await vRes.json();
        for (const v of vData.vouchers || []) {
          if (!v) continue;
          const fps = Array.isArray(v.devices)
            ? v.devices.map((d) => d && d.fingerprint).filter(Boolean)
            : Array.isArray(v.fingerprints)
              ? v.fingerprints
              : v.fingerprint
                ? [v.fingerprint]
                : [];
          for (const fp of fps) {
            const clean = String(fp || '').trim();
            if (clean) trustedVouchersMap.set(clean, v);
          }
        }
      }
    } catch {
      // ignore
    }
    try {
      const dRes = await fetch('./developers.json');
      if (dRes.ok) {
        const dData = await dRes.json();
        for (const dev of dData.developers || []) {
          if (!dev) continue;
          const fps = Array.isArray(dev.fingerprints)
            ? dev.fingerprints
            : dev.fingerprint
              ? [dev.fingerprint]
              : [];
          for (const f of fps) {
            if (f) developersMap.set(String(f).trim(), dev);
          }
        }
      }
    } catch {
      // ignore
    }
    try {
      const res = await fetch('./requests.json');
      if (res.ok) staticBoard = await res.json();
    } catch {
      // ignore
    }

    let remoteRequests = null;
    try {
      const rRes = await fetch(`${DEFAULT_RELAY_URL}/board/requests`, { cache: 'no-store' });
      if (rRes.ok) {
        const rData = await rRes.json();
        if (Array.isArray(rData.items)) remoteRequests = rData.items;
      }
    } catch {
      remoteRequests = null;
    }

    if (remoteRequests !== null) {
      dataset = {
        version: 1,
        isDemo: false,
        requests: mergeById(remoteRequests, staticBoard.requests || []),
      };
      saveLocalBoard();
    } else {
      // Offline fallback only when remote is unreachable
      const localSaved = loadLocalBoard();
      const localRequests = (localSaved && Array.isArray(localSaved.requests) ? localSaved.requests : []).filter(
        (x) => x && !REMOVED_DEMO_IDS.has(x.id)
      );
      dataset = {
        version: 1,
        isDemo: false,
        requests: mergeById(localRequests, staticBoard.requests || []),
      };
    }

    let staticCircles = { version: 1, isDemo: false, circles: [] };
    try {
      const cRes = await fetch('./circles.json', { cache: 'no-store' });
      if (cRes.ok) staticCircles = await cRes.json();
    } catch {
      // ignore
    }

    let remoteCircles = null;
    try {
      const rcRes = await fetch(`${DEFAULT_RELAY_URL}/board/circles`, { cache: 'no-store' });
      if (rcRes.ok) {
        const rcData = await rcRes.json();
        if (Array.isArray(rcData.items)) remoteCircles = rcData.items;
      }
    } catch {
      remoteCircles = null;
    }

    if (remoteCircles !== null) {
      circlesData = {
        version: 1,
        isDemo: false,
        circles: mergeById(remoteCircles, staticCircles.circles || []),
      };
      try {
        localStorage.setItem(LOCAL_CIRCLES_KEY, JSON.stringify(circlesData));
      } catch {
        // ignore
      }
    } else {
      let localCircles = [];
      try {
        const rawC = localStorage.getItem(LOCAL_CIRCLES_KEY);
        if (rawC) {
          const parsedC = JSON.parse(rawC);
          if (parsedC && Array.isArray(parsedC.circles)) {
            localCircles = parsedC.circles.filter((x) => x && !REMOVED_DEMO_IDS.has(x.id));
          }
        }
      } catch {
        // ignore
      }
      circlesData = {
        version: 1,
        isDemo: false,
        circles: mergeById(localCircles, staticCircles.circles || []),
      };
    }

    const params = new URLSearchParams(window.location.search);
    const urlTab = params.get('tab');
    const urlCat = params.get('cat');
    const urlId = (params.get('id') || '').trim();
    if (urlTab === 'all' || urlTab === 'donations' || urlTab === 'teachers' || urlTab === 'clubs' || urlTab === 'other') {
      activeSection = urlTab;
    } else if (urlCat === 'other') {
      activeSection = 'other';
    } else if (urlCat === 'skills') {
      activeSection = 'teachers';
    } else if (urlCat === 'equipment' || urlCat === 'funds') {
      activeSection = 'donations';
      categoryFilter = urlCat;
    }
    if (urlId) {
      searchQuery = urlId;
      if (el.dirSearch) el.dirSearch.value = urlId;
      statusFilter = 'all';
    }

    initArabicTranslateTip();
    applyLang();
    el.demoBanner.hidden = !dataset.isDemo;
    renderStats();
    renderFilters();
    renderGrid();
  }

  function initArabicTranslateTip() {
    const tip = document.getElementById('ar-translate-tip');
    const tipText = document.getElementById('ar-translate-tip-text');
    const tipClose = document.getElementById('ar-translate-tip-close');
    if (!tip || !tipText) return;
    const DISMISS_KEY = 'threads_ar_translate_tip_dismissed_v1';
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      dismissed = false;
    }
    if (dismissed) return;
    const langParam = (new URLSearchParams(window.location.search).get('lang') || '').toLowerCase();
    const browserLangs = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ''];
    const isArabic = langParam === 'ar' || browserLangs.some((l) => String(l || '').toLowerCase().startsWith('ar'));
    if (!isArabic) return;
    const root = document.documentElement;
    const isAlreadyTranslated = () =>
      root.classList.contains('translated-rtl') ||
      root.classList.contains('translated-ltr') ||
      (root.lang && root.lang.toLowerCase() !== 'en');
    if (isAlreadyTranslated()) return;
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    tipText.textContent = isIos
      ? 'لتعريب الواجهة: اضغط أيقونة القائمة (aA أو ⋯) ← ترجمة إلى العربية'
      : 'لتعريب الواجهة: اضغط قائمة المتصفح (⋮) ← ترجمة';
    tip.hidden = false;
    if (tipClose) {
      tipClose.addEventListener('click', () => {
        tip.hidden = true;
        try {
          localStorage.setItem(DISMISS_KEY, '1');
        } catch {
          // ignore
        }
      });
    }
    if (typeof MutationObserver === 'function') {
      const obs = new MutationObserver(() => {
        if (isAlreadyTranslated()) {
          tip.hidden = true;
          obs.disconnect();
        }
      });
      obs.observe(root, { attributes: true, attributeFilter: ['class', 'lang'] });
    }
  }

  init();
})();
